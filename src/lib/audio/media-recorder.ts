import { type AudioPayload, type VoiceRecorder, MicrophoneError } from './types';

/**
 * Browser MediaRecorder capture over a microphone stream with echo cancellation, noise suppression and
 * auto gain control. The same stream can feed the voice activity detector via getStream(). It has not
 * been exercised on a real microphone in this repository.
 */
export class MediaRecorderCapture implements VoiceRecorder {
  private stream: MediaStream | null = null;
  private recorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];

  async start(): Promise<void> {
    if (this.stream) return;
    if (typeof MediaRecorder === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      throw new MicrophoneError('unavailable');
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
    } catch (error) {
      const denied = error instanceof DOMException && (error.name === 'NotAllowedError' || error.name === 'SecurityError');
      throw new MicrophoneError(denied ? 'denied' : 'unavailable');
    }
    const mimeType = pickMimeType();
    const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    this.chunks = [];
    recorder.ondataavailable = (event: BlobEvent) => {
      if (event.data.size > 0) this.chunks.push(event.data);
    };
    recorder.start();
    this.stream = stream;
    this.recorder = recorder;
  }

  stop(): Promise<AudioPayload> {
    const recorder = this.recorder;
    if (!recorder) return Promise.reject(new MicrophoneError('unavailable'));
    return new Promise<AudioPayload>((resolve, reject) => {
      recorder.onstop = () => {
        const type = recorder.mimeType || 'audio/webm';
        const blob = new Blob(this.chunks, { type });
        this.release();
        blobToBase64(blob).then((base64) => resolve({ mimeType: type, base64 }), reject);
      };
      recorder.onerror = () => {
        this.release();
        reject(new MicrophoneError('unavailable'));
      };
      try {
        recorder.stop();
      } catch {
        this.release();
        reject(new MicrophoneError('unavailable'));
      }
    });
  }

  /** The live capture stream, or null when idle. Lets voice activity detection share this microphone. */
  getStream(): MediaStream | null {
    return this.stream;
  }

  cancel(): void {
    const recorder = this.recorder;
    if (recorder) {
      recorder.onstop = null;
      recorder.onerror = null;
      if (recorder.state !== 'inactive') recorder.stop();
    }
    this.release();
  }

  private release(): void {
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = null;
    this.recorder = null;
    this.chunks = [];
  }
}

function pickMimeType(): string | undefined {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') return undefined;
  return ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find((type) => MediaRecorder.isTypeSupported(type));
}

async function blobToBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const CHUNK = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(binary);
}
