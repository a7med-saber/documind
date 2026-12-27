import { Module } from '@nestjs/common';

import { EmbeddingModule } from 'src/embedding/embedding.module';

import { RetrievalService } from './retrieval.service';
import { RetrievalRepository } from './retrieval.repository';

@Module({
  imports: [EmbeddingModule],
  providers: [RetrievalService, RetrievalRepository],
  exports: [RetrievalService],
})
export class RetrievalModule {}
