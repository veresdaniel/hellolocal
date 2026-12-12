-- Auto slug on Tag; unique within global scope or within one region.
ALTER TABLE "Tag" ADD COLUMN "slug" TEXT;

UPDATE "Tag" AS t
SET "slug" = lower(
  regexp_replace(
    regexp_replace(
      translate(
        coalesce(
          (SELECT tt.name FROM "TagTranslation" tt WHERE tt."tagId" = t.id AND tt.lang = 'hu' LIMIT 1),
          (SELECT tt.name FROM "TagTranslation" tt WHERE tt."tagId" = t.id ORDER BY tt.lang ASC LIMIT 1),
          t.id
        ),
        'áàäâãåāăąÁÀÄÂÃÅĀĂĄéèëêēĕėęěÉÈËÊĒĔĖĘĚíìïîīĭįÍÌÏÎĪĬĮóòöôõøōŏőÓÒÖÔÕØŌŎŐúùüûūŭůűÚÙÜÛŪŬŮŰýÿÝñçčćÇČĆďđĎĐľĺłĽĹŁňńņŇŃŅřŕŘŔšśşŠŚŞťţŤŢžźżŽŹŻ',
        'aaaaaaaaaaaaaaaaaaeeeeeeeeeeeeeeeeiiiiiiiiiiooooooooooooooooouuuuuuuuuuuuuuuuyynncccccdddlllllnnnnnnrrrsssstttzzz'
      ),
      '[^a-z0-9]+', '-', 'g'
    ),
    '(^-|-$)', '', 'g'
  )
);

UPDATE "Tag" SET "slug" = id WHERE "slug" IS NULL OR "slug" = '';

-- Resolve collisions inside the same scope before unique indexes.
WITH ranked AS (
  SELECT id,
    ROW_NUMBER() OVER (PARTITION BY "siteId", "slug" ORDER BY id) AS rn
  FROM "Tag"
)
UPDATE "Tag" AS t
SET "slug" = t."slug" || '-' || substring(t.id from 1 for 6)
FROM ranked AS r
WHERE t.id = r.id AND r.rn > 1;

ALTER TABLE "Tag" ALTER COLUMN "slug" SET NOT NULL;

CREATE UNIQUE INDEX "Tag_siteId_slug_key" ON "Tag"("siteId", "slug") WHERE "siteId" IS NOT NULL;
CREATE UNIQUE INDEX "Tag_global_slug_key" ON "Tag"("slug") WHERE "siteId" IS NULL;
CREATE INDEX "Tag_slug_idx" ON "Tag"("slug");
