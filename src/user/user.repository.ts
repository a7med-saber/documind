import { Injectable } from '@nestjs/common';
import { Prisma, UserRole } from '@prisma/client';
import { TransactionHost, Transactional } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';

const ADMIN_ROLE_CHANGE_LOCK_ID = 12845023;

@Injectable()
export class UserRepository {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
  ) {}

  create(data: Prisma.UserUncheckedCreateInput) {
    return this.txHost.tx.user.create({
      data: {
        ...data,
        collections: {
          create: {
            name: 'My Documents',
          },
        },
        subscription: {
          create: {
            plan: 'FREE',
          },
        },
      },
    });
  }

  findById(id: string) {
    return this.txHost.tx.user.findUnique({
      where: {
        id,
      },
    });
  }

  findByEmail(email: string) {
    return this.txHost.tx.user.findUnique({
      where: {
        email,
      },
    });
  }

  updateById(id: string, data: Prisma.UserUncheckedUpdateInput) {
    return this.txHost.tx.user.update({
      where: {
        id,
      },
      data,
    });
  }

  async adjustCredits(userId: string, amount: number) {
    const updatedUsers = await this.txHost.tx.user.updateManyAndReturn({
      where: { id: userId, credits: { gte: Math.max(0, -amount) } },
      data: {
        credits: { increment: amount },
      },
      select: { credits: true },
    });

    const updatedUser = updatedUsers[0];
    if (updatedUser) {
      return { status: 'updated' as const, credits: updatedUser.credits };
    }

    const userExists = await this.txHost.tx.user.findUnique({
      where: { id: userId },
      select: { id: true },
    });

    return userExists
      ? { status: 'insufficient-credits' as const }
      : { status: 'not-found' as const };
  }

  deleteById(id: string) {
    return this.txHost.tx.user.delete({
      where: {
        id,
      },
      select: {
        id: true,
        collections: {
          select: {
            documents: {
              select: {
                storageKey: true,
              },
            },
          },
        },
      },
    });
  }

  countByRole(role: UserRole) {
    return this.txHost.tx.user.count({ where: { role } });
  }

  @Transactional()
  async changeRoleSafely(userId: string, newRole: UserRole) {
    await this.txHost.tx
      .$queryRaw`SELECT pg_advisory_xact_lock(${ADMIN_ROLE_CHANGE_LOCK_ID})`;

    const user = await this.txHost.tx.user.findUnique({
      where: { id: userId },
      select: { role: true },
    });

    if (!user) {
      return { status: 'not-found' as const };
    }

    if (user.role === newRole) {
      return { status: 'unchanged' as const, role: user.role };
    }

    if (user.role === UserRole.ADMIN && newRole !== UserRole.ADMIN) {
      const adminCount = await this.txHost.tx.user.count({
        where: { role: UserRole.ADMIN },
      });

      if (adminCount <= 1) {
        return { status: 'last-admin' as const };
      }
    }

    await this.txHost.tx.user.update({
      where: { id: userId },
      data: { role: newRole },
    });

    return {
      status: 'changed' as const,
      before: user.role,
      after: newRole,
    };
  }

  async findManyForAdmin(page: number, limit: number) {
    const [items, total] = await Promise.all([
      this.txHost.tx.user.findMany({
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
          role: true,
          isVerified: true,
          createdAt: true,
        },
        skip: (page - 1) * limit,
        take: limit,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      }),
      this.txHost.tx.user.count(),
    ]);

    return { items, total };
  }

  async getGlobalStats() {
    const now = new Date();

    const startOfToday = new Date(now);
    startOfToday.setHours(0, 0, 0, 0);

    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

    const [total, verified, newToday, newThisMonth] = await Promise.all([
      this.txHost.tx.user.count(),

      this.txHost.tx.user.count({
        where: { isVerified: true },
      }),

      this.txHost.tx.user.count({
        where: {
          createdAt: { gte: startOfToday },
        },
      }),

      this.txHost.tx.user.count({
        where: {
          createdAt: { gte: startOfMonth },
        },
      }),
    ]);

    return {
      total,
      verified,
      newToday,
      newThisMonth,
    };
  }
}
