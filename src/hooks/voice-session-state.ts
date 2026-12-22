import type { Language } from '@/lib/audio/types';
import type { DraftView, VoiceFailure } from '@/lib/api/voice-api';

/** Business and audio phases the screen renders. Status labels are derived from these plus the flags below. */
export type VoicePhase = 'idle' | 'requesting-mic' | 'listening' | 'processing' | 'speaking' | 'saved' | 'error';

export type VoiceFault = { message: string; action: 'retry' | 'new' | null };

export type VoiceUi = {
  phase: VoicePhase;
  language: Language;
  hasSession: boolean;
  /** Completed, cancelled or expired. Further turns are refused. */
  closed: boolean;
  /** The assistant asked a question and is waiting for the answer. */
  awaitingAnswer: boolean;
  micActive: boolean;
  micBlocked: boolean;
  transcript: string | null;
  reply: { text: string; language: Language } | null;
  draft: DraftView | null;
  balance: { customerName: string; amountPaise: number } | null;
  /** Set only when the server reports a committed transaction. */
  committedTransactionId: string | null;
  notice: string | null;
  fault: VoiceFault | null;
};

export type NoticeKey =
  | 'micDenied'
  | 'micUnavailable'
  | 'stale'
  | 'heardNothing'
  | 'repeatedReply'
  | 'recordFailed'
  | 'audioFailed';

export const MAX_TRANSCRIPT_CHARS = 500;
export const DEFAULT_LANGUAGE: Language = 'en-IN';
/** Hands-free listening ends back at idle after this long without speech. A speech start clears it. */
export const SILENCE_TIMEOUT_MS = 15_000;

export const NOTICE_COPY: Record<Language, Record<NoticeKey, string>> = {
  'en-IN': {
    micDenied: 'Microphone access is blocked. Type your message below, or allow the microphone in browser settings and tap Try microphone again.',
    micUnavailable: 'No microphone is available on this device. Type your message below.',
    stale: 'Your conversation was out of date, so it has been refreshed. Please say or type that again.',
    heardNothing: 'I did not catch that. Tap the microphone to try again, or type it.',
    repeatedReply: 'Tap the microphone to answer.',
    recordFailed: 'We could not record that. Tap the microphone to try again.',
    audioFailed: 'Audio could not play. The reply is shown on screen.',
  },
  'hi-IN': {
    micDenied: 'माइक की अनुमति बंद है। नीचे लिखकर भेजें, या ब्राउज़र सेटिंग में माइक चालू करके फिर कोशिश करें।',
    micUnavailable: 'इस डिवाइस में माइक नहीं मिला। नीचे लिखकर भेजें।',
    stale: 'यह बातचीत पुरानी हो गई थी, इसलिए ताज़ा कर दी गई है। कृपया फिर से बोलें या लिखें।',
    heardNothing: 'आवाज़ ठीक से समझ नहीं आई। फिर बोलने के लिए माइक दबाएं, या नीचे लिखें।',
    repeatedReply: 'जवाब देने के लिए माइक दबाएं।',
    recordFailed: 'आवाज़ रिकॉर्ड नहीं हो पाई। फिर कोशिश करने के लिए माइक दबाएं।',
    audioFailed: 'आवाज़ नहीं चल पाई। जवाब स्क्रीन पर दिख रहा है।',
  },
  'te-IN': {
    micDenied: 'మైక్ అనుమతి ఆపివేయబడింది. కింద టైప్ చేసి పంపండి, లేదా బ్రౌజర్ సెట్టింగ్స్‌లో మైక్ అనుమతించి మళ్లీ ప్రయత్నించండి.',
    micUnavailable: 'ఈ పరికరంలో మైక్ అందుబాటులో లేదు. కింద టైప్ చేసి పంపండి.',
    stale: 'ఈ సంభాషణ పాతదైంది, అందుకే తాజాగా చేశాను. దయచేసి మళ్లీ చెప్పండి లేదా టైప్ చేయండి.',
    heardNothing: 'మాట సరిగ్గా వినిపించలేదు. మళ్లీ చెప్పడానికి మైక్ నొక్కండి, లేదా టైప్ చేయండి.',
    repeatedReply: 'సమాధానం చెప్పడానికి మైక్ నొక్కండి.',
    recordFailed: 'రికార్డ్ కాలేదు. మళ్లీ ప్రయత్నించడానికి మైక్ నొక్కండి.',
    audioFailed: 'ఆడియో ప్లే కాలేదు. జవాబు స్క్రీన్‌పై కనిపిస్తోంది.',
  },
};

export const FAULT_COPY_BY_LANGUAGE: Record<Language, Record<VoiceFailure, VoiceFault>> = {
  'en-IN': {
    network: { message: 'Network problem. Check your connection, then try again.', action: 'retry' },
    unauthorized: { message: 'Your session is no longer valid. Start again.', action: 'new' },
    session_not_found: { message: 'We could not find this conversation. Start a new one.', action: 'new' },
    session_expired: { message: 'This conversation expired after 10 minutes without activity. Start a new one.', action: 'new' },
    session_closed: { message: 'This conversation is already finished. Start a new one.', action: 'new' },
    version_conflict: { message: 'Your conversation was out of date. Try again.', action: 'retry' },
    not_configured: { message: 'The voice service is not set up yet. Please try again later.', action: null },
    rate_limited: { message: 'Too many requests. Wait a moment, then try again.', action: 'retry' },
    server: { message: 'Something went wrong. Please try again.', action: 'retry' },
  },
  'hi-IN': {
    network: { message: 'इंटरनेट की दिक्कत है। कनेक्शन जांचें और फिर कोशिश करें।', action: 'retry' },
    unauthorized: { message: 'यह सत्र अब मान्य नहीं है। नई बातचीत शुरू करें।', action: 'new' },
    session_not_found: { message: 'यह बातचीत नहीं मिली। नई बातचीत शुरू करें।', action: 'new' },
    session_expired: { message: '10 मिनट से कोई काम न होने पर यह बातचीत खत्म हो गई। नई शुरू करें।', action: 'new' },
    session_closed: { message: 'यह बातचीत पूरी हो चुकी है। नई बातचीत शुरू करें।', action: 'new' },
    version_conflict: { message: 'यह बातचीत पुरानी हो गई थी। फिर कोशिश करें।', action: 'retry' },
    not_configured: { message: 'वॉइस सेवा अभी सेट नहीं है। कृपया थोड़ी देर बाद कोशिश करें।', action: null },
    rate_limited: { message: 'बहुत ज़्यादा बार कोशिश हो गई। थोड़ा रुककर फिर कोशिश करें।', action: 'retry' },
    server: { message: 'कुछ दिक्कत आ गई। कृपया फिर कोशिश करें।', action: 'retry' },
  },
  'te-IN': {
    network: { message: 'నెట్‌వర్క్ సమస్య ఉంది. కనెక్షన్ చూసి మళ్లీ ప్రయత్నించండి.', action: 'retry' },
    unauthorized: { message: 'ఈ సెషన్ చెల్లదు. కొత్త సంభాషణ మొదలుపెట్టండి.', action: 'new' },
    session_not_found: { message: 'ఈ సంభాషణ కనిపించలేదు. కొత్తది మొదలుపెట్టండి.', action: 'new' },
    session_expired: { message: '10 నిమిషాలు వాడకపోవడంతో ఈ సంభాషణ ముగిసింది. కొత్తది మొదలుపెట్టండి.', action: 'new' },
    session_closed: { message: 'ఈ సంభాషణ పూర్తయింది. కొత్తది మొదలుపెట్టండి.', action: 'new' },
    version_conflict: { message: 'ఈ సంభాషణ పాతదైంది. మళ్లీ ప్రయత్నించండి.', action: 'retry' },
    not_configured: { message: 'వాయిస్ సేవ ఇంకా సిద్ధంగా లేదు. కొద్దిసేపటి తర్వాత ప్రయత్నించండి.', action: null },
    rate_limited: { message: 'చాలా సార్లు ప్రయత్నించారు. కొంచెం ఆగి మళ్లీ ప్రయత్నించండి.', action: 'retry' },
    server: { message: 'ఏదో సమస్య వచ్చింది. దయచేసి మళ్లీ ప్రయత్నించండి.', action: 'retry' },
  },
};

export const MIC_DENIED_NOTICE = NOTICE_COPY['en-IN'].micDenied;
export const MIC_UNAVAILABLE_NOTICE = NOTICE_COPY['en-IN'].micUnavailable;
export const STALE_NOTICE = NOTICE_COPY['en-IN'].stale;
export const HEARD_NOTHING_NOTICE = NOTICE_COPY['en-IN'].heardNothing;
export const REPEATED_REPLY_NOTICE = NOTICE_COPY['en-IN'].repeatedReply;
export const RECORD_FAILED_NOTICE = NOTICE_COPY['en-IN'].recordFailed;
export const AUDIO_FAILED_NOTICE = NOTICE_COPY['en-IN'].audioFailed;

export const FAULT_COPY: Record<VoiceFailure, VoiceFault> = FAULT_COPY_BY_LANGUAGE['en-IN'];

export function noticeCopy(language: Language): Record<NoticeKey, string> {
  return NOTICE_COPY[language] ?? NOTICE_COPY['en-IN'];
}

export function faultCopy(failure: VoiceFailure, language: Language): VoiceFault {
  return (FAULT_COPY_BY_LANGUAGE[language] ?? FAULT_COPY_BY_LANGUAGE['en-IN'])[failure];
}

export function initialUi(language: Language): VoiceUi {
  return {
    phase: 'idle', language, hasSession: false, closed: false, awaitingAnswer: false, micActive: false, micBlocked: false,
    transcript: null, reply: null, draft: null, balance: null, committedTransactionId: null, notice: null, fault: null,
  };
}

export function micNotice(failure: 'denied' | 'unavailable', language: Language = 'en-IN'): string {
  const notices = noticeCopy(language);
  return failure === 'denied' ? notices.micDenied : notices.micUnavailable;
}
