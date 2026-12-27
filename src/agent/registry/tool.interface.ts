import { FunctionDeclaration } from '@google/genai';

export interface Tool<
  TArgs extends Record<string, unknown> = Record<string, unknown>,
  TResult = unknown,
> {
  readonly name: string;
  readonly description: string;
  readonly declaration: FunctionDeclaration;

  execute(
    args: TArgs,
    context?: ToolExecutionContext,
  ): Promise<ToolExecution<TResult>>;
}

export type ToolExecutionContext = {
  signal?: AbortSignal;
  onText?: (text: string) => void | Promise<void>;
};

export type ToolExecution<TResult = unknown> = {
  result: TResult;
  tokensUsed: number;
};
