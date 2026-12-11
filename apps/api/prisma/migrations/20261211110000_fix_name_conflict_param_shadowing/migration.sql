-- Fix parameter shadowing: unqualified `name` inside the EXISTS subquery
-- resolved to tr.name, so every new town/region looked like a duplicate
-- whenever another row already existed in the same country.
DROP FUNCTION IF EXISTS public.town_name_conflict(text, text);
DROP FUNCTION IF EXISTS public.region_name_conflict(text, text);

CREATE FUNCTION public.town_name_conflict(town_id text, candidate_name text)
RETURNS boolean
LANGUAGE sql
STABLE
AS $$
  SELECT public.normalized_place_name(candidate_name) <> '' AND EXISTS (
    SELECT 1
    FROM "TownTranslation" tr
    JOIN "Town" other ON other.id = tr."townId"
    JOIN "Town" mine ON mine.id = town_id
    LEFT JOIN "Site" other_site ON other_site.id = other."siteId"
    LEFT JOIN "Site" my_site ON my_site.id = mine."siteId"
    WHERE tr."townId" <> town_id
      AND public.normalized_place_name(tr.name) = public.normalized_place_name(candidate_name)
      AND (
        (mine."siteId" IS NULL AND other."siteId" IS NULL)
        OR (my_site."countryId" IS NOT NULL AND other_site."countryId" = my_site."countryId")
      )
  );
$$;

CREATE FUNCTION public.region_name_conflict(site_id text, candidate_name text)
RETURNS boolean
LANGUAGE sql
STABLE
AS $$
  SELECT public.normalized_place_name(candidate_name) <> '' AND EXISTS (
    SELECT 1
    FROM "SiteTranslation" tr
    JOIN "Site" other ON other.id = tr."siteId"
    JOIN "Site" mine ON mine.id = site_id
    WHERE other.id <> site_id
      AND other."countryId" = mine."countryId"
      AND public.normalized_place_name(tr.name) = public.normalized_place_name(candidate_name)
  );
$$;
