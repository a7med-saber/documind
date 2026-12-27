import { Processor, WorkerHost } from '@nestjs/bullmq';
import type { Job } from 'bullmq';
import crypto from 'node:crypto';

import { Logger } from '@nestjs/common';
import { DocumentStatus, Prisma } from '@prisma/client';
import { TransactionHost, Transactional } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';

import { ErrorCode } from 'src/common/constants/error-code.constants';
import { ParsingService } from './parsing/parsing.service';
import { TextChunkingService } from './chunking/text-chunking.service';
import { EmbeddingService } from 'src/embedding/embedding.service';
import { StorageService } from 'src/storage/storage.service';
import { SectionService } from 'src/document/section/section.service';
import { DocumentService } from './document.service';

type Chunk = {
  content: string;
  page: number;
  index: number;
  sectionId: string | null;
};

@Processor('process-document')
export class DocumentProcessor extends WorkerHost {
  private readonly logger = new Logger(DocumentProcessor.name);

  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly documentService: DocumentService,
    private readonly sectionService: SectionService,
    private readonly storageService: StorageService,
    private readonly parsingService: ParsingService,
    private readonly textChunkingService: TextChunkingService,
    private readonly embeddingService: EmbeddingService,
  ) {
    super();
  }

  async process(
    job: Job<{ documentId: string; storageKey: string; retry?: boolean }>,
  ): Promise<void> {
    const { documentId, storageKey } = job.data;

    const claimed = await this.documentService.transitionStatus(
      documentId,
      [DocumentStatus.QUEUED],
      { status: DocumentStatus.PROCESSING },
    );

    if (!claimed) {
      this.logger.debug(
        `Skipping duplicate or out-of-state job ${job.id} for document ${documentId}`,
      );
      return;
    }

    try {
      await this.clearPreviousOutput(documentId);

      const buffer = await this.storageService.getObject(storageKey);

      const parsingStartedAt = performance.now();

      const { pages, outline } = await this.parsingService.parsePdf(buffer);

      const extractedSections = await this.sectionService.extract({
        pages,
        outline,
      });

      const sectionRows = this.sectionService.prepare(
        documentId,
        extractedSections,
      );

      this.logger.debug(
        `Document ${documentId} parsed in ${Math.round(performance.now() - parsingStartedAt)}ms`,
      );

      const chunkingStartedAt = performance.now();
      const chunksByPage = await Promise.all(
        pages.map(async (page) => {
          const pageChunks = await this.textChunkingService.chunkText(
            page.content,
          );

          const section = sectionRows.find((section, index) => {
            const nextSection = sectionRows[index + 1];
            const endPage = nextSection ? nextSection.dest - 1 : pages.length;

            return page.number >= section.dest && page.number <= endPage;
          });

          return pageChunks.map((chunk) => ({
            content: chunk.content,
            page: page.number,
            sectionId: section?.id ?? null,
          }));
        }),
      );

      const chunks: Chunk[] = chunksByPage.flat().map((chunk, index) => ({
        ...chunk,
        index,
      }));

      this.logger.debug(
        `Document ${documentId} chunked in ${Math.round(performance.now() - chunkingStartedAt)}ms`,
      );

      const embeddingStartedAt = performance.now();

      const embeddings = await this.embeddingService.embedMany(
        chunks.map((chunk) => chunk.content),
      );

      this.logger.debug(
        `Document ${documentId} embedded in ${Math.round(performance.now() - embeddingStartedAt)}ms`,
      );

      const insertingStartedAt = performance.now();

      await this.persistOutput(
        documentId,
        sectionRows,
        chunks,
        embeddings,
        pages.length,
      );

      this.logger.debug(
        `Document ${documentId} chunks stored in ${Math.round(performance.now() - insertingStartedAt)}ms`,
      );

      this.logger.log(
        `Document ${documentId} processing completed with ${chunks.length} chunks`,
      );
    } catch (error) {
      this.logger.error(
        `Failed to process document ${documentId}`,
        error instanceof Error ? error.stack : String(error),
      );

      await this.documentService.transitionStatus(
        documentId,
        [DocumentStatus.PROCESSING],
        {
          status: DocumentStatus.FAILED,
          failure: {
            code: ErrorCode.DOCUMENT_PROCESSING_FAILED,
            message: 'The document could not be processed.',
          },
        },
      );

      throw error;
    }
  }

  @Transactional()
  private async clearPreviousOutput(documentId: string): Promise<void> {
    await this.txHost.tx.chunk.deleteMany({
      where: { documentId },
    });
    await this.sectionService.deleteAll(documentId);
  }

  @Transactional()
  private async persistOutput(
    documentId: string,
    sections: Prisma.SectionCreateManyInput[],
    chunks: Chunk[],
    embeddings: number[][],
    pageCount: number,
  ): Promise<void> {
    await this.sectionService.createMany(sections);
    await this.insertChunks(chunks, embeddings, documentId);

    const transitioned = await this.documentService.transitionStatus(
      documentId,
      [DocumentStatus.PROCESSING],
      {
        status: DocumentStatus.READY,
        pageCount,
        failure: null,
      },
    );

    if (!transitioned) {
      throw new Error(
        `Document ${documentId} is no longer processing and cannot be marked ready`,
      );
    }
  }

  private async insertChunks(
    chunks: Chunk[],
    embeddings: number[][],
    documentId: string,
  ): Promise<void> {
    if (!chunks.length) {
      return;
    }

    const rows = chunks.map((chunk, index) => {
      const embedding = `[${embeddings[index].join(',')}]`;

      return Prisma.sql`(
        ${crypto.randomUUID()},
        ${chunk.content},
        ${documentId},
        ${chunk.index},
        ${chunk.page},
        ${chunk.sectionId},
        ${embedding}::vector
      )`;
    });

    await this.txHost.tx.$executeRaw(
      Prisma.sql`
        INSERT INTO chunks (
          id,
          content,
          "documentId",
          index,
          page,
          "sectionId",
          embedding
        )
        VALUES ${Prisma.join(rows)}
      `,
    );
  }
}
