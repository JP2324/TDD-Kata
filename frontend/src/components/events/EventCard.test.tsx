import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { EventItem } from '../../types';
import { EventCard } from './EventCard';

function makeEvent(overrides: Partial<EventItem> = {}): EventItem {
  const futureDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  return {
    id: 'evt-1',
    eventCode: 'ROCK-2026',
    name: 'Summer Rock Festival',
    venue: 'Madison Square Garden',
    category: 'concert',
    dateTime: futureDate,
    ticketPrice: 49.5,
    seatsAvailable: 42,
    ...overrides,
  };
}

describe('EventCard', () => {
  it('renders event metadata, formatted price, seats left, and calls onBook on click', async () => {
    const onBook = vi.fn();
    const event = makeEvent();
    const user = userEvent.setup();

    render(<EventCard event={event} onBook={onBook} />);

    expect(screen.getByText('Summer Rock Festival')).toBeInTheDocument();
    expect(screen.getByText('ROCK-2026')).toBeInTheDocument();
    expect(screen.getByText('Madison Square Garden')).toBeInTheDocument();
    expect(screen.getByText('Concert')).toBeInTheDocument();
    expect(screen.getByText('$49.50')).toBeInTheDocument();
    expect(screen.getByText(/42 seats left/i)).toBeInTheDocument();

    const bookButton = screen.getByRole('button', { name: /book tickets/i });
    expect(bookButton).toBeEnabled();

    await user.click(bookButton);
    expect(onBook).toHaveBeenCalledTimes(1);
    expect(onBook).toHaveBeenCalledWith(event);
  });

  it('displays "Free" for zero-priced events and highlights low availability', () => {
    render(
      <EventCard
        event={makeEvent({ ticketPrice: 0, seatsAvailable: 3, category: 'conference' })}
        onBook={vi.fn()}
      />,
    );

    expect(screen.getByText('Free')).toBeInTheDocument();
    expect(screen.getByText('Conference')).toBeInTheDocument();
    expect(screen.getByText(/only 3 left/i)).toBeInTheDocument();
  });

  it('shows a visible "Sold out" badge and disables booking when seatsAvailable is 0', () => {
    render(<EventCard event={makeEvent({ seatsAvailable: 0 })} onBook={vi.fn()} />);

    expect(screen.getByText(/^sold out$/i)).toBeInTheDocument();
    const bookButton = screen.getByRole('button', { name: /sold out/i });
    expect(bookButton).toBeDisabled();
  });

  it('shows a visible "Started" badge and disables booking when the event dateTime has passed', () => {
    const pastDate = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    render(
      <EventCard
        event={makeEvent({ dateTime: pastDate, seatsAvailable: 15 })}
        onBook={vi.fn()}
      />,
    );

    expect(screen.getByText(/^started$/i)).toBeInTheDocument();
    const bookButton = screen.getByRole('button', { name: /event started/i });
    expect(bookButton).toBeDisabled();
  });
});
