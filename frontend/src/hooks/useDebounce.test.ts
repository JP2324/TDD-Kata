import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useDebounce } from './useDebounce';

describe('useDebounce', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('returns the initial value immediately and delays subsequent updates', () => {
    vi.useFakeTimers();

    const { result, rerender } = renderHook(({ value, delay }) => useDebounce(value, delay), {
      initialProps: { value: 'rock', delay: 300 },
    });

    expect(result.current).toBe('rock');

    rerender({ value: 'rock fest', delay: 300 });
    expect(result.current).toBe('rock');

    act(() => {
      vi.advanceTimersByTime(299);
    });
    expect(result.current).toBe('rock');

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(result.current).toBe('rock fest');
  });

  it('cancels pending timers when value changes rapidly', () => {
    vi.useFakeTimers();

    const { result, rerender } = renderHook(({ value }) => useDebounce(value, 250), {
      initialProps: { value: '' },
    });

    rerender({ value: 'j' });
    act(() => {
      vi.advanceTimersByTime(100);
    });
    rerender({ value: 'ja' });
    act(() => {
      vi.advanceTimersByTime(100);
    });
    rerender({ value: 'jazz' });
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(result.current).toBe('');

    act(() => {
      vi.advanceTimersByTime(50);
    });
    expect(result.current).toBe('jazz');
  });
});
