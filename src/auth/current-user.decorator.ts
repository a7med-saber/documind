import { UserRole } from '@prisma/client';
import {
  createParamDecorator,
  ExecutionContext,
  UnauthorizedException,
} from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { ErrorCode } from 'src/common/constants/error-code.constants';

type AuthenticatedRequest = FastifyRequest & {
  user?: {
    sub?: string;
    role?: UserRole;
  };
};

export interface CurrentUserPayload {
  id: string;
  role: UserRole;
}

export const CurrentUser = createParamDecorator(
  (data: keyof CurrentUserPayload | undefined, context: ExecutionContext) => {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();

    if (!request.user?.sub || !request.user.role) {
      throw new UnauthorizedException({
        code: ErrorCode.UNAUTHORIZED,
        message: 'User not authenticated',
      });
    }

    const user = {
      id: request.user.sub,
      role: request.user.role,
    };

    return data ? user[data] : user;
  },
);
