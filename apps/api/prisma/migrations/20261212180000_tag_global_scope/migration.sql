-- Allow global tags (siteId null), matching Category scope model.
ALTER TABLE "Tag" DROP CONSTRAINT IF EXISTS "Tag_siteId_fkey";
ALTER TABLE "Tag" ALTER COLUMN "siteId" DROP NOT NULL;
ALTER TABLE "Tag" ADD CONSTRAINT "Tag_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE CASCADE ON UPDATE CASCADE;
CREATE INDEX IF NOT EXISTS "Tag_siteId_sortOrder_idx" ON "Tag"("siteId", "sortOrder");
