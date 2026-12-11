-- Category.siteId null = global (all regions); non-null = region-scoped.
ALTER TABLE "Category" ALTER COLUMN "siteId" DROP NOT NULL;
