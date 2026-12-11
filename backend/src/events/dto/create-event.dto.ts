import { Transform } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsISO8601,
  IsNotEmpty,
  IsNumber,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { EventCategory } from '../enums/event-category.enum';

const EVENT_CODE_PATTERN = /^[A-Z0-9][A-Z0-9_-]{1,29}$/;

/**
 * Validated payload for creating a new event (admin only).
 */
export class CreateEventDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsString()
  @Matches(EVENT_CODE_PATTERN, {
    message:
      'eventCode must be 2-30 characters starting with a letter or digit and containing only A-Z, 0-9, _ or -',
  })
  eventCode!: string;

  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  name!: string;

  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  venue!: string;

  @IsEnum(EventCategory)
  category!: EventCategory;

  @IsString()
  @IsISO8601({ strict: true })
  dateTime!: string;

  @IsNumber({ allowNaN: false, allowInfinity: false, maxDecimalPlaces: 2 })
  @Min(0)
  @Max(1_000_000)
  ticketPrice!: number;

  @IsInt()
  @Min(0)
  @Max(1_000_000)
  seatsAvailable!: number;
}
