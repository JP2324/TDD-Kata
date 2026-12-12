import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError, AxiosHeaders } from 'axios';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { eventsApi } from '../../api/events.api';
import { toLocalInputFromIso } from '../../lib/event-form';
import type { EventItem } from '../../types';
import { AdminEventModal } from './AdminEventModal';

vi.mock('../../api/events.api', () => ({
  eventsApi: {
    create: vi.fn(),
    update: vi.fn(),
  },
}));

const mockedCreate = vi.mocked(eventsApi.create);
const mockedUpdate = vi.mocked(eventsApi.update);

function makeEvent(overrides: Partial<EventItem> = {}): EventItem {
  return {
    id: 'evt-1',
    eventCode: 'TECH-101',
    name: 'Global Tech Summit',
    venue: 'Convention Center',
    category: 'conference',
    dateTime: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString(),
    ticketPrice: 49.99,
    seatsAvailable: 120,
    ...overrides,
  };
}

describe('AdminEventModal', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('validates on blur/submit, focuses first invalid field, and links hints/errors via aria-describedby', async () => {
    const user = userEvent.setup();
    render(<AdminEventModal open mode="create" onClose={vi.fn()} onSuccess={vi.fn()} />);

    const codeInput = screen.getByLabelText(/event code/i);
    // Hint linked before error
    expect(codeInput.getAttribute('aria-describedby')).toBeTruthy();

    await user.type(codeInput, 'x');
    await user.tab();
    expect(codeInput).toHaveAttribute('aria-invalid', 'true');
    const errId = codeInput.getAttribute('aria-describedby');
    expect(errId).toBeTruthy();
    expect(document.getElementById(errId!)).toHaveTextContent(/2-30/i);

    // Clear and submit empty form: first invalid field gets focus
    await user.clear(codeInput);
    await user.click(screen.getByRole('button', { name: /create event/i }));
    expect(codeInput).toHaveFocus();
    expect(mockedCreate).not.toHaveBeenCalled();
  });

  it('creates an event with normalized strings, ISO date, and numeric price/seats while disabling submit', async () => {
    let resolveCreate!: (val: EventItem) => void;
    mockedCreate.mockImplementation(
      () =>
        new Promise<EventItem>((resolve) => {
          resolveCreate = resolve;
        }),
    );

    const onSuccess = vi.fn();
    const user = userEvent.setup();
    render(<AdminEventModal open mode="create" onClose={vi.fn()} onSuccess={onSuccess} />);

    const futureIso = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
    const futureLocal = toLocalInputFromIso(futureIso);

    await user.type(screen.getByLabelText(/event code/i), '  rock-99 ');
    await user.type(screen.getByLabelText(/event name/i), '  Rock Night Live ');
    await user.type(screen.getByLabelText(/venue/i), '  Metro Arena ');
    await user.selectOptions(screen.getByLabelText(/category/i), 'concert');
    fireEvent.change(screen.getByLabelText(/date and time/i), { target: { value: futureLocal } });
    await user.type(screen.getByLabelText(/ticket price/i), '39.50');
    await user.type(screen.getByLabelText(/initial capacity/i), '250');

    const submitBtn = screen.getByRole('button', { name: /create event/i });
    await user.click(submitBtn);
    expect(submitBtn).toBeDisabled();

    expect(mockedCreate).toHaveBeenCalledTimes(1);
    const payload = mockedCreate.mock.calls[0][0];
    expect(payload.eventCode).toBe('ROCK-99');
    expect(payload.name).toBe('Rock Night Live');
    expect(payload.venue).toBe('Metro Arena');
    expect(payload.category).toBe('concert');
    expect(payload.dateTime.endsWith('Z')).toBe(true);
    expect(payload.ticketPrice).toBe(39.5);
    expect(typeof payload.ticketPrice).toBe('number');
    expect(payload.seatsAvailable).toBe(250);
    expect(typeof payload.seatsAvailable).toBe('number');

    const created = makeEvent({ ...payload, id: 'evt-new' });
    resolveCreate(created);

    await waitFor(() => {
      expect(onSuccess).toHaveBeenCalledWith(created);
    });
  });

  it('in edit mode shows seats as read-only with hint, blocks unchanged submit, and sends only changed fields', async () => {
    const existing = makeEvent();
    const updated = { ...existing, venue: 'Skyline Auditorium' };
    mockedUpdate.mockResolvedValue(updated);

    const onSuccess = vi.fn();
    const user = userEvent.setup();
    render(
      <AdminEventModal
        open
        mode="edit"
        event={existing}
        onClose={vi.fn()}
        onSuccess={onSuccess}
      />,
    );

    expect(screen.getByLabelText(/event code/i)).toHaveValue('TECH-101');
    expect(screen.getByLabelText(/event name/i)).toHaveValue('Global Tech Summit');
    expect(screen.queryByLabelText(/initial capacity/i)).not.toBeInTheDocument();
    expect(screen.getByText(/120/)).toBeInTheDocument();
    expect(screen.getByText(/use add seats to change capacity/i)).toBeInTheDocument();

    // Submit with no edits -> shows message and sends nothing
    await user.click(screen.getByRole('button', { name: /save changes/i }));
    expect(screen.getByText(/no changes to save/i)).toBeInTheDocument();
    expect(mockedUpdate).not.toHaveBeenCalled();

    // Edit only venue -> sends only { venue } and never seatsAvailable
    const venueInput = screen.getByLabelText(/venue/i);
    await user.clear(venueInput);
    await user.type(venueInput, 'Skyline Auditorium');
    await user.click(screen.getByRole('button', { name: /save changes/i }));

    await waitFor(() => {
      expect(onSuccess).toHaveBeenCalledWith(updated);
    });
    expect(mockedUpdate).toHaveBeenCalledWith('evt-1', { venue: 'Skyline Auditorium' });
  });

  it('attaches 409 CONFLICT to eventCode field, maps 400 validation details, and preserves inputs on network error', async () => {
    const headers = new AxiosHeaders();
    const existing = makeEvent();

    mockedUpdate
      .mockRejectedValueOnce(
        new AxiosError('Conflict', 'ERR_BAD_REQUEST', { headers }, undefined, {
          status: 409,
          statusText: 'Conflict',
          headers,
          config: { headers },
          data: { error: { code: 'CONFLICT', message: 'Event code TECH-202 already exists' } },
        }),
      )
      .mockRejectedValueOnce(
        new AxiosError('Bad Request', 'ERR_BAD_REQUEST', { headers }, undefined, {
          status: 400,
          statusText: 'Bad Request',
          headers,
          config: { headers },
          data: {
            error: {
              code: 'VALIDATION_ERROR',
              message: 'Validation failed',
              details: ['venue must not be empty', 'unknown server constraint'],
            },
          },
        }),
      )
      .mockRejectedValueOnce(new AxiosError('Network Error', 'ERR_NETWORK', { headers }));

    const user = userEvent.setup();
    render(
      <AdminEventModal
        open
        mode="edit"
        event={existing}
        onClose={vi.fn()}
        onSuccess={vi.fn()}
      />,
    );

    const codeInput = screen.getByLabelText(/event code/i);
    await user.clear(codeInput);
    await user.type(codeInput, 'TECH-202');
    await user.click(screen.getByRole('button', { name: /save changes/i }));

    await waitFor(() => {
      expect(codeInput).toHaveAttribute('aria-invalid', 'true');
    });
    const codeErrId = codeInput.getAttribute('aria-describedby');
    expect(document.getElementById(codeErrId!)).toHaveTextContent(
      /that event code is already in use/i,
    );

    // 400 mapped field + unmapped alert
    await user.click(screen.getByRole('button', { name: /save changes/i }));
    expect(await screen.findByText('venue must not be empty')).toBeInTheDocument();
    expect(screen.getByText('unknown server constraint')).toBeInTheDocument();

    // Network error preserves entered form values
    await user.click(screen.getByRole('button', { name: /save changes/i }));
    expect(await screen.findByText(/unable to reach|connection/i)).toBeInTheDocument();
    expect(codeInput).toHaveValue('TECH-202');
  });
});
