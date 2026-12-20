// Widowmaker Euchre: the rules and the computer players. No drawing in here, so the
// same file runs in the page and in tests. Three players, seats 0, 1, 2 clockwise.
//
// A card is a number 0..23: suit * 6 + (rank - 9). Suits: 0 spades, 1 hearts, 2 clubs,
// 3 diamonds, so the same-color suit is always two away.
(root => {
  const suit = c => c / 6 | 0, rank = c => c % 6 + 9, card = (s, r) => s * 6 + r - 9;
  const next = p => (p + 1) % 3;
  const DECK = Array.from({length: 24}, (_, i) => i);
  // ES[trump][card] = the suit it counts as. PW = strength (trump is 100 and up).
  const ES = [], PW = [];
  for (let t = 0; t < 4; t++) {
    ES.push(DECK.map(c => c === card((t + 2) % 4, 11) ? t : suit(c)));
    PW.push(DECK.map(c => c === card(t, 11) ? 116 : c === card((t + 2) % 4, 11) ? 115 : suit(c) === t ? 100 + rank(c) : rank(c)));
  }
  // Two more calls go where a trump suit would: no trump (aces high) and reverse (9s high).
  // Neither has a trump suit or bowers.
  const NT = 4, REV = 5;
  ES.push(DECK.map(suit), DECK.map(suit));
  PW.push(DECK.map(rank), DECK.map(c => 23 - rank(c)));
  const worth = (c, t, led) => ES[t][c] === t || ES[t][c] === led ? PW[t][c] : 0;
  function legal(hand, trick, t) {
    if (!trick.length) return hand;
    const led = ES[t][trick[0].c], f = hand.filter(c => ES[t][c] === led);
    return f.length ? f : hand;
  }
  function winning(trick, t) {
    const led = ES[t][trick[0].c];
    return trick.reduce((a, b) => worth(b.c, t, led) > worth(a.c, t, led) ? b : a);
  }
  function shuffle(a, rnd = Math.random) {
    for (let i = a.length - 1; i > 0; i--) { const j = rnd() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]] }
    return a;
  }

  // ---------- one hand ----------
  // phase: bid -> name -> stay -> play -> done
  // Bidding goes around once. Each bid is a number of tricks, higher than the last. Whoever took
  // the Widow bids last, and a 5 ends it on the spot. The winner names the suit after that.
  function deal(dealer, rnd) {
    const d = shuffle([...DECK], rnd);
    return {
      dealer, hands: [d.slice(0, 5), d.slice(5, 10), d.slice(10, 15)], widow: d.slice(15, 20),
      phase: 'bid', turn: next(dealer), widowTaker: -1, forced: false,
      queue: [next(next(dealer)), dealer],     // who still gets a bid, in order, after this one
      bids: [null, null, null],                // what each player said: a number, 0 for a pass
      caller: -1, trump: -1, n: 0,             // the highest bid so far, then the call
      in: [null, null, null],
      trick: [], last: null, tricks: [0, 0, 0], played: [], voids: [[], [], []],
      gone: [[], [], []],      // cards each player alone knows are out of the hand
      reneged: [false, false, false], rn: -1,
      log: [],                 // every trick of the hand, for the See the hand button   // who played off suit while holding it, and who just did
      points: null
    };
  }
  // the last turn with no bid yet: this player can't pass. It's the dealer ("screw the dealer"),
  // unless someone took the Widow. Then it's that player, and the others may fold.
  const stuck = h => h.phase === 'bid' && !h.queue.length && !h.n;
  const canName = (n, s) => [0, 1, 2, 3].includes(s) || (s === NT || s === REV) && n > 3;
  const nextIn = (h, p) => { do p = next(p); while (!h.in[p]); return p };
  // who leads: left of the dealer, but on no trump or reverse the player on the caller's
  // right, since leading would give the caller too big an edge. If that seat is out, the next one in.
  function opener(s, dealer) {
    const p = s.trump >= NT ? next(next(s.caller)) : next(dealer);
    if (s.in[p]) return p;
    return s.trump >= NT && s.in[next(s.caller)] ? next(s.caller) : nextIn(s, p);
  }

  // after the call: ask each undecided player in turn, then start. Whoever took the Widow
  // has no choice, they have to stay. Nor does anyone when the call came down to the dealer.
  function askNext(h) {
    if (h.widowTaker >= 0) h.in[h.widowTaker] = true;
    if (h.forced) h.in = [true, true, true];
    for (const q of [next(h.caller), next(next(h.caller))]) if (h.in[q] === null) { h.phase = 'stay'; h.turn = q; return }
    if (h.in.filter(Boolean).length === 1) return finish(h);
    h.phase = 'play'; h.turn = opener(h, h.dealer);
  }

  function apply(h, a) {
    const p = h.turn, bad = m => { throw new Error('Not allowed: ' + m) };
    h.last = null; h.rn = -1;
    if (h.phase === 'bid') {
      if (a.t === 'bid') {
        if (![3, 4, 5].includes(a.n) || a.n <= h.n) bad('bid');
        h.forced = stuck(h) && h.widowTaker < 0;
        h.caller = p; h.n = h.bids[p] = a.n;
      } else if (a.t === 'widow') {
        if (h.widowTaker >= 0) bad('the widow is gone');
        h.gone[p].push(...h.hands[p]); h.hands[p] = h.widow; h.widow = []; h.widowTaker = p;
        h.queue.push(p);                       // comes back around to them last
      } else if (a.t !== 'pass' || stuck(h)) bad(a.t);
      else h.bids[p] = 0;
      if (h.n === 5 || !h.queue.length) { h.queue = []; h.phase = 'name'; h.turn = h.caller }
      else h.turn = h.queue.shift();
    } else if (h.phase === 'name') {
      if (a.t !== 'name' || !canName(h.n, a.s)) bad('suit');
      h.trump = a.s; h.in[p] = true;
      askNext(h);
    } else if (h.phase === 'stay') {
      h.in[p] = a.t === 'stay';
      askNext(h);
    } else if (h.phase === 'play') {
      if (!h.hands[p].includes(a.c)) bad('card');
      // any card may be played, as at a real table. Not following suit while holding it is a renege:
      // that player loses the hand, whatever tricks they take.
      if (!legal(h.hands[p], h.trick, h.trump).includes(a.c)) { h.reneged[p] = true; h.rn = p }
      if (h.trick.length && h.rn !== p) { const led = ES[h.trump][h.trick[0].c]; if (ES[h.trump][a.c] !== led && !h.voids[p].includes(led)) h.voids[p].push(led) }
      h.hands[p].splice(h.hands[p].indexOf(a.c), 1);
      h.trick.push({p, c: a.c}); h.played.push(a.c);
      if (h.trick.length < h.in.filter(Boolean).length) { h.turn = nextIn(h, p); return }
      const w = winning(h.trick, h.trump).p;
      h.tricks[w]++; h.last = {cards: h.trick, winner: w}; (h.log = h.log || []).push(h.last); h.trick = []; h.turn = w;
      if (!h.hands[w].length) finish(h);
    } else bad('hand is over');
  }
  function pointsFor(s) {
    const folded = s.in.filter(Boolean).length === 1;
    return [0, 1, 2].map(p => !s.in[p] ? 0
      : s.reneged?.[p] ? (p === s.caller || p === s.widowTaker || s.forced ? -5 : -3)
      : p === s.caller ? (folded || s.tricks[p] >= s.n ? s.n : -5)
      : s.tricks[p] || (p === s.widowTaker || s.forced ? -5 : -3));   // missing costs more with the Widow, or when the dealer was stuck
  }
  function finish(h) { h.phase = 'done'; h.points = pointsFor(h) }
  // seat that has won the game, or -1: 21 or more and at least 2 ahead of second place
  function winner(scores) {
    const o = [0, 1, 2].sort((a, b) => scores[b] - scores[a]);
    return scores[o[0]] >= 21 && scores[o[0]] - scores[o[1]] >= 2 ? o[0] : -1;
  }

  // ---------- computer players ----------
  // They only use what that seat could know: its own cards, the bids, what has been played,
  // and who failed to follow suit. Everything else is dealt out at random
  // many times and played through, and the choice that does best on average wins.
  const TR = {116: 1, 115: .92, 114: .8, 113: .62, 112: .5, 110: .4, 109: .34};
  function strengthOpen(hand, t) {   // the same, with no trump suit: top cards, and length behind them
    let v = 0;
    for (let s = 0; s < 4; s++) {
      let above = 0, have = 0;         // cards out there that beat this one, cards of mine that do
      for (let r = 14; r > 8; r--) {
        if (hand.some(c => suit(c) === s && PW[t][c] === r)) { v += [.85, .4, .12, .04][Math.min(above, 3)] * (above && have ? 1.4 : 1); have++ }
        else above++;
      }
    }
    return v;
  }
  function strength(hand, t) {       // rough number of tricks a hand is good for
    if (t >= NT) return strengthOpen(hand, t);
    let v = 0, trumps = 0; const len = [0, 0, 0, 0];
    for (const c of hand) { len[ES[t][c]]++; if (ES[t][c] === t) { trumps++; v += TR[PW[t][c]] } }
    for (const c of hand) if (ES[t][c] !== t) v += rank(c) === 14 ? .5 : rank(c) === 13 ? (len[suit(c)] > 1 ? .2 : .13) : .03;
    if (trumps > 1) v += .12 * (trumps - 1);
    return v;
  }
  const worst = (cs, t) => cs.reduce((a, b) => PW[t][b] < PW[t][a] ? b : a);
  const top = (cs, t) => cs.reduce((a, b) => PW[t][b] > PW[t][a] ? b : a);
  function quickPlay(s, p) {
    const t = s.trump, cs = legal(s.hands[p], s.trick, t);
    if (cs.length === 1) return cs[0];
    if (!s.trick.length) {
      const tr = cs.filter(c => ES[t][c] === t), off = cs.filter(c => ES[t][c] !== t);
      if (tr.length && (p === s.caller && tr.length > 1 || PW[t][top(tr, t)] === 116 || !off.length)) return top(tr, t);
      return top(off, t);
    }
    const led = ES[t][s.trick[0].c], now = worth(winning(s.trick, t).c, t, led);
    const win = cs.filter(c => worth(c, t, led) > now);
    if (!win.length) return worst(cs, t);
    const lastToPlay = s.trick.length === s.in.filter(Boolean).length - 1;
    return lastToPlay || ES[t][win[0]] === t ? worst(win, t) : top(win, t);
  }
  function playOut(s) {
    const live = s.in.filter(Boolean).length;
    if (live > 1) for (let k = 0; k < 20; k++) {
      if (!s.trick.length && !s.hands[s.turn].length) break;
      const p = s.turn, c = quickPlay(s, p);
      s.hands[p] = s.hands[p].filter(x => x !== c); s.trick.push({p, c});
      if (s.trick.length === live) { const w = winning(s.trick, s.trump).p; s.tricks[w]++; s.trick = []; s.turn = w }
      else s.turn = nextIn(s, p);
    }
    return pointsFor(s);
  }
  // a believable full deal from seat p's point of view; returns all three hands
  function imagine(h, p, trump, sizes) {
    const out = new Set([...h.hands[p], ...h.gone[p], ...h.played]);
    const pool = shuffle(DECK.filter(c => !out.has(c)));
    const hands = [[], [], []]; hands[p] = [...h.hands[p]];
    const order = [0, 1, 2].filter(q => q !== p).sort((a, b) => h.voids[b].length - h.voids[a].length);
    for (const q of order) while (hands[q].length < sizes[q]) {
      let i = pool.findIndex(c => trump < 0 || !h.voids[q].includes(ES[trump][c])); if (i < 0) i = 0;
      hands[q].push(pool.splice(i, 1)[0]);
    }
    return hands;
  }
  function imagineCalled(h, p, sizes) {     // same, but the caller probably has a good hand
    let best = null, bv = -1;
    for (let k = 0; k < (p === h.caller ? 1 : h.trump >= NT ? 8 : 3); k++) {
      const x = imagine(h, p, h.trump, sizes), v = strength(x[h.caller], h.trump);
      if (v > bv) { bv = v; best = x }
    }
    return best;
  }
  const bestSuit = hand => [0, 1, 2, 3].reduce((a, b) => strength(hand, b) > strength(hand, a) ? b : a);
  const hope = hand => strength(hand, bestSuit(hand));
  function imagineBid(h, p) {               // before the suit is named: the high bidder has something good
    let best = null, bv = -1;
    for (let k = 0; k < (h.caller < 0 || h.caller === p ? 1 : 4); k++) {
      const x = imagine(h, p, -1, [5, 5, 5]), v = h.caller < 0 ? 0 : hope(x[h.caller]);
      if (v > bv) { bv = v; best = x }
    }
    return best;
  }
  // what it's worth, on average, to take the Widow and then have to bid with her hand
  function widowWorth(h, p, scores, N) {
    const out = new Set([...h.hands[p], ...h.gone[p]]), pool = DECK.filter(c => !out.has(c));
    let sum = 0;
    for (let k = 0; k < N; k++) {
      shuffle(pool);
      const hands = [0, 1, 2].map(i => pool.slice(i * 5, i * 5 + 5));
      const t = bestSuit(hands[p]);
      const s = {widowTaker: p, forced: false, hands, in: hands.map((x, q) => q === p || strength(x, t) >= STAY), trump: t, caller: p, n: 3, trick: [], tricks: [0, 0, 0], turn: 0};
      s.turn = opener(s, h.dealer);
      sum += value(playOut(s), p, scores);
    }
    return sum / N;
  }
  const STAY = 1.0;                         // guess at when an unseen opponent stays in
  const BOTS = {
    careful: {call: .9, widow: .8, stay: .1, open: 2.2},
    bold: {call: .45, widow: 1.2, stay: -.15, open: 1.6}
  };
  // open: how much better no trump or reverse must look, since the quick play-outs flatter them
  function value(pts, p, scores) {          // my points, less some of what the others get
    let v = pts[p];
    for (let q = 0; q < 3; q++) if (q !== p) v -= pts[q] * (scores[q] >= 16 ? .5 : .3);
    return v;
  }
  function think(h, scores = [0, 0, 0], bot = BOTS.careful, N = 140) {
    const p = h.turn;
    if (h.phase === 'bid' || h.phase === 'name') {
      const naming = h.phase === 'name', last = stuck(h);
      const forced = naming ? h.forced : last && h.widowTaker < 0;
      const ns = naming ? [h.n] : [3, 4, 5].filter(n => n > h.n);
      let best = {v: -99};
      for (let t = 0; t < 6; t++) {
        const sum = ns.map(() => 0);
        if (!ns.some(n => canName(n, t))) continue;
        for (let k = 0; k < N; k++) {
          const hands = imagineBid(h, p);
          const inn = hands.map((x, q) => q === p || forced || q === h.widowTaker || strength(x, t) >= STAY);
          const s = {widowTaker: h.widowTaker, forced, hands, in: inn, trump: t, caller: p, n: 3, trick: [], tricks: [0, 0, 0], turn: 0};
          s.turn = opener(s, h.dealer);
          playOut(s);
          ns.forEach((n, i) => { s.n = n; sum[i] += value(pointsFor(s), p, scores) });
        }
        sum.forEach((v, i) => { v = v / N - (t >= NT ? bot.open : 0); if (v > best.v && canName(ns[i], t)) best = {v, s: t, n: ns[i]} });
      }
      if (naming) return {t: 'name', s: best.s};
      const behind = Math.max(...scores) >= 17 && scores[p] < 14 ? .5 : 0;
      if (forced && widowWorth(h, p, scores, N) > best.v) return {t: 'widow'};
      // holding the Widow's hand they have to stay anyway, so it takes less to outbid someone
      if (last || best.v >= bot.call - behind - (h.widowTaker === p ? 1.5 : 0)) return {t: 'bid', n: best.n};
      if (h.widowTaker < 0 && !h.n && hope(h.hands[p]) < bot.widow + behind) return {t: 'widow'};
      return {t: 'pass'};
    }
    if (h.phase === 'stay') {
      let diff = 0;
      for (let k = 0; k < N; k++) {
        const hands = imagineCalled(h, p, [5, 5, 5]);
        const inn = h.in.map((x, q) => x === null && q !== p ? strength(hands[q], h.trump) >= STAY : x);
        const run = me => {
          const i2 = [...inn]; i2[p] = me;
          const s = {widowTaker: h.widowTaker, hands: [...hands], in: i2, trump: h.trump, caller: h.caller, n: h.n, trick: [], tricks: [0, 0, 0], turn: 0};
          s.turn = opener(s, h.dealer);
          return value(playOut(s), p, scores);
        };
        diff += run(true) - run(false);
      }
      return {t: diff / N > bot.stay ? 'stay' : 'fold'};
    }
    const cs = legal(h.hands[p], h.trick, h.trump);
    if (cs.length === 1) return {t: 'play', c: cs[0]};
    const sizes = [0, 1, 2].map(q => h.in[q] ? h.hands[q].length : 0), sum = cs.map(() => 0);
    for (let k = 0; k < N; k++) {
      const hands = imagineCalled(h, p, sizes);
      cs.forEach((c, i) => {
        const s = {widowTaker: h.widowTaker, forced: h.forced, hands: [...hands], in: h.in, trump: h.trump, caller: h.caller, n: h.n, trick: [...h.trick, {p, c}], tricks: [...h.tricks], turn: 0};
        s.hands[p] = hands[p].filter(x => x !== c);
        if (s.trick.length === h.in.filter(Boolean).length) { const w = winning(s.trick, s.trump).p; s.tricks[w]++; s.trick = []; s.turn = w }
        else s.turn = nextIn(s, p);
        sum[i] += value(playOut(s), p, scores) - PW[h.trump][c] / 1e4;
      });
    }
    return {t: 'play', c: cs[sum.indexOf(Math.max(...sum))]};
  }

  const api = {NT, REV, stuck, canName, suit, rank, card, next, ES, PW, legal, winning, deal, apply, pointsFor, winner, strength, think, BOTS};
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.WE = api;
})(typeof self !== 'undefined' ? self : this);
