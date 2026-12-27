import { Injectable } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from 'src/prisma/prisma.service';

@Injectable()
export class OtpScheduler {
  constructor(private readonly prisma: PrismaService) {}
  @Cron(CronExpression.EVERY_HOUR, {
    timeZone: 'UTC',
    waitForCompletion: true,
  })
  async cleanupExpiredOtps() {
    await this.prisma.otp.deleteMany({
      where: {
        expiresAt: { lt: new Date() },
      },
    });
  }
}
