import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

type CohereEmbedResponse = {
  embeddings?: {
    float?: number[][];
  };
  message?: string;
};

@Injectable()
export class EmbeddingService {
  private readonly apiKey: string;
  private readonly model = 'embed-v4.0';
  private readonly url = 'https://api.cohere.com/v2/embed';

  constructor(config: ConfigService) {
    this.apiKey = config.getOrThrow<string>('COHERE_API_KEY');
  }

  async embed(text: string): Promise<number[]> {
    const [vector] = await this.requestEmbeddings([text], 'search_query');
    return vector;
  }

  async embedMany(texts: string[]): Promise<number[][]> {
    const BATCH_SIZE = 96;
    const embeddings: number[][] = [];

    for (let i = 0; i < texts.length; i += BATCH_SIZE) {
      const batch = texts.slice(i, i + BATCH_SIZE);
      const vectors = await this.requestEmbeddings(batch, 'search_document');
      embeddings.push(...vectors);
    }

    return embeddings;
  }

  private async requestEmbeddings(
    texts: string[],
    inputType: 'search_query' | 'search_document',
  ): Promise<number[][]> {
    const response = await fetch(this.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model: this.model,
        texts,
        input_type: inputType,
        embedding_types: ['float'],
      }),
    });

    const data = (await response.json()) as CohereEmbedResponse;

    if (!response.ok || !data.embeddings?.float?.length) {
      throw new Error(`Embedding failed: ${JSON.stringify(data)}`);
    }

    return data.embeddings.float;
  }
}
