// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BrowserVoicePlayer } from '@/lib/audio/player';

type FakeAudioInstance = {
  src: string;
  onended: (() => void) | null;
  onerror: (() => void) | null;
  paused: boolean;
  play: () => Promise<void>;
  pause: () => void;
};

const audios: FakeAudioInstance[] = [];
const blobs: Blob[] = [];

class FakeAudio {
  src: string;
  onended: (() => void) | null = null;
  onerror: (() => void) | null = null;
  paused = true;

  constructor(src: string) {
    this.src = src;
    audios.push(this as unknown as FakeAudioInstance);
  }

  play(): Promise<void> {
    this.paused = false;
    return Promise.resolve();
  }

  pause(): void {
    this.paused = true;
  }
}

const utterances: FakeUtterance[] = [];
const synth = { spoken: [] as FakeUtterance[], cancelled: 0, speak: (u: FakeUtterance) => synth.spoken.push(u), cancel: () => (synth.cancelled += 1) };

class FakeUtterance {
  text: string;
  lang = '';
  onend: (() => void) | null = null;
  onerror: (() => void) | null = null;

  constructor(text: string) {
    this.text = text;
    utterances.push(this);
  }
}

const originalCreateObjectURL = URL.createObjectURL;
const originalRevokeObjectURL = URL.revokeObjectURL;
const revokeObjectURL = vi.fn(() => undefined);

beforeEach(() => {
  audios.length = 0;
  blobs.length = 0;
  utterances.length = 0;
  synth.spoken.length = 0;
  synth.cancelled = 0;
  revokeObjectURL.mockClear();
  vi.stubGlobal('Audio', FakeAudio);
  vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance);
  vi.stubGlobal('speechSynthesis', synth);
  URL.createObjectURL = (blob: Blob) => {
    blobs.push(blob);
    return 'blob:fake';
  };
  URL.revokeObjectURL = revokeObjectURL;
});

afterEach(() => {
  vi.unstubAllGlobals();
  URL.createObjectURL = originalCreateObjectURL;
  URL.revokeObjectURL = originalRevokeObjectURL;
});

describe('BrowserVoicePlayer.play', () => {
  it('decodes base64 payload bytes into a blob of the payload type and resolves on ended', async () => {
    const player = new BrowserVoicePlayer();
    const pending = player.play({ mimeType: 'audio/mpeg', base64: 'QUJD' }); // "ABC"
    expect(blobs).toHaveLength(1);
    expect(blobs[0]?.type).toBe('audio/mpeg');
    expect(new Uint8Array(await blobs[0]!.arrayBuffer())).toEqual(new Uint8Array([65, 66, 67]));
    expect(audios[0]?.src).toBe('blob:fake');
    expect(audios[0]?.paused).toBe(false);
    audios[0]!.onended?.();
    await expect(pending).resolves.toBeUndefined();
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:fake');
  });

  it('rejects when the audio element errors', async () => {
    const player = new BrowserVoicePlayer();
    const pending = player.play({ mimeType: 'audio/mpeg', base64: 'QUJD' });
    audios[0]!.onerror?.();
    await expect(pending).rejects.toThrow('audio playback failed');
  });

  it('rejects invalid base64 instead of playing garbage', async () => {
    const player = new BrowserVoicePlayer();
    await expect(player.play({ mimeType: 'audio/mpeg', base64: '!!!not-base64!!!' })).rejects.toThrow();
  });

  it('stop() pauses the element and rejects the pending playback', async () => {
    const player = new BrowserVoicePlayer();
    const pending = player.play({ mimeType: 'audio/mpeg', base64: 'QUJD' });
    player.stop();
    await expect(pending).rejects.toThrow('playback stopped');
    expect(audios[0]?.paused).toBe(true);
  });
});

describe('BrowserVoicePlayer.speak fallback', () => {
  it('speaks text in the session language and resolves when speech ends', async () => {
    const player = new BrowserVoicePlayer();
    const pending = player.speak('Kitne rupaye?', 'hi-IN');
    expect(synth.spoken).toHaveLength(1);
    expect(synth.spoken[0]?.text).toBe('Kitne rupaye?');
    expect(synth.spoken[0]?.lang).toBe('hi-IN');
    synth.spoken[0]!.onend?.();
    await expect(pending).resolves.toBeUndefined();
  });

  it('rejects when speech synthesis reports an error', async () => {
    const player = new BrowserVoicePlayer();
    const pending = player.speak('Sahi hai?', 'te-IN');
    synth.spoken[0]!.onerror?.();
    await expect(pending).rejects.toThrow('speech synthesis failed');
  });

  it('rejects when speech synthesis is unavailable', async () => {
    vi.stubGlobal('speechSynthesis', undefined);
    const player = new BrowserVoicePlayer();
    await expect(player.speak('Hello', 'en-IN')).rejects.toThrow('speech synthesis unavailable');
  });

  it('stop() cancels speech synthesis and rejects the pending utterance', async () => {
    const player = new BrowserVoicePlayer();
    const pending = player.speak('Kitne rupaye?', 'hi-IN');
    player.stop();
    await expect(pending).rejects.toThrow('playback stopped');
    expect(synth.cancelled).toBeGreaterThan(0);
  });
});
