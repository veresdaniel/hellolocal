-- Keep previous public slugs so admin renames can 301/navigate to the latest.
ALTER TABLE "Collection" ADD COLUMN IF NOT EXISTS "formerSlugs" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "PlatformGuide" ADD COLUMN IF NOT EXISTS "formerSlugs" TEXT[] DEFAULT ARRAY[]::TEXT[];
