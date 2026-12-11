import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { Role } from '../../users/enums/role.enum';
import { PublicUser } from '../../users/schemas/user.schema';
import { UsersRepository } from '../../users/users.repository';

export interface JwtPayload {
  sub: string;
  role: Role;
}

/**
 * Passport JWT strategy that validates bearer tokens against `JWT_SECRET`
 * and loads the user from the database on each request so deleted accounts
 * are locked out immediately.
 */
@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    configService: ConfigService,
    private readonly usersRepository: UsersRepository,
  ) {
    const secret = configService.getOrThrow<string>('JWT_SECRET').trim();
    if (!secret) {
      throw new Error('JWT_SECRET must be a non-empty string');
    }

    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: secret,
    });
  }

  async validate(payload: JwtPayload): Promise<PublicUser> {
    if (!payload?.sub) {
      throw new UnauthorizedException('Invalid or expired token');
    }

    const user = await this.usersRepository.findById(payload.sub);
    if (!user) {
      throw new UnauthorizedException('Invalid or expired token');
    }

    return {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
    };
  }
}
