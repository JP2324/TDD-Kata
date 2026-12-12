import { IsInt, Max, Min } from 'class-validator';

/**
 * Validated payload for `POST /api/events/:id/add-seats` (admin only).
 */
export class AddSeatsDto {
  @IsInt()
  @Min(1)
  @Max(1_000_000)
  seats!: number;
}
