import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { PrismaService } from 'src/prisma/prisma.service';

@Injectable()
export class CollectionRepository {
  constructor(private readonly prisma: PrismaService) {}

  create(data: Prisma.CollectionUncheckedCreateInput) {
    return this.prisma.collection.create({
      data,
    });
  }

  findByIdAndUserId(collectionId: string, userId: string) {
    return this.prisma.collection.findUnique({
      where: {
        id: collectionId,
        userId,
      },
      include: {
        documents: { orderBy: { createdAt: 'desc' } },
      },
    });
  }

  findManyByUserId(
    userId: string,
    cursor:
      | {
          id: string;
          createdAt: Date;
        }
      | undefined,
    limit: number,
  ) {
    return this.prisma.collection.findMany({
      where: {
        userId,
        ...(cursor && {
          OR: [
            {
              createdAt: { lt: cursor.createdAt },
            },
            { createdAt: cursor.createdAt, id: { lt: cursor.id } },
          ],
        }),
      },
      select: {
        id: true,
        name: true,
        createdAt: true,
      },
      take: limit + 1,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
  }

  updateByIdAndUserId(
    collectionId: string,
    userId: string,
    data: Prisma.CollectionUncheckedUpdateInput,
  ) {
    return this.prisma.collection.update({
      where: {
        id: collectionId,
        userId,
      },
      data,
    });
  }

  deleteByIdAndUserId(id: string, userId: string) {
    return this.prisma.collection.delete({
      where: { id, userId },
      select: {
        documents: {
          select: { storageKey: true },
        },
      },
    });
  }

  countByUserId(userId: string) {
    return this.prisma.collection.count({
      where: { userId },
    });
  }

  async getDashboardOverview(userId: string) {
    const [total, recentCollections] = await Promise.all([
      this.prisma.collection.count({
        where: { userId },
      }),

      this.prisma.collection.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        take: 5,
        select: {
          id: true,
          name: true,
          createdAt: true,
          _count: {
            select: {
              documents: true,
            },
          },
        },
      }),
    ]);

    return {
      total,
      recentCollections: recentCollections.map(({ _count, ...collection }) => ({
        ...collection,
        documentCount: _count.documents,
      })),
    };
  }

  async getGlobalStats() {
    const total = await this.prisma.collection.count();

    return { total };
  }
}
