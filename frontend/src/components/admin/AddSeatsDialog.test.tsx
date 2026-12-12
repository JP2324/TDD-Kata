import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError, AxiosHeaders } from 'axios';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { eventsApi } from '../../api/events.api';
import type { EventItem } from '../../types';
import { AddSeatsDialog } from './AddSeatsDialog';

vi.mock('../../api/events.api', () => ({
  eventsApi: {
    addSeats: vi.fn(),
  },
}));

const mockedAddSeats = vi.mocked(eventsApi.addSeats);

const sampleEvent: EventItem = {
  id: 'evt-1',
  eventCode: 'ROCK-01',
  name: 'Rock Night',
  venue: 'Metro Arena',
  category: 'concert',
  dateTime: new Date(Date.now() + 72 * 60 * 60 * 1000).toISOString(),
  ticketPrice: 45,
  seatsAvailable: 40,
};

describe('AddSeatsDialog', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('shows event name, current seats, live new-total preview, and submits integer seats', async () => {
    const updatedEvent = { ...sampleEvent, seatsAvailable: 65 };
    mockedAddSeats.mockResolvedValue(updatedEvent);

    const onSuccess = vi.fn();
    const user = userEvent.setup();
    render(<AddSeatsDialog event={sampleEvent} onClose={vi.fn()} onSuccess={onSuccess} />);

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('Rock Night')).toBeInTheDocument();
    expect(screen.getByText(/40/)).toBeInTheDocument();

    const seatsInput = screen.getByLabelText(/seats to add/i);
    await user.clear(seatsInput);
    await user.type(seatsInput, '25');

    expect(screen.getByTestId('new-seats-total')).toHaveTextContent('65');

    await user.click(screen.getByRole('button', { name: /add seats/i }));

    await waitFor(() => {
      expect(onSuccess).toHaveBeenCalledWith(updatedEvent);
    });
    expect(mockedAddSeats).toHaveBeenCalledWith('evt-1', 25);
  });

  it('rejects invalid seat values client-side and displays server 400 over-cap message', async () => {
    const headers = new AxiosHeaders();
    mockedAddSeats.mockRejectedValueOnce(
      new AxiosError('Bad Request', 'ERR_BAD_REQUEST', { headers }, undefined, {
        status: 400,
        statusText: 'Bad Request',
        headers,
        config: { headers },
        data: {
          error: {
            code: 'BAD_REQUEST',
            message: 'Adding seats would exceed maximum capacity of 1,000,000',
          },
        },
      }),
    );

    const user = userEvent.setup();
    render(<AddSeatsDialog event={sampleEvent} onClose={vi.fn()} onSuccess={vi.fn()} />);

    const seatsInput = screen.getByLabelText(/seats to add/i);
    await user.clear(seatsInput);
    await user.type(seatsInput, '0');
    await user.click(screen.getByRole('button', { name: /add seats/i }));

    expect(seatsInput).toHaveAttribute('aria-invalid', 'true');
    expect(mockedAddSeats).not.toHaveBeenCalled();

    await user.clear(seatsInput);
    await user.type(seatsInput, '999990');
    await user.click(screen.getByRole('button', { name: /add seats/i }));

    expect(await screen.findByText(/exceed maximum capacity/i)).toBeInTheDocument();
  });
});
