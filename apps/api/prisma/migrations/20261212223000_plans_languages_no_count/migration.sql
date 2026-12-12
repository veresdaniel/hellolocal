-- Pricing cards: drop language count ("3 nyelvesítés" → "Nyelvesítés").
UPDATE "UiMessage"
SET "value" = 'Nyelvesítés'
WHERE "lang" = 'hu'
  AND "key" = 'public.overview.plans.languages'
  AND "value" IS DISTINCT FROM 'Nyelvesítés';

UPDATE "UiMessage"
SET "value" = 'Localization'
WHERE "lang" = 'en'
  AND "key" = 'public.overview.plans.languages'
  AND "value" IS DISTINCT FROM 'Localization';

UPDATE "UiMessage"
SET "value" = 'Lokalisierung'
WHERE "lang" = 'de'
  AND "key" = 'public.overview.plans.languages'
  AND "value" IS DISTINCT FROM 'Lokalisierung';
