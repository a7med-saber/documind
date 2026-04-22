import {
  createParamDecorator,
  ExecutionContext,
  UnauthorizedException,
} from '@nestjs/common';
import { CurrentUserDto } from '../dto/currentUser.dto';

export const CurrentUser = createParamDecorator(
  (data: unknown, ctx: ExecutionContext): CurrentUserDto => {
    const request = ctx.switchToHttp().getRequest();

    if (!request.user || !request.user.sub) {
      throw new UnauthorizedException({
        code: 'AUTH_001',
        message: 'User not authenticated',
      });
    }

    return {
      id: request.user.sub,
    };
  },
);
