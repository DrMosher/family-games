// Delta Drive: driving, controls, cameras, sound and the race.
import * as T from './three.min.js?v=1';
import { loadMap, buildWorld, SUN } from './world.js?v=1';
import { buildCar, SPECS } from './cars.js?v=1';
const $ = i => document.getElementById(i), clamp = (x, a, b) => Math.max(a, Math.min(b, x)), lerp = (a, b, t) => a + (b - a) * t, G = 9.81, MPH = 2.23694;
const KEY = 'delta-drive-1', save = Object.assign({ car: 'ltd', cam: 0, best: {}, sens: 1.6, manual: false, mute: false, look: '', wheels: {} }, (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {} } catch (e) { return {} } })());
const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(save)) } catch (e) {} };
const LOCAL = ['127.0.0.1', 'localhost'].includes(location.hostname), TOUCH = matchMedia('(pointer:coarse)').matches;

// ---------- drawing setup
const renderer = new T.WebGLRenderer({ canvas: $('c'), antialias: true, powerPreference: 'high-performance' });
const gpu = (() => { const g = renderer.getContext(), e = g.getExtension('WEBGL_debug_renderer_info'); return String(g.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : g.RENDERER)) })();
const weak = TOUCH || /Intel|SwiftShader|Basic Render/i.test(gpu), LOOKS = { high: { shadow: 2048, trees: 1, grass: 9, dpr: 1.5 }, light: { shadow: 1024, trees: .5, grass: 3, dpr: TOUCH ? 1.5 : 1 } }, look = save.look || (weak ? 'light' : 'high'), Q = LOOKS[look];
renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = .95; renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFShadowMap;
const scene = new T.Scene(), cam = new T.PerspectiveCamera(60, 1, .08, 9000); let scale = 1, slow = 0, frames = 0;
function size() { renderer.setPixelRatio(Math.min(devicePixelRatio || 1, Q.dpr) * scale); renderer.setSize(innerWidth, innerHeight, false); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix() }
addEventListener('resize', size);

// ---------- the car on the road
let M, W; const START = 350, FINISH = 7250;
const tqAt = (sp, rpm) => { const q = sp.tq; if (rpm <= q[0][0]) return q[0][1]; for (let i = 1; i < q.length; i++) if (rpm <= q[i][0]) return lerp(q[i - 1][1], q[i][1], (rpm - q[i - 1][0]) / (q[i][0] - q[i - 1][0])); return q.at(-1)[1] };
class Car {
  constructor(id) { this.id = id; this.v = buildCar(id); this.sp = this.v.sp; this.v.group.rotation.order = 'YXZ'; scene.add(this.v.group); this.put(START, 0) }
  put(s, d) { const p = M.at(s, d); Object.assign(this, { x: p.x, z: p.z, yaw: p.yaw, vx: 0, vy: 0, r: 0, steer: 0, thr: 0, brk: 0, hb: 0, gear: 1, rpm: this.sp.idle, boost: 0, shiftT: 0, hint: Math.floor(s / 4), road: null, y: p.y, yv: 0, roll: 0, pitch: 0, rollV: 0, pitchV: 0, ax: 0, ay: 0, slipF: 0, slipR: 0, spin: 0, hit: 0, turn: 0, align: 0, surf: 0, stuck: 0 }); this.road = M.onRoad(this.x, this.z, this.hint); this.pose(1) }
  step(dt, manual) {
    const c = this, sp = c.sp, L = sp.axle[0] - sp.axle[1], a = sp.a, b = L - a, av = Math.abs(c.vx);
    c.road = M.onRoad(c.x, c.z, c.hint); c.hint = c.road ? c.road.i : -1; const e = c.road ? c.road.e : 99; c.surf = e < 3.7 ? 0 : e < 5.5 ? 1 : 2; const mu = sp.mu * [1, .74, .56][c.surf];
    // engine and gears
    const ratio = c.gear > 0 ? sp.gears[c.gear - 1] * sp.fin : -sp.gears[0] * sp.fin * .9, road = av / sp.wr * 9.5493 * Math.abs(ratio), slip = c.gear === 1 || c.gear < 0 ? sp.idle + c.thr * (sp.cyl === 8 ? 1300 : 3000) : sp.idle;
    const target = Math.min(sp.red * 1.03, Math.max(road, slip)); c.rpm += (target - c.rpm) * Math.min(1, dt * 14);
    c.boost += ((c.thr > .3 && c.rpm > 2600 ? 1 : 0) - c.boost) * dt * (c.thr > .3 ? 1.7 : 5); c.shiftT = Math.max(0, c.shiftT - dt);
    let tq = tqAt(sp, c.rpm) * (c.tune || 1) * c.thr * (sp.turbo ? .6 + .4 * c.boost : 1); if (road > sp.red || c.shiftT > 0) tq = 0; let F = tq * ratio * .86 / sp.wr; if (c.thr < .05 && av > 2) F -= Math.sign(c.vx) * sp.m * .05 * Math.abs(ratio);
    if (!manual && c.gear > 0 && !c.shiftT) { const up = sp.shift * (.52 + .48 * c.thr); if (road > up && c.gear < sp.gears.length) { c.gear++; c.shiftT = .28 } else if (c.gear > 1) { const lower = av / sp.wr * 9.5493 * sp.gears[c.gear - 2] * sp.fin; if (lower < sp.shift * (.34 + .52 * c.thr)) { c.gear--; c.shiftT = .2 } } }
    // weight on each end
    const Nf = clamp(sp.m * G * b / L - sp.m * c.ax * sp.h / L, sp.m, sp.m * 9), Nr = clamp(sp.m * G * a / L + sp.m * c.ax * sp.h / L, sp.m, sp.m * 9), dir = c.vx < -.3 ? -1 : 1;
    const N0 = sp.m * G / L, mF = mu * (1 - .32 * (Nf / (N0 * b) - 1)), mR = mu * (1 - .32 * (Nr / (N0 * a) - 1));   // extra weight adds grip, but less and less
    const stop = Math.min(1, av / .6) * Math.sign(c.vx); let Ff = (sp.drive === '4' ? F * .5 : 0) - c.brk * sp.brake * mF * Nf * stop, Fr = (sp.drive === '4' ? F * .5 : F) - c.brk * sp.brake * .55 * mR * Nr * stop - c.hb * mu * Nr * .75 * stop;
    const cap = (f, n) => clamp(f, -n, n), wantR = Math.abs(Fr) / (mR * Nr); c.spin += (clamp(wantR - 1, 0, 1.5) - c.spin) * dt * 8; Ff = cap(Ff, mF * Nf); Fr = cap(Fr, mR * Nr);
    const af = Math.atan2(c.vy + a * c.r, Math.max(av, 3)) - c.steer * dir, ar = Math.atan2(c.vy - b * c.r, Math.max(av, 3)), left = (f, n, min) => Math.max(min, Math.sqrt(Math.max(0, 1 - (f / n) ** 2)));
    const Yf = -mF * Nf * Math.sin(1.4 * Math.atan(sp.Bf * af)) * left(Ff, mF * Nf, .45), Yr = -mR * Nr * Math.sin(1.4 * Math.atan(sp.Br * ar)) * left(Fr, mR * Nr, .52) * (1 - .55 * c.hb); c.slipF = Math.abs(af); c.slipR = Math.abs(ar); c.align = Yf / (sp.m * G);
    const p = M.surface(c.x + Math.sin(c.yaw) * 1.5, c.z + Math.cos(c.yaw) * 1.5, c.hint) - M.surface(c.x - Math.sin(c.yaw) * 1.5, c.z - Math.cos(c.yaw) * 1.5, c.hint), hill = -sp.m * G * clamp(p / 3, -.5, .5);
    const cs = Math.cos(c.steer), sn = Math.sin(c.steer), drag = sp.drag * c.vx * av + Math.sign(c.vx) * Math.min(1, av) * sp.m * [.13, .5, 1.25][c.surf], ax = (Ff * cs - Yf * sn + Fr - drag + hill) / sp.m, ay = (Yf * cs + Ff * sn + Yr) / sp.m;
    c.ax += (ax - c.ax) * dt * 12; c.ay += (ay - c.ay) * dt * 12; c.vx += (ax + c.r * c.vy) * dt; c.vy += (ay - c.r * c.vx) * dt; c.r += (a * (Yf * cs + Ff * sn) - b * Yr) / sp.Iz * dt - c.r * .3 * dt;
    if (c.esc && c.vx > 6 && !c.hb) { const K = (1 / sp.Bf - 1 / sp.Br) / (mu * G), lim = .95 * mu * G / c.vx, want = clamp(c.vx * c.steer / (L + K * c.vx * c.vx), -lim, lim); c.r += (want - c.r) * Math.min(1, c.esc * dt); c.vy -= c.vy * Math.min(1, c.esc * .25 * dt) }   // stability help
    const k = clamp((av - 1.5) / 4, 0, 1), rk = c.vx * Math.tan(c.steer) / L; c.r = lerp(rk, c.r, k); c.vy = lerp(rk * b, c.vy, k); if (av < .25 && c.brk > .1 && c.thr < .05) { c.vx = 0; c.vy = 0; c.r = 0 }
    if (!isFinite(c.vx + c.vy + c.r)) { c.vx = c.vy = c.r = 0 }
    const S = Math.sin(c.yaw), C = Math.cos(c.yaw); c.x += (S * c.vx + C * c.vy) * dt; c.z += (C * c.vx - S * c.vy) * dt; c.yaw += c.r * dt; c.turn += c.vx / sp.wr * dt; c.hit = Math.max(0, c.hit - dt * 2);
  }
  shove(nx, nz, depth, bounce, arm = 0) {   // push out along a direction and lose the speed going into it
    const c = this, S = Math.sin(c.yaw), C = Math.cos(c.yaw); c.x += nx * depth; c.z += nz * depth; let wx = S * c.vx + C * c.vy, wz = C * c.vx - S * c.vy; const into = wx * nx + wz * nz; if (into >= 0) return 0;
    wx -= into * (1 + bounce) * nx; wz -= into * (1 + bounce) * nz; wx *= .985; wz *= .985; c.vx = S * wx + C * wz; c.vy = C * wx - S * wz; c.r += arm * (nx * C - nz * S) * -into * .10; c.r = clamp(c.r, -3, 3); c.hit = Math.max(c.hit, clamp(-into / 14, 0, 1)); return -into;
  }
  spots() { const S = Math.sin(this.yaw), C = Math.cos(this.yaw), h = (this.sp.L[0] - this.sp.L[1]) / 2 - .85, m = (this.sp.L[0] + this.sp.L[1]) / 2; return [h, 0, -h].map(o => [this.x + S * (o + m), this.z + C * (o + m), o]) }
  bump() { let hard = 0; for (const [x, z, o] of this.spots()) M.near(x, z, s => { if (s.gone) return; const dx = x - s.x, dz = z - s.z, d = Math.hypot(dx, dz) || .01, R = s.r + .85; if (d >= R) return; if (s.hit < 1) { s.gone = 1; this.vx *= .96; hard = Math.max(hard, 3); return } hard = Math.max(hard, this.shove(dx / d, dz / d, R - d, .22, o)) }); return hard }
  pose(dt) {
    const c = this, sp = c.sp, S = Math.sin(c.yaw), C = Math.cos(c.yaw), hs = []; for (const [z, s] of [[sp.axle[0], 1], [sp.axle[0], -1], [sp.axle[1], 1], [sp.axle[1], -1]]) hs.push(M.surface(c.x + S * z + C * s * sp.track, c.z + C * z - S * s * sp.track, c.hint));
    const L = sp.axle[0] - sp.axle[1], hf = (hs[0] + hs[1]) / 2, hr = (hs[2] + hs[3]) / 2, y = lerp(hr, hf, -sp.axle[1] / L), rough = c.surf * Math.min(1, Math.abs(c.vx) / 12) * .012; if (dt >= 1) { c.y = y; c.gp = -Math.atan((hf - hr) / L); c.gr = 0 }
    const f = 1 - Math.exp(-dt * 22); c.y = Math.max(lerp(c.y, y, f), y - .04); c.gp = lerp(c.gp, -Math.atan((hf - hr) / L), f); c.gr = lerp(c.gr, Math.atan((hs[0] + hs[2] - hs[1] - hs[3]) / 4 / sp.track), f);
    // the body leans on soft springs; the LTD more than the Eclipse
    const n = Math.min(4, Math.ceil(dt / .02)), h = Math.min(dt, .08) / n; for (let i = 0; i < n; i++) { const w = lerp(150, 85, sp.soft), z = lerp(15, 8.5, sp.soft); c.rollV += (w * (c.ay / G * sp.roll * 1.3 - c.roll) - z * c.rollV) * h; c.pitchV += (w * (-c.ax / G * sp.roll * .75 - c.pitch) - z * c.pitchV) * h; c.roll += c.rollV * h; c.pitch += c.pitchV * h }
    const g = c.v.group; g.position.set(c.x, c.y + (Math.random() - .5) * rough, c.z); g.rotation.set(c.gp, c.yaw, c.gr); c.v.body.rotation.set(c.pitch, 0, c.roll + (Math.random() - .5) * rough); c.v.body.position.y = Math.abs(c.roll) * -.12;
    c.v.wheels.forEach(({ h: o, w, front, s }, i) => { if (front) o.rotation.y = c.steer; w.rotation.x = c.turn * 1 % 6.2832 });
    c.v.rim.rotation.z = c === me && inp.dev === 'wheel' ? -(inp.w || 0) * 7.85 : -c.steer * 8;
    c.v.lit.brake.emissiveIntensity = c.brk > .05 || c.hb ? 2.6 : .25;
  }
  mph() { return Math.hypot(this.vx, this.vy) * MPH }
}
// a computer driver: follows the curve, steers back to its lane, and slows for what is coming
function drive(c, skill, lane, pace = 1) {
  const s = c.road ? c.road.s : c.hint * 4, av = Math.max(2, Math.abs(c.vx)), p = M.at(Math.min(M.len - 1, s + av * .12)), i0 = Math.floor(s / 4), kAt = q => { const i = clamp(Math.floor(q / 4), 1, M.N - 2); return (M.cur[i - 1] + M.cur[i] + M.cur[i + 1]) / 3 }, k = kAt(s + av * .22), L = c.sp.axle[0] - c.sp.axle[1];
  let head = p.yaw - (c.yaw + Math.atan2(c.vy, av)); head = Math.atan2(Math.sin(head), Math.cos(head)); const off = lane - (c.road ? c.road.d : lane), want = Math.atan(L * k) + clamp(av * av * k / (c.sp.mu * G), -1, 1) * .82 * (1 / c.sp.Bf - 1 / c.sp.Br) + Math.min(1, 4.2 * L / av) * (head + Math.atan(off * 1.1 / av)) - (c.r - av * k) * .03;
  c.steer += (clamp(want, -c.sp.lock, c.sp.lock) - c.steer) * .1; let v = 90; for (let i = i0; i < Math.min(M.N, i0 + 130); i++) { const q = Math.abs(M.cur[i]); v = Math.min(v, Math.sqrt((q > .0005 ? c.sp.mu * G * skill / q : 1e5) + 2 * 5 * skill * Math.max(0, (i - i0) * 4 - 6))) }
  c.esc = 7; v *= pace; c.thr = clamp((v - c.vx) * .5, 0, 1); c.brk = clamp((c.vx - v) * .35, 0, 1); c.hb = 0;
}

// ---------- controls
const keys = {}, touch = { l: 0, r: 0, g: 0, b: 0 }, inp = { steer: 0, thr: 0, brk: 0, hb: 0, dev: TOUCH ? 'touch' : 'keys', pad: null }; let edge = {}, was = {}, setup = null;
addEventListener('keydown', e => { if (e.repeat) return; keys[e.code] = 1; inp.dev = 'keys'; if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code) && mode !== 'menu') e.preventDefault(); const k = { KeyC: 'cam', KeyR: 'reset', Escape: 'pause', KeyP: 'pause', KeyE: 'up', KeyQ: 'down', KeyM: 'auto' }[e.code]; if (k && !setup) act(k); if (e.code === 'Escape' && setup) endSetup() });
addEventListener('keyup', e => { keys[e.code] = 0 }); addEventListener('blur', () => { for (const k in keys) keys[k] = 0; if (mode === 'race' || mode === 'free') act('pause'); ffb.set(0) });
document.addEventListener('visibilitychange', () => { if (document.hidden && (mode === 'race' || mode === 'free' || mode === 'count')) act('pause') });
document.querySelectorAll('[data-t]').forEach(b => { const k = b.dataset.t, set = v => e => { e.preventDefault(); inp.dev = 'touch'; touch[k] = v; b.classList.toggle('on', !!v) }; b.addEventListener('pointerdown', set(1)); for (const n of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(n, set(0)) });
const isWheel = p => p && (/G29|G920|G923|G27|G25|wheel|racing/i.test(p.id) || /046d.*(c24f|c262|c266|c267|c26e|c26d|c29b|c294)/i.test(p.id)), pads = () => [...navigator.getGamepads?.() || []].filter(Boolean);
// where each control sits when the wheel has not been set up; the setup screen replaces this
const guess = p => ({ steer: { a: 0, s: -1 }, gas: p.axes.length > 5 ? { a: 2, rest: 1, full: -1 } : { a: 1, rest: 1, full: -1 }, brake: p.axes.length > 5 ? { a: 5, rest: 1, full: -1 } : { a: 2, rest: 1, full: -1 }, up: 4, down: 5, guess: 1 });
const pedal = (p, m, seen) => { if (!m) return 0; if (m.b != null) return p.buttons[m.b]?.value || 0; const v = p.axes[m.a] ?? m.rest; if (v === 0 && !seen[m.a]) return 0; seen[m.a] = 1; return clamp(((v - m.rest) / (m.full - m.rest) - .03) / .94, 0, 1) }, seen = {};
function readPads(dt) {
  let p = null; for (const q of pads()) { const busy = q.buttons.some(b => b.pressed) || q.axes.some((a, i) => Math.abs(a - (q.rest?.[i] ?? 0)) > .3); if (isWheel(q)) { p = q; break } if (!p || busy) p = q }
  inp.pad = p; if (!p) { if (inp.dev === 'pad' || inp.dev === 'wheel') { inp.dev = 'keys'; if (mode === 'race' || mode === 'free') act('pause') } return }
  const wheel = isWheel(p) || !!save.wheels[p.id], on = i => !!p.buttons[i]?.pressed, now = {};
  if (wheel) {
    const m = save.wheels[p.id] || guess(p), sv = p.axes[m.steer.a] || 0, gas = pedal(p, m.gas, seen), br = pedal(p, m.brake, seen); if (Math.abs(sv) > .04 || gas > .08 || br > .08 || p.buttons.some(b => b.pressed)) inp.dev = 'wheel';
    if (inp.dev === 'wheel') { inp.w = sv * m.steer.s; inp.steer = clamp(inp.w * .87 * save.sens, -1, 1); inp.thr = gas; inp.brk = br; inp.hb = on(m.hand ?? 0) ? 1 : 0; now.up = on(m.up); now.down = on(m.down); now.cam = on(m.cam ?? 3); now.reset = on(m.reset ?? 2); now.pause = on(9); now.go = on(0) }
  } else {
    if (p.buttons.some(b => b.pressed) || Math.abs(p.axes[0]) > .25) inp.dev = 'pad';
    if (inp.dev === 'pad') { const x = p.axes[0], q = Math.abs(x) < .09 ? 0 : (Math.abs(x) - .09) / .91; inp.steer += (-Math.sign(x) * q ** 1.5 - inp.steer) * Math.min(1, dt * 9); inp.thr = p.buttons[7]?.value || 0; inp.brk = p.buttons[6]?.value || 0; inp.hb = on(2) ? 1 : 0; now.up = on(5); now.down = on(4); now.cam = on(3); now.reset = on(8); now.pause = on(9); now.go = on(0); now.left = on(14); now.right = on(15) }
  }
  if (!setup) for (const k in now) if (now[k] && !was[k]) act(k, 1); was = now;
}
function readInput(dt) {
  readPads(dt); if (inp.dev === 'wheel' || inp.dev === 'pad') return;
  const t = inp.dev === 'touch', l = t ? touch.l : keys.ArrowLeft || keys.KeyA, r = t ? touch.r : keys.ArrowRight || keys.KeyD, want = (l ? 1 : 0) - (r ? 1 : 0), rate = want ? (Math.sign(want) === -Math.sign(inp.steer) ? 6 : 2.4) : 4.2;
  inp.steer += clamp(want - inp.steer, -rate * dt, rate * dt); const g = t ? touch.g : keys.ArrowUp || keys.KeyW, b = t ? touch.b : keys.ArrowDown || keys.KeyS; inp.thr += clamp((g ? 1 : 0) - inp.thr, -6 * dt, 3.5 * dt); inp.brk += clamp((b ? 1 : 0) - inp.brk, -8 * dt, 4 * dt); inp.hb = keys.Space ? 1 : 0;
}
function applyInput(c, dt) {
  const sp = c.sp, L = sp.axle[0] - sp.axle[1], v = Math.max(1, Math.abs(c.vx)); let want; c.esc = inp.dev === 'wheel' ? .7 : 3;
  if (inp.dev === 'wheel') want = inp.steer * sp.lock; else { const m = Math.min(sp.lock, L * sp.mu * G * 1.05 / (v * v) + .075); want = inp.steer * m; if (c.vx > 8) want += clamp(Math.atan2(c.vy, c.vx) * .45, -.2, .2) }   // keys, touch and pads get help catching a slide
  c.steer += (clamp(want, -sp.lock, sp.lock) - c.steer) * Math.min(1, dt * (inp.dev === 'wheel' ? 30 : 14));
  let t = inp.thr, b = inp.brk; if (!save.manual) { if (c.gear > 0 && b > .3 && c.vx < .5 && t < .1) c.gear = -1; else if (c.gear < 0 && t > .1 && c.vx > -1) c.gear = 1 } if (c.gear < 0 && !save.manual) [t, b] = [b, t]; c.thr = t; c.brk = b; c.hb = inp.hb;
}

// ---------- force feedback, straight to the wheel over USB (Chrome or Edge on a PC). Off until asked for.
const ffb = {
  dev: null, last: 0, busy: false, level: 0, sign: 1,
  async connect() {
    if (this.dev) { this.sign *= -1; return 'Flipped the direction. The wheel should pull back toward straight while you drive.' }
    if (!navigator.hid) return 'This browser cannot do force feedback. Use Chrome or Edge on a PC.';
    try {
      const [d] = await navigator.hid.requestDevice({ filters: [0xc266, 0xc24f, 0xc29b].map(productId => ({ vendorId: 0x046d, productId })) }); if (!d) return 'No wheel picked. The Xbox version of the G923 is not supported here yet.'; if (!d.opened) await d.open(); this.dev = d;
      await this.send([0xf5, 0, 0, 0, 0, 0, 0]); await this.send([0xf8, 0x81, 0x84, 0x03, 0, 0, 0]); return 'Force feedback is on, gently. If the wheel pulls the wrong way, press this button again.';   // turn off the built-in centering, allow 900 degrees
    } catch (e) { this.dev = null; return 'The wheel would not open (' + e.message + '). Close Logitech G HUB and try again.' }
  },
  send(b) { return this.dev.sendReport(0, new Uint8Array(b)) },
  set(f) { this.level = f; if (!this.dev || this.busy) return; const v = clamp(Math.round(128 - clamp(f * this.sign, -.4, .4) * 127), 1, 255); if (v === this.last) return; this.last = v; this.busy = true; this.send([0x11, 0x08, v, 0x80, 0, 0, 0]).catch(() => { this.dev = null }).finally(() => { this.busy = false }) }
};
addEventListener('pagehide', () => ffb.set(0));

// ---------- wheel setup: watch what moves instead of guessing
const STEPS = [['steer', 'Turn the wheel about a quarter turn to the LEFT and hold it'], ['center', 'Now straighten the wheel'], ['gas', 'Press the GAS all the way down, then let go'], ['brake', 'Press the BRAKE all the way down, then let go'], ['up', 'Pull the RIGHT paddle (shift up)'], ['down', 'Pull the LEFT paddle (shift down)']];
function startSetup() { const p = inp.pad || pads()[0]; if (!p) { $('mmsg').textContent = 'No wheel or controller seen yet. Plug it in, press any button on it, and try again.'; return } setup = { i: 0, p: p.index, id: p.id, base: [...p.axes], map: {}, t: 0, far: null, wait: .6 }; $('wid').textContent = p.id; $('setup').hidden = false; showStep() }
function showStep() { $('wstep').textContent = STEPS[setup.i][1]; $('wnum').textContent = `Step ${setup.i + 1} of ${STEPS.length}`; const p = navigator.getGamepads()[setup.p]; if (p) { setup.base = [...p.axes]; setup.btn = p.buttons.map(b => b.pressed) } setup.far = null; setup.t = 0 }
function endSetup(ok) { if (ok) { save.wheels[setup.id] = setup.map; keep(); $('mmsg').textContent = 'Wheel is set up and remembered on this device.' } setup = null; $('setup').hidden = true; $('wbars').innerHTML = '' }
function runSetup(dt) {
  const p = navigator.getGamepads()[setup.p]; if (!p) { endSetup(); $('mmsg').textContent = 'The wheel was unplugged.'; return } setup.wait -= dt; const m = setup.map, k = STEPS[setup.i][0], used = [m.steer?.a, k === 'brake' ? m.gas?.a : null], next = () => { setup.i++; setup.wait = .5; if (setup.i >= STEPS.length) endSetup(1); else showStep() };
  $('wbars').innerHTML = p.axes.map((a, i) => `<i style="--v:${((a + 1) / 2 * 100).toFixed(0)}%">${i}</i>`).join(''); if (setup.wait > 0) { setup.base = [...p.axes]; return }
  if (k === 'steer') { let bi = -1, bd = .12; p.axes.forEach((a, i) => { const d = Math.abs(a - setup.base[i]); if (d > bd && Math.abs(setup.base[i]) < .6) { bd = d; bi = i } }); if (bi >= 0) { setup.t += dt; if (setup.t > .7) { m.steer = { a: bi, s: Math.sign(p.axes[bi] - setup.base[bi]) }; next() } } else setup.t = 0 }
  else if (k === 'center') { if (Math.abs(p.axes[m.steer.a]) < .05) { setup.t += dt; if (setup.t > .5) next() } else setup.t = 0 }
  else if (k === 'gas' || k === 'brake') {
    if (!setup.far) { let bi = -1, bd = .9; p.axes.forEach((a, i) => { if (used.includes(i)) return; const d = Math.abs(a - setup.base[i]); if (d > bd) { bd = d; bi = i } }); if (bi >= 0) setup.far = { a: bi, full: p.axes[bi], from: setup.base[bi] }; else { const b = p.buttons.findIndex((b, i) => b.value > .9 && !setup.btn[i]); if (b >= 0) setup.far = { b } } }
    else if (setup.far.b != null) { if (p.buttons[setup.far.b].value < .1) { m[k] = { b: setup.far.b }; next() } }
    else { const f = setup.far, v = p.axes[f.a]; if (Math.abs(v - f.from) > Math.abs(f.full - f.from)) f.full = v; if (Math.abs(v - f.full) > 1.2 || Math.abs(v - f.full) > .8 && Math.abs(v - (setup.lastv ?? 9)) < .002) { setup.t += dt; if (setup.t > .35) { m[k] = { a: f.a, rest: v, full: f.full }; next() } } setup.lastv = v }
  } else { const b = p.buttons.findIndex((b, i) => b.pressed && !setup.btn[i]); if (b >= 0) { m[k] = b; next() } }
}

// ---------- sound, all made here
let ac, snd; function audio() {
  if (ac) { ac.resume(); return } const A = window.AudioContext || window.webkitAudioContext; if (!A) return; ac = new A(); const out = ac.createGain(); out.gain.value = save.mute ? 0 : .5; const lim = ac.createDynamicsCompressor(); out.connect(lim); lim.connect(ac.destination);
  const nb = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate), d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const noise = (type, f, q) => { const s = ac.createBufferSource(), b = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = nb; s.loop = true; b.type = type; b.frequency.value = f; b.Q.value = q; g.gain.value = 0; s.connect(b); b.connect(g); g.connect(out); s.start(); return { b, g } };
  const engine = () => { const f = ac.createBiquadFilter(), g = ac.createGain(), sh = ac.createWaveShaper(), k = new Float32Array(257); for (let i = 0; i < 257; i++) k[i] = Math.tanh((i / 128 - 1) * 2.4); sh.curve = k; f.type = 'lowpass'; g.gain.value = 0; sh.connect(f); f.connect(g); g.connect(out); const os = [[.5, 'sine', .55], [1, 'sawtooth', .38], [1.5, 'triangle', .22], [2, 'sawtooth', .13], [.25, 'triangle', .3]].map(([m, t, a]) => { const o = ac.createOscillator(), q = ac.createGain(); o.type = t; q.gain.value = a; o.connect(q); q.connect(sh); o.start(); return { o, m, q } }); return { f, g, os } };
  const wh = ac.createOscillator(), wg = ac.createGain(); wh.type = 'sine'; wg.gain.value = 0; wh.connect(wg); wg.connect(out); wh.start();
  snd = { out, me: engine(), him: engine(), wind: noise('lowpass', 500, .4), tire: noise('bandpass', 1050, 5), grit: noise('lowpass', 260, .8), wh, wg };
}
function thump(v) { if (!snd) return; const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain(); o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(38, t + .2); g.gain.setValueAtTime(clamp(v / 12, .1, .9), t); g.gain.exponentialRampToValueAtTime(.001, t + .3); o.connect(g); g.connect(snd.out); o.start(t); o.stop(t + .32) }
function beep(f, l = .16) { if (!snd) return; const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain(); o.type = 'square'; o.frequency.value = f; g.gain.setValueAtTime(.12, t); g.gain.exponentialRampToValueAtTime(.001, t + l); o.connect(g); g.connect(snd.out); o.start(t); o.stop(t + l) }
function hum(live) {
  if (!snd) return; const t = ac.currentTime, set = (p, v, k = .05) => p.setTargetAtTime(v, t, k), eng = (e, c, vol) => { const f = c.rpm / 60 * c.sp.cyl / 2, v8 = c.sp.cyl === 8; for (const { o, m } of e.os) set(o.frequency, f * m); set(e.f.frequency, (v8 ? 170 : 330) + c.thr * (v8 ? 620 : 1500) + c.rpm * (v8 ? .09 : .16)); set(e.g.gain, vol * (.15 + c.thr * .23 + c.rpm / c.sp.red * .10)) };
  if (!live) { for (const g of [snd.me.g, snd.him.g, snd.wind.g, snd.tire.g, snd.grit.g, snd.wg]) set(g.gain, 0); return }
  eng(snd.me, me, 1); const d = him && him.on ? Math.hypot(him.x - me.x, him.z - me.z) : 999; if (him) eng(snd.him, him, clamp(1 - d / 90, 0, 1) ** 2 * .7); const v = Math.hypot(me.vx, me.vy), sl = Math.max(me.slipF - .13, me.slipR - .11, me.spin * .25 - .03, 0);
  set(snd.wind.g.gain, clamp(v / 60, 0, 1) ** 2 * .34); set(snd.wind.b.frequency, 260 + v * 16); set(snd.tire.g.gain, me.surf === 0 && v > 4 ? clamp(sl * 3.4, 0, .34) : 0); set(snd.tire.b.frequency, 820 + v * 9); set(snd.grit.g.gain, me.surf ? clamp(v / 26, 0, 1) * .55 : 0); set(snd.wg.gain, me.sp.turbo ? me.boost * me.thr * .018 : 0); set(snd.wh.frequency, 2600 + me.rpm * .75);
}

// ---------- the race
let mode = 'load', prev = 'menu', me, him, cars, clock = 0, count = 0, result = null, idleT = 0, msgT = 0, camYaw = 0, camY = 0, wrong = 0, shake = 0; const CAMS = ['Chase', 'Hood', 'Driver'];
const fmt = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`; function say(t, s = 2) { $('msg').textContent = t; msgT = s }
function setMode(m) { prev = mode; mode = m; document.body.dataset.mode = m; $('menu').hidden = m !== 'menu'; $('pause').hidden = m !== 'pause'; $('done').hidden = m !== 'done'; $('hud').hidden = !['count', 'race', 'free', 'pause', 'done'].includes(m); if (m !== 'race' && m !== 'free' && m !== 'count') ffb.set(0) }
function menu() { setMode('menu'); $('mmsg').textContent = window.MG && !MG.players()[0] ? 'Sign in on the home page to get on the leaderboard.' : ''; pick(save.car); me.put(START + 6, 0); him.v.group.visible = false; him.on = false; views(1); bestLine() }
function pick(id) { save.car = id; keep(); for (const k in cars) cars[k].v.group.visible = k === id; me = cars[id]; him = cars[id === 'ltd' ? 'gsx' : 'ltd']; me.put(START + 6, 0); $('cname').textContent = me.sp.name; $('csub').textContent = me.sp.sub; bestLine() }
function bestLine() { const b = save.best[me.id]; $('best').textContent = b ? 'Your best: ' + fmt(b) : 'No time yet' }
function begin(race) {
  audio(); for (const q of W.gone || []) q.gone = 0; if (!race) { me.put(START, -1.8); him.on = false; him.v.group.visible = false; setMode('free'); say('Free drive. Go anywhere.', 3) }
  else { if (window.MGO) MGO.play('delta-drive'); me.put(START - 6, -1.8); him.put(START - 6, 1.8); him.on = true; him.tune = him.id === 'ltd' ? 1.5 : 1; me.tune = 1; him.lane = 1.8; him.v.group.visible = true; clock = 0; count = 3.6; result = null; setMode('count') } inp.steer = inp.thr = inp.brk = 0; camYaw = me.yaw; camY = 0; views(); fresh = 1;
}
function views(menuCam) { const d = save.cam === 2 && !menuCam && mode !== 'menu'; me.v.cab.visible = !d; me.v.inn.visible = d; him.v.cab.visible = true; him.v.inn.visible = false }
function toRoad() { let s = me.road ? me.road.s : 0; if (!me.road) { let b = 1e18; M.R.forEach((p, i) => { const d = (p[0] - me.x) ** 2 + (p[1] - me.z) ** 2; if (d < b) { b = d; s = i * 4 } }) } me.put(clamp(s, 12, M.len - 40), -1.8); camYaw = me.yaw; fresh = 1 }
function act(k) {
  if (mode === 'menu') { if (k === 'go') begin(1); if (k === 'left' || k === 'right' || k === 'up' || k === 'down') pick(save.car === 'ltd' ? 'gsx' : 'ltd'); return }
  if (mode === 'done') { if (k === 'go') begin(1); if (k === 'pause') menu(); return } if (mode === 'pause') { if (k === 'pause' || k === 'go') resume(); return }
  if (!['race', 'free', 'count'].includes(mode)) return;
  if (k === 'pause') { hold = mode; setMode('pause'); $('pinfo').textContent = `Picture: ${look}, ${Math.round(scale * 100)}% · ${fps.toFixed(0)} frames a second · ${gpu.replace(/^ANGLE \(|, Direct3D.*$|\)$/g, '').replace(/\(0x[0-9a-fA-F]+\)/, '')}`; hum(0) }
  if (k === 'cam') { save.cam = (save.cam + 1) % 3; keep(); views(); say(CAMS[save.cam] + ' view', 1) } if (k === 'reset' && mode !== 'count') { toRoad(); say('Back on the road', 1) }
  if (k === 'auto') { save.manual = !save.manual; keep(); say(save.manual ? 'Manual shifting' : 'Automatic', 1.4); if (!save.manual && me.gear < 1) me.gear = 1; labels() }
  if (k === 'up' || k === 'down') { if (!save.manual) { save.manual = true; keep(); labels(); say('Manual shifting. Pause to go back to automatic.', 2.5) } const g = me.gear + (k === 'up' ? 1 : -1), n = g === 0 ? (k === 'up' ? 1 : -1) : g; if (n < 0 && me.vx > 3 || n > me.sp.gears.length || n < -1) return; if (k === 'down' && n > 0 && Math.abs(me.vx) / me.sp.wr * 9.55 * me.sp.gears[n - 1] * me.sp.fin > me.sp.red * 1.05) return; me.gear = n; me.shiftT = .16 }
}
let hold = 'race', fresh = 1, fps = 60; function resume() { audio(); setMode(hold); last = performance.now() }
function finish(won) {
  const b = save.best[me.id], nb = won !== null && (!b || clock < b); if (nb) { save.best[me.id] = clock; keep() } if (won !== null && window.MG) MG.result('delta-drive', MG.players()[0]?.id, { time: clock }); result = { won, t: clock }; setMode('done'); $('dtitle').textContent = won ? 'You win!' : `The ${him.id === 'ltd' ? 'LTD' : 'Eclipse'} got you`; $('dtime').textContent = fmt(clock); $('dbest').textContent = nb ? (b ? `New best, ${(b - clock).toFixed(2)} s faster` : 'Your first time on the board') : `Your best is ${fmt(b)}`; beep(won ? 880 : 300, .5);
}
const STEP = 1 / 240; let acc = 0;
function sim(dt) {
  acc = Math.min(acc + dt, .1); const go = mode === 'race' || mode === 'free';
  while (acc >= STEP) {
    acc -= STEP; if (go) applyInput(me, STEP); else if (mode === 'done') { me.thr = 0; me.brk = .5; me.hb = 0 } else { me.thr = me.brk = 0 }
    if (mode === 'count') { me.rpm += ((me.sp.idle + inp.thr * (me.sp.red - me.sp.idle) * .7) - me.rpm) * STEP * 6; continue } me.step(STEP, save.manual && go);
    if (him.on) { if (mode === 'race' || mode === 'done') { const hs = him.road ? him.road.s : 0, ms = me.road ? me.road.s : 0, gap = ms - hs, dd = me.road && him.road ? me.road.d - him.road.d : 9; let lane = -1.7; if (gap > -4 && gap < 26 && me.road) lane = me.road.d > 0 ? -1.9 : 1.9; him.lane = lerp(him.lane ?? 1.8, lane, STEP * .9); if (hs > FINISH + 60) { him.thr = 0; him.brk = .6 } else drive(him, .76, him.lane, (him.id === 'gsx' ? .90 : 1) * clamp(1 + gap / 1100, .84, 1.05)); him.step(STEP); if (Math.abs(gap) < 7 && Math.abs(dd) < 3) touchCars() } }
  }
  if (mode === 'count') return; const hd = me.bump(); if (hd > 1.5) { thump(hd); shake = Math.min(1, hd / 12) } if (him.on) him.bump();
}
function touchCars() { for (const [ax, az, o] of me.spots()) for (const [bx, bz, p] of him.spots()) { const dx = ax - bx, dz = az - bz, d = Math.hypot(dx, dz) || .01; if (d >= 1.72) continue; const nx = dx / d, nz = dz / d, e = (1.72 - d) / 2, S = Math.sin, C = Math.cos, va = [S(me.yaw) * me.vx + C(me.yaw) * me.vy, C(me.yaw) * me.vx - S(me.yaw) * me.vy], vb = [S(him.yaw) * him.vx + C(him.yaw) * him.vy, C(him.yaw) * him.vx - S(him.yaw) * him.vy], rel = (va[0] - vb[0]) * nx + (va[1] - vb[1]) * nz; me.x += nx * e; me.z += nz * e; him.x -= nx * e; him.z -= nz * e; if (rel >= 0) continue; const j = -1.3 * rel / (1 / me.sp.m + 1 / him.sp.m); for (const [c, s, v] of [[me, 1, va], [him, -1, vb]]) { const wx = v[0] + s * nx * j / c.sp.m, wz = v[1] + s * nz * j / c.sp.m; c.vx = S(c.yaw) * wx + C(c.yaw) * wz; c.vy = C(c.yaw) * wx - S(c.yaw) * wz } if (-rel > 1) { thump(-rel * 1.4); shake = Math.min(1, -rel / 8) } } }

const tv = new T.Vector3(), tl = new T.Vector3();
function camera(dt) {
  const c = me, S = Math.sin, C = Math.cos, v = Math.abs(c.vx); let fov = 60; shake = Math.max(0, shake - dt * 3); const sh = shake * .12 * (Math.random() - .5);
  if (mode === 'menu' || mode === 'done') { idleT += dt * .16; const a = c.yaw + 2.55 + S(idleT) * .75, d = c.id === 'ltd' ? 7.2 : 6.2; const narrow = clamp(1.5 / cam.aspect, 1, 2); tv.set(c.x - S(a) * d * narrow, 0, c.z - C(a) * d * narrow); tv.y = Math.max(M.surface(tv.x, tv.z) + .7, c.y + 1.35); cam.position.lerp(tv, fresh ? 1 : 1 - Math.exp(-dt * 3)); cam.up.set(0, 1, 0); const k = cam.aspect > 1.2 && mode === 'menu' ? 1.35 : 0; tl.set(c.x + C(a) * k, c.y + .55, c.z - S(a) * k); cam.lookAt(tl); fov = 42 }
  else if (save.cam === 0) {
    const drift = c.vx > 4 ? Math.atan2(c.vy, c.vx) : 0; let want = c.yaw + drift * .5, d = want - camYaw; d = Math.atan2(S(d), C(d)); camYaw += d * (fresh ? 1 : 1 - Math.exp(-dt * (c.vx < -1 ? 2 : 6))); const back = (c.id === 'ltd' ? 6.9 : 6.0) + v * .022, hy = c.id === 'ltd' ? 2.15 : 1.95; tv.set(c.x - S(camYaw) * back, 0, c.z - C(camYaw) * back); const gy = Math.max(M.surface(tv.x, tv.z) + .6, c.y + hy); camY = fresh ? gy : lerp(camY, gy, 1 - Math.exp(-dt * 7)); cam.position.set(tv.x + sh, camY + sh, tv.z); cam.up.set(0, 1, 0); tl.set(c.x + S(camYaw) * 7, c.y + 1.0, c.z + C(camYaw) * 7); cam.lookAt(tl); fov = 56 + clamp(v / 55, 0, 1) * 15
  } else { const b = c.v.body; b.updateWorldMatrix(true, false); const e = c.sp.eye; if (save.cam === 1) { tv.set(0, c.id === 'ltd' ? 1.20 : 1.12, .75); tl.set(0, 1.0, 14) } else { tv.set(...e); tl.set(e[0] - C(0) * 0 + c.steer * 1.6, e[1] - .50, 14) } b.localToWorld(tv); b.localToWorld(tl); cam.up.set(S(c.roll * .5) * C(c.yaw) * -1, 1, S(c.roll * .5) * S(c.yaw)).normalize(); cam.position.copy(tv); cam.position.y += sh * .5; cam.lookAt(tl); fov = (save.cam === 1 ? 62 : 64) + clamp(v / 60, 0, 1) * 7 }
  if (cam.aspect < 1) fov = Math.min(95, fov * 1.35); if (Math.abs(cam.fov - fov) > .05) { cam.fov = lerp(cam.fov, fov, fresh ? 1 : 1 - Math.exp(-dt * 4)); cam.updateProjectionMatrix() } fresh = 0;
  // the sun's shadow follows the car, moved in whole steps so edges do not crawl
  const st = 124 / (Q.shadow || 1024) * 8, fx = Math.round((c.x + S(c.yaw) * 24) / st) * st, fz = Math.round((c.z + C(c.yaw) * 24) / st) * st; W.sun.target.position.set(fx, c.y, fz); W.sun.position.set(fx + SUN.x * 210, c.y + SUN.y * 210, fz + SUN.z * 210);
}
// ---------- dials, map
const gc = $('dial'), g2 = gc.getContext('2d'), mc = $('map'), m2 = mc.getContext('2d'); let mapBase, mb, hudT = 0;
function makeMap() { const xs = M.R.map(p => p[0]), zs = M.R.map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs), k = Math.min((mc.width - 28) / (x1 - x0), (mc.height - 28) / (z1 - z0)); mb = p => [14 + (p.x - x0) * k + (mc.width - 28 - (x1 - x0) * k) / 2, 14 + (p.z - z0) * k]; mapBase = document.createElement('canvas'); mapBase.width = mc.width; mapBase.height = mc.height; const g = mapBase.getContext('2d'); for (const [w, c] of [[9, 'rgba(0,0,0,.55)'], [4, '#f3efe2']]) { g.lineWidth = w; g.strokeStyle = c; g.lineJoin = g.lineCap = 'round'; g.beginPath(); for (let s = START; s <= FINISH; s += 20) { const q = mb(M.at(s)); g.lineTo(...q) } g.stroke() } const f = mb(M.at(FINISH)); g.fillStyle = '#fff'; g.fillRect(f[0] - 6, f[1] - 6, 12, 12); g.fillStyle = '#111'; g.fillRect(f[0] - 6, f[1] - 6, 6, 6); g.fillRect(f[0], f[1], 6, 6) }
function hud(dt) {
  if ((hudT -= dt) > 0) return; hudT = .033; const w = gc.width, r = w / 2, sp = me.sp; g2.clearRect(0, 0, w, w); g2.fillStyle = 'rgba(12,14,16,.62)'; g2.beginPath(); g2.arc(r, r, r - 4, 0, 7); g2.fill(); const A = v => 2.35 + clamp(v, 0, 1.04) * 4.7, red = sp.red / (sp.cyl === 8 ? 5000 : 8000), max = sp.cyl === 8 ? 5 : 8, rp = me.rpm / 1000 / max;
  g2.lineWidth = 14; g2.strokeStyle = 'rgba(255,255,255,.16)'; g2.beginPath(); g2.arc(r, r, r - 24, A(0), A(1)); g2.stroke(); g2.strokeStyle = 'rgba(230,60,40,.75)'; g2.beginPath(); g2.arc(r, r, r - 24, A(red), A(1)); g2.stroke(); g2.strokeStyle = rp > red * .97 ? '#ff5038' : '#ffb347'; g2.beginPath(); g2.arc(r, r, r - 24, A(0), A(rp)); g2.stroke();
  g2.fillStyle = '#e8e4da'; g2.textAlign = 'center'; g2.font = '700 17px Arial'; for (let i = 0; i <= max; i++) { const a = A(i / max); g2.fillText(i, r + Math.cos(a) * (r - 48), r + Math.sin(a) * (r - 48) + 6) } g2.fillStyle = '#fff'; g2.font = '800 78px Arial'; g2.fillText(Math.round(me.mph()), r, r + 24); g2.font = '700 18px Arial'; g2.fillStyle = '#cfc9bb'; g2.fillText('MPH', r, r + 48); g2.font = '800 34px Arial'; g2.fillStyle = '#ffb347'; g2.fillText(me.gear < 0 ? 'R' : (save.manual ? '' : 'D') + me.gear, r, r + 92);
  m2.clearRect(0, 0, mc.width, mc.height); m2.drawImage(mapBase, 0, 0); for (const [c, col] of [[him, him.sp.paint], [me, me.sp.paint]]) { if (c === him && !him.on) continue; const q = mb(c); m2.fillStyle = col; m2.strokeStyle = '#fff'; m2.lineWidth = 3; m2.beginPath(); m2.arc(...q, c === me ? 8 : 6, 0, 7); m2.fill(); m2.stroke() }
  if (mode === 'race' || mode === 'count') { $('time').textContent = fmt(clock); const a = me.road ? me.road.s : 0, b = him.road ? him.road.s : 0; $('pos').textContent = mode === 'count' ? '' : a >= b ? '1st' : '2nd'; $('left').textContent = `${Math.max(0, (FINISH - a) / 1609.34).toFixed(1)} mi to go` } else if (mode === 'free') { $('time').textContent = 'Free drive'; $('pos').textContent = ''; $('left').textContent = '' }
  if (save.cam === 2) me.v.gauges(me.mph(), me.rpm);
}
let last = 0;
function frame(now) {
  requestAnimationFrame(frame); const real = Math.min(.25, (now - last) / 1000 || .016), dt = Math.min(.1, real); last = now; readInput(dt); if (setup) runSetup(dt);
  if (mode !== 'pause') {
    if (mode === 'count') { const a = Math.ceil(count - .6); count -= dt; const b = Math.ceil(count - .6); if (b !== a && b >= 0) beep(b ? 440 : 880, b ? .16 : .5); $('big').textContent = b > 0 ? b : ''; if (count <= .6) { $('big').textContent = 'GO!'; setMode('race'); setTimeout(() => $('big').textContent = '', 900) } }
    if (mode !== 'menu') sim(dt); if (mode === 'race') { clock += dt; if (me.road && me.road.s >= FINISH) finish(!(him.road && him.road.s >= me.road.s)) }
    if (mode === 'race' || mode === 'free') {
      const wl = M.water(me.x, me.z); if (wl === wl && M.surface(me.x, me.z) < wl - .9) { toRoad(); say('Splash! Back on the road.', 2) } if (me.x < M.x0 + 40 || me.x > M.x1 - 60 || me.z < M.z0 + 40 || me.z > M.z1 - 60 || me.road && (me.road.s < 6 || me.road.s > M.len - 10)) { toRoad(); say('End of the map', 2) }
      const p = me.road && me.road.e < 12 ? M.at(me.road.s) : null, back = p && me.vx > 4 && Math.sin(me.yaw) * p.dx + Math.cos(me.yaw) * p.dz < -.3; wrong = back && mode === 'race' ? wrong + dt : 0; if (wrong > 1.2) say('Wrong way', .3);
      const buzz = me.surf ? (Math.random() - .5) * .16 * Math.min(1, me.vx / 12) : 0; ffb.set(clamp(-me.align * 1.15, -.36, .36) * Math.min(1, Math.abs(me.vx) / 7) + buzz);
    }
    me.pose(dt); if (him.on) him.pose(dt); W.wind.value += dt; for (const f of W.update) f(dt); camera(dt); W.grassAt(me.road ? me.road.s : -999); if (mode !== 'menu') hud(dt); if (msgT > 0 && (msgT -= dt) <= 0) $('msg').textContent = ''; hum(['race', 'free', 'count'].includes(mode)); renderer.render(scene, cam);
  }
  // drop the sharpness a little if this device cannot keep up
  fps = lerp(fps, 1 / Math.max(.004, real), .04); frames++; if (!LOCAL && frames > 150 && !document.hidden) { slow = fps < 43 ? slow + 1 : 0; if (slow > 90 && scale > .55) { scale -= .12; slow = 0; frames = 60; size() } }
}
function labels() { $('oshift').textContent = save.manual ? 'Shifting: manual' : 'Shifting: automatic'; $('osens').textContent = 'Wheel: ' + { 1: 'real (slow)', 1.6: 'normal', 2.4: 'quick' }[save.sens]; $('osnd').textContent = save.mute ? 'Sound: off' : 'Sound: on'; $('olook').textContent = 'Picture: ' + look }
const on = (i, f) => $(i).addEventListener('click', e => { audio(); f(e); e.currentTarget?.blur?.() });
on('race', () => begin(1)); on('free', () => begin(0)); on('prevc', () => pick(save.car === 'ltd' ? 'gsx' : 'ltd')); on('nextc', () => pick(save.car === 'ltd' ? 'gsx' : 'ltd')); on('wheel', startSetup); on('wcancel', () => endSetup()); on('force', async () => { $('mmsg').textContent = await ffb.connect() });
on('oshift', () => { save.manual = !save.manual; if (!save.manual && me.gear < 1) me.gear = 1; keep(); labels() }); on('osens', () => { save.sens = { 1: 1.6, 1.6: 2.4, 2.4: 1 }[save.sens] || 1.6; keep(); labels() }); on('osnd', () => { save.mute = !save.mute; if (snd) snd.out.gain.value = save.mute ? 0 : .5; keep(); labels() }); on('olook', () => { save.look = look === 'high' ? 'light' : 'high'; keep(); location.reload() });
on('resume', resume); on('again', () => begin(hold !== 'free')); on('tomenu', menu); on('dagain', () => begin(1)); on('dmenu', menu); on('bpause', () => act('pause')); on('bcam', () => act('cam')); on('breset', () => act('reset'));
addEventListener('gamepadconnected', e => { const w = isWheel(e.gamepad); if (mode === 'menu') $('mmsg').textContent = w ? (save.wheels[e.gamepad.id] ? 'Wheel ready.' : 'Wheel found. Press "Set up wheel" first; it takes about 20 seconds.') : 'Controller ready.' });
(async () => {
  try {
    size(); M = await loadMap(); $('loadt').textContent = 'Planting trees…'; await new Promise(r => setTimeout(r, 30)); W = buildWorld(M, scene, renderer, Q); W.banner(START, 'DELTA DRIVE', '#1d4f3a'); W.banner(FINISH, 'FINISH', '#7a1c1c');
    cars = { ltd: new Car('ltd'), gsx: new Car('gsx') }; if (TOUCH) document.body.classList.add('touch'); makeMap(); labels(); pick(SPECS[save.car] ? save.car : 'ltd'); menu(); fresh = 1; camera(.016); renderer.compile(scene, cam); $('load').hidden = true; requestAnimationFrame(t => { last = t; frame(t) });
    if (LOCAL) window.DD = { M, W, cars, scene, cam, renderer, save, inp, begin, menu, drive, act, sim, camera, gpu, FINISH, START, STEP, get me() { return me }, get him() { return him }, get mode() { return mode }, get clock() { return clock }, get fps() { return fps }, setFresh() { fresh = 1 }, views };
  } catch (e) { console.error(e); $('loadt').textContent = 'It would not load: ' + e.message + '. Check the connection and refresh.' }
})();
