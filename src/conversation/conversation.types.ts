export type GetConversationsData = {
  userId: string;
  documentId: string;
  limit: number;
  cursor?: string;
};

export type UpdateConversationData = {
  userId: string;
  conversationId: string;
  name: string;
};
