import { BadRequestException } from '@nestjs/common';
import { EventCategory } from './enums/event-category.enum';
import { EventSortBy, SortOrder } from './enums/event-sort.enum';
import {
  buildEventsSort,
  buildUpcomingEventsFilter,
  parseSearchDateBound,
} from './events-query.builder';

describe('events-query.builder', () => {
  const fixedNow = new Date('2027-06-01T12:00:00.000Z');

  describe('parseSearchDateBound', () => {
    it('expands date-only YYYY-MM-DD strings to start/end of UTC day', () => {
      expect(parseSearchDateBound('2027-06-15', 'from').toISOString()).toBe(
        '2027-06-15T00:00:00.000Z',
      );
      expect(parseSearchDateBound('2027-06-15', 'to').toISOString()).toBe(
        '2027-06-15T23:59:59.999Z',
      );
    });

    it('preserves full ISO 8601 timestamps', () => {
      expect(parseSearchDateBound('2027-06-15T18:30:00.000Z', 'from').toISOString()).toBe(
        '2027-06-15T18:30:00.000Z',
      );
    });
  });

  describe('buildUpcomingEventsFilter', () => {
    it('always restricts results to upcoming events (dateTime > now) when no filters are given', () => {
      const filter = buildUpcomingEventsFilter({}, fixedNow);
      expect(filter).toEqual({
        dateTime: { $gt: fixedNow },
      });
    });

    it('uses the later of now and dateFrom as the lower bound so past events are never returned', () => {
      const pastFromFilter = buildUpcomingEventsFilter(
        { dateFrom: '2027-05-01T00:00:00.000Z', dateTo: '2027-06-10T00:00:00.000Z' },
        fixedNow,
      );
      expect(pastFromFilter).toEqual({
        dateTime: {
          $gt: fixedNow,
          $lte: new Date('2027-06-10T00:00:00.000Z'),
        },
      });

      const futureFromFilter = buildUpcomingEventsFilter(
        { dateFrom: '2027-06-05T00:00:00.000Z', dateTo: '2027-06-10' },
        fixedNow,
      );
      expect(futureFromFilter).toEqual({
        dateTime: {
          $gte: new Date('2027-06-05T00:00:00.000Z'),
          $lte: new Date('2027-06-10T23:59:59.999Z'),
        },
      });
    });

    it('builds escaped case-insensitive regexes, exact category, and inclusive price range', () => {
      const filter = buildUpcomingEventsFilter(
        {
          name: 'C++ (Live).*',
          venue: 'Arena [1]',
          category: EventCategory.Concert,
          minPrice: 0,
          maxPrice: 100,
        },
        fixedNow,
      );

      expect(filter).toEqual({
        dateTime: { $gt: fixedNow },
        name: { $regex: 'C\\+\\+ \\(Live\\)\\.\\*', $options: 'i' },
        venue: { $regex: 'Arena \\[1\\]', $options: 'i' },
        category: EventCategory.Concert,
        ticketPrice: { $gte: 0, $lte: 100 },
      });
    });

    it('ignores whitespace-only name and venue values', () => {
      const filter = buildUpcomingEventsFilter({ name: '   ', venue: '\t ' }, fixedNow);
      expect(filter).toEqual({ dateTime: { $gt: fixedNow } });
    });

    it('throws BadRequestException when dateFrom is after dateTo', () => {
      expect(() =>
        buildUpcomingEventsFilter(
          { dateFrom: '2027-06-10T00:00:00.000Z', dateTo: '2027-06-09T23:59:59.000Z' },
          fixedNow,
        ),
      ).toThrow(BadRequestException);
    });

    it('throws BadRequestException when minPrice exceeds maxPrice', () => {
      expect(() => buildUpcomingEventsFilter({ minPrice: 100, maxPrice: 50 }, fixedNow)).toThrow(
        BadRequestException,
      );
    });
  });

  describe('buildEventsSort', () => {
    it('defaults to dateTime ascending with _id ascending tie-breaker', () => {
      expect(buildEventsSort()).toEqual({ dateTime: 1, _id: 1 });
    });

    it('supports sorting by ticketPrice descending with _id tie-breaker', () => {
      expect(buildEventsSort(EventSortBy.TicketPrice, SortOrder.Desc)).toEqual({
        ticketPrice: -1,
        _id: 1,
      });
    });
  });
});
