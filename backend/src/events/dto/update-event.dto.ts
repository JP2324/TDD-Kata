import { Transform } from 'class-transformer';
import {
  IsEnum,
  IsISO8601,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { EventCategory } from '../enums/event-category.enum';

const EVENT_CODE_PATTERN = /^[A-Z0-9][A-Z0-9_-]{1,29}$/;

/**
 * Validated payload for partial event updates (admin only).
 * `seatsAvailable` is intentionally omitted so seat changes go through `add-seats`.
 */
export class UpdateEventDto {
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsString()
  @Matches(EVENT_CODE_PATTERN, {
    message:
      'eventCode must be 2-30 characters starting with a letter or digit and containing only A-Z, 0-9, _ or -',
  })
  eventCode?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  name?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  venue?: string;

  @IsOptional()
  @IsEnum(EventCategory)
  category?: EventCategory;

  @IsOptional()
  @IsString()
  @IsISO8601({ strict: true })
  dateTime?: string;

  @IsOptional()
  @IsNumber({ allowNaN: false, allowInfinity: false, maxDecimalPlaces: 2 })
  @Min(0)
  @Max(1_000_000)
  ticketPrice?: number;
}
