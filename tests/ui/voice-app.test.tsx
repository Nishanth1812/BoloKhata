// @vitest-environment jsdom
import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { VoiceApp } from '@/components/voice/voice-app';
import { installApi, json, primaryButton, selectLanguage, statusText, tick, view } from './harness';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const mounted: { root: Root; container: HTMLElement }[] = [];

function renderApp(element: ReactElement) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => root.render(element));
  mounted.push({ root, container });
  return container;
}

afterEach(() => {
  for (const entry of mounted.splice(0)) {
    try {
      act(() => entry.root.unmount());
    } catch {
      // Already unmounted by the test run.
    }
    entry.container.remove();
  }
  vi.unstubAllEnvs();
  document.body.innerHTML = '';
});

describe('VoiceApp adapter selection', () => {
  it('uses the scripted fakes when NEXT_PUBLIC_FAKE_VOICE=1, so a tap starts a session with no microphone', async () => {
    vi.stubEnv('NEXT_PUBLIC_FAKE_VOICE', '1');
    const api = installApi({ 'POST /api/voice/session': [json(201, view({ language: 'en-IN' }))] });
    const container = renderApp(<VoiceApp />);
    await tick();
    expect(container.querySelector('main')).toBeTruthy();
    await selectLanguage(container, 'en-IN');
    await act(async () => {
      primaryButton(container).click();
    });
    await tick();
    expect(api.count('POST /api/voice/session')).toBe(1);
    expect(statusText(container)).toContain('Listening');
  });

  it('builds real adapters by default without recording on mount', async () => {
    vi.stubEnv('NEXT_PUBLIC_FAKE_VOICE', '');
    const api = installApi({});
    const container = renderApp(<VoiceApp />);
    await tick();
    expect(container.querySelector('main')).toBeTruthy();
    expect(api.calls.filter((call) => call.route.includes('/api/voice'))).toHaveLength(0);
  });
});
