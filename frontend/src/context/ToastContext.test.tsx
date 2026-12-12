import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ToastContainer } from '../components/ToastContainer';
import { ToastProvider, useToast } from './ToastContext';

function ToastTrigger() {
  const { showToast } = useToast();
  return (
    <div>
      <button type="button" onClick={() => showToast('Signed in', 'success', 3000)}>
        Trigger Success
      </button>
      <button type="button" onClick={() => showToast('Something failed', 'error', 3000)}>
        Trigger Error
      </button>
    </div>
  );
}

describe('ToastContext and ToastContainer', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('displays toasts in an aria-live polite region and supports manual dismissal', () => {
    render(
      <ToastProvider>
        <ToastTrigger />
        <ToastContainer />
      </ToastProvider>,
    );

    const region = screen.getByRole('region', { name: /notifications/i });
    expect(region).toHaveAttribute('aria-live', 'polite');

    fireEvent.click(screen.getByRole('button', { name: 'Trigger Success' }));
    expect(screen.getByText('Signed in')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /dismiss/i }));
    expect(screen.queryByText('Signed in')).not.toBeInTheDocument();
  });

  it('auto-dismisses toasts after their duration expires', () => {
    vi.useFakeTimers();

    render(
      <ToastProvider>
        <ToastTrigger />
        <ToastContainer />
      </ToastProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Trigger Error' }));
    expect(screen.getByText('Something failed')).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(3100);
    });

    expect(screen.queryByText('Something failed')).not.toBeInTheDocument();
  });
});
