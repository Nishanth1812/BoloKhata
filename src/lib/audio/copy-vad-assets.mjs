// Copies the Silero VAD worklet, model and onnxruntime-web wasm files into public/vad/ so the app
// serves them itself (see SileroVadDetector). Run automatically by postinstall; safe to re-run.
import { cpSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const dest = resolve(root, 'public/vad');
const vadDist = resolve(root, 'node_modules/@ricky0123/vad-web/dist');
const ortDist = resolve(root, 'node_modules/onnxruntime-web/dist');

if (!existsSync(vadDist) || !existsSync(ortDist)) {
  console.warn('[vad-assets] node_modules not installed; skipping VAD asset copy');
  process.exit(0);
}

mkdirSync(dest, { recursive: true });
for (const file of ['vad.worklet.bundle.min.js', 'silero_vad_legacy.onnx']) {
  cpSync(resolve(vadDist, file), resolve(dest, file));
}
for (const file of readdirSync(ortDist).filter((name) => name.startsWith('ort-wasm-simd-threaded'))) {
  cpSync(resolve(ortDist, file), resolve(dest, file));
}
console.log('[vad-assets] copied VAD assets to public/vad/');
