import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { FilterQuery, Model, Types } from 'mongoose';
import { EventDocument } from '../events/schemas/event.schema';
import { BookingStatus } from './enums/booking-status.enum';
import { Booking, BookingDocument } from './schemas/booking.schema';

export interface CreateBookingData {
  user: Types.ObjectId;
  event: Types.ObjectId;
  tickets: number;
  totalPrice: number;
  bookedAt: Date;
  status: BookingStatus;
}

export type PopulatedBookingDocument = Omit<BookingDocument, 'event'> & {
  event: EventDocument | null;
};

/**
 * Persistence layer for Booking documents.
 */
@Injectable()
export class BookingsRepository {
  constructor(@InjectModel(Booking.name) private readonly bookingModel: Model<BookingDocument>) {}

  async create(data: CreateBookingData): Promise<BookingDocument> {
    return this.bookingModel.create(data);
  }

  async findByIdWithEvent(id: string): Promise<PopulatedBookingDocument | null> {
    return (await this.bookingModel
      .findById(id)
      .populate('event')
      .exec()) as unknown as PopulatedBookingDocument | null;
  }

  /**
   * Atomically flips a booking from `confirmed` to `cancelled` for the owning user.
   * Returns `null` if a concurrent cancellation already flipped it.
   */
  async cancelIfConfirmed(
    bookingId: string,
    userId: string,
    cancelledAt: Date,
  ): Promise<PopulatedBookingDocument | null> {
    return (await this.bookingModel
      .findOneAndUpdate(
        {
          _id: new Types.ObjectId(bookingId),
          user: new Types.ObjectId(userId),
          status: BookingStatus.Confirmed,
        },
        {
          $set: {
            status: BookingStatus.Cancelled,
            cancelledAt,
          },
        },
        { new: true },
      )
      .populate('event')
      .exec()) as unknown as PopulatedBookingDocument | null;
  }

  /**
   * Compensation update reverting a cancelled booking back to `confirmed`
   * if seat restoration fails after the atomic flip.
   */
  async revertCancellation(bookingId: string, userId: string): Promise<BookingDocument | null> {
    return this.bookingModel
      .findOneAndUpdate(
        {
          _id: new Types.ObjectId(bookingId),
          user: new Types.ObjectId(userId),
          status: BookingStatus.Cancelled,
        },
        {
          $set: {
            status: BookingStatus.Confirmed,
            cancelledAt: null,
          },
        },
        { new: true },
      )
      .exec();
  }

  async findByUser(
    userId: string,
    status: BookingStatus | undefined,
    skip: number,
    limit: number,
  ): Promise<PopulatedBookingDocument[]> {
    const filter = this.buildUserFilter(userId, status);
    return (await this.bookingModel
      .find(filter)
      .sort({ bookedAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit)
      .populate('event')
      .exec()) as unknown as PopulatedBookingDocument[];
  }

  async countByUser(userId: string, status: BookingStatus | undefined): Promise<number> {
    return this.bookingModel.countDocuments(this.buildUserFilter(userId, status)).exec();
  }

  private buildUserFilter(
    userId: string,
    status: BookingStatus | undefined,
  ): FilterQuery<BookingDocument> {
    const filter: FilterQuery<BookingDocument> = {
      user: new Types.ObjectId(userId),
    };
    if (status) {
      filter.status = status;
    }
    return filter;
  }
}
