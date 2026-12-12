import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEnum, IsISO8601, IsNumber, IsOptional, IsString, MaxLength, Min } from 'class-validator';
import { EventCategory } from '../enums/event-category.enum';
import { EventSortBy, SortOrder } from '../enums/event-sort.enum';
import { PaginationQueryDto, toStrictNumber } from './pagination-query.dto';

/**
 * Trims string filter inputs and treats whitespace-only values as absent (`undefined`),
 * while preserving non-string inputs (e.g. NoSQL operator objects) so `@IsString()` rejects them.
 */
function trimOptionalQueryString(value: unknown): unknown {
  if (typeof value !== 'string') {
    return value;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

/**
 * Validated query parameters for `GET /api/events/search`.
 */
export class SearchEventsDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    description: 'Case-insensitive substring match on event name',
    maxLength: 100,
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => trimOptionalQueryString(value))
  @IsString()
  @MaxLength(100)
  name?: string;

  @ApiPropertyOptional({ description: 'Case-insensitive substring match on venue', maxLength: 100 })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => trimOptionalQueryString(value))
  @IsString()
  @MaxLength(100)
  venue?: string;

  @ApiPropertyOptional({ enum: EventCategory })
  @IsOptional()
  @IsEnum(EventCategory)
  category?: EventCategory;

  @ApiPropertyOptional({
    description: 'Inclusive start ISO 8601 date or YYYY-MM-DD (UTC start of day)',
  })
  @IsOptional()
  @IsString()
  @IsISO8601({ strict: true })
  dateFrom?: string;

  @ApiPropertyOptional({
    description: 'Inclusive end ISO 8601 date or YYYY-MM-DD (UTC end of day)',
  })
  @IsOptional()
  @IsString()
  @IsISO8601({ strict: true })
  dateTo?: string;

  @ApiPropertyOptional({ minimum: 0 })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => toStrictNumber(value))
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(0)
  minPrice?: number;

  @ApiPropertyOptional({ minimum: 0 })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => toStrictNumber(value))
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(0)
  maxPrice?: number;

  @ApiPropertyOptional({ enum: EventSortBy, default: EventSortBy.DateTime })
  @IsOptional()
  @IsEnum(EventSortBy)
  sortBy?: EventSortBy;

  @ApiPropertyOptional({ enum: SortOrder, default: SortOrder.Asc })
  @IsOptional()
  @IsEnum(SortOrder)
  order?: SortOrder;
}
