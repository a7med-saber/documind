import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { DocumentStatus, Prisma } from '@prisma/client';
import { Queue } from 'bullmq';

import { ErrorCode } from 'src/common/constants/error-code.constants';
import {
  decodeCreatedAtCursor,
  encodeCreatedAtCursor,
} from 'src/common/pagination/cursor-pagination';
import { StorageService } from 'src/storage/storage.service';

import { DocumentRepository } from './document.repository';
import type {
  DocumentStatusTransitionData,
  GetDocumentsData,
} from './document.types';

@Injectable()
export class DocumentService {
  private readonly logger = new Logger(DocumentService.name);

  constructor(
    private readonly storageService: StorageService,
    private readonly documentRepository: DocumentRepository,
    @InjectQueue('process-document')
    private readonly queue: Queue,
  ) {}

  async create(data: {
    name: string;
    storageKey: string;
    mimeType: string;
    size: number;
    collectionId: string;
    userId: string;
  }) {
    const { name, storageKey, mimeType, size, collectionId, userId } = data;

    try {
      return await this.documentRepository.create({
        name,
        storageKey,
        mimeType,
        size,
        collectionId,
        userId,
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === ErrorCode.PRISMA_P2002
      ) {
        throw new ConflictException({
          code: ErrorCode.DOCUMENT_NAME_ALREADY_EXISTS,
          message:
            'A document with this name already exists in the collection.',
        });
      }

      throw error;
    }
  }

  async transitionStatus(
    documentId: string,
    fromStatuses: DocumentStatus[],
    data: DocumentStatusTransitionData,
  ) {
    const result = await this.documentRepository.updateManyByIdAndStatus(
      documentId,
      fromStatuses,
      data,
    );
    return result.count > 0;
  }

  async enqueueProcessing(
    documentId: string,
    storageKey: string,
    retry = false,
  ) {
    const allowedFrom = retry
      ? [DocumentStatus.FAILED]
      : [DocumentStatus.UPLOADING];

    const claimed = await this.transitionStatus(documentId, allowedFrom, {
      status: DocumentStatus.QUEUED,
      failure: null,
    });

    if (!claimed) {
      this.logger.debug(
        `Skipping duplicate enqueue for document ${documentId} (retry=${retry})`,
      );
      return;
    }

    await this.addProcessingJob(documentId, storageKey, retry);
  }

  private async addProcessingJob(
    documentId: string,
    storageKey: string,
    retry: boolean,
  ) {
    const jobId = `process-doc-${documentId}`;

    try {
      if (retry) {
        const existingJob = await this.queue.getJob(jobId);
        if (existingJob) {
          await existingJob.remove();
        }
      }

      await this.queue.add(
        'process-document',
        {
          documentId,
          storageKey,
          retry,
        },
        {
          jobId,
          removeOnComplete: { count: 200 },
          removeOnFail: { count: 1000 },
        },
      );
    } catch (error) {
      this.logger.error(
        `Failed to enqueue processing for document ${documentId}`,
        error instanceof Error ? error.stack : String(error),
      );
      await this.transitionStatus(documentId, [DocumentStatus.QUEUED], {
        status: DocumentStatus.FAILED,
        failure: {
          code: ErrorCode.DOCUMENT_QUEUE_FAILED,
          message: 'The document could not be added to the processing queue.',
        },
      });

      throw error;
    }
  }

  async getById(id: string, userId: string) {
    const document = await this.documentRepository.findByIdAndUserId(
      id,
      userId,
    );

    return this.ensureExists(document);
  }

  async getByIdForAdmin(id: string) {
    const document = await this.documentRepository.findById(id);

    return this.ensureExists(document);
  }

  async getByStorageKey(storageKey: string) {
    const document = await this.documentRepository.findByStorageKey(storageKey);

    return this.ensureExists(document);
  }

  async listForAdmin(page: number, limit: number) {
    const { items, total } = await this.documentRepository.findManyForAdmin(
      page,
      limit,
    );

    return { items, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  async listForUser(data: GetDocumentsData) {
    const { cursor, limit } = data;
    const parsedCursor = decodeCreatedAtCursor(cursor);
    const rows = await this.documentRepository.findManyByUserId({
      ...data,
      cursor: parsedCursor,
    });
    const hasMore = rows.length > limit;
    const items = hasMore ? rows.slice(0, limit) : rows;
    const lastItem = items.at(-1);

    return {
      items,
      hasMore,
      nextCursor: hasMore && lastItem ? encodeCreatedAtCursor(lastItem) : null,
    };
  }

  async retryProcessing(id: string, userId: string) {
    const [document] = await this.documentRepository.claimFailedForRetry(
      id,
      userId,
    );
    if (!document) {
      throw new BadRequestException({
        code: ErrorCode.DOCUMENT_RETRY_NOT_ALLOWED,
        message: 'This document cannot be retried in its current state.',
      });
    }

    await this.addProcessingJob(document.id, document.storageKey, true);
    this.logger.log(`Processing retry queued for document ${document.id}`);
  }

  async update(data: { userId: string; documentId: string; name: string }) {
    const { userId, documentId, name } = data;

    try {
      return await this.documentRepository.updateByIdAndUserId(
        documentId,
        userId,
        { name },
      );
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === ErrorCode.PRISMA_P2002
      ) {
        throw new ConflictException({
          code: ErrorCode.DOCUMENT_NAME_ALREADY_EXISTS,
          message:
            'A document with this name already exists in the collection.',
        });
      }

      throw error;
    }
  }

  async delete(id: string, userId: string): Promise<void> {
    await this.deleteDocumentAndQueueStorage(() =>
      this.documentRepository.deleteByIdAndUserId(id, userId),
    );
  }

  async deleteForAdmin(id: string): Promise<void> {
    await this.deleteDocumentAndQueueStorage(() =>
      this.documentRepository.deleteById(id),
    );
  }

  async createUploadUrl(data: {
    name: string;
    mimeType: string;
    size: number;
    collectionId: string;
    userId: string;
  }) {
    const { name, mimeType, size, userId, collectionId } = data;

    const storageKey = `users/${userId}/documents/${crypto.randomUUID()}.pdf`;

    const document = await this.create({
      name,
      storageKey,
      mimeType,
      size,
      collectionId,
      userId,
    });

    const { url, fields } = await this.storageService.getPresignedPostPolicy(
      storageKey,
      mimeType,
    );

    return {
      documentId: document.id,
      url,
      fields,
    };
  }

  async createDownloadUrl(id: string, userId: string) {
    const document = await this.getById(id, userId);

    const url = await this.storageService.getPresignedGetUrl(
      document.storageKey,
    );

    return { url };
  }

  async createDownloadUrlForAdmin(id: string) {
    const document = await this.getByIdForAdmin(id);

    const url = await this.storageService.getPresignedGetUrl(
      document.storageKey,
    );

    return { url };
  }

  countByUserId(userId: string) {
    return this.documentRepository.countByUserId(userId);
  }

  async getStorageUsedByUserId(userId: string) {
    const result = await this.documentRepository.getStorageUsedByUserId(userId);

    return result._sum.size ?? 0;
  }

  getDashboardOverview(userId: string) {
    return this.documentRepository.getDashboardOverview(userId);
  }

  getGlobalStats() {
    return this.documentRepository.getGlobalStats();
  }

  private ensureExists<T>(document: T | null): T {
    if (!document) {
      throw new NotFoundException({
        code: ErrorCode.DOCUMENT_NOT_FOUND,
        message: 'The requested document could not be found.',
      });
    }

    return document;
  }

  private async deleteDocumentAndQueueStorage(
    deleteRecord: () => Promise<{ storageKey: string }>,
  ): Promise<void> {
    const { storageKey } = await deleteRecord();
    await this.storageService.queueDelete(storageKey);
  }
}
