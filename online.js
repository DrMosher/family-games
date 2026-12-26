// Anonymous daily counts, and the line to the database that save codes use.
// A count is only a number per day: no names, no device ids, nothing about who.
// READY: db/2026-12-23-counts-and-saves.sql was run on 2026-12-23. Set it to false to stop all sending
// and hide the Save code button. Address and public key are the same as in profiles.js.
(() => {
  const READY = true;
  const TEST = window.MGO_TEST;   // tests put their own address here
  const URL_ = TEST || 'https://xnacjzeqclisxftlrfdm.supabase.co', KEY = 'sb_publishable_w7rO0TEJBgizYm8A6yrsOw_YfrEYGPm';
  const on = !!TEST || READY && !['127.0.0.1', 'localhost'].includes(location.hostname) && !navigator.webdriver;
  const get = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d } catch (e) { return d } };
  const put = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch (e) {} };

  async function rpc(fn, args) {
    const r = await fetch(URL_ + '/rest/v1/rpc/' + fn, {method: 'POST', body: JSON.stringify(args), headers: {apikey: KEY, Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json'}, signal: AbortSignal.timeout ? AbortSignal.timeout(8000) : undefined});
    const t = await r.text(); if (!r.ok) throw new Error(t || 'HTTP ' + r.status);
    return t ? JSON.parse(t) : null;
  }
  async function rows(path) { const r = await fetch(URL_ + '/rest/v1/' + path, {headers: {apikey: KEY, Authorization: 'Bearer ' + KEY}}); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json() }

  // counts wait on the device until there is a connection
  let sending = false;
  async function send() {
    if (!on || sending || !navigator.onLine) return; sending = true;
    try { for (const what of Object.keys(get('mg-counts', {}))) { const n = Math.min(20, get('mg-counts', {})[what]); await rpc('count_add', {p_what: what, p_n: n}); const q = get('mg-counts', {}); q[what] -= n; if (!(q[what] > 0)) delete q[what]; put('mg-counts', q) } } catch (e) {}
    sending = false;
  }
  function bump(what) { if (!on) return; const q = get('mg-counts', {}); q[what] = (q[what] || 0) + 1; put('mg-counts', q); send() }
  function daily(what) { if (!on) return; const d = new Date().toDateString(), s = get('mg-counted', {}); if (s[what] === d) return; s[what] = d; put('mg-counted', s); bump(what) }   // once a day per device
  addEventListener('online', send);

  window.MGO = {on, rpc, rows, visit: () => daily('visit'), seen: game => daily('player:' + game), play: game => { bump('play:' + game); daily('player:' + game) }};
  if (!document.currentScript.hasAttribute('data-quiet')) window.MGO.visit();
  send();
})();
