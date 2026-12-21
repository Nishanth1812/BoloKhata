// @vitest-environment jsdom
import { act, useEffect, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createFakePlayer, createFakeVad, createScriptedRecorder, createScriptedSpeech } from '@/lib/audio/fakes';
import type { AudioPayload, VoiceAdapters, VoicePlayer } from '@/lib/audio/types';
import { SILENCE_TIMEOUT_MS, useVoiceSession } from '@/hooks/use-voice-session';
import { faultCopy, noticeCopy } from '@/hooks/voice-session-state';
import { apiError, findButton, installApi, json, press, primaryButton, renderScreen, selectLanguage, statusText, tick, view, waitFor } from './harness';

const REPLY_AUDIO: AudioPayload = { mimeType: 'audio/mpeg', base64: 'QUJD' };

/** Player whose playback stays pending until the test releases it. */
function heldPlayer() {
  let release: () => void = () => undefined;
  const player = {
    played: [] as AudioPayload[],
    spoken: [] as { text: string; language: string }[],
    stopped: 0,
    play(audio: AudioPayload) {
      player.played.push(audio);
      return new Promise<void>((resolve) => {
        release = resolve;
      });
    },
    async speak(text: string, language: 'hi-IN' | 'te-IN' | 'en-IN') {
      player.spoken.push({ text, language });
      await new Promise<void>((resolve) => {
        release = resolve;
      });
    },
    stop() {
      player.stopped += 1;
    },
    finish() {
      release();
    },
  };
  return player;
}

afterEach(() => {
  vi.useRealTimers();
});

/** Clicks the primary control and lets the mocked API promises settle while fake timers are installed. */
async function tapWithFakeTimers(container: HTMLElement) {
  await act(async () => {
    primaryButton(container).click();
  });
  for (let i = 0; i < 10; i += 1) {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
  }
}

/** Screen copy follows the chosen language, so these tests assert it in English. */
async function renderEnglish(adapters: VoiceAdapters) {
  const screen = renderScreen(adapters);
  await selectLanguage(screen.container, 'en-IN');
  return screen;
}

describe('hands-free voice flow', () => {
  it('auto-stops the recorder when voice activity ends speech, without a tap', async () => {
    const recorder = createScriptedRecorder();
    const vad = createFakeVad();
    const api = installApi({
      'POST /api/voice/session': [json(201, view())],
      'POST /api/voice/turn': [json(200, view({ version: 2, state: 'Clarification', reply: { text: 'Kitne rupaye?' }, listenAfterSpeak: false }))],
    });
    const { container } = await renderEnglish({ recorder, speech: createScriptedSpeech(['Ramesh ko 500']), player: createFakePlayer(), vad });
    await press(primaryButton(container));
    expect(statusText(container)).toContain('Listening');
    expect(vad.log.active).toBe(true);

    await act(async () => vad.triggerSpeechEnd());
    await waitFor(() => expect(api.count('POST /api/voice/turn')).toBe(1));
    expect(recorder.log.stops).toBe(1);
    expect(recorder.log.active).toBe(false);
    expect(vad.log.active).toBe(false);
    expect(container.textContent).toContain('Kitne rupaye?');
  });

  it('does not listen during the greeting playback, then resumes hands-free afterwards', async () => {
    const recorder = createScriptedRecorder();
    const vad = createFakeVad();
    const player = heldPlayer();
    installApi({
      'POST /api/voice/session': [
        json(201, view({ state: 'Listening', reply: { text: 'Bolo, kya karna hai?' }, audio: REPLY_AUDIO })),
      ],
    });
    const { container } = await renderEnglish({ recorder, speech: createScriptedSpeech(), player, vad });
    await press(primaryButton(container));
    expect(statusText(container)).toContain('Speaking');
    expect(recorder.log.active).toBe(false);
    expect(vad.log.active).toBe(false);

    await act(async () => player.finish());
    await waitFor(() => expect(vad.log.active).toBe(true));
    expect(statusText(container)).toContain('Listening');
    expect(recorder.log.starts).toBe(2);
  });

  it('resumes listening after spoken audio when the server asks to listen after speak', async () => {
    const recorder = createScriptedRecorder();
    const vad = createFakeVad();
    const player = heldPlayer();
    installApi({
      'POST /api/voice/session': [json(201, view())],
      'POST /api/voice/turn': [json(200, view({ version: 2, state: 'Clarification', reply: { text: 'Kitne rupaye?' }, audio: REPLY_AUDIO }))],
    });
    const { container } = await renderEnglish({ recorder, speech: createScriptedSpeech(['Ramesh ko 500']), player, vad });
    await press(primaryButton(container));
    await act(async () => vad.triggerSpeechEnd());
    await waitFor(() => expect(statusText(container)).toContain('Speaking'));
    expect(vad.log.active).toBe(false);
    expect(recorder.log.active).toBe(false);

    await act(async () => player.finish());
    await waitFor(() => expect(vad.log.active).toBe(true));
    expect(statusText(container)).toContain('Needs your answer');
  });

  it('speaks a text-only reply through the player fallback instead of staying silent', async () => {
    const recorder = createScriptedRecorder();
    const vad = createFakeVad();
    const player = heldPlayer();
    installApi({
      'POST /api/voice/session': [json(201, view({ language: 'te-IN' }))],
      'POST /api/voice/turn': [json(200, view({ version: 2, language: 'te-IN', state: 'Clarification', reply: { text: 'Entha?' } }))],
    });
    const { container } = await renderEnglish({ recorder, speech: createScriptedSpeech(['Ramesh ki 500']), player, vad });
    await press(primaryButton(container));
    await act(async () => vad.triggerSpeechEnd());
    await waitFor(() => expect(player.spoken).toEqual([{ text: 'Entha?', language: 'te-IN' }]));
    expect(player.played).toEqual([]);
    expect(statusText(container)).toContain('Speaking');
    expect(recorder.log.active).toBe(false);

    await act(async () => player.finish());
    await waitFor(() => expect(statusText(container)).toContain('Needs your answer'));
    expect(vad.log.active).toBe(true);
  });

  it('keeps a committed result when the spoken fallback fails after the commit', async () => {
    const failingSpeak: VoicePlayer = {
      play: async () => undefined,
      speak: async () => {
        throw new Error('speech synthesis unavailable');
      },
      stop: () => undefined,
    };
    installApi({
      'POST /api/voice/session': [json(201, view())],
      'POST /api/voice/turn': [json(200, view({
        version: 2, state: 'Completed', reply: { text: 'Recorded.' }, committedTransactionId: 'tx-9',
        balance: { customerName: 'Ramesh', amountPaise: 50000 }, listenAfterSpeak: false,
      }))],
    });
    const { container } = await renderEnglish({ recorder: createScriptedRecorder(), speech: createScriptedSpeech(['Ramesh ko 500']), player: failingSpeak });
    await press(primaryButton(container));
    await tick();
    // Drive the turn by voice so no typed transcript masks the playback path.
    await press(findButton(container, 'Done speaking'));
    expect(container.querySelector('#saved-heading')?.textContent).toBe('Saved');
    expect(container.textContent).toContain('Ramesh owes ₹500');
  });

  it('returns to idle and releases the microphone after the silence timeout', async () => {
    const recorder = createScriptedRecorder();
    const vad = createFakeVad();
    installApi({ 'POST /api/voice/session': [json(201, view())] });
    const { container } = await renderEnglish({ recorder, speech: createScriptedSpeech(), player: createFakePlayer(), vad });
    // Fake timers must be installed before the tap so the armed silence timer is the fake one.
    vi.useFakeTimers();
    await tapWithFakeTimers(container);
    expect(statusText(container)).toContain('Listening');

    await act(async () => {
      await vi.advanceTimersByTimeAsync(SILENCE_TIMEOUT_MS + 1);
    });
    vi.useRealTimers();
    await tick();
    expect(statusText(container)).toContain('Ready');
    expect(container.textContent).toContain('did not catch that');
    expect(recorder.log.active).toBe(false);
    expect(vad.log.active).toBe(false);
  });

  it('a detected speech start cancels the silence timeout', async () => {
    const recorder = createScriptedRecorder();
    const vad = createFakeVad();
    installApi({ 'POST /api/voice/session': [json(201, view())] });
    const { container } = await renderEnglish({ recorder, speech: createScriptedSpeech(), player: createFakePlayer(), vad });
    vi.useFakeTimers();
    await tapWithFakeTimers(container);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(SILENCE_TIMEOUT_MS - 1000);
    });
    await act(async () => vad.triggerSpeechStart());
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });
    vi.useRealTimers();
    await tick();
    expect(statusText(container)).toContain('Listening');
    expect(recorder.log.active).toBe(true);
    expect(vad.log.active).toBe(true);
  });

  it('releases the microphone and voice detection on end conversation and on unmount', async () => {
    const recorder = createScriptedRecorder();
    const vad = createFakeVad();
    installApi({ 'POST /api/voice/session': [json(201, view()), json(201, view())] });
    const screen = await renderEnglish({ recorder, speech: createScriptedSpeech(), player: createFakePlayer(), vad });
    await press(primaryButton(screen.container));
    expect(vad.log.active).toBe(true);
    await press(findButton(screen.container, 'End conversation'));
    expect(recorder.log.active).toBe(false);
    expect(vad.log.active).toBe(false);

    await press(primaryButton(screen.container));
    expect(vad.log.active).toBe(true);
    screen.unmount();
    await tick();
    expect(recorder.log.active).toBe(false);
    expect(vad.log.active).toBe(false);
    expect(vad.log.disposes).toBeGreaterThan(0);
  });

  it('an empty transcript asks for a repeat instead of sending a turn', async () => {
    const recorder = createScriptedRecorder();
    const vad = createFakeVad();
    const api = installApi({ 'POST /api/voice/session': [json(201, view())] });
    const { container } = await renderEnglish({ recorder, speech: createScriptedSpeech(['   ']), player: createFakePlayer(), vad });
    await press(primaryButton(container));
    await act(async () => vad.triggerSpeechEnd());
    await waitFor(() => expect(statusText(container)).toContain('Ready'));
    expect(container.textContent).toContain('did not catch that');
    expect(api.count('POST /api/voice/turn')).toBe(0);
  });

  it('uploads the VAD WAV segment directly and cancels MediaRecorder instead of stopping it', async () => {
    const recorder = createScriptedRecorder();
    const vad = createFakeVad();
    const seen: AudioPayload[] = [];
    const speech = {
      async transcribe(audio: AudioPayload) {
        seen.push(audio);
        return 'Ramesh ko 500';
      },
    };
    const api = installApi({
      'POST /api/voice/session': [json(201, view())],
      'POST /api/voice/turn': [json(200, view({ version: 2, state: 'Clarification', reply: { text: 'Kitne?' }, listenAfterSpeak: false }))],
    });
    const vadAudio: AudioPayload = { mimeType: 'audio/wav', base64: 'UklGRg==' };
    const { container } = await renderEnglish({ recorder, speech, player: createFakePlayer(), vad });
    await press(primaryButton(container));
    await act(async () => vad.triggerSpeechEnd(vadAudio));
    await waitFor(() => expect(api.count('POST /api/voice/turn')).toBe(1));
    expect(seen).toEqual([vadAudio]);
    expect(recorder.log.stops).toBe(0);
    expect(recorder.log.cancels).toBeGreaterThanOrEqual(1);
    expect(recorder.log.active).toBe(false);
  });

  it('stops auto-reopening the mic on repeated turn replies and resets on a different reply', async () => {
    const recorder = createScriptedRecorder();
    const vad = createFakeVad();
    installApi({
      'POST /api/voice/session': [json(201, view())],
      'POST /api/voice/turn': [
        json(200, view({ version: 2, state: 'Clarification', reply: { text: 'Please repeat.' }, listenAfterSpeak: true })),
        json(200, view({ version: 3, state: 'Clarification', reply: { text: 'Please repeat.' }, listenAfterSpeak: true })),
        json(200, view({ version: 4, state: 'Clarification', reply: { text: 'How much?' }, listenAfterSpeak: true })),
      ],
    });
    let sessionRef: ReturnType<typeof useVoiceSession> | null = null;
    const adapters: VoiceAdapters = {
      recorder,
      speech: createScriptedSpeech(['noise 1', 'noise 2', 'Ramesh']),
      player: createFakePlayer(),
      vad,
    };
    function Probe() {
      const session = useVoiceSession(adapters);
      sessionRef = session;
      return null;
    }
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => { root.render(<Probe />); });
    await act(async () => sessionRef!.start('hi-IN'));
    await waitFor(() => expect(vad.log.active).toBe(true));

    // First "Please repeat." re-opens listening.
    await act(async () => vad.triggerSpeechEnd());
    await waitFor(() => expect(sessionRef!.ui.reply?.text).toBe('Please repeat.'));
    await waitFor(() => expect(vad.log.active).toBe(true));

    // Second identical reply stops auto-reopen and asks the user to tap the mic.
    await act(async () => vad.triggerSpeechEnd());
    await waitFor(() => expect(sessionRef!.ui.notice).toBe(noticeCopy('hi-IN').repeatedReply));
    expect(sessionRef!.ui.phase).toBe('idle');
    expect(sessionRef!.ui.micActive).toBe(false);
    expect(vad.log.active).toBe(false);
    expect(recorder.log.active).toBe(false);

    // User manually taps mic and gets a different reply, which resets repeat tracking.
    await act(async () => sessionRef!.enableMicrophone());
    await waitFor(() => expect(vad.log.active).toBe(true));
    await act(async () => vad.triggerSpeechEnd());
    await waitFor(() => expect(sessionRef!.ui.reply?.text).toBe('How much?'));
    await waitFor(() => expect(vad.log.active).toBe(true));

    await act(async () => root.unmount());
    container.remove();
  });

  it('preloads VAD on mount without opening the mic and ignores preload errors', async () => {
    const recorder = createScriptedRecorder();
    const preload = vi.fn(() => { throw new Error('preload failed'); });
    const vad = { ...createFakeVad(), preload };
    installApi({ 'POST /api/voice/session': [json(201, view())] });
    let sessionRef: ReturnType<typeof useVoiceSession> | null = null;
    const adapters: VoiceAdapters = { recorder, speech: createScriptedSpeech(), player: createFakePlayer(), vad };
    function Probe() {
      const session = useVoiceSession(adapters);
      sessionRef = session;
      return null;
    }
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => { root.render(<Probe />); });
    await tick();
    expect(preload).toHaveBeenCalledTimes(1);
    expect(recorder.log.starts).toBe(0);
    await act(async () => sessionRef!.start('hi-IN'));
    await waitFor(() => expect(sessionRef!.ui.phase).toBe('listening'));

    await act(async () => root.unmount());
    container.remove();
  });

  it('subscribeLevel emits clamped levels without re-rendering and emits one 0 when listening stops', async () => {
    const recorder = createScriptedRecorder();
    const vad = createFakeVad();
    installApi({
      'POST /api/voice/session': [json(201, view())],
      'POST /api/voice/turn': [json(200, view({ version: 2, state: 'Clarification', reply: { text: 'Ok' }, listenAfterSpeak: false }))],
    });
    const levels: number[] = [];
    let renders = 0;
    let sessionRef: ReturnType<typeof useVoiceSession> | null = null;
    const adapters: VoiceAdapters = { recorder, speech: createScriptedSpeech(['Ramesh']), player: createFakePlayer(), vad };

    function Probe() {
      renders += 1;
      const session = useVoiceSession(adapters);
      const ref = useRef(session);
      ref.current = session;
      sessionRef = session;
      const { subscribeLevel } = session;
      useEffect(() => subscribeLevel((level) => levels.push(level)), [subscribeLevel]);
      return null;
    }

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => {
      root.render(<Probe />);
    });
    await act(async () => sessionRef!.start('hi-IN'));
    await waitFor(() => expect(vad.log.active).toBe(true));

    const rendersBeforeLevels = renders;
    act(() => {
      vad.triggerLevel(0.4);
      vad.triggerLevel(1.5);
      vad.triggerLevel(-0.2);
    });
    expect(levels).toEqual([0.4, 1, 0]);
    expect(renders).toBe(rendersBeforeLevels);

    await act(async () => vad.triggerSpeechEnd());
    await waitFor(() => expect(vad.log.active).toBe(false));
    expect(levels).toEqual([0.4, 1, 0, 0]);

    await act(async () => root.unmount());
    container.remove();
  });

  it('exposes ui.draft during speaking and clears it on end and non-confirmation states', async () => {
    const recorder = createScriptedRecorder();
    const vad = createFakeVad();
    const player = heldPlayer();
    const draft = { customerName: 'Ramesh', amountPaise: 45000, priorBalancePaise: 80000, isNewCustomer: false };
    installApi({
      'POST /api/voice/session': [
        json(201, view({ draft: null })),
        json(201, view({ draft: null })),
      ],
      'POST /api/voice/turn': [
        json(200, view({
          version: 2,
          state: 'AwaitingConfirmation',
          reply: { text: 'Ramesh ka 800 rupaye baaki hai. 450 aur jodne par 1,250. Jod doon?' },
          audio: REPLY_AUDIO,
          draft,
        })),
        json(200, view({
          version: 3,
          state: 'Completed',
          reply: { text: 'Saved.' },
          committedTransactionId: 'tx-1',
          draft,
          listenAfterSpeak: false,
        })),
      ],
    });
    let sessionRef: ReturnType<typeof useVoiceSession> | null = null;
    const adapters: VoiceAdapters = { recorder, speech: createScriptedSpeech(['Ramesh ko 450', 'haan']), player, vad };
    function Probe() {
      sessionRef = useVoiceSession(adapters);
      return null;
    }
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => { root.render(<Probe />); });
    await act(async () => sessionRef!.start('hi-IN'));
    expect(sessionRef!.ui.draft).toBeNull();

    await act(async () => vad.triggerSpeechEnd());
    await waitFor(() => expect(sessionRef!.ui.phase).toBe('speaking'));
    expect(sessionRef!.ui.draft).toEqual(draft);

    await act(async () => player.finish());
    await waitFor(() => expect(sessionRef!.ui.phase).toBe('listening'));
    expect(sessionRef!.ui.draft).toEqual(draft);

    await act(async () => sessionRef!.end());
    expect(sessionRef!.ui.draft).toBeNull();

    await act(async () => sessionRef!.start('hi-IN'));
    await waitFor(() => expect(vad.log.active).toBe(true));
    await act(async () => vad.triggerSpeechEnd());
    await waitFor(() => expect(sessionRef!.ui.phase).toBe('speaking'));
    expect(sessionRef!.ui.draft).toBeNull();
    await act(async () => player.finish());
    await waitFor(() => expect(sessionRef!.ui.phase).toBe('saved'));
    expect(sessionRef!.ui.draft).toBeNull();

    await act(async () => root.unmount());
    container.remove();
  });

  it.each(['hi-IN', 'te-IN', 'en-IN'] as const)('localizes notices and fault messages for %s', async (lang) => {
    const recorder = createScriptedRecorder();
    const vad = createFakeVad();
    installApi({
      'POST /api/voice/session': [
        json(201, view({ language: lang })),
        apiError(429, 'rate_limited'),
      ],
    });
    let sessionRef: ReturnType<typeof useVoiceSession> | null = null;
    const adapters: VoiceAdapters = { recorder, speech: createScriptedSpeech(['   ']), player: createFakePlayer(), vad };
    function Probe() {
      sessionRef = useVoiceSession(adapters);
      return null;
    }
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => { root.render(<Probe />); });
    await act(async () => sessionRef!.setLanguage(lang));
    await act(async () => sessionRef!.start(lang));
    await waitFor(() => expect(vad.log.active).toBe(true));

    await act(async () => vad.triggerSpeechEnd());
    await waitFor(() => expect(sessionRef!.ui.notice).toBe(noticeCopy(lang).heardNothing));

    await act(async () => sessionRef!.newConversation());
    await waitFor(() => expect(sessionRef!.ui.fault).toEqual(faultCopy('rate_limited', lang)));

    await act(async () => root.unmount());
    container.remove();
  });
});
