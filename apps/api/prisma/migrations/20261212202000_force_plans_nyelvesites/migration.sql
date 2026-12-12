-- Re-apply nyelvesítés / localization plan-card copy (stale UiMessage rows linger
-- because boot seed is insert-only). Also catch filled "3 nyelv" style values.
UPDATE "UiMessage"
SET "value" = '{{count}} nyelvesítés'
WHERE "lang" = 'hu'
  AND "key" = 'public.overview.plans.languages'
  AND "value" IS DISTINCT FROM '{{count}} nyelvesítés';

UPDATE "UiMessage"
SET "value" = '{{count}} localizations'
WHERE "lang" = 'en'
  AND "key" = 'public.overview.plans.languages'
  AND "value" IS DISTINCT FROM '{{count}} localizations';

UPDATE "UiMessage"
SET "value" = '{{count}} Lokalisierungen'
WHERE "lang" = 'de'
  AND "key" = 'public.overview.plans.languages'
  AND "value" IS DISTINCT FROM '{{count}} Lokalisierungen';

UPDATE "UiMessage"
SET "value" = 'Nyelvesítés'
WHERE "lang" = 'hu'
  AND "key" IN (
    'public.overview.plans.languagesOne',
    'public.overview.plans.fields.languages'
  )
  AND "value" IS DISTINCT FROM 'Nyelvesítés';

UPDATE "UiMessage"
SET "value" = 'Localization'
WHERE "lang" = 'en'
  AND "key" IN (
    'public.overview.plans.languagesOne',
    'public.overview.plans.fields.languages'
  )
  AND "value" IS DISTINCT FROM 'Localization';

UPDATE "UiMessage"
SET "value" = 'Lokalisierung'
WHERE "lang" = 'de'
  AND "key" IN (
    'public.overview.plans.languagesOne',
    'public.overview.plans.fields.languages'
  )
  AND "value" IS DISTINCT FROM 'Lokalisierung';

-- Any leftover HU template that still ends with plain "nyelv" (not nyelvesítés).
UPDATE "UiMessage"
SET "value" = '{{count}} nyelvesítés'
WHERE "lang" = 'hu'
  AND "key" = 'public.overview.plans.languages'
  AND "value" ~ '(^|[^a-záéíóöőúüű])nyelv$'
  AND "value" !~ 'nyelvesítés';

-- Featured plan badge.
UPDATE "UiMessage"
SET "value" = 'Legkedveltebb'
WHERE "lang" = 'hu'
  AND "key" = 'public.overview.plans.basic.badge'
  AND "value" IS DISTINCT FROM 'Legkedveltebb';

UPDATE "UiMessage"
SET "value" = 'Most popular'
WHERE "lang" = 'en'
  AND "key" = 'public.overview.plans.basic.badge'
  AND "value" IS DISTINCT FROM 'Most popular';

UPDATE "UiMessage"
SET "value" = 'Beliebteste Wahl'
WHERE "lang" = 'de'
  AND "key" = 'public.overview.plans.basic.badge'
  AND "value" IS DISTINCT FROM 'Beliebteste Wahl';

-- Municipal / lead: no QR / Tourinform claims.
UPDATE "UiMessage"
SET "value" = 'Egy megosztható link — honlapra, hírlevélbe, kampányokra'
WHERE "lang" = 'hu'
  AND "key" = 'public.overview.plans.municipal.languages';

UPDATE "UiMessage"
SET "value" = 'One shareable link — website, newsletter, campaigns'
WHERE "lang" = 'en'
  AND "key" = 'public.overview.plans.municipal.languages';

UPDATE "UiMessage"
SET "value" = 'Ein teilbarer Link — Website, Newsletter, Kampagnen'
WHERE "lang" = 'de'
  AND "key" = 'public.overview.plans.municipal.languages';

UPDATE "UiMessage"
SET "value" = 'Kézműveseknek, szolgáltatóknak, borászatoknak, manufaktúráknak, helyi cégeknek, településeknek és önkormányzatoknak. A látogató a telefonján nyitja meg, szűr, és elindul. Ti egyetlen linken adjátok tovább — weboldalon, hírlevélben vagy a kampányaitokban.'
WHERE "lang" = 'hu' AND "key" = 'public.overview.lead';

UPDATE "UiMessage"
SET "value" = 'For makers, service providers, wineries, manufacturers, local businesses, towns and councils. Visitors open it on their phone, filter, and go. You pass on a single link — on the website, in the newsletter, or in your campaigns.'
WHERE "lang" = 'en' AND "key" = 'public.overview.lead';

UPDATE "UiMessage"
SET "value" = 'Für Handwerker, Dienstleister, Weingüter, Manufakturen, lokale Betriebe, Orte und Gemeinden. Gäste öffnen sie am Handy, filtern und gehen los. Ihr gebt einen einzigen Link weiter — auf der Website, im Newsletter oder in euren Kampagnen.'
WHERE "lang" = 'de' AND "key" = 'public.overview.lead';
