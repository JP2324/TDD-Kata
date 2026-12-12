import { Body, Controller, Param, Post, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PublicUser } from '../users/schemas/user.schema';
import { BookingResponse, BookingsService } from './bookings.service';
import { CreateBookingDto } from './dto/create-booking.dto';

/**
 * Exposes authenticated ticket booking endpoints.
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
}
