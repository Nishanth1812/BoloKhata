import type { AudioPayload } from '@/modules/voice/ports';
import { SpeechError } from './errors';

/** One short spoken turn. The matching JSON body limit fits this much audio base64 plus overhead. */
export const MAX_AUDIO_BYTES = 1024 * 1024;
export const MAX_AUDIO_BASE64_CHARS = Math.ceil(MAX_AUDIO_BYTES / 3) * 4;

const EXTENSIONS: Record<string, string> = {
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
  'audio/wave': 'wav',
  'audio/mpeg': 'mp3',
  'audio/mp3': 'mp3',
  'audio/mpga': 'mpga',
  'audio/aac': 'aac',
  'audio/x-aac': 'aac',
  'audio/flac': 'flac',
  'audio/x-flac': 'flac',
  'audio/ogg': 'ogg',
  'audio/mp4': 'm4a',
  'audio/m4a': 'm4a',
  'audio/x-m4a': 'm4a',
  'audio/aiff': 'aiff',
  'audio/x-aiff': 'aiff',
  'audio/amr': 'amr',
  'audio/wma': 'wma',
  'audio/x-ms-wma': 'wma',
  'audio/webm': 'webm',
};

/** Full set accepted by the transcribe route: the formats Sarvam documents plus Groq's `mpga`. */
export const SUPPORTED_AUDIO_MIME_TYPES: readonly string[] = Object.keys(EXTENSIONS);

/** Sarvam STT formats (docs.sarvam.ai speech-to-text REST: WAV, MP3, AAC, FLAC, OGG/Opus, M4A/MP4, AIFF, AMR, WMA, WebM). */
export const SARVAM_AUDIO_MIME_TYPES: ReadonlySet<string> = new Set([
  'audio/wav', 'audio/x-wav', 'audio/wave', 'audio/mpeg', 'audio/mp3', 'audio/aac', 'audio/x-aac',
  'audio/flac', 'audio/x-flac', 'audio/ogg', 'audio/mp4', 'audio/m4a', 'audio/x-m4a', 'audio/aiff',
  'audio/x-aiff', 'audio/amr', 'audio/wma', 'audio/x-ms-wma', 'audio/webm',
]);

/** Groq transcription formats (console.groq.com speech-to-text: flac, mp3, mp4, mpeg, mpga, m4a, ogg, wav, webm). */
export const GROQ_AUDIO_MIME_TYPES: ReadonlySet<string> = new Set([
  'audio/wav', 'audio/x-wav', 'audio/wave', 'audio/mpeg', 'audio/mp3', 'audio/mpga', 'audio/flac',
  'audio/x-flac', 'audio/ogg', 'audio/mp4', 'audio/m4a', 'audio/x-m4a', 'audio/webm',
]);

/** MediaRecorder mime types carry a codec parameter (`audio/webm;codecs=opus`); compare the bare type. */
export function normalizeMimeType(mimeType: string): string {
  return mimeType.split(';', 1)[0]!.trim().toLowerCase();
}

export function isSupportedAudioMimeType(mimeType: string): boolean {
  return EXTENSIONS[normalizeMimeType(mimeType)] !== undefined;
}

export function audioFileName(mimeType: string): string {
  return `audio.${EXTENSIONS[normalizeMimeType(mimeType)] ?? 'bin'}`;
}

const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

/** Strict canonical base64 (standard alphabet, padded, %4 length), decoded size within the cap. */
export function isValidBase64Audio(base64: string, maxBytes: number = MAX_AUDIO_BYTES): boolean {
  if (!base64 || base64.length % 4 !== 0 || !BASE64.test(base64)) return false;
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  if (base64.length / 4 * 3 - padding > maxBytes) return false;
  try {
    return decodeBase64(base64).byteLength <= maxBytes;
  } catch {
    return false;
  }
}

function decodeBase64(base64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  // Reject non-canonical encodings atob would otherwise tolerate.
  if (btoa(binary) !== base64) throw new SpeechError('invalid_audio');
  return bytes;
}

/** Validates mime type, base64, and the size cap, then returns provider-ready bytes. No audio is logged. */
export function audioToBlob(
  audio: AudioPayload,
  supportedMimeTypes: ReadonlySet<string>,
  maxBytes: number = MAX_AUDIO_BYTES,
): Blob {
  const mimeType = normalizeMimeType(audio.mimeType);
  if (!supportedMimeTypes.has(mimeType)) throw new SpeechError('unsupported_media_type');
  if (!audio.base64 || audio.base64.length % 4 !== 0 || !BASE64.test(audio.base64)) {
    throw new SpeechError('invalid_audio');
  }
  const padding = audio.base64.endsWith('==') ? 2 : audio.base64.endsWith('=') ? 1 : 0;
  if (audio.base64.length / 4 * 3 - padding > maxBytes) throw new SpeechError('payload_too_large');
  let bytes: Uint8Array<ArrayBuffer>;
  try {
    bytes = decodeBase64(audio.base64);
  } catch (error) {
    if (error instanceof SpeechError) throw error;
    throw new SpeechError('invalid_audio');
  }
  if (bytes.byteLength === 0) throw new SpeechError('invalid_audio');
  if (bytes.byteLength > maxBytes) throw new SpeechError('payload_too_large');
  return new Blob([bytes], { type: mimeType });
}
