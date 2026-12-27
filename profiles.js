// Profiles and scores for Mosher Games, shared by the hub and every game.
// Everything is kept on the device first (so it works offline), then sent to the
// online database when there is a connection. Leaderboards come from the database
// when it answers, and from this device's own copy when it doesn't.
(() => {
  // The online database (Supabase project "moshergames"). Empty = on-device only.
  // The key is the public (publishable) key: safe in a public page because the database
  // only lets visitors read, add players, and add scores (no edits, no deletes).
  const CONFIG = {url: 'https://xnacjzeqclisxftlrfdm.supabase.co', key: 'sb_publishable_w7rO0TEJBgizYm8A6yrsOw_YfrEYGPm'};

  const GAMES = {'super-armor-warrior': 'Super Armor Warrior', 'starfall': 'Starfall', 'widowmaker': 'Widowmaker Euchre'};   // games on the site with an online board; retired games' scores stay in the database
  // drawn faces (avatars/*.svg) are characters in the games, not player pictures. An older player's row may still hold one, like 'pic-cap'.
  const PICS = {'pic-cap': 'green cap and beard', 'pic-long': 'long brown hair', 'pic-teal': 'blond hair, teal shirt', 'pic-blue': 'blond hair, blue shirt'};
  const HOME = new URL('.', document.currentScript.src).href;
  const picURL = a => HOME + 'avatars/' + a.slice(4) + '.svg';
  const pic = a => PICS[a] ? `<img class="pic" src="${picURL(a)}" alt="">` : String(a).replace(/[<>&]/g, '');   // what to show for an avatar
  const AVATARS = ['🐱', '🐶', '🦊', '🐼', '🐸', '🐵', '🦁', '🐯', '🐰', '🐻', '🐲', '🦄', '🐙', '🦖', '🤖', '👾', '🚀', '⭐', '🏈', '🏒'];
  const NAME_OK = /^[A-Za-z0-9 _'.-]{1,16}$/;

  const get = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d } catch (e) { return d } };
  const put = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch (e) {} };
  const uuid = () => crypto.randomUUID ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : r & 3 | 8).toString(16) });

  const online = () => !!(CONFIG.url && CONFIG.key);
  const TESTING = ['127.0.0.1', 'localhost'].includes(location.hostname);   // test copies never send players or scores
  async function api(path, opt = {}) {
    const r = await fetch(CONFIG.url + '/rest/v1/' + path, {
      ...opt,
      headers: {apikey: CONFIG.key, Authorization: 'Bearer ' + CONFIG.key, 'Content-Type': 'application/json', ...(opt.headers || {})},
      signal: AbortSignal.timeout ? AbortSignal.timeout(6000) : undefined
    });
    if (!r.ok) { const e = new Error('HTTP ' + r.status); e.status = r.status; throw e }
    return r.status === 204 || r.status === 201 && !opt.want ? null : r.json();
  }

  // ---------- profiles ----------
  const profiles = () => get('mg-profiles', []);
  const byId = id => profiles().find(p => p.id === id) || null;
  function saveProfile(p) {
    const list = profiles().filter(q => q.id !== p.id);
    list.push(p); list.sort((a, b) => a.name.localeCompare(b.name));
    put('mg-profiles', list);
  }
  // The players of this device: whoever signed in, was added or was found here. The sign-in screens list only these, never everyone online.
  function mineIds() {
    let m = get('mg-mine', null); if (Array.isArray(m)) return m;
    const o = get('mosher-olympics-v2', {}) || {};   // first time: whoever has already played on this device
    m = [...get('mg-players', []), ...get('mg-scores', []).map(s => s.profile_id), ...get('mg-outbox', []).filter(x => x.t === 'profile').map(x => x.p.id), ...(o.roster || []), ...Object.keys(o.tally || {})];
    try { for (const k of Object.keys(localStorage)) if (k.startsWith('starfall-save-') && !k.includes('guest')) m.push(k.slice(14)) } catch (e) {}
    m = [...new Set(m.filter(Boolean))]; put('mg-mine', m); return m;
  }
  const mine = () => { const m = mineIds(); return profiles().filter(p => m.includes(p.id)) };
  function remember(id) { const m = mineIds(); if (id && !m.includes(id)) put('mg-mine', [...m, id]) }
  function forget(id) { put('mg-mine', mineIds().filter(i => i !== id)); put('mg-players', playerIds().map(i => i === id ? null : i)) }   // off this device only; scores stay
  // returns the player with that name, or a string saying what is wrong. Capitals, spaces and dots don't matter.
  async function find(name) {
    const plain = s => s.toLowerCase().replace(/[^a-z0-9]/g, ''), n = (name || '').trim().toLowerCase(); if (!n) return 'Type your player name.';
    if (!navigator.onLine) return 'You need a connection to find a name.';
    const look = () => { const all = profiles(); return all.find(q => q.name.toLowerCase() === n) || (plain(n) && all.find(q => plain(q.name) === plain(n))) };
    await refresh(); let p = look(); if (!p && !fresh) { await refresh(); p = look() }
    if (!p && !fresh) return 'Could not reach the player list. Try again in a moment.';
    if (!p) return 'No player by that name. Check the spelling, or make a new one.'; remember(p.id); return p;
  }
  function taken(name, except) {
    const n = name.trim().toLowerCase();
    return profiles().some(p => p.id !== except && p.name.toLowerCase() === n);
  }
  // returns the new profile, or a string saying what is wrong
  async function create(name, avatar) {
    name = (name || '').trim().replace(/\s+/g, ' ');
    if (!NAME_OK.test(name)) return 'Use 1 to 16 letters or numbers.';
    if (!AVATARS.includes(avatar)) return 'Pick a picture.';
    await refresh();
    if (taken(name)) return 'That name is taken. If it is you, use Find my name.';
    const p = {id: uuid(), name, avatar};
    saveProfile(p); remember(p.id);
    outbox({t: 'profile', p});
    await flush();
    return byId(p.id) || p;
  }
  let fresh = false;   // did the last refresh really reach the list? The database can be slow to wake up.
  async function refresh() {
    fresh = false; if (!online() || !navigator.onLine) return profiles();
    try {
      const rows = await api('profiles?select=id,name,avatar&order=name');
      const pending = get('mg-outbox', []).filter(o => o.t === 'profile').map(o => o.p.id);
      const mine = profiles().filter(p => pending.includes(p.id));
      put('mg-profiles', [...rows, ...mine.filter(m => !rows.some(r => r.id === m.id))].sort((a, b) => a.name.localeCompare(b.name)));
      fresh = true;
    } catch (e) {}
    return profiles();
  }

  // who is playing: [player 1 id, player 2 id]
  const playerIds = () => get('mg-players', [null, null]);
  const players = () => playerIds().map(byId);
  function setPlayer(slot, id) {
    const ids = playerIds();
    if (id && ids[1 - slot] === id) ids[1 - slot] = ids[slot];   // swap if already in the other seat
    ids[slot] = id; put('mg-players', ids); remember(id);
  }
  // a name for a game's screen: the profile name, or the game's own default
  const label = (slot, fallback) => players()[slot]?.name || fallback;

  // ---------- scores ----------
  // Armor Warrior packs "level, then time" into one number (scoreOf in the game):
  // level * 100000, plus 99999 minus the seconds taken to reach it (on level 1, the
  // seconds survived). Level 7 means the game was beaten. Scores under 100000 are from
  // the old points version and are left off the boards.
  const ARMOR = ['Football pads', "Micah's goalie gear", 'Leather', 'Iron', 'Diamond', 'Netherite'];   // LADDER in the game
  const counts = r => r.game !== 'armor-warrior' || r.score >= 1e5;
  const clock = t => Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0');
  function about(game, score) {
    if (game === 'super-armor-warrior') return score.toLocaleString();
    if (game !== 'armor-warrior') return String(score);
    const lv = Math.floor(score / 1e5), rest = score % 1e5, t = clock(lv > 1 ? 99999 - rest : rest);
    return (lv > 6 ? 'Champion' : `Level ${lv}, ${ARMOR[lv - 1]}`) + ' · ' + t;
  }
  // on the overall board an Armor Warrior level is worth 10, so it sits fairly beside Starfall
  // Super Armor Warrior scores run to the hundreds of thousands, so they are squeezed to 0-100
  const worth = r => r.game === 'armor-warrior' ? Math.floor(r.score / 1e5) * 10
    : r.game === 'super-armor-warrior' ? Math.min(100, Math.round(Math.sqrt(r.score) / 6)) : r.score;

  function outbox(item) { const o = get('mg-outbox', []); o.push(item); put('mg-outbox', o) }
  function submit(game, slot, score, np) {
    const p = players()[slot];
    score = Math.floor(score);
    if (!p || !GAMES[game] || !(score > 0)) return;
    keep({id: uuid(), profile_id: p.id, game, score, players: np, at: new Date().toISOString()});
  }
  // games that count wins: one row per game won. The id belongs to the game, so a win
  // can't be counted twice. np = how many people played (1 = against the computer).
  function win(game, profileId, np, id) { keep({id, profile_id: profileId, game, score: 1, players: np, at: new Date().toISOString()}) }
  function keep(s) {
    const local = get('mg-scores', []); local.push(s); put('mg-scores', local.slice(-600));
    outbox({t: 'score', s});
    flush();
  }
  let flushing = null;
  function flush() {
    if (TESTING || !online() || !navigator.onLine) return Promise.resolve();
    return flushing = flushing || (async () => {
      let o = get('mg-outbox', []);
      while (o.length) {
        const it = o[0];
        try {
          if (it.t === 'profile') await api('profiles', {method: 'POST', body: JSON.stringify(it.p), headers: {Prefer: 'return=minimal'}});
          else { const {at, ...row} = it.s; await api('scores', {method: 'POST', body: JSON.stringify(row), headers: {Prefer: 'return=minimal'}}) }
        } catch (e) {
          if (e.status === 409 && it.t === 'profile') {
            // same id already there (sent twice) is fine; a name clash gets a number added
            const there = await api('profiles?select=id&id=eq.' + it.p.id).catch(() => []);
            if (!there.length) { it.p.name = it.p.name.slice(0, 13) + ' ' + (2 + Math.floor(Math.random() * 98)); saveProfile(it.p); put('mg-outbox', o); continue }
          } else if (e.status === 409 || e.status === 400 || e.status === 422) {
            // refused for good (duplicate or out of range): drop it
          } else break;   // offline or server asleep: try again later
        }
        o = get('mg-outbox', []); o.shift(); put('mg-outbox', o);
      }
    })().finally(() => { flushing = null });
  }
  addEventListener('online', () => flush());

  // ---------- leaderboards ----------
  // game = a game key for that game's board, or null for the overall board
  // (overall = each player's best in every game, added up)
  function rank(rows) {
    const best = {};
    for (const r of rows.filter(counts)) {
      const k = r.profile_id + '|' + r.game;
      if (!best[k] || r.score > best[k].score) best[k] = r;
    }
    return Object.values(best);
  }
  function boardFrom(rows, game, n) {
    const bests = rank(rows).filter(r => !game || r.game === game);
    const tot = {};
    for (const r of bests) tot[r.profile_id] = (tot[r.profile_id] || 0) + (game ? r.score : worth(r));
    return Object.entries(tot).map(([id, score]) => {
      const p = byId(id) || {name: '?', avatar: '❔'};
      return {id, name: p.name, avatar: p.avatar, score, text: game ? about(game, score) : String(score)};
    }).sort((a, b) => b.score - a.score).slice(0, n);
  }
  // a board of games won: total, then how many of those were with friends
  function winsBoard(rows, n) {
    return rows.filter(r => byId(r.profile_id)).map(r => {
      const p = byId(r.profile_id);
      return {id: p.id, name: p.name, avatar: p.avatar, score: r.wins, text: r.wins + (r.wins === 1 ? ' win' : ' wins') + (r.friend_wins ? ` · ${r.friend_wins} with friends` : '')};
    }).sort((a, b) => b.score - a.score).slice(0, n);
  }
  function localWins(game) {
    const t = {};
    for (const r of get('mg-scores', [])) if (r.game === game) { const x = t[r.profile_id] = t[r.profile_id] || {profile_id: r.profile_id, wins: 0, friend_wins: 0}; x.wins++; if (r.players > 1) x.friend_wins++ }
    return Object.values(t);
  }
  async function board(game, n = 10) {
    if (game === 'widowmaker') {
      if (online() && navigator.onLine) {
        try { await refresh(); return {rows: winsBoard(await api('win_counts?select=profile_id,wins,friend_wins&game=eq.' + game), n), live: true} } catch (e) {}
      }
      return {rows: winsBoard(localWins(game), n), live: false};
    }
    if (online() && navigator.onLine) {
      try {
        await refresh();
        const rows = await api('best_scores?select=profile_id,game,score');
        return {rows: boardFrom(rows, game, n), live: true};
      } catch (e) {}
    }
    return {rows: boardFrom(get('mg-scores', []), game, n), live: false};
  }

  window.MG = {CONFIG, PICS, pic, picURL, win, about, GAMES, AVATARS, online, profiles, mine, find, forget, refresh, create, players, setPlayer, label, submit, flush, board};
  flush();
})();
