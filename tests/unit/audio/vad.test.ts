// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { createFakeVad } from '@/lib/audio/fakes';
import {
  MAX_VAD_SEGMENT_SAMPLES,
  MAX_WAV_BYTES,
  SileroVadDetector,
  VAD_MIN_SPEECH_MS,
  VAD_NEGATIVE_SPEECH_THRESHOLD,
  VAD_POSITIVE_SPEECH_THRESHOLD,
  VAD_PRELOAD_ASSETS,
  VAD_PRE_SPEECH_PAD_MS,
  VAD_REDEMPTION_MS,
  VAD_SAMPLE_RATE,
  type MicVadFactory,
  type MicVadInstance,
} from '@/lib/audio/vad';
import type { AudioPayload } from '@/lib/audio/types';

type FakeMicVad = MicVadInstance & {
  options: Record<string, unknown>;
  starts: number;
  pauses: number;
  destroys: number;
  onSpeechStart: () => void;
  onSpeechEnd: (audio?: Float32Array) => void;
  onFrameProcessed: (probabilities: { isSpeech: number }, frame: Float32Array) => void;
};

function fakeMicVadFactory() {
  const instances: FakeMicVad[] = [];
  const factory: MicVadFactory = async (options) => {
    const instance: FakeMicVad = {
      options: options as unknown as Record<string, unknown>,
      listening: false,
      starts: 0,
      pauses: 0,
      destroys: 0,
      onSpeechStart: () => undefined,
      onSpeechEnd: () => undefined,
      onFrameProcessed: () => undefined,
      async start() {
        instance.starts += 1;
        instance.listening = true;
      },
      async pause() {
        instance.pauses += 1;
        instance.listening = false;
      },
      async destroy() {
        instance.destroys += 1;
        instance.listening = false;
      },
    };
    instance.onSpeechStart = () => (options.onSpeechRealStart as (() => void) | undefined)?.();
    instance.onSpeechEnd = (audio?: Float32Array) => (options.onSpeechEnd as ((a?: Float32Array) => void) | undefined)?.(audio);
    instance.onFrameProcessed = (probabilities, frame) =>
      (options.onFrameProcessed as ((p: { isSpeech: number }, f: Float32Array) => void) | undefined)?.(probabilities, frame);
    instances.push(instance);
    return instance;
  };
  return { factory, instances };
}

describe('SileroVadDetector', () => {
  it('pauses when stopped while the detector is still attaching, so the next turn can start it again', async () => {
    const { factory, instances } = fakeMicVadFactory();
    let finishAttaching = () => undefined as void;
    const detector = new SileroVadDetector(() => ({}) as MediaStream, {
      createMicVad: async (options) => {
        const instance = (await factory(options)) as FakeMicVad;
        const attach = instance.start;
        instance.start = () => new Promise<void>((resolve) => {
          finishAttaching = () => void attach().then(resolve);
        });
        return instance;
      },
    });
    const callbacks = { onSpeechStart: () => undefined, onSpeechEnd: () => undefined };
    const starting = detector.start(callbacks);
    await new Promise((resolve) => setTimeout(resolve, 0));
    await detector.stop();
    finishAttaching();
    await starting;
    expect(instances[0]!.listening).toBe(false);
    expect(instances[0]!.pauses).toBe(1);
  });

  it('loads the model with self-hosted assets and a non-auto-starting instance, then starts it', async () => {
    const stream = { id: 'stream-1' } as unknown as MediaStream;
    const { factory, instances } = fakeMicVadFactory();
    const detector = new SileroVadDetector(() => stream, { createMicVad: factory });
    const onSpeechEnd = vi.fn();
    await detector.start({ onSpeechStart: () => undefined, onSpeechEnd });
    expect(instances).toHaveLength(1);
    const options = instances[0]!.options;
    expect(options.baseAssetPath).toBe('/vad/');
    expect(options.onnxWASMBasePath).toBe('/vad/');
    expect(options.startOnLoad).toBe(false);
    expect(options.submitUserSpeechOnPause).toBe(false);
    expect(options.positiveSpeechThreshold).toBe(VAD_POSITIVE_SPEECH_THRESHOLD);
    expect(options.negativeSpeechThreshold).toBe(VAD_NEGATIVE_SPEECH_THRESHOLD);
    expect(options.minSpeechMs).toBe(VAD_MIN_SPEECH_MS);
    expect(options.redemptionMs).toBe(VAD_REDEMPTION_MS);
    expect(options.preSpeechPadMs).toBe(VAD_PRE_SPEECH_PAD_MS);
    expect([VAD_POSITIVE_SPEECH_THRESHOLD, VAD_NEGATIVE_SPEECH_THRESHOLD, VAD_MIN_SPEECH_MS, VAD_REDEMPTION_MS, VAD_PRE_SPEECH_PAD_MS]).toEqual([0.6, 0.45, 300, 700, 300]);
    await expect(options.getStream as () => Promise<MediaStream>).toBeDefined();
    expect(instances[0]!.starts).toBe(1);

    instances[0]!.onSpeechEnd();
    expect(onSpeechEnd).toHaveBeenCalledTimes(1);
  });

  it('shares the recorder stream and never stops its tracks on pause', async () => {
    const trackStop = vi.fn();
    const stream = { getTracks: () => [{ stop: trackStop }] } as unknown as MediaStream;
    const { factory, instances } = fakeMicVadFactory();
    const detector = new SileroVadDetector(() => stream, { createMicVad: factory });
    await detector.start({ onSpeechStart: () => undefined, onSpeechEnd: () => undefined });
    const options = instances[0]!.options;
    await expect((options.getStream as () => Promise<MediaStream>)()).resolves.toBe(stream);
    await expect((options.resumeStream as (s: MediaStream) => Promise<MediaStream>)(stream)).resolves.toBe(stream);
    await (options.pauseStream as (s: MediaStream) => Promise<void>)(stream);
    expect(trackStop).not.toHaveBeenCalled();
  });

  it('stop() pauses a listening detector and a later start() resumes the same instance', async () => {
    const stream = {} as MediaStream;
    const { factory, instances } = fakeMicVadFactory();
    const detector = new SileroVadDetector(() => stream, { createMicVad: factory });
    const callbacks = { onSpeechStart: () => undefined, onSpeechEnd: () => undefined };
    await detector.start(callbacks);
    await detector.stop();
    expect(instances[0]!.pauses).toBe(1);
    await detector.start(callbacks);
    expect(instances).toHaveLength(1);
    expect(instances[0]!.starts).toBe(2);
  });

  it('stop() before the model loads prevents the detector from starting', async () => {
    const stream = {} as MediaStream;
    const { factory, instances } = fakeMicVadFactory();
    let release: (() => void) | null = null;
    const gatedFactory: MicVadFactory = async (options) => {
      await new Promise<void>((resolve) => (release = resolve));
      return factory(options);
    };
    const detector = new SileroVadDetector(() => stream, { createMicVad: gatedFactory });
    const starting = detector.start({ onSpeechStart: () => undefined, onSpeechEnd: () => undefined });
    await detector.stop();
    release!();
    await starting;
    expect(instances[0]!.starts).toBe(0);
  });

  it('rejects start when no microphone stream exists, and stop() without start is a no-op', async () => {
    const { factory } = fakeMicVadFactory();
    const detector = new SileroVadDetector(() => null, { createMicVad: factory });
    await expect(detector.stop()).resolves.toBeUndefined();
    await expect(detector.start({ onSpeechStart: () => undefined, onSpeechEnd: () => undefined })).rejects.toThrow('not available');
  });

  it('dispose() destroys the created instance once', async () => {
    const { factory, instances } = fakeMicVadFactory();
    const detector = new SileroVadDetector(() => ({}) as MediaStream, { createMicVad: factory });
    await detector.start({ onSpeechStart: () => undefined, onSpeechEnd: () => undefined });
    await detector.dispose();
    expect(instances[0]!.destroys).toBe(1);
  });

  it('encodes onSpeechEnd Float32Array segments as 16-bit mono WAV using vad-web utils.encodeWAV', async () => {
    const stream = {} as MediaStream;
    const { factory, instances } = fakeMicVadFactory();
    const encodeWAV = vi.fn((samples: Float32Array) => new ArrayBuffer(44 + samples.length * 2));
    const loadModule = vi.fn(async () => ({
      MicVAD: { new: factory } as never,
      utils: { encodeWAV },
    }));
    const detector = new SileroVadDetector(() => stream, { loadModule });
    const received: (AudioPayload | undefined)[] = [];
    await detector.start({ onSpeechStart: () => undefined, onSpeechEnd: (audio) => received.push(audio) });

    const segment = new Float32Array([0.1, -0.2, 0.3, 0]);
    instances[0]!.onSpeechEnd(segment);
    expect(encodeWAV).toHaveBeenCalledWith(segment, 1, VAD_SAMPLE_RATE, 1, 16);
    expect(received).toHaveLength(1);
    expect(received[0]!.mimeType).toBe('audio/wav');
    expect(atob(received[0]!.base64).length).toBe(44 + segment.length * 2);
  });

  it('caps long speech segments so the encoded WAV never exceeds the server size limit', async () => {
    const stream = {} as MediaStream;
    const { factory, instances } = fakeMicVadFactory();
    let seenLength = 0;
    const encodeWav = vi.fn((samples: Float32Array) => {
      seenLength = samples.length;
      return new ArrayBuffer(44 + samples.length * 2);
    });
    const detector = new SileroVadDetector(() => stream, { createMicVad: factory, encodeWav });
    const received: (AudioPayload | undefined)[] = [];
    await detector.start({ onSpeechStart: () => undefined, onSpeechEnd: (audio) => received.push(audio) });

    instances[0]!.onSpeechEnd(new Float32Array(MAX_VAD_SEGMENT_SAMPLES + 10_000));
    expect(seenLength).toBe(MAX_VAD_SEGMENT_SAMPLES);
    expect(44 + seenLength * 2).toBeLessThanOrEqual(MAX_WAV_BYTES);
    expect(received[0]?.mimeType).toBe('audio/wav');
  });

  it('passes undefined when speech segment is empty or encoding fails', async () => {
    const stream = {} as MediaStream;
    const { factory, instances } = fakeMicVadFactory();
    const detector = new SileroVadDetector(() => stream, {
      createMicVad: factory,
      encodeWav: () => { throw new Error('boom'); },
    });
    const received: (AudioPayload | undefined)[] = [];
    await detector.start({ onSpeechStart: () => undefined, onSpeechEnd: (audio) => received.push(audio) });

    instances[0]!.onSpeechEnd(new Float32Array(0));
    instances[0]!.onSpeechEnd(new Float32Array([0.5]));
    expect(received).toEqual([undefined, undefined]);
  });

  it('emits RMS mic level in 0..1 while listening and stops emitting after stop()', async () => {
    const stream = {} as MediaStream;
    const { factory, instances } = fakeMicVadFactory();
    const detector = new SileroVadDetector(() => stream, { createMicVad: factory });
    const levels: number[] = [];
    await detector.start({
      onSpeechStart: () => undefined,
      onSpeechEnd: () => undefined,
      onLevel: (level) => levels.push(level),
    });

    instances[0]!.onFrameProcessed({ isSpeech: 0.9 }, new Float32Array([0.5, -0.5, 0.5, -0.5]));
    instances[0]!.onFrameProcessed({ isSpeech: 0.2 }, new Float32Array([2, -2]));
    await detector.stop();
    instances[0]!.onFrameProcessed({ isSpeech: 0.8 }, new Float32Array([0.5, -0.5]));

    expect(levels[0]).toBeCloseTo(0.5, 5);
    expect(levels[1]).toBe(1);
    expect(levels[2]).toBe(0);
    expect(levels).toHaveLength(3);
  });

  it('preload warms the module and actual asset files once without touching the mic', async () => {
    const getStream = vi.fn(() => { throw new Error('must not open mic'); });
    const { factory } = fakeMicVadFactory();
    const loadModule = vi.fn(async () => ({
      MicVAD: { new: factory } as never,
      utils: { encodeWAV: () => new ArrayBuffer(44) },
    }));
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async () => new Response(new Uint8Array([1, 2, 3]), { status: 200 }));
    const detector = new SileroVadDetector(getStream, { assetBasePath: '/custom-vad', loadModule, fetch: fetchMock });

    await Promise.all([detector.preload(), detector.preload()]);
    expect(getStream).not.toHaveBeenCalled();
    expect(loadModule).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls.map((call) => call[0])).toEqual(
      VAD_PRELOAD_ASSETS.map((file) => `/custom-vad/${file}`),
    );
  });

  it('preload never throws when module import or asset fetch fails', async () => {
    const loadModule = vi.fn(async () => { throw new Error('import failed'); });
    const fetchMock = vi.fn<typeof fetch>().mockRejectedValue(new Error('offline'));
    const detector = new SileroVadDetector(() => null, { loadModule, fetch: fetchMock });
    await expect(detector.preload()).resolves.toBeUndefined();
  });
});

describe('createFakeVad', () => {
  it('drops speech events while stopped, like a paused detector', async () => {
    const vad = createFakeVad();
    const onSpeechEnd = vi.fn();
    await vad.start({ onSpeechStart: () => undefined, onSpeechEnd });
    vad.stop();
    vad.triggerSpeechEnd();
    expect(onSpeechEnd).not.toHaveBeenCalled();
    await vad.start({ onSpeechStart: () => undefined, onSpeechEnd });
    vad.triggerSpeechEnd();
    expect(onSpeechEnd).toHaveBeenCalledTimes(1);
  });
});
