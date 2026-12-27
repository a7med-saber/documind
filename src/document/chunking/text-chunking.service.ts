import { Injectable } from '@nestjs/common';
import { RecursiveChunker } from '@chonkiejs/core';

export type Chunk = {
  content: string;
};

@Injectable()
export class TextChunkingService {
  async chunkText(text: string): Promise<Chunk[]> {
    const chunker = await RecursiveChunker.create({
      chunkSize: 2048,
      minCharactersPerChunk: 24,
    });

    const chunks = await chunker.chunk(text);

    return chunks.map((chunk) => ({
      content: chunk.text,
    }));
  }
}
