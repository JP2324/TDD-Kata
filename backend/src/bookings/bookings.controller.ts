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
@Controller()
@UseGuards(JwtAuthGuard)
export class BookingsController {
  constructor(private readonly bookingsService: BookingsService) {}

  @Post('events/:id/book')
  book(
    @Param('id') eventId: string,
    @CurrentUser() user: PublicUser,
    @Body() dto: CreateBookingDto,
  ): Promise<BookingResponse> {
    return this.bookingsService.book(eventId, user.id, dto);
  }

  @Get('bookings/me')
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
  cancel(
    @Param('id') bookingId: string,
    @CurrentUser() user: PublicUser,
    @Body() _body: CancelBookingDto,
  ): Promise<CancelledBookingResponse> {
    return this.bookingsService.cancel(bookingId, user.id);
  }
}
