import { ApiProperty } from '@nestjs/swagger';
import { IsInt, Max, Min } from 'class-validator';

/**
 * Validated payload for `POST /api/events/:id/add-seats` (admin only).
 */
export class AddSeatsDto {
  @ApiProperty({ example: 50, minimum: 1, maximum: 1_000_000 })
  @IsInt()
  @Min(1)
  @Max(1_000_000)
  seats!: number;
}
