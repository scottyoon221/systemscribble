{
const $ = id => document.getElementById(id), NS = 'http://www.w3.org/2000/svg', { bbox, minGap, part, mark, cloudPath, divides, straight } = Recog;
const board = $('board'), world = $('world'), objs = $('objs'), wet = $('wet'), over = $('over'), chips = $('chips'), edit = $('edit');
const el = (tag, at, parent) => { const e = document.createElementNS(NS, tag); for (const k in at) e.setAttribute(k, at[k]); if (parent) parent.append(e); return e; };
const COLORS = ['Black', 'Red', 'Blue', 'Green', 'Orange'], KEYS = ['B', 'R', 'U', 'G', 'O'], KEY_PEN = { b: 0, k: 0, w: 0, r: 1, u: 2, g: 3, o: 4 }, WAIT = 700, WAIT_MAX = 1500, JOIN_MS = 9000, TIDY = 700, CAP = 0.7;
const BULB = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8.5 16.5c0-2-2.8-3.2-2.8-7a6.3 6.3 0 0 1 12.6 0c0 3.8-2.8 5-2.8 7z" fill="currentColor" fill-opacity=".3"/><path d="M9 20h6M10.5 22.5h3"/></svg>';

// Each launch opens a blank board. The last drawing waits in this browser only, one click away.
let items = [], nextId = 1, past = [], future = [], tool = 'draw', color = 0, selected = null, chipFor = null;
let pending = [], live = null, timer = 0, tidyTimer = 0, lastUp = 0, drag = null, wiped = false, autoFit = true, view = { s: 1, x: 0, y: 0 }, glide = 0;
// item: {id, color, ink, at, dx, dy, k, kind:'shape'|'ink'|'text', ...}
//   shape: name, d, pts (outline), cells, label, tint   connector (Line, Arrow): ends, via, link:[a, b], dash, both
//   text: chars, str, x, y, size (as drawn); once `auto` is set, the diagram decides its size and place
//         raw: handwriting, always shown exactly as written; `str` is only the guess offered as a suggestion
//   kept: the person chose this reading, so nothing changes it afterwards
// Items are replaced, never changed in place, so an undo step is just the old list.
const later = ms => { clearTimeout(tidyTimer); tidyTimer = setTimeout(tidy, ms ?? TIDY); };
const commit = next => { past.push(items); if (past.length > 200) past.shift(); future = []; items = follow(attach(items, next)); render(); later(); };
const swap = (id, it) => items.map(o => o.id === id ? it : o), find = id => items.find(o => o.id === id);
const moved = o => o.dx || o.dy || o.k !== 1, isWire = o => !!o.ends, isBox = o => o.kind === 'shape' && !o.ends && o.name !== 'Check mark';

// ---------- where things are, in board units ----------
const at = (o, [x, y]) => [x * o.k + o.dx, y * o.k + o.dy];
const outline = o => { if (o.pts) return o.pts.map(p => at(o, p)); const b = boxOf(o); return [[b.x, b.y], [b.x1, b.y], [b.x1, b.y1], [b.x, b.y1]]; };   // a sketch put back as drawn is held by its frame
function boxOf(o) {
  if (isWire(o)) return bbox([route(o).pts]); if (o.kind === 'shape') return bbox([outline(o)]);
  if (o.kind === 'text' && !o.raw) { const t = setText(o); return bbox([[[t.x0, t.y0], [t.x0 + t.w, t.y0 + t.h]]]); } return bbox(o.ink.map(s => s.map(p => at(o, p))));
}
const holds = (a, b, slack = 0) => b.x >= a.x - slack && b.x1 <= a.x1 + slack && b.y >= a.y - slack && b.y1 <= a.y1 + slack;
const has = (b, [x, y]) => x > b.x && x < b.x1 && y > b.y && y < b.y1;

// ---------- labels: size follows the shape they sit in, or the diagram around them ----------
const pen = document.createElement('canvas').getContext('2d'), widths = new Map();
function em(str) { let w = widths.get(str); if (w === undefined) { pen.font = '600 100px Figtree, system-ui, sans-serif'; w = pen.measureText(str).width / 100; widths.set(str, w); } return w; }
document.fonts?.load?.('600 20px Figtree').then(() => { widths.clear(); cache = null; render(); }).catch(() => {});
const drawnMid = o => { const w = em(o.str) * o.size; return at(o, [o.x + (o.edited ? w : o.wide || w) / 2, o.y - o.size * CAP / 2]); };
// Work out every label at once, because labels in the same box share the space.
let cache = null;
function plan() {
  if (cache && cache.items === items) return cache; const c = cache = { items, slot: new Map(), unit: 0, boxes: [] }, boxes = items.filter(isBox).map(o => ({ o, b: bbox([outline(o)]) }));
  for (const q of boxes) q.group = boxes.some(r => r !== q && holds(q.b, r.b));
  const sizes = boxes.filter(q => !q.group).map(q => Math.sqrt(q.b.w * q.b.h)).sort((a, b) => a - b); c.unit = sizes.length ? sizes[sizes.length >> 1] : 0;
  c.boxes = boxes.filter(q => !q.group);
  const slots = new Map();
  for (const t of items) if (t.kind === 'text' && t.auto && !t.raw) {
    const m = drawnMid(t), q = boxes.filter(r => !r.group && r.o.name !== 'Person' && has(r.b, m)).sort((a, b) => a.b.w * a.b.h - b.b.w * b.b.h)[0]; if (!q) continue;
    let cell = q.o.label || [0, 0, 1, 1], n = 0; if (q.o.cells) { n = Math.max(0, q.o.cells.findIndex(([x, y, w, h]) => m[0] <= q.b.x + (x + w) * q.b.w && m[1] <= q.b.y + (y + h) * q.b.h)); cell = q.o.cells[n]; }
    const key = q.o.id + ':' + n; if (!slots.has(key)) slots.set(key, { q, cell, n, texts: [] }); slots.get(key).texts.push({ t, y: m[1] });
  }
  for (const { q, cell, n: cellNo, texts } of slots.values()) {
    const tight = ['Diamond', 'Triangle', 'Circle', 'Ellipse', 'Star', 'Heart', 'Cloud', 'Hexagon', 'Pentagon'].includes(q.o.name) ? 0.68 : 0.86, x = q.b.x + (cell[0] + cell[2] / 2) * q.b.w, W = cell[2] * q.b.w * tight, H = cell[3] * q.b.h, one = H / texts.length;
    texts.sort((a, b) => a.y - b.y); const want = Math.min(0.26 * Math.sqrt(cell[2] * q.b.w * H), 0.62 * one);
    texts.forEach(({ t }, i) => {
      const words = t.str.split(' '); let best = null;
      for (let n = 1; n <= Math.min(words.length, 4); n++) { const lines = wrap(words, n), size = Math.min(want, W / Math.max(...lines.map(em)), one * tight / (n * 1.15)); if (!best || size > best.size * 1.08) best = { lines, size }; }
      c.slot.set(t.id, { ...best, cx: x, cy: q.b.y + cell[1] * q.b.h + one * (i + 0.5), box: q.o.id, cell: cellNo, wide: W });
    });
  }
  return c;
}
function wrap(words, n) { if (n === 1) return [words.join(' ')]; const goal = em(words.join(' ')) / n, out = ['']; for (const w of words) { const l = out[out.length - 1]; if (l && out.length < n && em(l + ' ' + w) > goal * 1.1) out.push(w); else out[out.length - 1] = l ? l + ' ' + w : w; } return out; }
// Text outside a shape is sized from the nearest shape; far from everything, from the typical one.
function scaleAt([x, y]) {
  const p = plan(); let best = null; for (const { b } of p.boxes) { const d = Math.hypot(Math.max(b.x - x, 0, x - b.x1), Math.max(b.y - y, 0, y - b.y1)); if (d < b.size * 1.5 && (!best || d < best.d)) best = { d, unit: Math.sqrt(b.w * b.h) }; }
  return best ? best.unit : p.unit;
}
function setText(o) {
  const p = plan(), s = p.slot.get(o.id); let size = o.size * o.k, lines = [o.str], cx, cy;
  if (s && o.auto) ({ size, lines, cx, cy } = s);
  else { [cx, cy] = drawnMid(o); if (!o.auto || o.k !== 1 || !p.unit) cx = at(o, [o.x, 0])[0] + em(o.str) * size / 2; else { const unit = scaleAt([cx, cy]), want = unit * (!o.typed && o.size * CAP > unit * 0.55 ? 0.36 : 0.16); size = Math.max(o.typed ? want : Math.min(size, want), 12 / view.s); } }
  const w = Math.max(...lines.map(em)) * size, h = size * (CAP + (lines.length - 1) * 1.15);
  return { size, lines, cx, cy, w, h, x0: cx - w / 2, y0: cy - h / 2, base: lines.map((_, i) => cy - h / 2 + size * (CAP + i * 1.15)) };
}

// ---------- connectors: ends hold on to the shapes they touch ----------
function link(o, list) {
  if (!isWire(o)) return o; const E = o.ends.map(p => at(o, p)), len = Recog.dist(...E), boxes = list.filter(q => q !== o && isBox(q)).map(q => ({ q, b: boxOf(q) })).filter(({ b }) => !(has(b, E[0]) && has(b, E[1])));
  const hook = p => { let best = null; for (const { q, b } of boxes) { const d = Math.hypot(Math.max(b.x - p[0], 0, p[0] - b.x1), Math.max(b.y - p[1], 0, p[1] - b.y1)), reach = Math.min(Math.max(20 / view.s, b.size * 0.22), len * 0.45, 60 / view.s); if (d <= reach && (!best || d < best.d || (d === best.d && b.size < best.size))) best = { d, size: b.size, id: q.id, u: Math.max(0.12, Math.min(0.88, (p[0] - b.x) / b.w)), v: Math.max(0.12, Math.min(0.88, (p[1] - b.y) / b.h)) }; } return best; };
  const l = E.map(hook); if (l[0] && l[1] && l[0].id === l[1].id) return o; return { ...o, link: [l[0] || o.link?.[0] || null, l[1] || o.link?.[1] || null] };
}
function cross(p, q, poly) {   // the last point of p->q that is still on the outline, seen from q
  let best = null; for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length], rx = q[0] - p[0], ry = q[1] - p[1], sx = b[0] - a[0], sy = b[1] - a[1], d = rx * sy - ry * sx; if (Math.abs(d) < 1e-9) continue; const t = ((a[0] - p[0]) * sy - (a[1] - p[1]) * sx) / d, u = ((a[0] - p[0]) * ry - (a[1] - p[1]) * rx) / d; if (t >= 0 && t <= 1 && u >= 0 && u <= 1 && (best === null || t > best)) best = t; }
  return best === null ? null : [p[0] + (q[0] - p[0]) * best, p[1] + (q[1] - p[1]) * best];
}
function route(o) {
  const E = o.ends.map(p => at(o, p)), via = (o.via || []).map(p => at(o, p)), S = [0, 1].map(i => { const l = o.link?.[i], q = l && find(l.id); return q && !isWire(q) && (q.pts || q.kind === 'ink' || q.raw) ? { l, poly: outline(q), b: bbox([outline(q)]) } : null; });
  // aim through the middle of a shape, at the height (or side position) where the line was drawn
  const aim = (i, to) => { const s = S[i]; if (!s) return E[i].slice(); const flat = to[0] < s.b.x || to[0] > s.b.x1, tall = to[1] < s.b.y || to[1] > s.b.y1, side = flat && (!tall || Math.abs(to[0] - s.b.cx) * s.b.h > Math.abs(to[1] - s.b.cy) * s.b.w); return side ? [s.b.cx, s.b.y + s.l.v * s.b.h] : [s.b.x + s.l.u * s.b.w, s.b.cy]; };
  const mid = i => via.length ? via[i ? via.length - 1 : 0] : S[1 - i] ? [S[1 - i].b.cx, S[1 - i].b.cy] : E[1 - i]; let a = aim(0, mid(0)), b = aim(1, mid(1));
  if (!via.length) for (const ax of [1, 0]) {   // level it when both ends allow
    const o2 = 1 - ax, lo = i => S[i] ? [S[i].b.y, S[i].b.x][o2] : E[i][ax], hi = i => S[i] ? [S[i].b.y1, S[i].b.x1][o2] : E[i][ax], L = Math.max(lo(0), lo(1)), H = Math.min(hi(0), hi(1)), m = !S[0] ? E[0][ax] : !S[1] ? E[1][ax] : (a[ax] + b[ax]) / 2;
    if (Math.abs(a[ax] - b[ax]) < Math.abs(a[o2] - b[o2]) * 0.35 && L <= H && (S[0] || S[1])) { const inset = (H - L) * 0.12; a[ax] = b[ax] = Math.max(L + inset, Math.min(H - inset, m)); break; }
  }
  const pts = [a, ...via.map(p => p.slice()), b];
  if (via.length) { const n = pts.length; for (const [i, j] of [[0, 1], [n - 1, n - 2]]) { const dx = Math.abs(pts[i][0] - pts[j][0]), dy = Math.abs(pts[i][1] - pts[j][1]); if (dy < dx * 0.35) pts[j][1] = pts[i][1]; else if (dx < dy * 0.35) pts[j][0] = pts[i][0]; } }
  if (S[0]) pts[0] = cross(pts[0], pts[1], S[0].poly) || pts[0]; const n = pts.length; if (S[1]) pts[n - 1] = cross(pts[n - 1], pts[n - 2], S[1].poly) || pts[n - 1];
  let d = Recog.pathOf(pts), len = Recog.length(pts); const head = (tip, from) => { const g = Math.atan2(tip[1] - from[1], tip[0] - from[0]), h = Math.min(len * 0.4, Math.max(9 / view.s, Math.min(len * 0.2, 0.16 * (plan().unit || 160)))), w = s => [tip[0] - h * Math.cos(g + s * 0.5), tip[1] - h * Math.sin(g + s * 0.5)]; return Recog.pathOf([w(1), tip, w(-1)]); };
  let heads = ''; if (o.name === 'Arrow') heads = head(pts[n - 1], pts[n - 2]) + (o.both ? head(pts[0], pts[1]) : ''); return { pts, d, heads };
}
// Text beside a connector belongs to it. `on` keeps the place along the line, the side, and the gap, so the text rides along.
function along(pts, p) {
  const len = Recog.length(pts) || 1; let run = 0, best = null;
  for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i], l = Recog.dist(a, b); if (!l) continue; const tan = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], u = Math.max(0, Math.min(l, (p[0] - a[0]) * tan[0] + (p[1] - a[1]) * tan[1])), q = [a[0] + tan[0] * u, a[1] + tan[1] * u], far = Recog.dist(p, q); if (!best || far < best.far) best = { far, q, tan, t: (run + u) / len }; run += l; }
  return best;
}
function pointOn(pts, t) { let left = t * Recog.length(pts); for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i], l = Recog.dist(a, b); if (l && (left <= l || i === pts.length - 1)) { const tan = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], u = Math.min(left, l); return { q: [a[0] + tan[0] * u, a[1] + tan[1] * u], tan }; } left -= l; } return { q: pts[0], tan: [1, 0] }; }
const reach = (b, tan) => Math.abs(tan[1]) * b.w / 2 + Math.abs(tan[0]) * b.h / 2;   // half the label's size, measured away from the line
function seat(o, w) {
  const b = boxOf(o), c = [b.cx, b.cy], a = along(route(w).pts, c); if (!a || a.t < 0.01 || a.t > 0.99) return null; const off = (c[0] - a.q[0]) * -a.tan[1] + (c[1] - a.q[1]) * a.tan[0], gap = Math.abs(off) - reach(b, a.tan);
  if (gap > Math.max(10 / view.s, Math.min(b.h, 50 / view.s) * 0.9) || (o.raw && b.h > 90 / view.s)) return null; return { id: w.id, t: a.t, side: off > 0 ? 1 : -1, gap: o.raw ? gap : Math.max(gap, 10 / view.s), slip: (c[0] - a.q[0]) * a.tan[0] + (c[1] - a.q[1]) * a.tan[1] };
}
function attach(prev, next) {
  const wires = next.filter(isWire); if (!wires.length) return next; const old = new Map(prev.map(o => [o.id, o])), added = wires.filter(w => !old.has(w.id) || !isWire(old.get(w.id))), was = items; items = next;
  const out = next.map(o => {
    if (o.kind !== 'text') return o; const q = old.get(o.id), same = q && q.ink === o.ink && q.str === o.str && q.raw === o.raw && q.dx === o.dx && q.dy === o.dy && q.k === o.k; if (o.on && (same || !o.raw)) return o;
    const from = same ? added : wires; if (!from.length) return o; const b = boxOf(o); if (plan().slot.has(o.id) || boxAround(plan().boxes.map(r => r.o), [b.cx, b.cy])) return o.on ? { ...o, on: null } : o;
    let best = null; for (const w of from) { const s = seat(o, w); if (s && (!best || s.gap < best.gap)) best = s; } return best || o.on ? { ...o, on: best } : o;
  }); items = was; cache = null; return out;
}
function follow(list, skip) {
  if (!list.some(o => o.on)) return list; const was = items; items = list; const out = list.map(o => {
    if (!o.on || skip?.has(o.id)) return o; const w = find(o.on.id); if (!w || !isWire(w)) return { ...o, on: null };
    const { q, tan } = pointOn(route(w).pts, o.on.t), b = boxOf(o), far = o.on.side * (o.on.gap + reach(b, tan)), dx = q[0] + tan[0] * o.on.slip - tan[1] * far - b.cx, dy = q[1] + tan[1] * o.on.slip + tan[0] * far - b.cy; return Math.hypot(dx, dy) < 0.05 ? o : { ...o, dx: o.dx + dx, dy: o.dy + dy };
  }); items = was; cache = null; return out;
}
// What belongs to a drawing: the text inside a shape, or beside a connector.
const owned = id => new Set([id, ...[...plan().slot].filter(([, s]) => s.box === id).map(([t]) => t), ...items.filter(o => o.on?.id === id).map(o => o.id)]);
const freeze = o => { if (!isWire(o)) return o; const { pts } = route(o); return { ...o, ends: [pts[0], pts.at(-1)], via: pts.slice(1, -1), link: null, dx: 0, dy: 0, k: 1 }; };
const without = ids => items.filter(o => !ids.has(o.id)).map(o => isWire(o) && o.link?.some(l => l && ids.has(l.id)) ? (() => { const f = freeze(o); return { ...f, link: o.link.map(l => l && ids.has(l.id) ? null : l) }; })() : o);

// ---------- making items from readings ----------
const base = (ink, col) => ({ id: nextId++, color: col, ink, at: performance.now(), dx: 0, dy: 0, k: 1 });
function layText(it) {
  const { text, cap } = Recog.spell(it.chars), n = it.chars.length, H = cap; let str = '';
  it.chars.forEach((c, i) => { str += (i && c.space ? ' ' : '') + text[i]; }); const x0 = Math.min(...it.chars.map(c => c.box.x)), x1 = Math.max(...it.chars.map(c => c.box.x1));
  const bottoms = it.chars.map((c, i) => c.box.y1 - (/[gpqyj]/.test(text[i]) ? H * 0.28 : 0)).sort((a, b) => a - b);
  return { ...it, kind: 'text', str, size: it.size || H / CAP, x: it.x ?? x0, y: it.y ?? bottoms[n >> 1], wide: x1 - (it.x ?? x0) };
}
const asDrawn = ink => ink.map(s => line(s)).join('');
const toChar = (ink, read, pick) => ({ ink, box: bbox(ink), read: read.filter(r => r.kind === 'char'), pick });
const shape = (b, f, read) => ({ ...b, kind: 'shape', read, name: f.name, d: f.d, pts: f.pts, cells: f.cells, label: f.label, bare: f.bare, tint: f.tint, ends: f.ends });
function build(ink, r, read, col) {
  const b = base(ink, col);
  if (r && r.kind === 'char') return layText({ ...b, read, chars: [toChar(ink, [r, ...read.filter(q => q !== r)])] });
  if (r && r.kind === 'shape') return shape(b, r, read); return { ...b, kind: 'ink', name: 'Drawing', d: asDrawn(ink), smoothed: false, read };
}
function choose(read) { const r = read[0]; return !r || r.kind === 'ink' || r.p < 0.3 ? null : r; }
function fromWord(w, col) { const H = Math.max(...w.chars.map(c => c.box.h)); w.chars.forEach((c, i) => { c.space = i > 0 && c.box.x - w.chars[i - 1].box.x1 > H * 0.55; }); return layText({ ...base(w.ink, col), chars: w.chars }); }
const cellName = (v, h) => v && !h ? 'Queue' : 'Table';
const fromCells = (c, col) => { const n = cellName(c.v, c.h), it = shape(base(c.ink, col), part(n, c.box, c.v, c.h), []); it.v = c.v; it.h = c.h; return it; };
// Lines drawn across a box turn it into a queue (bars down) or a table (lines across).
const crosses = (e, b) => { const w = e && divides(e, b); if (!w) return null; const i = w === 'v' ? 1 : 0, lo = i ? b.y : b.x, L = i ? b.h : b.w, a = Math.min(e[0][i], e[1][i]) - lo, z = Math.max(e[0][i], e[1][i]) - lo; return a < L * 0.14 && z > L * 0.86 ? w : null; };
const PLAIN = ['Rectangle', 'Square', 'Queue', 'Table', 'Stack'];
function divide(list, fresh) {
  for (const s of list.filter(o => PLAIN.includes(o.name))) {
    const b = boxOf(s), cuts = []; for (const l of list) { if (l === s || PLAIN.includes(l.name) || l.ink.length > 6 || moved(l) || l.edited || !(fresh.has(l.id) || fresh.has(s.id))) continue; const ways = l.ink.map(q => { return crosses(straight(q), b); }); if (ways.every(Boolean)) cuts.push({ l, ways }); }
    if (!cuts.length) continue; const all = cuts.flatMap(c => c.ways), v = (s.v || 0) + all.filter(w => w === 'v').length, h = (s.h || 0) + all.filter(w => w === 'h').length, gone = new Set(cuts.map(c => c.l));
    const ink = s.ink.map(q => q.map(p => at(s, p))).concat(...cuts.map(c => c.l.ink)), it = { ...shape({ ...base(ink, s.color), id: s.id }, part(s.name === 'Stack' && !v ? 'Stack' : cellName(v, h), b, v, h), []), v, h };
    list = list.filter(o => !gone.has(o)).map(o => o === s ? it : o); fresh.add(s.id); fresh.last = s.id;
  } return list;
}
// A line drawn from one shape to another is a connector, even when it bends.
function asWire(ink, list, col) {
  const main = ink.reduce((m, q) => Recog.length(q) > Recog.length(m) ? q : m), size = bbox([main]).size, rest = ink.filter(s => s !== main); if (size < 24 / view.s || ink.length > 3 || (size < 70 / view.s && (() => { const r = Recog.readSymbol(ink, 'text')[0]; return r?.kind === 'char' && r.c !== '|' && r.p > 0.8; })()) || rest.some(s => Recog.length(s) > Recog.length(main) * 0.6)) return null;
  let p = Recog.simplify(Recog.resample(main, size / 60), size * 0.07).map(q => q.slice());   // copies: the ink itself is never edited
  let tipAt = -1; const T = p.length;
  if (T > 3) { const tail = Recog.length(p.slice(-3)), total = Recog.length(p); if (tail < total * 0.35) { let far = T - 1; for (let i = T - 3; i < T; i++) if (Recog.dist(p[i], p[0]) > Recog.dist(p[far], p[0])) far = i; if (far < T - 1) { p = p.slice(0, far + 1); tipAt = 1; } } }   // arrowhead drawn in the same stroke
  if (p.length < 2 || p.length > 5) return null; if (rest.length) { const h = bbox(rest), m = [h.cx, h.cy]; tipAt = Recog.dist(m, p[0]) < Recog.dist(m, p.at(-1)) ? 0 : 1; if (Math.min(Recog.dist(m, p[0]), Recog.dist(m, p.at(-1))) > size * 0.35) return null; }
  if (tipAt === 0) p.reverse(); for (let i = 1; i < p.length; i++) { const a = p[i - 1], b = p[i], dx = Math.abs(a[0] - b[0]), dy = Math.abs(a[1] - b[1]); if (dy < dx * 0.25) b[1] = a[1]; else if (dx < dy * 0.25) b[0] = a[0]; }
  const it = link({ ...base(ink, col), kind: 'shape', read: [], name: tipAt < 0 ? 'Line' : 'Arrow', ends: [p[0].slice(), p.at(-1).slice()], via: p.slice(1, -1).map(q => q.slice()), pts: p }, list); return it.link?.[0] && it.link[1] ? it : null;
}

// ---------- reading what was just drawn ----------
const SOLID = r => r?.kind === 'shape' && !['Line', 'Arrow', 'Check mark'].includes(r.name), WHOLE = ['database', 'pipe', 'person'];
function settle() {
  clearTimeout(timer); timer = 0; if (!pending.length) return;
  const strokes = pending.map(p => p.pts), col = pending[0].color; pending = []; wet.replaceChildren();
  let next = items.slice(), last = null; const now = performance.now(), fresh = new Set(), u = 1 / view.s, add = it => { next.push(it); fresh.add(it.id); last = it; };
  if (!SOLID(Recog.readSymbol(strokes, 'shapes')[0]) && (last = asWire(strokes, next, col))) add(last);
  else {
    // A stroke added to something just drawn (the bar of an A, the body of a cylinder) is read together with it.
    let ink = strokes; const near = next.filter(o => !moved(o) && !o.kept && !(o.kind === 'text' && !o.raw) && !o.edited && now - o.at < JOIN_MS && o.ink.length < 12 && !o.cells), used = [];
    for (let grew = true; grew;) { grew = false; for (const o of near) if (!used.includes(o) && touches(o.ink, ink, u)) { used.push(o); ink = o.ink.concat(ink); grew = true; } }
    let done = false;
    const cutting = used.some(o => PLAIN.includes(o.name) && strokes.every(q => crosses(straight(q), boxOf(o))));
    if (used.length && !cutting) {
      const single = used.every(o => o.kind !== 'text' || o.chars.length === 1), own = Recog.readSymbol(strokes, 'auto')[0], closed = used.some(o => isBox(o) && !(['Circle', 'Ellipse'].includes(o.name) && bbox(o.ink).size < 130 * u)) || (SOLID(own) && own.p > 0.85);
      const read = Recog.readSymbol(ink, 'auto'), r = choose(read), boxy = r?.kind === 'shape' && r.p > 0.85 && ink.length < 9, whole = r && WHOLE.includes(r.c) && r.p > 0.8;
      if (whole || (!closed && (single || boxy))) {
        const was = Math.max(...used.map(o => o.read?.[0]?.p ?? 0)), sure = used.some(o => o.kind === 'shape' && !'|O'.includes(o.read[0]?.c)) ? 0.93 : used.some(isBox) ? 0.9 : 0.6;
        if (r && (whole || r.p > sure) && !(r.kind === 'char' && r.c === '|') && (r.p > 0.85 || was < 0.9)) { next = next.filter(o => !used.includes(o)); add(build(ink, r, read, col)); last.id = used[0].id; fresh.add(last.id); done = true; }
      } else if (!closed && used.length === 1 && used[0].kind === 'text') {   // finishing one letter inside a word
        const w = Recog.readWord(ink); if (w && w.chars.length === used[0].chars.length && w.score / w.chars.length > -1.6) { last = { ...fromWord({ ...w, ink }, used[0].color), id: used[0].id }; next = next.map(o => o === used[0] ? last : o); done = true; }
      }
    }
    if (!done) for (const p of Recog.read(strokes, 'auto')) {
      const wire = p.type === 'symbol' && !SOLID(p.read[0]) && asWire(p.ink, next, col); if (wire) { add(wire); continue; }
      let it = p.type === 'word' ? fromWord(p, col) : p.type === 'cells' ? fromCells(p, col) : build(p.ink, choose(p.read), p.read, col); if (it.kind !== 'text') { add(it); continue; }
      const j = joinText(next, it, now); if (j) { next = j.next; last = j.item; } else add(it);
    }
    if (last.name === 'Line' || last.name === 'Circle' || last.name === 'Ellipse') { const j = joinText(next.filter(o => o !== last), last, now); if (j) { next = j.next; last = j.item; } }
    next = divide(next, fresh); if (fresh.last) last = next.find(o => o.id === fresh.last);
    next = next.map(o => { if (!fresh.has(o.id)) return isWire(o) && fresh.size && !(o.link?.[0] && o.link?.[1]) ? link(o, next) : o; if ((o.kind === 'ink' || (o.kind === 'text' && o.chars.length === 1 && !o.edited))) { const w = asWire(o.ink, next, o.color); if (w) return { ...w, id: o.id }; } return link(o, next); });
    // handwriting is never converted, and marks that belong to it are not snapped either
    next = next.map(o => o.kind === 'text' && o.raw === undefined && !o.typed && !o.kept ? { ...o, raw: true } : o);
    next = next.map(o => letterish(o, next, now) ? { ...build(o.ink, null, [], o.color), id: o.id, name: 'Handwriting', at: o.at } : o);
    last = next.find(o => o.id === last.id) || next.at(-1);
  }
  selected = null; commit(next); flash(last.id); showChips(last.id); say(last);
}
// A snapped mark that is really part of handwriting: tiny, a circle or line written inside a shape, or beside other letters.
const MARKS = ['Line', 'Circle', 'Ellipse', 'Square', 'Rectangle', 'Triangle', 'Diamond', 'Pentagon', 'Hexagon', 'Check mark', 'Arrow'];
function letterish(o, list, now) {
  if (o.kind !== 'shape' || !MARKS.includes(o.name) || o.kept || moved(o) || o.link?.some(Boolean) || now - o.at > 30000) return false; const b = bbox(o.ink), px = 1 / view.s; if (b.size < 45 * px || (o.name === 'Line' && o.ink.length > 1) || (o.name === 'Ellipse' && b.w < b.h * 0.82 && b.size < 130 * px)) return true;   // tiny marks, an i with its dot, a tall O
  if (o.name === 'Line' && b.h > b.w * 2 && b.size < 160 * px && list.some(q => { if (q === o || moved(q) || !q.ink.length) return false; const d = bbox(q.ink); return d.size < b.h * 0.25 && Math.abs(d.cx - b.cx) < b.h * 0.25 && ((d.y1 < b.y + b.h * 0.05 && b.y - d.y1 < b.h * 0.7) || (d.y > b.y1 - b.h * 0.05 && d.y - b.y1 < b.h * 0.7)); })) return true;   // the stem of an i or a !
  const home = boxAround(list.filter(q => q !== o), [b.cx, b.cy]); if (home && ['Line', 'Circle', 'Ellipse'].includes(o.name) && b.h < boxOf(home).h * 0.6 && b.size < 90 * px) return true;
  return list.some(t => { if (t.kind !== 'text' || !t.raw || moved(t)) return false; const q = bbox(t.ink); return b.h > q.h * 0.5 && b.h < q.h * 1.5 && b.w < q.h * 1.6 && Math.min(b.y1, q.y1) - Math.max(b.y, q.y) > Math.min(b.h, q.h) * 0.5 && Math.max(b.x, q.x) - Math.min(b.x1, q.x1) < q.h * 0.6; });
}
function touches(a, b, u) {
  const p = bbox(a), q = bbox(b), s = Math.max(20 * u, Math.min(p.size, q.size)), g = Math.max(8 * u, Math.min(26 * u, s * 0.22)); if (p.x - g > q.x1 || q.x - g > p.x1) return false;
  const vy = Math.max(p.y, q.y) - Math.min(p.y1, q.y1), over = Math.min(p.x1, q.x1) - Math.max(p.x, q.x); if (minGap(a, b) < g) return true;
  const small = p.size < q.size ? p : q, big = small === p ? q : p; return big.size < 260 * u && over > -4 * u && vy < big.size * 0.5 && !holds(big, small) && (small.size < big.size * 0.3 || (p.h < p.w * 0.3 && q.h < q.w * 0.3));  // dot of an i, second bar of an =
}
const boxAround = (list, p) => list.filter(o => isBox(o) && has(boxOf(o), p)).sort((a, b) => boxOf(a).size - boxOf(b).size)[0];
// A new letter beside existing text continues that word. A lone circle or line beside it becomes O or I.
function joinText(list, it, now) {
  const asText = o => o.kind === 'text' ? o : o.kind === 'shape' && (o.name === 'Circle' || o.name === 'Ellipse' || (o.name === 'Line' && bbox(o.ink).h > bbox(o.ink).w * 3)) && !moved(o) && !o.kept && !o.link?.some(Boolean) && now - o.at < 30000 ? layText({ ...o, ends: undefined, chars: [toChar(o.ink, [{ kind: 'char', c: o.name === 'Line' ? '|' : 'O', p: 0.5 }])] }) : null;
  const me = asText(it); if (!me) return null; const mb = bbox(me.ink), realMe = it.kind === 'text', home = boxAround(list, [mb.cx, mb.cy])?.id; let best = null;
  for (const o of list) {
    if (o.kind === 'text' && (!o.raw || moved(o))) continue;   // handwriting joins handwriting; typed text is left alone
    const t = asText(o); if (!t || o.edited || o.k !== 1 || t.color !== me.color || (!realMe && o.kind !== 'text')) continue; if (!realMe && it.name === 'Line' && minGap(o.ink, me.ink) < mb.h * 0.08) continue;   // a line touching a letter is part of a drawing
    const tb = bbox(t.ink), dm = o.raw ? [tb.cx, tb.cy] : drawnMid(t); if (boxAround(list, dm)?.id !== home) continue; const spots = [{ x: t.x + t.dx, r: bbox(t.ink).x1 + t.dx, y: t.y + t.dy, H: t.size * CAP }];   // where it was written, and where it is shown now
    if (o.kind === 'text' && !o.raw) { const s = setText(o); if (s.lines.length === 1) spots.push({ x: s.x0, r: s.x0 + s.w, y: s.base[0], H: s.size * CAP }); }
    for (const { x, r, y, H } of spots) {
      if (mb.h < H * 0.35 || mb.h > H * 1.6 || me.size * CAP > H * 1.7 || Math.min(mb.y1, y) - Math.max(mb.y, y - H) < Math.min(mb.h, H) * 0.5) continue; const after = mb.x - r, before = x - mb.x1;
      const hit = after > -H * 0.25 && after < H * 1.15 && mb.cx > x ? { gap: after, end: true } : before > -H * 0.15 && before < H * 0.6 ? { gap: before, end: false } : null; if (hit && (!best || Math.abs(hit.gap) < Math.abs(best.gap))) best = { ...hit, o, t, H, f: t.size * CAP / H };
    }
  }
  if (!best) return null; const { o, t, gap, end, H, f } = best, sp = gap > H * 0.55, fit = c => f === 1 ? c : { ...c, box: { ...c.box, h: c.box.h * f, w: c.box.w * f, y1: t.y, x: t.x + t.wide, x1: t.x + t.wide + c.box.w * f } };
  const mc = me.chars.map((c, i) => ({ ...fit(c), space: i ? c.space : end && sp })), tc = t.chars.map((c, i) => ({ ...c, space: i ? c.space : !end && sp }));
  const item = layText({ ...t, ink: t.ink.concat(me.ink), at: now, read: null, chars: end ? tc.concat(mc) : mc.concat(tc), x: end || f !== 1 ? t.x : mb.x - t.dx }); return { item, next: list.map(q => q === o ? item : q) };
}
const say = it => { $('live').textContent = it.kind === 'text' ? (it.raw ? 'Handwriting: ' : 'Text: ') + it.str : it.name; };

// ---------- the view: zoom out as the board fills, back in as it empties ----------
function target() {
  const W = board.clientWidth, H = board.clientHeight; if (!items.length) return { s: 1, x: 0, y: 0 }; const bs = items.map(boxOf), b = bbox([bs.flatMap(q => [[q.x, q.y], [q.x1, q.y1]])]);
  const N = 40, M = 30; let full = 0; for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) { const p = [b.x + (i + 0.5) * b.w / N, b.y + (j + 0.5) * b.h / M]; if (bs.some((q, k) => !isWire(items[k]) && p[0] > q.x - 24 && p[0] < q.x1 + 24 && p[1] > q.y - 24 && p[1] < q.y1 + 24)) full++; }
  const used = full / (N * M) * b.w * b.h, s = Math.max(0.12, Math.min(1, 0.6 * W / Math.max(b.w, 1), 0.6 * H / Math.max(b.h, 1), Math.sqrt(0.24 * W * H / Math.max(used, 1))));   // drawings span at most 60% of the width and height, and cover about a quarter of the area
  if (s < 1) return { s, x: W / 2 - b.cx * s, y: H / 2 - b.cy * s };
  const m = 24, keep = (o, lo, hi, L) => Math.max(m - lo, Math.min(L - m - hi, o)); return { s: 1, x: keep(view.s === 1 ? view.x : W / 2 - b.cx, b.x, b.x1, W), y: keep(view.s === 1 ? view.y : H / 2 - b.cy, b.y, b.y1, H) };
}
function look(v) {
  view = v; world.setAttribute('transform', `translate(${v.x} ${v.y}) scale(${v.s})`); document.documentElement.style.setProperty('--sw', Math.max(1.6, 4 * Math.sqrt(v.s)).toFixed(2) + 'px');
  const g = 24 * v.s * (v.s < 0.3 ? 4 : v.s < 0.6 ? 2 : v.s > 3 ? 0.25 : v.s > 1.6 ? 0.5 : 1); $('dots').style.backgroundSize = `${g}px ${g}px`; $('dots').style.backgroundPosition = `${v.x}px ${v.y}px`; $('fit').textContent = `Auto-fit ${autoFit ? '' : 'off · '}${Math.round(v.s * 100)}%`;
}
const halt = () => { if (glide) { cancelAnimationFrame(glide); glide = 0; look(view); render(); } };
// Zoom by hand, keeping the point under the cursor still. This switches auto-fit off so it does not fight back.
let hover = null, redraw = 0;
const MAC = /mac|iphone|ipad/i.test(navigator.userAgentData?.platform || navigator.platform || ''), MOD = MAC ? '⌘' : 'Ctrl+';
function steer(v) {
  if (live || drag) return; if (glide) { cancelAnimationFrame(glide); glide = 0; } autoFit = false; $('fit').setAttribute('aria-pressed', false); look(v); drawOver(); placeChips(); if (!edit.hidden) fitEdit();
  clearTimeout(redraw); redraw = setTimeout(() => { if (!live && !drag && edit.hidden) { render(); placeChips(); } }, 90);
}
function zoom(f, c = hover || [board.clientWidth / 2, board.clientHeight / 2]) { const s = Math.max(0.1, Math.min(8, view.s * f)), k = s / view.s; if (k !== 1) steer({ s, x: c[0] - (c[0] - view.x) * k, y: c[1] - (c[1] - view.y) * k }); }
function refit() { if (live || drag) return; autoFit = true; $('fit').setAttribute('aria-pressed', true); halt(); look(view); fitView(); }
const spot = e => { const r = board.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
board.addEventListener('pointermove', e => { hover = spot(e); }); board.addEventListener('pointerleave', () => { hover = null; });
addEventListener('wheel', e => {   // Cmd or Ctrl + scroll, and trackpad pinch (which browsers report as Ctrl + scroll)
  const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
  if (e.metaKey || e.ctrlKey) { e.preventDefault(); const c = spot(e), on = c[0] >= 0 && c[1] >= 0 && c[0] <= board.clientWidth && c[1] <= board.clientHeight, d = (e.deltaY || e.deltaX) * unit; if (d) zoom(Math.exp(-Math.max(-20, Math.min(20, d)) * 0.01), on ? c : undefined); }
  else if (e.target.closest?.('#board') && items.length) { e.preventDefault(); const side = e.shiftKey && !e.deltaX; steer({ s: view.s, x: view.x - (side ? e.deltaY : e.deltaX) * unit, y: view.y - (side ? 0 : e.deltaY) * unit }); }
}, { passive: false });
addEventListener('keydown', e => {   // first in line, so it also works while typing in a label
  if ($('manual').open || $('film').open || $('tips').open || !(e.metaKey || e.ctrlKey) || e.altKey) return; const inn = e.key === '+' || e.key === '=' || e.code === 'NumpadAdd', out = e.key === '-' || e.key === '_' || e.code === 'NumpadSubtract', zero = e.key === '0' || e.code === 'Numpad0';
  if (!inn && !out && !zero) return; e.preventDefault(); e.stopPropagation(); if (zero) refit(); else zoom(inn ? 1.2 : 1 / 1.2);
}, true);
function fitView() {
  if (!autoFit) { if (!items.length && edit.hidden && (view.s !== 1 || view.x || view.y)) look({ s: 1, x: 0, y: 0 }); return; } const a = view, b = target(); if (Math.abs(b.s / a.s - 1) < 0.03 && Math.hypot(b.x - a.x, b.y - a.y) < 12) return; cancelAnimationFrame(glide); glide = 0;
  if (document.hidden || matchMedia('(prefers-reduced-motion:reduce)').matches) { look(b); render(); placeChips(); return; } const t0 = performance.now(), ms = 420;
  const run = t => { const k = Math.max(0, Math.min(1, (t - t0) / ms)), e = 1 - (1 - k) ** 3; look({ s: a.s + (b.s - a.s) * e, x: a.x + (b.x - a.x) * e, y: a.y + (b.y - a.y) * e }); if (k < 1) { drawOver(); placeChips(); glide = requestAnimationFrame(run); } else { glide = 0; render(); placeChips(); } }; glide = requestAnimationFrame(run);
}
// After a pause: labels take their final size, then the view refits. Never while the pen is down.
function tidy() { if (live || pending.length || drag || !edit.hidden) return later(); if (items.some(o => o.kind === 'text' && !o.raw && !o.auto)) { items = items.map(o => o.kind === 'text' && !o.raw && !o.auto ? { ...o, auto: true } : o); render(); } fitView(); placeChips(); }

// ---------- the last drawing ----------
// Kept in this browser as it changes, and never sent anywhere. Clearing the board forgets it, except that a
// drawing nobody has reopened yet survives a stray stroke that is then undone or cleared.
const KEEP = 'last-drawing', lastKept = () => { try { const t = JSON.parse(localStorage.getItem(KEEP)); return t?.v === 1 && Array.isArray(t.items) && t.items.length ? t.items : null; } catch { return null; } };
let old = lastKept(), kept = items, keepTimer = 0, fresh = false;   // fresh: they chose Start drawing, so stop offering the old one
function keepNow() {
  clearTimeout(keepTimer); keepTimer = 0; if (kept === items) return; kept = items; const list = items.length ? items : old;
  try { if (list) localStorage.setItem(KEEP, JSON.stringify({ v: 1, items: list }, (_, v) => typeof v === 'number' ? Math.round(v * 1e4) / 1e4 : v)); else localStorage.removeItem(KEEP); } catch { /* storage is off or full: drawing still works */ }
}
const keepSoon = () => { if (kept !== items) keepTimer ||= setTimeout(keepNow, 400); };
function reopen() {
  if (!old || items.length || pending.length || live) return; const was = old; old = null; past = []; future = [];
  try { items = was.map(o => ({ ...o, at: -1e9 })); nextId = Math.max(...items.map(o => o.id)) + 1; items.forEach(boxOf); render(); later(0); }   // long ago, so new strokes never join old ones
  catch { items = []; cache = null; render(); }   // damaged: forget it and start blank
}
$('reopen').onclick = reopen;
addEventListener('pagehide', () => { settle(); closeEdit(true); keepNow(); }); document.addEventListener('visibilitychange', () => { if (document.hidden) keepNow(); });
addEventListener('storage', e => { if (e.key === KEEP && !items.length) { old = lastKept(); render(); } });   // drawn in another tab

// ---------- drawing the board ----------
function looks(o) {   // what to paint, shared by the screen and the saved picture
  if (o.kind === 'text') return o.raw ? { d: asDrawn(o.ink), tf: [o.dx, o.dy, o.k] } : { text: setText(o) }; if (isWire(o)) { const r = route(o); return { d: r.d, heads: r.heads, dash: o.dash, tf: [0, 0, 1] }; } const named = () => typing === o.id || [...plan().slot.values()].some(s => s.box === o.id); return { d: o.bare && !named() ? o.bare : o.d, tint: o.tint, tf: [o.dx, o.dy, o.k] };   // an icon is centred until a label needs room
}
function render() {
  cache = null; objs.replaceChildren(); const out = doomed(); for (const o of items) {
    const l = looks(o), c = `var(--c${o.color})`, g = el('g', { class: out.has(o.id) ? 'obj going' : 'obj', 'data-id': o.id }, objs), ns = { 'vector-effect': 'non-scaling-stroke' };
    if (l.text) { const t = el('text', { 'font-size': l.text.size, 'text-anchor': 'middle', style: 'fill:' + c }, g); l.text.lines.forEach((s, i) => { el('tspan', { x: l.text.cx, y: l.text.base[i] }, t).textContent = s; }); continue; }
    g.setAttribute('transform', `translate(${l.tf[0]} ${l.tf[1]}) scale(${l.tf[2]})`); if (l.tint) el('path', { d: l.tint, class: 'tint', style: `fill:${c};pointer-events:none` }, g);
    el('path', { d: l.d, class: 'hit', ...ns }, g); el('path', { d: l.d, ...ns, style: `stroke:${c};pointer-events:none` + (l.dash ? ';stroke-dasharray:calc(var(--sw)*2.4) calc(var(--sw)*2.2)' : '') }, g); if (l.heads) el('path', { d: l.heads, ...ns, style: `stroke:${c};pointer-events:none` }, g);
  }
  showBin(); drawOver(); keepSoon(); if (items.length) { wiped = true; $('hint').classList.add('started'); } const offer = old && !fresh; $('reopen').hidden = !offer; $('hint').hidden = !!(items.length || pending.length || live || (wiped && !offer));
  $('undo').disabled = !past.length && !pending.length; $('redo').disabled = !future.length; $('clear').disabled = !items.length; $('save').disabled = !items.length;
}
const flash = id => objs.querySelector(`[data-id="${id}"]`)?.classList.add('new');
const onScreen = o => { const b = boxOf(o); return { x: b.x * view.s + view.x, y: b.y * view.s + view.y, w: b.w * view.s, h: b.h * view.s }; };
function drawOver() {
  over.replaceChildren(); const o = find(selected); if (!o) return; const b = onScreen(o);
  el('rect', { class: 'sel', x: b.x - 8, y: b.y - 8, width: b.w + 16, height: b.h + 16, rx: 4 }, over); if (!isWire(o) && !plan().slot.has(o.id)) el('rect', { class: 'grip', id: 'grip', x: b.x + b.w + 1, y: b.y + b.h + 1, width: 14, height: 14, rx: 3 }, over);
}

// ---------- suggestions ----------
// The box fades away unless the pointer visits it: 3 seconds of rest, then a slow fade. Hovering brings it back.
const REST = 3000, FADE = 750; let restTimer = 0, fade = null;
const wake = () => { clearTimeout(restTimer); if (fade) { fade.onfinish = null; fade.cancel(); fade = null; } };
const hideChips = () => { wake(); clearTimeout(soon); chips.hidden = true; $('beak').style.display = 'none'; chipFor = null; };
function rest() {
  wake(); if (chips.hidden) return; restTimer = setTimeout(() => {
    if (chips.matches(':hover') || chips.querySelector(':focus-visible') || drag) return rest();
    fade = $('sug').animate([{ opacity: 1 }, { opacity: 0 }], { duration: FADE, easing: 'ease-in', fill: 'forwards' }); fade.onfinish = hideChips;
  }, REST);
}
chips.addEventListener('pointerenter', wake); for (const t of ['pointerleave', 'pointerup', 'pointercancel', 'scroll', 'focusin', 'focusout']) chips.addEventListener(t, rest);
// A grid grows like a spreadsheet: cells keep their size, and new ones go on the right or at the bottom.
const SYSTEM = ['Database', 'Queue', 'Pipe', 'Load balancer', 'Cloud'], BOXY = [...PLAIN, ...SYSTEM, 'Grid'];
const ICONS = Object.fromEntries([['Database', 10, 2, 24, 26], ['Queue', 3, 7, 38, 16, 3], ['Pipe', 3, 7, 38, 16], ['Cloud', 4, 1, 36, 27]].map(([n, x, y, w, h, v]) => [n, part(n, { x, y, w, h }, v || 0).d])); ICONS['Load balancer'] = mark(9, 2, 26);
const MAX_CELLS = 30; let pin = null;
function resizeGrid(id, axis, by) {
  const o = find(id), b = bbox([o.pts]), B = boxOf(o), ax = axis === 'v' ? 0 : 1, n = o[axis] + 1, one = (ax ? b.h : b.w) / n, step = one * o.k, edge = ax ? B.y1 : B.x1;
  const v = o.v + (ax ? 0 : by), h = o.h + (ax ? by : 0), box = bbox([[[b.x, b.y], [b.x1 + (ax ? 0 : one * by), b.y1 + (ax ? one * by : 0)]]]), it = { ...o, ...(({ d, pts, cells, label, tint }) => ({ d, pts, cells, label, tint }))(part('Grid', box, v, h)), v, h };
  const lo = q => ax ? q.y : q.x, hi = q => ax ? q.y1 : q.x1, side = q => ax ? q.x < B.x1 && q.x1 > B.x : q.y < B.y1 && q.y1 > B.y; let next = items.map(q => q === o ? it : q);
  if (by > 0) {   // make room if something is in the way
    const slack = 2 / view.s, past = q => q !== o && lo(boxOf(q)) >= edge - slack, near = items.filter(q => !isWire(q) && past(q) && side(boxOf(q)) && lo(boxOf(q)) < edge + step + 24);
    if (near.length) { const go = edge + step + 40 - Math.min(...near.map(q => lo(boxOf(q)))); const ids = new Set(items.filter(past).map(q => q.id)); next = next.map(q => ids.has(q.id) ? { ...q, dx: q.dx + (ax ? 0 : go), dy: q.dy + (ax ? go : 0) } : q); }
  } else { const gone = new Set(items.filter(q => { if (q === o || isWire(q)) return false; const c = boxOf(q), m = ax ? c.cy : c.cx; return side(c) && m > edge - step && m < edge && lo(c) > edge - step - step * 0.25 && hi(c) < edge + step * 0.25; }).map(q => q.id)); if (gone.size) next = without(gone).map(q => q === o ? it : q); }
  commit(next);
}
function showChips(id, still) {
  pin = null;
  const o = find(id); hideChips(); chips.replaceChildren(); if (!o) return; const row = document.createElement('div'); row.className = 'row'; chips.append(row); const tip = document.createElement('span'); tip.className = 'tip'; tip.innerHTML = BULB; row.append(tip); chips.scrollLeft = 0;
  const add = (label, on, act) => { const b = document.createElement('button'); b.textContent = label; b.setAttribute('aria-pressed', on); b.onclick = act; row.append(b); };
  const put = it => { commit(swap(id, { ...it, kept: true })); flash(id); showChips(id); }, seen = new Set(), keep = { id, dx: o.dx, dy: o.dy, k: o.k, at: o.at }; const pick = (label, on, it) => { if (seen.has(label)) return; seen.add(label); add(label, on, on ? () => {} : () => put({ ...it(), ...keep })); };
  // Second row: the choices within one kind, in a box of their own. The kind it belongs to is outlined in the first row.
  const line = document.createElement('div'), owner = {}; line.className = 'row'; const mark2 = name => { for (const k in owner) owner[k].setAttribute('aria-expanded', k === name); };
  const group = (name, ...kids) => { const g = document.createElement('div'); g.className = 'group'; g.setAttribute('role', 'group'); g.setAttribute('aria-label', name); g.append(...kids); line.replaceChildren(g); if (!line.isConnected) chips.append(line); mark2(name); };
  const drawn = more => () => ({ ...build(o.ink, null, [], o.color), d: asDrawn(o.ink), smoothed: false, ...more });
  const strokes = more => group('My drawing', ...[['Original', !o.smoothed, drawn(more)], ['Smoothed', !!o.smoothed, drawn({ ...more, d: Recog.smooth(o.ink), smoothed: true })]].map(([n, on, it]) => { const k = document.createElement('button'); k.textContent = n; k.setAttribute('aria-pressed', on); if (!on) k.onclick = () => put({ ...it(), ...keep }); return k; }));
  const sketched = more => { seen.add('My drawing'); add('My drawing', true, () => { strokes(more); placeChips(); }); owner['My drawing'] = row.lastChild; };
  if (o.kind === 'text' && o.raw) {   // converting is offered, never done
    add('As written', true, () => {}); add('Type “' + (o.str.length > 20 ? o.str.slice(0, 20) + '…' : o.str) + '”', false, () => put({ ...o, raw: false, auto: true })); seen.add(o.str); if (o.chars.length === 1) others(3);
  } else if (isWire(o)) {
    const as = f => () => put({ ...o, ...f }); add('Arrow', o.name === 'Arrow' && !o.both, as({ name: 'Arrow', both: false })); add('Two-way', o.name === 'Arrow' && !!o.both, as({ name: 'Arrow', both: true })); add('Line', o.name === 'Line', as({ name: 'Line', both: false })); add('Dashed', !!o.dash, as({ dash: !o.dash }));
    if (o.name === 'Arrow') add('Flip', false, () => { const it = { ...o, ends: o.ends.slice().reverse(), via: (o.via || []).slice().reverse(), link: o.link ? o.link.slice().reverse() : null, kept: true }; commit(swap(id, it).map(q => q.on?.id === id ? { ...q, on: { ...q.on, t: 1 - q.on.t, side: -q.on.side, slip: -q.on.slip } } : q)); flash(id); showChips(id); }); seen.add('Arrow').add('Line'); if (!o.link?.some(Boolean)) others(2);
  } else if (o.kind === 'text' && (o.chars.length > 1 || o.edited)) {
    add(o.str.length > 24 ? o.str.slice(0, 24) + '…' : o.str, true, () => {}); add('Edit text', false, () => openEdit(find(id))); if (!o.edited) add('As written', false, () => put({ ...o, raw: true }));
  } else if (o.fromBox || (isBox(o) && BOXY.includes(o.name))) {   // first row: what kind of thing it is. Second row: the choices within that kind.
    const sketch = o.kind === 'ink', b = sketch ? bbox(o.ink) : bbox([o.pts]), sys = SYSTEM.includes(o.name), as = (n, v, h) => () => ({ ...shape(base(o.ink, o.color), part(n, b, v, h), o.read), v, h });
    const system = () => group('System', ...SYSTEM.map(n => { const k = document.createElement('button'), on = o.name === n; k.className = 'part'; k.innerHTML = `<svg viewBox="0 0 44 30" aria-hidden="true"><path d="${ICONS[n]}"/></svg>`; k.title = n; k.setAttribute('aria-label', n); k.setAttribute('aria-pressed', on); if (!on) k.onclick = () => put({ ...as(n, n === 'Queue' ? Math.max(3, Math.min(7, Math.round(b.w / b.h))) : 0, 0)(), ...keep }); return k; }));
    const cells = () => group('Grid', stepper(o, 'v', 'column'), stepper(o, 'h', 'row'));
    add('System', sys, () => { system(); placeChips(); }); owner.System = row.lastChild; seen.add('System'); for (const n of SYSTEM) seen.add(n);
    const all = Recog.readSymbol(o.ink, 'auto'), sq = all.find(r => r.name === 'Square' && r.err <= Recog.LIMIT[r.c] * 1.7);   // a box drawn square goes back to a square
    if (o.name === 'Square') pick('Square', true); else if (sq) pick('Square', false, () => build(o.ink, sq, all, o.color)); else pick('Rectangle', o.name === 'Rectangle', as('Rectangle', 0, 0)); seen.add('Square').add('Rectangle');
    pick('Table', o.name === 'Table', as('Table', 0, 3)); if (o.name === 'Table' || o.name === 'Stack') pick('Stack', o.name === 'Stack', as('Stack', 0, o.h || 3)); if (o.name === 'Grid') { add('Grid', true, () => { cells(); placeChips(); }); owner.Grid = row.lastChild; } else pick('Grid', false, as('Grid', 2, 2));
    if (!sketch && !PLAIN.includes(o.name) && o.name !== 'Grid' && !o.kept) others(2);
    if (sketch) sketched({ fromBox: true }); else pick('My drawing', false, drawn({ fromBox: true }));
    if (sketch) strokes({ fromBox: true }); else if (o.name === 'Grid') cells(); else if (sys) system();   // only the chosen kind shows its choices
    else { mark2(); const now = row.querySelector('[aria-pressed=true]'); if (now) now.onclick = () => { line.remove(); mark2(); placeChips(); }; }
  } else {
    if (o.kind === 'ink') sketched(); else pick(o.kind === 'text' ? o.str : o.name, true);
    if (o.kind === 'ink' || !PLAIN.includes(o.name)) others(4); if (o.kind === 'ink') strokes(); else pick('My drawing', false, drawn()); if (o.kind === 'text') add('Edit text', false, () => openEdit(find(id)));
  }
  function stepper(g, axis, word) {
    const n = g[axis] + 1, box = document.createElement('span'), num = document.createElement('span'); box.className = 'step'; num.textContent = `${n} ${word}${n > 1 ? 's' : ''}`;
    const key = (sign, by) => { const b = document.createElement('button'); b.textContent = sign; b.dataset.k = axis + by; b.title = `${by > 0 ? 'Add' : 'Remove'} a ${word}`; b.setAttribute('aria-label', b.title); b.disabled = n + by < 1 || n + by > MAX_CELLS; b.onclick = () => { const spotNow = { x: chips.offsetLeft, y: chips.offsetTop }; resizeGrid(id, axis, by); showChips(id, true); pin = spotNow; placeChips(); chips.querySelector(`[data-k="${axis + by}"]`)?.focus(); }; return b; };
    box.append(key('−', -1), num, key('+', 1)); return box;
  }
  function others(max) {
    const all = Recog.readSymbol(o.ink, 'auto'); let n = 0; for (const r of all) { if (n >= max || r.kind === 'ink' || (r.p < 0.004 && n > 1)) continue;
      if (r.kind === 'shape') { if (r.err > Recog.LIMIT[r.c] * 1.7) continue; if (!seen.has(r.name)) n++; pick(r.name, false, () => build(o.ink, r, all, o.color)); }
      else for (const ch of r.c === '|' ? ['I', '1'] : r.c === 'O' ? ['O', '0'] : [r.c]) { if (!seen.has(ch)) n++; pick(ch, false, () => layText({ ...base(o.ink, o.color), read: all, chars: [toChar(o.ink, [r], ch)] })); } }
  }
  chipFor = id; chips.hidden = false; placeChips(); rest(); if (!still && !matchMedia('(prefers-reduced-motion:reduce)').matches) $('sug').animate([{ transform: 'translateY(6px)' }, { transform: 'none' }], { duration: 180, easing: 'ease-out' });
}
function placeChips() {
  if (chips.hidden) return; const o = find(chipFor); if (!o) return hideChips(); const b = onScreen(find(plan().slot.get(o.id)?.box) || o), W = board.clientWidth, H = board.clientHeight, w = chips.offsetWidth, h = chips.offsetHeight;
  // Try spots around the sketch and take the one that hides the least of the drawing.
  const others = items.map(q => ({ ...onScreen(q), wire: isWire(q) })), cx = b.x + b.w / 2 - w / 2, cy = b.y + b.h / 2 - h / 2; let best = null;
  const steps = []; for (let g = 34; g <= 164; g += 10) steps.push([cx, b.y - h - g], [cx, b.y + b.h + g], [b.x + b.w + g, cy], [b.x - w - g, cy]);   // step outwards to the nearest clear spot
  for (const [x0, y0] of [...steps, [cx, b.y - h - 24], [cx, b.y + b.h + 24], [b.x + b.w + 24, cy], [b.x - w - 24, cy], [b.x, b.y - h - 24], [b.x + b.w - w, b.y - h - 24], [b.x, b.y + b.h + 24], [b.x + b.w - w, b.y + b.h + 24], [cx, 8], [cx, H - h - 8]]) {
    const x = Math.max(8, Math.min(W - w - 8, x0)), y = Math.max(8, Math.min(H - h - 8, y0)); let cost = Math.hypot(x - cx, y - cy) * 6 + (y + h <= b.y ? 0 : o.name === 'Grid' ? 900 : 60);   // above, when it is a close call
    for (const q of others) { const ox = Math.min(x + w, q.x + q.w) - Math.max(x, q.x), oy = Math.min(y + h, q.y + q.h) - Math.max(y, q.y); if (ox > -8 && oy > -8) cost += (Math.max(ox, 4) * Math.max(oy, 4)) * (q.wire ? 0.3 : 1) + 300; }
    if (!best || cost < best.cost) best = { x, y, cost };
  }
  if (pin && (pin.x + w > W || pin.x < b.x + b.w && pin.x + w > b.x && pin.y < b.y + b.h && pin.y + h > b.y)) pin = null; if (pin) best = pin;   // stay under the pointer while cells are added
  chips.style.left = best.x + 'px'; chips.style.top = best.y + 'px'; aim(o, best.x, best.y, w, h);
}
// The pointer runs from the edge of the box to the nearest line of the drawing the suggestions are about.
let aimed = {};
function traceOf(o) {
  const g = objs.querySelector(`[data-id="${o.id}"]`), path = g?.querySelector('path:not(.tint):not(.hit)'), r = board.getBoundingClientRect();
  if (!path || g.querySelector('text')) { const b = onScreen(o), out = []; for (let i = 0; i <= 12; i++) { const x = b.x + b.w * i / 12, y = b.y + b.h * i / 12; out.push([x, b.y], [x, b.y + b.h], [b.x, y], [b.x + b.w, y]); } return out; }
  const d = path.getAttribute('d'); if (aimed.d !== d) { const n = 160, len = path.getTotalLength(); aimed = { d, pts: Array.from({ length: n + 1 }, (_, i) => path.getPointAtLength(len * i / n)) }; }
  const m = path.getScreenCTM(); return aimed.pts.map(q => [m.a * q.x + m.c * q.y + m.e - r.left, m.b * q.x + m.d * q.y + m.f - r.top]);
}
function aim(o, x, y, w, h) {
  const beak = $('beak'), b = onScreen(o), mid = [b.x + b.w / 2, b.y + b.h / 2]; let hit = null;
  for (const q of traceOf(o)) {
    const dx = q[0] < x ? q[0] - x : q[0] > x + w ? q[0] - x - w : 0, dy = q[1] < y ? q[1] - y : q[1] > y + h ? q[1] - y - h : 0, gap = Math.hypot(dx, dy); if (gap < 8) continue;
    const up = Math.abs(dy) >= Math.abs(dx), cost = gap + Math.abs(up ? q[0] - mid[0] : q[1] - mid[1]) * 0.35; if (!hit || cost < hit.cost) hit = { q, dx, dy, up, cost };
  }
  if (!hit) { beak.style.display = 'none'; return; } beak.style.display = '';
  const half = 11, { q, up, dx, dy } = hit, in2 = v => Math.sign(v) * -2, near = (v, a, n) => Math.max(a + half + 14, Math.min(a + n - half - 14, v));
  const root = up ? [near(q[0], x, w), dy < 0 ? y : y + h] : [dx < 0 ? x : x + w, near(q[1], y, h)], vx = q[0] - root[0], vy = q[1] - root[1], far = Math.hypot(vx, vy), k = Math.max(0, Math.min(far - 5, 130)) / far, tip = [root[0] + vx * k, root[1] + vy * k];
  const A = up ? [root[0] - half, root[1] + in2(dy)] : [root[0] + in2(dx), root[1] - half], B = up ? [root[0] + half, A[1]] : [A[0], root[1] + half];
  beak.firstElementChild.setAttribute('d', `M${A}L${tip}L${B}`);
}
// Typing: `draft` is the text being written. It is laid out as if already on the board, so its size is live.
let draft = null, typing = null;   // typing: the shape being labelled
// Only typed text can be edited. Anything drawn by mouse, even if it reads as a letter, is left alone and the text goes on top.
const textAt = p => { const hit = items.find(o => o.kind === 'text' && !o.raw && has(boxOf(o), p)); if (hit) return hit; const t = { ...typed(p), str: 'x' }, a = measure(t).slot; if (!a) return null; return items.find(o => { const s = plan().slot.get(o.id); return s && s.box === a.box && s.cell === a.cell; }); };
const typed = p => { const size = plan().unit ? Math.max(scaleAt(p) * 0.16, 12 / view.s) : 28 / view.s, inside = boxAround(plan().boxes.map(q => q.o), p); return { ...base([], color), kind: 'text', chars: [], str: '', size, x: p[0], y: p[1] + size * CAP / 2, mid: inside || items.some(o => isWire(o) && along(route(o).pts, p)?.far < 24 / view.s) || items.some(o => (o.raw || o.kind === 'ink') && has(boxOf(o), p)) ? p : null, typed: true, edited: true, auto: true }; };
// Inside a shape the text stays centred on where it was clicked, so it keeps belonging to that shape.
const retype = (o, str) => { const it = { ...o, str, edited: true, auto: true, raw: false }, w = em(str) * o.size / 2; if (o.mid) it.x = o.mid[0] - w; else if (!o.typed) it.x += (drawnMid(o)[0] - drawnMid(it)[0]) / o.k; return it; };
function measure(it) { const was = items; items = was.some(o => o.id === it.id) ? swap(it.id, it) : [...was, it]; const t = setText(it), slot = plan().slot.get(it.id); items = was; cache = null; return { ...t, slot }; }
function openEdit(o) {
  halt(); hideChips(); selected = null; draft = o; typing = measure(retype(o, o.str || 'x')).slot?.box ?? null; render(); edit.value = o.str; edit.hidden = false; $('hint').hidden = true; edit.style.color = `var(--c${o.color})`; const g = objs.querySelector(`[data-id="${o.id}"]`); if (g) g.style.visibility = 'hidden'; fitEdit(); edit.focus(); edit.select();
}
function fitEdit() {
  const v = edit.value, t = measure(retype(draft, v)), one = t.slot && t.lines.length > 1 ? Math.min(t.size, t.slot.wide / em(v)) : t.size, fs = Math.max(12, one * view.s), w = Math.max(em(v) * fs + 6, fs * 1.2) + 20, cx = (t.slot ? t.cx * view.s + view.x : t.x0 * view.s + view.x + w / 2 - 10), cy = t.cy * view.s + view.y;
  Object.assign(edit.style, { fontSize: fs + 'px', width: w + 'px', height: fs * 1.5 + 'px', textAlign: t.slot ? 'center' : 'left', left: Math.max(2, Math.min(board.clientWidth - w - 2, cx - w / 2)) + 'px', top: cy - fs * 0.75 + 'px' });
}
function closeEdit(save) {
  if (edit.hidden) return; edit.hidden = true; const o = draft, v = edit.value.trim().replace(/\s+/g, ' '), old = find(o.id); draft = typing = null;
  if (!save || v === o.str || (!old && !v)) return render(); if (!v) return commit(without(new Set([o.id]))); const it = retype(o, v); commit(old ? swap(o.id, it) : [...items, it]); say(it);
}
edit.oninput = fitEdit;
// Tab goes to the next cell, across the row and then down; Shift+Tab goes back. Past the last cell, typing ends.
function tabCell(by) {
  const at = measure(retype(draft, edit.value.trim() || 'x')).slot, q = at && plan().boxes.find(r => r.o.id === at.box); if (!q?.o.cells) return false;
  closeEdit(true); const c = q.o.cells[at.cell + by]; if (!c) { board.focus?.(); return true; }
  const p = [q.b.x + (c[0] + c[2] / 2) * q.b.w, q.b.y + (c[1] + c[3] / 2) * q.b.h]; openEdit(textAt(p) || typed(p)); return true;
}
edit.onkeydown = e => { e.stopPropagation(); if (e.key === 'Tab' && !e.isComposing && !e.metaKey && !e.ctrlKey && !e.altKey && tabCell(e.shiftKey ? -1 : 1)) return e.preventDefault(); if (e.key === 'Enter') closeEdit(true); if (e.key === 'Escape') closeEdit(false); }; edit.onblur = () => closeEdit(true);

// ---------- pointer ----------
const pos = e => { const r = board.getBoundingClientRect(); return [(e.clientX - r.left - view.x) / view.s, (e.clientY - r.top - view.y) / view.s]; };
const idAt = e => { const g = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('.obj'); return g ? +g.dataset.id : null; };
// Clicking the empty inside of a shape picks it too.
const pickAt = (e, p) => idAt(e) ?? boxAround(items, p)?.id ?? null;
const line = p => p.length < 2 ? `M${p[0]}l.01 0` : 'M' + p.map(q => q[0].toFixed(1) + ' ' + q[1].toFixed(1)).join('L');
const arm = () => { clearTimeout(timer); timer = setTimeout(settle, WAIT); };
function rub(e) { const id = idAt(e); if (id === null || doomed().has(id)) return; if (!drag.cut) { drag.cut = true; past.push(items); future = []; } items = follow(without(owned(id))); render(); }
// With the eraser, Cmd or Ctrl + click marks a drawing. Marked ones stay faded, and nothing goes until Delete is pressed or clicked.
let marks = new Set(); const doomed = () => new Set([...marks].filter(find).flatMap(id => [...owned(id)]));
function markOff(id) {   // a shape and its label count as one
  if (doomed().has(id)) { const top = [...marks].filter(m => find(m) && owned(m).has(id)), off = new Set([id, ...top, ...[id, ...top].flatMap(m => [...owned(m)])]); marks = new Set([...marks].filter(m => !off.has(m))); } else marks = new Set([...marks, id]); render();
}
function showBin() {
  const on = [...marks].filter(find), n = on.filter(id => !on.some(m => m !== id && owned(m).has(id))).length, b = $('bin'); if (b.hidden === !n && b.dataset.n === String(n)) return;
  b.hidden = !n; b.dataset.n = n; b.querySelector('span').textContent = `Delete ${n}`; if (n) $('live').textContent = `${n} marked. Press Delete to erase.`;
}
function unmark() { if (marks.size) { marks = new Set(); render(); } }
function eraseMarks() { const gone = doomed(); marks = new Set(); if (gone.size) commit(without(gone)); }
// From empty space the eraser drags a box instead. What the box touches fades and is marked.
// A shape counts by its outline, so a box drawn inside a big frame takes only what is in there.
function inWipe(o, r) {
  const b = boxOf(o); if (b.x > r.x1 || b.x1 < r.x || b.y > r.y1 || b.y1 < r.y) return false; if (holds(r, b) || (o.kind === 'text')) return true;
  const runs = isWire(o) ? [route(o).pts] : o.pts ? [[...outline(o), outline(o)[0]]] : o.ink.map(q => q.map(p => at(o, p)));
  return runs.some(pts => pts.some((p, i) => { const q = pts[i + 1] || p; let lo = 0, hi = 1; for (const [a, d, min, max] of [[p[0], q[0] - p[0], r.x, r.x1], [p[1], q[1] - p[1], r.y, r.y1]]) { if (!d) { if (a < min || a > max) return false; continue; } const t = (min - a) / d, u = (max - a) / d; lo = Math.max(lo, Math.min(t, u)); hi = Math.min(hi, Math.max(t, u)); } return lo <= hi; }));
}
function boxErase(p) {
  const s = drag.start; if (!drag.el) { if (Math.hypot(p[0] - s[0], p[1] - s[1]) * view.s < 4) return; drag.el = el('rect', { class: 'wipe' }, over); }
  const r = { x: Math.min(s[0], p[0]), y: Math.min(s[1], p[1]), x1: Math.max(s[0], p[0]), y1: Math.max(s[1], p[1]) }; for (const [k, v] of Object.entries({ x: r.x * view.s + view.x, y: r.y * view.s + view.y, width: (r.x1 - r.x) * view.s, height: (r.y1 - r.y) * view.s })) drag.el.setAttribute(k, v);
  drag.gone = new Set([...doomed(), ...items.filter(o => inWipe(o, r)).flatMap(o => [...owned(o.id)])]); for (const g of objs.children) g.classList.toggle('going', drag.gone.has(+g.dataset.id));
}
function endBox(d, done) {
  d.el?.remove(); if (!done) return render(); if (d.el) { marks = new Set(d.gone); return render(); }
  if (d.tap !== null && doomed().has(d.tap)) markOff(d.tap); else unmark();   // a plain click: on a marked drawing it unmarks that one, on empty space all of them
}
// Everything inside a shape travels with it.
const cargo = o => { const ids = new Set([o.id]); if (isBox(o)) { const b = boxOf(o); for (const q of items) if (q !== o) { const c = boxOf(q); if (holds(b, c, 2) || ((q.raw || q.kind === 'ink') && has(b, [c.cx, c.cy]) && c.size < b.size)) ids.add(q.id); } for (const [t, s] of plan().slot) if (s.box === o.id) ids.add(t); } return ids; };
// Cmd or Ctrl + drag moves around the board, whatever tool is in hand. It listens first, so nothing is drawn, erased or moved.
let pan = null; const hand = () => { board.classList.toggle('panning', !!pan); }, held = e => board.classList.toggle('hand', e.metaKey || e.ctrlKey);
board.addEventListener('pointerdown', e => {
  if (pan) return e.stopImmediatePropagation(); if (e.button || live || drag || !(e.metaKey || e.ctrlKey)) return; e.stopImmediatePropagation(); closeEdit(true); if (!items.length && !pending.length) return;
  try { board.setPointerCapture(e.pointerId); } catch {} pan = { id: e.pointerId, at: spot(e), on: false, mark: tool === 'erase' ? pickAt(e, pos(e)) : null }; hand();
}, true);
board.addEventListener('pointermove', e => {
  held(e); if (!pan) return; e.stopImmediatePropagation(); if (e.pointerId !== pan.id) return; const c = spot(e), dx = c[0] - pan.at[0], dy = c[1] - pan.at[1]; hover = c;
  if (!pan.on && Math.hypot(dx, dy) < (pan.mark === null ? 3 : 6)) return; pan.on = true; pan.at = c; steer({ s: view.s, x: view.x + dx, y: view.y + dy });
}, true);
for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) board.addEventListener(t, e => { if (!pan || e.pointerId !== pan.id) return; if (t !== 'lostpointercapture') e.stopImmediatePropagation(); const { on, mark: id } = pan; pan = null; hand(); if (t === 'pointerup' && !on && id !== null && find(id)) markOff(id); }, true);
board.addEventListener('contextmenu', e => { if (e.ctrlKey) e.preventDefault(); });   // on a Mac, Ctrl + click would open a menu over the drag
addEventListener('keydown', held, true); addEventListener('keyup', held, true); addEventListener('blur', () => board.classList.remove('hand'));
// A click with a pen is almost always a slip, so it leaves nothing, unless it dots a letter: i, j, !, ?, : or a full stop.
const TAP = 6; let taps = []; const tiny = pts => bbox([pts]).size <= TAP / view.s;
// With a pen, a click picks the drawing under it. Dragging still draws, except on the frame or outline of what is picked.
const DOT_MS = 2500; let soon = 0;   // a dot belongs to writing that has only just stopped
const pick = id => { selected = id; drawOver(); clearTimeout(soon); if (find(id)) soon = setTimeout(() => { if (selected === id && find(id) && !live && !drag && edit.hidden) showChips(id); }, 260); };   // wait out a double-click
const onInk = ([x, y]) => items.some(o => o.ink.some(q => { const v = q.map(r => at(o, r)); return v.some(([ax, ay], i) => { const [bx, by] = v[i + 1] || [ax, ay], dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(x - ax - t * dx, y - ay - t * dy) * view.s < 5; }); }));
const dotting = p => dotsLetter(p) && (pending.length || (performance.now() - lastUp < DOT_MS && !onInk(p)) || (selected === null && !items.some(o => has(boxOf(o), p))));
const onGrip = e => { const g = $('grip'); if (!g || e.target === g) return !!g; const r = g.getBoundingClientRect(); return e.pointerType === 'touch' && Math.hypot(e.clientX - r.x - 7, e.clientY - r.y - 7) < 22; };   // fingers get a bigger target
function grabs(e) {
  const o = tool === 'draw' && !pending.length && find(selected); if (!o) return false; if (onGrip(e)) return true; const b = onScreen(o), [x, y] = spot(e), out = Math.max(b.x - 8 - x, x - b.x - b.w - 8, b.y - 8 - y, y - b.y - b.h - 8);
  return Math.abs(out) <= (e.pointerType === 'touch' ? 16 : 6) || idAt(e) === o.id || (out < 0 && (o.kind === 'text' || o.name === 'Handwriting'));
}
function dotsLetter([x, y]) {
  const within = pts => { const b = bbox([pts]), m = TAP / view.s; return b.w > m * 2 && b.h > m * 2 && x > b.x + m && x < b.x1 - m && y > b.y + m && y < b.y1 - m; };
  if (pending.some(q => within(q.pts)) || items.some(o => !isWire(o) && o.ink.some(q => within(q.map(v => at(o, v)))))) return false;   // inside a stroke: a click on the drawing, not a dot
  const near = b => { const h = Math.max(b.h, 14 / view.s); return b.size < 160 / view.s && x > b.x - h * 0.35 && x < b.x1 + h * 0.6 && y > b.y - h * 0.7 && y < b.y1 + h * 0.6; };
  return pending.some(q => near(bbox([q.pts]))) || items.some(o => ((o.kind === 'text' && o.raw) || o.name === 'Handwriting' || (o.name === 'Line' && !o.link?.some(Boolean))) && (() => { const b = boxOf(o); return b.h < 160 / view.s && near({ ...b, x1: b.x + b.w, y1: b.y + b.h, size: o.kind === 'text' ? b.h : Math.max(b.w, b.h) }); })());
}
board.addEventListener('pointerdown', e => {
  if (e.button || live || drag) return; closeEdit(true); halt(); try { board.setPointerCapture(e.pointerId); } catch {} const p = pos(e), grab = grabs(e);
  if (tool === 'draw' && !grab) { hideChips(); clearTimeout(timer); live = { id: e.pointerId, pts: [p], color, path: el('path', { class: 'ink', 'vector-effect': 'non-scaling-stroke', style: `stroke:var(--c${color});visibility:hidden`, d: line([p]) }, wet) }; return; }
  if (tool === 'erase') { const id = idAt(e); drag = id === null || doomed().has(id) ? { start: p, tap: pickAt(e, p) } : { rub: true }; if (drag.rub) rub(e); return; }
  if (onGrip(e)) { const o = find(selected); drag = { o, b: boxOf(o), p, size: true, from: items, ids: cargo(o) }; hideChips(); return; }
  const o = find(selected); hideChips(); drag = { o, p, from: items, ids: cargo(o) };
});
board.addEventListener('pointermove', e => {
  const p = pos(e);
  if (live && e.pointerId === live.id) { for (const q of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) { const v = pos(q), l = live.pts.at(-1); if (Math.hypot(v[0] - l[0], v[1] - l[1]) > 1.5 / view.s) live.pts.push(v); } live.path.setAttribute('d', line(live.pts)); if (!live.seen && !tiny(live.pts)) { live.seen = true; if (selected !== null) { selected = null; drawOver(); } live.path.style.visibility = ''; $('hint').hidden = true; } return; }
  if (timer && pending.length && performance.now() - lastUp < WAIT_MAX - 350) {       // still hovering over the sketch: more is probably coming
    const b = bbox(pending.map(q => q.pts)), m = Math.max(20 / view.s, b.size * 0.3); if (p[0] > b.x - m && p[0] < b.x1 + m && p[1] > b.y - m && p[1] < b.y1 + m && performance.now() - lastUp > WAIT - 350) { clearTimeout(timer); timer = setTimeout(settle, 350); }
  }
  if (!drag) { board.classList.toggle('grab', selected !== null && !e.buttons && grabs(e)); return; } if (drag.start) return boxErase(p); if (drag.rub) return rub(e); const { o, ids, from } = drag, dx = p[0] - drag.p[0], dy = p[1] - drag.p[1]; if (!drag.on && Math.hypot(dx, dy) * view.s < 3) return; drag.on = true; hideChips(); let s = 1; const b = drag.b;
  if (drag.size) s = Math.max(12 / Math.max(b.w, b.h, 1), Math.max((b.w + dx) / Math.max(b.w, 30), (b.h + dy) / Math.max(b.h, 30))); if (o.kind === 'text' && plan().slot.has(o.id) && !drag.free) { drag.free = true; }
  items = from.map(q => { if (!ids.has(q.id)) return q; if (drag.size) return { ...q, k: q.kind === 'text' && !q.raw && q !== o ? q.k : q.k * s, dx: b.x + (q.dx - b.x) * s + (q.kind === 'text' && !q.raw && q !== o ? q.x * (s - 1) * q.k : 0), dy: b.y + (q.dy - b.y) * s + (q.kind === 'text' && !q.raw && q !== o ? q.y * (s - 1) * q.k : 0) }; const w = isWire(q) && q === o && q.link ? (drag.wire ??= (() => { const now = items; items = from; const f = freeze(q); items = now; return f; })()) : q; return { ...w, dx: w.dx + dx, dy: w.dy + dy }; }); items = follow(items, ids); render();
});
function up(e) {
  if (live && e.pointerId === live.id) {
    if (tiny(live.pts)) { taps = [...taps.slice(-1), live]; const c = live.pts[0]; if (!dotting(c)) { live.path.remove(); live = null; if (pending.length) arm(); else { if (e.type === 'pointerup') pick(pickAt(e, c)); later(); } return; } } else taps = [];
    live.path.style.visibility = ''; $('hint').hidden = true; pending.push(live); live = null; lastUp = performance.now(); $('undo').disabled = false; arm(); return; }
  const d = drag; drag = null; if (d?.start) return endBox(d, e.type === 'pointerup'); if (d && tool === 'draw') { if (d.on) taps = []; else { taps = [...taps.slice(-1), { path: { remove() {} } }]; pick(d.o.id); } }
  if (d?.on && d.from) { const now = items.map(o => o.id === d.o.id && isWire(o) ? link(o, items) : o.on && d.ids.has(o.id) ? { ...o, on: null } : o); items = d.from; commit(now); showChips(d.o.id); } else if (d?.cut) later();
}
board.addEventListener('pointerup', up); board.addEventListener('pointercancel', up);
// A quick double-click types: on a label it edits it, in a shape it labels it, anywhere else it adds text.
board.addEventListener('dblclick', e => {
  if (tool === 'erase' || live || e.metaKey || e.ctrlKey) return; const p = pos(e);
  if (tool === 'draw') {   // the two clicks left dots; if they were real strokes, this was drawing
    if (taps.length < 2) return;
    for (const t of taps) { t.path.remove(); pending = pending.filter(q => q !== t); } taps = []; if (pending.length) settle(); else { clearTimeout(timer); timer = 0; }
  } e.preventDefault(); openEdit(textAt(p) || typed(p));
});

// ---------- laser pointer ----------
// Circling or shaking the mouse with no button down turns the cursor into a glowing pointer. It goes away when the mouse rests or draws.
const laser = $('laser'), glow = laser.getContext('2d'), TRAIL = 850, LASER_REST = 1500; let path = [], trail = [], beam = 0, lastMove = 0, still = null;
function waving(now) {
  path = path.filter(q => now - q[2] < 1600); const recent = path.filter(q => now - q[2] < 1100); let turn = 0, dir = 0, flips = 0, x0 = recent[0]?.[0] ?? 0, tall = [Infinity, -Infinity], prev = null;
  for (const q of recent) {   // left and right: each sweep at least 45 px, and mostly level
    tall = [Math.min(tall[0], q[1]), Math.max(tall[1], q[1])]; if (!dir) { if (Math.abs(q[0] - x0) > 45) { dir = Math.sign(q[0] - x0); x0 = q[0]; } continue; }
    if ((q[0] - x0) * dir > 0) x0 = q[0]; else if ((x0 - q[0]) * dir > 45) { flips++; dir = -dir; x0 = q[0]; }
  }
  if (flips >= 3 && tall[1] - tall[0] < 140) return true;
  let a = path[0]; for (const q of path) { if (!a || Math.hypot(q[0] - a[0], q[1] - a[1]) < 7) continue; const g = Math.atan2(q[1] - a[1], q[0] - a[0]); if (prev !== null) { let d = g - prev; d = Math.atan2(Math.sin(d), Math.cos(d)); if (Math.abs(d) < 2.2) turn += d; } prev = g; a = q; }
  const b = path.length ? bbox([path]) : null; return !!b && Math.abs(turn) > Math.PI * 3.4 && Math.min(b.w, b.h) > 28 && b.size < 500;   // about one and three quarter turns the same way
}
function laserOff() { path = []; if (!laser.classList.contains('on')) return; laser.classList.remove('on'); board.classList.remove('lasing'); }
function laserMove(e) {
  if (e.pointerType === 'touch') return; const now = performance.now(), c = spot(e); if (e.buttons || live || drag || pan || e.metaKey || e.ctrlKey || !edit.hidden) return laserOff();
  const on = laser.classList.contains('on'); if (!still || Math.hypot(c[0] - still[0], c[1] - still[1]) > 4) { still = c; lastMove = now; } path.push([c[0], c[1], now]);
  if (!on && waving(now)) { laser.classList.add('on'); board.classList.add('lasing'); trail = path.filter(q => now - q[2] < 250); path = []; if (!beam) beam = requestAnimationFrame(shine); }
  else if (on) { path = []; trail.push([c[0], c[1], now]); }
}
function shine(now) {
  const W = board.clientWidth, H = board.clientHeight, r = devicePixelRatio || 1, on = laser.classList.contains('on'); if (laser.width !== Math.round(W * r) || laser.height !== Math.round(H * r)) { laser.width = Math.round(W * r); laser.height = Math.round(H * r); }
  glow.setTransform(r, 0, 0, r, 0, 0); glow.clearRect(0, 0, W, H); if (on && now - lastMove > LASER_REST) laserOff(); trail = trail.filter(q => now - q[2] < TRAIL); glow.lineCap = 'round';
  for (const [wide, tint] of [[15, '255,45,60,.16'], [8, '255,45,60,.34'], [3.5, '255,70,80,1']]) for (let i = 1; i < trail.length; i++) { const f = 1 - (now - trail[i][2]) / TRAIL, [rgb, al] = [tint.slice(0, tint.lastIndexOf(',')), +tint.slice(tint.lastIndexOf(',') + 1)]; glow.strokeStyle = `rgba(${rgb},${(al * f).toFixed(3)})`; glow.lineWidth = wide * (0.35 + 0.65 * f); glow.lineCap = wide > 4 ? 'butt' : 'round'; glow.beginPath(); glow.moveTo(trail[i - 1][0], trail[i - 1][1]); glow.lineTo(trail[i][0], trail[i][1]); glow.stroke(); }
  if (laser.classList.contains('on') && still) { const [x, y] = trail.at(-1) || still, g = glow.createRadialGradient(x, y, 0, x, y, 18); g.addColorStop(0, 'rgba(255,45,60,.75)'); g.addColorStop(0.35, 'rgba(255,45,60,.35)'); g.addColorStop(1, 'rgba(255,45,60,0)'); glow.fillStyle = g; glow.beginPath(); glow.arc(x, y, 18, 0, 7); glow.fill(); glow.fillStyle = '#ff2d3c'; glow.beginPath(); glow.arc(x, y, 5.5, 0, 7); glow.fill(); glow.fillStyle = '#fff'; glow.beginPath(); glow.arc(x, y, 2, 0, 7); glow.fill(); }
  beam = laser.classList.contains('on') || trail.length ? requestAnimationFrame(shine) : 0;
}
board.addEventListener('pointermove', laserMove, true); board.addEventListener('pointerdown', laserOff, true); board.addEventListener('pointerup', () => { path = []; }, true); board.addEventListener('pointerleave', laserOff);

// ---------- buttons and keys ----------
function setTool(t) { settle(); unmark(); tool = t; board.dataset.tool = t; selected = null; drawOver(); if (t !== 'draw') hideChips(); paint(); }
function paint() {
  const dark = document.documentElement.dataset.board === 'dark'; document.querySelectorAll('.pen').forEach((b, i) => { b.setAttribute('aria-pressed', tool === 'draw' && i === color); const n = i || !dark ? COLORS[i] : 'White'; const key = i || !dark ? KEYS[i] : 'W'; b.title = `${n} marker (${key})`; b.setAttribute('aria-label', n + ' marker'); b.setAttribute('aria-keyshortcuts', key); b.querySelector('kbd').textContent = key; });
  $('erase').setAttribute('aria-pressed', tool === 'erase'); $('dark').setAttribute('aria-pressed', dark); $('dark').querySelector('span').textContent = dark ? 'Light' : 'Dark';
}
// A whiteboard eraser lying in the tray: curved plastic back with scooped sides, felt below with marker dust in it.
const ERASER = '<svg viewBox="0 0 100 60" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="eb" x1="0" x2="1"><stop offset="0" stop-color="#000" stop-opacity=".16"/><stop offset=".22" stop-color="#000" stop-opacity="0"/><stop offset=".72" stop-color="#fff" stop-opacity=".5"/><stop offset="1" stop-color="#000" stop-opacity=".1"/></linearGradient></defs><path d="M6 40H94L93 54Q92.5 57 89 57.2Q50 59 11 57.2Q7.5 57 7 54Z" fill="#26211f"/><path d="M33.9 53.4l-0.1 -0.6M41.9 54.9l0.7 0.4M51.7 50.7l0.7 0.5M29.3 50.1l1.1 0.4M12.8 52.7l-0.5 0.0M61.1 51.3l-0.8 -0.1M67.1 50.1l0.2 0.5M36.1 49.3l-0.1 -0.6M36.2 48.1l-1.1 -0.5M18.3 48.5l0.6 0.1M58.7 52.1l0.2 -0.2M19.0 52.0l0.7 -0.1M48.2 49.8l-0.2 -0.6M11.6 49.9l-0.6 -0.4M43.2 50.0l-0.4 0.5M84.6 48.1l0.9 -0.5" stroke="var(--c1)" stroke-width="1.3" stroke-linecap="round" opacity=".85"/><path d="M26.6 55.0l0.8 0.4M24.9 50.3l0.3 0.3M16.1 52.5l0.4 0.0M77.9 48.1l-0.5 0.3M78.5 51.8l-0.2 0.1M46.0 49.7l-0.6 0.4M66.5 49.1l0.4 -0.6M35.3 52.2l1.0 -0.6M10.5 50.2l1.1 0.4M79.6 54.5l0.4 -0.6M24.7 51.3l-0.9 -0.2M90.8 52.3l-0.1 -0.4M45.4 52.9l-0.2 -0.4M55.4 55.4l-0.2 0.6M26.3 54.6l1.0 0.6M33.3 51.5l1.0 -0.3M52.3 52.9l0.4 -0.3M87.4 48.6l1.1 0.6M63.7 48.5l-0.8 0.2M47.7 51.0l-0.3 0.4M81.0 52.1l0.9 -0.4M45.1 48.6l0.5 -0.5M79.9 52.6l-0.9 -0.2M83.2 50.2l-0.4 -0.6M46.2 49.5l1.1 -0.2M79.1 51.0l-1.0 0.6" stroke="var(--c4)" stroke-width="1.3" stroke-linecap="round" opacity=".85"/><path d="M15.8 55.2l-0.5 0.2M80.4 53.4l-1.1 -0.2M24.7 51.0l0.3 0.4M58.9 54.1l0.1 0.4" stroke="var(--c2)" stroke-width="1.3" stroke-linecap="round" opacity=".85"/><path d="M8 4Q50 0 92 4Q95 4.3 96 7Q101 25 96 43Q95 45.7 92 46Q50 50 8 46Q5 45.7 4 43Q-1 25 4 7Q5 4.3 8 4Z" fill="var(--body)" stroke="var(--edge)" stroke-width=".8"/><path d="M8 4Q50 0 92 4Q95 4.3 96 7Q101 25 96 43Q95 45.7 92 46Q50 50 8 46Q5 45.7 4 43Q-1 25 4 7Q5 4.3 8 4Z" fill="url(#eb)"/><path d="M6.5 4.3Q50 0 93.5 4.3Q50 22 6.5 4.3Z" fill="var(--scoop)"/><path d="M6.5 45.7Q50 50 93.5 45.7Q50 29 6.5 45.7Z" fill="var(--scoop)" opacity=".8"/></svg>';
$('tray').innerHTML = COLORS.map((n, i) => `<button class="pen" id="pen${i}" style="--c:var(--c${i})"><i></i><kbd></kbd></button>`).join('') + '<span class="bar"></span><button class="eraser" id="erase" title="Eraser (E)" aria-label="Eraser" aria-keyshortcuts="E">' + ERASER + '<kbd>E</kbd></button>';
function usePen(i) { const o = find(selected); if (o && o.color !== i) { const ids = owned(o.id); commit(items.map(q => ids.has(q.id) ? { ...q, color: i } : q)); hideChips(); return; } settle(); color = i; setTool('draw'); hideChips(); }
COLORS.forEach((_, i) => { $('pen' + i).onclick = () => usePen(i); }); $('erase').onclick = () => setTool(tool === 'erase' ? 'draw' : 'erase');
const setDark = on => { document.documentElement.dataset.board = on ? 'dark' : 'light'; try { localStorage.setItem('board-theme', on ? 'dark' : 'light'); } catch {} paint(); }, flip = () => setDark(document.documentElement.dataset.board !== 'dark'); $('dark').onclick = flip;
$('bin').onclick = eraseMarks;
$('fit').onclick = () => { if (!autoFit) return refit(); autoFit = false; $('fit').setAttribute('aria-pressed', false); halt(); look(view); };
$('fit').title = `Fit everything on screen (${MOD}0). Zoom at the cursor: ${MOD}+ and ${MOD}−, or ${MAC ? '⌘' : 'Ctrl'} and scroll. Move around: scroll, or ${MAC ? '⌘' : 'Ctrl'} and drag.`; const REDO = MAC ? '⇧⌘Z' : 'Ctrl+Y'; for (const [id, name, key] of [['undo', 'Undo', MOD + 'Z'], ['redo', 'Redo', REDO]]) { $(id).title = `${name} (${key})`; $(id).setAttribute('aria-label', name); $(id).querySelector('kbd').textContent = key; }
// The manual: every mouse move and shortcut in one place.
const manual = $('manual'), HOLD = MAC ? '⌘' : 'Ctrl', guide = [[
  ['Draw and type', [['Drag', 'Draw. Shapes tidy up when you pause; handwriting stays as written'], ['Double-click', 'Type a label, or edit typed text'], ['Click a suggestion', 'Change what the drawing becomes'], ['Circle or shake', 'Laser pointer. Move the mouse without pressing a button']]],
  ['Change a drawing', [['Click it', 'Select it'], ['Drag its frame', 'Move it. Dragging its outline works too'], ['Drag its corner', 'Resize it'], ['Pick a pen', 'Recolor what is selected'], ['Click empty space', 'Deselect']]],
  ['Look around', [[`${HOLD} + scroll`, 'Zoom at the cursor'], ['Scroll', 'Move around the board'], [`${HOLD} + drag`, 'Move around the board'], ['Click Auto-fit', 'Turn automatic zoom on or off']]]
], [
  ['Shortcuts', [[['B', 'R', 'U', 'G', 'O'], 'Black, red, blue, green or orange pen'], [['W'], 'White pen, on the dark board'], [['E'], 'Eraser'], [['D'], 'Dark or light board']]],
  ['Edit', [[[MOD + 'Z'], 'Undo'], [[REDO], 'Redo'], [['Delete'], 'Remove what is selected'], [['Esc'], 'Deselect, or cancel typing'], [['Enter'], 'Finish typing'], [['Tab'], 'Next cell in a grid, table or queue'], [[MAC ? '⇧Tab' : 'Shift+Tab'], 'Previous cell']]],
  ['View', [[MAC ? ['⌘+', '⌘−'] : ['Ctrl +', 'Ctrl −'], 'Zoom in or out'], [[MOD + '0'], 'Fit everything on screen'], [['?'], 'Open or close this manual']]],
  ['Eraser', [['Drag on a drawing', 'Rub it out'], ['Drag from empty space', 'Box several to mark them'], [`${HOLD} + click`, 'Mark or unmark one'], [['Delete'], 'Erase everything marked']]]
]];
manual.querySelector('.cols').innerHTML = guide.map(col => '<div>' + col.map(([h, rows]) => `<h3>${h}</h3><dl>` + rows.map(([k, v]) => `<div><dt>${Array.isArray(k) ? k.map(q => `<kbd>${q}</kbd>`).join('') : k}</dt><dd>${v}</dd></div>`).join('') + '</dl>').join('') + '</div>').join('');
const openManual = () => { if (live || drag) return; settle(); closeEdit(true); hideChips(); laserOff(); manual.showModal(); }; $('help').onclick = openManual; $('shut').onclick = () => manual.close(); manual.onclick = e => { if (e.target === manual) manual.close(); };
// The demo plays over the board. YouTube is contacted only once someone asks for it, and closing stops it. claude.ai allows no players, so there it stays a link.
$('start').onclick = () => { fresh = true; $('hint').classList.add('started'); render(); };
const film = $('film'), demo = document.querySelector('.demo');
demo.onclick = e => {
  if (window.claude || e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); laserOff();
  const f = document.createElement('iframe'); f.src = `https://www.youtube-nocookie.com/embed/${demo.href.split('/').pop()}?autoplay=1&rel=0&playsinline=1`; f.title = 'SystemScribble demo'; f.allow = 'autoplay; encrypted-media; fullscreen; picture-in-picture'; f.allowFullscreen = true; f.referrerPolicy = 'strict-origin-when-cross-origin';
  film.querySelector('.screen').replaceChildren(f); film.showModal();
};
film.onclose = () => film.querySelector('.screen').replaceChildren(); $('filmShut').onclick = () => film.close(); film.onclick = e => { if (e.target === film) film.close(); };
const step = (from, to) => { if (!from.length) return; halt(); to.push(items); items = from.pop(); selected = null; marks = new Set(); hideChips(); render(); later(); };
const undo = () => { if (pending.length) { pending.pop(); wet.lastChild?.remove(); if (pending.length) arm(); else { clearTimeout(timer); timer = 0; render(); } } else step(past, future); };
$('undo').onclick = undo; $('redo').onclick = () => step(future, past); $('clear').onclick = () => { settle(); hideChips(); selected = null; marks = new Set(); if (items.length) commit([]); };
addEventListener('keydown', e => {
  if (drag?.start) { if (e.key === 'Escape') { endBox(drag, false); drag = null; } return; } if (live || e.target === edit) return; if (film.open || tips.open) return; if (manual.open) { if (e.key === '?') manual.close(); return; } if (e.key === '?') { e.preventDefault(); return openManual(); } const k = e.key.toLowerCase();
  if (e.metaKey || e.ctrlKey) { if (k === 'z') { e.preventDefault(); e.shiftKey ? step(future, past) : undo(); } else if (k === 'y') { e.preventDefault(); step(future, past); } return; }
  if (e.altKey) return; if (k in KEY_PEN) usePen(KEY_PEN[k]); else if (k === 'e') setTool('erase'); else if (k === 'd') { if (!e.repeat) flip(); }
  else if ((k === 'delete' || k === 'backspace') && marks.size) { e.preventDefault(); eraseMarks(); }
  else if (k === 'escape') { laserOff(); unmark(); selected = null; hideChips(); drawOver(); } else if ((k === 'delete' || k === 'backspace') && find(selected)) { const gone = owned(selected); selected = null; hideChips(); commit(without(gone)); }
});
const watch = new ResizeObserver(() => { placeChips(); later(200); }); watch.observe(board);

// ---------- save as PNG ----------
// The site's name goes in the bottom margin, clear of the drawing, and grows with it so it stays readable.
const SITE = 'systemscribble.com';
function picture() {
  const bs = items.map(boxOf), x0 = Math.min(...bs.map(f => f.x)) - 40, y0 = Math.min(...bs.map(f => f.y)) - 40, w = Math.max(...bs.map(f => f.x1)) + 40 - x0, fs = Math.min(Math.max(14, w * .015), (w - 24) / 10), h = Math.max(...bs.map(f => f.y1)) + 40 - y0 + Math.max(0, fs - 14) * 1.6, s = Math.min(2, 6000 / Math.max(w, h)), css = getComputedStyle(document.documentElement);
  const c = document.createElement('canvas'), g = c.getContext('2d'), ink = i => css.getPropertyValue(i ? '--c' + i : '--ink').trim(), sw = 4 / Math.sqrt(view.s); c.width = w * s; c.height = h * s; g.fillStyle = css.getPropertyValue('--board').trim(); g.fillRect(0, 0, c.width, c.height); g.lineCap = g.lineJoin = 'round';
  for (const o of items) {
    const l = looks(o); g.fillStyle = g.strokeStyle = ink(o.color); if (l.text) { g.setTransform(s, 0, 0, s, -x0 * s, -y0 * s); g.textAlign = 'center'; g.font = `600 ${l.text.size}px Figtree, system-ui, sans-serif`; l.text.lines.forEach((t, i) => g.fillText(t, l.text.cx, l.text.base[i])); continue; }
    const [dx, dy, k] = l.tf; g.setTransform(s * k, 0, 0, s * k, (dx - x0) * s, (dy - y0) * s); if (l.tint) { g.globalAlpha = 0.14; g.fill(new Path2D(l.tint)); g.globalAlpha = 1; } g.lineWidth = sw / k; g.setLineDash(l.dash ? [sw * 2.4, sw * 2.2] : []); g.stroke(new Path2D(l.d)); g.setLineDash([]); if (l.heads) g.stroke(new Path2D(l.heads));
  }
  g.setTransform(s, 0, 0, s, 0, 0); g.globalAlpha = .55; g.fillStyle = ink(0); g.textAlign = 'right'; g.font = `600 ${fs}px Figtree, system-ui, sans-serif`; g.fillText(SITE, w - Math.max(14, fs * .6), h - Math.max(13, fs * .6)); g.globalAlpha = 1;
  return new Promise(r => c.toBlob(r, 'image/png'));
}
// The tip jar. The note after saving waits for a third save, shows at most every three weeks, and never again once someone has gone to tip.
const tips = $('tips'), thanks = $('thanks'), TIP_REST = 21 * 864e5;
const openTips = () => { if (live || drag) return; settle(); closeEdit(true); hideChips(); laserOff(); thanks.hidden = true; tips.showModal(); };
$('tip').onclick = $('thanksTip').onclick = openTips; $('tipShut').onclick = () => tips.close(); tips.onclick = e => { if (e.target === tips) tips.close(); };
const tipLog = add => { try { const t = { saves: 0, last: 0, done: false, ...JSON.parse(localStorage.getItem('tip-note')), ...add }; localStorage.setItem('tip-note', JSON.stringify(t)); return t; } catch { return null; } };
// GitHub refuses to be embedded, so it opens in a small window over the board. If that is blocked, or on a phone, the link opens a tab as usual.
let payWin = null; const openPay = url => {
  if (payWin && !payWin.closed) { payWin.focus(); return true; }
  const w = Math.min(560, screen.availWidth), h = Math.min(780, screen.availHeight - 40), x = Math.round(screenX + (outerWidth - w) / 2), y = Math.round(screenY + Math.max(0, (outerHeight - h) / 2));
  try { payWin = window.open(url, 'tip-window', `popup,width=${w},height=${h},left=${x},top=${y}`); if (payWin) payWin.opener = null; } catch { /* the window is open; only the link back to the board could not be cut */ }
  return !!payWin;
};
for (const a of document.querySelectorAll('a[href*="/sponsors/"]')) a.addEventListener('click', e => {
  tipLog({ done: true }); tips.close();
  if (e.metaKey || e.ctrlKey || e.shiftKey || innerWidth < 700 || matchMedia('(pointer: coarse)').matches) return;
  if (openPay(a.href)) e.preventDefault();
});
let thankT; const fadeThanks = () => { thanks.classList.add('bye'); thankT = setTimeout(() => { thanks.hidden = true; }, 800); };
const thank = () => {
  const t = tipLog(); if (!t) return; tipLog({ saves: t.saves + 1 }); if (t.done || t.saves < 2 || Date.now() - t.last < TIP_REST) return;
  tipLog({ last: Date.now() }); clearTimeout(thankT); thanks.hidden = false; thanks.classList.remove('bye'); thankT = setTimeout(fadeThanks, 8000);
};
thanks.onpointerenter = () => { clearTimeout(thankT); thanks.classList.remove('bye'); }; thanks.onpointerleave = () => { thankT = setTimeout(fadeThanks, 3000); }; $('thanksShut').onclick = () => { clearTimeout(thankT); thanks.hidden = true; };
// claude.ai blocks normal downloads, so there the picture goes through its own; anywhere else the browser saves it.
(async () => {
  const use = window.claude?.use, dl = use ? await Promise.resolve(use.call(window.claude, 'downloads')).catch(() => null) : null; if (use && !dl) return;
  const keep = (name, blob) => { const a = document.createElement('a'), url = URL.createObjectURL(blob); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 10000); };
  $('save').hidden = false; $('save').onclick = async () => { settle(); closeEdit(true); const name = 'systemscribble.png'; try { const data = await picture(); if (dl) await dl.save({ filename: name, data }); else keep(name, data); thank(); } catch {} };
})();
let theme = null; try { theme = localStorage.getItem('board-theme'); } catch {} document.documentElement.dataset.board = theme === 'dark' ? 'dark' : 'light';
look(view); paint(); render();
}
