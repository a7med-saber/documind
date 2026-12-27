import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { TransactionHost, Transactional } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { UserRole } from '@prisma/client';
import { randomBytes } from 'node:crypto';
import { ErrorCode } from 'src/common/constants/error-code.constants';

const REFRESH_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;

@Injectable()
export class TokenService {
  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
  ) {}

  verifyAccessToken(token: string): Promise<{ sub: string; role?: UserRole }> {
    return this.jwtService.verifyAsync<{
      sub: string;
      role?: UserRole;
    }>(token, {
      secret: this.configService.getOrThrow<string>('JWT_ACCESS_SECRET'),
    });
  }

  async getUserRole(userId: string): Promise<UserRole | null> {
    const user = await this.txHost.tx.user.findUnique({
      where: { id: userId },
      select: { role: true },
    });

    return user?.role ?? null;
  }

  generateAccessToken(userId: string, role: UserRole): Promise<string> {
    return this.jwtService.signAsync(
      { sub: userId, role },
      {
        secret: this.configService.getOrThrow<string>('JWT_ACCESS_SECRET'),
        expiresIn: '15m',
      },
    );
  }

  async generateRefreshToken(userId: string): Promise<string> {
    const token = randomBytes(64).toString('hex');

    await this.txHost.tx.refreshToken.create({
      data: {
        token,
        expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_MS),
        user: { connect: { id: userId } },
      },
    });

    return token;
  }

  async rotateRefreshToken(
    token: string,
  ): Promise<{ accessToken: string; refreshToken: string }> {
    const result = await this.rotateRefreshTokenInTransaction(token);

    if (result.status === 'invalid') {
      throw new UnauthorizedException({
        code: ErrorCode.INVALID_REFRESH_TOKEN,
        message: 'Refresh token is invalid',
      });
    }

    if (result.status === 'expired') {
      throw new UnauthorizedException({
        code: ErrorCode.REFRESH_TOKEN_EXPIRED,
        message: 'Refresh token has expired',
      });
    }

    return {
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
    };
  }

  @Transactional()
  protected async rotateRefreshTokenInTransaction(
    token: string,
  ): Promise<
    | { status: 'invalid' }
    | { status: 'expired' }
    | { status: 'rotated'; accessToken: string; refreshToken: string }
  > {
    const tokenEntity = await this.txHost.tx.refreshToken.findUnique({
      where: { token },
      include: { user: true },
    });

    if (!tokenEntity) {
      return { status: 'invalid' };
    }

    if (tokenEntity.expiresAt < new Date()) {
      await this.txHost.tx.refreshToken.delete({
        where: { token },
      });
      return { status: 'expired' };
    }

    await this.txHost.tx.refreshToken.delete({
      where: { token },
    });

    const userId = tokenEntity.user.id;
    const accessToken = await this.generateAccessToken(
      userId,
      tokenEntity.user.role,
    );
    const newRefreshToken = await this.generateRefreshToken(userId);

    return {
      status: 'rotated',
      accessToken,
      refreshToken: newRefreshToken,
    };
  }

  async revokeRefreshToken(token: string): Promise<void> {
    await this.txHost.tx.refreshToken.deleteMany({
      where: { token },
    });
  }
}
