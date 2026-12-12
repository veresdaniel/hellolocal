-- Drop QR / Tourinform claims from municipal plan + overview lead (no QR gen, no Tourinform).
UPDATE "UiMessage"
SET "value" = 'Egy megosztható link — honlapra, hírlevélbe, kampányokra'
WHERE "lang" = 'hu' AND "key" = 'public.overview.plans.municipal.languages';

UPDATE "UiMessage"
SET "value" = 'One shareable link — website, newsletter, campaigns'
WHERE "lang" = 'en' AND "key" = 'public.overview.plans.municipal.languages';

UPDATE "UiMessage"
SET "value" = 'Ein teilbarer Link — Website, Newsletter, Kampagnen'
WHERE "lang" = 'de' AND "key" = 'public.overview.plans.municipal.languages';

UPDATE "UiMessage"
SET "value" = 'Kézműveseknek, szolgáltatóknak, borászatoknak, manufaktúráknak, helyi cégeknek, településeknek és önkormányzatoknak. A látogató a telefonján nyitja meg, szűr, és elindul. Ti egyetlen linken adjátok tovább — weboldalon, hírlevélben vagy a kampányaitokban.'
WHERE "lang" = 'hu' AND "key" = 'public.overview.lead';

UPDATE "UiMessage"
SET "value" = 'For makers, service providers, wineries, manufacturers, local businesses, towns and councils. Visitors open it on their phone, filter, and go. You pass on a single link — on the website, in the newsletter, or in your campaigns.'
WHERE "lang" = 'en' AND "key" = 'public.overview.lead';

UPDATE "UiMessage"
SET "value" = 'Für Handwerker, Dienstleister, Weingüter, Manufakturen, lokale Betriebe, Orte und Gemeinden. Gäste öffnen sie am Handy, filtern und gehen los. Ihr gebt einen einzigen Link weiter — auf der Website, im Newsletter oder in euren Kampagnen.'
WHERE "lang" = 'de' AND "key" = 'public.overview.lead';
