import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  ORT_WASM_ASSETS,
  REQUIRED_VAD_ASSETS,
  VAD_WEB_ASSETS,
  copyVadAssets,
} from '@/lib/audio/copy-vad-assets.mjs';
import { VAD_PRELOAD_ASSETS } from '@/lib/audio/vad';

const tempDirs: string[] = [];

function makeTempRoot(): string {
  const dir = mkdtempSync(join(tmpdir(), 'bolokhata-vad-assets-'));
  tempDirs.push(dir);
  return dir;
}

function seedSources(rootDir: string, options: { omit?: string[]; extraOrt?: string[]; extraVad?: string[] } = {}): void {
  const omit = new Set(options.omit ?? []);
  const vadDist = join(rootDir, 'node_modules/@ricky0123/vad-web/dist');
  const ortDist = join(rootDir, 'node_modules/onnxruntime-web/dist');
  mkdirSync(vadDist, { recursive: true });
  mkdirSync(ortDist, { recursive: true });

  for (const file of [...VAD_WEB_ASSETS, ...(options.extraVad ?? [])]) {
    if (!omit.has(file)) writeFileSync(join(vadDist, file), `vad:${file}`);
  }
  for (const file of [...ORT_WASM_ASSETS, ...(options.extraOrt ?? [])]) {
    if (!omit.has(file)) writeFileSync(join(ortDist, file), `ort:${file}`);
  }
}

afterEach(() => {
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe('copyVadAssets', () => {
  it('matches VAD_PRELOAD_ASSETS in src/lib/audio/vad.ts exactly', () => {
    expect([...REQUIRED_VAD_ASSETS].sort()).toEqual([...VAD_PRELOAD_ASSETS].sort());
    expect([...REQUIRED_VAD_ASSETS]).toEqual([...VAD_PRELOAD_ASSETS]);
  });

  it('copies only the required assets and ignores unused variant builds', () => {
    const rootDir = makeTempRoot();
    seedSources(rootDir, {
      extraVad: ['silero_vad_v5.onnx', 'silero_vad_v6.onnx', 'vad.worklet.bundle.dev.js'],
      extraOrt: [
        'ort-wasm-simd-threaded.asyncify.mjs',
        'ort-wasm-simd-threaded.asyncify.wasm',
        'ort-wasm-simd-threaded.jsep.mjs',
        'ort-wasm-simd-threaded.jsep.wasm',
        'ort-wasm-simd-threaded.jspi.mjs',
        'ort-wasm-simd-threaded.jspi.wasm',
      ],
    });

    const result = copyVadAssets({ rootDir });
    const destDir = join(rootDir, 'public/vad');

    expect(result.skipped).toBe(false);
    expect(result.copied).toEqual([...REQUIRED_VAD_ASSETS]);
    expect(result.removed).toEqual([]);
    expect(readdirSync(destDir).sort()).toEqual([...REQUIRED_VAD_ASSETS].sort());
    expect(readFileSync(join(destDir, 'silero_vad_legacy.onnx'), 'utf8')).toBe('vad:silero_vad_legacy.onnx');
    expect(readFileSync(join(destDir, 'ort-wasm-simd-threaded.wasm'), 'utf8')).toBe('ort:ort-wasm-simd-threaded.wasm');
  });

  it('removes stale files and directories already present in the destination', () => {
    const rootDir = makeTempRoot();
    seedSources(rootDir);
    const destDir = join(rootDir, 'public/vad');
    mkdirSync(join(destDir, 'stale-dir'), { recursive: true });
    writeFileSync(join(destDir, 'ort-wasm-simd-threaded.asyncify.wasm'), 'old');
    writeFileSync(join(destDir, 'ort-wasm-simd-threaded.jsep.wasm'), 'old');
    writeFileSync(join(destDir, 'ort-wasm-simd-threaded.jspi.mjs'), 'old');
    writeFileSync(join(destDir, 'stale-dir', 'leftover.txt'), 'old');

    const result = copyVadAssets({ rootDir });

    expect(result.removed.sort()).toEqual([
      'ort-wasm-simd-threaded.asyncify.wasm',
      'ort-wasm-simd-threaded.jsep.wasm',
      'ort-wasm-simd-threaded.jspi.mjs',
      'stale-dir',
    ]);
    expect(readdirSync(destDir).sort()).toEqual([...REQUIRED_VAD_ASSETS].sort());
  });

  it('throws when an expected source file is missing and leaves destination intact', () => {
    const rootDir = makeTempRoot();
    seedSources(rootDir, { omit: ['ort-wasm-simd-threaded.wasm'] });
    const destDir = join(rootDir, 'public/vad');
    mkdirSync(destDir, { recursive: true });
    writeFileSync(join(destDir, 'keep.txt'), 'existing');

    expect(() => copyVadAssets({ rootDir })).toThrow(/ort-wasm-simd-threaded\.wasm/);
    expect(readdirSync(destDir)).toEqual(['keep.txt']);
  });

  it('skips cleanly when neither vendor dist directory exists', () => {
    const rootDir = makeTempRoot();
    const result = copyVadAssets({ rootDir });
    expect(result).toEqual({ skipped: true, copied: [], removed: [] });
  });
});
