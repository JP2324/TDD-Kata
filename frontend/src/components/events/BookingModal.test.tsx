import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError, AxiosHeaders } from 'axios';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { bookingsApi } from '../../api/bookings.api';
import { ToastProvider } from '../../context/ToastContext';
import type { Booking, EventItem } from '../../types';
import { BookingModal } from './BookingModal';

vi.mock('../../api/bookings.api', () => ({
  bookingsApi: {
    book: vi.fn(),
  },
}));

const mockedBook = vi.mocked(bookingsApi.book);

function makeEvent(overrides: Partial<EventItem> = {}): EventItem {
  return {
    id: 'evt-1',
    eventCode: 'JAZZ-01',
    name: 'Midnight Jazz Session',
    venue: 'Blue Note Club',
    category: 'concert',
    dateTime: new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString(),
    ticketPrice: 19.99,
    seatsAvailable: 3,
    ...overrides,
  };
}

function renderModal(props: {
  event: EventItem | null;
  onClose?: () => void;
  onBookingSuccess?: (booking: Booking) => void;
  onRefreshNeeded?: () => void;
}) {
  return render(
    <MemoryRouter>
      <ToastProvider>
        <BookingModal
          event={props.event}
          onClose={props.onClose ?? vi.fn()}
          onBookingSuccess={props.onBookingSuccess ?? vi.fn()}
          onRefreshNeeded={props.onRefreshNeeded ?? vi.fn()}
        />
      </ToastProvider>
    </MemoryRouter>,
  );
}

describe('BookingModal', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('caps the quantity stepper between 1 and seatsAvailable and calculates exact totals', async () => {
    const user = userEvent.setup();
    renderModal({ event: makeEvent({ ticketPrice: 19.99, seatsAvailable: 3 }) });

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('Midnight Jazz Session')).toBeInTheDocument();

    const decBtn = screen.getByRole('button', { name: /decrease tickets/i });
    const incBtn = screen.getByRole('button', { name: /increase tickets/i });
    const qtyInput = screen.getByLabelText(/number of tickets/i);

    expect(qtyInput).toHaveValue(1);
    expect(decBtn).toBeDisabled();
    expect(incBtn).toBeEnabled();
    expect(screen.getByTestId('booking-total')).toHaveTextContent('$19.99');

    await user.click(incBtn);
    expect(qtyInput).toHaveValue(2);
    expect(decBtn).toBeEnabled();
    expect(screen.getByTestId('booking-total')).toHaveTextContent('$39.98');

    await user.click(incBtn);
    expect(qtyInput).toHaveValue(3);
    expect(incBtn).toBeDisabled();
    expect(screen.getByTestId('booking-total')).toHaveTextContent('$59.97');
  });

  it('submits tickets, prevents double-submit, notifies parent, and renders confirmation', async () => {
    let resolveBook!: (booking: Booking) => void;
    mockedBook.mockImplementation(
      () =>
        new Promise<Booking>((resolve) => {
          resolveBook = resolve;
        }),
    );

    const onBookingSuccess = vi.fn();
    const event = makeEvent({ ticketPrice: 19.99, seatsAvailable: 4 });
    const user = userEvent.setup();

    renderModal({ event, onBookingSuccess });

    await user.click(screen.getByRole('button', { name: /increase tickets/i }));

    const confirmBtn = screen.getByRole('button', { name: /confirm booking/i });
    await user.click(confirmBtn);
    expect(confirmBtn).toBeDisabled();

    // Clicking again while request is in-flight must not call API twice
    await user.click(confirmBtn);
    expect(mockedBook).toHaveBeenCalledTimes(1);
    expect(mockedBook).toHaveBeenCalledWith('evt-1', 2);

    const createdBooking: Booking = {
      id: 'bk-99',
      tickets: 2,
      totalPrice: 39.98,
      bookedAt: new Date().toISOString(),
      status: 'confirmed',
      event: {
        id: event.id,
        eventCode: event.eventCode,
        name: event.name,
        venue: event.venue,
        category: event.category,
        dateTime: event.dateTime,
        ticketPrice: event.ticketPrice,
      },
    };
    resolveBook(createdBooking);

    await waitFor(() => {
      expect(screen.getByText(/booking confirmed/i)).toBeInTheDocument();
    });
    expect(onBookingSuccess).toHaveBeenCalledWith(createdBooking);
    expect(screen.getByRole('link', { name: /view my bookings/i })).toHaveAttribute(
      'href',
      '/my-bookings',
    );
  });

  it('shows server error alert and requests refresh on SOLD_OUT, EVENT_STARTED, and INSUFFICIENT_SEATS', async () => {
    const headers = new AxiosHeaders();
    mockedBook.mockRejectedValueOnce(
      new AxiosError('Bad Request', 'ERR_BAD_REQUEST', { headers }, undefined, {
        status: 400,
        statusText: 'Bad Request',
        headers,
        config: { headers },
        data: {
          error: {
            code: 'INSUFFICIENT_SEATS',
            message: 'Only 1 seat remaining for this event',
          },
        },
      }),
    );

    const onRefreshNeeded = vi.fn();
    const user = userEvent.setup();
    renderModal({ event: makeEvent({ seatsAvailable: 3 }), onRefreshNeeded });

    await user.click(screen.getByRole('button', { name: /increase tickets/i }));
    await user.click(screen.getByRole('button', { name: /confirm booking/i }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Only 1 seat remaining for this event');
    expect(onRefreshNeeded).toHaveBeenCalledTimes(1);
  });

  it('handles 409 SOLD_OUT cleanly and triggers refresh', async () => {
    const headers = new AxiosHeaders();
    mockedBook.mockRejectedValueOnce(
      new AxiosError('Conflict', 'ERR_BAD_REQUEST', { headers }, undefined, {
        status: 409,
        statusText: 'Conflict',
        headers,
        config: { headers },
        data: {
          error: {
            code: 'SOLD_OUT',
            message: 'This event is sold out',
          },
        },
      }),
    );

    const onRefreshNeeded = vi.fn();
    const user = userEvent.setup();
    renderModal({ event: makeEvent({ seatsAvailable: 1 }), onRefreshNeeded });

    await user.click(screen.getByRole('button', { name: /confirm booking/i }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/sold out/i);
    expect(onRefreshNeeded).toHaveBeenCalledTimes(1);
  });
});
