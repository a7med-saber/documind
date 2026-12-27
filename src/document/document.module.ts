import { Module } from '@nestjs/common';
import { DocumentService } from './document.service';
import { DocumentController } from './document.controller';
import { ParsingService } from './parsing/parsing.service';
import { TextChunkingService } from './chunking/text-chunking.service';
import { BullModule } from '@nestjs/bullmq';
import { DocumentProcessor } from './document.processor';
import { StorageModule } from 'src/storage/storage.module';
import { DocumentRepository } from './document.repository';
import Piscina from 'piscina';
import { join } from 'node:path';
import { availableParallelism } from 'node:os';
import { SectionService } from './section/section.service';
import { SectionRepository } from './section/section.repository';
import { EmbeddingModule } from 'src/embedding/embedding.module';
import { LlmModule } from 'src/llm/llm.module';

@Module({
  imports: [
    LlmModule,
    EmbeddingModule,
    StorageModule,
    BullModule.registerQueue({
      name: 'process-document',
    }),
  ],
  providers: [
    DocumentService,
    ParsingService,
    TextChunkingService,
    DocumentProcessor,
    DocumentRepository,
    SectionService,
    SectionRepository,
    {
      provide: 'PISCINA_POOL',
      useFactory: () => {
        return new Piscina({
          filename: join(__dirname, 'parsing/parsing.worker.js'),
          minThreads: 1,
          maxThreads: Math.max(1, availableParallelism() - 1),
          idleTimeout: 10000,
        });
      },
    },
  ],
  controllers: [DocumentController],
  exports: [DocumentService],
})
export class DocumentModule {}
