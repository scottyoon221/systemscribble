// node speak-kokoro.mjs <folder with node_modules and model> <out dir> [voice] : the narration in a natural voice, made on this computer.
// Uses Kokoro-82M (Apache 2.0). Writes one WAV per line, and their lengths (voice.json) for the director.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'; import { pathToFileURL } from 'node:url';
const [kit, out, voice = 'af_heart'] = process.argv.slice(2), here = new URL('.', import.meta.url), load = p => import(pathToFileURL(kit + '/node_modules/' + p)); mkdirSync(out, { recursive: true });
const { KokoroTTS } = await load('kokoro-js/dist/kokoro.js'), tts = await KokoroTTS.from_pretrained(kit + '/model', { dtype: 'fp32', device: 'cpu' }), len = {};
for (const [k, t] of Object.entries(JSON.parse(readFileSync(new URL('narration.json', here))))) {
  const a = await tts.generate(t.replaceAll('SystemScribble', 'System Scribble'), { voice, speed: 1.05 }), x = a.audio, n = x.length; let i = 0, j = n - 1; while (i < n && Math.abs(x[i]) < .006) i++; while (j > i && Math.abs(x[j]) < .006) j--; i = Math.max(0, i - 500); j = Math.min(n - 1, j + 2000);
  const m = (j - i) * 2, b = Buffer.alloc(44 + m * 2), at = p => p >= n - 1 ? 0 : x[p | 0] + (x[(p | 0) + 1] - x[p | 0]) * (p % 1);   // 24 kHz to 48 kHz
  b.write('RIFF', 0); b.writeUInt32LE(36 + m * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(48000, 24); b.writeUInt32LE(96000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(m * 2, 40);
  for (let q = 0; q < m; q++) b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, at(i + q / 2))) * 32000), 44 + q * 2);
  writeFileSync(`${out}/${k}.wav`, b); len[k] = +(m / 48000).toFixed(3);
}
writeFileSync(new URL('voice.json', here), JSON.stringify(len)); console.log(len);
