CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pg_search;

-- CreateTable
CREATE TABLE "chunks" (
    "id" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "page" INTEGER NOT NULL,
    "index" INTEGER NOT NULL,
    "embedding" vector(1536) NOT NULL,
    "documentId" TEXT NOT NULL,
    "sectionId" TEXT,

    CONSTRAINT "chunks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "chunks_sectionId_idx"
ON "chunks"("sectionId");

-- CreateIndex
CREATE UNIQUE INDEX "chunks_documentId_index_key"
ON "chunks"("documentId", "index");

-- CreateIndex
CREATE INDEX "chunks_embedding_hnsw_idx"
ON "chunks"
USING hnsw (embedding vector_cosine_ops);

-- CreateIndex
CREATE INDEX "chunks_content_bm25_idx"
ON "chunks"
USING bm25 (id, content)
WITH (key_field = 'id');

-- AddForeignKey
ALTER TABLE "chunks"
ADD CONSTRAINT "chunks_documentId_fkey"
FOREIGN KEY ("documentId")
REFERENCES "documents"("id")
ON DELETE CASCADE
ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chunks"
ADD CONSTRAINT "chunks_sectionId_fkey"
FOREIGN KEY ("sectionId")
REFERENCES "sections"("id")
ON DELETE CASCADE
ON UPDATE CASCADE;
