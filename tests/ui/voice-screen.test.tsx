// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { createFakePlayer, createScriptedRecorder, createScriptedSpeech } from '@/lib/audio/fakes';
import {
  findButton,
  installApi,
  json,
  openTyping,
  press,
  primaryButton,
  renderScreen,
  selectLanguage,
  SESSION_ID,
  statusText,
  tick,
  typeInto,
  view,
} from './harness';

const adaptersWith = (transcripts: string[] = []) => ({
  recorder: createScriptedRecorder(),
  speech: createScriptedSpeech(transcripts),
  player: createFakePlayer(),
});

/** These tests assert Hindi copy, so they choose Hindi; the app opens in English. */
async function renderHindi(adapters: Parameters<typeof renderScreen>[0]) {
  const screen = renderScreen(adapters);
  await selectLanguage(screen.container, 'hi-IN');
  return screen;
}

describe('voice screen rendering', () => {
  it('opens in English until another language is chosen', () => {
    const { container } = renderScreen(adaptersWith());
    expect(container.querySelector<HTMLInputElement>('input[name="language"]:checked')?.value).toBe('en-IN');
    expect(container.textContent).toContain('Ready');
  });

  it('offers the three languages with native and English labels', async () => {
    installApi({});
    const { container } = await renderHindi(adaptersWith());
    await tick();
    const radios = Array.from(container.querySelectorAll<HTMLInputElement>('input[name="language"]')).map((input) => input.value);
    expect(radios).toEqual(['hi-IN', 'te-IN', 'en-IN']);
    const text = container.textContent ?? '';
    for (const label of ['हिन्दी', 'Hindi', 'తెలుగు', 'Telugu', 'English (India)']) expect(text).toContain(label);
    expect(text).not.toContain('English English (India)');
  });

  it('has no fixed pixel width wider than a 360px screen', async () => {
    installApi({});
    const { container } = await renderHindi(adaptersWith());
    await tick();
    const offenders = Array.from(container.querySelectorAll('*')).filter((element) => {
      const className = element.getAttribute('class') ?? '';
      const style = element.getAttribute('style') ?? '';
      const arbitrary = [...className.matchAll(/(?:min-|max-)?w-\[(\d+)px\]/g), ...style.matchAll(/width:\s*(\d+)px/g)];
      return arbitrary.some((match) => Number(match[1]) > 360);
    });
    expect(offenders).toEqual([]);
  });

  it('uses a fixed 100dvh voice-first layout with waveform and collapsed typed input', async () => {
    installApi({});
    const { container } = await renderHindi(adaptersWith());
    await tick();
    const main = container.querySelector('main');
    expect(main?.className).toContain('h-dvh');
    expect(container.querySelector('.waveform')).toBeTruthy();
    expect(container.querySelector('#typed-input')).toBeNull();
    expect(findButton(container, 'खाता')).toBeTruthy();
  });

  it('never records or starts a voice session on mount, only loading the read-only lists', async () => {
    const adapters = adaptersWith();
    const api = installApi({});
    await renderHindi(adapters);
    await tick();
    expect(adapters.recorder.log.starts).toBe(0);
    expect(api.calls.filter((call) => call.route.includes('/api/voice'))).toHaveLength(0);
    expect(api.count('GET /api/customers')).toBe(1);
    expect(api.count('GET /api/transactions')).toBe(1);
  });

  it('requests the microphone and starts one session only after a tap, sending only the language', async () => {
    const adapters = adaptersWith();
    const api = installApi({ 'POST /api/voice/session': [json(201, view({ language: 'te-IN' }))] });
    const { container } = await renderHindi(adapters);
    await selectLanguage(container, 'te-IN');
    await press(primaryButton(container));
    expect(api.lastBody('POST /api/voice/session')).toEqual({ language: 'te-IN' });
    expect(adapters.recorder.log.starts).toBe(1);
    expect(statusText(container)).toContain('వింటోంది');
  });

  it('typed fallback is collapsed behind a button, sends only session/version/transcript, and returns focus to primary control', async () => {
    const adapters = adaptersWith();
    const api = installApi({
      'POST /api/voice/session': [json(201, view({ language: 'en-IN' }))],
      'POST /api/voice/turn': [json(200, view({ version: 2, language: 'en-IN', state: 'Clarification', reply: { text: 'Kitne rupaye?' }, listenAfterSpeak: false }))],
    });
    const { container } = await renderHindi(adapters);
    await selectLanguage(container, 'en-IN');
    await press(primaryButton(container));
    expect(container.querySelector('#typed-input')).toBeNull();

    const input = await openTyping(container);
    expect(document.activeElement).toBe(input);
    typeInto(input, 'Ramesh ko 500 udhaar');
    await press(findButton(container, 'Send'));
    expect(api.lastBody('POST /api/voice/turn')).toEqual({ sessionId: SESSION_ID, version: 1, transcript: 'Ramesh ko 500 udhaar' });
    expect(adapters.speech.calls).toBe(0);
    expect(container.textContent).toContain('Kitne rupaye?');
    expect(container.querySelector('#typed-input')).toBeNull();
    expect(document.activeElement).toBe(primaryButton(container));
  });

  it('localizes status, buttons, and captions across hi-IN, te-IN, and en-IN', async () => {
    installApi({});
    const { container } = await renderHindi(adaptersWith());
    await tick();

    expect(statusText(container)).toContain('तैयार');
    expect(primaryButton(container).textContent).toContain('शुरू करने के लिए दबाएं');
    expect(container.textContent).toContain('रमेश को 450 रुपये का सामान उधार दिया।');

    await selectLanguage(container, 'te-IN');
    expect(statusText(container)).toContain('సిద్ధం');
    expect(primaryButton(container).textContent).toContain('ప్రారంభించడానికి నొక్కండి');
    expect(container.textContent).toContain('రమేష్‌కు 450 రూపాయల సామాను అప్పుగా ఇచ్చాను.');

    await selectLanguage(container, 'en-IN');
    expect(statusText(container)).toContain('Ready');
    expect(primaryButton(container).textContent).toContain('Tap to start');
    expect(container.textContent).toContain('I gave Ramesh ₹450 of goods on credit.');
    expect(container.textContent).toContain('I gave Anita Sharma ₹200 credit.');
    expect(container.textContent).toContain('How much does Suresh owe?');
  });
});
