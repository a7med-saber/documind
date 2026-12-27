import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from 'src/prisma/prisma.service';
import type { DocumentFilters } from 'src/document/document.types';

@Injectable()
export class RetrievalRepository {
  constructor(private readonly prisma: PrismaService) {}

  countChunks(documentId: string) {
    return this.prisma.chunk.count({ where: { documentId } });
  }

  async searchHybrid(
    question: string,
    embedding: number[],
    documentId: string,
    filters?: DocumentFilters,
    limit = 5,
  ): Promise<{ content: string; page: number }[]> {
    const vector = `[${embedding.join(',')}]`;
    const pageRangeFilter = filters?.pageRanges?.length
      ? Prisma.sql`
            AND (
              ${Prisma.join(
                filters.pageRanges.map(
                  ({ start, end }) =>
                    Prisma.sql`(c.page BETWEEN ${start} AND ${end})`,
                ),
                ' OR ',
              )}
            )
          `
      : Prisma.empty;

    const sectionFilter = filters?.sectionIds?.length
      ? Prisma.sql`
            AND c."sectionId" IN (${Prisma.join(filters.sectionIds)})
          `
      : Prisma.empty;

    return this.prisma.$queryRaw<{ content: string; page: number }[]>(
      Prisma.sql`
        WITH fulltext AS (
          SELECT
            c.id,
            RANK() OVER (
              ORDER BY paradedb.score(c.id) DESC
            ) AS rank
          FROM chunks c
          WHERE c."documentId" = ${documentId}
          ${sectionFilter}
          ${pageRangeFilter}
          AND c.content @@@ ${question}
          ORDER BY paradedb.score(c.id) DESC
          LIMIT 10
        ),
        semantic AS (
          SELECT
            c.id,
            RANK() OVER (
              ORDER BY c.embedding::vector <=> ${vector}::vector
            ) AS rank
          FROM chunks c
          WHERE c."documentId" = ${documentId}
          ${sectionFilter}
          ${pageRangeFilter}
          ORDER BY c.embedding::vector <=> ${vector}::vector
          LIMIT 10
        ),
        rrf AS (
          SELECT id, 1.0 / (60 + rank) AS score
          FROM fulltext
          UNION ALL
          SELECT id, 1.0 / (60 + rank) AS score
          FROM semantic
        )
        SELECT
          c.content,
          c.page
        FROM rrf
        JOIN chunks c ON c.id = rrf.id
        GROUP BY c.id, c.content, c.page
        ORDER BY SUM(score) DESC
        LIMIT ${limit}
      `,
    );
  }

  async findChunkPage(
    documentId: string,
    filters?: DocumentFilters,
    afterIndex = -1,
    take = 26,
  ): Promise<{ content: string; page: number; index: number }[]> {
    return this.prisma.chunk.findMany({
      where: {
        documentId,
        index: { gt: afterIndex },

        ...(filters?.sectionIds?.length
          ? {
              sectionId: {
                in: filters.sectionIds,
              },
            }
          : {}),

        ...(filters?.pageRanges?.length
          ? {
              OR: filters.pageRanges.map(({ start, end }) => ({
                page: {
                  gte: start,
                  lte: end,
                },
              })),
            }
          : {}),
      },
      orderBy: {
        index: 'asc',
      },
      take,
      select: {
        content: true,
        page: true,
        index: true,
      },
    });
  }
}
