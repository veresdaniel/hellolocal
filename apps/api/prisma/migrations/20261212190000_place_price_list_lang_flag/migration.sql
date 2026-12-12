-- Place opt-in flag for price list (default off)
ALTER TABLE "Place" ADD COLUMN IF NOT EXISTS "hasPriceList" BOOLEAN NOT NULL DEFAULT false;

-- Per-language price lists
ALTER TABLE "PlacePriceList" ADD COLUMN IF NOT EXISTS "lang" VARCHAR(8) NOT NULL DEFAULT 'hu';

DROP INDEX IF EXISTS "PlacePriceList_placeId_key";

CREATE UNIQUE INDEX IF NOT EXISTS "PlacePriceList_placeId_lang_key" ON "PlacePriceList"("placeId", "lang");
CREATE INDEX IF NOT EXISTS "PlacePriceList_placeId_lang_idx" ON "PlacePriceList"("placeId", "lang");
