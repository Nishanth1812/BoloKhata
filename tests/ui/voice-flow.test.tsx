// @vitest-environment jsdom
import { act } from 'react';
import { describe, expect, it } from 'vitest';
import { createFakePlayer, createScriptedRecorder, createScriptedSpeech } from '@/lib/audio/fakes';
import { type AudioPayload, MicrophoneError, type VoicePlayer, type VoiceRecorder } from '@/lib/audio/types';
import {
  SESSION_ID,
  apiError,
  findButton,
  installApi,
  json,
  openTyping,
  press,
  primaryButton,
  renderScreen,
  selectLanguage,
  statusText,
  tick,
  typeInto,
  view,
  waitFor,
} from './harness';

const REPLY_AUDIO: AudioPayload = { mimeType: 'audio/mpeg', base64: 'QUJD' };

/** Player whose playback stays pending until the test releases it. */
function heldPlayer() {
  let release: () => void = () => undefined;
  const player = {
    played: [] as AudioPayload[],
    stopped: 0,
    play(audio: AudioPayload) {
      player.played.push(audio);
      return new Promise<void>((resolve) => {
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

function deniedRecorder(): VoiceRecorder & { log: { active: boolean; cancels: number } } {
  const recorder = createScriptedRecorder();
  return { ...recorder, start: async () => { throw new MicrophoneError('denied'); } };
}

describe('voice conversation flow', () => {
  it('speaks the reply, then resumes listening with the version the session last returned', async () => {
    const adapters = { recorder: createScriptedRecorder(), speech: createScriptedSpeech(['Ramesh ko 500 udhaar']), player: createFakePlayer() };
    const api = installApi({
      'POST /api/voice/session': [json(201, view({ language: 'en-IN', version: 4 }))],
      'POST /api/voice/turn': [json(200, view({ language: 'en-IN', version: 5, state: 'Clarification', reply: { text: 'Kitne rupaye?' }, audio: REPLY_AUDIO }))],
    });
    const { container } = renderScreen(adapters);
    await selectLanguage(container, 'en-IN');
    await press(primaryButton(container));
    expect(statusText(container)).toContain('Listening');

    await press(findButton(container, 'Done speaking'));
    expect(api.lastBody('POST /api/voice/turn')).toEqual({ sessionId: SESSION_ID, version: 4, transcript: 'Ramesh ko 500 udhaar' });
    expect(container.textContent).toContain('Kitne rupaye?');
    expect(adapters.player.played).toEqual([REPLY_AUDIO]);
    expect(adapters.recorder.log.starts).toBe(2);
    expect(statusText(container)).toContain('Needs your answer');
  });

  it('does not capture while reply audio plays', async () => {
    const recorder = createScriptedRecorder();
    const player = heldPlayer();
    installApi({
      'POST /api/voice/session': [json(201, view({ language: 'en-IN' }))],
      'POST /api/voice/turn': [json(200, view({ language: 'en-IN', version: 2, state: 'Clarification', reply: { text: 'Kitne rupaye?' }, audio: REPLY_AUDIO }))],
    });
    const { container } = renderScreen({ recorder, speech: createScriptedSpeech(['Ramesh ko 500']), player });
    await selectLanguage(container, 'en-IN');
    await press(primaryButton(container));
    await press(findButton(container, 'Done speaking'));
    expect(statusText(container)).toContain('Speaking');
    expect(recorder.log.starts).toBe(1);
    const micBtn = primaryButton(container);
    expect(micBtn.className).not.toMatch(/opacity-/);
    expect(micBtn.querySelector('svg path[d="M11 5L6 9H3v6h3l5 4V5z"]')).toBeTruthy();

    await act(async () => player.finish());
    await waitFor(() => expect(recorder.log.starts).toBe(2));
    expect(statusText(container)).toContain('Needs your answer');
  });

  it('shows Saved and the balance only when the server reports a committed transaction', async () => {
    const adapters = { recorder: createScriptedRecorder(), speech: createScriptedSpeech(['Ramesh ko 500']), player: createFakePlayer() };
    installApi({
      'POST /api/voice/session': [json(201, view({ language: 'en-IN' }))],
      'POST /api/voice/turn': [json(200, view({
        language: 'en-IN', version: 2, state: 'Completed', reply: { text: 'Recorded.' }, committedTransactionId: 'tx-1',
        balance: { customerName: 'Ramesh', amountPaise: 50000 }, listenAfterSpeak: false,
      }))],
    });
    const { container } = renderScreen(adapters);
    await selectLanguage(container, 'en-IN');
    await press(primaryButton(container));
    await press(findButton(container, 'Done speaking'));
    expect(container.querySelector('#saved-heading')?.textContent).toBe('Saved');
    expect(container.textContent).toContain('Ramesh owes ₹500');
    expect(findButton(container, 'Start a new conversation')).toBeTruthy();
    expect(adapters.recorder.log.starts).toBe(1);
  });

  it('never shows Saved without a committed transaction, even for a balance enquiry', async () => {
    installApi({
      'POST /api/voice/session': [json(201, view({ language: 'en-IN' }))],
      'POST /api/voice/turn': [
        json(200, view({ language: 'en-IN', version: 2, state: 'AwaitingConfirmation', reply: { text: 'Sahi hai?' }, listenAfterSpeak: false })),
        json(200, view({ language: 'en-IN', version: 3, state: 'Completed', reply: { text: 'Ramesh ka balance.' }, balance: { customerName: 'Ramesh', amountPaise: -2000 }, listenAfterSpeak: false })),
      ],
    });
    const { container } = renderScreen({ recorder: createScriptedRecorder(), speech: createScriptedSpeech(), player: createFakePlayer() });
    await selectLanguage(container, 'en-IN');
    await press(primaryButton(container));
    typeInto(await openTyping(container), 'Ramesh ko 20 udhaar');
    await press(findButton(container, 'Send'));
    expect(statusText(container)).toContain('Needs your answer');
    expect(container.querySelector('#saved-heading')).toBeNull();
    expect(container.textContent).not.toContain('Saved');

    typeInto(await openTyping(container), 'Ramesh ka balance');
    await press(findButton(container, 'Send'));
    expect(container.textContent).toContain('Ramesh has ₹20 advance');
    expect(container.querySelector('#saved-heading')).toBeNull();
    expect(container.textContent).not.toContain('Saved');
  });

  it('keeps a committed result on screen when playback fails', async () => {
    const failingPlayer: VoicePlayer = { play: async () => { throw new Error('playback failed'); }, stop: () => undefined };
    installApi({
      'POST /api/voice/session': [json(201, view({ language: 'en-IN' }))],
      'POST /api/voice/turn': [json(200, view({
        language: 'en-IN', version: 2, state: 'Completed', reply: { text: 'Recorded.' }, audio: REPLY_AUDIO, committedTransactionId: 'tx-2',
        balance: { customerName: 'Ramesh', amountPaise: 50000 }, listenAfterSpeak: false,
      }))],
    });
    const { container } = renderScreen({ recorder: createScriptedRecorder(), speech: createScriptedSpeech(), player: failingPlayer });
    await selectLanguage(container, 'en-IN');
    await press(primaryButton(container));
    typeInto(await openTyping(container), 'Ramesh ko 500');
    await press(findButton(container, 'Send'));
    expect(container.textContent).toContain('Recorded.');
    expect(container.querySelector('#saved-heading')?.textContent).toBe('Saved');
    expect(container.textContent).toContain('Ramesh owes ₹500');
  });

  it('a version conflict refreshes the session, says so, and the next turn uses the refreshed version', async () => {
    const api = installApi({
      'POST /api/voice/session': [json(201, view({ language: 'en-IN', version: 1 }))],
      'POST /api/voice/turn': [
        apiError(409, 'version_conflict'),
        json(200, view({ language: 'en-IN', version: 4, state: 'Clarification', reply: { text: 'Kitne rupaye?' }, listenAfterSpeak: false })),
      ],
      'GET /api/voice/session/:id': [json(200, view({ language: 'en-IN', version: 3, state: 'Listening', listenAfterSpeak: false }))],
    });
    const { container } = renderScreen({ recorder: createScriptedRecorder(), speech: createScriptedSpeech(), player: createFakePlayer() });
    await selectLanguage(container, 'en-IN');
    await press(primaryButton(container));
    typeInto(await openTyping(container), 'Ramesh ko 500');
    await press(findButton(container, 'Send'));
    expect(api.count('GET /api/voice/session/:id')).toBe(1);
    expect(statusText(container)).toContain('refreshed');

    typeInto(await openTyping(container), 'Ramesh ko 500');
    await press(findButton(container, 'Send'));
    expect(api.lastBody('POST /api/voice/turn')).toEqual({ sessionId: SESSION_ID, version: 3, transcript: 'Ramesh ko 500' });
    expect(container.textContent).toContain('Kitne rupaye?');
  });

  it('410 says the session expired and offers a new conversation without sending more turns', async () => {
    const api = installApi({
      'POST /api/voice/session': [json(201, view({ language: 'en-IN' })), json(201, view({ language: 'en-IN' }))],
      'POST /api/voice/turn': [apiError(410, 'session_expired')],
    });
    const { container } = renderScreen({ recorder: createScriptedRecorder(), speech: createScriptedSpeech(), player: createFakePlayer() });
    await selectLanguage(container, 'en-IN');
    await press(primaryButton(container));
    typeInto(await openTyping(container), 'Ramesh ko 500');
    await press(findButton(container, 'Send'));
    expect(container.textContent).toContain('expired');
    expect(api.count('POST /api/voice/turn')).toBe(1);

    await press(findButton(container, 'Start a new conversation'));
    expect(api.count('POST /api/voice/session')).toBe(2);
  });

  it('503 says the service is not set up, starts no session, and stops the microphone it opened', async () => {
    const recorder = createScriptedRecorder();
    installApi({ 'POST /api/voice/session': [apiError(503, 'not_configured')] });
    const { container } = renderScreen({ recorder, speech: createScriptedSpeech(), player: createFakePlayer() });
    await selectLanguage(container, 'en-IN');
    await press(primaryButton(container));
    expect(container.textContent).toContain('not set up');
    expect(container.querySelector('#typed-input')).toBeNull();
    expect(recorder.log.active).toBe(false);
  });

  it('401 asks the user to start again', async () => {
    const api = installApi({
      'POST /api/voice/session': [json(201, view({ language: 'en-IN' })), json(201, view({ language: 'en-IN' }))],
      'POST /api/voice/turn': [apiError(401, 'unauthorized')],
    });
    const { container } = renderScreen({ recorder: createScriptedRecorder(), speech: createScriptedSpeech(), player: createFakePlayer() });
    await selectLanguage(container, 'en-IN');
    await press(primaryButton(container));
    typeInto(await openTyping(container), 'Ramesh ko 500');
    await press(findButton(container, 'Send'));
    expect(container.textContent).toContain('Start again');
    await press(findButton(container, 'Start a new conversation'));
    expect(api.count('POST /api/voice/session')).toBe(2);
  });

  it('a network failure offers retry that resends the same transcript and version', async () => {
    const api = installApi({
      'POST /api/voice/session': [json(201, view({ language: 'en-IN', version: 1 }))],
      'POST /api/voice/turn': [new TypeError('fetch failed'), json(200, view({ language: 'en-IN', version: 2, state: 'Clarification', reply: { text: 'Kitne rupaye?' }, listenAfterSpeak: false }))],
    });
    const { container } = renderScreen({ recorder: createScriptedRecorder(), speech: createScriptedSpeech(), player: createFakePlayer() });
    await selectLanguage(container, 'en-IN');
    await press(primaryButton(container));
    typeInto(await openTyping(container), 'Ramesh ko 500');
    await press(findButton(container, 'Send'));
    expect(container.textContent).toContain('Network problem');

    await press(findButton(container, 'Try again'));
    const turns = api.calls.filter((call) => call.route === 'POST /api/voice/turn');
    expect(turns).toHaveLength(2);
    expect(turns[1]?.body).toEqual(turns[0]?.body);
    expect(container.textContent).toContain('Kitne rupaye?');
  });

  it('a denied microphone explains the block, and typed input still runs a turn', async () => {
    const api = installApi({
      'POST /api/voice/session': [json(201, view({ language: 'en-IN' }))],
      'POST /api/voice/turn': [json(200, view({ language: 'en-IN', version: 2, state: 'Clarification', reply: { text: 'Kitne rupaye?' }, listenAfterSpeak: false }))],
    });
    const { container } = renderScreen({ recorder: deniedRecorder(), speech: createScriptedSpeech(), player: createFakePlayer() });
    await selectLanguage(container, 'en-IN');
    await press(primaryButton(container));
    expect(container.textContent).toContain('Microphone access is blocked');
    expect(findButton(container, 'Try mic again')).toBeTruthy();

    typeInto(await openTyping(container), 'Ramesh ko 500');
    await press(findButton(container, 'Send'));
    expect(api.lastBody('POST /api/voice/turn')).toEqual({ sessionId: SESSION_ID, version: 1, transcript: 'Ramesh ko 500' });
    expect(container.textContent).toContain('Kitne rupaye?');
  });

  it('an unreadable utterance says it did not catch that and sends no turn', async () => {
    const recorder = createScriptedRecorder();
    const api = installApi({ 'POST /api/voice/session': [json(201, view({ language: 'en-IN' }))] });
    const { container } = renderScreen({ recorder, speech: createScriptedSpeech(), player: createFakePlayer() });
    await selectLanguage(container, 'en-IN');
    await press(primaryButton(container));
    await press(findButton(container, 'Done speaking'));
    expect(statusText(container)).toContain('Ready');
    expect(container.textContent).toContain('did not catch that');
    expect(api.count('POST /api/voice/turn')).toBe(0);
  });

  it('end conversation stops the microphone and playback, and discards the session', async () => {
    const recorder = createScriptedRecorder();
    const player = createFakePlayer();
    installApi({ 'POST /api/voice/session': [json(201, view({ language: 'en-IN' }))] });
    const { container } = renderScreen({ recorder, speech: createScriptedSpeech(), player });
    await selectLanguage(container, 'en-IN');
    await press(primaryButton(container));
    expect(recorder.log.active).toBe(true);
    await press(findButton(container, 'End conversation'));
    expect(recorder.log.active).toBe(false);
    expect(recorder.log.cancels).toBeGreaterThan(0);
    expect(player.stopped).toBeGreaterThan(0);
    expect(container.querySelector('#typed-input')).toBeNull();
    expect(findButton(container, 'Tap to start')).toBeTruthy();
  });

  it('shows the spoken-only confirmation card while awaiting confirmation and hides it after commit', async () => {
    installApi({
      'POST /api/voice/session': [json(201, view({ language: 'en-IN' }))],
      'POST /api/voice/turn': [
        json(200, view({
          language: 'en-IN',
          version: 2,
          state: 'AwaitingConfirmation',
          reply: { text: 'Save ₹450 for Ramesh?' },
          draft: { customerName: 'Ramesh', amountPaise: 45000, priorBalancePaise: 80000, isNewCustomer: false },
          listenAfterSpeak: false,
        })),
        json(200, view({
          language: 'en-IN',
          version: 3,
          state: 'Completed',
          reply: { text: 'Saved.' },
          draft: null,
          committedTransactionId: 'tx-99',
          balance: { customerName: 'Ramesh', amountPaise: 125000 },
          listenAfterSpeak: false,
        })),
      ],
    });
    const { container } = renderScreen({ recorder: createScriptedRecorder(), speech: createScriptedSpeech(), player: createFakePlayer() });
    await selectLanguage(container, 'en-IN');
    await press(primaryButton(container));
    expect(container.querySelector('[data-testid="confirmation-card"]')).toBeNull();

    typeInto(await openTyping(container), 'Ramesh ko 450 udhaar');
    await press(findButton(container, 'Send'));
    const card = container.querySelector('[data-testid="confirmation-card"]');
    expect(card).toBeTruthy();
    expect(card?.textContent).toContain('Ramesh');
    expect(card?.textContent).toContain('₹450');
    expect(card?.textContent).toContain('₹800');
    expect(card?.textContent).toContain('₹1,250');
    expect(card?.querySelectorAll('button')).toHaveLength(0);

    typeInto(await openTyping(container), 'yes');
    await press(findButton(container, 'Send'));
    expect(container.querySelector('[data-testid="confirmation-card"]')).toBeNull();
    expect(container.querySelector('#saved-heading')?.textContent).toBe('Saved');
  });

  it('unmounting stops the microphone', async () => {
    const recorder = createScriptedRecorder();
    installApi({ 'POST /api/voice/session': [json(201, view({ language: 'en-IN' }))] });
    const screen = renderScreen({ recorder, speech: createScriptedSpeech(), player: createFakePlayer() });
    await selectLanguage(screen.container, 'en-IN');
    await press(primaryButton(screen.container));
    expect(recorder.log.active).toBe(true);
    screen.unmount();
    await tick();
    expect(recorder.log.active).toBe(false);
    expect(recorder.log.cancels).toBeGreaterThan(0);
  });
});
