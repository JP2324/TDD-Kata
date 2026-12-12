import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError, AxiosHeaders } from 'axios';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { eventsApi } from '../api/events.api';
import { ToastContainer } from '../components/ToastContainer';
import { ToastProvider } from '../context/ToastContext';
import { toLocalInputFromIso } from '../lib/event-form';
import type { EventItem, Paginated } from '../types';
import { AdminEventsPage } from './AdminEventsPage';

vi.mock('../api/events.api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/events.api')>();
  return {
    ...actual,
    eventsApi: {
      list: vi.fn(),
      search: vi.fn(),
      getById: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      remove: vi.fn(),
      addSeats: vi.fn(),
    },
  };
});

const mockedList = vi.mocked(eventsApi.list);
const mockedSearch = vi.mocked(eventsApi.search);
const mockedCreate = vi.mocked(eventsApi.create);
const mockedUpdate = vi.mocked(eventsApi.update);
const mockedRemove = vi.mocked(eventsApi.remove);
const mockedAddSeats = vi.mocked(eventsApi.addSeats);

function makeEvent(overrides: Partial<EventItem> = {}): EventItem {
  return {
    id: 'evt-1',
    eventCode: 'ROCK-01',
    name: 'Rock Night',
    venue: 'Metro Arena',
    category: 'concert',
    dateTime: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
    ticketPrice: 49.99,
    seatsAvailable: 50,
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

function renderAdminEvents() {
  return render(
    <MemoryRouter initialEntries={['/admin/events']}>
      <ToastProvider>
        <AdminEventsPage />
        <ToastContainer />
      </ToastProvider>
    </MemoryRouter>,
  );
}

describe('AdminEventsPage', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('shows loading skeletons then lists upcoming events with status badges and accessible per-event actions', async () => {
    let resolveList!: (val: Paginated<EventItem>) => void;
    mockedList.mockImplementation(
      () =>
        new Promise<Paginated<EventItem>>((resolve) => {
          resolveList = resolve;
        }),
    );

    renderAdminEvents();
    expect(screen.getByLabelText(/loading events/i)).toHaveAttribute('aria-busy', 'true');

    const pastDate = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    resolveList(
      makePaginated([
        makeEvent({ id: 'e1', name: 'Rock Night', seatsAvailable: 50 }),
        makeEvent({
          id: 'e2',
          eventCode: 'SOLD-01',
          name: 'Sold Out Show',
          ticketPrice: 0,
          seatsAvailable: 0,
        }),
        makeEvent({
          id: 'e3',
          eventCode: 'PAST-01',
          name: 'Started Gig',
          ticketPrice: 25,
          dateTime: pastDate,
        }),
      ]),
    );

    expect(await screen.findByText('Rock Night')).toBeInTheDocument();
    expect(screen.getByText('ROCK-01')).toBeInTheDocument();
    expect(screen.getByText('$49.99')).toBeInTheDocument();
    expect(screen.getByText('Available')).toBeInTheDocument();
    expect(screen.getByText('Sold out')).toBeInTheDocument();
    expect(screen.getByText('Started')).toBeInTheDocument();

    expect(screen.getByRole('button', { name: 'Edit Rock Night' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add seats to Rock Night' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete Rock Night' })).toBeInTheDocument();
  });

  it('shows error state with retry and empty state with a create button', async () => {
    const headers = new AxiosHeaders();
    mockedList
      .mockRejectedValueOnce(new AxiosError('Network Error', 'ERR_NETWORK', { headers }))
      .mockResolvedValueOnce(makePaginated([]));

    const user = userEvent.setup();
    renderAdminEvents();

    expect(await screen.findByRole('alert')).toHaveTextContent(/unable to reach|connection/i);
    await user.click(screen.getByRole('button', { name: /try again/i }));

    expect(await screen.findByText(/no events yet/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /create your first event/i }));
    expect(screen.getByRole('dialog', { name: /create new event/i })).toBeInTheDocument();
  });

  it('searches events by name using debounced search API', async () => {
    mockedList.mockResolvedValue(makePaginated([makeEvent({ name: 'Rock Night' })]));
    mockedSearch.mockResolvedValue(makePaginated([makeEvent({ id: 'e2', name: 'Jazz Gala' })]));

    const user = userEvent.setup();
    renderAdminEvents();
    await screen.findByText('Rock Night');

    await user.type(screen.getByLabelText(/search events by name/i), 'Jazz');

    await waitFor(
      () => {
        expect(mockedSearch).toHaveBeenCalledWith(
          expect.objectContaining({ name: 'Jazz', page: 1, limit: 12 }),
        );
      },
      { timeout: 2000 },
    );
    expect(await screen.findByText('Jazz Gala')).toBeInTheDocument();
  });

  it('creates an event, closes modal, shows toast, and refetches list', async () => {
    const created = makeEvent({ id: 'evt-new', eventCode: 'NEW-01', name: 'New Year Concert' });
    mockedList
      .mockResolvedValueOnce(makePaginated([makeEvent()]))
      .mockResolvedValueOnce(makePaginated([makeEvent(), created]));
    mockedCreate.mockResolvedValue(created);

    const user = userEvent.setup();
    renderAdminEvents();
    await screen.findByText('Rock Night');

    await user.click(screen.getByRole('button', { name: /new event/i }));
    const dialog = screen.getByRole('dialog', { name: /create new event/i });

    const futureLocal = toLocalInputFromIso(
      new Date(Date.now() + 20 * 24 * 60 * 60 * 1000).toISOString(),
    );
    await user.type(within(dialog).getByLabelText(/event code/i), 'NEW-01');
    await user.type(within(dialog).getByLabelText(/event name/i), 'New Year Concert');
    await user.type(within(dialog).getByLabelText(/venue/i), 'City Hall');
    fireEvent.change(within(dialog).getByLabelText(/date and time/i), {
      target: { value: futureLocal },
    });
    await user.type(within(dialog).getByLabelText(/ticket price/i), '30');
    await user.type(within(dialog).getByLabelText(/initial capacity/i), '100');
    await user.click(within(dialog).getByRole('button', { name: /create event/i }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(screen.getByText(/event created/i)).toBeInTheDocument();
    expect(await screen.findByText('New Year Concert')).toBeInTheDocument();
  });

  it('updates row on edit success and updates seats on add-seats success', async () => {
    const initial = makeEvent({ id: 'evt-1', name: 'Rock Night', seatsAvailable: 20 });
    const edited = { ...initial, name: 'Rock Night Encore' };
    const withMoreSeats = { ...edited, seatsAvailable: 35 };

    mockedList.mockResolvedValue(makePaginated([initial]));
    mockedUpdate.mockResolvedValue(edited);
    mockedAddSeats.mockResolvedValue(withMoreSeats);

    const user = userEvent.setup();
    renderAdminEvents();
    await screen.findByText('Rock Night');

    // Edit
    await user.click(screen.getByRole('button', { name: 'Edit Rock Night' }));
    const editDialog = screen.getByRole('dialog', { name: /edit event/i });
    const nameInput = within(editDialog).getByLabelText(/event name/i);
    await user.clear(nameInput);
    await user.type(nameInput, 'Rock Night Encore');
    await user.click(within(editDialog).getByRole('button', { name: /save changes/i }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(screen.getByText('Rock Night Encore')).toBeInTheDocument();

    // Add seats
    await user.click(screen.getByRole('button', { name: 'Add seats to Rock Night Encore' }));
    const seatsDialog = screen.getByRole('dialog', { name: /add seats/i });
    const seatsInput = within(seatsDialog).getByLabelText(/seats to add/i);
    await user.clear(seatsInput);
    await user.type(seatsInput, '15');
    await user.click(within(seatsDialog).getByRole('button', { name: /add seats/i }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(screen.getByText('35')).toBeInTheDocument();
  });

  it('deletes an event after confirmation, handles 409 confirmed bookings cleanly, and refetches on 404', async () => {
    const headers = new AxiosHeaders();
    const evtA = makeEvent({ id: 'evt-a', name: 'Alpha Show' });
    const evtB = makeEvent({ id: 'evt-b', eventCode: 'BETA-01', name: 'Beta Show' });

    mockedList.mockResolvedValue(makePaginated([evtA, evtB]));
    mockedRemove
      .mockRejectedValueOnce(
        new AxiosError('Conflict', 'ERR_BAD_REQUEST', { headers }, undefined, {
          status: 409,
          statusText: 'Conflict',
          headers,
          config: { headers },
          data: {
            error: {
              code: 'CONFLICT',
              message: 'Cannot delete event with confirmed bookings',
            },
          },
        }),
      )
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(
        new AxiosError('Not Found', 'ERR_BAD_REQUEST', { headers }, undefined, {
          status: 404,
          statusText: 'Not Found',
          headers,
          config: { headers },
          data: { error: { code: 'NOT_FOUND', message: 'Event not found' } },
        }),
      );

    const user = userEvent.setup();
    renderAdminEvents();
    await screen.findByText('Alpha Show');

    // 409 conflict: shows exact user-friendly message and keeps list intact
    await user.click(screen.getByRole('button', { name: 'Delete Alpha Show' }));
    const confirmDialog = screen.getByRole('dialog');
    expect(confirmDialog).toHaveTextContent(/alpha show/i);
    await user.click(within(confirmDialog).getByRole('button', { name: /delete event/i }));

    expect(
      await screen.findByText('This event has confirmed bookings and cannot be deleted'),
    ).toBeInTheDocument();
    expect(screen.getByText('Alpha Show')).toBeInTheDocument();

    // Close dialog via Cancel, then delete Alpha Show successfully
    await user.click(within(confirmDialog).getByRole('button', { name: /^cancel$/i }));
    await user.click(screen.getByRole('button', { name: 'Delete Alpha Show' }));
    await user.click(screen.getByRole('button', { name: /delete event/i }));

    await waitFor(() => {
      expect(screen.queryByText('Alpha Show')).not.toBeInTheDocument();
    });
    expect(screen.getByText(/event deleted/i)).toBeInTheDocument();

    // 404 on Beta Show triggers refetch
    const listCallsBefore = mockedList.mock.calls.length;
    await user.click(screen.getByRole('button', { name: 'Delete Beta Show' }));
    await user.click(screen.getByRole('button', { name: /delete event/i }));

    await waitFor(() => {
      expect(mockedList.mock.calls.length).toBeGreaterThan(listCallsBefore);
    });
  });
});
