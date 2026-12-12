/**
 * Public list / discover heading helpers.
 * Category filters often arrive as lowercase slugs (`templomok`); UiMessage
 * templates like `{{name}} felfedezése` then paint an all-lowercase H1.
 */

/** Trim, collapse spaces, and sentence-case an all-lowercase / slug-like label. */
export function formatPublicHeading(raw: string): string {
  const text = String(raw ?? "")
    .trim()
    .replace(/\s+/g, " ");
  if (!text) return "";

  const chars = Array.from(text);
  const first = chars[0]!;
  const rest = chars.slice(1).join("");
  const upperFirst = first.toLocaleUpperCase("hu-HU");

  // Slug-derived or fully lowercase → sentence case (Templomok felfedezése).
  const lower = text.toLocaleLowerCase("hu-HU");
  if (text === lower) {
    return upperFirst + rest.toLocaleLowerCase("hu-HU");
  }

  // Ensure the first letter is capital even when the rest is mixed.
  if (first !== upperFirst) return upperFirst + rest;
  return text;
}

/** Turn a category/query slug into a heading fragment (`templomok` → `Templomok`). */
export function headingFromSlug(slugOrLabel: string): string {
  return formatPublicHeading(
    String(slugOrLabel ?? "")
      .trim()
      .replace(/-+/g, " ")
  );
}

/** Compare public list hrefs (path + search, ignore trailing slash / origin). */
export function samePublicHref(a: string, b: string): boolean {
  const norm = (value: string) => {
    const raw = String(value ?? "").trim();
    if (!raw) return "/";
    try {
      const url = raw.startsWith("http")
        ? new URL(raw)
        : new URL(raw, "https://hello.local");
      const path = url.pathname.replace(/\/+$/, "") || "/";
      return `${path}${url.search}`;
    } catch {
      return raw.replace(/\/+$/, "") || "/";
    }
  };
  return norm(a) === norm(b);
}
