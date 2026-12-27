import { Injectable, Logger } from '@nestjs/common';
import { Content, FunctionDeclaration, GoogleGenAI, Part } from '@google/genai';
import { ConfigService } from '@nestjs/config';
import { setTimeout as sleep } from 'node:timers/promises';

export type LlmResponse = {
  text?: string;
  functionCalls: {
    name: string;
    args: Record<string, unknown>;
  }[];
  content: Content;
  totalTokens: number;
};

export type LlmTextCallback = (text: string) => void | Promise<void>;

@Injectable()
export class LlmService {
  private readonly logger = new Logger(LlmService.name);
  private readonly ai: GoogleGenAI;
  private readonly model = 'gemini-3.5-flash-lite';

  constructor(config: ConfigService) {
    this.ai = new GoogleGenAI({
      apiKey: config.getOrThrow<string>('GEMINI_API_KEY'),
    });
  }

  async generate({
    system,
    history,
    functionDeclarations,
    temperature = 0,
    maxOutputTokens,
    signal,
  }: {
    system: string;
    history: Content[];
    functionDeclarations?: FunctionDeclaration[];
    temperature?: number;
    maxOutputTokens?: number;
    signal?: AbortSignal;
  }): Promise<LlmResponse> {
    const response = await this.withRateLimitRetry(
      () =>
        this.ai.models.generateContent({
          model: this.model,
          contents: history,
          config: {
            systemInstruction: system,
            temperature,
            maxOutputTokens,
            abortSignal: signal,
            tools: functionDeclarations
              ? [{ functionDeclarations }]
              : undefined,
          },
        }),
      signal,
    );

    return {
      text: response.text,
      functionCalls: (response.functionCalls ?? []).map((call) => {
        if (!call.name) throw new Error('Function call has no name.');
        return { name: call.name, args: call.args ?? {} };
      }),
      content: response.candidates?.[0]?.content as Content,
      totalTokens: response.usageMetadata?.totalTokenCount ?? 0,
    };
  }

  async generateStream({
    system,
    history,
    functionDeclarations,
    temperature = 0,
    onText,
    signal,
  }: {
    system: string;
    history: Content[];
    functionDeclarations?: FunctionDeclaration[];
    temperature?: number;
    onText?: LlmTextCallback;
    signal?: AbortSignal;
  }): Promise<LlmResponse> {
    const stream = await this.ai.models.generateContentStream({
      model: this.model,
      contents: history,
      config: {
        systemInstruction: system,
        temperature,
        abortSignal: signal,
        tools: functionDeclarations ? [{ functionDeclarations }] : undefined,
      },
    });

    let text = '';
    let functionCalls: LlmResponse['functionCalls'] = [];
    let totalTokens = 0;
    const parts: Part[] = [];

    for await (const chunk of stream) {
      if (chunk.text) {
        text += chunk.text;
        await onText?.(chunk.text);
      }

      if (chunk.functionCalls?.length) {
        functionCalls = chunk.functionCalls.map((call) => {
          if (!call.name) throw new Error('Function call has no name.');
          return { name: call.name, args: call.args ?? {} };
        });
      }

      const contentParts = chunk.candidates?.[0]?.content?.parts;
      if (contentParts) {
        parts.push(...contentParts);
      }

      totalTokens = chunk.usageMetadata?.totalTokenCount ?? totalTokens;
    }

    return {
      text: text || undefined,
      functionCalls,
      content: { role: 'model', parts },
      totalTokens,
    };
  }

  private async withRateLimitRetry<T>(
    fn: () => Promise<T>,
    signal?: AbortSignal,
    maxRetries = 2,
  ): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      try {
        return await fn();
      } catch (error: unknown) {
        const isRateLimit = this.isRateLimitError(error);
        if (!isRateLimit || attempt >= maxRetries) {
          throw error;
        }
        this.logger.warn(
          `LLM provider rate limit reached; retrying request (${attempt + 1}/${maxRetries}).`,
        );
        await sleep(15_000 * (attempt + 1), undefined, { signal });
      }
    }
  }

  private isRateLimitError(error: unknown): boolean {
    if (typeof error !== 'object' || error === null) {
      return false;
    }

    const status = 'status' in error ? error.status : undefined;
    const message = 'message' in error ? error.message : undefined;

    return (
      status === 429 || (typeof message === 'string' && message.includes('429'))
    );
  }
}
