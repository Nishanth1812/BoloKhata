// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { createFakeVad } from '@/lib/audio/fakes';
import type { MicVadFactory, MicVadInstance } from '@/lib/audio/vad';
import { SileroVadDetector } from '@/lib/audio/vad';

type FakeMicVad = MicVadInstance & {
  options: Record<string, unknown>;
  starts: number;
  pauses: number;
  destroys: number;
  onSpeechStart: () => void;
  onSpeechEnd: () => void;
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
    instance.onSpeechStart = () => (options.onSpeechStart as (() => void) | undefined)?.();
    instance.onSpeechEnd = () => (options.onSpeechEnd as (() => void) | undefined)?.();
    instances.push(instance);
    return instance;
  };
  return { factory, instances };
}

describe('SileroVadDetector', () => {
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
