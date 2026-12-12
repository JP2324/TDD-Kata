import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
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

/**
 * Persistence layer for Booking documents.
 */
@Injectable()
export class BookingsRepository {
  constructor(@InjectModel(Booking.name) private readonly bookingModel: Model<BookingDocument>) {}

  async create(data: CreateBookingData): Promise<BookingDocument> {
    return this.bookingModel.create(data);
  }
}
