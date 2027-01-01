// Turns rough ink into clean shapes and text. Pure functions: no DOM, so it also runs in Node.
// A stroke is an array of [x, y]. MODEL (model.js) holds the weights that train/train.js produced.
(function (root) {
  const GRID = 12, N_FEAT = GRID * GRID * 5 + 2;
  const SHAPES = { '|': 'Line', O: 'Circle', rect: 'Rectangle', triangle: 'Triangle', diamond: 'Diamond', star: 'Star',
    heart: 'Heart', arrow: 'Arrow', pentagon: 'Pentagon', hexagon: 'Hexagon', cloud: 'Cloud', check: 'Check mark', database: 'Database', pipe: 'Pipe', person: 'Person' };
  const isLetter = c => c.length === 1;            // 'O' and '|' are both a letter and a shape
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

  function bbox(strokes) {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const s of strokes) for (const [x, y] of s) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0, x1, y1, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, size: Math.max(x1 - x0, y1 - y0) };
  }
  const length = s => { let l = 0; for (let i = 1; i < s.length; i++) l += dist(s[i - 1], s[i]); return l; };

  function resample(s, step) {
    if (s.length < 2) return s.slice();
    const out = [s[0]]; let prev = s[0], need = step;
    for (let i = 1; i < s.length; i++) {
      let d = dist(prev, s[i]);
      while (d >= need && d > 0) {
        const t = need / d; prev = [prev[0] + (s[i][0] - prev[0]) * t, prev[1] + (s[i][1] - prev[1]) * t];
        out.push(prev); d -= need; need = step;
      }
      need -= d; prev = s[i];
    }
    if (dist(out[out.length - 1], s[s.length - 1]) > step * 0.1) out.push(s[s.length - 1]);
    return out;
  }

  // Ink becomes a 12x12 map of how much line runs in each of 4 directions, plus where strokes end.
  // Order and direction of strokes do not matter.
  function features(strokes) {
    const f = new Float32Array(N_FEAT), b = bbox(strokes), size = Math.max(b.size, 1), k = (GRID - 2) / size;
    const mid = (GRID - 1) / 2, put = (x, y, ch, v) => {
      const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
      for (const [cx, cy, w] of [[xi, yi, (1 - fx) * (1 - fy)], [xi + 1, yi, fx * (1 - fy)], [xi, yi + 1, (1 - fx) * fy], [xi + 1, yi + 1, fx * fy]])
        if (cx >= 0 && cy >= 0 && cx < GRID && cy < GRID) f[(cy * GRID + cx) * 5 + ch] += w * v;
    };
    for (const raw of strokes) {
      const s = resample(raw, size / 40), p = s.map(([x, y]) => [(x - b.cx) * k + mid, (y - b.cy) * k + mid]);
      for (let i = 1; i < p.length; i++) {
        const a = p[Math.max(0, i - 2)], c = p[Math.min(p.length - 1, i + 1)], len = dist(p[i - 1], p[i]);
        let o = Math.atan2(c[1] - a[1], c[0] - a[0]) / (Math.PI / 4); o = ((o % 4) + 4) % 4;
        const lo = Math.floor(o) % 4, t = o - Math.floor(o), mx = (p[i][0] + p[i - 1][0]) / 2, my = (p[i][1] + p[i - 1][1]) / 2;
        put(mx, my, lo, len * (1 - t)); put(mx, my, (lo + 1) % 4, len * t);
      }
      for (const e of [p[0], p[p.length - 1]]) put(e[0], e[1], 4, 0.7);
    }
    for (let i = 0; i < f.length; i++) f[i] = Math.min(1.5, f[i]);
    f[N_FEAT - 2] = b.w / size; f[N_FEAT - 1] = b.h / size;
    return f;
  }

  let net = null;
  function loadModel(m) {
    const un = ({ d, k }) => { const s = atob(d), a = new Float32Array(s.length); for (let i = 0; i < a.length; i++) a[i] = ((s.charCodeAt(i) << 24) >> 24) * k; return a; };
    net = { classes: m.classes, H: m.hidden, w1: un(m.w1), b1: un(m.b1), w2: un(m.w2), b2: un(m.b2) };
  }
  function classify(strokes) {
    const x = features(strokes), { classes, H, w1, b1, w2, b2 } = net, h = Float32Array.from(b1), z = Float32Array.from(b2), C = classes.length;
    for (let i = 0; i < x.length; i++) if (x[i]) for (let j = 0; j < H; j++) h[j] += x[i] * w1[i * H + j];
    for (let j = 0; j < H; j++) if (h[j] > 0) for (let c = 0; c < C; c++) z[c] += h[j] * w2[j * C + c];
    const top = Math.max(...z); let sum = 0; const e = Array.from(z, v => { const q = Math.exp(v - top); sum += q; return q; });
    return e.map((v, i) => ({ c: classes[i], p: v / sum })).sort((a, b) => b.p - a.p);
  }

  // ---------- geometry ----------
  function hull(pts) {
    const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]), cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const half = q => { const h = []; for (const v of q) { while (h.length > 1 && cr(h[h.length - 2], h[h.length - 1], v) <= 0) h.pop(); h.push(v); } h.pop(); return h; };
    return half(p).concat(half(p.reverse()));
  }
  function segDist(p, a, b) {
    const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0;
    return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
  }
  // Average miss both ways: ink that strays from the outline, and outline that has no ink.
  function misfit(ink, poly, closed) {
    const ring = closed ? poly.concat([poly[0]]) : poly, size = Math.max(bbox([ink]).size, 1);
    let a = 0; for (const p of ink) { let m = 1e9; for (let i = 1; i < ring.length; i++) m = Math.min(m, segDist(p, ring[i - 1], ring[i])); a += m; }
    const o = resample(ring, size / 25); let b = 0;
    for (const p of o) { let m = 1e9; for (const q of ink) m = Math.min(m, dist(p, q)); b += m; }
    return Math.max(a / ink.length, b / o.length) / size;
  }
  const rot = ([x, y], a, cx, cy) => { const c = Math.cos(a), s = Math.sin(a); return [cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c]; };
  function minRect(pts) {
    const h = hull(pts); let best = null;
    for (let i = 0; i < h.length; i++) {
      const a = h[i], b = h[(i + 1) % h.length], t = Math.atan2(b[1] - a[1], b[0] - a[0]), q = bbox([h.map(p => rot(p, -t, 0, 0))]);
      if (!best || q.w * q.h < best.area) best = { area: q.w * q.h, t, q };
    }
    return best;
  }
  const ngon = (n, start, b) => {
    const p = Array.from({ length: n }, (_, i) => { const a = start + i * 2 * Math.PI / n; return [Math.cos(a), Math.sin(a)]; }), u = bbox([p]);
    let sx = b.w / u.w, sy = b.h / u.h; const r = sx / sy; if (r > 0.8 && r < 1.25) sx = sy = (sx + sy) / 2;
    return p.map(([x, y]) => [b.cx + (x - u.cx) * sx, b.cy + (y - u.cy) * sy]);
  };
  const ellipsePts = (cx, cy, rx, ry, a) => Array.from({ length: 48 }, (_, i) => { const t = i * Math.PI / 24; return rot([cx + rx * Math.cos(t), cy + ry * Math.sin(t)], a, cx, cy); });
  const pathOf = (pts, closed) => pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('') + (closed ? 'Z' : '');

  // Engineering parts, drawn to fill a box. v and h are how many dividers run down and across.
  const cloudPath = at => `M${at(.2, 1)}C${at(-.06, 1)} ${at(-.06, .55)} ${at(.16, .52)}C${at(.1, .2)} ${at(.36, .08)} ${at(.44, .24)}C${at(.54, -.1)} ${at(.86, -.02)} ${at(.8, .42)}C${at(1.05, .42)} ${at(1.08, 1)} ${at(.8, 1)}Z`;
  // The load balancer's mark in a square of side s: traffic runs into an upright gate and leaves as three equal arrows.
  function mark(x, y, s) {
    const f = z => z.toFixed(1), at = (u, w) => `${f(x + u * s)} ${f(y + w * s)}`, q = .09;
    return `M${at(0, .5)}L${at(.3, .5)}M${at(.3, q)}Q${at(.3, 0)} ${at(.3 + q, 0)}Q${at(.3 + 2 * q, 0)} ${at(.3 + 2 * q, q)}L${at(.3 + 2 * q, 1 - q)}Q${at(.3 + 2 * q, 1)} ${at(.3 + q, 1)}Q${at(.3, 1)} ${at(.3, 1 - q)}Z`
      + [.14, .5, .86].map(w => `M${at(.48, w)}L${at(1, w)}M${at(.87, w - .11)}L${at(1, w)}L${at(.87, w + .11)}`).join('');
  }
  function part(name, b, v = 0, h = 0) {
    const n = z => z.toFixed(1), x1 = b.x + b.w, y1 = b.y + b.h, frame = [[b.x, b.y], [x1, b.y], [x1, y1], [b.x, y1]], out = { name, pts: frame, d: pathOf(frame, true) };
    if (name === 'Cloud') { out.d = cloudPath((u, w) => `${n(b.x + u * b.w)} ${n(b.y + w * b.h)}`); out.label = [0.08, 0.3, 0.84, 0.66]; }
    if (name === 'Load balancer') {
      const r = Math.min(b.w, b.h) * 0.14, wide = b.w > b.h * 1.5, s = wide ? Math.min(b.h * 0.5, b.w * 0.26) : Math.min(b.h * 0.42, b.w * 0.5), a = `a${n(r)} ${n(r)} 0 0 1 `, pad = wide ? Math.min(b.h * 0.28, b.w * 0.1) : b.h * 0.13;
      const box = `M${n(b.x + r)} ${n(b.y)}H${n(x1 - r)}${a}${n(r)} ${n(r)}V${n(y1 - r)}${a}${n(-r)} ${n(r)}H${n(b.x + r)}${a}${n(-r)} ${n(-r)}V${n(b.y + r)}${a}${n(r)} ${n(-r)}Z`; out.d = box + (wide ? mark(b.x + pad, b.y + (b.h - s) / 2, s) : mark(b.x + (b.w - s) / 2, b.y + pad, s));
      const c = Math.min(b.h * 0.5, b.w * 0.5); out.bare = box + mark(b.x + (b.w - c) / 2, b.y + (b.h - c) / 2, c);   // centred while there is no label
      out.label = wide ? [(pad + s * 1.1) / b.w, 0, 0.96 - (pad + s * 1.1) / b.w, 1] : [0, (pad + s) / b.h, 1, 1 - (pad + s) / b.h];
    }
    if (name === 'Database') { const r = Math.min(b.h * 0.14, b.w * 0.2), a = `A${n(b.w / 2)} ${n(r)} 0 0 `; out.d = `M${n(b.x)} ${n(b.y + r)}${a}1 ${n(x1)} ${n(b.y + r)}${a}1 ${n(b.x)} ${n(b.y + r)}V${n(y1 - r)}${a}0 ${n(x1)} ${n(y1 - r)}V${n(b.y + r)}`; out.label = [0, r * 2 / b.h, 1, 1 - r * 2.4 / b.h]; }
    if (name === 'Pipe') { const r = Math.min(b.w * 0.12, b.h * 0.22), a = `A${n(r)} ${n(b.h / 2)} 0 0 `; out.d = `M${n(x1 - r)} ${n(b.y)}${a}1 ${n(x1 - r)} ${n(y1)}${a}1 ${n(x1 - r)} ${n(b.y)}H${n(b.x + r)}${a}0 ${n(b.x + r)} ${n(y1)}H${n(x1 - r)}`; out.label = [r / b.w, 0, 1 - r * 3 / b.w, 1]; }
    if (name === 'Person') { const w = Math.min(b.w, b.h * 0.62), cx = b.x + b.w / 2, r = b.h * 0.14, y = f => n(b.y + b.h * f), x = f => n(cx + w * f); out.d = `M${n(cx - r)} ${y(.14)}A${n(r)} ${n(r)} 0 1 1 ${n(cx + r)} ${y(.14)}A${n(r)} ${n(r)} 0 1 1 ${n(cx - r)} ${y(.14)}ZM${x(0)} ${y(.28)}V${y(.66)}M${x(-.42)} ${y(.43)}H${x(.42)}M${x(-.38)} ${y(1)}L${x(0)} ${y(.66)}L${x(.38)} ${y(1)}`; }
    if (name === 'Queue' || name === 'Table' || name === 'Stack' || name === 'Grid') {
      const xs = Array.from({ length: v + 2 }, (_, i) => i / (v + 1)), head = name === 'Table' ? Math.min(0.34, 1 / (h + 1)) : 0, ys = head ? [0, ...Array.from({ length: h + 1 }, (_, i) => head + (1 - head) * i / h)] : Array.from({ length: h + 2 }, (_, i) => i / (h + 1));
      for (const f of xs.slice(1, -1)) out.d += `M${n(b.x + f * b.w)} ${n(b.y)}V${n(y1)}`; for (const f of ys.slice(1, -1)) out.d += `M${n(b.x)} ${n(b.y + f * b.h)}H${n(x1)}`;
      out.cells = ys.slice(1).flatMap((y, i) => xs.slice(1).map((x, j) => [xs[j], ys[i], x - xs[j], y - ys[i]])); if (head) out.tint = pathOf([[b.x, b.y], [x1, b.y], [x1, b.y + head * b.h], [b.x, b.y + head * b.h]], true);
    }
    return out;
  }
  function fitShape(c, strokes) {
    const b = bbox(strokes), step = Math.max(b.size / 60, 1), ink = strokes.flatMap(s => resample(s, step)), done = (name, pts, closed = true, d) => ({ name, d: d || pathOf(pts, closed), pts, err: misfit(ink, pts, closed) });
    if (b.size < 4) return null;
    if (c === '|') {
      const s = strokes.reduce((m, q) => length(q) > length(m) ? q : m); let p = s[0], q = s[s.length - 1];
      for (const v of ink) { if (dist(v, q) > dist(p, q)) p = v; } for (const v of ink) { if (dist(v, p) > dist(p, q)) q = v; }
      const dx = Math.abs(q[0] - p[0]), dy = Math.abs(q[1] - p[1]);
      if (dy < dx * 0.13) { const y = (p[1] + q[1]) / 2; p = [p[0], y]; q = [q[0], y]; } else if (dx < dy * 0.13) { const x = (p[0] + q[0]) / 2; p = [x, p[1]]; q = [x, q[1]]; }
      return { ...done('Line', [p, q], false), ends: [p, q] };
    }
    if (c === 'O') {
      const m = minRect(ink), long = Math.max(m.q.w, m.q.h) / Math.max(1, Math.min(m.q.w, m.q.h)), tilt = Math.abs(((m.t * 180 / Math.PI) % 90 + 90) % 90);
      let cx = b.cx, cy = b.cy, rx = b.w / 2, ry = b.h / 2, a = 0, name = 'Ellipse';
      if (Math.max(rx, ry) / Math.min(rx, ry) < 1.25) { rx = ry = (rx + ry) / 2; name = 'Circle'; }
      if (long > 1.4 && tilt > 15 && tilt < 75) { [cx, cy] = rot([m.q.cx, m.q.cy], m.t, 0, 0); rx = m.q.w / 2; ry = m.q.h / 2; a = m.t; name = 'Ellipse'; }
      const deg = (a * 180 / Math.PI).toFixed(1), R = rx.toFixed(1) + ' ' + ry.toFixed(1), e = [rx * Math.cos(a), rx * Math.sin(a)];
      const P = s => (cx + s * e[0]).toFixed(1) + ' ' + (cy + s * e[1]).toFixed(1);
      return done(name, ellipsePts(cx, cy, rx, ry, a), true, `M${P(-1)}A${R} ${deg} 1 1 ${P(1)}A${R} ${deg} 1 1 ${P(-1)}Z`);
    }
    if (c === 'rect') {
      const m = minRect(ink); let t = m.t, w = m.q.w, h = m.q.h, [cx, cy] = rot([m.q.cx, m.q.cy], t, 0, 0);
      const quarter = Math.round(t / (Math.PI / 2)), off = t - quarter * Math.PI / 2;
      if (quarter % 2) [w, h] = [h, w]; t = off;
      if (Math.abs(off) < 0.26) {                    // nearly level: use the typical position of each side, so overshoots don't count
        t = 0; const med = v => v.sort((p, q) => p - q)[v.length >> 1], side = (i, lo, hi, z, r) => { const v = ink.filter(p => Math.abs(p[i] - z) < r).map(p => p[i]); return v.length ? med(v) : z; };
        const l = side(0, 0, 0, b.x, b.w * 0.2), r = side(0, 0, 0, b.x1, b.w * 0.2), u = side(1, 0, 0, b.y, b.h * 0.2), d = side(1, 0, 0, b.y1, b.h * 0.2);
        cx = (l + r) / 2; cy = (u + d) / 2; w = r - l; h = d - u;
      }
      const sq = Math.min(w, h) / Math.max(w, h) > 0.83; if (sq) w = h = (w + h) / 2;
      return done(sq ? 'Square' : 'Rectangle', [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => rot([cx + x * w / 2, cy + y * h / 2], t, cx, cy)));
    }
    if (c === 'triangle') {
      const h = hull(ink); let best = 0, tri = null;
      for (let i = 0; i < h.length; i++) for (let j = i + 1; j < h.length; j++) for (let k = j + 1; k < h.length; k++) {
        const s = Math.abs((h[j][0] - h[i][0]) * (h[k][1] - h[i][1]) - (h[j][1] - h[i][1]) * (h[k][0] - h[i][0])); if (s > best) { best = s; tri = [h[i], h[j], h[k]]; }
      }
      if (!tri) return null; tri = tri.map(p => p.slice());
      for (const ax of [1, 0]) for (let i = 0; i < 3; i++) {   // level a side that is nearly level, centre the tip if nearly centred
        const p = tri[i], q = tri[(i + 1) % 3], r = tri[(i + 2) % 3], o = 1 - ax, run = Math.abs(p[o] - q[o]);
        if (Math.abs(p[ax] - q[ax]) < run * 0.2) { p[ax] = q[ax] = (p[ax] + q[ax]) / 2; const m = (p[o] + q[o]) / 2; if (Math.abs(r[o] - m) < run * 0.13) r[o] = m; }
      }
      return done('Triangle', tri);
    }
    if (c === 'diamond') { let { w, h } = b; if (Math.min(w, h) / Math.max(w, h) > 0.83) w = h = (w + h) / 2; return done('Diamond', [[b.cx, b.cy - h / 2], [b.cx + w / 2, b.cy], [b.cx, b.cy + h / 2], [b.cx - w / 2, b.cy]]); }
    if (c === 'pentagon') return done('Pentagon', ngon(5, -Math.PI / 2, b));
    if (c === 'hexagon') { const f = done('Hexagon', ngon(6, 0, b)), g = done('Hexagon', ngon(6, Math.PI / 2, b)); return f.err < g.err ? f : g; }
    if (c === 'star') {
      const o = ngon(5, -Math.PI / 2, b), cx = o[0][0], cy = (o[2][1] + o[0][1] * 0.809) / 1.809, p = [];
      for (let i = 0; i < 5; i++) { p.push(o[i]); const m = [(o[i][0] + o[(i + 1) % 5][0]) / 2, (o[i][1] + o[(i + 1) % 5][1]) / 2]; p.push([cx + (m[0] - cx) * 0.55, cy + (m[1] - cy) * 0.55]); }
      const r = done('Star', p); r.err *= 0.6; return r;   // a one-line star also has ink inside the outline
    }
    const at = (x, y) => (b.x + x * b.w).toFixed(1) + ' ' + (b.y + y * b.h).toFixed(1);
    const box = [[b.x, b.y], [b.x1, b.y], [b.x1, b.y1], [b.x, b.y1]];
    if (c === 'database' || c === 'pipe' || c === 'person') return { ...part(SHAPES[c], b), err: 0.03 };
    if (c === 'heart') return { name: 'Heart', pts: box, err: 0.03, d: `M${at(.5, 1)}C${at(.2, .75)} ${at(0, .55)} ${at(0, .28)}C${at(0, .1)} ${at(.12, 0)} ${at(.26, 0)}C${at(.37, 0)} ${at(.46, .07)} ${at(.5, .2)}C${at(.54, .07)} ${at(.63, 0)} ${at(.74, 0)}C${at(.88, 0)} ${at(1, .1)} ${at(1, .28)}C${at(1, .55)} ${at(.8, .75)} ${at(.5, 1)}Z` };
    if (c === 'cloud') return { name: 'Cloud', pts: box, err: 0.03, d: cloudPath(at), label: [0.08, 0.3, 0.84, 0.66] };
    if (c === 'check') { const s = strokes[0], lo = ink.reduce((m, p) => p[1] > m[1] ? p : m), l = ink.reduce((m, p) => p[0] < m[0] ? p : m), r = ink.reduce((m, p) => p[0] > m[0] ? p : m); return done('Check mark', [l, lo, r], false); }
    if (c === 'arrow') {
      const shaft = strokes.reduce((m, q) => length(q) > length(m) ? q : m); let tail = shaft[0], tip = tail;
      for (const p of shaft) if (dist(p, tail) > dist(tip, tail)) tip = p;
      const other = strokes.filter(s => s !== shaft).flat();
      if (other.length) { const o = bbox([other]), m = [o.cx, o.cy]; if (dist(m, tail) < dist(m, tip)) [tail, tip] = [tip, tail]; }
      tail = tail.slice(); tip = tip.slice(); const dx = Math.abs(tip[0] - tail[0]), dy = Math.abs(tip[1] - tail[1]);
      if (dy < dx * 0.13) tail[1] = tip[1]; else if (dx < dy * 0.13) tail[0] = tip[0];
      const L = dist(tail, tip); if (L < 8) return null;
      const a = Math.atan2(tip[1] - tail[1], tip[0] - tail[0]), n = Math.min(Math.max(14, L * 0.2), 34), w = s => [tip[0] - n * Math.cos(a + s * 0.5), tip[1] - n * Math.sin(a + s * 0.5)];
      let e = 0; const sh = resample(shaft, step); for (const p of sh) e += segDist(p, tail, tip); e /= sh.length * L;
      return { name: 'Arrow', ends: [tail, tip], pts: [tail, tip], d: pathOf([tail, tip]) + pathOf([w(1), tip, w(-1)]), err: e };
    }
    return null;
  }
  const LIMIT = { '|': 0.045, O: 0.075, rect: 0.075, triangle: 0.075, diamond: 0.085, pentagon: 0.08, hexagon: 0.08, star: 0.09, arrow: 0.14, check: 0.09, heart: 1, cloud: 1, database: 1, pipe: 1, person: 1 };

  // ---------- freehand: straighten what is straight, round what is round ----------
  function simplify(s, eps) {
    if (s.length < 3) return s; let m = 0, k = 0;
    for (let i = 1; i < s.length - 1; i++) { const d = segDist(s[i], s[0], s[s.length - 1]); if (d > m) { m = d; k = i; } }
    return m <= eps ? [s[0], s[s.length - 1]] : simplify(s.slice(0, k + 1), eps).slice(0, -1).concat(simplify(s.slice(k), eps));
  }
  function smooth(strokes) {
    return strokes.map(raw => {
      const size = bbox([raw]).size; if (raw.length < 3 || size < 6) return raw.length < 2 || size < 3 ? `M${raw[0]}l.01 0` : pathOf([raw[0], raw[raw.length - 1]]);
      const s = resample(raw, Math.max(3, size / 80)), poly = simplify(s, size * 0.028);
      let off = 0; for (const p of s) { let m = 1e9; for (let i = 1; i < poly.length; i++) m = Math.min(m, segDist(p, poly[i - 1], poly[i])); off += m; }
      const turns = poly.length - 2, seg = length(s) / (poly.length - 1);
      if (off / s.length < size * 0.01 && turns < 9 && seg > size * 0.2) { if (poly.length > 3 && dist(poly[0], poly[poly.length - 1]) < size * 0.12) return pathOf(poly.slice(0, -1), true); return pathOf(poly); }
      const closed = dist(s[0], s[s.length - 1]) < size * 0.1 && length(s) > size * 2; let q = s;
      for (let k = 0; k < 5; k++) q = q.map((p, i) => { let a = q[i - 1], c = q[i + 1]; if (closed) { a = a || q[q.length - 2]; c = c || q[1]; } return a && c ? [(a[0] + 2 * p[0] + c[0]) / 4, (a[1] + 2 * p[1] + c[1]) / 4] : p; });
      const k = q.filter((_, i) => i % 3 === 0 || i === q.length - 1), f = p => p[0].toFixed(1) + ' ' + p[1].toFixed(1), mid = (a, c) => [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2];
      let d = 'M' + f(k[0]); for (let i = 1; i < k.length - 1; i++) d += 'Q' + f(k[i]) + ' ' + f(i === k.length - 2 ? k[i + 1] : mid(k[i], k[i + 1])); return d + (closed ? 'Z' : '');
    }).join('');
  }

  // ---------- reading a batch ----------
  // One symbol: every plausible reading, best first. mode: auto | shapes | text
  function readSymbol(strokes, mode = 'auto') {
    const all = classify(strokes), out = [];
    for (const { c, p } of all) {
      if (p < 0.004 && out.length > 2) break;
      if (c === 'none') { out.push({ kind: 'ink', p }); continue; }
      if (SHAPES[c] && mode !== 'text') { const s = fitShape(c, strokes); if (s) out.push({ kind: 'shape', c, p: s.err > LIMIT[c] ? p * 0.02 : p, ...s }); }
      if (isLetter(c) && mode !== 'shapes') { const b = bbox(strokes); if (c !== '|' || b.h > b.w * 2.2) out.push({ kind: 'char', c, p: SHAPES[c] && mode === 'auto' ? p * 0.5 : p }); }
    }
    const got = n => out.find(r => r.kind === 'shape' && r.c === n), up = (n, from) => { let r = got(n); if (!r) { const s = fitShape(n, strokes); if (!s) return; r = { kind: 'shape', c: n, p: 0, ...s }; out.push(r); } r.p = Math.max(r.p, from.p); from.p *= 0.1; };
    if (mode !== 'text') {
      // The outline settles two look-alikes: one straight stroke is a line, and a round loop is a circle, not a polygon.
      if (strokes.length === 1 && out.length) { const s = fitShape('|', strokes), a = got('arrow'); const far = bbox(strokes), run = Math.hypot(far.w, far.h); if (a && s && s.err < 0.05 && length(resample(strokes[0], run / 14)) < run * 1.1) up('|', a); }
      for (const n of ['hexagon', 'pentagon']) { const h = got(n), o = h && h.p > 0.1 && fitShape('O', strokes); if (o && o.err < h.err * 0.65) up('O', h); }
    }
    out.sort((a, b) => b.p - a.p);
    // Long thin boxes: trust the outline when the network is unsure.
    if (mode !== 'text' && (!out[0] || out[0].kind === 'ink' || out[0].p < 0.7 || out[0].c === 'arrow')) { const s = strokes.length < 6 && boxFit(strokes, 0.075); if (s) { const r = got('rect'); if (r) out.splice(out.indexOf(r), 1); out.unshift({ kind: 'shape', c: 'rect', p: Math.max(0.9, out[0]?.p || 0), ...s }); } }
    return out;
  }
  function boxFit(strokes, slack = 0.12) {
    const b = bbox(strokes), thin = Math.min(b.w, b.h); if (thin < 14) return null; const s = fitShape('rect', strokes); if (!s || s.err * b.size / thin > slack) return null;
    const ring = resample(s.pts.concat([s.pts[0]]), thin / 8), ink = strokes.flatMap(q => resample(q, thin / 10)), bare = ring.filter(p => !ink.some(q => dist(p, q) < thin * 0.2)).length;   // all four sides must be there
    if (bare > ring.length * 0.11) return null;
    const o = fitShape('O', strokes); return !o || s.err < o.err * 0.75 ? s : null;
  }
  const gapX = (a, b) => Math.max(a.x, b.x) - Math.min(a.x1, b.x1);
  function minGap(a, b) { let m = 1e9; const q = b.flatMap(s => resample(s, 6)); for (const s of a) for (const p of resample(s, 6)) for (const v of q) m = Math.min(m, dist(p, v)); return m; }

  // Strokes that belong together: they touch, or sit side by side like letters in a word.
  function clusters(strokes) {
    const bs = strokes.map(s => bbox([s])), id = strokes.map((_, i) => i), find = i => id[i] === i ? i : (id[i] = find(id[i]));
    const inside = (a, b) => a.x > b.x && a.x1 < b.x1 && a.y > b.y && a.y1 < b.y1 && a.size < b.size * 0.6;
    for (let i = 0; i < strokes.length; i++) for (let j = i + 1; j < strokes.length; j++) {
      const a = bs[i], b = bs[j], small = Math.max(Math.min(a.size, b.size), 20), big = Math.max(a.size, b.size);
      if ((inside(a, b) || inside(b, a)) && minGap([strokes[i]], [strokes[j]]) > small * 0.12) continue;
      const vy = Math.max(a.y, b.y) - Math.min(a.y1, b.y1), vx = gapX(a, b);
      if (vx < big * 0.45 && vy < big * 0.3 && Math.hypot(Math.max(vx, 0), Math.max(vy, 0)) < Math.max(small * 1.1, big * 0.3)) id[find(i)] = find(j);
    }
    const g = {}; strokes.forEach((s, i) => (g[find(i)] = g[find(i)] || []).push(s)); return Object.values(g);
  }
  // Best split of a cluster into letters, left to right.
  function readWord(strokes) {
    const s = strokes.map(t => ({ t, b: bbox([t]) })).sort((a, b) => a.b.cx - b.b.cx), n = s.length, H = bbox(strokes).h, best = [{ score: 0, chars: [] }];
    for (let j = 1; j <= n; j++) for (let i = Math.max(0, j - 4); i < j; i++) {
      if (!best[i]) continue; const ink = s.slice(i, j).map(q => q.t), b = bbox(ink), r = readSymbol(ink, 'text'), top = r.find(q => q.kind === 'char'); if (!top) continue;
      let score = best[i].score + Math.log(top.p + 1e-6) - 0.8; const prev = best[i].chars.at(-1);
      if (b.h < H * 0.25) score -= 4;
      if (prev) { const g = gapX(prev.box, b) / Math.max(H, 1); if (g < 0.03) score -= 1 + Math.min(4, (0.03 - g) * 12); if (g < -0.6 * Math.min(prev.box.w, b.w) / H) score -= 3; }
      if (!best[j] || score > best[j].score) best[j] = { score, chars: [...best[i].chars, { ink, box: b, read: r.filter(q => q.kind === 'char') }] };
    }
    return best[n];
  }
  const straight = s => { const f = length(s) > 8 && fitShape('|', [s]); return f && f.err < 0.05 ? f.ends : null; };
  // Does this line cut the box from side to side? 'v' (down), 'h' (across) or null.
  function divides([p, q], b) {
    const dx = Math.abs(p[0] - q[0]), dy = Math.abs(p[1] - q[1]), mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2, px = b.w * 0.2, py = b.h * 0.2;
    if (Math.min(p[0], q[0]) < b.x - px || Math.max(p[0], q[0]) > b.x + b.w + px || Math.min(p[1], q[1]) < b.y - py || Math.max(p[1], q[1]) > b.y + b.h + py) return null;
    if (dx < dy * 0.3 && dy > b.h * 0.62 && mx > b.x + b.w * 0.08 && mx < b.x + b.w * 0.92) return 'v';
    if (dy < dx * 0.3 && dx > b.w * 0.62 && my > b.y + b.h * 0.09 && my < b.y + b.h * 0.91) return 'h'; return null;
  }
  // A box with lines across it: hand back the box and each line, so the board can build a queue or table.
  function splitDividers(ink) {
    const b = bbox(ink); let cut = ink.filter(s => { const e = straight(s); return e && divides(e, b); }), rest = ink.filter(s => !cut.includes(s)); if (!cut.length || !rest.length) return null;
    if (ink.some(q => { const e = bbox([q]); if (dist(q[0], q.at(-1)) > e.size * 0.25 || length(q) < e.size * 2 || (e.w < b.w * 0.75 && e.h < b.h * 0.75)) return false; const o = fitShape('O', [q]), r = fitShape('rect', [q]); return o && r && o.err < r.err; })) return null;   // a round lid: that is a cylinder
    const isBox = q => { const f = bbox(q); return f.w > b.w * 0.8 && f.h > b.h * 0.8 && boxFit(q); };
    if (!isBox(rest)) for (const s of cut) if (isBox([...rest, s])) { rest = [...rest, s]; cut = cut.filter(q => q !== s); break; }   // a wobbly side, not a divider
    const f = bbox(rest); if (!cut.length || (cut.length === 1 && (() => { const [p, q] = straight(cut[0]), x = ((p[0] + q[0]) / 2 - f.x) / f.w, y = ((p[1] + q[1]) / 2 - f.y) / f.h, t = divides([p, q], f) === 'v' ? x : y; return t < 0.14 || t > 0.86; })()) || (rest.length > 4 && f.w < f.h * 4)) return null; if (!isBox(rest)) {
      // an open queue: two long rails with bars between them
      const rails = ink.map(straight), flat = rails.filter(e => e && Math.abs(e[0][0] - e[1][0]) > b.w * 0.7), up = ink.filter((s, i) => rails[i] && Math.abs(rails[i][0][1] - rails[i][1][1]) > b.h * 0.6);
      if (flat.length === 2 && up.length > 2 && flat.length + up.length === ink.length && b.w > b.h * 1.8) return { box: b, v: up.filter(s => divides(straight(s), b) === 'v').length, h: 0, ink }; return null;
    }
    return { box: f, v: cut.filter(s => divides(straight(s), f) === 'v').length, h: cut.filter(s => divides(straight(s), f) === 'h').length, ink };
  }
  // Drawn without pausing: split in drawing order into the most believable run of symbols.
  function timeline(s, mode) {
    const best = [{ score: 0, parts: [] }];
    for (let j = 1; j <= s.length; j++) for (let i = Math.max(0, j - 7); i < j; i++) {
      const ink = s.slice(i, j), d = ink.length > 1 && mode !== 'text' && splitDividers(ink), read = d ? [] : readSymbol(ink, mode), top = read[0], p = d ? 0.95 : !top || top.kind === 'ink' ? 0.01 : top.p;
      const score = best[i].score + Math.log(p + 1e-6) - 0.9 - (ink.length > 1 && touching(ink).length > 1 && top?.c !== "person" ? 1.2 : 0);
      if (!best[j] || score > best[j].score) best[j] = { score, parts: [...best[i].parts, d ? { type: 'cells', ...d } : { type: 'symbol', ink, read }] };
    }
    return best[s.length];
  }
  // Batch -> parts of type 'symbol' {ink, read}, 'word' {ink, chars} or 'cells' {ink, box, v, h}
  function read(strokes, mode = 'auto') {
    return clusters(strokes).flatMap(ink => {
      if (ink.length > 1 && mode !== 'text') { const d = splitDividers(ink), w = d && mode === 'auto' && ink.length < 40 && readWord(ink); if (d) return [w && w.chars.length > 1 && w.score / w.chars.length > -1.25 && w.chars.some(c => c.read[0].c !== '|') ? { type: 'word', ink, chars: w.chars } : { type: 'cells', ...d }]; }
      const whole = readSymbol(ink, mode), top = whole[0] || { kind: 'ink', p: 1 }, sure = top.kind === 'ink' ? -4 - 1.3 * ink.length : Math.log(top.p + 1e-6) - 0.9, one = [{ type: 'symbol', ink, read: whole }];
      if (ink.length < 2 || ink.length > 60) return one;
      const t = timeline(ink, mode), w = mode !== 'shapes' && ink.length < 40 ? readWord(ink) : null;
      if (w && w.chars.length > 1 && w.score / w.chars.length > -1.9 && w.score > sure && w.score > t.score - 1.5 && w.chars.some(c => c.read[0].c !== '|')) return [{ type: 'word', ink, chars: w.chars }];
      return t.score > sure && t.score / t.parts.length > -2.6 && t.parts.some(p => p.type === 'cells' || (p.read[0] && p.read[0].kind !== 'ink')) ? t.parts : one;
    });
  }
  function touching(strokes) {
    const g = []; for (const s of strokes) { const hit = g.filter(q => minGap(q, [s]) < Math.max(10, bbox([s]).size * 0.12)); const m = [s, ...hit.flat()]; for (const h of hit) g.splice(g.indexOf(h), 1); g.push(m); } return g;
  }

  // ---------- spelling: settle look-alikes from their neighbours ----------
  const LOWER = 'abdefghijmnqrt', BOTH = 'CKOPSUVWXYZ', TALL = 'bdfhijklt', DEEP = 'gpqy', isDigit = c => c >= '0' && c <= '9' && c.length === 1;
  function spell(chars) {
    const digitish = c => c.read.find(r => isDigit(r.c)), first = c => c.pick || c.read[0].c, plain = chars.filter(c => !'O|'.includes(first(c)));
    const digits = plain.filter(c => isDigit(first(c))).length, letters = plain.filter(c => /[a-z]/i.test(first(c))).length, numeric = digits > letters;
    const raw = chars.map(c => {
      if (c.pick) return c.pick; const top = c.read[0];
      if (chars.length > 1 && !'O|'.includes(top.c)) { const alt = numeric ? digitish(c) : c.read.find(r => /[a-z]/i.test(r.c)); if ((numeric ? digits > letters : letters > digits) && alt && (isDigit(top.c) !== numeric) && alt.p > top.p * 0.04 && /[a-z0-9]/i.test(top.c)) return alt.c; }
      return top.c;
    });
    const known = raw.map((c, i) => LOWER.includes(c) ? { h: chars[i].box.h / (TALL.includes(c) ? 1 : DEEP.includes(c) ? 1 : 0.7) } : !BOTH.includes(c) && c !== '|' && c !== 'O' && /[A-Z0-9]/.test(c) ? { h: chars[i].box.h } : null).filter(Boolean).map(k => k.h).sort((a, b) => a - b);
    const cap = known.length ? known[known.length >> 1] : Math.max(...chars.map(c => c.box.h)), low = raw.some(c => LOWER.includes(c)), H = Math.max(cap, 12);
    const text = raw.map((c, i) => {
      if (chars[i].pick) return c; const h = chars[i].box.h / H, small = h < (low ? 0.8 : 0.6);   // all capitals unless something is clearly lowercase
      if (c === '|') return numeric && digits ? '1' : low && i ? 'l' : 'I';
      if (c === 'O') return numeric && digits ? '0' : small ? 'o' : 'O';
      if ('KPY'.includes(c)) return low && i ? c.toLowerCase() : small ? c.toLowerCase() : c;
      return BOTH.includes(c) && small ? c.toLowerCase() : c;
    });
    return { text, cap: H };
  }

  root.Recog = { N_FEAT, SHAPES, bbox, features, loadModel, classify, fitShape, smooth, readSymbol, readWord, read, spell, minGap, length, LIMIT, part, mark, cloudPath, divides, straight, simplify, resample, pathOf, dist };
  if (root.MODEL) loadModel(root.MODEL);
})(typeof window !== 'undefined' ? window : globalThis);
