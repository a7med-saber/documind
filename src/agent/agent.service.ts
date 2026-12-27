import { Injectable } from '@nestjs/common';
import { Content } from '@google/genai';
import { Message, Section } from '@prisma/client';

import { LlmService, LlmTextCallback } from '../llm/llm.service';
import { ToolRegistry } from './registry/tool.registry';
import { PLANNER_PROMPT } from '../llm/prompts/planner.prompt';
import { formatSections } from './agent.formatter';

type AgentContext = {
  userId: string;
  content: string;
  document: {
    id: string;
    pageCount: number | null;
    sections: Section[];
  };
  messages: Message[];
};

@Injectable()
export class AgentService {
  constructor(
    private readonly llmService: LlmService,
    private readonly toolRegistry: ToolRegistry,
  ) {}

  async run(
    context: AgentContext,
    onText?: LlmTextCallback,
    signal?: AbortSignal,
  ) {
    const system = this.buildSystemPrompt(context);
    const history = this.buildHistory(context);
    let totalTokens = 0;

    while (true) {
      signal?.throwIfAborted();

      const response = await this.llmService.generateStream({
        system,
        history,
        functionDeclarations: this.toolRegistry.declarations,
        onText,
        signal,
      });

      totalTokens += response.totalTokens;
      signal?.throwIfAborted();

      if (!response.functionCalls.length) {
        return { text: response.text, totalTokens };
      }

      history.push(response.content);

      for (const call of response.functionCalls) {
        signal?.throwIfAborted();

        const execution = await this.toolRegistry.execute(
          call.name,
          {
            ...call.args,
            documentId: context.document.id,
            userId: context.userId,
          },
          { signal },
        );

        totalTokens += execution.tokensUsed;

        history.push({
          role: 'user',
          parts: [
            {
              functionResponse: {
                name: call.name,
                response: { result: execution.result },
              },
            },
          ],
        });
      }
    }
  }

  private buildSystemPrompt(context: AgentContext): string {
    const totalPages = context.document.pageCount ?? 0;

    return `${PLANNER_PROMPT}

## Current Document

- Total Pages: ${totalPages || 'Unknown'}
- Outline:
${formatSections(context.document.sections, totalPages)}`;
  }

  private buildHistory(context: AgentContext): Content[] {
    return [
      ...context.messages.map((message) => ({
        role: message.role === 'USER' ? 'user' : 'model',
        parts: [{ text: message.content }],
      })),
      {
        role: 'user',
        parts: [{ text: context.content }],
      },
    ];
  }
}
