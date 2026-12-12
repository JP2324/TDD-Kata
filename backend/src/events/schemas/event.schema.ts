import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import { EventCategory } from '../enums/event-category.enum';

export type EventDocument = Omit<HydratedDocument<Event>, 'id'> & { id: string };

export interface EventResponse {
  id: string;
  eventCode: string;
  name: string;
  venue: string;
  category: EventCategory;
  dateTime: Date;
  ticketPrice: number;
  seatsAvailable: number;
}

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
export class Event {
  @Prop({ type: String, required: true, unique: true, uppercase: true, trim: true })
  eventCode!: string;

  @Prop({ type: String, required: true, trim: true, maxlength: 150 })
  name!: string;

  @Prop({ type: String, required: true, trim: true, maxlength: 150 })
  venue!: string;

  @Prop({ type: String, enum: EventCategory, required: true })
  category!: EventCategory;

  @Prop({ type: Date, required: true, index: true })
  dateTime!: Date;

  /**
   * Ticket price stored as a Number rounded to 2 decimal places (sufficient for
   * standard currency amounts capped at 1,000,000; bookings snapshot totalPrice).
   */
  @Prop({ type: Number, required: true, min: 0 })
  ticketPrice!: number;

  @Prop({ type: Number, required: true, min: 0 })
  seatsAvailable!: number;
}

export const EventSchema = SchemaFactory.createForClass(Event);

// `{ dateTime: 1 }` is already indexed on the property for upcoming event queries.
// Compound `{ category: 1, dateTime: 1 }` supports category filtering sorted by upcoming dateTime.
// `{ ticketPrice: 1 }` supports price-range filtering and price sorting.
// No MongoDB text index is added because substring case-insensitive regex matching is required by the spec.
EventSchema.index({ category: 1, dateTime: 1 });
EventSchema.index({ ticketPrice: 1 });
