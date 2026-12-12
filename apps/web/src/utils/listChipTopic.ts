/**
 * Curator chips vs filtered list pages: same topic can be a town+category
 * query (`/szeged?category=templomok`) or a curated slug (`/templomok-szegeden`).
 */

const LOCATIVE_SUFFIXES = [
  "eken",
  "ökön",
  "akon",
  "eken",
  "ban",
  "ben",
  "nál",
  "nél",
  "hoz",
  "hez",
  "höz",
  "ra",
  "re",
  "ba",
  "be",
  "on",
  "en",
  "ön",
  "an",
];

export type ExploreChipTopic = {
  slug: string;
  title: string;
  href?: string;
  townSlugs?: string[];
  categoryKeys?: string[];
};

export type ListPageTopic = {
  /** Current list href (path + search) for exact self-link hide. */
  href: string;
  townSlug?: string | null;
  townName?: string | null;
  categoryKeys?: string[];
};

/** Stable filter id (`Templomok` → `templomok`) — keep in sync with urls.categoryKey. */
export function categoryKey(name: string | null | undefined): string {
  return String(name || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "-");
}

function fold(raw: string): string {
  return String(raw || "")
    .trim()
    .toLocaleLowerCase("hu-HU")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^a-z0-9]+/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function compact(raw: string): string {
  return fold(raw).replace(/\s+/g, "");
}

/** True when haystack mentions a town slug or display name (incl. HU locatives). */
export function textMentionsTown(
  haystack: string,
  townSlug: string | null | undefined,
  townName?: string | null
): boolean {
  const hay = fold(haystack);
  const hayCompact = compact(haystack);
  if (!hay) return false;

  const slug = fold(townSlug || "");
  if (slug) {
    if (hay.includes(slug) || hayCompact.includes(compact(slug))) return true;
  }

  const name = fold(townName || "");
  if (!name) return false;
  if (hay.includes(name) || hayCompact.includes(compact(name))) return true;
  for (const suffix of LOCATIVE_SUFFIXES) {
    const form = `${name}${suffix}`;
    if (hay.includes(form) || hayCompact.includes(compact(form))) return true;
  }
  return false;
}

/** True when haystack mentions a category key/label (`templomok`). */
export function textMentionsCategory(
  haystack: string,
  category: string | null | undefined
): boolean {
  const key = categoryKey(category);
  if (!key) return false;
  const hay = fold(haystack);
  const hayCompact = compact(haystack);
  const spaced = fold(key.replace(/-/g, " "));
  const dashed = fold(key);
  return (
    hay.includes(spaced) ||
    hay.includes(dashed) ||
    hayCompact.includes(compact(spaced)) ||
    hayCompact.includes(compact(dashed))
  );
}

function chipText(chip: ExploreChipTopic): string {
  return `${chip.slug || ""} ${chip.title || ""}`;
}

/**
 * Chip covers the same town+category topic as the open list page.
 * Uses API town/category signals when present, else slug/title overlap.
 */
export function chipMatchesListTopic(
  chip: ExploreChipTopic,
  page: ListPageTopic
): boolean {
  const town = String(page.townSlug || "").trim();
  const categories = (page.categoryKeys || [])
    .map((item) => categoryKey(item))
    .filter(Boolean);
  if (!town || !categories.length) return false;

  const text = chipText(chip);
  const townHit =
    (chip.townSlugs || []).some((slug) => fold(slug) === fold(town)) ||
    textMentionsTown(text, town, page.townName);

  if (!townHit) return false;

  return categories.some((category) => {
    const keyHit = (chip.categoryKeys || []).some(
      (item) => categoryKey(item) === category
    );
    return keyHit || textMentionsCategory(text, category);
  });
}

/** Drop self-href chips and town+category equivalents. */
export function filterExploreChipsForPage<T extends ExploreChipTopic>(
  chips: T[],
  page: ListPageTopic,
  sameHref: (a: string, b: string) => boolean
): T[] {
  return chips.filter((chip) => {
    const href = chip.href || "";
    if (href && sameHref(href, page.href)) return false;
    if (chipMatchesListTopic(chip, page)) return false;
    return true;
  });
}
