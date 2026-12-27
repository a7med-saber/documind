import type { Message, Section } from '@prisma/client';

export type GetMessagesData = {
  userId: string;
  conversationId: string;
  limit: number;
  cursor?: string;
};

export type SendMessageData = {
  userId: string;
  conversationId: string;
  content: string;
};

export type PreparedSendMessage = SendMessageData & {
  userMessageId: string;
  document: {
    id: string;
    pageCount: number | null;
    sections: Section[];
  };
  messages: Message[];
};
