import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import Redis from 'ioredis';
import { randomUUID } from 'node:crypto';
import { Transactional } from '@nestjs-cls/transactional';
import { MessageRole } from '@prisma/client';

import { AgentService } from 'src/agent/agent.service';
import { ErrorCode } from 'src/common/constants/error-code.constants';
import {
  decodeCreatedAtCursor,
  decodeUpdatedAtCursor,
  encodeCreatedAtCursor,
  encodeUpdatedAtCursor,
} from 'src/common/pagination/cursor-pagination';
import type { LlmTextCallback } from 'src/llm/llm.service';
import { REDIS_CLIENT } from 'src/redis/redis.module';
import { UserService } from 'src/user/user.service';

import { ConversationRepository } from './conversation.repository';
import type {
  GetConversationsData,
  UpdateConversationData,
} from './conversation.types';
import type {
  GetMessagesData,
  PreparedSendMessage,
  SendMessageData,
} from './message.types';

@Injectable()
export class ConversationService {
  constructor(
    private readonly conversationRepository: ConversationRepository,
    private readonly agentService: AgentService,
    private readonly userService: UserService,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
  ) {}

  create(userId: string, documentId: string) {
    return this.conversationRepository.create(documentId, userId);
  }

  async getById(conversationId: string, userId: string) {
    const conversation = await this.conversationRepository.findByIdAndUserId(
      conversationId,
      userId,
    );

    if (!conversation) {
      throw new NotFoundException({
        code: ErrorCode.CONVERSATION_NOT_FOUND,
        message: 'The requested conversation could not be found.',
      });
    }

    return conversation;
  }

  update(data: UpdateConversationData) {
    return this.conversationRepository.updateByIdAndUserId(
      data.conversationId,
      data.userId,
      {
        name: data.name,
      },
    );
  }

  delete(conversationId: string, userId: string) {
    return this.conversationRepository.deleteByIdAndUserId(
      conversationId,
      userId,
    );
  }

  async acquireMessageLock(
    conversationId: string,
  ): Promise<() => Promise<void>> {
    const lockKey = `conversation:message:${conversationId}`;
    const lockValue = randomUUID();
    const acquired = await this.redis.set(lockKey, lockValue, 'EX', 600, 'NX');

    if (!acquired) {
      throw new ConflictException(
        'A message is already being generated for this conversation.',
      );
    }

    return async () => {
      await this.redis.eval(
        `if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end`,
        1,
        lockKey,
        lockValue,
      );
    };
  }

  async prepareMessage(data: SendMessageData): Promise<PreparedSendMessage> {
    const { userId, conversationId, content } = data;

    const context = await this.conversationRepository.findAgentContextById(
      conversationId,
      userId,
    );

    if (!context) {
      throw new NotFoundException({
        code: ErrorCode.CONVERSATION_NOT_FOUND,
        message: 'The requested conversation could not be found.',
      });
    }

    const userMessage = await this.conversationRepository.createMessage({
      content,
      conversationId,
      role: MessageRole.USER,
    });

    return {
      ...data,
      userMessageId: userMessage.id,
      document: {
        id: context.document.id,
        pageCount: context.document.pageCount,
        sections: context.document.sections,
      },
      messages: context.messages.reverse(),
    };
  }

  async streamMessage(
    prepared: PreparedSendMessage,
    onText: LlmTextCallback,
    signal: AbortSignal,
  ) {
    const { text, totalTokens } = await this.agentService.run(
      {
        userId: prepared.userId,
        content: prepared.content,
        document: prepared.document,
        messages: prepared.messages,
      },
      onText,
      signal,
    );
    signal.throwIfAborted();

    const creditsUsed = Math.ceil(totalTokens / 10);

    const assistantContent =
      text ??
      "I'm sorry, I couldn't generate a response right now. Please try again in a moment.";

    const availableCredits = await this.saveAssistantResponse(
      prepared,
      assistantContent,
      creditsUsed,
    );

    return {
      text: assistantContent,
      availableCredits,
    };
  }

  @Transactional()
  protected async saveAssistantResponse(
    prepared: PreparedSendMessage,
    content: string,
    creditsUsed: number,
  ) {
    const availableCredits = await this.userService.consumeCredits(
      prepared.userId,
      creditsUsed,
    );

    await this.conversationRepository.createMessage({
      content,
      conversationId: prepared.conversationId,
      role: MessageRole.ASSISTANT,
    });

    return availableCredits;
  }

  async listForUser(data: GetConversationsData) {
    const { documentId, userId, limit, cursor } = data;
    const parsedCursor = decodeUpdatedAtCursor(cursor);
    const rows = await this.conversationRepository.findManyByDocumentAndUserId(
      documentId,
      userId,
      parsedCursor,
      limit,
    );
    const hasMore = rows.length > limit;
    const items = hasMore ? rows.slice(0, limit) : rows;
    const lastItem = items.at(-1);

    return {
      items,
      hasMore,
      nextCursor: hasMore && lastItem ? encodeUpdatedAtCursor(lastItem) : null,
    };
  }

  async listMessages(data: GetMessagesData) {
    const { conversationId, userId, limit, cursor } = data;
    const parsedCursor = decodeCreatedAtCursor(cursor);
    const rows = await this.conversationRepository.findMessagesByConversationId(
      conversationId,
      userId,
      parsedCursor,
      limit,
    );
    const hasMore = rows.length > limit;
    const items = hasMore ? rows.slice(0, limit) : rows;
    const lastItem = items.at(-1);

    return {
      items,
      hasMore,
      nextCursor: hasMore && lastItem ? encodeCreatedAtCursor(lastItem) : null,
    };
  }

  countByUserId(userId: string) {
    return this.conversationRepository.countByUserId(userId);
  }

  getDashboardOverview(userId: string) {
    return this.conversationRepository.getDashboardOverview(userId);
  }

  getGlobalStats() {
    return this.conversationRepository.getGlobalStats();
  }
}
