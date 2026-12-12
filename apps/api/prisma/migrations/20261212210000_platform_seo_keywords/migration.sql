-- Force platform marketing SEO meta into UiMessage + guide translations.
-- Boot seed is insert-only for UiMessage; guides only used to create rows.

UPDATE "UiMessage"
SET "value" = 'Helyi vállalkozásoknak, szolgáltatóknak, borászatoknak és önkormányzatoknak'
WHERE "lang" = 'hu' AND "key" = 'public.overview.eyebrow'
  AND "value" IS DISTINCT FROM 'Helyi vállalkozásoknak, szolgáltatóknak, borászatoknak és önkormányzatoknak';

UPDATE "UiMessage"
SET "value" = 'Turisztikai térkép helyi vállalkozásoknak'
WHERE "lang" = 'hu' AND "key" = 'public.overview.title'
  AND "value" IS DISTINCT FROM 'Turisztikai térkép helyi vállalkozásoknak';

UPDATE "UiMessage"
SET "value" = 'Turisztikai térkép helyi vállalkozásoknak, településeknek és önkormányzatoknak. A látogató a telefonján nyitja meg, szűr, és elindul. Ti egyetlen linken adjátok tovább — weboldalon, hírlevélben vagy a kampányaitokban.'
WHERE "lang" = 'hu' AND "key" = 'public.overview.lead'
  AND "value" IS DISTINCT FROM 'Turisztikai térkép helyi vállalkozásoknak, településeknek és önkormányzatoknak. A látogató a telefonján nyitja meg, szűr, és elindul. Ti egyetlen linken adjátok tovább — weboldalon, hírlevélben vagy a kampányaitokban.';

UPDATE "UiMessage"
SET "value" = 'Turisztikai térkép helyi vállalkozásoknak | HelloLocal'
WHERE "lang" = 'hu' AND "key" = 'public.overview.seoTitle'
  AND "value" IS DISTINCT FROM 'Turisztikai térkép helyi vállalkozásoknak | HelloLocal';

UPDATE "UiMessage"
SET "value" = 'Turisztikai térkép helyi vállalkozásoknak, önkormányzatoknak és településeknek. Látnivalók, szolgáltatások és programok egy böngészős térképen — app nélkül, több nyelven.'
WHERE "lang" = 'hu' AND "key" = 'public.overview.seoDescription'
  AND "value" IS DISTINCT FROM 'Turisztikai térkép helyi vállalkozásoknak, önkormányzatoknak és településeknek. Látnivalók, szolgáltatások és programok egy böngészős térképen — app nélkül, több nyelven.';

UPDATE "UiMessage"
SET "value" = 'turisztikai térkép helyi vállalkozások, turisztikai térkép, helyi vállalkozás térkép, digitális turisztikai térkép, interaktív turisztikai térkép, helyi programok, látnivalók térkép, önkormányzati turizmus, turisztikai iroda, régiós térkép, többnyelvű turisztikai térkép, helyi szolgáltató, borászat térkép, HelloLocal'
WHERE "lang" = 'hu' AND "key" = 'public.overview.keywords'
  AND "value" IS DISTINCT FROM 'turisztikai térkép helyi vállalkozások, turisztikai térkép, helyi vállalkozás térkép, digitális turisztikai térkép, interaktív turisztikai térkép, helyi programok, látnivalók térkép, önkormányzati turizmus, turisztikai iroda, régiós térkép, többnyelvű turisztikai térkép, helyi szolgáltató, borászat térkép, HelloLocal';

UPDATE "UiMessage"
SET "value" = 'Csomagok'
WHERE "lang" = 'hu' AND "key" = 'public.overview.plansTitle'
  AND "value" IS DISTINCT FROM 'Csomagok';

UPDATE "UiMessage"
SET "value" = 'Válasszatok méretet a helyi vállalkozások és helyek számára — a települési csomag ára egyedi ajánlat.'
WHERE "lang" = 'hu' AND "key" = 'public.overview.plansLead'
  AND "value" IS DISTINCT FROM 'Válasszatok méretet a helyi vállalkozások és helyek számára — a települési csomag ára egyedi ajánlat.';

UPDATE "UiMessage"
SET "value" = 'Turisztikai térkép csomagok helyi vállalkozásoknak | HelloLocal'
WHERE "lang" = 'hu' AND "key" = 'public.overview.plansSeoTitle'
  AND "value" IS DISTINCT FROM 'Turisztikai térkép csomagok helyi vállalkozásoknak | HelloLocal';

UPDATE "UiMessage"
SET "value" = 'Csomagok turisztikai térképhez helyi vállalkozásoknak és településeknek. Próba, céges és önkormányzati megjelenés egy böngészős térképen.'
WHERE "lang" = 'hu' AND "key" = 'public.overview.plansSeoDescription'
  AND "value" IS DISTINCT FROM 'Csomagok turisztikai térképhez helyi vállalkozásoknak és településeknek. Próba, céges és önkormányzati megjelenés egy böngészős térképen.';

UPDATE "UiMessage"
SET "value" = 'turisztikai térkép csomagok, turisztikai térkép helyi vállalkozások, helyi vállalkozás térkép árak, önkormányzati turisztikai térkép, HelloLocal csomagok'
WHERE "lang" = 'hu' AND "key" = 'public.overview.plansKeywords'
  AND "value" IS DISTINCT FROM 'turisztikai térkép csomagok, turisztikai térkép helyi vállalkozások, helyi vállalkozás térkép árak, önkormányzati turisztikai térkép, HelloLocal csomagok';

UPDATE "UiMessage"
SET "value" = 'For local businesses, service providers, wineries and councils'
WHERE "lang" = 'en' AND "key" = 'public.overview.eyebrow'
  AND "value" IS DISTINCT FROM 'For local businesses, service providers, wineries and councils';

UPDATE "UiMessage"
SET "value" = 'Tourism map for local businesses'
WHERE "lang" = 'en' AND "key" = 'public.overview.title'
  AND "value" IS DISTINCT FROM 'Tourism map for local businesses';

UPDATE "UiMessage"
SET "value" = 'A tourism map for local businesses, towns and councils. Visitors open it on their phone, filter, and go. You pass on a single link — on the website, in the newsletter, or in your campaigns.'
WHERE "lang" = 'en' AND "key" = 'public.overview.lead'
  AND "value" IS DISTINCT FROM 'A tourism map for local businesses, towns and councils. Visitors open it on their phone, filter, and go. You pass on a single link — on the website, in the newsletter, or in your campaigns.';

UPDATE "UiMessage"
SET "value" = 'Tourism map for local businesses | HelloLocal'
WHERE "lang" = 'en' AND "key" = 'public.overview.seoTitle'
  AND "value" IS DISTINCT FROM 'Tourism map for local businesses | HelloLocal';

UPDATE "UiMessage"
SET "value" = 'A tourism map for local businesses, councils and towns. Sights, services and events on one browser map — no app, multilingual.'
WHERE "lang" = 'en' AND "key" = 'public.overview.seoDescription'
  AND "value" IS DISTINCT FROM 'A tourism map for local businesses, councils and towns. Sights, services and events on one browser map — no app, multilingual.';

UPDATE "UiMessage"
SET "value" = 'tourism map for local businesses, tourism map, local business map, digital tourism map, interactive tourism map, local events map, municipal tourism, tourist office, regional tourism map, multilingual tourism map, winery map, HelloLocal'
WHERE "lang" = 'en' AND "key" = 'public.overview.keywords'
  AND "value" IS DISTINCT FROM 'tourism map for local businesses, tourism map, local business map, digital tourism map, interactive tourism map, local events map, municipal tourism, tourist office, regional tourism map, multilingual tourism map, winery map, HelloLocal';

UPDATE "UiMessage"
SET "value" = 'Plans'
WHERE "lang" = 'en' AND "key" = 'public.overview.plansTitle'
  AND "value" IS DISTINCT FROM 'Plans';

UPDATE "UiMessage"
SET "value" = 'Pick a size for local businesses and places — the town package is a custom quote.'
WHERE "lang" = 'en' AND "key" = 'public.overview.plansLead'
  AND "value" IS DISTINCT FROM 'Pick a size for local businesses and places — the town package is a custom quote.';

UPDATE "UiMessage"
SET "value" = 'Tourism map plans for local businesses | HelloLocal'
WHERE "lang" = 'en' AND "key" = 'public.overview.plansSeoTitle'
  AND "value" IS DISTINCT FROM 'Tourism map plans for local businesses | HelloLocal';

UPDATE "UiMessage"
SET "value" = 'Plans for a tourism map for local businesses and towns. Trial, business and municipal presence on one browser map.'
WHERE "lang" = 'en' AND "key" = 'public.overview.plansSeoDescription'
  AND "value" IS DISTINCT FROM 'Plans for a tourism map for local businesses and towns. Trial, business and municipal presence on one browser map.';

UPDATE "UiMessage"
SET "value" = 'tourism map plans, tourism map for local businesses, local business map pricing, municipal tourism map, HelloLocal plans'
WHERE "lang" = 'en' AND "key" = 'public.overview.plansKeywords'
  AND "value" IS DISTINCT FROM 'tourism map plans, tourism map for local businesses, local business map pricing, municipal tourism map, HelloLocal plans';

UPDATE "UiMessage"
SET "value" = 'Für lokale Betriebe, Dienstleister, Weingüter und Gemeinden'
WHERE "lang" = 'de' AND "key" = 'public.overview.eyebrow'
  AND "value" IS DISTINCT FROM 'Für lokale Betriebe, Dienstleister, Weingüter und Gemeinden';

UPDATE "UiMessage"
SET "value" = 'Tourismuskarte für lokale Betriebe'
WHERE "lang" = 'de' AND "key" = 'public.overview.title'
  AND "value" IS DISTINCT FROM 'Tourismuskarte für lokale Betriebe';

UPDATE "UiMessage"
SET "value" = 'Eine Tourismuskarte für lokale Betriebe, Orte und Gemeinden. Gäste öffnen sie am Handy, filtern und gehen los. Ihr gebt einen einzigen Link weiter — auf der Website, im Newsletter oder in euren Kampagnen.'
WHERE "lang" = 'de' AND "key" = 'public.overview.lead'
  AND "value" IS DISTINCT FROM 'Eine Tourismuskarte für lokale Betriebe, Orte und Gemeinden. Gäste öffnen sie am Handy, filtern und gehen los. Ihr gebt einen einzigen Link weiter — auf der Website, im Newsletter oder in euren Kampagnen.';

UPDATE "UiMessage"
SET "value" = 'Tourismuskarte für lokale Betriebe | HelloLocal'
WHERE "lang" = 'de' AND "key" = 'public.overview.seoTitle'
  AND "value" IS DISTINCT FROM 'Tourismuskarte für lokale Betriebe | HelloLocal';

UPDATE "UiMessage"
SET "value" = 'Tourismuskarte für lokale Betriebe, Gemeinden und Orte. Sehenswürdigkeiten, Dienstleistungen und Termine auf einer Browser-Karte — ohne App, mehrsprachig.'
WHERE "lang" = 'de' AND "key" = 'public.overview.seoDescription'
  AND "value" IS DISTINCT FROM 'Tourismuskarte für lokale Betriebe, Gemeinden und Orte. Sehenswürdigkeiten, Dienstleistungen und Termine auf einer Browser-Karte — ohne App, mehrsprachig.';

UPDATE "UiMessage"
SET "value" = 'Tourismuskarte für lokale Betriebe, Tourismuskarte, lokale Betriebe Karte, digitale Tourismuskarte, interaktive Tourismuskarte, lokale Veranstaltungen, kommunaler Tourismus, Tourismusbüro, Regionalkarte, mehrsprachige Tourismuskarte, Weingut Karte, HelloLocal'
WHERE "lang" = 'de' AND "key" = 'public.overview.keywords'
  AND "value" IS DISTINCT FROM 'Tourismuskarte für lokale Betriebe, Tourismuskarte, lokale Betriebe Karte, digitale Tourismuskarte, interaktive Tourismuskarte, lokale Veranstaltungen, kommunaler Tourismus, Tourismusbüro, Regionalkarte, mehrsprachige Tourismuskarte, Weingut Karte, HelloLocal';

UPDATE "UiMessage"
SET "value" = 'Pakete'
WHERE "lang" = 'de' AND "key" = 'public.overview.plansTitle'
  AND "value" IS DISTINCT FROM 'Pakete';

UPDATE "UiMessage"
SET "value" = 'Wählt die Größe für lokale Betriebe und Orte — das Gemeindepaket ist ein individuelles Angebot.'
WHERE "lang" = 'de' AND "key" = 'public.overview.plansLead'
  AND "value" IS DISTINCT FROM 'Wählt die Größe für lokale Betriebe und Orte — das Gemeindepaket ist ein individuelles Angebot.';

UPDATE "UiMessage"
SET "value" = 'Tourismuskarte-Pakete für lokale Betriebe | HelloLocal'
WHERE "lang" = 'de' AND "key" = 'public.overview.plansSeoTitle'
  AND "value" IS DISTINCT FROM 'Tourismuskarte-Pakete für lokale Betriebe | HelloLocal';

UPDATE "UiMessage"
SET "value" = 'Pakete für eine Tourismuskarte für lokale Betriebe und Gemeinden. Test, Betrieb und Gemeinde-Auftritt auf einer Browser-Karte.'
WHERE "lang" = 'de' AND "key" = 'public.overview.plansSeoDescription'
  AND "value" IS DISTINCT FROM 'Pakete für eine Tourismuskarte für lokale Betriebe und Gemeinden. Test, Betrieb und Gemeinde-Auftritt auf einer Browser-Karte.';

UPDATE "UiMessage"
SET "value" = 'Tourismuskarte Pakete, Tourismuskarte für lokale Betriebe, lokale Betriebe Karte Preise, kommunale Tourismuskarte, HelloLocal Pakete'
WHERE "lang" = 'de' AND "key" = 'public.overview.plansKeywords'
  AND "value" IS DISTINCT FROM 'Tourismuskarte Pakete, Tourismuskarte für lokale Betriebe, lokale Betriebe Karte Preise, kommunale Tourismuskarte, HelloLocal Pakete';

-- Platform guide SEO titles/descriptions (title/body unchanged).

UPDATE "PlatformGuideTranslation" AS pgt
SET "seoTitle" = 'Turisztikai térkép helyi vállalkozásoknak – miért nem elég a Google? | HelloLocal',
    "seoDescription" = 'Turisztikai térkép helyi vállalkozásoknak: a Google a világot mutatja, a HelloLocal a régió saját helyeit, programjait és intézményeit egyetlen linken.'
FROM "PlatformGuide" AS pg
WHERE pgt."guideId" = pg.id
  AND pg.slug = 'google-terkep'
  AND pgt.lang = 'hu'
  AND (pgt."seoTitle" IS DISTINCT FROM 'Turisztikai térkép helyi vállalkozásoknak – miért nem elég a Google? | HelloLocal'
    OR pgt."seoDescription" IS DISTINCT FROM 'Turisztikai térkép helyi vállalkozásoknak: a Google a világot mutatja, a HelloLocal a régió saját helyeit, programjait és intézményeit egyetlen linken.');

UPDATE "PlatformGuideTranslation" AS pgt
SET "seoTitle" = 'Tourism map for local businesses – why Google Maps is not enough | HelloLocal',
    "seoDescription" = 'A tourism map for local businesses: Google Maps shows the world. HelloLocal gathers a region’s own places, events and institutions on one link.'
FROM "PlatformGuide" AS pg
WHERE pgt."guideId" = pg.id
  AND pg.slug = 'google-terkep'
  AND pgt.lang = 'en'
  AND (pgt."seoTitle" IS DISTINCT FROM 'Tourism map for local businesses – why Google Maps is not enough | HelloLocal'
    OR pgt."seoDescription" IS DISTINCT FROM 'A tourism map for local businesses: Google Maps shows the world. HelloLocal gathers a region’s own places, events and institutions on one link.');

UPDATE "PlatformGuideTranslation" AS pgt
SET "seoTitle" = 'Tourismuskarte für lokale Betriebe – warum Google Maps nicht reicht | HelloLocal',
    "seoDescription" = 'Tourismuskarte für lokale Betriebe: Google Maps zeigt die Welt. HelloLocal sammelt die eigenen Orte, Termine und Einrichtungen einer Region auf einem Link.'
FROM "PlatformGuide" AS pg
WHERE pgt."guideId" = pg.id
  AND pg.slug = 'google-terkep'
  AND pgt.lang = 'de'
  AND (pgt."seoTitle" IS DISTINCT FROM 'Tourismuskarte für lokale Betriebe – warum Google Maps nicht reicht | HelloLocal'
    OR pgt."seoDescription" IS DISTINCT FROM 'Tourismuskarte für lokale Betriebe: Google Maps zeigt die Welt. HelloLocal sammelt die eigenen Orte, Termine und Einrichtungen einer Region auf einem Link.');

UPDATE "PlatformGuideTranslation" AS pgt
SET "seoTitle" = 'Turisztikai térkép helyi vállalkozásoknak és önkormányzatoknak | HelloLocal',
    "seoDescription" = 'Turisztikai térkép helyi vállalkozásoknak és településeknek. Egy link a helyekre és programokra — az önkormányzat továbbadja, a hely gazdája a saját oldalát gondozza.'
FROM "PlatformGuide" AS pg
WHERE pgt."guideId" = pg.id
  AND pg.slug = 'onkormanyzat'
  AND pgt.lang = 'hu'
  AND (pgt."seoTitle" IS DISTINCT FROM 'Turisztikai térkép helyi vállalkozásoknak és önkormányzatoknak | HelloLocal'
    OR pgt."seoDescription" IS DISTINCT FROM 'Turisztikai térkép helyi vállalkozásoknak és településeknek. Egy link a helyekre és programokra — az önkormányzat továbbadja, a hely gazdája a saját oldalát gondozza.');

UPDATE "PlatformGuideTranslation" AS pgt
SET "seoTitle" = 'Tourism map for local businesses and municipalities | HelloLocal',
    "seoDescription" = 'A tourism map for local businesses and towns. One link to places and events — the council passes it on, each place owner looks after their own page.'
FROM "PlatformGuide" AS pg
WHERE pgt."guideId" = pg.id
  AND pg.slug = 'onkormanyzat'
  AND pgt.lang = 'en'
  AND (pgt."seoTitle" IS DISTINCT FROM 'Tourism map for local businesses and municipalities | HelloLocal'
    OR pgt."seoDescription" IS DISTINCT FROM 'A tourism map for local businesses and towns. One link to places and events — the council passes it on, each place owner looks after their own page.');

UPDATE "PlatformGuideTranslation" AS pgt
SET "seoTitle" = 'Tourismuskarte für lokale Betriebe und Gemeinden | HelloLocal',
    "seoDescription" = 'Tourismuskarte für lokale Betriebe und Orte. Ein Link zu Orten und Terminen — die Gemeinde gibt ihn weiter, wer den Ort führt, pflegt die eigene Seite.'
FROM "PlatformGuide" AS pg
WHERE pgt."guideId" = pg.id
  AND pg.slug = 'onkormanyzat'
  AND pgt.lang = 'de'
  AND (pgt."seoTitle" IS DISTINCT FROM 'Tourismuskarte für lokale Betriebe und Gemeinden | HelloLocal'
    OR pgt."seoDescription" IS DISTINCT FROM 'Tourismuskarte für lokale Betriebe und Orte. Ein Link zu Orten und Terminen — die Gemeinde gibt ihn weiter, wer den Ort führt, pflegt die eigene Seite.');

UPDATE "PlatformGuideTranslation" AS pgt
SET "seoTitle" = 'Turisztikai térkép helyi vállalkozásoknak | HelloLocal',
    "seoDescription" = 'Turisztikai térkép helyi vállalkozásoknak: műhely, bolt, pince saját oldallal, képekkel és nyitvatartással. A vendég továbbküldi, az önkormányzat egy linken adja tovább.'
FROM "PlatformGuide" AS pg
WHERE pgt."guideId" = pg.id
  AND pg.slug = 'helyi-vallalkozas'
  AND pgt.lang = 'hu'
  AND (pgt."seoTitle" IS DISTINCT FROM 'Turisztikai térkép helyi vállalkozásoknak | HelloLocal'
    OR pgt."seoDescription" IS DISTINCT FROM 'Turisztikai térkép helyi vállalkozásoknak: műhely, bolt, pince saját oldallal, képekkel és nyitvatartással. A vendég továbbküldi, az önkormányzat egy linken adja tovább.');

UPDATE "PlatformGuideTranslation" AS pgt
SET "seoTitle" = 'Tourism map for local businesses | HelloLocal',
    "seoDescription" = 'A tourism map for local businesses: workshop, shop or cellar with its own page, photos and opening hours. Visitors pass it on; the council shares one link.'
FROM "PlatformGuide" AS pg
WHERE pgt."guideId" = pg.id
  AND pg.slug = 'helyi-vallalkozas'
  AND pgt.lang = 'en'
  AND (pgt."seoTitle" IS DISTINCT FROM 'Tourism map for local businesses | HelloLocal'
    OR pgt."seoDescription" IS DISTINCT FROM 'A tourism map for local businesses: workshop, shop or cellar with its own page, photos and opening hours. Visitors pass it on; the council shares one link.');

UPDATE "PlatformGuideTranslation" AS pgt
SET "seoTitle" = 'Tourismuskarte für lokale Betriebe | HelloLocal',
    "seoDescription" = 'Tourismuskarte für lokale Betriebe: Werkstatt, Laden oder Keller mit eigener Seite, Fotos und Öffnungszeiten. Gäste leiten weiter; die Gemeinde teilt einen Link.'
FROM "PlatformGuide" AS pg
WHERE pgt."guideId" = pg.id
  AND pg.slug = 'helyi-vallalkozas'
  AND pgt.lang = 'de'
  AND (pgt."seoTitle" IS DISTINCT FROM 'Tourismuskarte für lokale Betriebe | HelloLocal'
    OR pgt."seoDescription" IS DISTINCT FROM 'Tourismuskarte für lokale Betriebe: Werkstatt, Laden oder Keller mit eigener Seite, Fotos und Öffnungszeiten. Gäste leiten weiter; die Gemeinde teilt einen Link.');

UPDATE "PlatformGuideTranslation" AS pgt
SET "seoTitle" = 'Hely felvitele a turisztikai térképre helyi vállalkozásoknak | HelloLocal',
    "seoDescription" = 'Hogyan kerül fel a helyi vállalkozás a turisztikai térképre: hely, program, majd egy megosztható link — telefonról, app nélkül.'
FROM "PlatformGuide" AS pg
WHERE pgt."guideId" = pg.id
  AND pg.slug = 'hogyan-kerul-fel'
  AND pgt.lang = 'hu'
  AND (pgt."seoTitle" IS DISTINCT FROM 'Hely felvitele a turisztikai térképre helyi vállalkozásoknak | HelloLocal'
    OR pgt."seoDescription" IS DISTINCT FROM 'Hogyan kerül fel a helyi vállalkozás a turisztikai térképre: hely, program, majd egy megosztható link — telefonról, app nélkül.');

UPDATE "PlatformGuideTranslation" AS pgt
SET "seoTitle" = 'List a place on the tourism map for local businesses | HelloLocal',
    "seoDescription" = 'How a local business gets onto the tourism map: place, event, then one shareable link — from the phone, with no app.'
FROM "PlatformGuide" AS pg
WHERE pgt."guideId" = pg.id
  AND pg.slug = 'hogyan-kerul-fel'
  AND pgt.lang = 'en'
  AND (pgt."seoTitle" IS DISTINCT FROM 'List a place on the tourism map for local businesses | HelloLocal'
    OR pgt."seoDescription" IS DISTINCT FROM 'How a local business gets onto the tourism map: place, event, then one shareable link — from the phone, with no app.');

UPDATE "PlatformGuideTranslation" AS pgt
SET "seoTitle" = 'Ort auf die Tourismuskarte für lokale Betriebe setzen | HelloLocal',
    "seoDescription" = 'So kommt ein lokaler Betrieb auf die Tourismuskarte: Ort, Termin, dann ein teilbarer Link — vom Handy, ohne App.'
FROM "PlatformGuide" AS pg
WHERE pgt."guideId" = pg.id
  AND pg.slug = 'hogyan-kerul-fel'
  AND pgt.lang = 'de'
  AND (pgt."seoTitle" IS DISTINCT FROM 'Ort auf die Tourismuskarte für lokale Betriebe setzen | HelloLocal'
    OR pgt."seoDescription" IS DISTINCT FROM 'So kommt ein lokaler Betrieb auf die Tourismuskarte: Ort, Termin, dann ein teilbarer Link — vom Handy, ohne App.');

UPDATE "PlatformGuideTranslation" AS pgt
SET "seoTitle" = 'Többnyelvű turisztikai térkép helyi vállalkozásoknak | HelloLocal',
    "seoDescription" = 'Turisztikai térkép helyi vállalkozásoknak saját címen, magyarul, angolul és németül. A vendég a saját nyelvén olvassa — app nélkül.'
FROM "PlatformGuide" AS pg
WHERE pgt."guideId" = pg.id
  AND pg.slug = 'sajat-domain'
  AND pgt.lang = 'hu'
  AND (pgt."seoTitle" IS DISTINCT FROM 'Többnyelvű turisztikai térkép helyi vállalkozásoknak | HelloLocal'
    OR pgt."seoDescription" IS DISTINCT FROM 'Turisztikai térkép helyi vállalkozásoknak saját címen, magyarul, angolul és németül. A vendég a saját nyelvén olvassa — app nélkül.');

UPDATE "PlatformGuideTranslation" AS pgt
SET "seoTitle" = 'Multilingual tourism map for local businesses | HelloLocal',
    "seoDescription" = 'A tourism map for local businesses on your own address, in Hungarian, English and German. Visitors read it in their language — no app.'
FROM "PlatformGuide" AS pg
WHERE pgt."guideId" = pg.id
  AND pg.slug = 'sajat-domain'
  AND pgt.lang = 'en'
  AND (pgt."seoTitle" IS DISTINCT FROM 'Multilingual tourism map for local businesses | HelloLocal'
    OR pgt."seoDescription" IS DISTINCT FROM 'A tourism map for local businesses on your own address, in Hungarian, English and German. Visitors read it in their language — no app.');

UPDATE "PlatformGuideTranslation" AS pgt
SET "seoTitle" = 'Mehrsprachige Tourismuskarte für lokale Betriebe | HelloLocal',
    "seoDescription" = 'Tourismuskarte für lokale Betriebe unter eigener Adresse, auf Ungarisch, Englisch und Deutsch. Der Gast liest in seiner Sprache — ohne App.'
FROM "PlatformGuide" AS pg
WHERE pgt."guideId" = pg.id
  AND pg.slug = 'sajat-domain'
  AND pgt.lang = 'de'
  AND (pgt."seoTitle" IS DISTINCT FROM 'Mehrsprachige Tourismuskarte für lokale Betriebe | HelloLocal'
    OR pgt."seoDescription" IS DISTINCT FROM 'Tourismuskarte für lokale Betriebe unter eigener Adresse, auf Ungarisch, Englisch und Deutsch. Der Gast liest in seiner Sprache — ohne App.');

UPDATE "PlatformGuideTranslation" AS pgt
SET "seoTitle" = 'Helyi intézmények a turisztikai térképen | HelloLocal',
    "seoDescription" = 'Óvoda, iskola, könyvtár a turisztikai térképen helyi vállalkozások mellett — nyitvatartással és elérhetőséggel egy helyen.'
FROM "PlatformGuide" AS pg
WHERE pgt."guideId" = pg.id
  AND pg.slug = 'helyi-intezmenyek'
  AND pgt.lang = 'hu'
  AND (pgt."seoTitle" IS DISTINCT FROM 'Helyi intézmények a turisztikai térképen | HelloLocal'
    OR pgt."seoDescription" IS DISTINCT FROM 'Óvoda, iskola, könyvtár a turisztikai térképen helyi vállalkozások mellett — nyitvatartással és elérhetőséggel egy helyen.');

UPDATE "PlatformGuideTranslation" AS pgt
SET "seoTitle" = 'Local institutions on the tourism map | HelloLocal',
    "seoDescription" = 'School, library and clinic on the tourism map alongside local businesses — opening hours and contact in one place.'
FROM "PlatformGuide" AS pg
WHERE pgt."guideId" = pg.id
  AND pg.slug = 'helyi-intezmenyek'
  AND pgt.lang = 'en'
  AND (pgt."seoTitle" IS DISTINCT FROM 'Local institutions on the tourism map | HelloLocal'
    OR pgt."seoDescription" IS DISTINCT FROM 'School, library and clinic on the tourism map alongside local businesses — opening hours and contact in one place.');

UPDATE "PlatformGuideTranslation" AS pgt
SET "seoTitle" = 'Lokale Einrichtungen auf der Tourismuskarte | HelloLocal',
    "seoDescription" = 'Schule, Bibliothek und Ordination auf der Tourismuskarte neben lokalen Betrieben — Öffnungszeiten und Kontakt an einem Ort.'
FROM "PlatformGuide" AS pg
WHERE pgt."guideId" = pg.id
  AND pg.slug = 'helyi-intezmenyek'
  AND pgt.lang = 'de'
  AND (pgt."seoTitle" IS DISTINCT FROM 'Lokale Einrichtungen auf der Tourismuskarte | HelloLocal'
    OR pgt."seoDescription" IS DISTINCT FROM 'Schule, Bibliothek und Ordination auf der Tourismuskarte neben lokalen Betrieben — Öffnungszeiten und Kontakt an einem Ort.');
