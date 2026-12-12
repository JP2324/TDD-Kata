import { ApiProperty } from '@nestjs/swagger';
import { IsInt, Max, Min } from 'class-validator';

/**
 * Validated payload for `POST /api/events/:id/book`.
 * Implicit conversion is disabled globally so string values are rejected.
 */
export class CreateBookingDto {
  @ApiProperty({ example: 2, minimum: 1, maximum: 1_000_000 })
  @IsInt()
  @Min(1)
  @Max(1_000_000)
  tickets!: number;
}
