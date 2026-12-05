import { getLimiters, getSpeechToText } from '@/server/container';
import { transcribeBody } from '@/server/api-schemas';
import { HttpError, NotConfiguredError } from '@/server/errors';
import { jsonResponse, MAX_TRANSCRIBE_BODY_BYTES, readJson, toErrorResponse } from '@/server/http';
import { requireWorkspace } from '@/server/workspace';
import { SpeechError } from '@/modules/speech';

export const dynamic = 'force-dynamic';

/** Maps typed speech failures to fixed client-safe responses. Provider text never reaches the caller. */
function speechHttpError(error: SpeechError): Error {
  switch (error.code) {
    case 'not_configured': return new NotConfiguredError('speech');
    case 'payload_too_large': return new HttpError(413, 'payload_too_large', 'Audio is too large.');
    case 'unsupported_media_type':
    case 'invalid_audio':
    case 'invalid_request': return new HttpError(400, 'invalid_request', 'Audio is invalid.');
    default: return new HttpError(502, 'speech_provider_error', 'Speech transcription failed. Please try again.');
  }
}

/**
 * Transcribes one recorded utterance. An empty transcript is a successful response:
 * the client asks the user to repeat and nothing is guessed. Provider credentials stay
 * server-side; composition and fallback live in `getSpeechToText`.
 */
export async function POST(request: Request): Promise<Response> {
  try {
    const workspaceId = requireWorkspace(request);
    getLimiters().transcribe.check(workspaceId);
    const body = await readJson(request, transcribeBody, MAX_TRANSCRIBE_BODY_BYTES);
    let transcript: string;
    try {
      transcript = await getSpeechToText().transcribe(body.audio, body.language);
    } catch (error) {
      if (error instanceof SpeechError) throw speechHttpError(error);
      throw error;
    }
    return jsonResponse({ transcript });
  } catch (error) {
    return toErrorResponse(error);
  }
}
