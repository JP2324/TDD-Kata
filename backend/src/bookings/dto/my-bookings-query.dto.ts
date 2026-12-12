import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional } from 'class-validator';
import { PaginationQueryDto } from '../../events/dto/pagination-query.dto';
import { BookingStatus } from '../enums/booking-status.enum';

export const DEFAULT_MY_BOOKINGS_LIMIT = 20;

/**
 * Validated query parameters for `GET /api/bookings/me`.
 * Reuses bounded pagination rules from `PaginationQueryDto` (max 50) while applying
 * a bookings-specific default limit of 20 in `BookingsService.listMine`.
 */
export class MyBookingsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: BookingStatus })
  @IsOptional()
  @IsEnum(BookingStatus)
  status?: BookingStatus;
}
