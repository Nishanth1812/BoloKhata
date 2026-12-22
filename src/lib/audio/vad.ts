import type { MicVAD } from '@ricky0123/vad-web';
import type { AudioPayload, VadCallbacks, VoiceActivityDetector } from './types';

type MicVadOptions = NonNullable<Parameters<typeof MicVAD.new>[0]>;

type VadWebModule = {
  MicVAD: typeof MicVAD;
  utils: {
    encodeWAV: (samples: Float32Array, format?: number, sampleRate?: number, numChannels?: number, bitDepth?: number) => ArrayBuffer;
  };
};

// shortcut: tuned without field recordings, adjust after real shop-noise tests
export const VAD_POSITIVE_SPEECH_THRESHOLD = 0.6;
export const VAD_NEGATIVE_SPEECH_THRESHOLD = 0.45;
export const VAD_MIN_SPEECH_MS = 300;
export const VAD_REDEMPTION_MS = 700;
export const VAD_PRE_SPEECH_PAD_MS = 300;

export const VAD_SAMPLE_RATE = 16_000;
const WAV_HEADER_BYTES = 44;
const WAV_BYTES_PER_SAMPLE = 2;
/** Mirrors MAX_AUDIO_BYTES (1 MiB) in src/modules/speech/audio.ts; kept local for the browser bundle. */
export const MAX_WAV_BYTES = 1024 * 1024;
export const MAX_VAD_SEGMENT_SAMPLES = Math.floor((MAX_WAV_BYTES - WAV_HEADER_BYTES) / WAV_BYTES_PER_SAMPLE);

/** Only the files MicVAD (legacy model) and onnxruntime-web/wasm actually load from public/vad/. */
export const VAD_PRELOAD_ASSETS = [
  'vad.worklet.bundle.min.js',
  'silero_vad_legacy.onnx',
  'ort-wasm-simd-threaded.mjs',
  'ort-wasm-simd-threaded.wasm',
] as const;

/** The slice of a MicVAD instance this adapter drives. */
export type MicVadInstance = {
  listening: boolean;
  start: () => Promise<void>;
  pause: () => Promise<void>;
  destroy: () => Promise<void>;
};

export type MicVadFactory = (options: MicVadOptions) => Promise<MicVadInstance>;

export type SileroVadOptions = {
  assetBasePath?: string;
  createMicVad?: MicVadFactory;
  encodeWav?: (samples: Float32Array) => ArrayBuffer;
  loadModule?: () => Promise<VadWebModule>;
  fetch?: typeof fetch;
};

/**
 * Silero voice activity detection via @ricky0123/vad-web, loaded lazily on first start (or warmed via
 * preload) so importing this module or building server components never pulls in onnxruntime-web. The
 * detector shares the recorder's microphone stream: pause/resume here never stop its tracks, because
 * the recorder owns them. Assets (worklet, model, onnxruntime wasm) are served from public/vad.
 */
export class SileroVadDetector implements VoiceActivityDetector {
  private vad: MicVadInstance | null = null;
  private creating: Promise<MicVadInstance> | null = null;
  private module: VadWebModule | null = null;
  private moduleLoading: Promise<VadWebModule> | null = null;
  private preloading: Promise<void> | null = null;
  private callbacks: VadCallbacks | null = null;
  private wanting = false;

  constructor(
    private readonly getStream: () => MediaStream | null,
    private readonly options: SileroVadOptions = {},
  ) {}

  preload(): Promise<void> {
    this.preloading ??= this.warm().catch(() => undefined);
    return this.preloading;
  }

  async start(callbacks: VadCallbacks): Promise<void> {
    this.callbacks = callbacks;
    this.wanting = true;
    if (!this.vad && !this.getStream()) throw new Error('microphone stream is not available');
    const vad = await this.ensureVad();
    if (!this.wanting || this.callbacks !== callbacks) return;
    await vad.start();
    // stop() can land while start() is still attaching. Without this pause the detector stays "listening" on a
    // dead stream and every later start() is a no-op.
    if (!this.wanting && vad.listening) await vad.pause();
  }

  async stop(): Promise<void> {
    const wasWanting = this.wanting;
    this.wanting = false;
    if (wasWanting) this.callbacks?.onLevel?.(0);
    if (this.vad?.listening) await this.vad.pause();
  }

  async dispose(): Promise<void> {
    const wasWanting = this.wanting;
    this.wanting = false;
    if (wasWanting) this.callbacks?.onLevel?.(0);
    const vad = this.vad;
    this.vad = null;
    this.creating = null;
    if (vad) await vad.destroy().catch(() => undefined);
  }

  private async warm(): Promise<void> {
    const base = normalizeBasePath(this.options.assetBasePath);
    const fetchFn = this.options.fetch ?? (typeof fetch === 'function' ? fetch : undefined);
    const moduleTask = this.loadVadModule().catch(() => undefined);
    const assetTasks = fetchFn
      ? VAD_PRELOAD_ASSETS.map(async (file) => {
          const response = await fetchFn(`${base}${file}`);
          if (response.ok) await response.arrayBuffer();
        })
      : [];
    await Promise.allSettled([moduleTask, ...assetTasks]);
  }

  private async loadVadModule(): Promise<VadWebModule | null> {
    if (this.module) return this.module;
    if (this.options.loadModule) {
      this.module = await this.options.loadModule();
      return this.module;
    }
    if (this.options.createMicVad) return null;
    this.moduleLoading ??= import('@ricky0123/vad-web');
    try {
      this.module = await this.moduleLoading;
      return this.module;
    } finally {
      this.moduleLoading = null;
    }
  }

  private encodeSegment(samples: Float32Array): AudioPayload | undefined {
    if (samples.length === 0) return undefined;
    const encodeWav = this.options.encodeWav ?? (
      this.module
        ? (data: Float32Array) => this.module!.utils.encodeWAV(data, 1, VAD_SAMPLE_RATE, 1, 16)
        : undefined
    );
    if (!encodeWav) return undefined;
    const capped = samples.length > MAX_VAD_SEGMENT_SAMPLES ? samples.subarray(0, MAX_VAD_SEGMENT_SAMPLES) : samples;
    try {
      return { mimeType: 'audio/wav', base64: arrayBufferToBase64(encodeWav(capped)) };
    } catch {
      return undefined;
    }
  }

  private async ensureVad(): Promise<MicVadInstance> {
    if (this.vad) return this.vad;
    this.creating ??= this.create();
    try {
      this.vad = await this.creating;
      return this.vad;
    } finally {
      this.creating = null;
    }
  }

  private async create(): Promise<MicVadInstance> {
    const baseAssetPath = normalizeBasePath(this.options.assetBasePath);
    const stream = (): MediaStream => {
      const current = this.getStream();
      if (!current) throw new Error('microphone stream is not available');
      return current;
    };
    const createMicVad: MicVadFactory =
      this.options.createMicVad ??
      (async (options) => {
        const loaded = await this.loadVadModule();
        if (!loaded) throw new Error('vad module failed to load');
        return loaded.MicVAD.new(options);
      });
    return createMicVad({
      baseAssetPath,
      onnxWASMBasePath: baseAssetPath,
      startOnLoad: false,
      positiveSpeechThreshold: VAD_POSITIVE_SPEECH_THRESHOLD,
      negativeSpeechThreshold: VAD_NEGATIVE_SPEECH_THRESHOLD,
      minSpeechMs: VAD_MIN_SPEECH_MS,
      redemptionMs: VAD_REDEMPTION_MS,
      preSpeechPadMs: VAD_PRE_SPEECH_PAD_MS,
      getStream: async () => stream(),
      resumeStream: async () => stream(),
      pauseStream: async () => undefined,
      submitUserSpeechOnPause: false,
      // Not onSpeechStart: a cough shorter than minSpeechMs would cancel the silence timeout and leave the mic open.
      onSpeechRealStart: () => {
        if (!this.wanting) return;
        this.callbacks?.onSpeechStart();
      },
      onSpeechEnd: (audio) => {
        if (!this.wanting) return;
        this.callbacks?.onSpeechEnd(audio ? this.encodeSegment(audio) : undefined);
      },
      onFrameProcessed: (probabilities, frame) => {
        if (!this.wanting) return;
        this.callbacks?.onLevel?.(frameLevel(frame, probabilities?.isSpeech));
      },
    });
  }
}

function normalizeBasePath(baseAssetPath?: string): string {
  const base = baseAssetPath ?? '/vad/';
  return base.endsWith('/') ? base : `${base}/`;
}

function frameLevel(frame: Float32Array | undefined, isSpeech?: number): number {
  if (frame && frame.length > 0) {
    let sum = 0;
    for (let i = 0; i < frame.length; i += 1) {
      const sample = frame[i] ?? 0;
      sum += sample * sample;
    }
    const rms = Math.sqrt(sum / frame.length);
    return Number.isFinite(rms) ? Math.min(1, Math.max(0, rms)) : 0;
  }
  if (typeof isSpeech === 'number' && Number.isFinite(isSpeech)) {
    return Math.min(1, Math.max(0, isSpeech));
  }
  return 0;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const CHUNK = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(binary);
}
