import { Injectable } from '@nestjs/common';
import { FunctionDeclaration, Type } from '@google/genai';

import { RetrievalService } from 'src/retrieval/retrieval.service';

import { Tool } from '../registry/tool.interface';

interface PageRange {
  start: number;
  end: number;
}

interface SearchFilters {
  sectionIds?: string[];
  pageRanges?: PageRange[];
}

type SearchArgs = {
  query: string;
  documentId: string;
  filters?: SearchFilters;
};

@Injectable()
export class SearchDocumentTool implements Tool<SearchArgs> {
  readonly name = 'search';

  readonly description =
    'Search the document for the most relevant passages matching a query. Optionally restrict the search by section IDs, page ranges, or both.';

  readonly declaration: FunctionDeclaration = {
    name: this.name,
    description: this.description,
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: 'The search query.',
        },
        documentId: {
          type: Type.STRING,
          description: 'The document identifier.',
        },
        filters: {
          type: Type.OBJECT,
          description: 'Optional filters used to restrict the search.',
          properties: {
            sectionIds: {
              type: Type.ARRAY,
              description: 'Optional list of section IDs to search within.',
              items: {
                type: Type.STRING,
              },
            },
            pageRanges: {
              type: Type.ARRAY,
              description: 'Optional list of page ranges to search within.',
              items: {
                type: Type.OBJECT,
                properties: {
                  start: {
                    type: Type.INTEGER,
                    description: 'First page in the range (inclusive).',
                  },
                  end: {
                    type: Type.INTEGER,
                    description: 'Last page in the range (inclusive).',
                  },
                },
                required: ['start', 'end'],
              },
            },
          },
        },
      },
      required: ['query', 'documentId'],
    },
  };

  constructor(private readonly retrievalService: RetrievalService) {}

  async execute(args: SearchArgs) {
    const result = await this.retrievalService.search(
      args.query,
      args.documentId,
      args.filters,
    );
    return { result, tokensUsed: 0 };
  }
}
