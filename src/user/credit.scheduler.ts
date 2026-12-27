import { Injectable } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { SubscriptionStatus } from '@prisma/client';

import { PrismaService } from 'src/prisma/prisma.service';
import { FREE_CREDITS } from 'src/subscription/subscription.constants';

@Injectable()
export class CreditScheduler {
  constructor(private readonly prisma: PrismaService) {}

  @Cron(CronExpression.EVERY_DAY_AT_MIDNIGHT, {
    timeZone: 'UTC',
    waitForCompletion: true,
  })
  async resetCredits(): Promise<void> {
    await this.prisma.user.updateMany({
      where: {
        credits: { lt: FREE_CREDITS },
        OR: [
          {
            subscription: null,
          },
          {
            subscription: {
              status: {
                notIn: [
                  SubscriptionStatus.ACTIVE,
                  SubscriptionStatus.TRIALING,
                  SubscriptionStatus.PAST_DUE,
                ],
              },
            },
          },
        ],
      },
      data: {
        credits: FREE_CREDITS,
      },
    });
  }
}
