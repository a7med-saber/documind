import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';

@Injectable()
export class SectionRepository {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
  ) {}

  createMany(data: Prisma.SectionCreateManyInput[]) {
    return this.txHost.tx.section.createMany({
      data,
    });
  }

  findAll(documentId: string) {
    return this.txHost.tx.section.findMany({
      where: { documentId },
      orderBy: { dest: 'asc' },
    });
  }

  deleteAll(documentId: string) {
    return this.txHost.tx.section.deleteMany({ where: { documentId } });
  }
}
