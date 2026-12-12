import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ConfirmDialog } from './ConfirmDialog';

describe('ConfirmDialog', () => {
  it('links accessible title and description, places initial focus on Cancel, and invokes callbacks', async () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    const user = userEvent.setup();

    render(
      <ConfirmDialog
        open
        title="Cancel booking"
        message="Your 2 tickets will be returned to the event's available seats."
        confirmLabel="Confirm cancellation"
        cancelLabel="Keep booking"
        variant="danger"
        onConfirm={onConfirm}
        onCancel={onCancel}
      />,
    );

    const dialog = screen.getByRole('dialog', { name: /cancel booking/i });
    expect(dialog).toBeInTheDocument();

    const describedBy = dialog.getAttribute('aria-describedby');
    expect(describedBy).toBeTruthy();
    expect(document.getElementById(describedBy!)).toHaveTextContent(
      "Your 2 tickets will be returned to the event's available seats.",
    );

    const cancelBtn = screen.getByRole('button', { name: /keep booking/i });
    expect(cancelBtn).toHaveFocus();

    await user.click(screen.getByRole('button', { name: /confirm cancellation/i }));
    expect(onConfirm).toHaveBeenCalledTimes(1);

    await user.click(cancelBtn);
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('closes via dialog cancel/close event (Escape) when not loading', () => {
    const onCancel = vi.fn();

    render(
      <ConfirmDialog
        open
        title="Delete event"
        message="This action cannot be undone."
        confirmLabel="Delete"
        cancelLabel="Cancel"
        variant="danger"
        onConfirm={vi.fn()}
        onCancel={onCancel}
      />,
    );

    const dialog = screen.getByRole('dialog') as HTMLDialogElement;
    fireEvent(dialog, new Event('close'));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('disables confirm and cancel buttons while loading and displays inline errors', () => {
    render(
      <ConfirmDialog
        open
        title="Cancel booking"
        message="Are you sure?"
        confirmLabel="Confirm"
        cancelLabel="Back"
        loading
        error="Unable to reach the server."
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />,
    );

    expect(screen.getByRole('button', { name: /confirm/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /back/i })).toBeDisabled();
    expect(screen.getByRole('alert')).toHaveTextContent('Unable to reach the server.');
  });
});
