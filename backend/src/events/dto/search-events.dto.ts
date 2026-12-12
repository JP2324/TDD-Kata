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
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => trimOptionalQueryString(value))
  @IsString()
  @MaxLength(100)
  name?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => trimOptionalQueryString(value))
  @IsString()
  @MaxLength(100)
  venue?: string;

  @IsOptional()
  @IsEnum(EventCategory)
  category?: EventCategory;

  @IsOptional()
  @IsString()
  @IsISO8601({ strict: true })
  dateFrom?: string;

  @IsOptional()
  @IsString()
  @IsISO8601({ strict: true })
  dateTo?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => toStrictNumber(value))
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(0)
  minPrice?: number;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => toStrictNumber(value))
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(0)
  maxPrice?: number;

  @IsOptional()
  @IsEnum(EventSortBy)
  sortBy?: EventSortBy;

  @IsOptional()
  @IsEnum(SortOrder)
  order?: SortOrder;
}
