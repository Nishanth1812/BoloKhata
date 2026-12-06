// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MediaRecorderCapture } from '@/lib/audio/media-recorder';
import { MicrophoneError } from '@/lib/audio/types';

class FakeTrack {
  stopped = false;
  stop() {
    this.stopped = true;
  }
}

class FakeMediaRecorder {
  static isTypeSupported = () => true;
  ondataavailable: ((event: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  onerror: (() => void) | null = null;
  state = 'inactive';
  mimeType = 'audio/webm;codecs=opus';
  start() {
    this.state = 'recording';
    this.ondataavailable?.({ data: new Blob(['voice'], { type: this.mimeType }) });
  }
  stop() {
    this.state = 'inactive';
    this.onstop?.();
  }
}

function fakeStream(track: FakeTrack) {
  return { getTracks: () => [track] } as unknown as MediaStream;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('MediaRecorderCapture', () => {
  it('requests the microphone with echo cancellation, noise suppression and auto gain control', async () => {
    const track = new FakeTrack();
    const stream = fakeStream(track);
    const getUserMedia = vi.fn(async () => stream);
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } });
    vi.stubGlobal('MediaRecorder', FakeMediaRecorder);
    const recorder = new MediaRecorderCapture();
    await recorder.start();
    expect(getUserMedia).toHaveBeenCalledWith({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    expect(recorder.getStream()).toBe(stream);
    recorder.cancel();
    expect(track.stopped).toBe(true);
    expect(recorder.getStream()).toBeNull();
  });

  it('stop() resolves the captured audio and releases the tracks', async () => {
    const track = new FakeTrack();
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: async () => fakeStream(track) } });
    vi.stubGlobal('MediaRecorder', FakeMediaRecorder);
    const recorder = new MediaRecorderCapture();
    await recorder.start();
    const payload = await recorder.stop();
    expect(payload.mimeType).toBe('audio/webm;codecs=opus');
    expect(payload.base64).toBe(btoa('voice'));
    expect(track.stopped).toBe(true);
  });

  it('maps a denied permission prompt to a denied MicrophoneError', async () => {
    const denied = new DOMException('denied', 'NotAllowedError');
    vi.stubGlobal('navigator', {
      mediaDevices: {
        getUserMedia: async () => {
          throw denied;
        },
      },
    });
    vi.stubGlobal('MediaRecorder', FakeMediaRecorder);
    const recorder = new MediaRecorderCapture();
    await expect(recorder.start()).rejects.toMatchObject({ failure: 'denied' });
    await expect(recorder.start()).rejects.toBeInstanceOf(MicrophoneError);
  });
});
