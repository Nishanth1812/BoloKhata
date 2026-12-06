import { MediaRecorderCapture } from './media-recorder';
import { BrowserVoicePlayer } from './player';
import { HttpTranscriber } from './transcribe';
import type { VoiceAdapters } from './types';
import { SileroVadDetector } from './vad';

/**
 * The real browser adapters. Construction touches no devices and loads no models; the microphone and
 * voice activity detection start only when the session hook asks for them after a tap.
 */
export function createBrowserAdapters(options: { vadAssetBasePath?: string } = {}): VoiceAdapters {
  const recorder = new MediaRecorderCapture();
  return {
    recorder,
    speech: new HttpTranscriber(),
    player: new BrowserVoicePlayer(),
    vad: new SileroVadDetector(() => recorder.getStream(), { assetBasePath: options.vadAssetBasePath }),
  };
}
