-- CreateIndex
CREATE INDEX "documents_createdAt_id_idx" ON "documents"("createdAt", "id");

-- CreateIndex
CREATE INDEX "subscriptions_createdAt_id_idx" ON "subscriptions"("createdAt", "id");
