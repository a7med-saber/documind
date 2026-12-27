import {
  Controller,
  Body,
  Delete,
  Patch,
  Post,
  Param,
  Get,
  Logger,
  Query,
  ParseUUIDPipe,
  Res,
} from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { Throttle } from '@nestjs/throttler';
import { ConversationService } from './conversation.service';
import { CurrentUser } from 'src/auth/current-user.decorator';
import { GetConversationsQueryDto } from './dto/get-conversations-query.dto';
import { GetMessagesQueryDto } from './dto/get-messages-query.dto';
import { SendMessageDto } from './dto/send-message.dto';
import { UpdateConversationDto } from './dto/update-conversation.dto';

@Controller()
export class ConversationController {
  private readonly logger = new Logger(ConversationController.name);

  constructor(private readonly conversationService: ConversationService) {}

  @Post('documents/:documentId/conversations')
  create(
    @CurrentUser('id') userId: string,
    @Param('documentId', ParseUUIDPipe) documentId: string,
  ) {
    return this.conversationService.create(userId, documentId);
  }

  @Get('conversations/:id')
  getById(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.conversationService.getById(id, userId);
  }

  @Patch('conversations/:id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateConversationDto,
    @CurrentUser('id') userId: string,
  ) {
    return this.conversationService.update({
      userId,
      conversationId: id,
      name: dto.name,
    });
  }

  @Delete('conversations/:id')
  delete(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.conversationService.delete(id, userId);
  }

  @Get('documents/:documentId/conversations')
  list(
    @CurrentUser('id') userId: string,
    @Param('documentId', ParseUUIDPipe) documentId: string,
    @Query() query: GetConversationsQueryDto,
  ) {
    return this.conversationService.listForUser({
      userId,
      documentId,
      ...query,
    });
  }

  @Post('conversations/:conversationId/messages')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async sendMessage(
    @CurrentUser('id') userId: string,
    @Param('conversationId', ParseUUIDPipe) conversationId: string,
    @Body()
    dto: SendMessageDto,
    @Res() reply: FastifyReply,
  ): Promise<void> {
    const releaseMessageLock =
      await this.conversationService.acquireMessageLock(conversationId);

    try {
      const prepared = await this.conversationService.prepareMessage({
        userId,
        conversationId,
        ...dto,
      });

      reply.hijack();
      reply.raw.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      });
      reply.raw.flushHeaders();
      this.writeEvent(reply, 'start', {
        userMessageId: prepared.userMessageId,
      });

      const abortController = new AbortController();
      const handleClose = () => {
        if (!reply.raw.writableEnded) {
          abortController.abort();
        }
      };
      reply.raw.on('close', handleClose);

      try {
        const result = await this.conversationService.streamMessage(
          prepared,
          (text) => this.writeEvent(reply, 'token', { text }),
          abortController.signal,
        );
        this.writeEvent(reply, 'complete', result);
      } catch (error) {
        if (!abortController.signal.aborted) {
          this.logger.error(
            `Failed to stream conversation response ${conversationId}`,
            error instanceof Error ? error.stack : String(error),
          );
          this.writeEvent(reply, 'error', {
            message: 'The response could not be completed.',
          });
        }
      } finally {
        reply.raw.off('close', handleClose);
        if (!reply.raw.writableEnded) {
          reply.raw.end();
        }
      }
    } finally {
      await releaseMessageLock();
    }
  }

  @Get('conversations/:conversationId/messages')
  listMessages(
    @CurrentUser('id') userId: string,
    @Param('conversationId', ParseUUIDPipe) conversationId: string,
    @Query() query: GetMessagesQueryDto,
  ) {
    return this.conversationService.listMessages({
      userId,
      conversationId,
      ...query,
    });
  }

  private writeEvent(reply: FastifyReply, event: string, data: unknown) {
    if (reply.raw.destroyed || reply.raw.writableEnded) {
      return;
    }

    reply.raw.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  }
}
