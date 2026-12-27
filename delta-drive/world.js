// The place: real terrain, roads, rails, river, houses and the mill, from public map data (credits are on the menu).
import * as T from './three.min.js?v=1';
const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), lerp = (a, b, t) => a + (b - a) * t;
export function rng(s) { return () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 } }
const cvs = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c };
export const SUN = new T.Vector3(-.62, .50, .60).normalize();
const FOG = new T.Color('#b9c6cb');

export async function loadMap() {
  const get = async (u, k) => { const r = await fetch(u); if (!r.ok) throw new Error(u + ' ' + r.status); return r[k]() };
  const [m, b, img] = await Promise.all([get('map.json?v=1', 'json'), get('height.bin?v=1', 'arrayBuffer'), new T.ImageBitmapLoader().setOptions({ imageOrientation: 'none' }).loadAsync('ground.webp?v=1')]);
  const n = m.nx * m.nz, hq = new Uint16Array(b, 0, n), lq = new Uint16Array(b, n * 2, n), tree = new Uint8Array(b, n * 4, n);
  const H = new Float32Array(n), L = new Float32Array(n);
  for (let i = 0; i < n; i++) { H[i] = hq[i] / 100 - 5; L[i] = lq[i] ? lq[i] / 100 - 5 : NaN }
  // the road: points every 4 m with height, direction and curve
  const R = m.road, N = R.length, dir = [], cur = [];
  for (let i = 0; i < N; i++) { const a = R[Math.max(0, i - 1)], c = R[Math.min(N - 1, i + 1)], dx = c[0] - a[0], dz = c[1] - a[1], l = Math.hypot(dx, dz); dir.push([dx / l, dz / l]) }
  for (let i = 0; i < N; i++) { const a = dir[Math.max(0, i - 1)], c = dir[Math.min(N - 1, i + 1)]; cur.push((a[1] * c[0] - a[0] * c[1]) / 8) }   // plus is left
  const BK = 48, bucket = new Map();
  R.forEach((p, i) => { const k = Math.floor(p[0] / BK) + ',' + Math.floor(p[1] / BK); bucket.has(k) ? bucket.get(k).push(i) : bucket.set(k, [i]) });
  function nearest(x, z, hint) {
    let best = 1e18, bi = -1;
    const test = i => { if (i < 0 || i >= N) return; const d = (R[i][0] - x) ** 2 + (R[i][1] - z) ** 2; if (d < best) { best = d; bi = i } };
    if (hint >= 0) { for (let i = hint - 8; i <= hint + 8; i++) test(i); if (best < 900) return bi; best = 1e18; bi = -1 }
    const a = Math.floor(x / BK), c = Math.floor(z / BK);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const q = bucket.get((a + i) + ',' + (c + j)); if (q) q.forEach(test) }
    return bi;
  }
  // where a spot is relative to the road: s along, d across (plus is left), e distance, y the road's height there
  function onRoad(x, z, hint = -1) {
    const i = nearest(x, z, hint); if (i < 0) return null; let best = null;
    for (const k of [i - 1, i]) {
      if (k < 0 || k >= N - 1) continue;
      const a = R[k], b = R[k + 1], dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz, t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / l2, 0, 1), px = a[0] + dx * t, pz = a[1] + dz * t;
      const e = Math.hypot(x - px, z - pz), d = ((x - px) * dz - (z - pz) * dx) / Math.sqrt(l2);
      if (!best || e < best.e) best = { i: k, s: (k + t) * 4, d, e, y: lerp(a[2], b[2], t) };
    }
    return best;
  }
  function ground(x, z) {
    let u = clamp((x - m.x0) / m.st, 0, m.nx - 1.001), v = clamp((z - m.z0) / m.st, 0, m.nz - 1.001);
    const i = u | 0, j = v | 0; u -= i; v -= j;
    const k = j * m.nx + i, a = H[k], b = H[k + 1], c = H[k + m.nx], d = H[k + m.nx + 1];
    return u + v < 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v);
  }
  const prof = d => d < 3.6 ? -.02 * d : d < 5.4 ? lerp(-.072, -.15, (d - 3.6) / 1.8) : lerp(-.15, -1.2, (d - 5.4) / 4.6);
  function surface(x, z, hint = -1) { const g = ground(x, z), r = onRoad(x, z, hint); return r && r.e < 9.9 ? Math.max(g, r.y + prof(r.e)) : g }
  function water(x, z) { const i = Math.round((x - m.x0) / m.st), j = Math.round((z - m.z0) / m.st); return i < 0 || j < 0 || i >= m.nx || j >= m.nz ? NaN : L[j * m.nx + i] }
  const at = (s, d = 0) => {   // d plus is left
    const k = clamp(s / 4, 0, N - 1.001), i = k | 0, t = k - i, a = R[i], b = R[i + 1], e = dir[i], f = dir[i + 1], dx = lerp(e[0], f[0], t), dz = lerp(e[1], f[1], t);
    return { x: lerp(a[0], b[0], t) + dz * d, z: lerp(a[1], b[1], t) - dx * d, y: lerp(a[2], b[2], t), dx, dz, yaw: Math.atan2(dx, dz) };
  };
  return { ...m, H, L, tree, img, R, N, len: (N - 1) * 4, dir, cur, onRoad, ground, surface, water, at, prof };
}

function noiseTex(size, f, srgb) { const c = cvs(size, size), g = c.getContext('2d'); f(g, size); const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = T.SRGBColorSpace; return t }

function roadTex(r) {   // 24 m of worn county asphalt, 10.8 m wide with gravel shoulders
  const W = 1024, H = 2048, c = cvs(W, H), g = c.getContext('2d'), px = W / 10.8, X = m => W / 2 + m * px, Y = m => m * H / 24;
  g.fillStyle = '#6b6860'; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 26000; i++) { const x = r() < .5 ? r() * X(-3.5) : X(3.5) + r() * (W - X(3.5)), v = 85 + r() * 95; g.fillStyle = `rgb(${v},${v * .96},${v * .86})`; const s = 1 + r() * 4; g.fillRect(x, r() * H, s, s) }
  g.fillStyle = '#4e4e50'; g.fillRect(X(-3.55), 0, X(3.55) - X(-3.55), H);
  for (let i = 0; i < 90000; i++) { const v = 45 + r() * 70; g.fillStyle = `rgba(${v},${v},${v * 1.02},.5)`; const s = 1 + r() * 2; g.fillRect(X(-3.55) + r() * 7.1 * px, r() * H, s, s) }
  for (const t of [-2.6, -1, 1, 2.6]) { const q = g.createLinearGradient(X(t - .45), 0, X(t + .45), 0); q.addColorStop(0, 'rgba(30,30,33,0)'); q.addColorStop(.5, 'rgba(30,30,33,.28)'); q.addColorStop(1, 'rgba(30,30,33,0)'); g.fillStyle = q; g.fillRect(X(t - .45), 0, .9 * px, H) }
  // patches, then cracks sealed with tar
  for (let i = 0; i < 3; i++) { g.fillStyle = 'rgba(38,38,41,.5)'; g.fillRect(X(-3.4 + r() * 5), r() * H * .9, (.6 + r() * 1.4) * px, 60 + r() * 150) }
  g.lineCap = 'round';
  for (let i = 0; i < 9; i++) { let x = X(-3.4 + r() * 1.2), y = 40 + r() * (H - 80); const end = X(1 + r() * 2.5); g.strokeStyle = `rgba(18,18,20,${.55 + r() * .3})`; g.lineWidth = 2.5 + r() * 4; g.beginPath(); g.moveTo(x, y); while (x < end) { x += 12 + r() * 26; y += (r() - .5) * 26; g.lineTo(x, y) } g.stroke() }
  for (const x0 of [-.18, 3.0, -3.1]) { g.strokeStyle = 'rgba(20,20,22,.6)'; g.lineWidth = 3; g.beginPath(); for (let y = 0; y <= H; y += 24) g.lineTo(X(x0) + Math.sin(y / H * 6.283 * 3) * 7 + (y && y < H - 24 ? (r() - .5) * 9 : 0), y); g.stroke() }
  const paint = (x, w, y, h, col) => { g.fillStyle = col; g.fillRect(X(x - w / 2), y, w * px, h); for (let i = 0; i < w * h * 1.6; i++) { g.fillStyle = 'rgba(70,70,70,.5)'; g.fillRect(X(x - w / 2) + r() * w * px, y + r() * h, 1 + r() * 3, 1 + r() * 3) } };
  for (const y of [2, 14]) paint(0, .11, Y(y), Y(3.2), '#d9a520');
  for (const s of [-1, 1]) paint(s * 3.25, .11, 0, H, '#d5d5cc');
  // ragged edge where the gravel meets the pavement
  for (let i = 0; i < 1600; i++) { const s = r() < .5 ? -1 : 1, v = 95 + r() * 60; g.fillStyle = `rgba(${v},${v * .95},${v * .84},.8)`; g.fillRect(X(s * (3.42 + r() * .25)), r() * H, 2 + r() * 6, 2 + r() * 7) }
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.wrapT = T.RepeatWrapping; t.anisotropy = 16; return t;
}

function treeAtlas(r) {   // eight painted trees: two maples, birch, aspen, two spruces, white pine, brush
  const S = 512, c = cvs(S * 4, S * 2), g = c.getContext('2d');
  const leafy = (ox, oy, o) => {
    g.save(); g.beginPath(); g.rect(ox, oy, S, S); g.clip(); g.translate(ox + S / 2, oy + S);
    const tips = [], limb = (x, y, a, l, w, n) => {
      const x2 = x + Math.cos(a) * l, y2 = y + Math.sin(a) * l; g.strokeStyle = o.bark; g.lineWidth = w; g.lineCap = 'round'; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a) * l * .5 + (r() - .5) * 8, y + Math.sin(a) * l * .5, x2, y2); g.stroke();
      if (n) { const k = 2 + (r() < .5); for (let i = 0; i < k; i++) limb(x2, y2, a + (r() - .5) * 1.5, l * (.62 + r() * .2), w * .6, n - 1) } else tips.push([x2, y2]);
    };
    limb(0, 4, -Math.PI / 2 + (r() - .5) * .08, S * .27, o.tw, 4);
    if (o.birch) { limb(-8, 4, -Math.PI / 2 - .13, S * .33, o.tw * .8, 3); g.fillStyle = 'rgba(40,36,32,.7)'; for (let i = 0; i < 26; i++) g.fillRect(-14 + r() * 16, -r() * S * .32, 3 + r() * 6, 2) }
    const cl = tips.map(([x, y]) => [clamp(x, -S * .36, S * .36), clamp(y, -S * .88, -S * .18), 24 + r() * 30]);
    for (let i = 0; i < o.fill; i++) { const a = r() * 6.283, q = Math.sqrt(r()); cl.push([Math.cos(a) * q * S * o.rx, -S * o.cy + Math.sin(a) * q * S * o.ry, 22 + r() * 32]) }
    cl.sort((a, b) => (b[1] - a[1]) + (r() - .5) * 120);
    for (const [x, y, q] of cl) {
      const up = clamp((-y / S - .25) / .6, 0, 1), left = clamp(.5 - x / S, 0, 1);
      for (let i = 0; i < 46; i++) {
        const a = r() * 6.283, d = Math.sqrt(r()) * q, lx = x + Math.cos(a) * d, ly = y + Math.sin(a) * d * .8, lit = clamp(.30 + up * .32 + left * .22 - Math.sin(a) * d / q * .22 + (r() - .5) * .3, 0, 1);
        if (Math.abs(lx) > S * .485 || ly < -S * .985) continue;
        g.fillStyle = `hsl(${o.hue + r() * 16 - lit * 8},${o.sat + r() * 12}%,${o.lo + lit * o.hi}%)`; g.beginPath(); g.ellipse(lx, ly, 2.4 + r() * 4, 1.8 + r() * 2.4, r() * 3, 0, 7); g.fill();
      }
    }
    g.restore();
  };
  const fir = (ox, oy, o) => {
    g.save(); g.beginPath(); g.rect(ox, oy, S, S); g.clip(); g.translate(ox + S / 2, oy + S); g.fillStyle = '#3a2c22'; g.fillRect(-o.tw / 2, -S * .92, o.tw, S * .94);
    for (let y = o.base; y < .97; y += o.gap) {
      const t = (y - o.base) / (.98 - o.base), w = S * o.w * Math.pow(1 - t, o.p) * (.82 + r() * .3) + 5;
      for (const s of [-1, 1]) for (let i = 0; i < o.n; i++) {
        const l = w * (.45 + r() * .62), y0 = -S * y + (r() - .5) * 14, droop = l * (o.up ? -.12 - r() * .12 : .22 + r() * .18);
        for (let k = 0; k < l; k += 3) { const f = k / l, x = s * k, yy = y0 + droop * f * f, lit = clamp(.28 + f * .34 + (s < 0 ? .16 : 0) + t * .12 + (r() - .5) * .28, 0, 1); g.strokeStyle = `hsl(${o.hue + r() * 12},${o.sat}%,${o.lo + lit * o.hi}%)`; g.lineWidth = 1.6; g.beginPath(); g.moveTo(x, yy); g.lineTo(x + s * (3 + r() * 6), yy + (o.up ? -(3 + r() * 9) : 4 + r() * 8)); g.stroke() }
      }
    }
    g.restore();
  };
  leafy(0, 0, { bark: '#4a3d31', tw: 24, hue: 88, sat: 38, lo: 9, hi: 30, fill: 120, rx: .40, ry: .33, cy: .58 });
  leafy(S, 0, { bark: '#4d4136', tw: 20, hue: 82, sat: 42, lo: 10, hi: 33, fill: 105, rx: .34, ry: .37, cy: .58 });
  leafy(S * 2, 0, { bark: '#d9d6cc', tw: 13, birch: 1, hue: 78, sat: 44, lo: 13, hi: 34, fill: 70, rx: .27, ry: .36, cy: .60 });
  leafy(S * 3, 0, { bark: '#a9a892', tw: 12, hue: 84, sat: 36, lo: 13, hi: 32, fill: 62, rx: .22, ry: .30, cy: .67 });
  fir(0, S, { tw: 12, base: .05, gap: .026, w: .31, p: .85, n: 6, hue: 120, sat: 26, lo: 6, hi: 21 });
  fir(S, S, { tw: 11, base: .06, gap: .024, w: .22, p: .75, n: 6, hue: 132, sat: 22, lo: 6, hi: 20 });
  fir(S * 2, S, { tw: 15, base: .28, gap: .058, w: .36, p: .6, n: 9, up: 1, hue: 104, sat: 30, lo: 9, hi: 24 });
  leafy(S * 3, S, { bark: '#54483b', tw: 9, hue: 86, sat: 40, lo: 10, hi: 28, fill: 130, rx: .43, ry: .24, cy: .32 });
  // leaf colour under the see-through parts, so edges do not go dark
  const d = g.getImageData(0, 0, c.width, c.height), a = d.data; for (let i = 0; i < a.length; i += 4) if (a[i + 3] < 8) { a[i] = 46; a[i + 1] = 62; a[i + 2] = 26; a[i + 3] = 1 } g.putImageData(d, 0, 0);
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return t;
}
const TILES = [[0, 1], [1, 1], [2, 1], [3, 1], [0, 0], [1, 0], [2, 0], [3, 0]];
function crossed(n) {   // n upright cards through one centre, two-sided, lit as if round
  const p = [], nn = [], uv = [], idx = [];
  for (let i = 0; i < n; i++) {
    const a = i / n * Math.PI, c = Math.cos(a) / 2, s = Math.sin(a) / 2;
    for (const f of [0, 1]) {
      const k = p.length / 3; p.push(-c, 0, -s, c, 0, s, c, 1, s, -c, 1, -s);
      for (const [x, y, z] of [[-c, .25, -s], [c, .25, s], [c, .9, s], [-c, .9, -s]]) { const l = Math.hypot(x, y, z); nn.push(x / l, y / l, z / l) }
      uv.push(0, 0, 1, 0, 1, 1, 0, 1); f ? idx.push(k, k + 2, k + 1, k, k + 3, k + 2) : idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
    }
  }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(nn, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(idx); return g;
}

export function buildWorld(M, scene, renderer, Q) {
  const r = rng(426), wind = { value: 0 }, solids = new Map(), stuff = { wind, update: [] }, CELL = 12, V3 = T.Vector3;
  const solid = (x, z, rad, hit = 1) => { const k = Math.floor(x / CELL) + ',' + Math.floor(z / CELL), o = { x, z, r: rad, hit }; solids.has(k) ? solids.get(k).push(o) : solids.set(k, [o]) };
  M.near = (x, z, f) => { const a = Math.floor(x / CELL), b = Math.floor(z / CELL); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const q = solids.get((a + i) + ',' + (b + j)); if (q) q.forEach(f) } };
  scene.fog = new T.FogExp2(FOG, .00026);

  // --- sky, painted once into a cube and also used for reflections
  const sky = new T.Scene(), dome = new T.Mesh(new T.SphereGeometry(50, 48, 32), new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false, uniforms: { sun: { value: SUN }, fog: { value: FOG } }, vertexShader: 'varying vec3 p;void main(){p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec3 p;uniform vec3 sun,fog;
float h(vec2 q){return fract(sin(dot(q,vec2(127.1,311.7)))*43758.5453);}
float n(vec2 q){vec2 i=floor(q),f=fract(q);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
float fb(vec2 q){float a=.5,s=0.;for(int i=0;i<6;i++){s+=a*n(q);q=q*2.03+vec2(17.,9.);a*=.5;}return s;}
void main(){vec3 d=normalize(p);float y=max(d.y,0.);float s=max(dot(d,sun),0.);
vec3 c=mix(vec3(.56,.68,.78),vec3(.10,.26,.58),pow(y,.52));c=mix(c,fog*1.02,exp(-y*9.));c+=vec3(1.,.72,.42)*pow(s,7.)*.20;c+=vec3(1.,.85,.6)*pow(s,90.)*.5;
if(d.y>.015){vec2 q=d.xz/(d.y+.10)*1.1;float k=fb(q+3.),e=fb(q+3.-sun.xz*.10);float a=smoothstep(.50,.74,k)*smoothstep(.015,.16,d.y);float sh=clamp(.62+(k-e)*3.2,.25,1.15);
vec3 cl=mix(vec3(.52,.57,.66),vec3(1.12,1.05,.96),sh);c=mix(c,cl,a*.92);float ci=smoothstep(.45,.9,fb(q*vec2(.35,1.7)+40.))*.28*smoothstep(.1,.5,d.y);c=mix(c,vec3(1.),ci*(1.-a));}
c+=vec3(1.,.93,.8)*smoothstep(.99955,.9998,s)*30.;if(d.y<0.)c=mix(fog,vec3(.13,.16,.09),smoothstep(0.,-.12,d.y));gl_FragColor=vec4(c,1.);}` }));
  sky.add(dome);
  const crt = new T.WebGLCubeRenderTarget(1024, { type: T.HalfFloatType, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter });
  new T.CubeCamera(.1, 100, crt).update(renderer, sky); scene.background = crt.texture;
  const pm = new T.PMREMGenerator(renderer); scene.environment = pm.fromCubemap(crt.texture).texture; scene.environmentIntensity = .62;
  const sun = new T.DirectionalLight('#ffe2b8', 3.3); sun.castShadow = Q.shadow > 0; sun.shadow.mapSize.set(Q.shadow || 512, Q.shadow || 512);
  const sc = sun.shadow.camera; sc.left = sc.bottom = -62; sc.right = sc.top = 62; sc.near = 10; sc.far = 420; sun.shadow.bias = -.0004; sun.shadow.normalBias = .05; scene.add(sun, sun.target); stuff.sun = sun;
  scene.add(new T.HemisphereLight('#a9c4e6', '#56603a', .55));

  // --- ground: the aerial photo from far off, grass and dirt detail up close
  const air = new T.Texture(M.img); air.colorSpace = T.SRGBColorSpace; air.flipY = false; air.anisotropy = 8; air.needsUpdate = true;
  const grass = noiseTex(512, (g, S) => { g.fillStyle = '#808080'; g.fillRect(0, 0, S, S); for (let i = 0; i < 26000; i++) { const v = 60 + r() * 150; g.strokeStyle = `rgba(${v},${v},${v * .9},.55)`; g.lineWidth = 1 + r(); const x = r() * S, y = r() * S, a = r() * 6.28, l = 3 + r() * 9; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke() } });
  const gm = new T.MeshStandardMaterial({ roughness: 1, metalness: 0, envMapIntensity: .5 });
  gm.onBeforeCompile = s => {
    s.uniforms.air = { value: air }; s.uniforms.gr = { value: grass }; s.uniforms.box = { value: new T.Vector4(M.x0, M.z0, 1 / (M.x1 - M.x0), 1 / (M.z1 - M.z0)) };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 wp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nwp=(modelMatrix*vec4(position,1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 wp;uniform sampler2D air,gr;uniform vec4 box;').replace('#include <color_fragment>', `
vec3 A=texture2D(air,(wp.xz-box.xy)*box.zw).rgb;float dist=distance(cameraPosition,wp);
float d1=texture2D(gr,wp.xz*.42).r,d2=texture2D(gr,wp.xz*.071).r,d3=texture2D(gr,wp.xz*.011).r;float green=smoothstep(-.01,.05,A.g-A.r*.96);
float nr=1.-smoothstep(25.,170.,dist);vec3 G=mix(vec3(.050,.085,.018),vec3(.125,.150,.040),d2*.75+d3*.5-.1);float lu=dot(A,vec3(.3,.59,.11));A=mix(vec3(lu),A,1.3);A=max(A,vec3(.02,.028,.010));A=A*.66/(1.+lu*.9);
A=mix(A,mix(A*1.15,G,.72),nr*green);A*=mix(1.,.42+d1*1.16,nr*.95);A*=mix(1.,.72+d2*.56,1.-smoothstep(150.,900.,dist));diffuseColor.rgb=A;`);
  };
  const GX = 40;
  for (let cj = 0; cj < M.nz - 1; cj += GX) for (let ci = 0; ci < M.nx - 1; ci += GX) {
    const cx = M.x0 + (ci + GX / 2) * M.st, cz = M.z0 + (cj + GX / 2) * M.st; let far = 1e9; for (let i = 0; i < M.N; i += 20) far = Math.min(far, Math.hypot(M.R[i][0] - cx, M.R[i][1] - cz));
    const st = far < 520 ? 1 : 4, w = Math.min(GX, M.nx - 1 - ci), h = Math.min(GX, M.nz - 1 - cj), xs = [], zs = [];
    for (let i = 0; i < w; i += st) xs.push(i); xs.push(w); for (let j = 0; j < h; j += st) zs.push(j); zs.push(h);
    const p = [], ix = [], W = xs.length + 2, X = [xs[0], ...xs, w], Z = [zs[0], ...zs, h], nn = [];
    for (let b = 0; b < Z.length; b++) for (let a = 0; a < W; a++) {
      const skirt = !a || !b || a === W - 1 || b === Z.length - 1, x = M.x0 + (ci + X[a]) * M.st, z = M.z0 + (cj + Z[b]) * M.st, e = 10; p.push(x, M.H[(cj + Z[b]) * M.nx + ci + X[a]] - (skirt ? 9 : 0), z);
      const dx = M.ground(x + e, z) - M.ground(x - e, z), dz = M.ground(x, z + e) - M.ground(x, z - e), l = Math.hypot(dx, 2 * e, dz); nn.push(-dx / l, 2 * e / l, -dz / l);
    }
    for (let b = 0; b < Z.length - 1; b++) for (let a = 0; a < W - 1; a++) { const k = b * W + a; ix.push(k, k + W, k + 1, k + 1, k + W, k + W + 1) }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(nn, 3)); g.setIndex(ix);
    const o = new T.Mesh(g, gm); o.receiveShadow = true; scene.add(o);
  }
  // land carrying on to the horizon past the edge of the map
  { const far = new T.Mesh(new T.RingGeometry(2100, 14000, 64, 1).rotateX(-Math.PI / 2), new T.MeshLambertMaterial({ color: '#39492a' })); far.position.set((M.x0 + M.x1) / 2, 6, (M.z0 + M.z1) / 2); far.scale.z = 1.5; scene.add(far) }

  // --- the road
  const strip = (pts, across, mat, vlen, yf) => {   // across: offsets from the line, right to left
    const p = [], uv = [], ix = [], m = across.length, a0 = across[0], a1 = across[m - 1]; let run = 0;
    pts.forEach((q, i) => { if (i) run += Math.hypot(q.x - pts[i - 1].x, q.z - pts[i - 1].z); across.forEach(d => { const x = q.x + q.dz * d, z = q.z - q.dx * d; p.push(x, yf(x, z, d, q), z); uv.push((d - a0) / (a1 - a0), run / vlen) }) });
    for (let i = 0; i < pts.length - 1; i++) for (let j = 0; j < m - 1; j++) { const k = i * m + j; ix.push(k, k + m, k + 1, k + 1, k + m, k + m + 1) }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals();
    const o = new T.Mesh(g, mat); o.receiveShadow = true; scene.add(o); return o;
  };
  const rough = noiseTex(256, (g, S) => { for (let i = 0; i < S * S / 2; i++) { const v = 110 + r() * 145; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(r() * S, r() * S, 2, 2) } }); rough.repeat.set(5, 11);
  const rm = new T.MeshStandardMaterial({ map: roadTex(r), roughness: .93, bumpMap: rough, bumpScale: .5, envMapIntensity: .6 });
  for (let i = 0; i < M.N - 1; i += 60) {
    const q = []; for (let k = i; k <= Math.min(M.N - 1, i + 60); k++) q.push({ x: M.R[k][0], z: M.R[k][1], dx: M.dir[k][0], dz: M.dir[k][1], y: M.R[k][2] });
    const yf = (x, z, d, q) => q.y + M.prof(Math.abs(d)); strip(q, [-5.4, -3.6, 0, 3.6, 5.4], rm, 24, yf); for (const s of [[-10, -7.6, -5.4], [5.4, 7.6, 10]]) strip(q, s, gm, 24, yf);
  }
  // side roads, tracks and rails
  const lineOf = pts => { const d = []; for (let i = 0; i < pts.length - 1; i++) for (let k = 0; k < 2; k++) d.push([lerp(pts[i][0], pts[i + 1][0], k / 2), lerp(pts[i][1], pts[i + 1][1], k / 2)]); d.push(pts.at(-1)); return d.map((p, i) => { const a = d[Math.max(0, i - 1)], b = d[Math.min(d.length - 1, i + 1)], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1; return { x: p[0], z: p[1], dx: dx / l, dz: dz / l } }) };
  const speck = (base, lo, hi, tint) => noiseTex(256, (g, S) => { g.fillStyle = base; g.fillRect(0, 0, S, S); for (let i = 0; i < 9000; i++) { const v = lo + r() * (hi - lo); g.fillStyle = `rgba(${v},${v * tint},${v * tint * tint},.6)`; g.fillRect(r() * S, r() * S, 1 + r() * 2, 1 + r() * 2) } }, true);
  const po = { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }, sm = [null, new T.MeshStandardMaterial({ map: speck('#58585a', 60, 120, 1), roughness: .95, ...po }), new T.MeshStandardMaterial({ map: speck('#8d8270', 100, 175, .95), roughness: 1, ...po }), new T.MeshStandardMaterial({ map: speck('#4f4f52', 55, 110, 1), roughness: .95, ...po })];
  const tie = noiseTex(256, (g, S) => { g.fillStyle = '#6f6a63'; g.fillRect(0, 0, S, S); for (let i = 0; i < 9000; i++) { const v = 70 + r() * 90; g.fillStyle = `rgb(${v},${v * .97},${v * .92})`; g.fillRect(r() * S, r() * S, 1 + r() * 3, 1 + r() * 3) } g.fillStyle = '#3a2d23'; for (let i = 0; i < 4; i++) g.fillRect(S * .16, i * 64 + 14, S * .68, 26); g.fillStyle = '#8c7b6c'; for (const x of [.30, .66]) g.fillRect(S * x, 0, 9, S) }, true), tm = new T.MeshStandardMaterial({ map: tie, roughness: .9, ...po }), cross = [], rails = [];
  for (const [k, pts] of M.lines) {
    const L = lineOf(pts);
    if (k === 0) {
      let nd = 1e9; for (const q of L) { const o = M.onRoad(q.x, q.z); if (o) nd = Math.min(nd, o.e) } if (nd > 130) continue; rails.push(L);
      for (let i = 1; i < L.length; i++) { const a = M.onRoad(L[i - 1].x, L[i - 1].z), b = M.onRoad(L[i].x, L[i].z); if (a && b && a.e < 12 && b.e < 12 && a.d * b.d < 0 && a.s > 60 && a.s < M.len - 60) cross.push(a.s) }
      strip(L, [-1.7, -.6, .6, 1.7], tm, 2.4, (x, z) => M.surface(x, z) + .07);
    } else {
      const w = [0, 3.1, 1.9, 5][k]; let seg = []; const flush = () => { if (seg.length > 2) strip(seg, [-w, -w * .4, w * .4, w], sm[k], 6, (x, z) => M.surface(x, z) + .05); seg = [] };
      for (const q of L) { const o = M.onRoad(q.x, q.z); seg.push(q); if (o && o.e < 3.4) flush() } flush();
    }
  }
  stuff.cross = cross.sort((a, b) => a - b).filter((s, i, a) => !i || s - a[i - 1] > 12);

  // --- river
  {
    const p = [], ix = [], id = new Map(), v = (i, j) => { const k = j * M.nx + i; if (!id.has(k)) { id.set(k, p.length / 3); p.push(M.x0 + i * M.st, M.L[k], M.z0 + j * M.st) } return id.get(k) };
    for (let j = 0; j < M.nz - 1; j++) for (let i = 0; i < M.nx - 1; i++) { const k = j * M.nx + i; if ([0, 1, M.nx, M.nx + 1].every(o => M.L[k + o] === M.L[k + o])) { const a = v(i, j), b = v(i + 1, j), c = v(i, j + 1), d = v(i + 1, j + 1); ix.push(a, c, b, b, c, d) } }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setIndex(ix); g.setAttribute('normal', new T.Float32BufferAttribute(p.map((_, i) => i % 3 === 1 ? 1 : 0), 3)); g.setAttribute('uv', new T.Float32BufferAttribute(p.filter((_, i) => i % 3 !== 1).map(x => x / 14), 2));
    const nt = noiseTex(256, (g, S) => { const d = g.createImageData(S, S), W = []; for (let i = 0; i < 26; i++) W.push([Math.round((r() - .5) * 18), Math.round((r() - .5) * 18), r() * 6.28, .5 + r()]); for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { let a = 0, b = 0; for (const [u, w, f, k] of W) { const c = Math.cos((u * x + w * y) / S * 6.2832 + f) * k; a += c * u; b += c * w } const i = (y * S + x) * 4; d.data[i] = 128 + clamp(a * 1.1, -120, 120); d.data[i + 1] = 128 + clamp(b * 1.1, -120, 120); d.data[i + 2] = 255; d.data[i + 3] = 255 } g.putImageData(d, 0, 0) });
    scene.add(new T.Mesh(g, new T.MeshStandardMaterial({ color: '#160e08', roughness: .07, metalness: 0, normalMap: nt, normalScale: new T.Vector2(.10, .10), envMapIntensity: 1.7 })));
    stuff.update.push(dt => { nt.offset.y -= dt * .02; nt.offset.x += dt * .008 });
  }

  // --- trees
  const atlas = treeAtlas(r), patch = m => { m.onBeforeCompile = s => { s.uniforms.wind = wind; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 tile;uniform float wind;').replace('#include <uv_vertex>', '#include <uv_vertex>\n#ifdef USE_MAP\nvMapUv=(uv*.984+.008+tile)*vec2(.25,.5);\n#endif').replace('#include <begin_vertex>', '#include <begin_vertex>\nfloat sw=position.y*position.y*.018;transformed.x+=sin(wind*1.3+instanceMatrix[3].x*.3)*sw;transformed.z+=cos(wind*1.1+instanceMatrix[3].z*.3)*sw;') }; return m };
  const treeM = patch(new T.MeshLambertMaterial({ map: atlas, alphaTest: .42 })), treeD = patch(new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking, map: atlas, alphaTest: .42 })), treeG = crossed(2), chunks = new Map(), mat = new T.Matrix4(), q = new T.Quaternion(), UP = new V3(0, 1, 0), col = new T.Color();
  const plant = (x, z, kind, h, w) => { const k = Math.floor(x / 260) + ',' + Math.floor(z / 260); if (!chunks.has(k)) chunks.set(k, []); chunks.get(k).push([x, M.ground(x, z) - .25, z, kind, h, w]) };
  const HS = new Map(); M.houses.forEach(([x, z, w, d]) => { const k = Math.floor(x / 30) + ',' + Math.floor(z / 30); if (!HS.has(k)) HS.set(k, []); HS.get(k).push([x, z, Math.hypot(w, d) / 2 + 3]) });
  const clearOf = (x, z) => { const a = Math.floor(x / 30), b = Math.floor(z / 30); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const [hx, hz, hr] of HS.get((a + i) + ',' + (b + j)) || []) if (Math.hypot(hx - x, hz - z) < hr) return false; return true };
  const lineCells = new Set(), ck = (x, z) => Math.round(x / 4) + ',' + Math.round(z / 4); M.lines.forEach(([k, p]) => { for (const o of lineOf(p)) for (const e of [-2.5, 0, 2.5]) for (const f of [-2.5, 0, 2.5]) lineCells.add(ck(o.x + e, o.z + f)) });
  const roadDist = new Float32Array(M.nx * M.nz).fill(1e9);
  for (let i = 0; i < M.N; i += 10) { const a = Math.round((M.R[i][0] - M.x0) / M.st), b = Math.round((M.R[i][1] - M.z0) / M.st); for (let v = Math.max(0, b - 95); v < Math.min(M.nz, b + 95); v++) for (let u = Math.max(0, a - 95); u < Math.min(M.nx, a + 95); u++) { const d = Math.hypot(u - a, v - b) * M.st, k = v * M.nx + u; if (d < roadDist[k]) roadDist[k] = d } }
  let trees = 0;
  for (let j = 1; j < M.nz - 1; j++) for (let i = 1; i < M.nx - 1; i++) {
    const k = j * M.nx + i; if (!M.tree[k]) continue;
    const D = roadDist[k], dens = (D < 130 ? 1.7 : D < 340 ? .85 : D < 950 ? .34 : .13) * Q.trees, patchy = Math.sin(i * .21) + Math.sin(j * .17 + 2) + Math.sin((i + j) * .09); let n = Math.floor(dens) + (r() < dens % 1 ? 1 : 0);
    while (n--) {
      const x = M.x0 + (i + r() - .5) * M.st, z = M.z0 + (j + r() - .5) * M.st; let d = 1e9; if (D < 60) { const o = M.onRoad(x, z); if (o) d = o.e } if (d < 11.5 || lineCells.has(ck(x, z)) || !clearOf(x, z)) continue;
      const u = r(); let kind; if (patchy > .9) kind = u < .45 ? 4 : u < .75 ? 5 : u < .9 ? 6 : 2; else if (patchy < -1) kind = u < .45 ? 3 : u < .75 ? 2 : 1; else kind = u < .32 ? 0 : u < .6 ? 1 : u < .74 ? 2 : u < .84 ? 3 : u < .93 ? 4 : 6;
      const h = (kind === 6 ? 19 + r() * 7 : kind > 3 ? 10 + r() * 9 : 11 + r() * 8) * (D > 340 ? 1.25 : 1); plant(x, z, kind, h, h * (kind > 3 ? .72 : .86) * (D > 340 ? 1.5 : 1)); if (d < 45) solid(x, z, .32); trees++;
      if (d < 26 && r() < .7) plant(x + (r() - .5) * 5, z + (r() - .5) * 5, 7, 2.2 + r() * 2.4, 4 + r() * 2);
    }
  }
  for (const [x, z, w, d] of M.houses) for (let i = 0; i < 2; i++) {   // yard trees
    const a = r() * 6.28, l = Math.hypot(w, d) / 2 + 6 + r() * 9, X = x + Math.cos(a) * l, Z = z + Math.sin(a) * l, o = M.onRoad(X, Z); if (o && o.e < 12 || !clearOf(X, Z) || lineCells.has(ck(X, Z))) continue;
    const h = 8 + r() * 9; plant(X, Z, [0, 1, 2, 4, 5][r() * 5 | 0], h, h * .9); solid(X, Z, .32);
  }
  for (const list of chunks.values()) {
    const g = treeG.clone(), o = new T.InstancedMesh(g, treeM, list.length), tl = new Float32Array(list.length * 2);
    list.forEach(([x, y, z, k, h, w], i) => { q.setFromAxisAngle(UP, r() * 6.28); mat.compose(new V3(x, y, z), q, new V3(w, h, w)); o.setMatrixAt(i, mat); tl.set(TILES[k], i * 2); const v = .62 + r() * .30; col.setRGB(v * (.86 + r() * .2), v, v * .95); o.setColorAt(i, col) });
    g.setAttribute('tile', new T.InstancedBufferAttribute(tl, 2)); o.customDepthMaterial = treeD; o.castShadow = true; o.computeBoundingSphere(); scene.add(o);
  }

  // --- tall grass and flowers along the shoulder
  stuff.grassAt = () => {};
  if (Q.grass) {
    const c = cvs(512, 128), g = c.getContext('2d');
    for (let k = 0; k < 4; k++) {
      for (let i = 0; i < 80; i++) { const x = k * 128 + 14 + r() * 100, h = 40 + r() * 80, b = (r() - .5) * 26; g.strokeStyle = `hsl(${64 + r() * 34},${32 + r() * 22}%,${17 + r() * 27}%)`; g.lineWidth = 1.4 + r() * 1.6; g.beginPath(); g.moveTo(x, 128); g.quadraticCurveTo(x + b * .2, 128 - h * .6, clamp(x + b, k * 128 + 3, k * 128 + 125), 128 - h); g.stroke() }
      if (k > 1) for (let i = 0; i < 13; i++) { const x = k * 128 + 16 + r() * 96, y = 14 + r() * 60; g.fillStyle = k === 2 ? '#f2f1ea' : '#8d68b8'; g.beginPath(); g.arc(x, y, 3.6, 0, 7); g.fill(); if (k === 2) { g.fillStyle = '#e2b52c'; g.beginPath(); g.arc(x, y, 1.4, 0, 7); g.fill() } }
    }
    const gt = new T.CanvasTexture(c); gt.colorSpace = T.SRGBColorSpace; const gg = crossed(2), bm = new T.MeshLambertMaterial({ map: gt, alphaTest: .35 });
    bm.onBeforeCompile = s => { s.uniforms.wind = wind; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float tile;uniform float wind;').replace('#include <uv_vertex>', '#include <uv_vertex>\n#ifdef USE_MAP\nvMapUv=vec2((uv.x*.96+.02+tile)*.25,uv.y);\n#endif').replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.x+=sin(wind*2.1+instanceMatrix[3].x)*position.y*.09;') };
    const tufts = [];
    for (let s0 = 0; s0 < M.len; s0 += 80) {
      const list = []; for (let i = 0; i < 80 * Q.grass; i++) { const d = (r() < .5 ? -1 : 1) * (5.7 + Math.pow(r(), 1.5) * 9), a = M.at(s0 + r() * 80, d), y = M.surface(a.x, a.z); if (Math.abs(y - a.y) > 2 || lineCells.has(ck(a.x, a.z))) continue; list.push([a.x, y, a.z, r() < .72 ? r() * 2 | 0 : 2 + (r() * 2 | 0), .45 + r() * .55]) }
      const h = gg.clone(), o = new T.InstancedMesh(h, bm, list.length), tl = new Float32Array(list.length); list.forEach(([x, y, z, k, e], i) => { q.setFromAxisAngle(UP, r() * 6.28); mat.compose(new V3(x, y - .05, z), q, new V3(1 + r() * .6, e, 1 + r() * .6)); o.setMatrixAt(i, mat); tl[i] = k });
      h.setAttribute('tile', new T.InstancedBufferAttribute(tl, 1)); o.receiveShadow = true; o.computeBoundingSphere(); o.visible = false; scene.add(o); tufts.push([s0 + 40, o]);
    }
    stuff.grassAt = s => { for (const [m, o] of tufts) o.visible = Math.abs(m - s) < 190 };
  }

  // --- houses, garages, barns
  const geo = () => ({ p: [], n: [], u: [], c: [] }), W = geo(), RF = geo(), D = geo(), MW = geo(), C = h => { const c = new T.Color(h); return [c.r, c.g, c.b] };
  const quad = (G, a, b, c, d, uv, cl) => { const e = b.map((v, i) => v - a[i]), f = c.map((v, i) => v - a[i]), n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], l = Math.hypot(...n) || 1; for (const [k, v] of [[a, 0], [b, 1], [c, 2], [a, 0], [c, 2], [d, 3]]) { G.p.push(...k); G.n.push(n[0] / l, n[1] / l, n[2] / l); G.u.push(...uv[v]); G.c.push(...cl) } };
  const finish = (G, mt) => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(G.p, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(G.n, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(G.u, 2)); g.setAttribute('color', new T.Float32BufferAttribute(G.c, 3)); const o = new T.Mesh(g, mt); o.castShadow = o.receiveShadow = true; scene.add(o) };
  const SID = ['#e9e6dc', '#d8d2c0', '#c9d0d2', '#b9a98c', '#8f9f94', '#dfe3e4', '#8a5a44', '#a7b3bd', '#e4d9b8', '#6f7f8c'].map(C), ROOF = ['#4a4643', '#5b5049', '#3d4146', '#6a5a4e', '#54433a'].map(C), WHITE = C('#f0efe9');
  const box = (cx, cz, w, d, a, y0, h, roofH, wall, roof, GW) => {   // a gabled box; the ridge runs along w
    const c = Math.cos(a), s = Math.sin(a), P = (u, v, y) => [cx + u * c - v * s, y, cz + u * s + v * c], x = w / 2, z = d / 2, y1 = y0 + h, b = y0 - 1.6, U = l => [[0, 0], [l / 4, 0], [l / 4, (h + 1.6) / 4], [0, (h + 1.6) / 4]], over = .4;
    quad(GW, P(-x, z, b), P(x, z, b), P(x, z, y1), P(-x, z, y1), U(w), wall); quad(GW, P(x, -z, b), P(-x, -z, b), P(-x, -z, y1), P(x, -z, y1), U(w), wall); quad(GW, P(x, z, b), P(x, -z, b), P(x, -z, y1), P(x, z, y1), U(d), wall); quad(GW, P(-x, -z, b), P(-x, z, b), P(-x, z, y1), P(-x, -z, y1), U(d), wall);
    if (!roofH) { quad(RF, P(-x, z, y1), P(x, z, y1), P(x, -z, y1), P(-x, -z, y1), [[0, 0], [1, 0], [1, 1], [0, 1]], roof); return P }
    const t = y1 + roofH; for (const e of [-1, 1]) { const T1 = P(e * x, 0, t); quad(GW, P(e * x, e * z, y1), P(e * x, -e * z, y1), T1, T1, [[0, 0], [d / 4, 0], [d / 8, roofH / 4], [d / 8, roofH / 4]], wall) }
    const ox = x + over, oz = z + over, dy = roofH / z * over, k = Math.hypot(oz, roofH + dy) / 4, ru = [[0, 0], [w / 4, 0], [w / 4, k], [0, k]];
    quad(RF, P(-ox, oz, y1 - dy), P(ox, oz, y1 - dy), P(ox, 0, t + .08), P(-ox, 0, t + .08), ru, roof); quad(RF, P(ox, -oz, y1 - dy), P(-ox, -oz, y1 - dy), P(-ox, 0, t + .08), P(ox, 0, t + .08), ru, roof);
    for (const e of [-1, 1]) quad(RF, P(-ox * e, e * oz, y1 - dy - .16), P(ox * e, e * oz, y1 - dy - .16), P(ox * e, e * oz, y1 - dy), P(-ox * e, e * oz, y1 - dy), [[0, 0], [1, 0], [1, .1], [0, .1]], WHITE);
    return P;
  };
  const tile = { win: [0, 0], door: [.5, 0], garage: [0, .5], barn: [.5, .5] }, detail = (P, side, u, y, w, h, k, x, z) => {
    const o = .05, [tu, tv] = tile[k], uv = [[tu, tv], [tu + .5, tv], [tu + .5, tv + .5], [tu, tv + .5]], a = u - w / 2, b = u + w / 2, t = y + h;
    quad(D, ...(side === 0 ? [P(a, z + o, y), P(b, z + o, y), P(b, z + o, t), P(a, z + o, t)] : side === 1 ? [P(b, -z - o, y), P(a, -z - o, y), P(a, -z - o, t), P(b, -z - o, t)] : side === 2 ? [P(x + o, b, y), P(x + o, a, y), P(x + o, a, t), P(x + o, b, t)] : [P(-x - o, a, y), P(-x - o, b, y), P(-x - o, b, t), P(-x - o, a, t)]), uv, [1, 1, 1]);
  };
  for (let [x, z, w, d, a] of M.houses) {
    if (d > w) { [w, d] = [d, w]; a += Math.PI / 2 }
    const ar = w * d, y = Math.max(M.ground(x, z), M.ground(x + 3, z + 3), M.ground(x - 3, z - 3)) + .25, sd = SID[r() * SID.length | 0], rf = ROOF[r() * ROOF.length | 0], o = M.onRoad(x, z), c = Math.cos(a), s = Math.sin(a); let front = 0;
    if (o) { const p = M.at(o.s); front = (p.x - x) * -s + (p.z - z) * c > 0 ? 0 : 1 }
    if (ar < 24) box(x, z, w, d, a, y, 2.1, .9, sd, rf, W);
    else if (ar < 75) { const P = box(x, z, w, d, a, y, 2.6, 1.5, sd, rf, W); detail(P, 2, 0, y, Math.min(d - 1, 4.6), 2.2, 'garage', w / 2, d / 2); detail(P, front, 0, y + 1, 1, 1, 'win', w / 2, d / 2) }
    else if (ar < 290) {
      const two = r() < .28 && ar < 170, h = two ? 5.3 : 2.75, P = box(x, z, w, d, a, y, h, d * (.2 + r() * .12), sd, rf, W);
      for (const sdn of [0, 1]) { const n = Math.max(2, Math.floor(w / 3.1)), door = sdn === front ? 1 + (r() * (n - 1) | 0) : -1; for (let f = 0; f < (two ? 2 : 1); f++) for (let i = 0; i < n; i++) { const u = (i + .5) / n * w - w / 2; if (i === door && !f) detail(P, sdn, u, y - .05, 1, 2.1, 'door', w / 2, d / 2); else detail(P, sdn, u, y + .95 + f * 2.6, 1.35, 1.15, 'win', w / 2, d / 2) } }
      for (const sdn of [2, 3]) for (const u of [-d / 4, d / 4]) detail(P, sdn, u, y + .95, 1.2, 1.15, 'win', w / 2, d / 2);
      if (r() < .6) box(x + c * w * .2, z + s * w * .2, .9, .7, a, y + h + d * .1, 1.6 + d * .1, 0, C('#8a4a3a'), rf, W);
    } else { const barn = r() < .45, P = box(x, z, w, d, a, y, 4.6, d * .2, barn ? C('#8c2a22') : SID[[0, 2, 5, 7][r() * 4 | 0]], C(barn ? '#8f9499' : '#6d7a80'), MW); detail(P, front, 0, y, 4.4, 3.8, 'barn', w / 2, d / 2) }
    const n = Math.max(1, Math.round(w / d)); for (let i = 0; i < n; i++) { const u = ((i + .5) / n - .5) * w; solid(x + u * c, z + u * s, d / 2, 2) }   // solid enough to stop a car
  }

  // --- the mill and other big buildings: real footprints, heights estimated
  const area = p => Math.abs(p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1] }, 0)) / 2, MILL = ['#c9c6bb', '#b4b7b4', '#a9b0b4', '#cfcab8', '#97a0a5'].map(C);
  const prism = (p, y0, h, wall, roof) => {
    let q = p; if (q.reduce((s, a, i) => { const b = q[(i + 1) % q.length]; return s + a[0] * b[1] - b[0] * a[1] }, 0) > 0) q = q.slice().reverse();
    q.forEach((a, i) => { const b = q[(i + 1) % q.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); quad(MW, [a[0], y0 - 3, a[1]], [b[0], y0 - 3, b[1]], [b[0], y0 + h, b[1]], [a[0], y0 + h, a[1]], [[0, 0], [l / 4, 0], [l / 4, (h + 3) / 4], [0, (h + 3) / 4]], wall) });
    for (const f of T.ShapeUtils.triangulateShape(q.map(a => new T.Vector2(a[0], a[1])), [])) { const [a, b, c] = f.map(i => q[i]); if ((b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]) < 0) f.reverse(); for (const i of f) { RF.p.push(q[i][0], y0 + h, q[i][1]); RF.n.push(0, 1, 0); RF.u.push(q[i][0] / 6, q[i][1] / 6); RF.c.push(...roof) } }
  };
  for (const [mill, p] of M.big) {
    const ar = area(p), cx = p.reduce((s, a) => s + a[0], 0) / p.length, cz = p.reduce((s, a) => s + a[1], 0) / p.length;
    prism(p, M.ground(cx, cz), mill ? (ar > 6000 ? 17 : ar > 1500 ? 21 : ar > 300 ? 13 : 7) + r() * 5 : 5.2 + r() * 1.5, mill ? MILL[r() * 5 | 0] : SID[r() * 6 | 0], C('#8f8d86')); if (!mill) solid(cx, cz, Math.min(11, Math.sqrt(ar) / 2.3), 2);
  }
  // spots read off the aerial photo of the mill (1800 x 1050 pixels)
  const KX = 111320 * Math.cos(45.815 * Math.PI / 180), mp = (px, py) => [(-87.103 + px / 1800 * .024 + 87.10) * KX, -((45.811 - py / 1050 * .014) - 45.815) * 111150], gy = p => M.ground(p[0], p[1]);
  const rect = (px, py, w, d, a) => { const [x, z] = mp(px, py), c = Math.cos(a), s = Math.sin(a); return [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]].map(([u, v]) => [x + u * c - v * s, z + u * s + v * c]) };
  for (const [px, py, w, d, h, k] of [[985, 452, 34, 30, 56, 1], [1040, 500, 30, 26, 44, 2], [925, 492, 26, 22, 38, 0], [1085, 478, 18, 18, 33, 4], [840, 455, 90, 40, 24, 3], [760, 505, 60, 40, 20, 1]]) prism(rect(px, py, w, d, .13), gy(mp(px, py)), h, MILL[k], C('#7f7d78'));
  const conc = new T.MeshStandardMaterial({ color: '#b9b4aa', roughness: .9 }), steel = new T.MeshStandardMaterial({ color: '#8c9296', roughness: .5, metalness: .6 }), mesh = (g, m, x, y, z) => { const o = new T.Mesh(g, m); o.position.set(x, y, z); o.castShadow = true; scene.add(o); return o }, stacks = [];
  for (const [px, py, h, rd, st] of [[905, 540, 92, 3.1, 1], [1010, 438, 76, 2.4, 1], [1098, 505, 62, 1.8, 1], [955, 520, 50, 1.3, 0]]) { const p = mp(px, py), y = gy(p); mesh(new T.CylinderGeometry(rd * .72, rd, h, 20), conc, p[0], y + h / 2, p[1]); mesh(new T.CylinderGeometry(rd * .78, rd * .78, 1.6, 20), steel, p[0], y + h - 1, p[1]); if (st) stacks.push([p[0], y + h, p[1], rd]) }
  for (const [px, py, rd, h, c] of [[1035, 568, 9, 13], [1070, 575, 6, 15], [800, 275, 11, 9], [1355, 185, 15, 8, '#c8b28c'], [1437, 195, 15, 8, '#9fd8c4']]) { const p = mp(px, py); mesh(new T.CylinderGeometry(rd, rd, h, 28), c ? new T.MeshStandardMaterial({ color: c, roughness: .7 }) : conc, p[0], gy(p) + h / 2, p[1]) }
  for (const [px, py, rd, h, c] of [[1655, 345, 34, 15, '#a9794c'], [1610, 395, 30, 12, '#a9794c'], [1410, 612, 42, 13, '#cbb287'], [1215, 575, 22, 9, '#cbb287']]) { const p = mp(px, py), g = new T.ConeGeometry(rd, h, 40, 6), a = g.attributes.position; for (let i = 0; i < a.count; i++) a.setY(i, a.getY(i) + (r() - .5) * .9); g.computeVertexNormals(); mesh(g, new T.MeshStandardMaterial({ color: c, roughness: 1 }), p[0], gy(p) + h / 2 - .4, p[1]) }
  const beam = (a, b, ya, yb, w, h, m) => { const A = new V3(a[0], gy(a) + ya, a[1]), B = new V3(b[0], gy(b) + yb, b[1]), o = mesh(new T.BoxGeometry(w, h, A.distanceTo(B)), m, 0, 0, 0); o.position.copy(A).lerp(B, .5); o.lookAt(B); const n = Math.floor(A.distanceTo(B) / 28); for (let i = 1; i < n; i++) { const p = A.clone().lerp(B, i / n), y = gy([p.x, p.z]); if (p.y - y > 3) for (const s of [-1, 1]) mesh(new T.CylinderGeometry(.25, .25, p.y - y, 6), steel, p.x + s, (p.y + y) / 2, p.z) } };
  beam(mp(1165, 515), mp(1520, 400), 34, 9, 3, 3.2, steel); beam(mp(1400, 415), mp(1465, 370), 16, 5, 2.5, 2.8, steel); beam(mp(1275, 605), mp(1360, 505), 22, 22, 5, 3, steel); beam(mp(1185, 490), mp(1230, 390), 24, 8, 2.4, 2.6, steel);
  beam(mp(524, 484), mp(640, 474), 6, 9, 3.4, 3.2, new T.MeshStandardMaterial({ color: '#cfcab8', roughness: .8 }));   // the walkway across the river
  {   // log piles
    const log = noiseTex(256, (g, S) => { g.fillStyle = '#2b2018'; g.fillRect(0, 0, S, S); for (let i = 0; i < 260; i++) { g.fillStyle = `hsl(${28 + r() * 8},${28 + r() * 14}%,${42 + r() * 20}%)`; g.beginPath(); g.arc(r() * S, r() * S, 6 + r() * 6, 0, 7); g.fill(); g.strokeStyle = '#4a3625'; g.lineWidth = 2; g.stroke() } }, true); log.repeat.set(7, 2); const lm = new T.MeshStandardMaterial({ map: log, roughness: 1 });
    for (const [px, py, a] of [[1395, 480, -.2], [1425, 505, -.2], [1300, 465, .1], [1340, 540, -.9]]) { const p = mp(px, py); mesh(new T.BoxGeometry(48, 6, 7), lm, p[0], gy(p) + 3, p[1]).rotation.y = a }
  }
  const sid = noiseTex(256, (g, S) => { for (let i = 0; i < 24; i++) { const y = i * S / 24, q = g.createLinearGradient(0, y, 0, y + S / 24); q.addColorStop(0, '#fff'); q.addColorStop(.85, '#e6e6e6'); q.addColorStop(1, '#9a9a9a'); g.fillStyle = q; g.fillRect(0, y, S, S / 24 + 1) } }, true);
  const corr = noiseTex(256, (g, S) => { for (let i = 0; i < S; i++) { const v = 200 + 45 * Math.sin(i / S * 6.2832 * 16); g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(i, 0, 1, S) } for (let i = 0; i < 500; i++) { g.fillStyle = `rgba(90,70,50,${r() * .1})`; g.fillRect(r() * S, r() * S, 2 + r() * 8, 20 + r() * 80) } }, true);
  const shg = noiseTex(256, (g, S) => { for (let y = 0; y < 16; y++) for (let x = -1; x < 12; x++) { const v = 165 + r() * 80; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect((x + (y % 2) / 2) * S / 12, y * S / 16, S / 12 - 1, S / 16 - 1.5) } }, true);
  const face = (w, h, f) => { const c = cvs(w, h); f(c.getContext('2d'), w, h); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; return t };
  const dets = face(512, 512, g => {
    g.fillStyle = '#f1f0ea'; g.fillRect(0, 0, 512, 512); const gl = (x, y, w, h) => { const q = g.createLinearGradient(x, y, x + w, y + h); q.addColorStop(0, '#5d7285'); q.addColorStop(.5, '#2a3540'); q.addColorStop(1, '#1b232b'); g.fillStyle = q; g.fillRect(x, y, w, h) };
    gl(22, 278, 100, 212); gl(134, 278, 100, 212); g.fillStyle = '#f1f0ea'; g.fillRect(22, 380, 212, 8); g.fillStyle = '#7a2a22'; g.fillRect(276, 264, 216, 248); gl(320, 290, 128, 80); g.fillStyle = '#c9a44a'; g.beginPath(); g.arc(470, 400, 8, 0, 7); g.fill();
    for (let i = 0; i < 4; i++) { g.fillStyle = '#e4e2d8'; g.fillRect(8, 8 + i * 62, 240, 58); g.strokeStyle = '#a9a69a'; g.lineWidth = 3; for (let k = 0; k < 4; k++) g.strokeRect(16 + k * 58, 16 + i * 62, 48, 42) }
    g.fillStyle = '#d9d7cf'; g.fillRect(264, 8, 240, 248); g.strokeStyle = '#8a877c'; g.lineWidth = 8; g.strokeRect(268, 12, 114, 240); g.strokeRect(388, 12, 114, 240); g.beginPath(); g.moveTo(268, 252); g.lineTo(382, 12); g.moveTo(388, 12); g.lineTo(502, 252); g.stroke();
  });
  const vm = (map, rough, o = {}) => new T.MeshStandardMaterial({ map, vertexColors: true, roughness: rough, ...o });
  finish(W, vm(sid, .85)); finish(RF, vm(shg, .95, { side: T.DoubleSide })); finish(MW, vm(corr, .7)); finish(D, vm(dets, .35));

  // --- poles and wires
  const wood = new T.MeshStandardMaterial({ color: '#5f4c3b', roughness: 1 }), poles = [], one = new V3(1, 1, 1);
  for (let s = 20; s < M.len - 10; s += 46) { const p = M.at(s, 11.2); if (lineCells.has(ck(p.x, p.z))) continue; poles.push({ ...p, y: M.surface(p.x, p.z) }); solid(p.x, p.z, .2) }
  {
    const a = new T.InstancedMesh(new T.CylinderGeometry(.13, .17, 10.5, 8), wood, poles.length), b = new T.InstancedMesh(new T.BoxGeometry(2.4, .12, .12), wood, poles.length), w = [];
    poles.forEach((p, i) => {
      q.setFromAxisAngle(UP, p.yaw); mat.compose(new V3(p.x, p.y + 4.9, p.z), q, one); a.setMatrixAt(i, mat); mat.compose(new V3(p.x, p.y + 9.5, p.z), q, one); b.setMatrixAt(i, mat);
      const o = poles[i + 1]; if (o && Math.hypot(o.x - p.x, o.z - p.z) < 110) for (const [u, h, sag] of [[-1.05, 9.62, .8], [.5, 9.62, .8], [1.05, 9.62, .8], [0, 7.6, 1.1]]) { const f = e => new V3(e.x + e.dz * u, e.y + h, e.z - e.dx * u), A = f(p), B = f(o); let last = A; for (let k = 1; k <= 8; k++) { const t = k / 8, v = A.clone().lerp(B, t); v.y -= sag * 4 * t * (1 - t); w.push(...last.toArray(), ...v.toArray()); last = v } }
    });
    a.castShadow = b.castShadow = true; scene.add(a, b); const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(w, 3)); scene.add(new T.LineSegments(g, new T.LineBasicMaterial({ color: '#15161a' })));
  }
  // --- signs
  const sign = (s, d, t, w, h, back = 0, y = 2.1) => {
    const p = M.at(s, d), g = new T.Group(); g.position.set(p.x, M.surface(p.x, p.z), p.z); g.rotation.y = p.yaw + (back ? 0 : Math.PI);
    const a = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshStandardMaterial({ map: t, roughness: .5, alphaTest: .5, emissive: '#ffffff', emissiveMap: t, emissiveIntensity: .12 })); a.position.set(0, y, .05);
    const b = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshStandardMaterial({ map: t, color: '#333', alphaTest: .5 })); b.rotation.y = Math.PI; b.position.set(0, y, .04);
    const k = new T.Mesh(new T.BoxGeometry(.07, y + h / 2, .05), steel); k.position.y = (y + h / 2) / 2; g.add(a, b, k); g.traverse(o => o.castShadow = true); scene.add(g); solid(p.x, p.z, .1, .25);
  };
  const speed = n => face(192, 256, (g, w, h) => { g.fillStyle = '#f5f5f0'; g.beginPath(); g.roundRect(0, 0, w, h, 14); g.fill(); g.strokeStyle = '#111'; g.lineWidth = 6; g.beginPath(); g.roundRect(9, 9, w - 18, h - 18, 10); g.stroke(); g.fillStyle = '#111'; g.textAlign = 'center'; g.font = '700 38px Arial'; g.fillText('SPEED', w / 2, 56); g.fillText('LIMIT', w / 2, 96); g.font = '800 122px Arial'; g.fillText(n, w / 2, 216) });
  sign(470, -7, speed(45), .75, 1); sign(2400, -7, speed(55), .75, 1); sign(4300, -7, speed(55), .75, 1);
  let tight = 0; for (let i = 0; i < M.N; i++) if (Math.abs(M.cur[i]) > Math.abs(M.cur[tight])) tight = i; stuff.corner = tight * 4; const lf = M.cur[tight] > 0 ? -1 : 1;
  sign(stuff.corner - 210, -7, face(256, 256, g => { g.translate(128, 128); g.rotate(Math.PI / 4); g.fillStyle = '#f4b81c'; g.beginPath(); g.roundRect(-88, -88, 176, 176, 12); g.fill(); g.strokeStyle = '#111'; g.lineWidth = 5; g.beginPath(); g.roundRect(-80, -80, 160, 160, 9); g.stroke(); g.rotate(-Math.PI / 4); g.fillStyle = '#111'; g.lineWidth = 20; g.beginPath(); g.moveTo(-lf * 22, 62); g.lineTo(-lf * 22, -14); g.lineTo(lf * 26, -14); g.stroke(); g.beginPath(); g.moveTo(lf * 24, -44); g.lineTo(lf * 62, -14); g.lineTo(lf * 24, 16); g.fill() }), 1.15, 1.15);
  {
    const arrow = face(512, 256, (g, w, h) => { g.fillStyle = '#f4b81c'; g.fillRect(0, 0, w, h); g.fillStyle = '#111'; g.translate(w / 2, h / 2); g.scale(lf, 1); g.fillRect(-190, -26, 250, 52); g.beginPath(); g.moveTo(50, -88); g.lineTo(200, 0); g.lineTo(50, 88); g.fill() });
    const p = M.at(stuff.corner - 26), x = p.x + p.dx * 40, z = p.z + p.dz * 40, g = new T.Group(); g.position.set(x, M.surface(x, z), z); g.rotation.y = p.yaw + Math.PI;
    const a = new T.Mesh(new T.PlaneGeometry(2.4, 1.2), new T.MeshStandardMaterial({ map: arrow, roughness: .5, emissive: '#fff', emissiveMap: arrow, emissiveIntensity: .15, side: T.DoubleSide })); a.position.y = 1.9; g.add(a); for (const s of [-.8, .8]) { const k = new T.Mesh(new T.BoxGeometry(.09, 2.4, .06), steel); k.position.set(s, 1.2, -.05); g.add(k) } scene.add(g);
  }
  const xb = face(256, 256, g => { g.translate(128, 128); g.font = '800 30px Arial'; g.textAlign = 'center'; for (const s of [-1, 1]) { g.save(); g.rotate(s * .78); g.fillStyle = '#f6f6f2'; g.fillRect(-122, -21, 244, 42); g.fillStyle = '#111'; g.fillText(s < 0 ? 'CROSSING' : 'RAIL     ROAD', 0, 11); g.restore() } });
  for (const s of stuff.cross) { sign(s - 9, -6.6, xb, 1.3, 1.3, 0, 2.7); sign(s + 9, 6.6, xb, 1.3, 1.3, 1, 2.7) }
  {   // mailboxes
    const list = []; for (const [x, z, w, d] of M.houses) { const o = M.onRoad(x, z); if (!o || o.e > 75 || w * d < 75) continue; const p = M.at(o.s + 5, 6.1 * Math.sign(o.d)); if (list.some(e => Math.hypot(e.x - p.x, e.z - p.z) < 9)) continue; list.push(p) }
    const a = new T.InstancedMesh(new T.BoxGeometry(.1, 1.1, .1), wood, list.length), b = new T.InstancedMesh(new T.CapsuleGeometry(.13, .3, 4, 10).rotateX(Math.PI / 2), new T.MeshStandardMaterial({ roughness: .5, metalness: .3 }), list.length);
    list.forEach((p, i) => { const y = M.surface(p.x, p.z); q.setFromAxisAngle(UP, p.yaw + Math.PI / 2); mat.compose(new V3(p.x, y + .5, p.z), q, one); a.setMatrixAt(i, mat); mat.compose(new V3(p.x, y + 1.15, p.z), q, one); b.setMatrixAt(i, mat); b.setColorAt(i, col.set(['#20242a', '#c9ccd0', '#7a1f1c', '#23406b'][r() * 4 | 0])); solid(p.x, p.z, .15, .25) }); a.castShadow = b.castShadow = true; scene.add(a, b);
  }
  {   // a string of boxcars on the siding beside the road
    let best = null; for (const L of rails) { const run = L.filter(p => { const o = M.onRoad(p.x, p.z); return o && o.e > 13 && o.e < 75 && o.s > 900 && o.s < 2600 }); if (!best || run.length > best.length) best = run }
    const cm = ['#6d2f22', '#5a3a2c', '#2f4a3a', '#7b6a4a', '#3a4654', '#7d2b24'].map(c => new T.MeshStandardMaterial({ map: corr, color: c, roughness: .8 })), g = new T.BoxGeometry(3, 3.5, 15), bogie = new T.BoxGeometry(2.4, .9, 3), dark = new T.MeshStandardMaterial({ color: '#17181a', roughness: .9 }); let last = -1e9, run = 0, n = 0;
    if (best) for (let i = 1; i < best.length && n < 26; i++) {
      const p = best[i], u = Math.hypot(p.x - best[i - 1].x, p.z - best[i - 1].z); if (u > 30) { last = run; continue } run += u; if (run - last < 16.8 || M.onRoad(p.x, p.z).e < 14) continue; last = run; n++;
      const y = M.surface(p.x, p.z), yaw = Math.atan2(p.dx, p.dz), c = mesh(g, cm[r() * cm.length | 0], p.x, y + 2.95, p.z); c.rotation.y = yaw; c.receiveShadow = true; for (const s of [-5, 5]) mesh(bogie, dark, p.x + p.dx * s, y + .6, p.z + p.dz * s).rotation.y = yaw; for (const s of [-6, -3, 0, 3, 6]) solid(p.x + p.dx * s, p.z + p.dz * s, 1.7, 2);
    }
  }
  stuff.banner = (s, text, bg) => {   // start and finish
    const p = M.at(s), t = face(1024, 128, (g, w, h) => { g.fillStyle = bg; g.fillRect(0, 0, w, h); for (let i = 0; i < 64; i++) for (let k = 0; k < 2; k++) { g.fillStyle = (i + k) % 2 ? '#fff' : '#111'; g.fillRect(i * 16, k * 12, 16, 12); g.fillRect(i * 16, h - 24 + k * 12, 16, 12) } g.fillStyle = '#fff'; g.font = '800 74px Arial'; g.textAlign = 'center'; g.fillText(text, w / 2, 90) }), g = new T.Group(); g.position.set(p.x, p.y, p.z); g.rotation.y = p.yaw + Math.PI;
    const a = new T.Mesh(new T.PlaneGeometry(13, 1.6), new T.MeshStandardMaterial({ map: t, side: T.DoubleSide, roughness: .8 })); a.position.y = 5.6; g.add(a); for (const x of [-6.6, 6.6]) { const k = new T.Mesh(new T.CylinderGeometry(.09, .09, 7.4, 8), steel); k.position.set(x, 2.8, 0); g.add(k); const c = M.at(s, x); solid(c.x, c.z, .15) } g.traverse(o => o.castShadow = true); scene.add(g);
  };
  {   // steam from the stacks, drifting off
    const pt = face(128, 128, g => { for (let i = 0; i < 46; i++) { const a = r() * 6.28, d = Math.sqrt(r()) * 36, q = 10 + r() * 18, x = 64 + Math.cos(a) * d, y = 64 + Math.sin(a) * d, w = g.createRadialGradient(x, y, 0, x, y, q); w.addColorStop(0, 'rgba(255,255,255,.16)'); w.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = w; g.fillRect(0, 0, 128, 128) } }), puffs = []; let t = 0;
    for (const [x, y, z, rd] of stacks) for (let i = 0; i < 22; i++) { const o = new T.Sprite(new T.SpriteMaterial({ map: pt, color: '#f4efe8', transparent: true, depthWrite: false, rotation: r() * 6 })); scene.add(o); puffs.push([o, x, y, z, rd, i / 22]) }
    stuff.update.push(dt => { t += dt / 26; for (const [o, x, y, z, rd, f] of puffs) { const k = (t + f) % 1, e = Math.pow(k, .8), s = rd * 3 + k * 62; o.position.set(x + e * 150 + Math.sin(f * 40) * 5 * k, y + 70 * Math.pow(k, .55), z - e * 55 + Math.cos(f * 33) * 5 * k); o.scale.set(s, s, 1); o.material.opacity = Math.min(1, k * 14) * Math.pow(1 - k, 1.4) * .85 } });
  }
  stuff.trees = trees; return stuff;
}
