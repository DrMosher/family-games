// The two cars, built in code. Forward is +z, up is +y, left is +x. Sizes in metres.
// Each body is a skin stretched over cross-sections; windows, trim and door lines are painted on in side and top views.
import * as T from './three.min.js?v=1';
const lerp = (a, b, t) => a + (b - a) * t, clamp = (x, a, b) => Math.max(a, Math.min(b, x));
// a smooth line through [z, value] points
function curve(pts) { pts = pts.slice().sort((a, b) => a[0] - b[0]); return z => { if (z <= pts[0][0]) return pts[0][1]; for (let i = 1; i < pts.length; i++) if (z <= pts[i][0]) { const [a, p] = pts[i - 1], [b, q] = pts[i], t = (z - a) / (b - a); return lerp(p, q, t * t * (3 - 2 * t) * .55 + t * .45) } return pts.at(-1)[1] } }
const cvs = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c };
const tex = (c, srgb = true) => { const t = new T.CanvasTexture(c); if (srgb) t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; return t };

export const SPECS = {
  ltd: {
    name: '1979 Ford LTD', sub: 'V8 · rear-wheel drive · big and floaty', plate: 'HNS 026', paint: '#6c181c', L: [2.72, -2.80], axle: [1.56, -1.44], track: .80, wr: .345, ww: .22, eye: [.38, 1.17, -.12],
    m: 1840, h: .60, a: 1.36, mu: .84, Bf: 7.5, Br: 9.6, Iz: 4300, drag: .62, drive: 'r', gears: [2.46, 1.46, 1.0], fin: 3.0, idle: 650, red: 4400, shift: 4100, cyl: 8, brake: .80, auto: true, roll: .085, soft: 1,
    tq: [[600, 300], [1800, 370], [2800, 345], [3400, 318], [4400, 215]], turbo: 0, lock: .62
  },
  gsx: {
    name: '1992 Eclipse GSX', sub: 'Turbo · all-wheel drive · light and quick', plate: '92 GSX', paint: '#0b3fa8', L: [2.17, -2.20], axle: [1.26, -1.21], track: .73, wr: .312, ww: .205, eye: [.35, 1.08, -.22],
    m: 1430, h: .50, a: 1.07, mu: .98, Bf: 9.5, Br: 11, Iz: 2250, drag: .40, drive: '4', gears: [3.08, 1.80, 1.22, .90, .72], fin: 4.2, idle: 850, red: 7000, shift: 6500, cyl: 4, brake: .95, auto: true, roll: .045, soft: .45,
    tq: [[800, 120], [2000, 190], [3000, 275], [5000, 262], [6000, 231], [7000, 170]], turbo: 1, lock: .62
  }
};
const SHAPE = {
  ltd: {
    w: curve([[-2.8, .90], [-2.6, .955], [-1.45, .995], [-.5, .965], [.6, .965], [1.56, .985], [2.5, .95], [2.72, .925]]),
    belt: curve([[-2.8, .87], [-2.6, .93], [-1.5, .99], [-.9, .955], [-.2, .915], [.8, .925], [1.6, .935], [2.55, .90], [2.72, .85]]),
    top: curve([[-2.8, .89], [-2.6, .965], [-1.6, 1.0], [-.9, .97], [.3, .95], [.85, .985], [1.6, .99], [2.4, .945], [2.65, .93], [2.72, .87]]),
    bot: curve([[-2.8, .42], [-2.4, .34], [-1.8, .25], [1.9, .25], [2.5, .33], [2.72, .38]]),
    tuck: .10, tumble: .035, e: .34, arch: .425, archY: .345,
    gh: { z: [.98, -1.72], roof: curve([[-1.72, .94], [-1.60, 1.0], [-.98, 1.315], [-.7, 1.345], [-.3, 1.36], [.02, 1.345], [.14, 1.325], [.90, .965], [.98, .93]]), base: .895, rw: .67, e: .30, ys: 1.36 }
  },
  gsx: {
    w: curve([[-2.2, .72], [-2.0, .80], [-1.21, .848], [-.3, .825], [.6, .825], [1.26, .84], [1.8, .79], [2.05, .70], [2.17, .56]]),
    belt: curve([[-2.2, .78], [-2.0, .88], [-1.3, .92], [-.3, .87], [.6, .835], [1.3, .765], [1.8, .665], [2.05, .60], [2.17, .53]]),
    top: curve([[-2.2, .80], [-2.02, .945], [-1.7, .965], [-1, .93], [.3, .88], [.85, .905], [1.3, .855], [1.8, .735], [2.05, .655], [2.17, .56]]),
    bot: curve([[-2.2, .40], [-1.9, .28], [-1.6, .20], [1.6, .19], [2.0, .22], [2.17, .30]]),
    tuck: .12, tumble: .06, e: .62, arch: .372, archY: .312,
    gh: { z: [1.0, -1.88], roof: curve([[-1.88, .93], [-1.7, .985], [-1.2, 1.14], [-.75, 1.255], [-.35, 1.31], [-.05, 1.305], [.08, 1.28], [.92, .895], [1.0, .85]]), base: .765, rw: .53, e: .46, ys: 1.31 }
  }
};
const SW = 2048, SH = 640, TW = 640, TH = 2048;   // side and top paintings
function view(sp) { const z1 = sp.L[0] + .05, z0 = sp.L[1] - .05, k = SW / (z1 - z0); return { z0, z1, k, Z: z => (z1 - z) * k, Y: y => SH - y * (SH / 1.45), X: x => TW / 2 + x * (TW / 2.1), TZ: z => (z1 - z) * k } }

function loft(rows) {   // rows of points, one row per station; gives a smooth skin with the seam doubled between material zones
  const n = rows.length, m = rows[0].length, pos = [], idx = []; for (const r of rows) for (const p of r) pos.push(...p);
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < m - 1; j++) { const a = i * m + j, b = a + 1, c = a + m, d = c + 1; idx.push(a, c, b, b, c, d) }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g
}
function shell(rows, V, zone) {   // splits a loft into side and top zones, each with its own flat projection for the paint
  const g = loft(rows), m = rows[0].length, P = g.attributes.position, N = g.attributes.normal, out = [];
  // keep the centreline seam smooth
  for (let i = 0; i < rows.length; i++) { const k = i * m + m - 1; const v = new T.Vector3(0, N.getY(k), N.getZ(k)).normalize(); N.setXYZ(k, v.x, v.y, v.z) }
  for (const [from, to, kind] of zone) {
    const pos = [], nor = [], uv = [], idx = [], w = to - from + 1;
    for (let i = 0; i < rows.length; i++) for (let j = from; j <= to; j++) { const k = i * m + j; const x = P.getX(k), y = P.getY(k), z = P.getZ(k); pos.push(x, y, z); nor.push(N.getX(k), N.getY(k), N.getZ(k)); if (kind === 'side') uv.push(V.Z(z) / SW, 1 - V.Y(y) / SH); else uv.push(V.X(x) / TW, 1 - V.TZ(z) / TH) }
    for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < w - 1; j++) { const a = i * w + j, b = a + 1, c = a + w, d = c + 1; idx.push(a, c, b, b, c, d) }
    // the other half, mirrored
    const n = pos.length / 3; for (let i = 0; i < n; i++) { pos.push(-pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]); nor.push(-nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2]); uv.push(kind === 'side' ? uv[i * 2] : 1 - uv[i * 2], uv[i * 2 + 1]) }
    const q = idx.length; for (let i = 0; i < q; i += 3) idx.push(idx[i] + n, idx[i + 2] + n, idx[i + 1] + n);
    const o = new T.BufferGeometry(); o.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); o.setAttribute('normal', new T.Float32BufferAttribute(nor, 3)); o.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); o.setIndex(idx); out.push([kind, o])
  }
  return out
}
function stations(a, b, step, extra) { const s = new Set(); for (let z = a; z >= b - 1e-6; z -= step) s.add(+z.toFixed(4)); s.add(b); extra.forEach(z => { if (z < a && z > b) s.add(+z.toFixed(4)) }); return [...s].sort((p, q) => q - p) }

function paintings(id, sp, S, V) {
  const sc = cvs(SW, SH), sm = cvs(SW, SH), tc = cvs(TW, TH), tm = cvs(TW, TH), c = sc.getContext('2d'), r = sm.getContext('2d'), t = tc.getContext('2d'), u = tm.getContext('2d');
  // r and u hold roughness (green) and metalness (blue)
  const mr = (rough, metal) => `rgb(0,${Math.round(rough * 255)},${Math.round(metal * 255)})`, PAINT = mr(.30, .08), GLASS = mr(.06, .0), CHROME = mr(.14, 1), BLACK = mr(.6, 0);
  c.fillStyle = t.fillStyle = sp.paint; c.fillRect(0, 0, SW, SH); t.fillRect(0, 0, TW, TH); r.fillStyle = u.fillStyle = PAINT; r.fillRect(0, 0, SW, SH); u.fillRect(0, 0, TW, TH);
  const {Z, Y, X, TZ} = V;
  const path = (g, pts, top) => { g.beginPath(); pts.forEach(([a, b], i) => { const x = top ? X(a) : Z(a), y = top ? TZ(b) : Y(b); i ? g.lineTo(x, y) : g.moveTo(x, y) }) };
  const both = (top, pts, col, mat, line) => { for (const [g, f] of top ? [[t, col], [u, mat]] : [[c, col], [r, mat]]) { path(g, pts, top); if (line) { g.lineWidth = line; g.lineJoin = 'round'; g.lineCap = 'round'; g.strokeStyle = f; g.stroke() } else { g.closePath(); g.fillStyle = f; g.fill() } } };
  const gap = (pts, top) => both(top, pts, 'rgba(8,4,6,.85)', mr(.9, 0), 3);
  const R = S.gh.roof, roofline = (a, b, d) => { const p = []; for (let i = 0; i <= 40; i++) { const z = lerp(a, b, i / 40); p.push([z, R(z) - d]) } return p };
  if (id === 'ltd') {
    // side windows with chrome surrounds
    const win = (a, b, tilt0, tilt1) => { const top = roofline(a - tilt0, b + tilt1, .075).filter(p => p[1] > .97), q = [[a, .962], ...top, [b, .985]]; both(0, q, '#0a0d10', GLASS); both(0, [...q, q[0]], '#d9dde0', CHROME, 8) };
    win(.74, -.30, .10, 0); win(-.38, -1.12, 0, .12);
    gap([[.80, .95], [.72, .34], [-.26, .32], [-.34, .95]]); gap([[-.34, .95], [-.30, .32], [-.98, .32], [-1.06, .52], [-1.10, .95]]);
    both(0, [[2.6, .865], [1.9, .885], [.2, .845], [-.9, .875], [-1.0, .87]], '#cfd3d6', CHROME, 4);     // pinstripe
    both(0, [[1.02, .60], [-1.0, .60]], '#1b1012', mr(.5, 0), 15); both(0, [[1.02, .607], [-1.0, .607]], '#dfe3e6', CHROME, 5);   // door moulding
    both(0, [[1.10, .285], [-1.0, .285]], '#d6dadd', CHROME, 11); both(0, [[2.56, .42], [2.02, .42]], '#d6dadd', CHROME, 9); both(0, [[-1.9, .42], [-2.7, .46]], '#d6dadd', CHROME, 9);
    for (const z of [-.20, -.98]) { both(0, [[z, .80], [z - .13, .80]], '#e8ecef', CHROME, 13); both(0, [[z - .02, .785], [z - .11, .785]], '#222', BLACK, 5) }
    for (const z of sp.axle) { const p = []; for (let i = -24; i <= 24; i++) { const a = Math.PI / 2 + i / 24 * 1.62; p.push([z + Math.cos(a) * (S.arch + .012), S.archY + Math.sin(a) * (S.arch + .012)]) } both(0, p, '#dfe3e6', CHROME, 11) }
    // front wraparound markers and the ones at the back
    for (const [y0, col] of [[.70, '#d8dada'], [.60, '#e07a10'], [.50, '#cfd2d2']]) both(0, [[2.70, y0], [2.56, y0], [2.56, y0 + .085], [2.70, y0 + .085]], col, mr(.15, 0));
    both(0, [[2.70, .49], [2.55, .49], [2.55, .795], [2.70, .795], [2.70, .49]], '#e3e6e8', CHROME, 6); both(0, [[-2.62, .60], [-2.74, .60], [-2.74, .70], [-2.62, .70]], '#8a0d10', mr(.15, 0));
    // from above: windshield, back window, hood and trunk lines
    const ws = [[-.80, .84], [.80, .84], [.62, .16], [-.62, .16]], bw = [[-.62, -.98], [.62, -.98], [.76, -1.56], [-.76, -1.56]];
    for (const q of [ws, bw]) { both(1, q, '#0b0e12', GLASS); both(1, [...q, q[0]], '#dfe3e6', CHROME, 9) }
    gap([[-.86, .98], [-.84, 2.50], [0, 2.66], [.84, 2.50], [.86, .98], [-.86, .98]], 1); gap([[-.80, -1.70], [-.82, -2.66], [.82, -2.66], [.80, -1.70], [-.80, -1.70]], 1);
    for (const s of [-1, 1]) both(1, [[s * .60, 1.0], [s * .46, 2.0], [s * .36, 2.62]], '#cfd3d6', CHROME, 4);
    t.strokeStyle = '#111'; t.lineWidth = 6; for (const s of [-.5, .12]) { t.beginPath(); t.moveTo(X(s), TZ(.93)); t.lineTo(X(s + .52), TZ(.80)); t.stroke() }
  } else {
    const q = [[.70, .905], ...roofline(.56, -1.30, .062).filter(p => p[1] > .92), [-1.36, .985], [-1.10, .945]]; both(0, q, '#070a0e', GLASS); both(0, [...q, q[0]], '#0a0b0d', BLACK, 9);
    both(0, [[-.44, .90], [-.50, 1.30], [-.60, 1.30], [-.55, .92]], '#0c0d10', mr(.4, 0));     // B-pillar
    gap([[.72, .88], [.74, .60], [.66, .33], [-.42, .31], [-.50, .60], [-.46, .91]]);
    both(0, [[1.0, .47], [-.86, .47]], '#08256a', PAINT, 6); both(0, [[.88, .24], [-.84, .24]], '#07225f', mr(.5, 0), 38);
    both(0, [[-.28, .76], [-.43, .76]], '#0a0c12', BLACK, 20); both(0, [[2.02, .50], [1.72, .53], [1.70, .60], [1.98, .575]], '#d9780c', mr(.12, 0));
    both(0, [[-1.96, .63], [-2.2, .62], [-2.2, .78], [-1.94, .78]], '#7d0a0c', mr(.12, 0)); both(0, [[2.17, .37], [1.62, .37]], '#061c52', PAINT, 4); both(0, [[-1.6, .43], [-2.2, .43]], '#061c52', PAINT, 4);
    c.font = 'italic 800 30px Arial'; c.fillStyle = 'rgba(225,232,240,.92)'; c.fillText('TURBO', 0, -99);
    const ws = [[-.70, .84], [.70, .84], [.50, .10], [-.50, .10]], bw = [[-.48, -.78], [.48, -.78], [.60, -1.66], [-.60, -1.66]];
    for (const p of [ws, bw]) { both(1, p, '#080b10', GLASS); both(1, [...p, p[0]], '#0a0b0d', BLACK, 10) }
    both(1, [[-.34, -.08], [.34, -.08], [.34, -.46], [-.34, -.46]], '#0a0d12', GLASS);        // sunroof
    gap([[-.68, .96], [-.66, 1.92], [.66, 1.92], [.68, .96]], 1); gap([[-.60, -1.72], [-.66, -2.12], [.66, -2.12], [.60, -1.72]], 1);
    t.strokeStyle = 'rgba(180,40,30,.35)'; t.lineWidth = 2; for (let z = -.86; z > -1.62; z -= .07) { t.beginPath(); t.moveTo(X(-.5), TZ(z)); t.lineTo(X(.5), TZ(z)); t.stroke() }
  }
  return { sc, sm, tc, tm }
}
function sweep(path, prof) {   // a shape carried along a line in plan: bumpers
  const rows = path.map(([x, z], i) => { const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1, nx = -dz / l, nz = dx / l; return prof.map(([o, y]) => [x + nx * o, y, z + nz * o]) });
  const g = loft(rows).toNonIndexed(); g.computeVertexNormals(); return g
}
function plate(text, michigan) {
  const c = cvs(512, 256), g = c.getContext('2d'); g.fillStyle = '#17459c'; g.fillRect(0, 0, 512, 256); g.strokeStyle = '#eef2f8'; g.lineWidth = 7; g.strokeRect(9, 9, 494, 238);
  g.fillStyle = '#f4f7fb'; g.textAlign = 'center'; g.font = '700 38px Arial'; g.fillText('MICHIGAN', 256, 52); g.font = '700 26px Arial'; g.fillText('GREAT LAKES', 256, 234);
  g.font = '800 128px "Arial Narrow",Arial'; g.fillText(text, 256, 184, 460); return tex(c)
}
function wheel(id, sp) {
  const g = new T.Group(), R = sp.wr, W = sp.ww / 2, rr = id === 'ltd' ? R * .60 : R * .64, pts = [[rr, -W * .9], [R * .86, -W], [R * .96, -W * .9], [R, -W * .6], [R, W * .6], [R * .96, W * .9], [R * .86, W], [rr, W * .9]].map(p => new T.Vector2(...p));
  const tire = new T.Mesh(new T.LatheGeometry(pts, 40), new T.MeshStandardMaterial({ color: '#17171a', roughness: .92 })); tire.rotation.z = Math.PI / 2; g.add(tire);
  const c = cvs(512, 512), q = c.getContext('2d'), m = cvs(512, 512), n = m.getContext('2d'); q.translate(256, 256); n.translate(256, 256);
  q.fillStyle = '#0c0c0e'; q.fillRect(-256, -256, 512, 512); n.fillStyle = 'rgb(0,200,0)'; n.fillRect(-256, -256, 512, 512);
  const st = (f, w, a, b) => { for (const [h, col] of [[q, a], [n, b]]) { h.lineWidth = w; h.strokeStyle = h.fillStyle = col; f(h) } }, M = 'rgb(0,60,255)';
  if (id === 'ltd') {   // lace wheels
    for (const s of [-1, 1]) for (let i = 0; i < 20; i++) st(h => { const a = i / 20 * 6.2832; h.beginPath(); h.moveTo(Math.cos(a) * 66, Math.sin(a) * 66); h.lineTo(Math.cos(a + s * .52) * 222, Math.sin(a + s * .52) * 222); h.stroke() }, 9, '#c9ccd0', M);
    st(h => { h.beginPath(); h.arc(0, 0, 235, 0, 7); h.stroke() }, 34, '#d5d8dc', M); st(h => { h.beginPath(); h.arc(0, 0, 70, 0, 7); h.fill() }, 1, '#bfc3c8', M); st(h => { h.beginPath(); h.arc(0, 0, 46, 0, 7); h.fill() }, 1, '#23262e', 'rgb(0,120,60)');
  } else {   // seven-spoke alloys
    for (let i = 0; i < 7; i++) st(h => { h.save(); h.rotate(i / 7 * 6.2832); h.beginPath(); h.moveTo(-40, 0); h.lineTo(-30, 225); h.lineTo(30, 225); h.lineTo(40, 0); h.fill(); h.restore() }, 1, '#b4bac2', 'rgb(0,95,200)');
    st(h => { h.beginPath(); h.arc(0, 0, 238, 0, 7); h.stroke() }, 30, '#c4c9d0', 'rgb(0,80,220)'); st(h => { h.beginPath(); h.arc(0, 0, 54, 0, 7); h.fill() }, 1, '#8f959e', 'rgb(0,95,200)');
    for (let i = 0; i < 5; i++) st(h => { const a = i / 5 * 6.2832; h.beginPath(); h.arc(Math.cos(a) * 34, Math.sin(a) * 34, 7, 0, 7); h.fill() }, 1, '#33363c', 'rgb(0,120,120)');
  }
  const mr = tex(m, false), face = new T.Mesh(new T.CircleGeometry(rr * 1.02, 40), new T.MeshStandardMaterial({ map: tex(c), roughnessMap: mr, metalnessMap: mr, roughness: 1, metalness: 1 })); face.rotation.y = Math.PI / 2; face.position.x = W * .72; g.add(face);
  const lip = new T.Mesh(new T.TorusGeometry(rr, .012, 8, 40), new T.MeshStandardMaterial({ color: '#d5d8dc', roughness: .2, metalness: 1 })); lip.rotation.y = Math.PI / 2; lip.position.x = W * .92; g.add(lip); return g
}
export function buildCar(id, env) {
  const sp = SPECS[id], S = SHAPE[id], V = view(sp), car = new T.Group(), body = new T.Group(); car.add(body);
  const pnt = paintings(id, sp, S, V), phys = (c, m) => { const k = tex(m, false); return new T.MeshPhysicalMaterial({ map: tex(c), roughnessMap: k, metalnessMap: k, roughness: 1, metalness: 1, clearcoat: .7, clearcoatRoughness: .05, envMapIntensity: .62 }) }, mats = { side: phys(pnt.sc, pnt.sm), top: phys(pnt.tc, pnt.tm) };
  const flat = (color, rough = .5, metal = 0, o = {}) => new T.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...o }), chrome = flat('#e8ebee', .1, 1), black = flat('#0b0b0d', .7), paint = new T.MeshPhysicalMaterial({ color: sp.paint, roughness: .30, metalness: .08, clearcoat: .7, clearcoatRoughness: .05, envMapIntensity: .62 });
  const add = (geo, mat, x = 0, y = 0, z = 0, p = body) => { const m = new T.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; p.add(m); return m }, box = (w, h, d, ...a) => add(new T.BoxGeometry(w, h, d), ...a);
  // lower body
  const ex = []; for (const z of sp.axle) for (let i = -16; i <= 16; i++) ex.push(z + S.arch * Math.sin(i / 16 * Math.PI / 2) * .9999);
  const zs = stations(sp.L[0], sp.L[1], .08, ex), SR = 12, TR = 12;
  const section = z => {
    let bt = S.bot(z); for (const a of sp.axle) { const d = Math.abs(z - a); if (d < S.arch) bt = Math.max(bt, S.archY + Math.sqrt(S.arch ** 2 - d * d)) }
    const b0 = S.bot(z), bl = S.belt(z), tp = S.top(z), w = S.w(z), row = [], side = y => { const u = clamp((y - b0) / (bl - b0), 0, 1); return w * (1 - S.tuck * (1 - u) ** 3 - S.tumble * u ** 3) }; bt = Math.min(bt, bl - .03);
    for (let j = 0; j <= SR; j++) { const y = lerp(bt, bl, j / SR); row.push([side(y), y, z]) }
    const xb = side(bl); for (let j = 1; j <= TR; j++) { const th = j / TR * Math.PI / 2; row.push([j === TR ? 0 : xb * Math.pow(Math.cos(th), S.e), bl + (tp - bl) * Math.pow(Math.sin(th), S.e), z]) } return row
  };
  const rows = zs.map(section); for (const [k, g] of shell(rows, V, [[0, SR + 1, 'side'], [SR + 1, SR + TR, 'top']])) add(g, mats[k]);
  // front and back faces
  for (const [r, s] of [[rows[0], 1], [rows.at(-1), -1]]) { const p = new T.Shape(); r.forEach(([x, y], i) => i ? p.lineTo(x, y) : p.moveTo(x, y)); for (let i = r.length - 2; i >= 0; i--) p.lineTo(-r[i][0], r[i][1]); const g = new T.ShapeGeometry(p); if (s < 0) g.rotateY(Math.PI); add(g, paint, 0, 0, r[0][2]) }
  // dark underside and wheel wells
  box(sp.track * 2 - .1, .12, sp.L[0] - sp.L[1] - .7, black, 0, .28, 0); for (const z of sp.axle) { const g = new T.CylinderGeometry(S.arch, S.arch, 1.55 * sp.track / .8, 28, 1, true, 0, Math.PI); g.rotateZ(Math.PI / 2); const w = add(g, flat('#060607', 1, 0, { side: T.DoubleSide }), 0, S.archY, z); w.castShadow = false; w.rotation.x = 0; box(sp.track * 1.25, .5, S.arch * 1.7, black, 0, .5, z) }
  // cabin
  const G = S.gh, cab = new T.Group(); body.add(cab); const gz = stations(G.z[0], G.z[1], .055, []), GR = 10;
  const crow = gz.map(z => { const b = S.belt(z) - .03, rt = Math.max(b + .004, G.roof(z)), row = [], sx = y => lerp(G.base * (S.w(z) / S.w(0)), G.rw, clamp((y - b) / (G.ys - b), 0, 1.0)); const cr = Math.min(.09, (rt - b) * .5), yk = rt - cr; for (let j = 0; j <= GR; j++) { const y = lerp(b, yk, j / GR); row.push([sx(y), y, z]) } const xk = sx(yk); for (let j = 1; j <= 12; j++) { const th = j / 12 * Math.PI / 2; row.push([j === 12 ? 0 : xk * Math.pow(Math.cos(th), G.e), yk + cr * Math.pow(Math.sin(th), G.e), z]) } return row });
  for (const [k, g] of shell(crow, V, [[0, GR + 2, 'side'], [GR + 2, GR + 12, 'top']])) add(g, mats[k], 0, 0, 0, cab);
  // lights
  const lens = (() => { const c = cvs(256, 192), g = c.getContext('2d'), q = g.createRadialGradient(128, 96, 6, 128, 96, 150); q.addColorStop(0, '#fbfcfd'); q.addColorStop(.22, '#b9c2c8'); q.addColorStop(.6, '#7d878e'); q.addColorStop(1, '#4d565d'); g.fillStyle = q; g.fillRect(0, 0, 256, 192); for (let i = 0; i < 18; i++) { g.fillStyle = i % 2 ? 'rgba(255,255,255,.20)' : 'rgba(20,26,32,.20)'; g.fillRect(i * 15, 0, 5, 192) } g.fillStyle = 'rgba(20,26,32,.35)'; g.fillRect(0, 92, 256, 5); g.strokeStyle = '#20262b'; g.lineWidth = 10; g.strokeRect(0, 0, 256, 192); return tex(c) })();
  const lit = { head: flat('#ffffff', .12, .15, { map: lens, emissive: '#fff2d0', emissiveMap: lens, emissiveIntensity: .22 }), brake: flat('#8d0b0d', .2, 0, { emissive: '#ff1008', emissiveIntensity: .12 }), amber: flat('#e07a10', .2) };
  const front = sp.L[0], back = sp.L[1], face = (w, h, m, x, y, z, s = 1) => { const p = add(new T.PlaneGeometry(w, h), m, x, y, z); if (s < 0) p.rotation.y = Math.PI; return p };
  const pl = new T.MeshStandardMaterial({ map: plate(sp.plate), roughness: .45 });
  if (id === 'ltd') {
    const c = cvs(512, 256), g = c.getContext('2d'); g.fillStyle = '#0a0a0c'; g.fillRect(0, 0, 512, 256); for (let i = 0; i <= 14; i++) { g.fillStyle = '#c9ccd0'; g.fillRect(i * 36, 0, 5, 256) } for (let i = 0; i <= 7; i++) { g.fillStyle = '#e8ebee'; g.fillRect(0, i * 36, 512, 7) }
    const gm = new T.MeshStandardMaterial({ map: tex(c), roughness: .3, metalness: .7 });
    // V-shaped grille standing proud of the nose
    for (const s of [-1, 1]) { const p = face(.40, .33, gm, s * .195, .655, front + .055); p.rotation.y = s * .16 } for (const y of [.485, .825]) for (const s of [-1, 1]) { const b = box(.42, .028, .05, chrome, s * .2, y, front + .05); b.rotation.y = s * .16 } for (const s of [-1, 1]) box(.028, .36, .07, chrome, s * .40, .655, front + .025); box(.02, .34, .03, chrome, 0, .655, front + .095); box(.80, .36, .05, black, 0, .655, front + .005);
    box(.018, .075, .018, chrome, 0, .965, front - .09); add(new T.TorusGeometry(.022, .006, 6, 16), chrome, 0, 1.015, front - .09);
    for (const s of [-1, 1]) { box(.245, .37, .05, chrome, s * .62, .645, front + .005); for (const y of [.732, .558]) { box(.20, .15, .03, lit.head, s * .62, y, front + .025); } box(.09, .30, .04, lit.amber, s * .865, .645, front - .005) }
    const prof = [[-.02, .28], [.10, .30], [.12, .36], [.09, .40], [.13, .44], [.11, .505], [-.02, .52]];
    add(sweep([[-1.0, 2.15], [-.995, 2.52], [-.90, 2.74], [-.5, 2.82], [0, 2.86], [.5, 2.82], [.90, 2.74], [.995, 2.52], [1.0, 2.15]], prof.map(([a, b]) => [a, b])), Object.assign(chrome.clone(), { side: T.DoubleSide }));
    add(sweep([[.985, -2.25], [.98, -2.62], [.90, -2.83], [0, -2.90], [-.90, -2.83], [-.98, -2.62], [-.985, -2.25]], prof), Object.assign(chrome.clone(), { side: T.DoubleSide }));
    for (const s of [-1, 1]) { box(.06, .28, .06, flat('#141416', .5), s * .36, .41, front + .24); box(.06, .26, .06, flat('#141416', .5), s * .42, .41, back - .2) }
    face(.31, .155, pl, .0, .41, front + .285); box(.36, .2, .02, flat('#111', .5), 0, .41, front + .27);
    box(1.72, .27, .03, chrome, 0, .69, back - .005); for (const s of [-1, 1]) { box(.44, .20, .04, lit.brake, s * .60, .69, back - .015); box(.09, .10, .045, lit.head, s * .60, .69, back - .017) } box(.72, .19, .035, paint, 0, .69, back - .01); face(.31, .155, pl, 0, .69, back - .032, -1);
    for (const s of [-1, 1]) { box(.05, .09, .10, chrome, s * 1.03, 1.0, .72); box(.10, .02, .03, chrome, s * .98, .96, .72) }
  } else {
    // slim aero lamps, a wide mouth, and the turbo's hood bulge
    const strip = flat('#c3ccd2', .1, .35, { emissive: '#fff2d0', emissiveIntensity: .12 }); for (const s of [-1, 1]) { const L1 = [[.20, front + .004], [.54, front + .002], [.655, front - .085]], L2 = [[.655, front - .085], [.70, front - .12], [.745, front - .20]], go = (q, m) => add(sweep(s > 0 ? q : q.map(([a, b]) => [-a, b]).reverse(), [[0, .455], [.02, .462], [.012, .548], [-.01, .556]]), Object.assign(m, { side: T.DoubleSide })); go(L1, strip); go(L2, lit.amber); box(.20, .055, .04, lit.head, s * .40, .325, front - .04).rotation.y = s * .2 }
    box(.80, .075, .06, black, 0, .33, front - .035); box(.50, .03, .05, black, 0, .455, front - .01); box(.22, .03, .55, paint, .22, .845, 1.35).rotation.x = .24; box(.31, .10, .02, black, 0, .40, front + .004); face(.31, .155, pl, 0, .40, front + .016);
    const band = [[-.72, back + .16], [-.62, back - .005], [0, back - .035], [.62, back - .005], [.72, back + .16]].reverse(); add(sweep(band, [[0, .63], [.02, .64], [.02, .77], [0, .78]]), Object.assign(lit.brake, { side: T.DoubleSide })); face(.31, .155, pl, 0, .50, back - .045, -1); box(1.0, .17, .03, black, 0, .34, back + .02);
    box(1.34, .035, .20, paint, 0, 1.055, back + .20).rotation.x = -.08; for (const s of [-1, 1]) { box(.04, .14, .16, paint, s * .60, .985, back + .21); box(.10, .09, .13, paint, s * .87, .93, .56); box(.05, .025, .05, black, s * .80, .90, .56) }
    const ex = new T.CylinderGeometry(.045, .045, .18, 16); ex.rotateX(Math.PI / 2); add(ex, chrome, -.45, .27, back + .02)
  }
  // wheels: a holder that steers and moves up and down, with the wheel turning inside it
  const wheels = []; for (const [i, z] of sp.axle.entries()) for (const s of [1, -1]) { const h = new T.Group(), w = wheel(id, sp); h.position.set(s * (sp.track - .0), sp.wr, z); if (s < 0) w.scale.x = -1; w.traverse(o => { o.castShadow = true }); if (s < 0) w.traverse(o => { if (o.material) { o.material = o.material.clone(); o.material.side = T.DoubleSide } }); h.add(w); car.add(h); wheels.push({ h, w, front: !i, s }) }
  // driver's seat view: dash, gauges, steering wheel, pillars. Hidden from outside.
  const inn = new T.Group(); body.add(inn); inn.visible = false; const vinyl = flat(id === 'ltd' ? '#2a0c0e' : '#15161a', .85), dy = S.top(.5) + .02, ez = sp.eye[2];
  const put = (g, m, x, y, z) => add(g, m, x, y, z, inn); { const d = put(new T.BoxGeometry(G.base * 1.86, .06, .42), vinyl, 0, dy + .005, ez + .80); d.rotation.x = .05; put(new T.BoxGeometry(G.base * 1.9, .05, 1.1), vinyl, 0, dy - .035, ez + .12); put(new T.BoxGeometry(.46, .11, .20), vinyl, sp.eye[0], dy + .055, ez + .70); }
  const gc = cvs(512, 160), gt = tex(gc), cl = put(new T.PlaneGeometry(.40, .125), new T.MeshBasicMaterial({ map: gt, toneMapped: false }), sp.eye[0], dy + .058, ez + .598); cl.rotation.y = Math.PI;
  const sw = new T.Group(); sw.position.set(sp.eye[0], dy - .02, ez + .46); sw.rotation.x = .38; inn.add(sw); const rim = new T.Group(); sw.add(rim); const rubber = flat('#131316', .7);
  add(new T.TorusGeometry(id === 'ltd' ? .195 : .18, id === 'ltd' ? .012 : .016, 12, 48), rubber, 0, 0, 0, rim); for (const a of id === 'ltd' ? [0, Math.PI] : [0, Math.PI, -Math.PI / 2]) { const p = add(new T.BoxGeometry(.17, .035, .015), rubber, Math.cos(a) * .095, Math.sin(a) * .095, 0, rim); p.rotation.z = a } add(new T.CylinderGeometry(.05, .05, .03, 24).rotateX(Math.PI / 2), rubber, 0, 0, 0, rim);
  const zt = id === 'ltd' ? .12 : .06, zb = id === 'ltd' ? .88 : .90, yt = G.ys - .05, yb = dy - .03, xb = G.base * .95, xt = G.rw * .98;
  for (const s of [-1, 1]) { const a = new T.Vector3(s * xb, yb, zb), b = new T.Vector3(s * xt, yt, zt), m = put(new T.BoxGeometry(.055, a.distanceTo(b), .05), vinyl, 0, 0, 0); m.position.copy(a).lerp(b, .5); m.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), b.clone().sub(a).normalize()); put(new T.BoxGeometry(.06, .06, 1.5), vinyl, s * xt, yt, zt - .75); put(new T.BoxGeometry(.05, .42, .09), vinyl, s * (xt + .10), 1.14, id === 'ltd' ? -.38 : -.55); }
  put(new T.BoxGeometry(xt * 2, .05, .10), vinyl, 0, yt + .01, zt); put(new T.BoxGeometry(xt * 2, .02, 1.4), flat('#6b6460', 1), 0, yt + .04, zt - .7); put(new T.BoxGeometry(.19, .055, .02), black, 0, yt - .055, zt - .03);
  inn.traverse(o => { o.castShadow = false });
  const g = gc.getContext('2d');
  function gauges(mph, rpm) { g.fillStyle = '#08090b'; g.fillRect(0, 0, 512, 160); const dial = (x, v, max, step, lab) => { g.strokeStyle = '#d8dce0'; g.fillStyle = '#e8ecef'; g.textAlign = 'center'; g.font = '700 14px Arial'; for (let i = 0; i <= max; i += step) { const a = 2.4 + i / max * 4.6; g.lineWidth = 2; g.beginPath(); g.moveTo(x + Math.cos(a) * 66, 80 + Math.sin(a) * 66); g.lineTo(x + Math.cos(a) * 74, 80 + Math.sin(a) * 74); g.stroke(); g.fillText(i, x + Math.cos(a) * 52, 85 + Math.sin(a) * 52) } g.font = '700 12px Arial'; g.fillText(lab, x, 118); const a = 2.4 + clamp(v / max, 0, 1) * 4.6; g.strokeStyle = '#ff5a1e'; g.lineWidth = 5; g.beginPath(); g.moveTo(x, 80); g.lineTo(x + Math.cos(a) * 64, 80 + Math.sin(a) * 64); g.stroke() }; dial(150, mph, id === 'ltd' ? 120 : 150, id === 'ltd' ? 20 : 30, 'MPH'); dial(362, rpm / 1000, id === 'ltd' ? 5 : 8, 1, 'RPM x1000'); gt.needsUpdate = true }
  gauges(0, 0);
  return { id, sp, group: car, body, cab, inn, rim, wheels, lit, gauges }
}
