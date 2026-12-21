'use client';

import { type CSSProperties, useEffect, useRef } from 'react';
import type { VoicePhase } from '@/hooks/use-voice-session';

export type LevelSubscriber = (listener: (level: number) => void) => () => void;

type BarSpec = {
  index: number;
  dist: number;
  alt: number;
  rest: number;
  gain: number;
  speak: number;
  saved: number;
};

const BAR_COUNT = 21;
const CENTER = (BAR_COUNT - 1) / 2;

const BARS: BarSpec[] = Array.from({ length: BAR_COUNT }, (_, index) => {
  const dist = Math.abs(index - CENTER);
  const envelope = Math.cos((dist / (CENTER + 0.8)) * (Math.PI / 2));
  const waveMod = 0.86 + 0.14 * Math.sin(index * 1.45);
  return {
    index,
    dist,
    alt: index % 2,
    rest: Number((0.14 + 0.14 * envelope).toFixed(3)),
    gain: Number((0.28 + 0.72 * envelope * waveMod).toFixed(3)),
    speak: Number((0.36 + 0.56 * envelope * waveMod).toFixed(3)),
    saved: Number((0.24 + 0.44 * envelope).toFixed(3)),
  };
});

export function clampLevel(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return 0;
  if (raw <= 0) return 0;
  if (raw >= 1) return 1;
  return raw;
}

/** Perceptual curve for speech RMS (typically 0.01-0.2) so quiet talking visibly moves the bars. */
export function scaleLevel(raw: unknown): number {
  const clamped = clampLevel(raw);
  return clampLevel(Math.sqrt(clamped * 5));
}

/**
 * Live audio waveform driven through a DOM ref + CSS variable so mic level ticks
 * never trigger React re-renders. Visual silhouette distinguishes every voice phase.
 */
export function VoiceWaveform({
  phase,
  awaitingAnswer = false,
  subscribeLevel,
}: {
  phase: VoicePhase;
  awaitingAnswer?: boolean;
  subscribeLevel?: LevelSubscriber;
}) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const node = containerRef.current;
    if (!node) return;

    const applyLevel = (raw: number) => {
      const value = scaleLevel(raw);
      node.style.setProperty('--level', value.toFixed(3));
      node.dataset.level = value.toFixed(3);
    };

    if (phase !== 'listening') {
      applyLevel(0);
    }

    if (typeof subscribeLevel !== 'function') {
      return () => {
        applyLevel(0);
      };
    }

    let unsubscribe: unknown;
    try {
      unsubscribe = subscribeLevel((level) => {
        applyLevel(level);
      });
    } catch {
      applyLevel(0);
      return;
    }

    return () => {
      applyLevel(0);
      if (typeof unsubscribe === 'function') {
        try {
          unsubscribe();
        } catch {
          // Ignore teardown errors from an external level source.
        }
      }
    };
  }, [phase, subscribeLevel]);

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      data-phase={phase}
      data-listening={phase === 'listening' ? 'true' : 'false'}
      data-awaiting-answer={awaitingAnswer ? 'true' : 'false'}
      data-level="0.000"
      style={{ '--level': '0' } as CSSProperties}
      className="waveform flex h-11 w-full items-center justify-center gap-1.5 px-4"
    >
      {BARS.map((bar) => (
        <span
          key={bar.index}
          className="wave-bar h-9 w-1 shrink-0"
          style={
            {
              '--bar-index': bar.index,
              '--bar-dist': bar.dist,
              '--bar-alt': bar.alt,
              '--bar-rest': bar.rest,
              '--bar-gain': bar.gain,
              '--bar-speak': bar.speak,
              '--bar-saved': bar.saved,
            } as CSSProperties
          }
        />
      ))}
    </div>
  );
}
