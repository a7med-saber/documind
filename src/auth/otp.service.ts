import { Injectable, UnauthorizedException } from '@nestjs/common';
import { Purpose } from '@prisma/client';
import { ErrorCode } from 'src/common/constants/error-code.constants';
import { TransactionHost, Transactional } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';

@Injectable()
export class OtpService {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
  ) {}

  generate(): string {
    return Math.floor(100000 + Math.random() * 900000).toString();
  }

  @Transactional()
  async create(userId: string, purpose: Purpose): Promise<string> {
    await this.txHost.tx
      .$queryRaw`SELECT "id" FROM "users" WHERE "id" = ${userId} FOR UPDATE`;

    const existingOtp = await this.txHost.tx.otp.findUnique({
      where: { userId_purpose: { userId, purpose } },
    });

    if (existingOtp && existingOtp.expiresAt > new Date()) {
      return existingOtp.code;
    }

    const code = this.generate();
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000);

    if (existingOtp) {
      await this.txHost.tx.otp.update({
        where: { id: existingOtp.id },
        data: { code, expiresAt },
      });
    } else {
      await this.txHost.tx.otp.create({
        data: {
          code,
          purpose,
          expiresAt,
          userId,
        },
      });
    }

    return code;
  }

  async verify(userId: string, code: string, purpose: Purpose): Promise<void> {
    const result = await this.verifyInTransaction(userId, code, purpose);

    if (result === 'invalid') {
      throw new UnauthorizedException({
        code: ErrorCode.INVALID_OTP,
        message: 'OTP is invalid',
      });
    }

    if (result === 'expired') {
      throw new UnauthorizedException({
        code: ErrorCode.OTP_EXPIRED,
        message: 'OTP has expired',
      });
    }
  }

  @Transactional()
  private async verifyInTransaction(
    userId: string,
    code: string,
    purpose: Purpose,
  ): Promise<'invalid' | 'expired' | 'verified'> {
    await this.txHost.tx
      .$queryRaw`SELECT "id" FROM "users" WHERE "id" = ${userId} FOR UPDATE`;

    const otp = await this.txHost.tx.otp.findUnique({
      where: { userId_purpose: { userId, purpose } },
    });

    if (!otp || code !== otp.code) {
      return 'invalid';
    }

    if (otp.expiresAt < new Date()) {
      await this.txHost.tx.otp.delete({ where: { id: otp.id } });
      return 'expired';
    }

    await this.txHost.tx.otp.delete({ where: { id: otp.id } });
    return 'verified';
  }
}
