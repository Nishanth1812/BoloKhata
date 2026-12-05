'use client';

import { useSyncExternalStore } from 'react';
import { createBrowserAdapters } from '@/lib/audio/browser-adapters';
import { createFakeAdapters } from '@/lib/audio/fakes';
import type { VoiceAdapters } from '@/lib/audio/types';
import { VoiceScreen } from './voice-screen';

let cached: { fake: boolean; adapters: VoiceAdapters } | null = null;

function buildAdapters(): VoiceAdapters {
  const fake = process.env.NEXT_PUBLIC_FAKE_VOICE === '1';
  if (!cached || cached.fake !== fake) {
    cached = { fake, adapters: fake ? createFakeAdapters() : createBrowserAdapters() };
  }
  return cached.adapters;
}

const subscribe = () => () => undefined;

/**
 * Supplies the voice adapters lazily on the client only: the server snapshot is null, so nothing is
 * built during SSR/import, and the microphone and VAD still start only after a tap. The scripted fakes
 * are used when NEXT_PUBLIC_FAKE_VOICE=1 (dev and tests); real browser adapters otherwise.
 */
export function VoiceApp() {
  const adapters = useSyncExternalStore<VoiceAdapters | null>(subscribe, buildAdapters, () => null);
  if (!adapters) return null;
  return <VoiceScreen adapters={adapters} />;
}
