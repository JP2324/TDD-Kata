import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError, AxiosHeaders } from 'axios';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { bookingsApi } from '../api/bookings.api';
import { ToastContainer } from '../components/ToastContainer';
import { ToastProvider } from '../context/ToastContext';
import type { Paginated, UserBooking } from '../types';
import { MyBookingsPage } from './MyBookingsPage';

vi.mock('../api/bookings.api', () => ({
  bookingsApi: {
    book: vi.fn(),
    listMine: vi.fn(),
    cancel: vi.fn(),
  },
}));

const mockedListMine = vi.mocked(bookingsApi.listMine);
const mockedCancel = vi.mocked(bookingsApi.cancel);

function makeBooking(overrides: Partial<UserBooking> = {}): UserBooking {
  const futureDate = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString();
  return {
    id: 'bk-1',
    tickets: 2,
    totalPrice: 99.98,
    bookedAt: '2026-06-10T14:30:00.000Z',
    status: 'confirmed',
    cancelledAt: null,
    canCancel: true,
    event: {
      id: 'evt-1',
      eventCode: 'ROCK-01',
      name: 'Rock Night',
      venue: 'Metro Arena',
      category: 'concert',
      dateTime: futureDate,
      ticketPrice: 49.99,
    },
    ...overrides,
  };
}

function makePaginated(
  data: UserBooking[],
  metaOverrides: Partial<Paginated<UserBooking>['meta']> = {},
): Paginated<UserBooking> {
  return {
    data,
    meta: {
      page: 1,
      limit: 20,
      total: data.length,
      totalPages: data.length > 0 ? 1 : 0,
      ...metaOverrides,
    },
  };
}

function renderMyBookings() {
  return render(
    <MemoryRouter initialEntries={['/my-bookings']}>
      <ToastProvider>
        <MyBookingsPage />
        <ToastContainer />
      </ToastProvider>
    </MemoryRouter>,
  );
}

describe('MyBookingsPage', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('shows loading skeletons, then renders bookings in returned order with status labels and metadata', async () => {
    let resolveList!: (val: Paginated<UserBooking>) => void;
    mockedListMine.mockImplementation(
      () =>
        new Promise<Paginated<UserBooking>>((resolve) => {
          resolveList = resolve;
        }),
    );

    renderMyBookings();
    expect(screen.getByLabelText(/loading bookings/i)).toHaveAttribute('aria-busy', 'true');

    const newer = makeBooking({
      id: 'bk-new',
      tickets: 3,
      totalPrice: 149.97,
      event: {
        id: 'evt-2',
        eventCode: 'TECH-22',
        name: 'Tech Summit',
        venue: 'Grand Hall',
        category: 'conference',
        dateTime: new Date(Date.now() + 10 * 24 * 60 * 60 * 1000).toISOString(),
        ticketPrice: 49.99,
      },
    });
    const older = makeBooking({
      id: 'bk-old',
      status: 'cancelled',
      cancelledAt: '2026-06-11T09:00:00.000Z',
      canCancel: false,
      totalPrice: 0,
    });

    resolveList(makePaginated([newer, older]));

    expect(await screen.findByText('Tech Summit')).toBeInTheDocument();
    expect(screen.getByText('TECH-22')).toBeInTheDocument();
    expect(screen.getByText('Grand Hall')).toBeInTheDocument();
    expect(screen.getByText('$149.97')).toBeInTheDocument();
    expect(screen.getByText('Free')).toBeInTheDocument();

    const cards = screen.getAllByTestId('booking-item');
    expect(cards).toHaveLength(2);
    expect(within(cards[0]).getByText('Tech Summit')).toBeInTheDocument();
    expect(within(cards[0]).getByText('Confirmed')).toBeInTheDocument();
    expect(within(cards[1]).getByText('Rock Night')).toBeInTheDocument();
    expect(within(cards[1]).getByText('Cancelled')).toBeInTheDocument();
  });

  it('shows an empty state linking to events and an error state with retry', async () => {
    const headers = new AxiosHeaders();
    mockedListMine
      .mockRejectedValueOnce(new AxiosError('Network Error', 'ERR_NETWORK', { headers }))
      .mockResolvedValueOnce(makePaginated([]));

    const user = userEvent.setup();
    renderMyBookings();

    expect(await screen.findByRole('alert')).toHaveTextContent(/unable to reach|connection/i);
    await user.click(screen.getByRole('button', { name: /try again/i }));

    expect(await screen.findByText(/no bookings yet/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /browse events/i })).toHaveAttribute('href', '/');
  });

  it('shows Cancel button ONLY when canCancel is true and event has not started, and hides it for cancelled, started, or deleted events', async () => {
    const pastDate = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    mockedListMine.mockResolvedValue(
      makePaginated([
        makeBooking({ id: 'bk-active', canCancel: true }),
        makeBooking({
          id: 'bk-cancelled',
          status: 'cancelled',
          canCancel: false,
          event: {
            id: 'evt-c',
            eventCode: 'CAN-01',
            name: 'Cancelled Show',
            venue: 'Hall A',
            category: 'theatre',
            dateTime: new Date(Date.now() + 72 * 60 * 60 * 1000).toISOString(),
            ticketPrice: 20,
          },
        }),
        makeBooking({
          id: 'bk-started',
          status: 'confirmed',
          canCancel: true, // even if server flag lags, client clock blocks started event
          event: {
            id: 'evt-p',
            eventCode: 'PAST-01',
            name: 'Already Started Gig',
            venue: 'Hall B',
            category: 'concert',
            dateTime: pastDate,
            ticketPrice: 30,
          },
        }),
        makeBooking({
          id: 'bk-deleted',
          status: 'cancelled',
          canCancel: false,
          event: null,
        }),
      ]),
    );

    renderMyBookings();

    expect(await screen.findByText('Rock Night')).toBeInTheDocument();
    expect(screen.getByText(/event no longer available/i)).toBeInTheDocument();

    const items = screen.getAllByTestId('booking-item');
    expect(within(items[0]).getByRole('button', { name: /cancel booking/i })).toBeInTheDocument();
    expect(within(items[1]).queryByRole('button', { name: /cancel/i })).not.toBeInTheDocument();
    expect(within(items[2]).queryByRole('button', { name: /cancel/i })).not.toBeInTheDocument();
    expect(within(items[3]).queryByRole('button', { name: /cancel/i })).not.toBeInTheDocument();
  });

  it('supports status filtering (resetting to page 1) and pagination', async () => {
    mockedListMine
      .mockResolvedValueOnce(
        makePaginated([makeBooking({ id: 'bk-1' })], {
          page: 1,
          limit: 20,
          total: 25,
          totalPages: 2,
        }),
      )
      .mockResolvedValueOnce(
        makePaginated([makeBooking({ id: 'bk-2', event: { ...makeBooking().event!, name: 'Page 2 Show' } })], {
          page: 2,
          limit: 20,
          total: 25,
          totalPages: 2,
        }),
      )
      .mockResolvedValueOnce(
        makePaginated([makeBooking({ id: 'bk-3', status: 'cancelled', canCancel: false })], {
          page: 1,
          limit: 20,
          total: 1,
          totalPages: 1,
        }),
      );

    const user = userEvent.setup();
    renderMyBookings();

    await screen.findByText('Rock Night');
    await user.click(screen.getByRole('button', { name: /next/i }));
    expect(await screen.findByText('Page 2 Show')).toBeInTheDocument();
    expect(mockedListMine).toHaveBeenLastCalledWith({ page: 2, limit: 20, status: '' });

    await user.click(screen.getByRole('button', { name: /^cancelled$/i }));
    await waitFor(() => {
      expect(mockedListMine).toHaveBeenLastCalledWith({ page: 1, limit: 20, status: 'cancelled' });
    });
  });

  it('cancels a booking via ConfirmDialog with double-click guard, toast, and row update', async () => {
    let resolveCancel!: (val: UserBooking) => void;
    mockedCancel.mockImplementation(
      () =>
        new Promise<UserBooking>((resolve) => {
          resolveCancel = resolve;
        }),
    );

    const active = makeBooking({ id: 'bk-cancel-me', tickets: 3 });
    mockedListMine.mockResolvedValue(makePaginated([active]));

    const user = userEvent.setup();
    renderMyBookings();

    await screen.findByText('Rock Night');
    await user.click(screen.getByRole('button', { name: /cancel booking for rock night/i }));

    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent(/rock night/i);
    expect(dialog).toHaveTextContent(/your 3 tickets will be returned to the event's available seats/i);

    const confirmBtn = within(dialog).getByRole('button', { name: /yes, cancel booking/i });
    await user.click(confirmBtn);
    expect(confirmBtn).toBeDisabled();
    await user.click(confirmBtn);
    expect(mockedCancel).toHaveBeenCalledTimes(1);
    expect(mockedCancel).toHaveBeenCalledWith('bk-cancel-me');

    resolveCancel({
      ...active,
      status: 'cancelled',
      cancelledAt: new Date().toISOString(),
      canCancel: false,
    });

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(screen.getByText(/booking cancelled/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /cancel booking for rock night/i })).not.toBeInTheDocument();
  });

  it('closes dialog, shows explanatory toast, and refetches on ALREADY_CANCELLED or EVENT_STARTED', async () => {
    const headers = new AxiosHeaders();
    mockedListMine.mockResolvedValue(makePaginated([makeBooking({ id: 'bk-race' })]));
    mockedCancel.mockRejectedValueOnce(
      new AxiosError('Conflict', 'ERR_BAD_REQUEST', { headers }, undefined, {
        status: 409,
        statusText: 'Conflict',
        headers,
        config: { headers },
        data: { error: { code: 'EVENT_STARTED', message: 'Cannot cancel after the event has started' } },
      }),
    );

    const user = userEvent.setup();
    renderMyBookings();

    await screen.findByText('Rock Night');
    await user.click(screen.getByRole('button', { name: /cancel booking for rock night/i }));
    await user.click(screen.getByRole('button', { name: /yes, cancel booking/i }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(screen.getByText(/cannot cancel after the event has started/i)).toBeInTheDocument();
    expect(mockedListMine).toHaveBeenCalledTimes(2);
  });

  it('keeps ConfirmDialog open with inline error on NETWORK_ERROR so user can retry', async () => {
    const headers = new AxiosHeaders();
    mockedListMine.mockResolvedValue(makePaginated([makeBooking({ id: 'bk-net' })]));
    mockedCancel.mockRejectedValueOnce(new AxiosError('Network Error', 'ERR_NETWORK', { headers }));

    const user = userEvent.setup();
    renderMyBookings();

    await screen.findByText('Rock Night');
    await user.click(screen.getByRole('button', { name: /cancel booking for rock night/i }));
    await user.click(screen.getByRole('button', { name: /yes, cancel booking/i }));

    const dialog = screen.getByRole('dialog');
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      /unable to reach|connection/i,
    );
    expect(within(dialog).getByRole('button', { name: /yes, cancel booking/i })).toBeEnabled();
  });
});
