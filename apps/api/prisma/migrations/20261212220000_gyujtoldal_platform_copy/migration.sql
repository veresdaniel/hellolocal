-- Platform overview copy: gyűjtőoldal + termelők/kézművesek; storiesTitle without szereplő.

UPDATE "UiMessage"
SET "value" = 'Termelőknek, kézműveseknek, szolgáltatóknak, manufaktúráknak, helyi cégeknek és önkormányzatoknak'
WHERE "lang" = 'hu' AND "key" = 'public.overview.eyebrow'
  AND "value" IS DISTINCT FROM 'Termelőknek, kézműveseknek, szolgáltatóknak, manufaktúráknak, helyi cégeknek és önkormányzatoknak';

UPDATE "UiMessage"
SET "value" = 'Turisztikai térkép és gyűjtőoldal'
WHERE "lang" = 'hu' AND "key" = 'public.overview.title'
  AND "value" IS DISTINCT FROM 'Turisztikai térkép és gyűjtőoldal';

UPDATE "UiMessage"
SET "value" = 'Termelőknek, kézműveseknek, szolgáltatóknak, manufaktúráknak, helyi cégeknek és önkormányzatoknak. Nem csak turisztikai térkép: közös gyűjtőoldal a helyi kínálatra. A látogató a telefonján nyitja meg, szűr, és elindul. Ti egyetlen linken adjátok tovább — weboldalon, hírlevélben vagy a kampányaitokban.'
WHERE "lang" = 'hu' AND "key" = 'public.overview.lead'
  AND "value" IS DISTINCT FROM 'Termelőknek, kézműveseknek, szolgáltatóknak, manufaktúráknak, helyi cégeknek és önkormányzatoknak. Nem csak turisztikai térkép: közös gyűjtőoldal a helyi kínálatra. A látogató a telefonján nyitja meg, szűr, és elindul. Ti egyetlen linken adjátok tovább — weboldalon, hírlevélben vagy a kampányaitokban.';

UPDATE "UiMessage"
SET "value" = 'A HelloLocal böngészőből elérhető helyi turisztikai térkép és gyűjtőoldal: egy felületen gyűjti össze egy régió látnivalóit, szolgáltatásait, vendéglátóhelyeit, intézményeit, különleges helyszíneit és programjait. Nem kell alkalmazást letölteni, regisztrálni vagy több weboldal között keresgélni — a vendég ott kezdi, ahol van: a telefonján.'
WHERE "lang" = 'hu' AND "key" = 'public.overview.introP1'
  AND "value" IS DISTINCT FROM 'A HelloLocal böngészőből elérhető helyi turisztikai térkép és gyűjtőoldal: egy felületen gyűjti össze egy régió látnivalóit, szolgáltatásait, vendéglátóhelyeit, intézményeit, különleges helyszíneit és programjait. Nem kell alkalmazást letölteni, regisztrálni vagy több weboldal között keresgélni — a vendég ott kezdi, ahol van: a telefonján.';

UPDATE "UiMessage"
SET "value" = 'Egy régió értékét nemcsak a legismertebb látványosságok adják. Ott vannak a családi pincék, a kézműves műhelyek, az eldugott éttermek, a helyi termelők és a mindennapi intézmények is. A HelloLocal ezeknek ad közös térképet és gyűjtőoldalt — a hely gazdája írja a saját oldalát, az önkormányzat vagy a turisztikai iroda pedig egyetlen linken adja tovább a vendégnek.'
WHERE "lang" = 'hu' AND "key" = 'public.overview.introP2'
  AND "value" IS DISTINCT FROM 'Egy régió értékét nemcsak a legismertebb látványosságok adják. Ott vannak a családi pincék, a kézműves műhelyek, az eldugott éttermek, a helyi termelők és a mindennapi intézmények is. A HelloLocal ezeknek ad közös térképet és gyűjtőoldalt — a hely gazdája írja a saját oldalát, az önkormányzat vagy a turisztikai iroda pedig egyetlen linken adja tovább a vendégnek.';

UPDATE "UiMessage"
SET "value" = 'Miért más, mint egy általános térkép?'
WHERE "lang" = 'hu' AND "key" = 'public.overview.differenceKicker'
  AND "value" IS DISTINCT FROM 'Miért más, mint egy általános térkép?';

UPDATE "UiMessage"
SET "value" = 'A Google Térkép mindent listáz a világból. A HelloLocal turisztikai térkép és gyűjtőoldal: azt gyűjti egy helyre, amit a vendég nálatok tényleg keres — a helyi kínálatot, a friss programokat, a vállalkozások saját szavaival — egyetlen linken, amit ti adtok tovább.'
WHERE "lang" = 'hu' AND "key" = 'public.overview.differenceLead'
  AND "value" IS DISTINCT FROM 'A Google Térkép mindent listáz a világból. A HelloLocal turisztikai térkép és gyűjtőoldal: azt gyűjti egy helyre, amit a vendég nálatok tényleg keres — a helyi kínálatot, a friss programokat, a vállalkozások saját szavaival — egyetlen linken, amit ti adtok tovább.';

UPDATE "UiMessage"
SET "value" = 'Több település elfér egy rendszerben, mindegyik a saját közönségével és programjával. A kisebb településnek nem kell egyedül felépítenie a teljes turisztikai térképet és gyűjtőoldalt — mégis saját arculattal jelenhet meg.'
WHERE "lang" = 'hu' AND "key" = 'public.overview.difference.region.text'
  AND "value" IS DISTINCT FROM 'Több település elfér egy rendszerben, mindegyik a saját közönségével és programjával. A kisebb településnek nem kell egyedül felépítenie a teljes turisztikai térképet és gyűjtőoldalt — mégis saját arculattal jelenhet meg.';

UPDATE "UiMessage"
SET "value" = 'Turisztikai térkép és gyűjtőoldal termelőknek, kézműveseknek és önkormányzatoknak | HelloLocal'
WHERE "lang" = 'hu' AND "key" = 'public.overview.seoTitle'
  AND "value" IS DISTINCT FROM 'Turisztikai térkép és gyűjtőoldal termelőknek, kézműveseknek és önkormányzatoknak | HelloLocal';

UPDATE "UiMessage"
SET "value" = 'Turisztikai térkép és gyűjtőoldal termelőknek, kézműveseknek, szolgáltatóknak, manufaktúráknak, helyi cégeknek és önkormányzatoknak. Látnivalók és programok egy böngészős térképen és gyűjtőoldalon — app nélkül.'
WHERE "lang" = 'hu' AND "key" = 'public.overview.seoDescription'
  AND "value" IS DISTINCT FROM 'Turisztikai térkép és gyűjtőoldal termelőknek, kézműveseknek, szolgáltatóknak, manufaktúráknak, helyi cégeknek és önkormányzatoknak. Látnivalók és programok egy böngészős térképen és gyűjtőoldalon — app nélkül.';

UPDATE "UiMessage"
SET "value" = 'turisztikai térkép és gyűjtőoldal, gyűjtőoldal, helyi gyűjtőoldal, turisztikai térkép helyi vállalkozások, turisztikai térkép, helyi vállalkozás térkép, digitális turisztikai térkép, interaktív turisztikai térkép, helyi programok, látnivalók térkép, önkormányzati turizmus, turisztikai iroda, régiós térkép, többnyelvű turisztikai térkép, helyi szolgáltató, helyi termelő, kézműves térkép, HelloLocal'
WHERE "lang" = 'hu' AND "key" = 'public.overview.keywords'
  AND "value" IS DISTINCT FROM 'turisztikai térkép és gyűjtőoldal, gyűjtőoldal, helyi gyűjtőoldal, turisztikai térkép helyi vállalkozások, turisztikai térkép, helyi vállalkozás térkép, digitális turisztikai térkép, interaktív turisztikai térkép, helyi programok, látnivalók térkép, önkormányzati turizmus, turisztikai iroda, régiós térkép, többnyelvű turisztikai térkép, helyi szolgáltató, helyi termelő, kézműves térkép, HelloLocal';

UPDATE "UiMessage"
SET "value" = 'térkép és gyűjtőoldal a helyeknek és a programoknak'
WHERE "lang" = 'hu' AND "key" = 'public.overview.statsMap'
  AND "value" IS DISTINCT FROM 'térkép és gyűjtőoldal a helyeknek és a programoknak';

UPDATE "UiMessage"
SET "value" = 'Nyitvatartás, a mai program, és az a hely is, ami nincs a főtéren. Egy térképen és gyűjtőoldalon, a vendég nyelvén — regisztráció nélkül.'
WHERE "lang" = 'hu' AND "key" = 'public.overview.featuresLead'
  AND "value" IS DISTINCT FROM 'Nyitvatartás, a mai program, és az a hely is, ami nincs a főtéren. Egy térképen és gyűjtőoldalon, a vendég nyelvén — regisztráció nélkül.';

UPDATE "UiMessage"
SET "value" = 'Egy térkép és gyűjtőoldal — helyek, partnerek, vállalkozások'
WHERE "lang" = 'hu' AND "key" = 'public.overview.storiesTitle'
  AND "value" IS DISTINCT FROM 'Egy térkép és gyűjtőoldal — helyek, partnerek, vállalkozások';

UPDATE "UiMessage"
SET "value" = 'A vendég felfedez. A vállalkozás és a helyi intézmény a saját oldalát gondozza. Az önkormányzat vagy a turisztikai iroda egyetlen linken mutatja meg az egészet — térképet és gyűjtőoldalt —, és ha kell, külön tematikus oldalt is indít a kampányhoz.'
WHERE "lang" = 'hu' AND "key" = 'public.overview.storiesLead'
  AND "value" IS DISTINCT FROM 'A vendég felfedez. A vállalkozás és a helyi intézmény a saját oldalát gondozza. Az önkormányzat vagy a turisztikai iroda egyetlen linken mutatja meg az egészet — térképet és gyűjtőoldalt —, és ha kell, külön tematikus oldalt is indít a kampányhoz.';

UPDATE "UiMessage"
SET "value" = 'Mutassátok meg a régiótokat egy térképen és gyűjtőoldalon.'
WHERE "lang" = 'hu' AND "key" = 'public.overview.closingTitle'
  AND "value" IS DISTINCT FROM 'Mutassátok meg a régiótokat egy térképen és gyűjtőoldalon.';

UPDATE "UiMessage"
SET "value" = 'Nyisd meg az élő példát, és képzeld a saját helyeidet a pontok helyére: a műhelyt, a pincét, a szolgáltatást, az iskolát vagy az egész környéket. Ha tetszik, kérj demót — megmutatjuk a ti településeiteken.'
WHERE "lang" = 'hu' AND "key" = 'public.overview.closingText'
  AND "value" IS DISTINCT FROM 'Nyisd meg az élő példát, és képzeld a saját helyeidet a pontok helyére: a műhelyt, a pincét, a szolgáltatást, az iskolát vagy az egész környéket. Ha tetszik, kérj demót — megmutatjuk a ti településeiteken.';

UPDATE "UiMessage"
SET "value" = 'A Google Térkép a világot mutatja. A HelloLocal a ti régiótokat: turisztikai térkép és gyűjtőoldal helyi helyekkel, saját bemutatkozással, friss programokkal, intézményekkel, saját domainnel — egyetlen linken, amit a kommunikációban továbbadhattok. Nem hirdetési piactér, és nem kell új appot erőltetni a vendégre.'
WHERE "lang" = 'hu' AND "key" = 'public.overview.faq.maps.a'
  AND "value" IS DISTINCT FROM 'A Google Térkép a világot mutatja. A HelloLocal a ti régiótokat: turisztikai térkép és gyűjtőoldal helyi helyekkel, saját bemutatkozással, friss programokkal, intézményekkel, saját domainnel — egyetlen linken, amit a kommunikációban továbbadhattok. Nem hirdetési piactér, és nem kell új appot erőltetni a vendégre.';

UPDATE "UiMessage"
SET "value" = 'Válasszatok méretet a térképhez és a gyűjtőoldalhoz — a települési csomag ára egyedi ajánlat.'
WHERE "lang" = 'hu' AND "key" = 'public.overview.plansLead'
  AND "value" IS DISTINCT FROM 'Válasszatok méretet a térképhez és a gyűjtőoldalhoz — a települési csomag ára egyedi ajánlat.';

UPDATE "UiMessage"
SET "value" = 'Turisztikai térkép és gyűjtőoldal csomagok | HelloLocal'
WHERE "lang" = 'hu' AND "key" = 'public.overview.plansSeoTitle'
  AND "value" IS DISTINCT FROM 'Turisztikai térkép és gyűjtőoldal csomagok | HelloLocal';

UPDATE "UiMessage"
SET "value" = 'Csomagok turisztikai térképhez és gyűjtőoldalhoz termelőknek, kézműveseknek, szolgáltatóknak és önkormányzatoknak. Próba, céges és önkormányzati megjelenés egy böngészős felületen.'
WHERE "lang" = 'hu' AND "key" = 'public.overview.plansSeoDescription'
  AND "value" IS DISTINCT FROM 'Csomagok turisztikai térképhez és gyűjtőoldalhoz termelőknek, kézműveseknek, szolgáltatóknak és önkormányzatoknak. Próba, céges és önkormányzati megjelenés egy böngészős felületen.';

UPDATE "UiMessage"
SET "value" = 'turisztikai térkép és gyűjtőoldal csomagok, gyűjtőoldal csomagok, turisztikai térkép csomagok, turisztikai térkép helyi vállalkozások, helyi vállalkozás térkép árak, önkormányzati turisztikai térkép, HelloLocal csomagok'
WHERE "lang" = 'hu' AND "key" = 'public.overview.plansKeywords'
  AND "value" IS DISTINCT FROM 'turisztikai térkép és gyűjtőoldal csomagok, gyűjtőoldal csomagok, turisztikai térkép csomagok, turisztikai térkép helyi vállalkozások, helyi vállalkozás térkép árak, önkormányzati turisztikai térkép, HelloLocal csomagok';

UPDATE "UiMessage"
SET "value" = 'Érdekel egy helyi térkép és gyűjtőoldal?'
WHERE "lang" = 'hu' AND "key" = 'public.overview.demo.title'
  AND "value" IS DISTINCT FROM 'Érdekel egy helyi térkép és gyűjtőoldal?';

UPDATE "UiMessage"
SET "value" = 'A településeteknek szeretnétek saját, közös térképet és gyűjtőoldalt — vagy inkább a boltodat, műhelyedet, szolgáltatásodat tennéd fel egyre? Írd meg nyugodtan pár szóban; visszahívunk, és élőben megmutatjuk.'
WHERE "lang" = 'hu' AND "key" = 'public.overview.demo.lead'
  AND "value" IS DISTINCT FROM 'A településeteknek szeretnétek saját, közös térképet és gyűjtőoldalt — vagy inkább a boltodat, műhelyedet, szolgáltatásodat tennéd fel egyre? Írd meg nyugodtan pár szóban; visszahívunk, és élőben megmutatjuk.';

UPDATE "UiMessage"
SET "value" = 'For producers, makers, service providers, manufacturers, local businesses and councils'
WHERE "lang" = 'en' AND "key" = 'public.overview.eyebrow'
  AND "value" IS DISTINCT FROM 'For producers, makers, service providers, manufacturers, local businesses and councils';

UPDATE "UiMessage"
SET "value" = 'Tourism map and listing hub'
WHERE "lang" = 'en' AND "key" = 'public.overview.title'
  AND "value" IS DISTINCT FROM 'Tourism map and listing hub';

UPDATE "UiMessage"
SET "value" = 'For producers, makers, service providers, manufacturers, local businesses and councils. Not only a tourism map: a shared listing hub for the local offer. Visitors open it on their phone, filter, and go. You pass on a single link — on the website, in the newsletter, or in your campaigns.'
WHERE "lang" = 'en' AND "key" = 'public.overview.lead'
  AND "value" IS DISTINCT FROM 'For producers, makers, service providers, manufacturers, local businesses and councils. Not only a tourism map: a shared listing hub for the local offer. Visitors open it on their phone, filter, and go. You pass on a single link — on the website, in the newsletter, or in your campaigns.';

UPDATE "UiMessage"
SET "value" = 'HelloLocal is a browser-based local tourism map and listing hub. It brings a region’s sights, services, hospitality, institutions, special places and events onto one screen. No app to install, no account to browse, no hopping between websites — guests start where they already are: on their phone.'
WHERE "lang" = 'en' AND "key" = 'public.overview.introP1'
  AND "value" IS DISTINCT FROM 'HelloLocal is a browser-based local tourism map and listing hub. It brings a region’s sights, services, hospitality, institutions, special places and events onto one screen. No app to install, no account to browse, no hopping between websites — guests start where they already are: on their phone.';

UPDATE "UiMessage"
SET "value" = 'A region is more than its famous landmarks. Family cellars, craft workshops, tucked-away restaurants, local producers and everyday institutions deserve a shared map and listing hub. Place owners write their own pages; the council or tourist office passes everything on with a single link.'
WHERE "lang" = 'en' AND "key" = 'public.overview.introP2'
  AND "value" IS DISTINCT FROM 'A region is more than its famous landmarks. Family cellars, craft workshops, tucked-away restaurants, local producers and everyday institutions deserve a shared map and listing hub. Place owners write their own pages; the council or tourist office passes everything on with a single link.';

UPDATE "UiMessage"
SET "value" = 'Why is this not just another map?'
WHERE "lang" = 'en' AND "key" = 'public.overview.differenceKicker'
  AND "value" IS DISTINCT FROM 'Why is this not just another map?';

UPDATE "UiMessage"
SET "value" = 'Google Maps lists everything in the world. HelloLocal is a tourism map and listing hub: it gathers what visitors actually look for in your area — the local offer, fresh events, in the words of the people who run them — on one link you pass on.'
WHERE "lang" = 'en' AND "key" = 'public.overview.differenceLead'
  AND "value" IS DISTINCT FROM 'Google Maps lists everything in the world. HelloLocal is a tourism map and listing hub: it gathers what visitors actually look for in your area — the local offer, fresh events, in the words of the people who run them — on one link you pass on.';

UPDATE "UiMessage"
SET "value" = 'Several settlements can share one system, each with its own audience and programme. Smaller towns do not have to build a full tourism map and listing hub alone — and can still show up with their own face.'
WHERE "lang" = 'en' AND "key" = 'public.overview.difference.region.text'
  AND "value" IS DISTINCT FROM 'Several settlements can share one system, each with its own audience and programme. Smaller towns do not have to build a full tourism map and listing hub alone — and can still show up with their own face.';

UPDATE "UiMessage"
SET "value" = 'Tourism map and hub for producers, makers and councils | HelloLocal'
WHERE "lang" = 'en' AND "key" = 'public.overview.seoTitle'
  AND "value" IS DISTINCT FROM 'Tourism map and hub for producers, makers and councils | HelloLocal';

UPDATE "UiMessage"
SET "value" = 'A tourism map and listing hub for producers, makers, service providers, manufacturers, local businesses and councils. Sights and events on one browser map and hub — no app.'
WHERE "lang" = 'en' AND "key" = 'public.overview.seoDescription'
  AND "value" IS DISTINCT FROM 'A tourism map and listing hub for producers, makers, service providers, manufacturers, local businesses and councils. Sights and events on one browser map and hub — no app.';

UPDATE "UiMessage"
SET "value" = 'tourism map and listing hub, listing hub, local listing hub, tourism map for local businesses, tourism map, local business map, digital tourism map, interactive tourism map, local events map, municipal tourism, tourist office, regional tourism map, multilingual tourism map, local producer, craft map, HelloLocal'
WHERE "lang" = 'en' AND "key" = 'public.overview.keywords'
  AND "value" IS DISTINCT FROM 'tourism map and listing hub, listing hub, local listing hub, tourism map for local businesses, tourism map, local business map, digital tourism map, interactive tourism map, local events map, municipal tourism, tourist office, regional tourism map, multilingual tourism map, local producer, craft map, HelloLocal';

UPDATE "UiMessage"
SET "value" = 'map and listing hub for places and events'
WHERE "lang" = 'en' AND "key" = 'public.overview.statsMap'
  AND "value" IS DISTINCT FROM 'map and listing hub for places and events';

UPDATE "UiMessage"
SET "value" = 'Opening hours, what’s on today, and the place that isn’t on the main square. One map and listing hub, in the guest’s language — no registration needed.'
WHERE "lang" = 'en' AND "key" = 'public.overview.featuresLead'
  AND "value" IS DISTINCT FROM 'Opening hours, what’s on today, and the place that isn’t on the main square. One map and listing hub, in the guest’s language — no registration needed.';

UPDATE "UiMessage"
SET "value" = 'One map and hub — places, partners, businesses'
WHERE "lang" = 'en' AND "key" = 'public.overview.storiesTitle'
  AND "value" IS DISTINCT FROM 'One map and hub — places, partners, businesses';

UPDATE "UiMessage"
SET "value" = 'Guests explore. Businesses and local institutions look after their own pages. Councils and tourist offices present the whole offer with a single link — map and listing hub — and can launch a themed page for a campaign when they need one.'
WHERE "lang" = 'en' AND "key" = 'public.overview.storiesLead'
  AND "value" IS DISTINCT FROM 'Guests explore. Businesses and local institutions look after their own pages. Councils and tourist offices present the whole offer with a single link — map and listing hub — and can launch a themed page for a campaign when they need one.';

UPDATE "UiMessage"
SET "value" = 'Show your region on one map and listing hub.'
WHERE "lang" = 'en' AND "key" = 'public.overview.closingTitle'
  AND "value" IS DISTINCT FROM 'Show your region on one map and listing hub.';

UPDATE "UiMessage"
SET "value" = 'Open the live example and picture your own places on those pins: the workshop, the cellar, the service, the school, or the whole area. If you like it, request a demo — we’ll show it on your settlements.'
WHERE "lang" = 'en' AND "key" = 'public.overview.closingText'
  AND "value" IS DISTINCT FROM 'Open the live example and picture your own places on those pins: the workshop, the cellar, the service, the school, or the whole area. If you like it, request a demo — we’ll show it on your settlements.';

UPDATE "UiMessage"
SET "value" = 'Google Maps shows the world. HelloLocal shows your region: a tourism map and listing hub with local places, their own introductions, fresh events, institutions, optional own domain — and one link you can put in your materials. Not an advertising marketplace, and you don’t push a new app onto guests.'
WHERE "lang" = 'en' AND "key" = 'public.overview.faq.maps.a'
  AND "value" IS DISTINCT FROM 'Google Maps shows the world. HelloLocal shows your region: a tourism map and listing hub with local places, their own introductions, fresh events, institutions, optional own domain — and one link you can put in your materials. Not an advertising marketplace, and you don’t push a new app onto guests.';

UPDATE "UiMessage"
SET "value" = 'Pick a size for the map and listing hub — the town package is a custom quote.'
WHERE "lang" = 'en' AND "key" = 'public.overview.plansLead'
  AND "value" IS DISTINCT FROM 'Pick a size for the map and listing hub — the town package is a custom quote.';

UPDATE "UiMessage"
SET "value" = 'Tourism map and listing hub plans | HelloLocal'
WHERE "lang" = 'en' AND "key" = 'public.overview.plansSeoTitle'
  AND "value" IS DISTINCT FROM 'Tourism map and listing hub plans | HelloLocal';

UPDATE "UiMessage"
SET "value" = 'Plans for a tourism map and listing hub for producers, makers and councils. Trial, business and municipal presence on one browser surface.'
WHERE "lang" = 'en' AND "key" = 'public.overview.plansSeoDescription'
  AND "value" IS DISTINCT FROM 'Plans for a tourism map and listing hub for producers, makers and councils. Trial, business and municipal presence on one browser surface.';

UPDATE "UiMessage"
SET "value" = 'tourism map and listing hub plans, listing hub plans, tourism map plans, tourism map for local businesses, local business map pricing, municipal tourism map, HelloLocal plans'
WHERE "lang" = 'en' AND "key" = 'public.overview.plansKeywords'
  AND "value" IS DISTINCT FROM 'tourism map and listing hub plans, listing hub plans, tourism map plans, tourism map for local businesses, local business map pricing, municipal tourism map, HelloLocal plans';

UPDATE "UiMessage"
SET "value" = 'Curious about a local map and listing hub?'
WHERE "lang" = 'en' AND "key" = 'public.overview.demo.title'
  AND "value" IS DISTINCT FROM 'Curious about a local map and listing hub?';

UPDATE "UiMessage"
SET "value" = 'Would you like a shared map and listing hub for your town — or to put your shop, workshop or service on one? A few words is enough; we’ll call you back and walk through it live.'
WHERE "lang" = 'en' AND "key" = 'public.overview.demo.lead'
  AND "value" IS DISTINCT FROM 'Would you like a shared map and listing hub for your town — or to put your shop, workshop or service on one? A few words is enough; we’ll call you back and walk through it live.';

UPDATE "UiMessage"
SET "value" = 'Für Erzeuger, Handwerker, Dienstleister, Manufakturen, lokale Betriebe und Gemeinden'
WHERE "lang" = 'de' AND "key" = 'public.overview.eyebrow'
  AND "value" IS DISTINCT FROM 'Für Erzeuger, Handwerker, Dienstleister, Manufakturen, lokale Betriebe und Gemeinden';

UPDATE "UiMessage"
SET "value" = 'Tourismuskarte und Sammelseite'
WHERE "lang" = 'de' AND "key" = 'public.overview.title'
  AND "value" IS DISTINCT FROM 'Tourismuskarte und Sammelseite';

UPDATE "UiMessage"
SET "value" = 'Für Erzeuger, Handwerker, Dienstleister, Manufakturen, lokale Betriebe und Gemeinden. Nicht nur Tourismuskarte: gemeinsame Sammelseite für das lokale Angebot. Gäste öffnen sie am Handy, filtern und gehen los. Ihr gebt einen einzigen Link weiter — auf der Website, im Newsletter oder in euren Kampagnen.'
WHERE "lang" = 'de' AND "key" = 'public.overview.lead'
  AND "value" IS DISTINCT FROM 'Für Erzeuger, Handwerker, Dienstleister, Manufakturen, lokale Betriebe und Gemeinden. Nicht nur Tourismuskarte: gemeinsame Sammelseite für das lokale Angebot. Gäste öffnen sie am Handy, filtern und gehen los. Ihr gebt einen einzigen Link weiter — auf der Website, im Newsletter oder in euren Kampagnen.';

UPDATE "UiMessage"
SET "value" = 'HelloLocal ist eine lokale Tourismuskarte und Sammelseite im Browser. Sie versammelt Sehenswürdigkeiten, Dienstleistungen, Gastronomie, Einrichtungen, besondere Orte und Veranstaltungen einer Region auf einer Oberfläche. Keine App, keine Anmeldung zum Stöbern, kein Hin- und Herspringen zwischen Websites — Gäste starten dort, wo sie schon sind: am Handy.'
WHERE "lang" = 'de' AND "key" = 'public.overview.introP1'
  AND "value" IS DISTINCT FROM 'HelloLocal ist eine lokale Tourismuskarte und Sammelseite im Browser. Sie versammelt Sehenswürdigkeiten, Dienstleistungen, Gastronomie, Einrichtungen, besondere Orte und Veranstaltungen einer Region auf einer Oberfläche. Keine App, keine Anmeldung zum Stöbern, kein Hin- und Herspringen zwischen Websites — Gäste starten dort, wo sie schon sind: am Handy.';

UPDATE "UiMessage"
SET "value" = 'Eine Region ist mehr als ihre bekannten Highlights. Familienkeller, Handwerksstätten, versteckte Restaurants, lokale Erzeuger und alltägliche Einrichtungen verdienen eine gemeinsame Karte und Sammelseite. Wer den Ort führt, schreibt die eigene Seite; Gemeinde oder Tourismusbüro gibt alles mit einem Link weiter.'
WHERE "lang" = 'de' AND "key" = 'public.overview.introP2'
  AND "value" IS DISTINCT FROM 'Eine Region ist mehr als ihre bekannten Highlights. Familienkeller, Handwerksstätten, versteckte Restaurants, lokale Erzeuger und alltägliche Einrichtungen verdienen eine gemeinsame Karte und Sammelseite. Wer den Ort führt, schreibt die eigene Seite; Gemeinde oder Tourismusbüro gibt alles mit einem Link weiter.';

UPDATE "UiMessage"
SET "value" = 'Warum ist das keine gewöhnliche Karte?'
WHERE "lang" = 'de' AND "key" = 'public.overview.differenceKicker'
  AND "value" IS DISTINCT FROM 'Warum ist das keine gewöhnliche Karte?';

UPDATE "UiMessage"
SET "value" = 'Google Maps listet alles auf der Welt. HelloLocal ist Tourismuskarte und Sammelseite: sie sammelt, was Gäste bei euch wirklich suchen — das lokale Angebot, frische Termine, mit den Worten der Betreiber — auf einem Link, den ihr weitergebt.'
WHERE "lang" = 'de' AND "key" = 'public.overview.differenceLead'
  AND "value" IS DISTINCT FROM 'Google Maps listet alles auf der Welt. HelloLocal ist Tourismuskarte und Sammelseite: sie sammelt, was Gäste bei euch wirklich suchen — das lokale Angebot, frische Termine, mit den Worten der Betreiber — auf einem Link, den ihr weitergebt.';

UPDATE "UiMessage"
SET "value" = 'Mehrere Gemeinden teilen ein System, jede mit eigenem Publikum und Programm. Kleinere Orte müssen keine komplette Tourismuskarte und Sammelseite allein aufbauen — und können trotzdem mit eigenem Gesicht erscheinen.'
WHERE "lang" = 'de' AND "key" = 'public.overview.difference.region.text'
  AND "value" IS DISTINCT FROM 'Mehrere Gemeinden teilen ein System, jede mit eigenem Publikum und Programm. Kleinere Orte müssen keine komplette Tourismuskarte und Sammelseite allein aufbauen — und können trotzdem mit eigenem Gesicht erscheinen.';

UPDATE "UiMessage"
SET "value" = 'Tourismuskarte und Sammelseite für Erzeuger, Handwerker und Gemeinden | HelloLocal'
WHERE "lang" = 'de' AND "key" = 'public.overview.seoTitle'
  AND "value" IS DISTINCT FROM 'Tourismuskarte und Sammelseite für Erzeuger, Handwerker und Gemeinden | HelloLocal';

UPDATE "UiMessage"
SET "value" = 'Tourismuskarte und Sammelseite für Erzeuger, Handwerker, Dienstleister, Manufakturen, lokale Betriebe und Gemeinden. Sehenswürdigkeiten und Termine auf einer Browser-Karte und Sammelseite — ohne App.'
WHERE "lang" = 'de' AND "key" = 'public.overview.seoDescription'
  AND "value" IS DISTINCT FROM 'Tourismuskarte und Sammelseite für Erzeuger, Handwerker, Dienstleister, Manufakturen, lokale Betriebe und Gemeinden. Sehenswürdigkeiten und Termine auf einer Browser-Karte und Sammelseite — ohne App.';

UPDATE "UiMessage"
SET "value" = 'Tourismuskarte und Sammelseite, Sammelseite, lokale Sammelseite, Tourismuskarte für lokale Betriebe, Tourismuskarte, lokale Betriebe Karte, digitale Tourismuskarte, interaktive Tourismuskarte, lokale Veranstaltungen, kommunaler Tourismus, Tourismusbüro, Regionalkarte, mehrsprachige Tourismuskarte, lokaler Erzeuger, Handwerk Karte, HelloLocal'
WHERE "lang" = 'de' AND "key" = 'public.overview.keywords'
  AND "value" IS DISTINCT FROM 'Tourismuskarte und Sammelseite, Sammelseite, lokale Sammelseite, Tourismuskarte für lokale Betriebe, Tourismuskarte, lokale Betriebe Karte, digitale Tourismuskarte, interaktive Tourismuskarte, lokale Veranstaltungen, kommunaler Tourismus, Tourismusbüro, Regionalkarte, mehrsprachige Tourismuskarte, lokaler Erzeuger, Handwerk Karte, HelloLocal';

UPDATE "UiMessage"
SET "value" = 'Karte und Sammelseite für Orte und Termine'
WHERE "lang" = 'de' AND "key" = 'public.overview.statsMap'
  AND "value" IS DISTINCT FROM 'Karte und Sammelseite für Orte und Termine';

UPDATE "UiMessage"
SET "value" = 'Öffnungszeiten, heutige Termine und der Ort, der nicht am Hauptplatz liegt. Eine Karte und Sammelseite, in der Sprache des Gastes — ohne Anmeldung.'
WHERE "lang" = 'de' AND "key" = 'public.overview.featuresLead'
  AND "value" IS DISTINCT FROM 'Öffnungszeiten, heutige Termine und der Ort, der nicht am Hauptplatz liegt. Eine Karte und Sammelseite, in der Sprache des Gastes — ohne Anmeldung.';

UPDATE "UiMessage"
SET "value" = 'Eine Karte und Sammelseite — Orte, Partner, Betriebe'
WHERE "lang" = 'de' AND "key" = 'public.overview.storiesTitle'
  AND "value" IS DISTINCT FROM 'Eine Karte und Sammelseite — Orte, Partner, Betriebe';

UPDATE "UiMessage"
SET "value" = 'Gäste entdecken. Betriebe und lokale Einrichtungen pflegen ihre Seiten. Gemeinden und Tourismusbüros zeigen das Ganze mit einem einzigen Link — Karte und Sammelseite — und können bei Bedarf eine thematische Seite für die Kampagne starten.'
WHERE "lang" = 'de' AND "key" = 'public.overview.storiesLead'
  AND "value" IS DISTINCT FROM 'Gäste entdecken. Betriebe und lokale Einrichtungen pflegen ihre Seiten. Gemeinden und Tourismusbüros zeigen das Ganze mit einem einzigen Link — Karte und Sammelseite — und können bei Bedarf eine thematische Seite für die Kampagne starten.';

UPDATE "UiMessage"
SET "value" = 'Zeigt eure Region auf einer Karte und Sammelseite.'
WHERE "lang" = 'de' AND "key" = 'public.overview.closingTitle'
  AND "value" IS DISTINCT FROM 'Zeigt eure Region auf einer Karte und Sammelseite.';

UPDATE "UiMessage"
SET "value" = 'Öffnet das Live-Beispiel und stellt euch eure Orte an diesen Punkten vor: Werkstatt, Keller, Dienst, Schule oder die ganze Gegend. Wenn es passt, fragt eine Demo an — wir zeigen es an euren Orten.'
WHERE "lang" = 'de' AND "key" = 'public.overview.closingText'
  AND "value" IS DISTINCT FROM 'Öffnet das Live-Beispiel und stellt euch eure Orte an diesen Punkten vor: Werkstatt, Keller, Dienst, Schule oder die ganze Gegend. Wenn es passt, fragt eine Demo an — wir zeigen es an euren Orten.';

UPDATE "UiMessage"
SET "value" = 'Google Maps zeigt die Welt. HelloLocal zeigt eure Region: Tourismuskarte und Sammelseite mit lokalen Orten, eigener Vorstellung, aktuellen Terminen, Einrichtungen, optional eigener Domain — und einem Link für eure Kommunikation. Kein Werbemarktplatz, und keine neue App für Gäste.'
WHERE "lang" = 'de' AND "key" = 'public.overview.faq.maps.a'
  AND "value" IS DISTINCT FROM 'Google Maps zeigt die Welt. HelloLocal zeigt eure Region: Tourismuskarte und Sammelseite mit lokalen Orten, eigener Vorstellung, aktuellen Terminen, Einrichtungen, optional eigener Domain — und einem Link für eure Kommunikation. Kein Werbemarktplatz, und keine neue App für Gäste.';

UPDATE "UiMessage"
SET "value" = 'Wählt die Größe für Karte und Sammelseite — das Gemeindepaket ist ein individuelles Angebot.'
WHERE "lang" = 'de' AND "key" = 'public.overview.plansLead'
  AND "value" IS DISTINCT FROM 'Wählt die Größe für Karte und Sammelseite — das Gemeindepaket ist ein individuelles Angebot.';

UPDATE "UiMessage"
SET "value" = 'Tourismuskarte- und Sammelseiten-Pakete | HelloLocal'
WHERE "lang" = 'de' AND "key" = 'public.overview.plansSeoTitle'
  AND "value" IS DISTINCT FROM 'Tourismuskarte- und Sammelseiten-Pakete | HelloLocal';

UPDATE "UiMessage"
SET "value" = 'Pakete für Tourismuskarte und Sammelseite für Erzeuger, Handwerker und Gemeinden. Test, Betrieb und Gemeinde-Auftritt auf einer Browser-Oberfläche.'
WHERE "lang" = 'de' AND "key" = 'public.overview.plansSeoDescription'
  AND "value" IS DISTINCT FROM 'Pakete für Tourismuskarte und Sammelseite für Erzeuger, Handwerker und Gemeinden. Test, Betrieb und Gemeinde-Auftritt auf einer Browser-Oberfläche.';

UPDATE "UiMessage"
SET "value" = 'Tourismuskarte und Sammelseite Pakete, Sammelseite Pakete, Tourismuskarte Pakete, Tourismuskarte für lokale Betriebe, lokale Betriebe Karte Preise, kommunale Tourismuskarte, HelloLocal Pakete'
WHERE "lang" = 'de' AND "key" = 'public.overview.plansKeywords'
  AND "value" IS DISTINCT FROM 'Tourismuskarte und Sammelseite Pakete, Sammelseite Pakete, Tourismuskarte Pakete, Tourismuskarte für lokale Betriebe, lokale Betriebe Karte Preise, kommunale Tourismuskarte, HelloLocal Pakete';

UPDATE "UiMessage"
SET "value" = 'Interessiert euch eine lokale Karte und Sammelseite?'
WHERE "lang" = 'de' AND "key" = 'public.overview.demo.title'
  AND "value" IS DISTINCT FROM 'Interessiert euch eine lokale Karte und Sammelseite?';

UPDATE "UiMessage"
SET "value" = 'Wollt ihr eine gemeinsame Karte und Sammelseite für euren Ort — oder eher Laden, Werkstatt oder Angebot darauf setzen? Schreib ruhig ein paar Worte; wir rufen zurück und zeigen es live.'
WHERE "lang" = 'de' AND "key" = 'public.overview.demo.lead'
  AND "value" IS DISTINCT FROM 'Wollt ihr eine gemeinsame Karte und Sammelseite für euren Ort — oder eher Laden, Werkstatt oder Angebot darauf setzen? Schreib ruhig ein paar Worte; wir rufen zurück und zeigen es live.';
