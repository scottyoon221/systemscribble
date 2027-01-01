// node train/train.js  -> writes model.js. Trains a one-hidden-layer network on distorted templates.
import fs from 'node:fs'; import path from 'node:path'; import { T } from './templates.js';
const here = import.meta.dirname; (0, eval)(fs.readFileSync(path.join(here, '../recognizer.js'), 'utf8'));
const { features, N_FEAT } = globalThis.Recog;
let seed = +(process.env.SEED || 3); export const R = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const G = () => Math.sqrt(-2 * Math.log(1 - R())) * Math.cos(6.2832 * R()), U = (a, b) => a + (b - a) * R(), pick = a => a[Math.floor(R() * a.length)];
const parse = s => ({ curve: s[0] === '~', p: s.replace('~', '').split(' ').map(q => q.split(',').map(Number)) });
const lib = Object.fromEntries(Object.entries(T).map(([k, v]) => [k, v.map(x => x.map(parse))]));
function spline(p) {
  const o = []; for (let i = 0; i < p.length - 1; i++) { const a = p[i - 1] || p[i], b = p[i], c = p[i + 1], d = p[i + 2] || c;
    for (let t = 0; t < 1; t += 0.1) { const f = k => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3); o.push([f(0), f(1)]); } } o.push(p.at(-1)); return o;
}
const line = p => { const o = []; for (let i = 0; i < p.length - 1; i++) for (let t = 0; t < 1; t += 0.05) o.push([p[i][0] + (p[i + 1][0] - p[i][0]) * t, p[i][1] + (p[i + 1][1] - p[i][1]) * t]); o.push(p.at(-1)); return o; };
const FREE = new Set(['arrow', '|']), TILT = { triangle: 25, star: 20, rect: 14, diamond: 9, heart: 12, pentagon: 14, hexagon: 14, database: 5, pipe: 5, person: 6 };
export function draw(cls, lvl = 1, variant) {
  const v = variant || pick(lib[cls]), j = lvl * U(1, 5.5), a = (FREE.has(cls) ? U(0, 360) : G() * (TILT[cls] || 6) * 0.7 * lvl) * Math.PI / 180, sh = FREE.has(cls) || TILT[cls] ? G() * 0.05 : G() * 0.13 * lvl;
  const ax = cls === 'arrow' || cls === '|' ? 1 : Math.exp(G() * (cls === 'rect' ? 0.4 : cls === 'database' || cls === 'pipe' ? 0.35 : 0.2)), warp = [G(), G(), G(), G()].map(q => q * 4 * lvl);
  const shrink = cls === 'arrow' ? U(0.35, 1.1) : 1;
  let st = v.map(({ curve, p }) => {
    const ox = G() * j * 0.7, oy = G() * j * 0.7; let last = null, lq = null;
    const q = p.map(b => { if (last && b[0] === last[0] && b[1] === last[1]) return lq; last = b; return lq = [b[0] + ox + G() * j, 50 + (b[1] - 50) * shrink + oy + G() * j]; });
    let s = curve ? spline(q) : line(q);
    if (R() < 0.6) for (let k = Math.floor(U(1, 5)); k--;) s = s.map((z, i) => s[i - 1] && s[i + 1] ? [(s[i - 1][0] + z[0] + s[i + 1][0]) / 3, (s[i - 1][1] + z[1] + s[i + 1][1]) / 3] : z);
    if (p.length > 1 && s.length > 14 && R() < 0.5) { const n = Math.floor(U(0, s.length * 0.07)), m = Math.floor(U(0, s.length * 0.07)); s = s.slice(n, s.length - m); }
    else if (R() < 0.4 && s.length > 6) { const e = s.at(-1), f = s.at(-5), k = U(0, 1.5); s.push([e[0] + (e[0] - f[0]) * k, e[1] + (e[1] - f[1]) * k]); }
    return s;
  });
  if (st.length > 1 && R() < 0.07) { const i = Math.floor(R() * (st.length - 1)); st.splice(i, 2, st[i].concat(line([st[i].at(-1), st[i + 1][0]]), st[i + 1])); }
  const w1 = U(0.03, 0.09), ph = U(0, 6), amp = U(0, 1.8) * lvl, jit = U(0, 0.7) * lvl, ca = Math.cos(a), sa = Math.sin(a);
  return st.map((s, n) => s.map(([x, y], i) => {
    x -= 50; y -= 50; const u = x / 50, w = y / 50; x += warp[0] * u * w + warp[1] * (w * w - 0.5); y += warp[2] * u * w + warp[3] * (u * u - 0.5);
    x = x * ax + sh * y; x += amp * Math.sin(i * w1 * 6 + ph + n) + G() * jit; y += amp * Math.cos(i * w1 * 5 + ph * 2 + n) + G() * jit;
    return [x * ca - y * sa, x * sa + y * ca];
  }));
}
const letters = Object.keys(T).filter(k => k.length === 1 && k !== '|');
function junk() {
  const k = R();
  if (k < 0.45) { let x = 0; const wide = letters.filter(q => !'1!Ilijtr7JLVUf'.includes(q)); return Array.from({ length: R() < 0.75 ? 2 : 3 }, () => { const s = draw(pick(wide), 0.8), f = U(0.7, 1.05), xs = s.flat().map(p => p[0]), lo = Math.min(...xs), hi = Math.max(...xs), o = x - lo * f; x += (hi - lo) * f + U(14, 50); return s.map(t => t.map(p => [p[0] * f + o, p[1] * f])); }).flat(); }
  if (k < 0.57) { const put = (c, x, y, a, b) => draw(c, 0.7).map(t => t.map(p => [x + p[0] * a, y + p[1] * b])), box = pick(['rect', 'O', 'diamond', 'database']), L = U(0.4, 1), a = U(-0.4, 0.4), at = (q) => [50 + q * 100 * L, a * 100 * q * L];
    const o = put(box, 0, 0, 1, U(0.6, 1)), ar = [line([at(0), at(1)])]; if (R() < 0.7) ar.push(line([[at(1)[0] - 18, at(1)[1] - 14], at(1), [at(1)[0] - 18, at(1)[1] + 14]])); if (R() < 0.5) ar.push(...put(pick(['rect', 'O', 'database']), at(1)[0] + 50, at(1)[1], 1, U(0.6, 1))); const g = o.concat(ar), t = R(); return g.map(q => q.map(([x, y]) => t < 0.35 ? [y, x] : t < 0.6 ? [-x, y] : [x, y])); }
  if (k < 0.72) { const n = Math.floor(U(4, 12)); return [spline(Array.from({ length: n }, () => [U(0, 100), U(0, 100)]))]; }
  if (k < 0.84) { const n = Math.floor(U(7, 13)), h = U(8, 45); return [(R() < 0.5 ? spline : line)(Array.from({ length: n }, (_, i) => [i * 100 / n + G() * 2, (i % 2 ? h : -h) + G() * 4]))]; }
  if (k < 0.93) { const n = U(1.7, 5) * 6.28, o = []; for (let t = 0; t < n; t += 0.2) o.push([Math.cos(t) * t * 5 + G(), Math.sin(t) * t * 5 + G()]); return [o]; }
  return Array.from({ length: Math.floor(U(3, 7)) }, () => line([[U(0, 100), U(0, 100)], [U(0, 100), U(0, 100)]]));
}
export const classes = [...Object.keys(T), 'none'], LVL = +(process.env.LVL || 1.3), sample = c => c === 'none' ? junk() : draw(c);
const cut = st => R() < 0.25 ? st.flatMap(s => { if (s.length < 16 || R() < 0.4) return [s]; const k = Math.floor(U(0.2, 0.8) * s.length); return [s.slice(0, k + 1), s.slice(k)]; }) : st;
const trainSample = c => { const x = features(c === 'none' ? junk() : cut(draw(c, LVL * U(0.6, 1.5)))); if (R() < 0.3) for (let i = 4; i < N_FEAT - 2; i += 5) x[i] = 0; return x; };
if (process.argv[1]?.endsWith('train.js')) {
  const C = classes.length, H = 128, D = N_FEAT, EP = +(process.env.EPOCHS || 34), PER = 320, B = 64;
  const mk = (n, s) => { const w = Float32Array.from({ length: n }, () => G() * s); return { w, g: new Float32Array(n), m: new Float32Array(n), v: new Float32Array(n) }; };
  const W1 = mk(D * H, 0.06), B1 = mk(H, 0), W2 = mk(H * C, 0.1), B2 = mk(C, 0), P = [W1, B1, W2, B2]; let step = 0;
  for (let e = 0; e < EP; e++) {
    const idx = []; classes.forEach((c, i) => { for (let k = 0; k < (c === 'none' ? PER * 5 : ['|', 'O', 'arrow', 'rect'].includes(c) ? PER * 1.6 : PER); k++) idx.push(i); }); for (let i = idx.length; i--;) { const k = Math.floor(R() * (i + 1)); [idx[i], idx[k]] = [idx[k], idx[i]]; }
    let ok = 0, loss = 0; const t0 = Date.now(), lr = 0.0022 * 0.5 * (1 + Math.cos(Math.PI * e / EP)) + 2e-5;
    for (let q = 0; q < idx.length; q++) {
      const y = idx[q], x = trainSample(classes[y]), h = Float32Array.from(B1.w), z = Float32Array.from(B2.w), nz = [];
      for (let i = 0; i < D; i++) if (x[i]) { if (R() < 0.08) continue; nz.push(i); const o = i * H, v = x[i]; for (let j = 0; j < H; j++) h[j] += v * W1.w[o + j]; }
      for (let j = 0; j < H; j++) { h[j] = h[j] > 0 && R() > 0.15 ? h[j] / 0.85 : 0; if (h[j]) for (let c = 0; c < C; c++) z[c] += h[j] * W2.w[j * C + c]; }
      let mx = -1e9, am = 0, s = 0; for (let c = 0; c < C; c++) if (z[c] > mx) { mx = z[c]; am = c; } for (let c = 0; c < C; c++) s += z[c] = Math.exp(z[c] - mx); ok += am === y;
      const dh = new Float32Array(H); loss -= Math.log(z[y] / s + 1e-9);
      for (let c = 0; c < C; c++) { z[c] = z[c] / s - (c === y ? 0.96 : 0) - 0.04 / C; B2.g[c] += z[c]; }
      for (let j = 0; j < H; j++) if (h[j]) { const o = j * C; let d = 0; for (let c = 0; c < C; c++) { d += z[c] * W2.w[o + c]; W2.g[o + c] += z[c] * h[j]; } dh[j] = d / 0.85; B1.g[j] += dh[j]; }
      for (const i of nz) { const o = i * H, v = x[i]; for (let j = 0; j < H; j++) W1.g[o + j] += dh[j] * v; }
      if (q % B === B - 1) { step++; const c1 = 1 - 0.9 ** step, c2 = 1 - 0.999 ** step; for (const p of P) for (let i = 0; i < p.w.length; i++) { const g = p.g[i] / B; p.g[i] = 0; p.m[i] = 0.9 * p.m[i] + 0.1 * g; p.v[i] = 0.999 * p.v[i] + 0.001 * g * g; p.w[i] -= lr * (p.m[i] / c1 / (Math.sqrt(p.v[i] / c2) + 1e-8) + 1e-3 * p.w[i]); } }
    }
    if (e % 5 === 4 || e === 0) console.log(`epoch ${e + 1} acc ${(ok / idx.length).toFixed(4)} loss ${(loss / idx.length).toFixed(3)} ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  }
  const enc = p => { const k = p.w.reduce((m, v) => Math.max(m, Math.abs(v)), 1e-9) / 127; return { k, d: Buffer.from(Int8Array.from(p.w, v => Math.round(v / k)).buffer).toString('base64') }; };
  fs.writeFileSync(path.join(here, process.env.OUT || '../model.js'), '// Weights made by train/train.js. Not for hand editing.\nglobalThis.MODEL = ' + JSON.stringify({ classes, hidden: H, w1: enc(W1), b1: enc(B1), w2: enc(W2), b2: enc(B2) }) + ';\n');
}
