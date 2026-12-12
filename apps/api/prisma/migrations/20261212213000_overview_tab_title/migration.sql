-- Force overview tab title / meta description into UiMessage.

UPDATE "UiMessage"
SET "value" = 'Turisztikai térkép és gyűjtőoldal kézműveseknek, szolgáltatóknak és önkormányzatoknak | HelloLocal'
WHERE "lang" = 'hu' AND "key" = 'public.overview.seoTitle'
  AND "value" IS DISTINCT FROM 'Turisztikai térkép és gyűjtőoldal kézműveseknek, szolgáltatóknak és önkormányzatoknak | HelloLocal';

UPDATE "UiMessage"
SET "value" = 'Turisztikai térkép és gyűjtőoldal kézműveseknek, szolgáltatóknak, borászatoknak, manufaktúráknak, helyi cégeknek és önkormányzatoknak. Látnivalók és programok egy böngészős térképen — app nélkül.'
WHERE "lang" = 'hu' AND "key" = 'public.overview.seoDescription'
  AND "value" IS DISTINCT FROM 'Turisztikai térkép és gyűjtőoldal kézműveseknek, szolgáltatóknak, borászatoknak, manufaktúráknak, helyi cégeknek és önkormányzatoknak. Látnivalók és programok egy böngészős térképen — app nélkül.';

UPDATE "UiMessage"
SET "value" = 'Tourism map and hub for makers, providers and councils | HelloLocal'
WHERE "lang" = 'en' AND "key" = 'public.overview.seoTitle'
  AND "value" IS DISTINCT FROM 'Tourism map and hub for makers, providers and councils | HelloLocal';

UPDATE "UiMessage"
SET "value" = 'A tourism map and listing hub for makers, service providers, wineries, manufacturers, local businesses and councils. Sights and events on one browser map — no app.'
WHERE "lang" = 'en' AND "key" = 'public.overview.seoDescription'
  AND "value" IS DISTINCT FROM 'A tourism map and listing hub for makers, service providers, wineries, manufacturers, local businesses and councils. Sights and events on one browser map — no app.';

UPDATE "UiMessage"
SET "value" = 'Tourismuskarte und Sammelseite für Handwerker, Dienstleister und Gemeinden | HelloLocal'
WHERE "lang" = 'de' AND "key" = 'public.overview.seoTitle'
  AND "value" IS DISTINCT FROM 'Tourismuskarte und Sammelseite für Handwerker, Dienstleister und Gemeinden | HelloLocal';

UPDATE "UiMessage"
SET "value" = 'Tourismuskarte und Sammelseite für Handwerker, Dienstleister, Weingüter, Manufakturen, lokale Betriebe und Gemeinden. Sehenswürdigkeiten und Termine auf einer Browser-Karte — ohne App.'
WHERE "lang" = 'de' AND "key" = 'public.overview.seoDescription'
  AND "value" IS DISTINCT FROM 'Tourismuskarte und Sammelseite für Handwerker, Dienstleister, Weingüter, Manufakturen, lokale Betriebe und Gemeinden. Sehenswürdigkeiten und Termine auf einer Browser-Karte — ohne App.';
