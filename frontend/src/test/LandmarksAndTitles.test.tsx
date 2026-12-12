import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { bookingsApi } from '../api/bookings.api';
import { eventsApi } from '../api/events.api';
import { AuthProvider } from '../context/AuthContext';
import { ToastProvider } from '../context/ToastContext';
import { AdminEventsPage } from '../pages/AdminEventsPage';
import { EventsPage } from '../pages/EventsPage';
import { LoginPage } from '../pages/LoginPage';
import { MyBookingsPage } from '../pages/MyBookingsPage';
import { NotFoundPage } from '../pages/NotFoundPage';
import { RegisterPage } from '../pages/RegisterPage';

vi.mock('../api/events.api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/events.api')>();
  return {
    ...actual,
    eventsApi: {
      ...actual.eventsApi,
      list: vi.fn(),
      search: vi.fn(),
    },
  };
});

vi.mock('../api/bookings.api', () => ({
  bookingsApi: {
    book: vi.fn(),
    listMine: vi.fn(),
    cancel: vi.fn(),
  },
}));

const mockedEventsList = vi.mocked(eventsApi.list);
const mockedBookingsList = vi.mocked(bookingsApi.listMine);

describe('Skip link, main landmark, and route document titles', () => {
  afterEach(() => {
    vi.clearAllMocks();
    document.title = '';
  });

  it('makes "Skip to main content" the first focusable element and moves focus to <main id="main-content">', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.tab();
    const skipLink = screen.getByRole('link', { name: /skip to main content/i });
    expect(skipLink).toHaveFocus();
    expect(skipLink).toHaveAttribute('href', '#main-content');

    const mains = screen.getAllByRole('main');
    expect(mains).toHaveLength(1);
    const main = mains[0];
    expect(main).toHaveAttribute('id', 'main-content');
    expect(main).toHaveAttribute('tabindex', '-1');

    await user.click(skipLink);
    expect(main).toHaveFocus();
  });

  it('sets distinct document titles on every page route', async () => {
    mockedEventsList.mockResolvedValue({
      data: [],
      meta: { page: 1, limit: 12, total: 0, totalPages: 0 },
    });
    mockedBookingsList.mockResolvedValue({
      data: [],
      meta: { page: 1, limit: 20, total: 0, totalPages: 0 },
    });

    const pages: Array<{ element: React.ReactNode; expectedTitle: string }> = [
      { element: <EventsPage />, expectedTitle: 'Events | EventHub' },
      { element: <MyBookingsPage />, expectedTitle: 'My Bookings | EventHub' },
      { element: <AdminEventsPage />, expectedTitle: 'Admin | EventHub' },
      { element: <LoginPage />, expectedTitle: 'Log in | EventHub' },
      { element: <RegisterPage />, expectedTitle: 'Register | EventHub' },
      { element: <NotFoundPage />, expectedTitle: 'Page not found | EventHub' },
    ];

    for (const { element, expectedTitle } of pages) {
      const { unmount } = render(
        <MemoryRouter>
          <ToastProvider>
            <AuthProvider>{element}</AuthProvider>
          </ToastProvider>
        </MemoryRouter>,
      );
      expect(document.title).toBe(expectedTitle);
      unmount();
    }
  });
});
