// Copies only the required Silero VAD (legacy) worklet, model, and onnxruntime-web wasm files into
// public/vad/ so the app serves them itself (see SileroVadDetector). Removes any stale files left
// from earlier installs or upgrades. Safe to re-run.
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const VAD_WEB_ASSETS = /** @type {const} */ ([
  'vad.worklet.bundle.min.js',
  'silero_vad_legacy.onnx',
]);

// onnxruntime-web/wasm 1.31.1 only loads ort-wasm-simd-threaded.{mjs,wasm}; the .asyncify, .jsep,
// and .jspi builds (~76 MB) are unused for standard browser VAD without WebGPU/JSPI/Asyncify.
export const ORT_WASM_ASSETS = /** @type {const} */ ([
  'ort-wasm-simd-threaded.mjs',
  'ort-wasm-simd-threaded.wasm',
]);

export const REQUIRED_VAD_ASSETS = /** @type {const} */ ([
  ...VAD_WEB_ASSETS,
  ...ORT_WASM_ASSETS,
]);

const DEFAULT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');

/**
 * @param {{
 *   rootDir?: string;
 *   destDir?: string;
 *   vadDistDir?: string;
 *   ortDistDir?: string;
 * }} [options]
 * @returns {{ skipped: boolean; copied: string[]; removed: string[] }}
 */
export function copyVadAssets(options = {}) {
  const rootDir = options.rootDir ?? DEFAULT_ROOT;
  const destDir = options.destDir ?? resolve(rootDir, 'public/vad');
  const vadDistDir = options.vadDistDir ?? resolve(rootDir, 'node_modules/@ricky0123/vad-web/dist');
  const ortDistDir = options.ortDistDir ?? resolve(rootDir, 'node_modules/onnxruntime-web/dist');

  if (!existsSync(vadDistDir) && !existsSync(ortDistDir)) {
    return { skipped: true, copied: [], removed: [] };
  }

  /** @type {Array<{ file: string; source: string }>} */
  const sources = [
    ...VAD_WEB_ASSETS.map((file) => ({ file, source: resolve(vadDistDir, file) })),
    ...ORT_WASM_ASSETS.map((file) => ({ file, source: resolve(ortDistDir, file) })),
  ];

  const missing = sources.filter(({ source }) => !existsSync(source)).map(({ source }) => source);
  if (missing.length > 0) {
    throw new Error(`Missing required VAD asset(s):\n${missing.map((path) => `  - ${path}`).join('\n')}`);
  }

  mkdirSync(destDir, { recursive: true });

  const requiredSet = new Set(REQUIRED_VAD_ASSETS);
  /** @type {string[]} */
  const removed = [];
  for (const entry of readdirSync(destDir)) {
    if (!requiredSet.has(/** @type {typeof REQUIRED_VAD_ASSETS[number]} */ (entry))) {
      rmSync(resolve(destDir, entry), { recursive: true, force: true });
      removed.push(entry);
    }
  }

  /** @type {string[]} */
  const copied = [];
  for (const { file, source } of sources) {
    cpSync(source, resolve(destDir, file));
    copied.push(file);
  }

  return { skipped: false, copied, removed };
}

const isMain = process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const result = copyVadAssets();
  if (result.skipped) {
    console.warn('[vad-assets] node_modules not installed; skipping VAD asset copy');
  } else {
    const removedSuffix = result.removed.length > 0 ? ` (removed ${result.removed.length} stale file(s))` : '';
    console.log(`[vad-assets] copied ${result.copied.length} VAD asset(s) to public/vad/${removedSuffix}`);
  }
}
