// @vitest-environment jsdom
import { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createFakePlayer, createFakeVad, createScriptedRecorder, createScriptedSpeech } from '@/lib/audio/fakes';
import type { AudioPayload, VoicePlayer } from '@/lib/audio/types';
import { SILENCE_TIMEOUT_MS } from '@/hooks/use-voice-session';
import { findButton, installApi, json, press, primaryButton, renderScreen, statusText, tick, view, waitFor } from './harness';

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

describe('hands-free voice flow', () => {
  it('auto-stops the recorder when voice activity ends speech, without a tap', async () => {
    const recorder = createScriptedRecorder();
    const vad = createFakeVad();
    const api = installApi({
      'POST /api/voice/session': [json(201, view())],
      'POST /api/voice/turn': [json(200, view({ version: 2, state: 'Clarification', reply: { text: 'Kitne rupaye?' }, listenAfterSpeak: false }))],
    });
    const { container } = renderScreen({ recorder, speech: createScriptedSpeech(['Ramesh ko 500']), player: createFakePlayer(), vad });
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
    const { container } = renderScreen({ recorder, speech: createScriptedSpeech(), player, vad });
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
    const { container } = renderScreen({ recorder, speech: createScriptedSpeech(['Ramesh ko 500']), player, vad });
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
    const { container } = renderScreen({ recorder, speech: createScriptedSpeech(['Ramesh ki 500']), player, vad });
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
    const { container } = renderScreen({ recorder: createScriptedRecorder(), speech: createScriptedSpeech(['Ramesh ko 500']), player: failingSpeak });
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
    // Fake timers must be installed before the tap so the armed silence timer is the fake one.
    vi.useFakeTimers();
    const { container } = renderScreen({ recorder, speech: createScriptedSpeech(), player: createFakePlayer(), vad });
    await tapWithFakeTimers(container);
    expect(statusText(container)).toContain('Listening');

    await act(async () => {
      await vi.advanceTimersByTimeAsync(SILENCE_TIMEOUT_MS + 1);
    });
    vi.useRealTimers();
    await tick();
    expect(statusText(container)).toContain('Idle');
    expect(container.textContent).toContain('did not catch that');
    expect(recorder.log.active).toBe(false);
    expect(vad.log.active).toBe(false);
  });

  it('a detected speech start cancels the silence timeout', async () => {
    const recorder = createScriptedRecorder();
    const vad = createFakeVad();
    installApi({ 'POST /api/voice/session': [json(201, view())] });
    vi.useFakeTimers();
    const { container } = renderScreen({ recorder, speech: createScriptedSpeech(), player: createFakePlayer(), vad });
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
    const screen = renderScreen({ recorder, speech: createScriptedSpeech(), player: createFakePlayer(), vad });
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
    const { container } = renderScreen({ recorder, speech: createScriptedSpeech(['   ']), player: createFakePlayer(), vad });
    await press(primaryButton(container));
    await act(async () => vad.triggerSpeechEnd());
    await waitFor(() => expect(statusText(container)).toContain('Idle'));
    expect(container.textContent).toContain('did not catch that');
    expect(api.count('POST /api/voice/turn')).toBe(0);
  });
});
