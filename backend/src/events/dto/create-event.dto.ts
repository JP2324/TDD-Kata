import { ApiProperty } from '@nestjs/swagger';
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
  @ApiProperty({ example: 'TECH-101', pattern: '^[A-Z0-9][A-Z0-9_-]{1,29}$' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsString()
  @Matches(EVENT_CODE_PATTERN, {
    message:
      'eventCode must be 2-30 characters starting with a letter or digit and containing only A-Z, 0-9, _ or -',
  })
  eventCode!: string;

  @ApiProperty({ example: 'Global Tech Summit', maxLength: 150 })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  name!: string;

  @ApiProperty({ example: 'Grand Convention Center', maxLength: 150 })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  venue!: string;

  @ApiProperty({ enum: EventCategory, example: EventCategory.Conference })
  @IsEnum(EventCategory)
  category!: EventCategory;

  @ApiProperty({ example: '2027-08-15T18:00:00.000Z' })
  @IsString()
  @IsISO8601({ strict: true })
  dateTime!: string;

  @ApiProperty({ example: 49.99, minimum: 0, maximum: 1_000_000 })
  @IsNumber({ allowNaN: false, allowInfinity: false, maxDecimalPlaces: 2 })
  @Min(0)
  @Max(1_000_000)
  ticketPrice!: number;

  @ApiProperty({ example: 200, minimum: 0, maximum: 1_000_000 })
  @IsInt()
  @Min(0)
  @Max(1_000_000)
  seatsAvailable!: number;
}
