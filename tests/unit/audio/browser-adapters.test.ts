// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBrowserAdapters } from '@/lib/audio/browser-adapters';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('createBrowserAdapters', () => {
  it('wires recorder, speech, player and VAD without touching the microphone at construction', async () => {
    const getUserMedia = vi.fn(async () => {
      throw new Error('must not be called at construction');
    });
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } });
    const adapters = createBrowserAdapters();
    expect(getUserMedia).not.toHaveBeenCalled();
    expect(typeof adapters.recorder.start).toBe('function');
    expect(typeof adapters.speech.transcribe).toBe('function');
    expect(typeof adapters.player.play).toBe('function');
    expect(typeof adapters.player.speak).toBe('function');
    expect(adapters.vad).toBeDefined();
    // Stopping a detector that never started must be a harmless no-op (no model load).
    await adapters.vad?.stop();
    expect(getUserMedia).not.toHaveBeenCalled();
  });
});
