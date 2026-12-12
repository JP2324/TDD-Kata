import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PublicUser } from '../users/schemas/user.schema';
import {
  BookingResponse,
  BookingsService,
  CancelledBookingResponse,
  PaginatedBookingsResponse,
} from './bookings.service';
import { CancelBookingDto } from './dto/cancel-booking.dto';
import { CreateBookingDto } from './dto/create-booking.dto';
import { MyBookingsQueryDto } from './dto/my-bookings-query.dto';

/**
 * Exposes authenticated ticket booking, caller booking history, and cancellation endpoints.
 * Static route `GET bookings/me` is declared before any parameterized `bookings/:id/...` route.
 */
@ApiTags('Bookings')
@ApiBearerAuth()
@Controller()
@UseGuards(JwtAuthGuard)
export class BookingsController {
  constructor(private readonly bookingsService: BookingsService) {}

  @Post('events/:id/book')
  @ApiOperation({ summary: 'Atomically book tickets for an upcoming event' })
  @ApiResponse({ status: 201, description: 'Confirmed booking with snapshotted totalPrice' })
  @ApiResponse({ status: 400, description: 'VALIDATION_ERROR, INVALID_ID, or INSUFFICIENT_SEATS' })
  @ApiResponse({ status: 404, description: 'NOT_FOUND' })
  @ApiResponse({ status: 409, description: 'SOLD_OUT or EVENT_STARTED' })
  book(
    @Param('id') eventId: string,
    @CurrentUser() user: PublicUser,
    @Body() dto: CreateBookingDto,
  ): Promise<BookingResponse> {
    return this.bookingsService.book(eventId, user.id, dto);
  }

  @Get('bookings/me')
  @ApiOperation({ summary: 'List bookings belonging to the authenticated caller (newest first)' })
  @ApiResponse({ status: 200, description: 'Paginated caller bookings { data, meta }' })
  @ApiResponse({ status: 400, description: 'VALIDATION_ERROR' })
  listMine(
    @CurrentUser() user: PublicUser,
    @Query() query: MyBookingsQueryDto,
  ): Promise<PaginatedBookingsResponse> {
    return this.bookingsService.listMine(user.id, query);
  }

  /**
   * Cancels a booking owned by the caller. Uses `CancelBookingDto` so extra request body
   * fields are consistently rejected (`forbidNonWhitelisted: true`) while empty bodies pass.
   */
  @Post('bookings/:id/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Cancel a confirmed booking owned by the caller before event start' })
  @ApiResponse({ status: 200, description: 'Cancelled booking with cancelledAt timestamp' })
  @ApiResponse({ status: 400, description: 'INVALID_ID or VALIDATION_ERROR' })
  @ApiResponse({ status: 403, description: 'FORBIDDEN — caller is not booking owner' })
  @ApiResponse({ status: 404, description: 'NOT_FOUND' })
  @ApiResponse({ status: 409, description: 'ALREADY_CANCELLED or EVENT_STARTED' })
  cancel(
    @Param('id') bookingId: string,
    @CurrentUser() user: PublicUser,
    @Body() _body: CancelBookingDto,
  ): Promise<CancelledBookingResponse> {
    return this.bookingsService.cancel(bookingId, user.id);
  }
}
