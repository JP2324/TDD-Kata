import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { EventsFilterBar, type EventFilterState } from './EventsFilterBar';

const EMPTY_FILTERS: EventFilterState = {
  name: '',
  venue: '',
  category: '',
  dateFrom: '',
  dateTo: '',
  minPrice: '',
  maxPrice: '',
  sortBy: 'dateTime',
  order: 'asc',
};

describe('EventsFilterBar active filter chips', () => {
  it('renders no chips or clear-all button when no filters are active', () => {
    render(
      <EventsFilterBar
        filters={EMPTY_FILTERS}
        rangeError={null}
        hasActiveFilters={false}
        onChange={vi.fn()}
        onSortChange={vi.fn()}
        onClear={vi.fn()}
      />,
    );

    expect(screen.queryByRole('button', { name: /clear all filters/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('list', { name: /active filters/i })).not.toBeInTheDocument();
  });

  it('renders removable chips for each active filter and a Clear all filters button', async () => {
    const onChange = vi.fn();
    const onSortChange = vi.fn();
    const onClear = vi.fn();
    const user = userEvent.setup();

    render(
      <EventsFilterBar
        filters={{
          name: 'Rock',
          venue: 'Arena',
          category: 'concert',
          dateFrom: '2026-07-01',
          dateTo: '2026-07-31',
          minPrice: '10',
          maxPrice: '100',
          sortBy: 'ticketPrice',
          order: 'desc',
        }}
        rangeError={null}
        hasActiveFilters
        onChange={onChange}
        onSortChange={onSortChange}
        onClear={onClear}
      />,
    );

    const chipsList = screen.getByRole('list', { name: /active filters/i });
    expect(chipsList).toHaveTextContent('Name: Rock');
    expect(chipsList).toHaveTextContent('Venue: Arena');
    expect(chipsList).toHaveTextContent('Category: Concert');
    expect(chipsList).toHaveTextContent('From: 2026-07-01');
    expect(chipsList).toHaveTextContent('To: 2026-07-31');
    expect(chipsList).toHaveTextContent('Min: $10');
    expect(chipsList).toHaveTextContent('Max: $100');

    await user.click(screen.getByRole('button', { name: /remove category filter/i }));
    expect(onChange).toHaveBeenCalledWith('category', '');

    await user.click(screen.getByRole('button', { name: /remove name filter/i }));
    expect(onChange).toHaveBeenCalledWith('name', '');

    await user.click(screen.getByRole('button', { name: /remove sort filter/i }));
    expect(onSortChange).toHaveBeenCalledWith('dateTime', 'asc');

    await user.click(screen.getByRole('button', { name: /clear all filters/i }));
    expect(onClear).toHaveBeenCalledTimes(1);
  });
});
