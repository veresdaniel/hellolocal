-- Per-language slug on CategoryTranslation
ALTER TABLE "CategoryTranslation" ADD COLUMN IF NOT EXISTS "slug" TEXT;

UPDATE "CategoryTranslation" AS ct
SET "slug" = lower(
  regexp_replace(
    regexp_replace(
      translate(
        coalesce(nullif(trim(ct.name), ''), ct.id),
        'áàäâãåāăąÁÀÄÂÃÅĀĂĄéèëêēĕėęěÉÈËÊĒĔĖĘĚíìïîīĭįÍÌÏÎĪĬĮóòöôõøōŏőÓÒÖÔÕØŌŎŐúùüûūŭůűÚÙÜÛŪŬŮŰýÿÝñçčćÇČĆďđĎĐľĺłĽĹŁňńņŇŃŅřŕŘŔšśşŠŚŞťţŤŢžźżŽŹŻ',
        'aaaaaaaaaaaaaaaaaaeeeeeeeeeeeeeeeeiiiiiiiiiiooooooooooooooooouuuuuuuuuuuuuuuuyynncccccdddlllllnnnnnnrrrsssstttzzz'
      ),
      '[^a-z0-9]+', '-', 'g'
    ),
    '(^-|-$)', '', 'g'
  )
)
WHERE "slug" IS NULL OR "slug" = '';

UPDATE "CategoryTranslation" SET "slug" = id WHERE "slug" IS NULL OR "slug" = '';

ALTER TABLE "CategoryTranslation" ALTER COLUMN "slug" SET NOT NULL;
CREATE INDEX IF NOT EXISTS "CategoryTranslation_lang_slug_idx" ON "CategoryTranslation"("lang", "slug");

-- Move Tag.slug onto TagTranslation (per language)
ALTER TABLE "TagTranslation" ADD COLUMN IF NOT EXISTS "slug" TEXT;

UPDATE "TagTranslation" AS tt
SET "slug" = coalesce(
  (SELECT t.slug FROM "Tag" t WHERE t.id = tt."tagId" LIMIT 1),
  lower(
    regexp_replace(
      regexp_replace(
        translate(
          coalesce(nullif(trim(tt.name), ''), tt.id),
          'áàäâãåāăąÁÀÄÂÃÅĀĂĄéèëêēĕėęěÉÈËÊĒĔĖĘĚíìïîīĭįÍÌÏÎĪĬĮóòöôõøōŏőÓÒÖÔÕØŌŎŐúùüûūŭůűÚÙÜÛŪŬŮŰýÿÝñçčćÇČĆďđĎĐľĺłĽĹŁňńņŇŃŅřŕŘŔšśşŠŚŞťţŤŢžźżŽŹŻ',
          'aaaaaaaaaaaaaaaaaaeeeeeeeeeeeeeeeeiiiiiiiiiiooooooooooooooooouuuuuuuuuuuuuuuuyynncccccdddlllllnnnnnnrrrsssstttzzz'
        ),
        '[^a-z0-9]+', '-', 'g'
      ),
      '(^-|-$)', '', 'g'
    )
  )
)
WHERE "slug" IS NULL OR "slug" = '';

UPDATE "TagTranslation" SET "slug" = id WHERE "slug" IS NULL OR "slug" = '';

ALTER TABLE "TagTranslation" ALTER COLUMN "slug" SET NOT NULL;
CREATE INDEX IF NOT EXISTS "TagTranslation_lang_slug_idx" ON "TagTranslation"("lang", "slug");

DROP INDEX IF EXISTS "Tag_siteId_slug_key";
DROP INDEX IF EXISTS "Tag_global_slug_key";
DROP INDEX IF EXISTS "Tag_slug_idx";
ALTER TABLE "Tag" DROP COLUMN IF EXISTS "slug";
