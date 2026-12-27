CREATE TYPE "DocumentTaskStatus" AS ENUM (
    'QUEUED',
    'PROCESSING',
    'COMPLETED',
    'FAILED'
);

CREATE TABLE "document_tasks" (
    "id" TEXT NOT NULL,
    "status" "DocumentTaskStatus" NOT NULL DEFAULT 'QUEUED',
    "targetLanguage" TEXT NOT NULL,
    "progress" INTEGER NOT NULL DEFAULT 0,
    "tokensUsed" INTEGER NOT NULL DEFAULT 0,
    "resultStorageKey" TEXT,
    "failure" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "documentId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,

    CONSTRAINT "document_tasks_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "document_tasks_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "documents"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "document_tasks_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "document_tasks_userId_createdAt_idx" ON "document_tasks"("userId", "createdAt");
CREATE INDEX "document_tasks_documentId_createdAt_idx" ON "document_tasks"("documentId", "createdAt");
