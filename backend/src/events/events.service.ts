import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Error as MongooseError, Types } from 'mongoose';
import { CreateEventDto } from './dto/create-event.dto';
import { UpdateEventDto } from './dto/update-event.dto';
import { normalizeEventCode, parseFutureEventDate, roundTicketPrice } from './events.helpers';
import { EventsRepository, UpdateEventData } from './events.repository';
import { EventDocument, EventResponse } from './schemas/event.schema';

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
