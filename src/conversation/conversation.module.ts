import { Module } from '@nestjs/common';
import { ConversationService } from './conversation.service';
import { ConversationRepository } from './conversation.repository';
import { ConversationController } from './conversation.controller';
import { AgentModule } from 'src/agent/agent.module';
import { UserModule } from 'src/user/user.module';

@Module({
  imports: [AgentModule, UserModule],
  providers: [ConversationService, ConversationRepository],
  controllers: [ConversationController],
  exports: [ConversationService],
})
export class ConversationModule {}
