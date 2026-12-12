-- Curator collections can assign the same Tag catalog as places/events.
CREATE TABLE "CollectionTag" (
    "id" TEXT NOT NULL,
    "collectionId" TEXT NOT NULL,
    "tagId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CollectionTag_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "CollectionTag_collectionId_idx" ON "CollectionTag"("collectionId");
CREATE INDEX "CollectionTag_tagId_idx" ON "CollectionTag"("tagId");
CREATE UNIQUE INDEX "CollectionTag_collectionId_tagId_key" ON "CollectionTag"("collectionId", "tagId");

ALTER TABLE "CollectionTag" ADD CONSTRAINT "CollectionTag_collectionId_fkey" FOREIGN KEY ("collectionId") REFERENCES "Collection"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CollectionTag" ADD CONSTRAINT "CollectionTag_tagId_fkey" FOREIGN KEY ("tagId") REFERENCES "Tag"("id") ON DELETE CASCADE ON UPDATE CASCADE;
