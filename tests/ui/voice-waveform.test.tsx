// @vitest-environment jsdom
import { act, useRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { VoiceWaveform, clampLevel, scaleLevel, type LevelSubscriber } from '@/components/voice/voice-waveform';
import type { VoicePhase } from '@/hooks/use-voice-session';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const roots: { root: Root; container: HTMLElement }[] = [];

function mount(element: React.ReactElement) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => root.render(element));
  roots.push({ root, container });
  return { root, container };
}

afterEach(() => {
  for (const entry of roots.splice(0)) {
    try {
      act(() => entry.root.unmount());
    } catch {
      // Already unmounted.
    }
    entry.container.remove();
  }
  document.body.innerHTML = '';
});

describe('clampLevel', () => {
  it('clamps out-of-range and non-finite values safely to [0, 1]', () => {
    expect(clampLevel(-0.5)).toBe(0);
    expect(clampLevel(0)).toBe(0);
    expect(clampLevel(0.42)).toBe(0.42);
    expect(clampLevel(1)).toBe(1);
    expect(clampLevel(3.7)).toBe(1);
    expect(clampLevel(Number.NaN)).toBe(0);
    expect(clampLevel(Number.POSITIVE_INFINITY)).toBe(0);
    expect(clampLevel(Number.NEGATIVE_INFINITY)).toBe(0);
    expect(clampLevel('0.5')).toBe(0);
    expect(clampLevel(null)).toBe(0);
  });
});

describe('scaleLevel', () => {
  it('applies perceptual sqrt(level * 5) scaling clamped to [0, 1]', () => {
    expect(scaleLevel(-0.2)).toBe(0);
    expect(scaleLevel(0)).toBe(0);
    expect(scaleLevel(0.01)).toBeCloseTo(Math.sqrt(0.05), 5);
    expect(scaleLevel(0.05)).toBeCloseTo(0.5, 5);
    expect(scaleLevel(0.128)).toBeCloseTo(0.8, 5);
    expect(scaleLevel(0.2)).toBe(1);
    expect(scaleLevel(0.75)).toBe(1);
    expect(scaleLevel(Number.NaN)).toBe(0);
    expect(scaleLevel(null)).toBe(0);
  });
});

describe('VoiceWaveform', () => {
  it('works cleanly when subscribeLevel is omitted', () => {
    const { container } = mount(<VoiceWaveform phase="idle" />);
    const el = container.querySelector<HTMLElement>('.waveform');
    expect(el).toBeTruthy();
    expect(el?.dataset.phase).toBe('idle');
    expect(el?.dataset.listening).toBe('false');
    expect(el?.style.getPropertyValue('--level')).toBe('0.000');
  });

  it('updates CSS variable --level perceptually without triggering React re-renders and resets to 0 on unsubscribe', () => {
    let emit: (level: number) => void = () => undefined;
    const unsubscribe = vi.fn();
    const subscribeLevel: LevelSubscriber = vi.fn((cb) => {
      emit = cb;
      return unsubscribe;
    });
    const renderCount = { current: 0 };

    function Harness() {
      const ref = useRef(renderCount);
      ref.current.current += 1;
      return <VoiceWaveform phase="listening" subscribeLevel={subscribeLevel} />;
    }

    const { root, container } = mount(<Harness />);
    const el = container.querySelector<HTMLElement>('.waveform');
    expect(subscribeLevel).toHaveBeenCalledTimes(1);
    expect(renderCount.current).toBe(1);

    // Typical quiet speech RMS visibly drives the waveform
    emit(0.05);
    expect(el?.style.getPropertyValue('--level')).toBe('0.500');
    expect(el?.dataset.level).toBe('0.500');
    expect(renderCount.current).toBe(1);

    emit(0.128);
    expect(el?.style.getPropertyValue('--level')).toBe('0.800');

    emit(0.75);
    expect(el?.style.getPropertyValue('--level')).toBe('1.000');

    emit(1.9);
    expect(el?.style.getPropertyValue('--level')).toBe('1.000');

    emit(-0.4);
    expect(el?.style.getPropertyValue('--level')).toBe('0.000');

    emit(Number.NaN);
    expect(el?.style.getPropertyValue('--level')).toBe('0.000');

    // Final 0 when stopped
    emit(0);
    expect(el?.style.getPropertyValue('--level')).toBe('0.000');
    expect(renderCount.current).toBe(1);

    act(() => root.unmount());
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });

  it('handles a throwing subscribeLevel or throwing unsubscribe without crashing', () => {
    const throwingSubscribe: LevelSubscriber = () => {
      throw new Error('audio context closed');
    };
    const { container } = mount(<VoiceWaveform phase="listening" subscribeLevel={throwingSubscribe} />);
    const el = container.querySelector<HTMLElement>('.waveform');
    expect(el?.style.getPropertyValue('--level')).toBe('0.000');

    const badUnsubSubscribe: LevelSubscriber = (cb) => {
      cb(0.128);
      return () => {
        throw new Error('already disposed');
      };
    };
    const second = mount(<VoiceWaveform phase="listening" subscribeLevel={badUnsubSubscribe} />);
    expect(second.container.querySelector<HTMLElement>('.waveform')?.style.getPropertyValue('--level')).toBe('0.800');
    expect(() => act(() => second.root.unmount())).not.toThrow();
  });

  it('resets --level to 0 when transitioning away from listening and reflects every phase attribute', () => {
    let emit: (level: number) => void = () => undefined;
    const subscribeLevel: LevelSubscriber = (cb) => {
      emit = cb;
      return () => undefined;
    };
    const phases: VoicePhase[] = ['idle', 'requesting-mic', 'listening', 'processing', 'speaking', 'saved', 'error'];
    const { root, container } = mount(<VoiceWaveform phase="listening" subscribeLevel={subscribeLevel} />);
    const el = container.querySelector<HTMLElement>('.waveform');

    emit(0.128);
    expect(el?.style.getPropertyValue('--level')).toBe('0.800');

    for (const phase of phases) {
      act(() => root.render(<VoiceWaveform phase={phase} subscribeLevel={subscribeLevel} />));
      expect(el?.dataset.phase).toBe(phase);
      expect(el?.dataset.listening).toBe(phase === 'listening' ? 'true' : 'false');
      if (phase !== 'listening') {
        expect(el?.style.getPropertyValue('--level')).toBe('0.000');
      }
    }
  });
});
