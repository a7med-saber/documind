import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { ErrorCode } from 'src/common/constants/error-code.constants';
import {
  decodeCreatedAtCursor,
  encodeCreatedAtCursor,
} from 'src/common/pagination/cursor-pagination';
import { StorageService } from 'src/storage/storage.service';
import { CollectionRepository } from './collection.repository';
import { GetCollectionsData } from './collection.types';

@Injectable()
export class CollectionService {
  constructor(
    private readonly collectionRepository: CollectionRepository,
    private readonly storageService: StorageService,
  ) {}

  async create(userId: string, name: string) {
    try {
      return await this.collectionRepository.create({
        userId,
        name,
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === ErrorCode.PRISMA_P2002
      ) {
        throw new ConflictException({
          code: ErrorCode.COLLECTION_NAME_ALREADY_EXISTS,
          message: 'A collection with this name already exists.',
        });
      }

      throw error;
    }
  }

  async getById(collectionId: string, userId: string) {
    const collection = await this.collectionRepository.findByIdAndUserId(
      collectionId,
      userId,
    );

    if (!collection) {
      throw new NotFoundException({
        code: ErrorCode.COLLECTION_NOT_FOUND,
        message: 'Collection not found',
      });
    }

    return collection;
  }

  async listForUser(data: GetCollectionsData) {
    const { userId, limit, cursor } = data;
    const parsedCursor = decodeCreatedAtCursor(cursor);
    const rows = await this.collectionRepository.findManyByUserId(
      userId,
      parsedCursor,
      limit,
    );
    const hasMore = rows.length > limit;
    const items = hasMore ? rows.slice(0, limit) : rows;
    const lastItem = items.at(-1);

    return {
      items,
      hasMore,
      nextCursor: hasMore && lastItem ? encodeCreatedAtCursor(lastItem) : null,
    };
  }

  async update(data: { userId: string; collectionId: string; name: string }) {
    const { userId, collectionId, name } = data;

    try {
      return await this.collectionRepository.updateByIdAndUserId(
        collectionId,
        userId,
        { name },
      );
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === ErrorCode.PRISMA_P2002
      ) {
        throw new ConflictException({
          code: ErrorCode.COLLECTION_NAME_ALREADY_EXISTS,
          message: 'A collection with this name already exists.',
        });
      }

      throw error;
    }
  }

  async delete(collectionId: string, userId: string) {
    const deleted = await this.collectionRepository.deleteByIdAndUserId(
      collectionId,
      userId,
    );

    const storageKeys = deleted.documents.map((doc) => doc.storageKey);
    await this.storageService.queueDeleteMany(storageKeys);

    return deleted;
  }

  countByUserId(userId: string) {
    return this.collectionRepository.countByUserId(userId);
  }

  getDashboardOverview(userId: string) {
    return this.collectionRepository.getDashboardOverview(userId);
  }

  getGlobalStats() {
    return this.collectionRepository.getGlobalStats();
  }
}
