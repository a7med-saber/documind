import { Module } from '@nestjs/common';
import { SearchDocumentTool } from './tools/search-document.tool';
import { GetChunksTool } from './tools/get-chunks.tool';
import { ToolRegistry } from './registry/tool.registry';
import { AgentService } from './agent.service';
import { RetrievalModule } from 'src/retrieval/retrieval.module';
import { LlmModule } from 'src/llm/llm.module';
import { DocumentModule } from 'src/document/document.module';
import { ProcessingStrategySelector } from './processing-strategy-selector';

@Module({
  imports: [RetrievalModule, LlmModule, DocumentModule],
  providers: [
    SearchDocumentTool,
    GetChunksTool,
    ProcessingStrategySelector,
    AgentService,

    {
      provide: ToolRegistry,
      useFactory: (search: SearchDocumentTool, chunks: GetChunksTool) =>
        new ToolRegistry([search, chunks]),
      inject: [SearchDocumentTool, GetChunksTool],
    },
  ],
  exports: [AgentService],
})
export class AgentModule {}
