// node train/test.js [symbols|shapes|words] -> how often fresh distorted samples are read correctly.
// The three parts are independent, so they can run at the same time.
import fs from 'node:fs'; import path from 'node:path'; import { draw, sample, classes } from './train.js';
const h = import.meta.dirname, load = f => (0, eval)(fs.readFileSync(path.join(h, '..', f), 'utf8')); load('model.js'); load('recognizer.js');
const { Recog } = globalThis, SHOW = process.env.SHOW, scale = s => { const k = 1.3; return s.map(t => t.map(([x, y]) => [x * k + 400, y * k + 300])); };
const part = process.argv[2], on = p => !part || part === p;
if (on('symbols')) {
let ok = 0, n = 0, inTop = 0; const bad = {};
for (const c of classes) { let r = 0; for (let i = 0; i < 300; i++) { const a = Recog.classify(c === 'none' ? sample(c) : draw(c)); n++; if (a[0].c === c) { ok++; r++; } else { const k = c + '→' + a[0].c; bad[k] = (bad[k] || 0) + 1; } if (a.slice(0, 3).some(q => q.c === c)) inTop++; } if (r < 279) console.log('  weak', c, (r / 3).toFixed(0) + '%'); }
console.log('symbol accuracy', (ok / n * 100).toFixed(1) + '%', 'in top 3', (inTop / n * 100).toFixed(1) + '%'); console.log(Object.entries(bad).sort((a, b) => b[1] - a[1]).slice(0, 14).map(q => q.join(' ')).join(', '));
}
if (on('shapes')) for (const c of Object.keys(Recog.SHAPES)) { let hit = 0, kinds = {}; for (let i = 0; i < 300; i++) { const r = Recog.read(scale(draw(c)), 'auto'), q = r.length > 1 ? 'split' : r[0].type !== 'symbol' ? r[0].type : r[0].read[0].kind === 'ink' ? 'ink' : r[0].read[0].name || r[0].read[0].c; kinds[q] = (kinds[q] || 0) + 1; } console.log(c.padEnd(9), Object.entries(kinds).sort((a, b) => b[1] - a[1]).slice(0, 5).map(q => q[0] + ' ' + (q[1] / 3).toFixed(0) + '%').join(', ')); }
if (on('words')) {
let w = 0, W = 0; const miss = [];
for (const word of ['HELLO', 'TEAM', 'PLAN', 'CAT', 'IDEA', 'NEXT', '2024', '315', 'HOME', 'SALES', 'DOG', 'YES', 'WORK', 'hat', 'dad', 'METRICS', 'GATEWAY', 'SERVICE']) for (let i = 0; i < 40; i++) { let x = 100; const st = [];
  for (const ch of word) { const c = classes.includes(ch) ? ch : ch === '0' ? 'O' : ch.toUpperCase(), s = draw(c, 0.8), f = s.flat(), l = Math.min(...f.map(p => p[0])), r = Math.max(...f.map(p => p[0])); const low = c === 'a' ? 0.7 : 1; s.forEach(t => st.push(t.map(p => [(p[0] - l) * 0.8 * low + x, p[1] * 0.8 * low + 300 + (1 - low) * 40]))); x += (r - l) * 0.8 * low + 14; }
  const r = Recog.read(st), got = r.length === 1 && r[0].type === 'word' ? Recog.spell(r[0].chars).text.join('') : r.map(q => q.type + (q.read?.[0]?.c || '')).join('+'); W++; if (got === word) w++; else miss.push(word + '→' + got); }
console.log('whole words', w + '/' + W, miss.filter((_, i) => i % 9 === 0).join('  '));
}
if (on('diagrams')) {   // whole diagrams drawn without a pause
  const put = (c, x, y, w, h) => draw(c, 0.8 * Math.sqrt(Math.min(w, h) / Math.max(w, h))).map(t => t.map(p => [x + (p[0] + 50) / 100 * w, y + (p[1] + 50) / 100 * h])), J = () => (Math.random() - 0.5) * 6;
  const seg = (a, b, c, d) => { const o = []; for (let i = 0; i <= 25; i++) o.push([a + (c - a) * i / 25 + J() / 5, b + (d - b) * i / 25 + J() / 5]); return o; }, arrow = (a, b, c, d) => { const t = Math.atan2(d - b, c - a), h = s => [c - 20 * Math.cos(t + s), d - 20 * Math.sin(t + s)]; return [seg(a, b, c, d), [...seg(...h(.5), c, d), ...seg(c, d, ...h(-.5))]]; };
  const cases = { 'Rectangle Arrow Database': () => [...put('rect', 0, 0, 160, 90), ...arrow(168, 45, 290, 47), ...put('database', 300, -20, 100, 130)],
    'Person Arrow Rectangle': () => [...put('person', 0, 0, 70, 120), ...arrow(85, 60, 200, 60), ...put('rect', 212, 10, 150, 100)],
    'Queue': () => [...put('rect', 0, 0, 260, 70), seg(52 + J(), 2, 52 + J(), 68), seg(104 + J(), 4, 104 + J(), 70), seg(156 + J(), 0, 156 + J(), 66), seg(208 + J(), 0, 208 + J(), 69)],
    'Table': () => [...put('rect', 0, 0, 150, 180), seg(2, 40 + J(), 148, 40 + J()), seg(2, 85 + J(), 147, 85 + J()), seg(0, 130 + J(), 150, 130 + J())],
    'Queue Arrow Rectangle': () => [...put('rect', 0, 0, 220, 70), seg(55, 2, 56, 68), seg(110, 0, 108, 70), seg(165, 3, 166, 67), ...arrow(226, 35, 330, 37), ...put('rect', 338, -10, 140, 90)] };
  for (const [want, make] of Object.entries(cases)) { let ok = 0; const bad = {}; for (let i = 0; i < 100; i++) { const got = Recog.read(make()).map(q => q.type === 'cells' ? (q.v && !q.h ? 'Queue' : 'Table') : q.type === 'word' ? 'word' : q.read[0]?.name || q.read[0]?.c || q.read[0]?.kind).join(' ').replace(/Square/g, 'Rectangle'); if (got === want) ok++; else bad[got] = (bad[got] || 0) + 1; } console.log(want.padEnd(26), ok + '%', Object.entries(bad).sort((a, b) => b[1] - a[1]).slice(0, 4).map(q => q.join(' ×')).join('; ')); }
}
