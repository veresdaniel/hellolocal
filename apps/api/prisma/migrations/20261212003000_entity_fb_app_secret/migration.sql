-- Facebook App Secret on hosts that can have their own domain.
ALTER TABLE "Town" ADD COLUMN "fbAppSecret" TEXT;
ALTER TABLE "Place" ADD COLUMN "fbAppSecret" TEXT;
ALTER TABLE "Event" ADD COLUMN "fbAppSecret" TEXT;
ALTER TABLE "Collection" ADD COLUMN "fbAppSecret" TEXT;
ALTER TABLE "SiteDomain" ADD COLUMN "fbAppSecret" TEXT;
