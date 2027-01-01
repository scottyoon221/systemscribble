// node record.mjs <out dir> <fps> : steps the demo one frame at a time in a private, hidden Chrome and saves each frame.
// To go faster, run several at once with EVERY=4 and OFFSET=0, 1, 2, 3: each saves its own share of the frames.
import { spawn } from 'node:child_process'; import { writeFileSync, mkdirSync, rmSync } from 'node:fs';
const [out, fps = 30] = process.argv.slice(2), dt = 1000 / fps, off = +(process.env.OFFSET || 0), prof = out + '-profile' + off; mkdirSync(out, { recursive: true });
const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + prof, '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
const url = await new Promise((r, j) => { let s = ''; chrome.stderr.on('data', d => { s += d; const m = s.match(/ws:\/\/\S+/); if (m) r(m[0]); }); setTimeout(() => j(Error('Chrome did not start')), 20000); });
const ws = new WebSocket(url); await new Promise(r => ws.onopen = r); let id = 0; const wait = {}; ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id) { m.error ? wait[m.id][1](Error(JSON.stringify(m.error))) : wait[m.id][0](m.result); } };
let sid; const send = (method, params = {}) => new Promise((a, b) => { wait[++id] = [a, b]; ws.send(JSON.stringify({ id, method, params, sessionId: sid })); });
const clock = `(() => { if (window.__tick) return; let now = 0, n = 1, T = new Map(), R = new Map(), seen = new WeakMap(); performance.now = () => now; const d0 = Date.now(); Date.now = () => d0 + now;
  const sT = window.setTimeout.bind(window); window.__real = ms => new Promise(r => sT(r, ms));
  window.setTimeout = (f, ms = 0, ...a) => (T.set(++n, [now + (+ms || 0), f, a]), n); window.clearTimeout = i => T.delete(i); window.requestAnimationFrame = f => (R.set(++n, f), n); window.cancelAnimationFrame = i => R.delete(i);
  window.__tick = dt => { const end = now + dt; for (;;) { let b = null; for (const [i, t] of T) if (t[0] <= end && (!b || t[0] < b[1][0])) b = [i, t]; if (!b) break; T.delete(b[0]); now = Math.max(now, b[1][0]); b[1][1](...b[1][2]); } now = end; const r = [...R.values()]; R.clear(); r.forEach(f => f(now));
    for (const a of document.getAnimations()) { if (!seen.has(a)) { seen.set(a, now); a.pause(); } const e = now - seen.get(a), L = a.effect.getComputedTiming().endTime; e >= L ? a.finish() : a.currentTime = e; } }; })()`;
try {
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' }); sid = (await send('Target.attachToTarget', { targetId, flatten: true })).sessionId;
  await send('Page.enable'); await send('Runtime.enable'); await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1.5, mobile: false });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: clock }); await send('Page.navigate', { url: 'http://localhost:8437/video/stage.html' });
  const ev = async x => { const r = await send('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
  for (let i = 0; i < 60 && !(await ev(`!!(window.play && document.fonts.check('700 20px Figtree') && app.contentWindow.__tick && app.contentDocument.getElementById('fit'))`)); i++) await new Promise(r => setTimeout(r, 250));
  await ev(`document.fonts.ready.then(() => app.contentDocument.fonts.ready).then(() => __real(500))`); await ev(`window.ERR = []; for (const w of [window, app.contentWindow]) { w.addEventListener('error', e => ERR.push(e.message)); w.addEventListener('unhandledrejection', e => ERR.push('' + e.reason)); } play(); 1`);
  let f = 0; const every = process.env.EVERY ? +process.env.EVERY : 1;
  for (; f < 120 * fps; f++) {
    if (await ev(`(async () => { __tick(${dt}); for (let i = 0; i < 12; i++) await null; app.contentWindow.__tick(${dt}); for (let i = 0; i < 12; i++) await null; return !!window.DONE || ERR.length > 0; })()`)) break;
    if (f % every === off) { const s = await send('Page.captureScreenshot', { format: 'jpeg', quality: 95 }); writeFileSync(`${out}/${String(f).padStart(5, '0')}.jpg`, Buffer.from(s.data, 'base64')); }
  }
  console.log('frames', f, 'seconds', (f / fps).toFixed(1)); console.log((await ev(`LOG.concat(ERR.map(e => 'ERROR ' + e)).join('\\n')`)));
} catch (e) { console.error(e); process.exitCode = 1; } finally { const gone = new Promise(r => chrome.on('exit', r)), hard = setTimeout(() => chrome.kill('SIGKILL'), 3000); chrome.kill(); await gone; clearTimeout(hard); rmSync(prof, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); ws.close(); process.exit(process.exitCode || 0); }
