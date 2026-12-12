import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { FilterQuery, Model, Types } from 'mongoose';
import { BookingStatus } from '../bookings/enums/booking-status.enum';
import { Booking, BookingDocument } from '../bookings/schemas/booking.schema';
import { EventCategory } from './enums/event-category.enum';
import { Event, EventDocument } from './schemas/event.schema';

export interface CreateEventData {
  eventCode: string;
  name: string;
  venue: string;
  category: EventCategory;
  dateTime: Date;
  ticketPrice: number;
  seatsAvailable: number;
}

export interface UpdateEventData {
  eventCode?: string;
  name?: string;
  venue?: string;
  category?: EventCategory;
  dateTime?: Date;
  ticketPrice?: number;
}

/**
 * Persistence layer for Event documents and event-scoped booking count checks.
 */
@Injectable()
export class EventsRepository {
  constructor(
    @InjectModel(Event.name) private readonly eventModel: Model<EventDocument>,
    @InjectModel(Booking.name) private readonly bookingModel: Model<BookingDocument>,
  ) {}

  async create(data: CreateEventData): Promise<EventDocument> {
    return this.eventModel.create(data);
  }

  async findById(id: string): Promise<EventDocument | null> {
    return this.eventModel.findById(id).exec();
  }

  async findByEventCode(eventCode: string): Promise<EventDocument | null> {
    return this.eventModel.findOne({ eventCode }).exec();
  }

  async updateById(id: string, data: UpdateEventData): Promise<EventDocument | null> {
    return this.eventModel.findByIdAndUpdate(id, { $set: data }, { new: true }).exec();
  }

  async deleteById(id: string): Promise<EventDocument | null> {
    return this.eventModel.findByIdAndDelete(id).exec();
  }

  /**
   * Atomically decrements `seatsAvailable` only when sufficient seats exist and
   * the event has not yet started (`dateTime > now`).
   */
  async decrementSeatsIfAvailable(
    eventId: string,
    tickets: number,
    now: Date,
  ): Promise<EventDocument | null> {
    return this.eventModel
      .findOneAndUpdate(
        {
          _id: eventId,
          seatsAvailable: { $gte: tickets },
          dateTime: { $gt: now },
        },
        { $inc: { seatsAvailable: -tickets } },
        { new: true },
      )
      .exec();
  }

  /**
   * Atomically increments `seatsAvailable` while enforcing `seatsAvailable + seats <= maxSeats`.
   */
  async incrementSeats(
    eventId: string,
    seats: number,
    maxSeats: number,
  ): Promise<EventDocument | null> {
    return this.eventModel
      .findOneAndUpdate(
        {
          _id: eventId,
          seatsAvailable: { $lte: maxSeats - seats },
        },
        { $inc: { seatsAvailable: seats } },
        { new: true },
      )
      .exec();
  }

  /**
   * Plain atomic `$inc` used exclusively for seat compensation / cancellation restoration.
   */
  async restoreSeats(eventId: string, tickets: number): Promise<EventDocument | null> {
    return this.eventModel
      .findOneAndUpdate({ _id: eventId }, { $inc: { seatsAvailable: tickets } }, { new: true })
      .exec();
  }

  async findPaginated(
    filter: FilterQuery<EventDocument>,
    sort: Record<string, 1 | -1>,
    skip: number,
    limit: number,
  ): Promise<EventDocument[]> {
    return this.eventModel.find(filter).sort(sort).skip(skip).limit(limit).exec();
  }

  async count(filter: FilterQuery<EventDocument>): Promise<number> {
    return this.eventModel.countDocuments(filter).exec();
  }

  async countConfirmedByEvent(eventId: string): Promise<number> {
    return this.bookingModel
      .countDocuments({
        event: new Types.ObjectId(eventId),
        status: BookingStatus.Confirmed,
      })
      .exec();
  }
}
