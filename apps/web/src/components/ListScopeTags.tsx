import { scopedListHref, townExploreHref } from "../app/urls";

/**
 * Town and category pills on a list card.
 * Town opens that settlement's list. Category opens the current scope
 * (region, or the town when the list is already a town) filtered to that category.
 * `section` keeps event and service lists on their own filtered page.
 */
export function ListScopeTags({
  lang,
  siteKey,
  townLabel,
  townSlug,
  showTownTag,
  listTownSlug,
  categoryLabel,
  section,
}: {
  lang: string;
  siteKey: string;
  townLabel?: string | null;
  townSlug?: string | null;
  showTownTag?: boolean;
  /** Town the current list is scoped to. Category stays inside it. */
  listTownSlug?: string | null;
  categoryLabel?: string | null;
  section?: "events" | "services" | "places" | null;
}) {
  const townHref =
    townSlug && siteKey ? townExploreHref(lang, siteKey, townSlug) : "";
  const categoryHref =
    categoryLabel && siteKey
      ? scopedListHref({
          lang,
          siteKey,
          townSlug: listTownSlug || undefined,
          category: categoryLabel,
          section,
        })
      : "";
  if ((!showTownTag || !townLabel || !townHref) && !categoryHref) return null;

  return (
    <div className="list-card__cat-row">
      {showTownTag && townLabel && townHref ? (
        <a className="list-card__cat list-card__cat--town" href={townHref}>
          {townLabel}
        </a>
      ) : (
        <span />
      )}
      {categoryLabel && categoryHref ? (
        <a className="list-card__cat" href={categoryHref}>
          {categoryLabel}
        </a>
      ) : null}
    </div>
  );
}
