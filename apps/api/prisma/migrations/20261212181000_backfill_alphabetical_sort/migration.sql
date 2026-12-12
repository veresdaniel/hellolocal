-- One-time: set sortOrder/order from alphabetical display names.
-- Drag-and-drop remains the later override (updates these columns).

-- Prefer Hungarian translation, else any translation, else a stable fallback.

-- Site
WITH ranked AS (
  SELECT s.id,
    (ROW_NUMBER() OVER (
      ORDER BY lower(COALESCE(
        (SELECT st.name FROM "SiteTranslation" st WHERE st."siteId" = s.id AND st.lang = 'hu' LIMIT 1),
        (SELECT st.name FROM "SiteTranslation" st WHERE st."siteId" = s.id ORDER BY st.lang ASC LIMIT 1),
        s.slug
      )) COLLATE "C",
      s.id
    ) - 1)::int AS rn
  FROM "Site" s
)
UPDATE "Site" AS s SET "sortOrder" = ranked.rn FROM ranked WHERE s.id = ranked.id;

-- Town (per region; standalone null siteId together).
-- Town has no slug column (public slugs live in Slug); fall back to id.
WITH ranked AS (
  SELECT t.id,
    (ROW_NUMBER() OVER (
      PARTITION BY t."siteId"
      ORDER BY lower(COALESCE(
        (SELECT tt.name FROM "TownTranslation" tt WHERE tt."townId" = t.id AND tt.lang = 'hu' LIMIT 1),
        (SELECT tt.name FROM "TownTranslation" tt WHERE tt."townId" = t.id ORDER BY tt.lang ASC LIMIT 1),
        t.id
      )) COLLATE "C",
      t.id
    ) - 1)::int AS rn
  FROM "Town" t
)
UPDATE "Town" AS t SET "sortOrder" = ranked.rn FROM ranked WHERE t.id = ranked.id;

-- Category (per scope + parent)
WITH ranked AS (
  SELECT c.id,
    (ROW_NUMBER() OVER (
      PARTITION BY c."siteId", c."parentId"
      ORDER BY lower(COALESCE(
        (SELECT ct.name FROM "CategoryTranslation" ct WHERE ct."categoryId" = c.id AND ct.lang = 'hu' LIMIT 1),
        (SELECT ct.name FROM "CategoryTranslation" ct WHERE ct."categoryId" = c.id ORDER BY ct.lang ASC LIMIT 1),
        c.id
      )) COLLATE "C",
      c.id
    ) - 1)::int AS rn
  FROM "Category" c
)
UPDATE "Category" AS c SET "order" = ranked.rn FROM ranked WHERE c.id = ranked.id;

-- Tag (per scope; globals siteId null)
WITH ranked AS (
  SELECT g.id,
    (ROW_NUMBER() OVER (
      PARTITION BY g."siteId"
      ORDER BY lower(COALESCE(
        (SELECT tt.name FROM "TagTranslation" tt WHERE tt."tagId" = g.id AND tt.lang = 'hu' LIMIT 1),
        (SELECT tt.name FROM "TagTranslation" tt WHERE tt."tagId" = g.id ORDER BY tt.lang ASC LIMIT 1),
        g.id
      )) COLLATE "C",
      g.id
    ) - 1)::int AS rn
  FROM "Tag" g
)
UPDATE "Tag" AS g SET "sortOrder" = ranked.rn FROM ranked WHERE g.id = ranked.id;

-- PriceBand
WITH ranked AS (
  SELECT p.id,
    (ROW_NUMBER() OVER (
      PARTITION BY p."siteId"
      ORDER BY lower(COALESCE(
        (SELECT pt.name FROM "PriceBandTranslation" pt WHERE pt."priceBandId" = p.id AND pt.lang = 'hu' LIMIT 1),
        (SELECT pt.name FROM "PriceBandTranslation" pt WHERE pt."priceBandId" = p.id ORDER BY pt.lang ASC LIMIT 1),
        p.id
      )) COLLATE "C",
      p.id
    ) - 1)::int AS rn
  FROM "PriceBand" p
)
UPDATE "PriceBand" AS p SET "sortOrder" = ranked.rn FROM ranked WHERE p.id = ranked.id;

-- Place (per region). Place has no slug column; fall back to id.
WITH ranked AS (
  SELECT p.id,
    (ROW_NUMBER() OVER (
      PARTITION BY p."siteId"
      ORDER BY lower(COALESCE(
        (SELECT pt.name FROM "PlaceTranslation" pt WHERE pt."placeId" = p.id AND pt.lang = 'hu' LIMIT 1),
        (SELECT pt.name FROM "PlaceTranslation" pt WHERE pt."placeId" = p.id ORDER BY pt.lang ASC LIMIT 1),
        p.id
      )) COLLATE "C",
      p.id
    ) - 1)::int AS rn
  FROM "Place" p
)
UPDATE "Place" AS p SET "sortOrder" = ranked.rn FROM ranked WHERE p.id = ranked.id;

-- Product (per place)
WITH ranked AS (
  SELECT p.id,
    (ROW_NUMBER() OVER (
      PARTITION BY p."placeId"
      ORDER BY lower(COALESCE(
        (SELECT pt.name FROM "ProductTranslation" pt WHERE pt."productId" = p.id AND pt.lang = 'hu' LIMIT 1),
        (SELECT pt.name FROM "ProductTranslation" pt WHERE pt."productId" = p.id ORDER BY pt.lang ASC LIMIT 1),
        p.id
      )) COLLATE "C",
      p.id
    ) - 1)::int AS rn
  FROM "Product" p
)
UPDATE "Product" AS p SET "sortOrder" = ranked.rn FROM ranked WHERE p.id = ranked.id;

-- LegalPage (per region; by key then title)
WITH ranked AS (
  SELECT l.id,
    (ROW_NUMBER() OVER (
      PARTITION BY l."siteId"
      ORDER BY lower(COALESCE(
        (SELECT lt.title FROM "LegalPageTranslation" lt WHERE lt."legalPageId" = l.id AND lt.lang = 'hu' LIMIT 1),
        (SELECT lt.title FROM "LegalPageTranslation" lt WHERE lt."legalPageId" = l.id ORDER BY lt.lang ASC LIMIT 1),
        l.key
      )) COLLATE "C",
      l.id
    ) - 1)::int AS rn
  FROM "LegalPage" l
)
UPDATE "LegalPage" AS l SET "sortOrder" = ranked.rn FROM ranked WHERE l.id = ranked.id;

-- StaticPage (per region)
WITH ranked AS (
  SELECT s.id,
    (ROW_NUMBER() OVER (
      PARTITION BY s."siteId"
      ORDER BY lower(COALESCE(
        (SELECT st.title FROM "StaticPageTranslation" st WHERE st."staticPageId" = s.id AND st.lang = 'hu' LIMIT 1),
        (SELECT st.title FROM "StaticPageTranslation" st WHERE st."staticPageId" = s.id ORDER BY st.lang ASC LIMIT 1),
        s.category
      )) COLLATE "C",
      s.id
    ) - 1)::int AS rn
  FROM "StaticPage" s
)
UPDATE "StaticPage" AS s SET "sortOrder" = ranked.rn FROM ranked WHERE s.id = ranked.id;

-- Event (per region). Event has no slug column; fall back to id.
WITH ranked AS (
  SELECT e.id,
    (ROW_NUMBER() OVER (
      PARTITION BY e."siteId"
      ORDER BY lower(COALESCE(
        (SELECT et.title FROM "EventTranslation" et WHERE et."eventId" = e.id AND et.lang = 'hu' LIMIT 1),
        (SELECT et.title FROM "EventTranslation" et WHERE et."eventId" = e.id ORDER BY et.lang ASC LIMIT 1),
        e.id
      )) COLLATE "C",
      e.id
    ) - 1)::int AS rn
  FROM "Event" e
)
UPDATE "Event" AS e SET "sortOrder" = ranked.rn FROM ranked WHERE e.id = ranked.id;

-- Gallery (per place)
WITH ranked AS (
  SELECT g.id,
    (ROW_NUMBER() OVER (
      PARTITION BY g."placeId"
      ORDER BY lower(COALESCE(g.name, g.id)) COLLATE "C",
      g.id
    ) - 1)::int AS rn
  FROM "Gallery" g
)
UPDATE "Gallery" AS g SET "sortOrder" = ranked.rn FROM ranked WHERE g.id = ranked.id;

-- Collection
WITH ranked AS (
  SELECT c.id,
    (ROW_NUMBER() OVER (
      ORDER BY lower(COALESCE(
        (SELECT ct.title FROM "CollectionTranslation" ct WHERE ct."collectionId" = c.id AND ct.lang = 'hu' LIMIT 1),
        (SELECT ct.title FROM "CollectionTranslation" ct WHERE ct."collectionId" = c.id ORDER BY ct.lang ASC LIMIT 1),
        c.slug
      )) COLLATE "C",
      c.id
    ) - 1)::int AS rn
  FROM "Collection" c
)
UPDATE "Collection" AS c SET "order" = ranked.rn FROM ranked WHERE c.id = ranked.id;

-- CollectionItem (per collection; place/event display name)
WITH ranked AS (
  SELECT ci.id,
    (ROW_NUMBER() OVER (
      PARTITION BY ci."collectionId"
      ORDER BY lower(COALESCE(
        (SELECT pt.name FROM "PlaceTranslation" pt WHERE pt."placeId" = ci."placeId" AND pt.lang = 'hu' LIMIT 1),
        (SELECT pt.name FROM "PlaceTranslation" pt WHERE pt."placeId" = ci."placeId" ORDER BY pt.lang ASC LIMIT 1),
        (SELECT et.title FROM "EventTranslation" et WHERE et."eventId" = ci."eventId" AND et.lang = 'hu' LIMIT 1),
        (SELECT et.title FROM "EventTranslation" et WHERE et."eventId" = ci."eventId" ORDER BY et.lang ASC LIMIT 1),
        ci.id
      )) COLLATE "C",
      ci.id
    ) - 1)::int AS rn
  FROM "CollectionItem" ci
)
UPDATE "CollectionItem" AS ci SET "order" = ranked.rn FROM ranked WHERE ci.id = ranked.id;

-- PlatformGuide
WITH ranked AS (
  SELECT g.id,
    (ROW_NUMBER() OVER (
      ORDER BY lower(COALESCE(
        (SELECT gt.title FROM "PlatformGuideTranslation" gt WHERE gt."guideId" = g.id AND gt.lang = 'hu' LIMIT 1),
        (SELECT gt.title FROM "PlatformGuideTranslation" gt WHERE gt."guideId" = g.id ORDER BY gt.lang ASC LIMIT 1),
        g.slug
      )) COLLATE "C",
      g.id
    ) - 1)::int AS rn
  FROM "PlatformGuide" g
)
UPDATE "PlatformGuide" AS g SET "sortOrder" = ranked.rn FROM ranked WHERE g.id = ranked.id;

-- PlaceFloorplan (per place)
WITH ranked AS (
  SELECT f.id,
    (ROW_NUMBER() OVER (
      PARTITION BY f."placeId"
      ORDER BY lower(COALESCE(f.title, f.id)) COLLATE "C",
      f.id
    ) - 1)::int AS rn
  FROM "PlaceFloorplan" f
)
UPDATE "PlaceFloorplan" AS f SET "sortOrder" = ranked.rn FROM ranked WHERE f.id = ranked.id;

-- FloorplanPin (per floorplan; label if present)
WITH ranked AS (
  SELECT p.id,
    (ROW_NUMBER() OVER (
      PARTITION BY p."floorplanId"
      ORDER BY lower(COALESCE(p.label, p.id)) COLLATE "C",
      p.id
    ) - 1)::int AS rn
  FROM "FloorplanPin" p
)
UPDATE "FloorplanPin" AS p SET "sortOrder" = ranked.rn FROM ranked WHERE p.id = ranked.id;

-- UiLanguage (by code; code is the PK)
WITH ranked AS (
  SELECT l.code,
    (ROW_NUMBER() OVER (
      ORDER BY lower(l.code) COLLATE "C"
    ) - 1)::int AS rn
  FROM "UiLanguage" l
)
UPDATE "UiLanguage" AS l SET "sortOrder" = ranked.rn FROM ranked WHERE l.code = ranked.code;
