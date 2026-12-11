-- Curated lists hold places and events, not regions.
DELETE FROM "CollectionItem";

ALTER TABLE "CollectionItem" DROP CONSTRAINT IF EXISTS "CollectionItem_siteId_fkey";
DROP INDEX IF EXISTS "CollectionItem_siteId_idx";
ALTER TABLE "CollectionItem" DROP COLUMN IF EXISTS "siteId";

ALTER TABLE "CollectionItem" ADD COLUMN IF NOT EXISTS "placeId" TEXT;
ALTER TABLE "CollectionItem" ADD COLUMN IF NOT EXISTS "eventId" TEXT;

ALTER TABLE "CollectionItem" DROP CONSTRAINT IF EXISTS "CollectionItem_placeId_fkey";
ALTER TABLE "CollectionItem"
  ADD CONSTRAINT "CollectionItem_placeId_fkey"
  FOREIGN KEY ("placeId") REFERENCES "Place"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "CollectionItem" DROP CONSTRAINT IF EXISTS "CollectionItem_eventId_fkey";
ALTER TABLE "CollectionItem"
  ADD CONSTRAINT "CollectionItem_eventId_fkey"
  FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE INDEX IF NOT EXISTS "CollectionItem_placeId_idx" ON "CollectionItem"("placeId");
CREATE INDEX IF NOT EXISTS "CollectionItem_eventId_idx" ON "CollectionItem"("eventId");

ALTER TABLE "CollectionItem" DROP CONSTRAINT IF EXISTS "CollectionItem_one_target";
ALTER TABLE "CollectionItem"
  ADD CONSTRAINT "CollectionItem_one_target"
  CHECK (("placeId" IS NOT NULL) <> ("eventId" IS NOT NULL));
