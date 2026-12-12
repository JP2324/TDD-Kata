import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';
import { BookingStatus } from '../enums/booking-status.enum';

export type BookingDocument = Omit<HydratedDocument<Booking>, 'id'> & { id: string };

@Schema({
  timestamps: true,
  autoIndex: true,
  toJSON: {
    transform: (_doc, ret: Record<string, unknown>) => {
      ret.id = String(ret._id);
      delete ret._id;
      delete ret.__v;
      return ret;
    },
  },
})
export class Booking {
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User', required: true })
  user!: Types.ObjectId;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Event', required: true })
  event!: Types.ObjectId;

  @Prop({ type: Number, required: true, min: 1 })
  tickets!: number;

  /**
   * Snapshotted total price (event.ticketPrice at booking time * tickets), stored
   * as a Number rounded to 2 decimals so subsequent event price updates never
   * alter historical booking totals.
   */
  @Prop({ type: Number, required: true, min: 0 })
  totalPrice!: number;

  @Prop({ type: Date, required: true, default: () => new Date() })
  bookedAt!: Date;

  @Prop({ type: String, enum: BookingStatus, default: BookingStatus.Confirmed })
  status!: BookingStatus;

  @Prop({ type: Date, default: null })
  cancelledAt?: Date | null;
}

export const BookingSchema = SchemaFactory.createForClass(Booking);

// Supports GET /api/bookings/me filtered by user and sorted newest first (`bookedAt: -1`).
BookingSchema.index({ user: 1, bookedAt: -1 });
// Supports confirmed-booking existence checks on event deletion.
BookingSchema.index({ event: 1, status: 1 });
