import type { MicVAD } from '@ricky0123/vad-web';
import type { VadCallbacks, VoiceActivityDetector } from './types';

type MicVadOptions = NonNullable<Parameters<typeof MicVAD.new>[0]>;

/** The slice of a MicVAD instance this adapter drives. */
export type MicVadInstance = {
  listening: boolean;
  start: () => Promise<void>;
  pause: () => Promise<void>;
  destroy: () => Promise<void>;
};

export type MicVadFactory = (options: MicVadOptions) => Promise<MicVadInstance>;

/**
 * Silero voice activity detection via @ricky0123/vad-web, loaded lazily on first start so importing
 * this module (or building server components) never pulls in onnxruntime-web. The detector shares the
 * recorder's microphone stream: pause/resume here never stop its tracks, because the recorder owns them.
 * Assets (worklet, model, onnxruntime wasm) are served from public/vad by copy-vad-assets.mjs.
 */
export class SileroVadDetector implements VoiceActivityDetector {
  private vad: MicVadInstance | null = null;
  private creating: Promise<MicVadInstance> | null = null;
  private callbacks: VadCallbacks | null = null;
  private wanting = false;

  constructor(
    private readonly getStream: () => MediaStream | null,
    private readonly options: { assetBasePath?: string; createMicVad?: MicVadFactory } = {},
  ) {}

  async start(callbacks: VadCallbacks): Promise<void> {
    this.callbacks = callbacks;
    this.wanting = true;
    if (!this.vad && !this.getStream()) throw new Error('microphone stream is not available');
    const vad = await this.ensureVad();
    if (!this.wanting || this.callbacks !== callbacks) return;
    await vad.start();
  }

  async stop(): Promise<void> {
    this.wanting = false;
    if (this.vad?.listening) await this.vad.pause();
  }

  async dispose(): Promise<void> {
    this.wanting = false;
    const vad = this.vad;
    this.vad = null;
    this.creating = null;
    if (vad) await vad.destroy().catch(() => undefined);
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
    const baseAssetPath = this.options.assetBasePath ?? '/vad/';
    const stream = (): MediaStream => {
      const current = this.getStream();
      if (!current) throw new Error('microphone stream is not available');
      return current;
    };
    const createMicVad: MicVadFactory =
      this.options.createMicVad ??
      (async (options) => {
        const { MicVAD } = await import('@ricky0123/vad-web');
        return MicVAD.new(options);
      });
    return createMicVad({
      baseAssetPath,
      onnxWASMBasePath: baseAssetPath,
      startOnLoad: false,
      getStream: async () => stream(),
      resumeStream: async () => stream(),
      pauseStream: async () => undefined,
      submitUserSpeechOnPause: false,
      onSpeechStart: () => this.callbacks?.onSpeechStart(),
      onSpeechEnd: () => this.callbacks?.onSpeechEnd(),
    });
  }
}
