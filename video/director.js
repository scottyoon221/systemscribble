// Plays the demo on the real app. Time comes from the recorder's clock, so every frame is exact.
const $ = i => document.getElementById(i), F = $('app').contentWindow, D = () => F.document, A = i => D().getElementById(i), TOP = 92;
const wait = ms => new Promise(r => setTimeout(r, ms)), frame = () => new Promise(r => requestAnimationFrame(r)), ease = k => k < .5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2;
let seed = 11; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647 - .5;
let cx = 900, cy = 400, down = false;                                   // cursor, in the app's own pixels
const scr = (x, y) => { const m = A('world').getScreenCTM(); return [m.a * x + m.e, m.d * y + m.f]; };
const show = () => { $('cur').style.transform = `translate(${cx - 5}px,${cy + TOP - 3}px)`; };
const fire = (t, el) => { const hit = D().elementFromPoint(cx, cy); (el || (t === 'pointermove' && down ? A('board') : hit) || A('board')).dispatchEvent(new F.PointerEvent(t, { clientX: cx, clientY: cy, pointerId: 1, pointerType: 'mouse', isPrimary: true, button: t === 'pointermove' ? -1 : 0, buttons: down ? 1 : 0, bubbles: true, cancelable: true })); };
const goTo = async (x, y, ms = 450) => { const a = cx, b = cy, t0 = performance.now(); for (;;) { await frame(); const k = Math.min(1, (performance.now() - t0) / ms), e = ease(k); cx = a + (x - a) * e; cy = b + (y - b) * e + Math.sin(k * Math.PI) * -6; show(); if (k >= 1) break; } };
const over = async (x, y, ms) => goTo(...scr(x, y), ms);
// smooth curve through the points, with a hand's wobble
const curve = p => { const o = []; for (let i = 0; i < p.length - 1; i++) { const a = p[i - 1] || p[i], b = p[i], c = p[i + 1], d = p[i + 2] || c; for (let t = 0; t < 1; t += .05) o.push([0, 1].map(k => .5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3))); } o.push(p.at(-1)); return o; };
const line = p => { const o = []; for (let i = 0; i < p.length - 1; i++) { const [a, b] = [p[i], p[i + 1]], n = Math.max(6, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 7)), bow = rnd() * 7; for (let j = 0; j < n; j++) { const t = j / n, s = Math.sin(t * Math.PI) * bow, l = Math.hypot(b[0] - a[0], b[1] - a[1]); o.push([a[0] + (b[0] - a[0]) * t - (b[1] - a[1]) / l * s, a[1] + (b[1] - a[1]) * t + (b[0] - a[0]) / l * s]); } } o.push(p.at(-1)); return o; };
const draw = async (pts, ms) => { await over(...pts[0], 380); down = true; fire('pointerdown'); const t0 = performance.now(); let i = 0; while (i < pts.length - 1) { await frame(); const k = Math.min(1, (performance.now() - t0) / ms), to = Math.round(k * (pts.length - 1)); while (i < to) { i++; [cx, cy] = scr(...pts[i]); fire('pointermove', A('board')); } show(); } down = false; fire('pointerup', A('board')); };
const box = (x, y, w, h) => draw(line([[x + 3, y - 3], [x + w + 4, y + 4], [x + w - 4, y + h + 3], [x - 4, y + h - 4], [x + 1, y - 6]]), 1150);
const arrow = async (x, y, X, Y) => { await draw(line([[x, y], [X, Y]]), 520); const g = Math.atan2(Y - y, X - x), q = s => [X - 20 * Math.cos(g + s), Y - 20 * Math.sin(g + s)]; await draw(line([q(.55), [X, Y], q(-.55)]), 300); };
const ping = async () => { const r = $('ring'), t0 = performance.now(), x = cx, y = cy + TOP; for (;;) { const k = Math.min(1, (performance.now() - t0) / 420); r.style.transform = `translate(${x}px,${y}px) scale(${.3 + k * .9})`; r.style.opacity = k < 1 ? 1 - k : 0; if (k >= 1) break; await frame(); } };
const click = () => { down = true; fire('pointerdown'); down = false; fire('pointerup'); };
const type = async (x, y, text) => {
  await over(x, y, 480); ping(); click(); await wait(110); click(); ping();
  (D().elementFromPoint(cx, cy) || A('board')).dispatchEvent(new F.MouseEvent('dblclick', { clientX: cx, clientY: cy, bubbles: true, cancelable: true })); await wait(260);
  const e = A('edit'); if (e.hidden) log('NO EDITOR for ' + text);
  for (const ch of text) { e.value += ch; e.dispatchEvent(new F.Event('input', { bubbles: true })); await wait(75 + rnd() * 40); }
  await wait(200); e.dispatchEvent(new F.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
};
const key = k => D().body.dispatchEvent(new F.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
const pen = async n => { key('Escape'); const r = A('pen' + n).getBoundingClientRect(); await goTo(r.x + r.width / 2, r.y + 30, 520); ping(); A('pen' + n).click(); await wait(200); };
const fade = async (el, to, ms = 350) => { const a = +getComputedStyle(el).opacity, t0 = performance.now(); for (;;) { const k = Math.min(1, (performance.now() - t0) / ms); el.style.opacity = a + (to - a) * k; if (k >= 1) break; await frame(); } };
const say = async html => { await fade($('cap'), 0, 130); $('cap').innerHTML = `<span>${html}</span>`; await fade($('cap'), 1, 200); };
// Speaks a line: waits for the line before it, logs when it starts (the mixer reads this) and shows its caption.
const LEN = await (await fetch('voice.json')).json(); let free = 0; const quiet = (gap = 0) => wait(Math.max(0, free + gap - performance.now()));
const cue = async (k, html) => { await quiet(130); LOG.push(`CUE ${k} ${(performance.now() / 1000).toFixed(3)}`); free = performance.now() + LEN[k] * 1000; if (html) say(html); };
window.LOG = []; const log = t => LOG.push((performance.now() / 1000).toFixed(1) + 's ' + t);
const state = t => log(t + ': ' + [...D().querySelectorAll('.obj')].map(g => g.querySelector('text') ? '"' + g.textContent + '"' : g.lastChild.getAttribute('d').length + 'p').join(' ') + ' [' + A('live').textContent + '] ' + A('fit').textContent);

const anim = async (ms, f) => { const t0 = performance.now(); for (;;) { const k = Math.min(1, (performance.now() - t0) / ms); f(k); if (k >= 1) break; await frame(); } };
const at = async (k, share) => wait(Math.max(0, free - LEN[k] * 1000 * (1 - share) - performance.now()));          // a point partway through a line
// press on a drawing's outline and carry it somewhere else
const carry = async (x, y, X, Y, ms) => { await over(x, y, 420); ping(); click(); await wait(420); down = true; fire('pointerdown'); const a = [cx, cy], b = scr(X, Y); await anim(ms, k => { const e = ease(k); cx = a[0] + (b[0] - a[0]) * e; cy = a[1] + (b[1] - a[1]) * e; fire('pointermove', A('board')); show(); }); down = false; fire('pointerup', A('board')); };
const choose = async name => { const b = [...A('chips').querySelectorAll('button')].find(q => q.textContent.trim() === name); if (!b || A('chips').hidden) return log('NO SUGGESTION ' + name); const r = b.getBoundingClientRect(); await goTo(r.x + r.width / 2, r.y + r.height / 2, 420); await wait(150); ping(); b.click(); };

// types a whole grid: one double-click to start, then Tab from cell to cell
const fill = async rows => {
  const g = [...D().querySelectorAll('.obj')].at(-1).getBoundingClientRect(), e = A('edit'), cells = rows.flat(), send = k => e.dispatchEvent(new F.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
  await goTo(g.x + g.width / rows[0].length / 2, g.y + g.height / rows.length / 2, 480); ping(); click(); await wait(110); click(); ping();
  (D().elementFromPoint(cx, cy) || A('board')).dispatchEvent(new F.MouseEvent('dblclick', { clientX: cx, clientY: cy, bubbles: true, cancelable: true })); await wait(260); const began = performance.now(); goTo(g.right + 70, g.bottom + 30, 700);
  for (const [i, text] of cells.entries()) {
    if (e.hidden) log('NO EDITOR for ' + text);
    for (const ch of text) { e.value += ch; e.dispatchEvent(new F.Event('input', { bubbles: true })); await wait(95 + rnd() * 50); }
    await wait(130); if (i < cells.length - 1) { send('Tab'); anim(260, k => { $('tab').style.opacity = k < 1 ? 1 : .35; $('tab').style.transform = `scale(${1 - .1 * Math.sin(k * Math.PI)})`; }); await wait(170); }
  }
  send('Enter'); log('cells took ' + ((performance.now() - began) / 1000).toFixed(1) + 's'); fade($('tab'), 0, 300);
};

window.play = async () => {
  show(); $('cur').style.opacity = 0; await wait(600); await cue('intro'); await quiet(200);
  fade($('pain'), 1, 300); fade($('intro'), 0, 300); await cue('pain'); const rows = [...$('pain').querySelectorAll('li')];
  for (const [i, share] of [.381, .495, .693, .843].entries()) { await at('pain', share); anim(260, k => { rows[i].style.opacity = k; rows[i].style.transform = `translateX(${(1 - ease(k)) * -24}px)`; }); }
  await quiet(200); await cue('skip'); for (const r of rows) { anim(260, k => { r.firstElementChild.style.transform = `scaleX(${ease(k)})`; r.style.color = `rgb(${22 + 134 * k},${24 + 134 * k},${29 + 134 * k})`; }); await wait(150); }
  await at('skip', .72); $('cap').innerHTML = '<span>How does a client talk to a server?</span>'; $('cur').style.opacity = 1; await fade($('pain'), 0, 400); await quiet(500); const began = performance.now();
  await cue('box', '<b>Draw a rough box.</b> It straightens itself.'); await box(250, 150, 165, 130); await wait(1300); state('client');
  await cue('name', '<b>Double-click</b> to type. The text sizes itself.'); await type(333, 215, 'Client'); await wait(400); state('client text');
  await cue('server', 'Now the server.'); await box(640, 150, 165, 130); await wait(900); await type(723, 215, 'Server'); await wait(300); state('server');
  await cue('arrow', '<b>Draw an arrow.</b> It connects the two.'); await arrow(424, 185, 630, 185); await wait(1000); state('request');
  await cue('label', 'Label it the same way.'); await type(527, 185, 'request'); await wait(300); state('request label');
  await cue('reply', '<b>Pick a color</b> for the response.'); await pen(1); await arrow(630, 250, 424, 250); await wait(900); state('response');
  await cue('suggest', '<b>Smart suggestions</b> pop up as you draw.'); await choose('Dashed'); await wait(500); state('dashed'); await type(527, 250, 'response'); await wait(300); state('response label');
  await cue('database', '<b>Sketch a database.</b> The board zooms to fit.'); await pen(3);
  await draw(curve([[950, 168], [975, 150], [1010, 145], [1048, 152], [1068, 168], [1045, 184], [1008, 190], [970, 184], [951, 167]]), 650); await draw(curve([[950, 170], [948, 215], [951, 262], [975, 281], [1010, 286], [1046, 280], [1068, 262], [1070, 215], [1068, 170]]), 850); await wait(1300); state('database');
  await cue('connect', 'Connect it to the server.'); await pen(0); await arrow(815, 215, 940, 215); await wait(900); state('query'); log('drawing took ' + ((performance.now() - began) / 1000).toFixed(1) + 's');
  key('Escape'); await cue('move', '<b>Click and drag to move.</b> No select mode.'); await at('move', .2); await carry(1009, 286, 1009, 372, 1200); state('moved'); await at('move', .76); await carry(1009, 372, 1009, 286, 1100); await wait(250); key('Escape'); state('moved back');
  await cue('laser', '<b>Circle your mouse</b> to point.');
  const around = async (x, y, r, turns, ms) => { await over(x + r, y, 420); await anim(ms, k => { const g = k * turns * 2 * Math.PI; [cx, cy] = scr(x + r * Math.cos(g), y + r * .8 * Math.sin(g)); show(); fire('pointermove'); }); };
  await around(527, 217, 62, 3.5, 2300); state('laser'); await wait(300);
  await cue('benefit', 'Drawn in about 30 seconds. <b>You keep talking.</b>'); await goTo(1180, 440, 700); await quiet(350);
  // --- a grid, filled from the keyboard
  const press = async el => { const r = el.getBoundingClientRect(); await goTo(r.x + r.width / 2, r.y + r.height / 2, 480); await wait(90); ping(); el.click(); };
  const step = async k => { const b = A('chips').querySelector(`[data-k="${k}"]`); b ? await press(b) : log('NO BUTTON ' + k); await wait(250); };
  await press(A('clear')); await wait(250);
  await cue('grid', '<b>Need to show data?</b> Draw a box and pick Grid.'); await at('grid', .3); await box(330, 150, 440, 230); await wait(1000); await choose('Grid'); await wait(300); state('grid');
  await cue('grow', '<b>Need another row?</b> One click.'); await step('h1'); await wait(200); state('grown');
  await cue('fill', '<b>Type, press Tab, repeat.</b> No clicking between cells.'); await fill([['Name', 'Plan', 'Region'], ['Ana', 'Pro', 'US'], ['Ben', 'Free', 'EU'], ['Mia', 'Team', 'UK']]); state('filled');
  await cue('filled', 'Twelve cells in <b>under ten seconds.</b>'); await quiet(700);
  await fade($('outro'), 1, 450); $('cur').style.opacity = 0; await cue('outro'); await quiet(1900); window.DONE = true;
};
