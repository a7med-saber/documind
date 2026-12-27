import { Injectable } from '@nestjs/common';
import { DocumentStatus, Prisma } from '@prisma/client';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';

import type {
  DocumentStatusTransitionData,
  GetDocumentsData,
} from './document.types';
import type { CreatedAtCursor } from 'src/common/pagination/cursor-pagination';

@Injectable()
export class DocumentRepository {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
  ) {}

  create(data: {
    name: string;
    storageKey: string;
    mimeType: string;
    size: number;
    collectionId: string;
    userId: string;
  }) {
    const { collectionId, userId, ...documentData } = data;
    return this.txHost.tx.document.create({
      data: {
        ...documentData,
        collection: {
          connect: {
            id: collectionId,
            userId,
          },
        },
      },
    });
  }

  findById(id: string) {
    return this.txHost.tx.document.findUnique({
      where: {
        id,
      },
      include: {
        conversations: { orderBy: { createdAt: 'desc' } },
      },
    });
  }

  findByIdAndUserId(id: string, userId: string) {
    return this.txHost.tx.document.findFirst({
      where: {
        id,
        collection: {
          userId,
        },
      },
      include: {
        conversations: { orderBy: { createdAt: 'desc' } },
      },
    });
  }

  findByStorageKey(storageKey: string) {
    return this.txHost.tx.document.findUnique({
      where: {
        storageKey,
      },
    });
  }

  async findManyForAdmin(page: number, limit: number) {
    const [items, total] = await Promise.all([
      this.txHost.tx.document.findMany({
        skip: (page - 1) * limit,
        take: limit,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      }),
      this.txHost.tx.document.count(),
    ]);

    return { items, total };
  }

  async findManyByUserId({
    userId,
    collectionId,
    status,
    search,
    limit,
    cursor,
  }: Omit<GetDocumentsData, 'cursor'> & { cursor?: CreatedAtCursor }) {
    const where: Prisma.DocumentWhereInput = {
      collection: { userId },
      ...(collectionId && { collectionId }),
      ...(status && { status }),
      ...(search && {
        name: {
          contains: search,
          mode: 'insensitive',
        },
      }),
      ...(cursor && {
        OR: [
          {
            createdAt: { lt: cursor.createdAt },
          },
          { createdAt: cursor.createdAt, id: { lt: cursor.id } },
        ],
      }),
    };

    return this.txHost.tx.document.findMany({
      where,
      take: limit + 1,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: {
        id: true,
        name: true,
        mimeType: true,
        pageCount: true,
        size: true,
        status: true,
        failure: true,
        collectionId: true,
        createdAt: true,
        updatedAt: true,
      },
    });
  }

  updateById(id: string, data: Prisma.DocumentUncheckedUpdateInput) {
    return this.txHost.tx.document.update({
      where: {
        id,
      },
      data,
    });
  }

  updateByIdAndUserId(
    id: string,
    userId: string,
    data: Prisma.DocumentUncheckedUpdateInput,
  ) {
    return this.txHost.tx.document.update({
      where: {
        id,
        collection: {
          userId,
        },
      },
      data,
    });
  }

  updateManyByIdAndStatus(
    id: string,
    allowedStatuses: DocumentStatus[],
    data: DocumentStatusTransitionData,
  ) {
    return this.txHost.tx.document.updateMany({
      where: {
        id,
        status: { in: allowedStatuses },
      },
      data: {
        status: data.status,
        ...(data.failure !== undefined && {
          failure:
            data.failure === null
              ? Prisma.JsonNull
              : (data.failure as Prisma.InputJsonValue),
        }),
        ...(data.pageCount !== undefined && { pageCount: data.pageCount }),
      },
    });
  }

  claimFailedForRetry(id: string, userId: string) {
    return this.txHost.tx.document.updateManyAndReturn({
      where: {
        id,
        status: DocumentStatus.FAILED,
        collection: { userId },
      },
      data: {
        status: DocumentStatus.QUEUED,
        failure: Prisma.JsonNull,
      },
      select: {
        id: true,
        storageKey: true,
      },
    });
  }

  deleteById(id: string) {
    return this.txHost.tx.document.delete({
      where: {
        id,
      },
    });
  }

  deleteByIdAndUserId(id: string, userId: string) {
    return this.txHost.tx.document.delete({
      where: {
        id,
        collection: {
          userId,
        },
      },
    });
  }

  countByUserId(userId: string) {
    return this.txHost.tx.document.count({
      where: { collection: { userId } },
    });
  }

  getStorageUsedByUserId(userId: string) {
    return this.txHost.tx.document.aggregate({
      where: { collection: { userId } },
      _sum: { size: true },
    });
  }

  async getDashboardOverview(userId: string) {
    const [statusCounts, recentDocuments, storage] = await Promise.all([
      this.txHost.tx.document.groupBy({
        by: ['status'],
        where: { collection: { userId } },
        _count: { _all: true },
      }),

      this.txHost.tx.document.findMany({
        where: { collection: { userId } },
        orderBy: { createdAt: 'desc' },
        take: 5,
        select: {
          id: true,
          name: true,
          status: true,
          size: true,
          createdAt: true,
        },
      }),

      this.txHost.tx.document.aggregate({
        where: { collection: { userId } },
        _sum: { size: true },
      }),
    ]);

    const counts = Object.fromEntries(
      statusCounts.map(({ status, _count }) => [status, _count._all]),
    );

    const uploading = counts[DocumentStatus.UPLOADING] ?? 0;
    const queued = counts[DocumentStatus.QUEUED] ?? 0;
    const processing = counts[DocumentStatus.PROCESSING] ?? 0;

    return {
      stats: {
        total: statusCounts.reduce((sum, item) => sum + item._count._all, 0),
        ready: counts[DocumentStatus.READY] ?? 0,
        inProgress: uploading + queued + processing,
        failed: counts[DocumentStatus.FAILED] ?? 0,
      },
      recentDocuments,
      storage: {
        usedBytes: storage._sum.size ?? 0,
      },
    };
  }

  async getGlobalStats() {
    const [statusCounts, storage] = await Promise.all([
      this.txHost.tx.document.groupBy({
        by: ['status'],
        _count: { _all: true },
      }),

      this.txHost.tx.document.aggregate({
        _sum: { size: true },
      }),
    ]);

    const counts = Object.fromEntries(
      statusCounts.map(({ status, _count }) => [status, _count._all]),
    );

    return {
      total: statusCounts.reduce((sum, item) => sum + item._count._all, 0),
      uploading: counts[DocumentStatus.UPLOADING] ?? 0,
      queued: counts[DocumentStatus.QUEUED] ?? 0,
      processing: counts[DocumentStatus.PROCESSING] ?? 0,
      ready: counts[DocumentStatus.READY] ?? 0,
      failed: counts[DocumentStatus.FAILED] ?? 0,
      storageBytes: storage._sum.size ?? 0,
    };
  }
}
