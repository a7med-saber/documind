CREATE TABLE "document_task_chunks" (
    "taskId" TEXT NOT NULL,
    "chunkIndex" INTEGER NOT NULL,
    "page" INTEGER NOT NULL,
    "translation" TEXT NOT NULL,
    "tokensUsed" INTEGER NOT NULL,

    CONSTRAINT "document_task_chunks_pkey" PRIMARY KEY ("taskId", "chunkIndex"),
    CONSTRAINT "document_task_chunks_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "document_tasks"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
