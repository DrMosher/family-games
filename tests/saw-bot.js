window.requestAnimationFrame = () => 0;
SAW.quiet = true;
window.run1 = (np, sk, cfg = {}) => {
  // sk: react = seconds between decisions, noise = aim error in U, miss = chance to ignore a threat, wait = chance to wait for a charged swing
  Object.assign(SAW.GROUND, cfg);
  SAW.save.wear = window.WEAR || 0; SAW.save.runs = 5;
  SAW.start(np);
  const U = SAW.U, GY = SAW.GY, dt = 1 / 60, think = [0, 0.1], want = [null, null];
  let t = 0, quakes = 0, last = 0, hits = 0, stageT = [0], st = 0;
  while (SAW.mode !== 'over' && t < 1200) {
    if (SAW.mode === 'cards') { SAW.armed = 0; SAW.choose(Math.floor(Math.random() * 3)); continue }
    const R = SAW.R;
    for (const p of SAW.players) {
      if (p.down) continue;
      if ((think[p.i] -= dt) <= 0) {
        think[p.i] = sk.react * (.7 + Math.random() * .6);
        const mid = innerWidth / 2, mine = o => np === 1 || (p.i ? o.x >= mid : o.x < mid);
        const js = SAW.junk.filter(o => !o.dead && o.kind !== 'goo' && o.y > GY - 6 * U && mine(o)).sort((a, b) => b.y - a.y);
        const j = js.find(o => Math.abs(o.x - p.x) < 4 * U);
        const pk = SAW.picks.filter(o => mine(o) && o.y > GY - 5 * U)[0];
        let x = p.x;
        if (j && Math.random() > sk.miss) x = j.x + (Math.random() - .5) * 2 * sk.noise * U;
        else if (pk) x = pk.x;
        if (pk && (!j || j.y < GY - 3.5 * U)) x = pk.x + (Math.random() - .5) * sk.noise * U;
        const l = SAW.lasers.find(l => Math.abs(l.x - p.x) < U); if (l && Math.random() > sk.miss) x = p.x + (p.x > innerWidth / 2 ? -2 : 2) * U;
        p.tx = x;
        const near = SAW.junk.some(o => !o.dead && o.kind !== 'goo' && Math.hypot(o.x - p.x, o.y - (GY - 1.7 * U)) < 2.1 * U), B = R.boss, bn = B && Math.hypot(B.x - p.x, B.y - (GY - 1.7 * U)) < 3 * U;
        if (bn || near && (p.chg >= 1 || Math.random() > sk.wait)) SAW.swing(p);
      }
    }
    const was = R.crack; SAW.update(dt); t += dt;
    if (was > 3 && R.crack === 0 && R.ban?.txt === 'EARTHQUAKE!') quakes++;
    if (R.stage !== st) { st = R.stage; stageT.push(Math.round(t)) }
  }
  return {coins: SAW.R.stars + SAW.R.beat * 200, score: SAW.R.score, sup: SAW.R.firstSup || 999, t: Math.round(t), stage: SAW.R.stage + 1, quakes};
};
window.SK = {clumsy: {react: .4, noise: 1.1, miss: .35, wait: .2}, middling: {react: .24, noise: .7, miss: .15, wait: .4}, good: {react: .12, noise: .4, miss: .04, wait: .5}};
window.batch = (np, n, cfg) => Object.fromEntries(Object.entries(SK).map(([k, s]) => {
  const r = Array.from({length: n}, () => run1(np, s, cfg)), med = f => r.map(f).sort((a, b) => a - b)[n >> 1];
  return [k, `time ${med(x => x.t)}s stage ${med(x => x.stage)} (${Math.min(...r.map(x => x.stage))}-${Math.max(...r.map(x => x.stage))}) score ${Math.round(med(x => x.score))} coins ${med(x => x.coins)} first SUPER ${Math.round(med(x => x.sup))}s quakes ${(r.reduce((a, x) => a + x.quakes, 0) / n).toFixed(1)}`];
}));
'ok ' + innerWidth + 'x' + innerHeight;
