import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Error as MongooseError, FilterQuery, Types } from 'mongoose';
import { AddSeatsDto } from './dto/add-seats.dto';
import { CreateEventDto } from './dto/create-event.dto';
import {
  DEFAULT_EVENTS_LIMIT,
  DEFAULT_EVENTS_PAGE,
  PaginationQueryDto,
} from './dto/pagination-query.dto';
import { SearchEventsDto } from './dto/search-events.dto';
import { UpdateEventDto } from './dto/update-event.dto';
import { EventSortBy, SortOrder } from './enums/event-sort.enum';
import { buildEventsSort, buildUpcomingEventsFilter } from './events-query.builder';
import { normalizeEventCode, parseFutureEventDate, roundTicketPrice } from './events.helpers';
import { EventsRepository, UpdateEventData } from './events.repository';
import { EventDocument, EventResponse } from './schemas/event.schema';

export interface PaginatedEventsResponse {
  data: EventResponse[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

const MAX_SEATS_CAPACITY = 1_000_000;

/**
 * Encapsulates event management business rules: event code normalization & uniqueness,
 * future-date enforcement, 2-decimal price rounding, and confirmed-booking delete guards.
 */
@Injectable()
export class EventsService {
  constructor(private readonly eventsRepository: EventsRepository) {}

  /**
   * Creates a new event after normalizing fields, enforcing a future start date,
   * and verifying `eventCode` uniqueness.
   */
  async create(dto: CreateEventDto): Promise<EventResponse> {
    const dateTime = parseFutureEventDate(dto.dateTime);
    const eventCode = normalizeEventCode(dto.eventCode);

    const existing = await this.eventsRepository.findByEventCode(eventCode);
    if (existing) {
      throw new ConflictException(`Event with code "${eventCode}" already exists`);
    }

    try {
      const created = await this.eventsRepository.create({
        eventCode,
        name: dto.name.trim(),
        venue: dto.venue.trim(),
        category: dto.category,
        dateTime,
        ticketPrice: roundTicketPrice(dto.ticketPrice),
        seatsAvailable: dto.seatsAvailable,
      });

      return this.toEventResponse(created);
    } catch (error: unknown) {
      if (this.isMongoDuplicateKeyError(error)) {
        throw new ConflictException(`Event with code "${eventCode}" already exists`);
      }
      throw error;
    }
  }

  /**
   * Lists upcoming events sorted chronologically by `dateTime` ascending with bounded pagination.
   */
  async list(
    query: PaginationQueryDto = {},
    now: Date = new Date(),
  ): Promise<PaginatedEventsResponse> {
    const filter = buildUpcomingEventsFilter({}, now);
    const sort = buildEventsSort(EventSortBy.DateTime, SortOrder.Asc);
    return this.executePaginatedQuery(filter, sort, query);
  }

  /**
   * Searches upcoming events using combinable filters, escaped regex matching, sorting,
   * and bounded pagination.
   */
  async search(
    query: SearchEventsDto = {},
    now: Date = new Date(),
  ): Promise<PaginatedEventsResponse> {
    const filter = buildUpcomingEventsFilter(query, now);
    const sort = buildEventsSort(query.sortBy, query.order);
    return this.executePaginatedQuery(filter, sort, query);
  }

  /**
   * Retrieves a single event by its MongoDB ObjectId.
   */
  async findById(id: string): Promise<EventResponse> {
    this.assertValidObjectId(id);

    const event = await this.eventsRepository.findById(id);
    if (!event) {
      throw new NotFoundException('Event not found');
    }

    return this.toEventResponse(event);
  }

  /**
   * Partially updates an event's mutable fields (excluding `seatsAvailable`).
   * Updating `ticketPrice` does not alter existing bookings, which snapshot `totalPrice`.
   */
  async update(id: string, dto: UpdateEventDto): Promise<EventResponse> {
    this.assertValidObjectId(id);

    const hasAtLeastOneField =
      dto.eventCode !== undefined ||
      dto.name !== undefined ||
      dto.venue !== undefined ||
      dto.category !== undefined ||
      dto.dateTime !== undefined ||
      dto.ticketPrice !== undefined;

    if (!hasAtLeastOneField) {
      throw new BadRequestException('At least one updatable field must be provided');
    }

    const existing = await this.eventsRepository.findById(id);
    if (!existing) {
      throw new NotFoundException('Event not found');
    }

    const updateData: UpdateEventData = {};
    let normalizedCode: string | undefined;

    if (dto.eventCode !== undefined) {
      normalizedCode = normalizeEventCode(dto.eventCode);
      if (normalizedCode !== existing.eventCode) {
        const duplicate = await this.eventsRepository.findByEventCode(normalizedCode);
        if (duplicate && duplicate.id !== existing.id) {
          throw new ConflictException(`Event with code "${normalizedCode}" already exists`);
        }
      }
      updateData.eventCode = normalizedCode;
    }

    if (dto.name !== undefined) {
      updateData.name = dto.name.trim();
    }

    if (dto.venue !== undefined) {
      updateData.venue = dto.venue.trim();
    }

    if (dto.category !== undefined) {
      updateData.category = dto.category;
    }

    if (dto.dateTime !== undefined) {
      updateData.dateTime = parseFutureEventDate(dto.dateTime);
    }

    if (dto.ticketPrice !== undefined) {
      updateData.ticketPrice = roundTicketPrice(dto.ticketPrice);
    }

    try {
      const updated = await this.eventsRepository.updateById(id, updateData);
      if (!updated) {
        throw new NotFoundException('Event not found');
      }

      return this.toEventResponse(updated);
    } catch (error: unknown) {
      if (this.isMongoDuplicateKeyError(error)) {
        const codeLabel = normalizedCode ?? existing.eventCode;
        throw new ConflictException(`Event with code "${codeLabel}" already exists`);
      }
      throw error;
    }
  }

  /**
   * Deletes an event when it has no confirmed bookings (cancelled-only bookings do not block deletion).
   */
  async remove(id: string): Promise<void> {
    this.assertValidObjectId(id);

    const existing = await this.eventsRepository.findById(id);
    if (!existing) {
      throw new NotFoundException('Event not found');
    }

    const confirmedBookings = await this.eventsRepository.countConfirmedByEvent(id);
    if (confirmedBookings > 0) {
      throw new ConflictException('Cannot delete an event that has confirmed bookings');
    }

    await this.eventsRepository.deleteById(id);
  }

  /**
   * Atomically adds seats to an event while enforcing the 1,000,000 seatsAvailable cap.
   * Adding seats to an event that has already started is intentionally permitted so admins
   * can reconcile inventory records without affecting past-event booking rules.
   */
  async addSeats(id: string, dto: AddSeatsDto): Promise<EventResponse> {
    this.assertValidObjectId(id);

    const updated = await this.eventsRepository.incrementSeats(id, dto.seats, MAX_SEATS_CAPACITY);
    if (updated) {
      return this.toEventResponse(updated);
    }

    const existing = await this.eventsRepository.findById(id);
    if (!existing) {
      throw new NotFoundException('Event not found');
    }

    throw new BadRequestException(
      `Adding ${dto.seats} seats would exceed the maximum capacity of ${MAX_SEATS_CAPACITY}`,
    );
  }

  private async executePaginatedQuery(
    filter: FilterQuery<EventDocument>,
    sort: Record<string, 1 | -1>,
    query: PaginationQueryDto,
  ): Promise<PaginatedEventsResponse> {
    const page = query.page ?? DEFAULT_EVENTS_PAGE;
    const limit = query.limit ?? DEFAULT_EVENTS_LIMIT;
    const skip = (page - 1) * limit;

    const [events, total] = await Promise.all([
      this.eventsRepository.findPaginated(filter, sort, skip, limit),
      this.eventsRepository.count(filter),
    ]);

    return {
      data: events.map((event) => this.toEventResponse(event)),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  private assertValidObjectId(id: string): void {
    if (!Types.ObjectId.isValid(id)) {
      throw new MongooseError.CastError('ObjectId', id, '_id');
    }
  }

  private toEventResponse(event: EventDocument): EventResponse {
    return {
      id: event.id,
      eventCode: event.eventCode,
      name: event.name,
      venue: event.venue,
      category: event.category,
      dateTime: event.dateTime,
      ticketPrice: event.ticketPrice,
      seatsAvailable: event.seatsAvailable,
    };
  }

  private isMongoDuplicateKeyError(error: unknown): boolean {
    return typeof error === 'object' && error !== null && 'code' in error && error.code === 11000;
  }
}
