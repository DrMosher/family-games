// Live messages between devices in one online game, through Supabase Realtime (the games
// project, never the brain's). Nothing is stored: a message goes to whoever is in the room
// at that moment. The room is a channel named after the game's code (wm2: devices still
// on the old flipped-card version can't join, since the two don't mix). Runs in Node for tests.
(root => {
  // prefix names the game: 'wm2-' Widowmaker (the default), 'saw-' Super Armor Warrior races
  function room(cfg, code, onMsg, onState = () => {}, prefix = 'wm2-') {
    const topic = 'realtime:' + prefix + code, url = cfg.url.replace(/^http/, 'ws') + '/realtime/v1/websocket?vsn=1.0.0&apikey=' + cfg.key;
    let ws = null, ref = 0, up = false, shut = false, beat = null, retry = null, tries = 0, heard = 0;
    const raw = (t, event, payload) => ws.send(JSON.stringify({topic: t, event, payload, ref: String(++ref), join_ref: t === topic ? '1' : null}));
    const state = v => { if (up !== v) { up = v; onState(v) } };
    function drop(sock) {                      // lost: try again, a little slower each time
      if (sock !== ws) return;
      ws = null; clearInterval(beat); state(false);
      try { sock.close() } catch (e) {}
      if (!shut) { clearTimeout(retry); retry = setTimeout(open, Math.min(8000, 500 * 2 ** tries++)) }
    }
    function open() {
      if (shut || ws) return;
      const sock = ws = new WebSocket(url);
      heard = Date.now();
      sock.onopen = () => {
        if (sock !== ws) return;
        raw(topic, 'phx_join', {config: {broadcast: {self: false, ack: false}, presence: {enabled: false}, postgres_changes: [], private: false}});
      };
      sock.onmessage = e => {
        if (sock !== ws) return;
        heard = Date.now();
        let m; try { m = JSON.parse(e.data) } catch (x) { return }
        if (m.topic !== topic) return;
        if (m.event === 'phx_reply' && m.ref === '1' || m.event === 'phx_reply' && m.payload?.status === 'error') {
          if (m.payload.status === 'ok') { tries = 0; state(true) } else drop(sock);
        } else if (m.event === 'phx_error' || m.event === 'phx_close') drop(sock);
        // names and cards never hold a "<", so anything that does is not from our page
        else if (m.event === 'broadcast' && m.payload?.payload && !e.data.includes('<')) onMsg(m.payload.payload);
      };
      sock.onclose = sock.onerror = () => drop(sock);
      ref = 0;
      clearInterval(beat);
      beat = setInterval(() => {
        if (Date.now() - heard > 25000) return drop(sock);
        if (sock.readyState === 1) raw('phoenix', 'heartbeat', {});
      }, 10000);
    }
    // a tablet that was asleep often holds a dead connection, so start over on waking
    const wake = () => { if (!shut && (typeof document === 'undefined' || !document.hidden)) { tries = 0; if (ws && Date.now() - heard > 12000) drop(ws); if (!ws) { clearTimeout(retry); open() } } };
    if (typeof document !== 'undefined') { document.addEventListener('visibilitychange', wake); addEventListener('online', wake) }
    open();
    return {
      get up() { return up },
      send(m) { if (up && ws?.readyState === 1) raw(topic, 'broadcast', {type: 'broadcast', event: 'm', payload: m}) },
      close() {
        shut = true; clearTimeout(retry); clearInterval(beat);
        if (typeof document !== 'undefined') { document.removeEventListener('visibilitychange', wake); removeEventListener('online', wake) }
        const s = ws; ws = null; up = false; if (s) setTimeout(() => s.close(), 300);    // let a goodbye get out first
      }
    };
  }
  // easy to read aloud and type: no vowels (no accidental words), nothing that looks like something else
  const newCode = () => Array.from({length: 5}, () => 'BCDFGHJKMNPQRTVWXZ'[Math.random() * 18 | 0]).join('');
  const api = {room, newCode};
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.WN = api;
})(typeof self !== 'undefined' ? self : this);
