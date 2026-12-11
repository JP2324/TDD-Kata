import { Injectable } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

/**
 * Guard that authenticates incoming requests via the configured `jwt` Passport strategy.
 */
@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {}
