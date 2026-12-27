import { Injectable } from '@nestjs/common';

export enum ProcessingStrategy {
  CONCATENATE = 'CONCATENATE',
  MAP_REDUCE = 'MAP_REDUCE',
}

@Injectable()
export class ProcessingStrategySelector {
  private readonly SINGLE_CALL_TOKEN_BUDGET = 120_000;

  select(chunks: Array<{ content: string }>): ProcessingStrategy {
    const estimatedTokens = chunks.reduce(
      (sum, chunk) => sum + Math.ceil(chunk.content.length / 4),
      0,
    );

    if (estimatedTokens <= this.SINGLE_CALL_TOKEN_BUDGET) {
      return ProcessingStrategy.CONCATENATE;
    }

    return ProcessingStrategy.MAP_REDUCE;
  }
}
