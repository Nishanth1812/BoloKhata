// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { createFakePlayer, createScriptedRecorder, createScriptedSpeech } from '@/lib/audio/fakes';
import { findButton, installApi, json, press, primaryButton, renderScreen, SESSION_ID, statusText, tick, typeInto, typedInput, view } from './harness';

const adaptersWith = (transcripts: string[] = []) => ({
  recorder: createScriptedRecorder(),
  speech: createScriptedSpeech(transcripts),
  player: createFakePlayer(),
});

describe('voice screen rendering', () => {
  it('offers the three languages with native and English labels', () => {
    const { container } = renderScreen(adaptersWith());
    const radios = Array.from(container.querySelectorAll<HTMLInputElement>('input[name="language"]')).map((input) => input.value);
    expect(radios).toEqual(['hi-IN', 'te-IN', 'en-IN']);
    const text = container.textContent ?? '';
    for (const label of ['हिन्दी', 'Hindi', 'తెలుగు', 'Telugu', 'English (India)']) expect(text).toContain(label);
  });

  it('has no fixed pixel width wider than a 360px screen', () => {
    const { container } = renderScreen(adaptersWith());
    const offenders = Array.from(container.querySelectorAll('*')).filter((element) => {
      const className = element.getAttribute('class') ?? '';
      const style = element.getAttribute('style') ?? '';
      const arbitrary = [...className.matchAll(/(?:min-|max-)?w-\[(\d+)px\]/g), ...style.matchAll(/width:\s*(\d+)px/g)];
      return arbitrary.some((match) => Number(match[1]) > 360);
    });
    expect(offenders).toEqual([]);
  });

  it('never records or starts a voice session on mount, only loading the read-only lists', async () => {
    const adapters = adaptersWith();
    const api = installApi({});
    renderScreen(adapters);
    await tick();
    expect(adapters.recorder.log.starts).toBe(0);
    expect(api.calls.filter((call) => call.route.includes('/api/voice'))).toHaveLength(0);
    expect(api.count('GET /api/customers')).toBe(1);
    expect(api.count('GET /api/transactions')).toBe(1);
  });

  it('requests the microphone and starts one session only after a tap, sending only the language', async () => {
    const adapters = adaptersWith();
    const api = installApi({ 'POST /api/voice/session': [json(201, view({ language: 'te-IN' }))] });
    const { container } = renderScreen(adapters);
    (container.querySelector('input[value="te-IN"]') as HTMLInputElement).click();
    await press(primaryButton(container));
    expect(api.lastBody('POST /api/voice/session')).toEqual({ language: 'te-IN' });
    expect(adapters.recorder.log.starts).toBe(1);
    expect(statusText(container)).toContain('Listening');
  });

  it('typed fallback sends a turn with only session, version and transcript, and returns focus to the primary control', async () => {
    const adapters = adaptersWith();
    const api = installApi({
      'POST /api/voice/session': [json(201, view())],
      'POST /api/voice/turn': [json(200, view({ version: 2, state: 'Clarification', reply: { text: 'Kitne rupaye?' }, listenAfterSpeak: false }))],
    });
    const { container } = renderScreen(adapters);
    await press(primaryButton(container));
    typeInto(typedInput(container), 'Ramesh ko 500 udhaar');
    await press(findButton(container, 'Send'));
    expect(api.lastBody('POST /api/voice/turn')).toEqual({ sessionId: SESSION_ID, version: 1, transcript: 'Ramesh ko 500 udhaar' });
    expect(adapters.speech.calls).toBe(0);
    expect(container.textContent).toContain('Kitne rupaye?');
    expect(document.activeElement).toBe(primaryButton(container));
  });
});
