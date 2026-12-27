import { BadRequestException, Injectable } from '@nestjs/common';
import { EmbeddingService } from 'src/embedding/embedding.service';
import { RetrievalRepository } from './retrieval.repository';
import type { DocumentFilters } from 'src/document/document.types';

@Injectable()
export class RetrievalService {
  constructor(
    private readonly embeddingService: EmbeddingService,
    private readonly retrievalRepository: RetrievalRepository,
  ) {}

  async search(
    question: string,
    documentId: string,
    filters?: DocumentFilters,
    limit = 10,
  ): Promise<{ content: string; page: number }[]> {
    const embedding = await this.embeddingService.embed(question);

    return this.retrievalRepository.searchHybrid(
      question,
      embedding,
      documentId,
      filters,
      limit,
    );
  }

  countChunks(documentId: string) {
    return this.retrievalRepository.countChunks(documentId);
  }

  async findChunkPage(
    documentId: string,
    filters?: DocumentFilters,
    afterIndex = -1,
    limit = 25,
  ) {
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
      throw new BadRequestException(
        'Chunk page limit must be between 1 and 100.',
      );
    }

    if (!Number.isInteger(afterIndex) || afterIndex < -1) {
      throw new BadRequestException(
        'Chunk cursor must be an integer greater than or equal to -1.',
      );
    }

    const rows = await this.retrievalRepository.findChunkPage(
      documentId,
      filters,
      afterIndex,
      limit + 1,
    );
    const hasMore = rows.length > limit;
    const chunks = hasMore ? rows.slice(0, limit) : rows;
    const lastChunk = chunks[chunks.length - 1];

    return {
      chunks,
      hasMore,
      nextAfterIndex: hasMore && lastChunk ? lastChunk.index : null,
    };
  }

  findLinearChunks(
    documentId: string,
    filters?: DocumentFilters,
    limit = 1000,
  ) {
    return this.retrievalRepository.findChunkPage(
      documentId,
      filters,
      -1,
      limit,
    );
  }
}
