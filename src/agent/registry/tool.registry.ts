import { Injectable } from '@nestjs/common';
import { FunctionDeclaration } from '@google/genai';

import { Tool, ToolExecution, ToolExecutionContext } from './tool.interface';

@Injectable()
export class ToolRegistry {
  private readonly tools: Map<string, Tool>;

  constructor(tools: Tool[]) {
    this.tools = new Map(tools.map((tool) => [tool.name, tool]));
  }

  get declarations(): FunctionDeclaration[] {
    return [...this.tools.values()].map((tool) => tool.declaration);
  }

  async execute<TResult = unknown>(
    name: string,
    args: Record<string, unknown>,
    context?: ToolExecutionContext,
  ): Promise<ToolExecution<TResult>> {
    const tool = this.tools.get(name);

    if (!tool) {
      throw new Error(`Unknown tool: ${name}`);
    }

    return tool.execute(args, context) as Promise<ToolExecution<TResult>>;
  }

  has(name: string): boolean {
    return this.tools.has(name);
  }

  get(name: string): Tool | undefined {
    return this.tools.get(name);
  }

  getAll(): Tool[] {
    return [...this.tools.values()];
  }
}
