import type { DocumentStatus } from '@prisma/client';

type PageRange = {
  start: number;
  end: number;
};

export type DocumentFilters = {
  sectionIds?: string[];
  pageRanges?: PageRange[];
};

export type GetDocumentsData = {
  userId: string;
  collectionId?: string;
  status?: DocumentStatus;
  search?: string;
  limit: number;
  cursor?: string;
};

export type DocumentStatusTransitionData = {
  status: DocumentStatus;
  failure?: Record<string, unknown> | null;
  pageCount?: number;
};
