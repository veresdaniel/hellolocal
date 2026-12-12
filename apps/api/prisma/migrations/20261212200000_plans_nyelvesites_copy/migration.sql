-- Pricing cards: "N nyelv" → "N nyelvesítés" (and EN/DE equivalents).
UPDATE "UiMessage"
SET "value" = '{{count}} nyelvesítés'
WHERE "lang" = 'hu' AND "key" = 'public.overview.plans.languages';

UPDATE "UiMessage"
SET "value" = '{{count}} localizations'
WHERE "lang" = 'en' AND "key" = 'public.overview.plans.languages';

UPDATE "UiMessage"
SET "value" = '{{count}} Lokalisierungen'
WHERE "lang" = 'de' AND "key" = 'public.overview.plans.languages';

UPDATE "UiMessage"
SET "value" = 'Nyelvesítés'
WHERE "lang" = 'hu' AND "key" = 'public.overview.plans.languagesOne';

UPDATE "UiMessage"
SET "value" = 'Localization'
WHERE "lang" = 'en' AND "key" = 'public.overview.plans.languagesOne';

UPDATE "UiMessage"
SET "value" = 'Lokalisierung'
WHERE "lang" = 'de' AND "key" = 'public.overview.plans.languagesOne';

UPDATE "UiMessage"
SET "value" = 'Nyelvesítés'
WHERE "lang" = 'hu' AND "key" = 'public.overview.plans.fields.languages';

UPDATE "UiMessage"
SET "value" = 'Localization'
WHERE "lang" = 'en' AND "key" = 'public.overview.plans.fields.languages';

UPDATE "UiMessage"
SET "value" = 'Lokalisierung'
WHERE "lang" = 'de' AND "key" = 'public.overview.plans.fields.languages';
