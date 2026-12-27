-- DropIndex
DROP INDEX "conversations_documentId_idx";

-- DropIndex
DROP INDEX "messages_conversationId_idx";

-- CreateIndex
CREATE INDEX "collections_userId_createdAt_id_idx" ON "collections"("userId", "createdAt", "id");

-- CreateIndex
CREATE INDEX "conversations_documentId_updatedAt_id_idx" ON "conversations"("documentId", "updatedAt", "id");

-- CreateIndex
CREATE INDEX "documents_collectionId_createdAt_id_idx" ON "documents"("collectionId", "createdAt", "id");

-- CreateIndex
CREATE INDEX "messages_conversationId_createdAt_id_idx" ON "messages"("conversationId", "createdAt", "id");

-- CreateIndex
CREATE INDEX "users_createdAt_id_idx" ON "users"("createdAt", "id");
