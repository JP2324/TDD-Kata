import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError, AxiosHeaders } from 'axios';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { bookingsApi } from '../api/bookings.api';
import { eventsApi } from '../api/events.api';
import { ToastProvider } from '../context/ToastContext';
import type { Booking, EventItem, Paginated } from '../types';
import { EventsPage } from './EventsPage';

vi.mock('../api/events.api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/events.api')>();
  return {
    ...actual,
    eventsApi: {
      list: vi.fn(),
      search: vi.fn(),
      getById: vi.fn(),
    },
  };
});

vi.mock('../api/bookings.api', () => ({
  bookingsApi: {
    book: vi.fn(),
  },
}));

const mockedList = vi.mocked(eventsApi.list);
const mockedSearch = vi.mocked(eventsApi.search);
const mockedBook = vi.mocked(bookingsApi.book);

function makeEvent(overrides: Partial<EventItem> = {}): EventItem {
  return {
    id: 'evt-1',
    eventCode: 'CONF-101',
    name: 'Global TypeScript Summit',
    venue: 'Convention Center',
    category: 'conference',
    dateTime: new Date(Date.now() + 72 * 60 * 60 * 1000).toISOString(),
    ticketPrice: 75,
    seatsAvailable: 10,
    ...overrides,
  };
}

function makePaginated(
  data: EventItem[],
  metaOverrides: Partial<Paginated<EventItem>['meta']> = {},
): Paginated<EventItem> {
  return {
    data,
    meta: {
      page: 1,
      limit: 12,
      total: data.length,
      totalPages: data.length > 0 ? 1 : 0,
      ...metaOverrides,
    },
  };
}

function renderEventsPage() {
  return render(
    <MemoryRouter>
      <ToastProvider>
        <EventsPage />
      </ToastProvider>
    </MemoryRouter>,
  );
}

describe('EventsPage', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('shows loading skeletons first, then renders upcoming event cards', async () => {
    let resolveList!: (val: Paginated<EventItem>) => void;
    mockedList.mockImplementation(
      () =>
        new Promise<Paginated<EventItem>>((resolve) => {
          resolveList = resolve;
        }),
    );

    renderEventsPage();

    expect(screen.getByLabelText(/loading events/i)).toHaveAttribute('aria-busy', 'true');

    resolveList(
      makePaginated([
        makeEvent({ id: 'e1', name: 'Indie Rock Night', category: 'concert' }),
        makeEvent({ id: 'e2', name: 'Championship Finals', category: 'sports', seatsAvailable: 0 }),
      ]),
    );

    expect(await screen.findByText('Indie Rock Night')).toBeInTheDocument();
    expect(screen.getByText('Championship Finals')).toBeInTheDocument();
    expect(screen.getByText(/^sold out$/i)).toBeInTheDocument();
    expect(mockedList).toHaveBeenCalledWith(1, 12);
  });

  it('shows an error banner with retry when loading fails', async () => {
    const headers = new AxiosHeaders();
    mockedList
      .mockRejectedValueOnce(new AxiosError('Network Error', 'ERR_NETWORK', { headers }))
      .mockResolvedValueOnce(makePaginated([makeEvent({ name: 'Recovered Show' })]));

    const user = userEvent.setup();
    renderEventsPage();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/unable to reach|connection/i);

    await user.click(screen.getByRole('button', { name: /try again/i }));
    expect(await screen.findByText('Recovered Show')).toBeInTheDocument();
    expect(mockedList).toHaveBeenCalledTimes(2);
  });

  it('shows empty state and clear-filters action when search returns no matches', async () => {
    mockedList.mockResolvedValue(makePaginated([makeEvent({ name: 'Jazz Night' })]));
    mockedSearch.mockResolvedValue(makePaginated([]));

    const user = userEvent.setup();
    renderEventsPage();

    expect(await screen.findByText('Jazz Night')).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText(/category/i), 'theatre');

    expect(await screen.findByText(/no events match your filters/i)).toBeInTheDocument();
    expect(mockedSearch).toHaveBeenCalledWith(
      expect.objectContaining({ category: 'theatre', page: 1, limit: 12 }),
    );

    await user.click(screen.getByRole('button', { name: /clear filters/i }));
    expect(await screen.findByText('Jazz Night')).toBeInTheDocument();
  });

  it('debounces name and venue filters and combines category, date, price, and sort filters', async () => {
    mockedList.mockResolvedValue(makePaginated([makeEvent()]));
    mockedSearch.mockResolvedValue(makePaginated([makeEvent({ name: 'Rock Arena Live' })]));

    const user = userEvent.setup();
    renderEventsPage();

    await screen.findByText('Global TypeScript Summit');

    await user.type(screen.getByLabelText(/search events/i), 'Rock');
    await user.type(screen.getByLabelText(/venue/i), 'Arena');
    await user.selectOptions(screen.getByLabelText(/category/i), 'concert');
    await user.type(screen.getByLabelText(/min price/i), '20');
    await user.type(screen.getByLabelText(/max price/i), '100');
    await user.selectOptions(screen.getByLabelText(/sort by/i), 'ticketPrice:desc');

    await waitFor(
      () => {
        expect(mockedSearch).toHaveBeenLastCalledWith(
          expect.objectContaining({
            name: 'Rock',
            venue: 'Arena',
            category: 'concert',
            minPrice: '20',
            maxPrice: '100',
            sortBy: 'ticketPrice',
            order: 'desc',
            page: 1,
            limit: 12,
          }),
        );
      },
      { timeout: 2000 },
    );
  });

  it('blocks inverted price or date ranges with an inline alert instead of calling search', async () => {
    mockedList.mockResolvedValue(makePaginated([makeEvent()]));

    const user = userEvent.setup();
    renderEventsPage();
    await screen.findByText('Global TypeScript Summit');

    await user.type(screen.getByLabelText(/min price/i), '100');
    await user.type(screen.getByLabelText(/max price/i), '25');

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/min price cannot exceed max price/i);
    expect(mockedSearch).not.toHaveBeenCalled();
  });

  it('supports pagination across multiple pages', async () => {
    mockedList
      .mockResolvedValueOnce(
        makePaginated([makeEvent({ id: 'p1', name: 'Page One Event' })], {
          page: 1,
          limit: 12,
          total: 14,
          totalPages: 2,
        }),
      )
      .mockResolvedValueOnce(
        makePaginated([makeEvent({ id: 'p2', name: 'Page Two Event' })], {
          page: 2,
          limit: 12,
          total: 14,
          totalPages: 2,
        }),
      );

    const user = userEvent.setup();
    renderEventsPage();

    expect(await screen.findByText('Page One Event')).toBeInTheDocument();
    expect(screen.getByText(/page 1 of 2/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /next/i }));

    expect(await screen.findByText('Page Two Event')).toBeInTheDocument();
    expect(mockedList).toHaveBeenLastCalledWith(2, 12);
  });

  it('books tickets from an event card via the modal and immediately updates remaining seats', async () => {
    const event = makeEvent({ id: 'evt-7', name: 'Intimate Acoustic Set', seatsAvailable: 2 });
    const updatedEvent = { ...event, seatsAvailable: 0 };
    mockedList
      .mockResolvedValueOnce(makePaginated([event]))
      .mockResolvedValueOnce(makePaginated([updatedEvent]));

    const createdBooking: Booking = {
      id: 'bk-7',
      tickets: 2,
      totalPrice: 150,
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
    mockedBook.mockResolvedValue(createdBooking);

    const user = userEvent.setup();
    renderEventsPage();

    await screen.findByText('Intimate Acoustic Set');
    await user.click(screen.getByRole('button', { name: /book tickets/i }));

    await user.click(screen.getByRole('button', { name: /increase tickets/i }));
    await user.click(screen.getByRole('button', { name: /confirm booking/i }));

    await screen.findByText(/booking confirmed/i);
    await user.click(screen.getByRole('button', { name: /^done$/i }));

    expect(await screen.findByText(/^sold out$/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /sold out/i })).toBeDisabled();
  });
});
