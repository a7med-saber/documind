import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { UserRole } from '@prisma/client';
import type { FastifyRequest } from 'fastify';
import { ErrorCode } from 'src/common/constants/error-code.constants';
import { IS_PUBLIC_KEY } from './public.decorator';
import { TokenService } from './token.service';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly tokenService: TokenService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<
      FastifyRequest & {
        user?: { sub: string; role: UserRole };
      }
    >();
    const token = this.extractBearerToken(request);

    if (!token) {
      throw new UnauthorizedException({
        code: ErrorCode.TOKEN_MISSING,
        message: 'Access token is required',
      });
    }

    let payload: { sub: string; role?: UserRole };
    try {
      payload = await this.tokenService.verifyAccessToken(token);
    } catch (error: unknown) {
      const errorName = error instanceof Error ? error.name : undefined;
      if (errorName === 'TokenExpiredError') {
        throw new UnauthorizedException({
          code: ErrorCode.TOKEN_EXPIRED,
          message: 'Access token has expired',
        });
      }
      if (errorName === 'JsonWebTokenError') {
        throw new UnauthorizedException({
          code: ErrorCode.TOKEN_INVALID,
          message: 'Invalid access token',
        });
      }
      if (errorName === 'NotBeforeError') {
        throw new UnauthorizedException({
          code: ErrorCode.TOKEN_NOT_ACTIVE,
          message: 'Access token not yet valid',
        });
      }

      throw new UnauthorizedException({
        code: ErrorCode.AUTH_FAILED,
        message: 'Authentication failed',
      });
    }

    if (!payload.sub) {
      throw new UnauthorizedException({
        code: ErrorCode.TOKEN_INVALID,
        message: 'Invalid access token',
      });
    }

    const role =
      payload.role && Object.values(UserRole).includes(payload.role)
        ? payload.role
        : await this.tokenService.getUserRole(payload.sub);

    if (!role) {
      throw new UnauthorizedException({
        code: ErrorCode.TOKEN_INVALID,
        message: 'Invalid access token',
      });
    }

    request.user = { sub: payload.sub, role };
    return true;
  }

  private extractBearerToken(request: FastifyRequest): string | undefined {
    const authHeader = request.headers['authorization'];
    if (!authHeader || Array.isArray(authHeader)) {
      return undefined;
    }

    const [type, token] = authHeader.split(' ');
    return type === 'Bearer' ? token : undefined;
  }
}
