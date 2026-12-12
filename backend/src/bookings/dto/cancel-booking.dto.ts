/**
 * Empty request body DTO for `POST /api/bookings/:id/cancel`.
 * Paired with the global `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true })`,
 * this rejects any unexpected body fields (such as a spoofed `userId`) while permitting
 * omitted or empty `{}` request bodies.
 */
export class CancelBookingDto {}
