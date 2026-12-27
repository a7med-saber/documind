import { Injectable } from '@nestjs/common';
import { Prisma, SubscriptionStatus } from '@prisma/client';
import { TransactionHost, Transactional } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';

@Injectable()
export class SubscriptionRepository {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
  ) {}

  @Transactional()
  async persistStripeState(
    userId: string,
    existingSubscriptionId: string | undefined,
    data: Omit<Prisma.SubscriptionUncheckedCreateInput, 'userId'>,
    credits?: number,
  ) {
    if (existingSubscriptionId) {
      await this.txHost.tx.subscription.update({
        where: { id: existingSubscriptionId },
        data,
      });
    } else {
      await this.txHost.tx.subscription.upsert({
        where: { userId },
        create: { ...data, userId },
        update: data,
      });
    }

    if (credits !== undefined) {
      await this.txHost.tx.user.update({
        where: { id: userId },
        data: { credits },
      });
    }
  }

  findByUserId(userId: string) {
    return this.txHost.tx.subscription.findUnique({
      where: {
        userId,
      },
    });
  }

  findByStripeSubscriptionId(stripeSubscriptionId: string) {
    return this.txHost.tx.subscription.findUnique({
      where: {
        stripeSubscriptionId,
      },
    });
  }

  update(id: string, data: Prisma.SubscriptionUncheckedUpdateInput) {
    return this.txHost.tx.subscription.update({
      where: {
        id,
      },
      data,
    });
  }

  @Transactional()
  async applyPaidInvoiceOnce(
    invoiceId: string,
    userId: string,
    credits: number,
  ): Promise<boolean> {
    const inserted = await this.txHost.tx.processedStripeInvoice.createMany({
      data: [{ invoiceId }],
      skipDuplicates: true,
    });

    if (inserted.count === 0) {
      return false;
    }

    await this.txHost.tx.user.update({
      where: { id: userId },
      data: { credits },
    });

    return true;
  }

  delete(id: string) {
    return this.txHost.tx.subscription.delete({
      where: {
        id,
      },
    });
  }

  async findManyForAdmin(page: number, limit: number) {
    const [items, total] = await Promise.all([
      this.txHost.tx.subscription.findMany({
        skip: (page - 1) * limit,
        take: limit,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      }),
      this.txHost.tx.subscription.count(),
    ]);

    return { items, total };
  }

  async getGlobalStats() {
    const statusCounts = await this.txHost.tx.subscription.groupBy({
      by: ['status'],
      _count: {
        _all: true,
      },
    });

    const counts = Object.fromEntries(
      statusCounts.map(({ status, _count }) => [status, _count._all]),
    );

    return {
      total: statusCounts.reduce((sum, item) => sum + item._count._all, 0),
      active: counts[SubscriptionStatus.ACTIVE] ?? 0,
      trialing: counts[SubscriptionStatus.TRIALING] ?? 0,
      pastDue: counts[SubscriptionStatus.PAST_DUE] ?? 0,
      unpaid: counts[SubscriptionStatus.UNPAID] ?? 0,
      paused: counts[SubscriptionStatus.PAUSED] ?? 0,
      canceled: counts[SubscriptionStatus.CANCELED] ?? 0,
      incomplete: counts[SubscriptionStatus.INCOMPLETE] ?? 0,
      incompleteExpired: counts[SubscriptionStatus.INCOMPLETE_EXPIRED] ?? 0,
    };
  }
}
