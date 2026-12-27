import { Injectable } from '@nestjs/common';
import { FunctionDeclaration, Type } from '@google/genai';

import type { DocumentFilters } from 'src/document/document.types';
import { LlmService } from 'src/llm/llm.service';
import { RetrievalService } from 'src/retrieval/retrieval.service';

import {
  ProcessingStrategy,
  ProcessingStrategySelector,
} from '../processing-strategy-selector';
import { Tool, ToolExecutionContext } from '../registry/tool.interface';
import { formatChunks } from '../agent.formatter';

const BATCH_CHAR_LIMIT = 20_000;

type GetChunksArgs = {
  documentId: string;
  userId: string;
  userGoal: string;
  sectionIds?: string[];
  pageRanges?: DocumentFilters['pageRanges'];
};

@Injectable()
export class GetChunksTool implements Tool<GetChunksArgs> {
  readonly name = 'getChunks';

  readonly description =
    'Read document passages in order for summaries, comparisons, extraction, or translations.';

  readonly declaration: FunctionDeclaration = {
    name: this.name,
    description: this.description,
    parameters: {
      type: Type.OBJECT,
      properties: {
        documentId: { type: Type.STRING, description: 'The document ID.' },
        userGoal: { type: Type.STRING, description: 'The user task.' },
        sectionIds: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: 'Optional section IDs.',
        },
        pageRanges: {
          type: Type.ARRAY,
          description: 'Optional inclusive page ranges.',
          items: {
            type: Type.OBJECT,
            properties: {
              start: { type: Type.INTEGER },
              end: { type: Type.INTEGER },
            },
            required: ['start', 'end'],
          },
        },
      },
      required: ['documentId', 'userGoal'],
    },
  };

  constructor(
    private readonly retrievalService: RetrievalService,
    private readonly strategySelector: ProcessingStrategySelector,
    private readonly llmService: LlmService,
  ) {}

  async execute(args: GetChunksArgs, context?: ToolExecutionContext) {
    const chunks = await this.retrievalService.findLinearChunks(
      args.documentId,
      {
        sectionIds: args.sectionIds,
        pageRanges: args.pageRanges,
      },
    );

    if (!chunks.length) {
      return {
        result: { text: 'No matching content found.', directResponse: true },
        tokensUsed: 0,
      };
    }

    if (
      this.strategySelector.select(chunks) === ProcessingStrategy.CONCATENATE
    ) {
      return {
        result: { text: formatChunks(chunks), directResponse: false },
        tokensUsed: 0,
      };
    }

    return this.runMapReduce(chunks, args.userGoal, context);
  }

  private async runMapReduce(
    chunks: Array<{ page: number; content: string }>,
    userGoal: string,
    context?: ToolExecutionContext,
  ) {
    const parts: string[] = [];
    let tokensUsed = 0;

    for (let i = 0; i < chunks.length;) {
      context?.signal?.throwIfAborted();

      const batch: typeof chunks = [];
      let chars = 0;
      while (
        i < chunks.length &&
        (chars + chunks[i].content.length <= BATCH_CHAR_LIMIT || !batch.length)
      ) {
        batch.push(chunks[i]);
        chars += chunks[i].content.length;
        i++;
      }

      const range = `${batch[0].page}-${batch.at(-1)!.page}`;
      const res = await this.llmService.generate({
        system:
          'Extract key details relevant to the user goal from these passages. Keep page citations.',
        history: [
          {
            role: 'user',
            parts: [{ text: `Goal: ${userGoal}\n\n${formatChunks(batch)}` }],
          },
        ],
        temperature: 0,
        maxOutputTokens: 1500,
        signal: context?.signal,
      });

      parts.push(`### Pages ${range}\n${res.text?.trim() ?? ''}`);
      tokensUsed += res.totalTokens;
    }

    return {
      result: { text: parts.join('\n\n'), directResponse: false },
      tokensUsed,
    };
  }
}
