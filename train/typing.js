// Browser check: typing on a fresh drawing must never remove or change that drawing.
import * as D from './drive.js';
const $ = i => document.getElementById(i), B = $('board'), W = $('world');
export async function click(x, y) { D.stroke([[x, y], [x, y]]); }
export async function dbl(x, y, text, gap = 90) {
  const m = W.getScreenCTM(), X = m.a * x + m.e, Y = m.d * y + m.f; click(x, y); await D.wait(gap); click(x, y);
  (document.elementFromPoint(X, Y)?.closest('#board') ? document.elementFromPoint(X, Y) : B).dispatchEvent(new MouseEvent('dblclick', { clientX: X, clientY: Y, bubbles: true, cancelable: true }));
  if ($('edit').hidden) return false; $('edit').value = text; $('edit').dispatchEvent(new Event('input', { bubbles: true })); $('edit').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); return true;
}
// draws each sketch, waits, types in its middle, and lists the ones whose drawing is gone or whose text is missing
export async function sweep(cases, delays) {
  const bad = []; let n = 0;
  for (const [name, w, h] of cases) for (const d of delays) {
    $('clear').click(); D.put(name, 300, 250, w, h); await D.wait(d); const ok = await dbl(300 + w / 2, 250 + h / 2, 'cache'); await D.wait(60); n++;
    const objs = [...document.querySelectorAll('.obj')], text = objs.filter(g => g.querySelector('text')).length, drawn = objs.length - text;
    if (!ok || text !== 1 || drawn < 1) bad.push(`${name} ${w}x${h} after ${d}ms: drawings ${drawn}, texts ${text} (${$('live').textContent})`);
  } $('clear').click(); return `${n} tries, ${bad.length} bad\n` + bad.join('\n');
}
