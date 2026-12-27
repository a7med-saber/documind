import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';

@Injectable()
export class ConversationRepository {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
  ) {}

  create(documentId: string, userId: string) {
    return this.txHost.tx.conversation.create({
      data: {
        document: {
          connect: {
            id: documentId,
            collection: { userId },
          },
        },
      },
    });
  }

  createMessage(data: Prisma.MessageUncheckedCreateInput) {
    return this.txHost.tx.message.create({
      data,
    });
  }

  findByIdAndUserId(id: string, userId: string) {
    return this.txHost.tx.conversation.findUnique({
      where: {
        id,
        document: {
          collection: {
            userId,
          },
        },
      },
    });
  }

  findAgentContextById(id: string, userId: string) {
    return this.txHost.tx.conversation.findUnique({
      where: {
        id,
        document: {
          collection: {
            userId,
          },
        },
      },
      select: {
        document: {
          select: {
            id: true,
            pageCount: true,
            sections: {
              orderBy: {
                dest: 'asc',
              },
            },
          },
        },
        messages: {
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: 10,
        },
      },
    });
  }

  findManyByDocumentAndUserId(
    documentId: string,
    userId: string,
    cursor:
      | {
          id: string;
          updatedAt: Date;
        }
      | undefined,
    limit: number,
  ) {
    return this.txHost.tx.conversation.findMany({
      where: {
        documentId,
        ...(cursor && {
          OR: [
            {
              updatedAt: { lt: cursor.updatedAt },
            },
            { updatedAt: cursor.updatedAt, id: { lt: cursor.id } },
          ],
        }),
        document: {
          collection: {
            userId,
          },
        },
      },
      select: {
        id: true,
        name: true,
        updatedAt: true,
      },
      take: limit + 1,
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
    });
  }

  findMessagesByConversationId(
    conversationId: string,
    userId: string,
    cursor:
      | {
          id: string;
          createdAt: Date;
        }
      | undefined,
    limit: number,
  ) {
    return this.txHost.tx.message.findMany({
      where: {
        conversationId,
        ...(cursor && {
          OR: [
            {
              createdAt: { lt: cursor.createdAt },
            },
            { createdAt: cursor.createdAt, id: { lt: cursor.id } },
          ],
        }),
        conversation: {
          document: {
            collection: {
              userId,
            },
          },
        },
      },
      select: {
        id: true,
        content: true,
        role: true,
        createdAt: true,
      },
      take: limit + 1,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
  }

  updateByIdAndUserId(
    id: string,
    userId: string,
    data: Prisma.ConversationUncheckedUpdateInput,
  ) {
    return this.txHost.tx.conversation.update({
      where: {
        id,
        document: {
          collection: {
            userId,
          },
        },
      },
      data,
    });
  }

  deleteByIdAndUserId(id: string, userId: string) {
    return this.txHost.tx.conversation.delete({
      where: {
        id,
        document: {
          collection: {
            userId,
          },
        },
      },
    });
  }

  countByUserId(userId: string) {
    return this.txHost.tx.conversation.count({
      where: { document: { collection: { userId } } },
    });
  }

  async getDashboardOverview(userId: string) {
    const [total, recentConversations] = await Promise.all([
      this.txHost.tx.conversation.count({
        where: {
          document: { collection: { userId } },
        },
      }),
      this.txHost.tx.conversation.findMany({
        where: {
          document: { collection: { userId } },
        },
        orderBy: {
          updatedAt: 'desc',
        },
        take: 5,
        select: {
          id: true,
          name: true,
          updatedAt: true,
          document: {
            select: {
              name: true,
            },
          },
        },
      }),
    ]);

    return {
      total,
      recentConversations,
    };
  }

  async getGlobalStats() {
    const total = await this.txHost.tx.conversation.count();

    return { total };
  }
}
