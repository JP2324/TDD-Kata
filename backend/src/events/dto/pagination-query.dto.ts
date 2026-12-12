import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';

export const DEFAULT_EVENTS_PAGE = 1;
export const DEFAULT_EVENTS_LIMIT = 12;
export const MAX_EVENTS_LIMIT = 50;

/**
 * Converts numeric query strings strictly without treating empty strings as 0
 * or coercing non-string operator objects.
 */
export function toStrictNumber(value: unknown): unknown {
  if (value === undefined) {
    return undefined;
  }
  if (typeof value === 'number') {
    return value;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed === '') {
      return Number.NaN;
    }
    return Number(trimmed);
  }
  return value;
}

/**
 * Shared bounded pagination query parameters for event list and search endpoints.
 */
export class PaginationQueryDto {
  @ApiPropertyOptional({ minimum: 1, default: DEFAULT_EVENTS_PAGE })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => toStrictNumber(value))
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ minimum: 1, maximum: MAX_EVENTS_LIMIT, default: DEFAULT_EVENTS_LIMIT })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => toStrictNumber(value))
  @IsInt()
  @Min(1)
  @Max(MAX_EVENTS_LIMIT)
  limit?: number;
}
