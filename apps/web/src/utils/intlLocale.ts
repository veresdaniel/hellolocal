/**
 * Map UI language codes to BCP-47 locales for Intl formatting.
 * English uses en-GB (day-month order) to match European product locales.
 */

const INTL_BY_LANG: Record<string, string> = {
  hu: "hu-HU",
  en: "en-GB",
  de: "de-DE",
};

/** Normalize "hu-HU" / "HU" / "hu" → short language code. */
export function shortLang(lang?: string | null): string {
  const code = String(lang || "")
    .trim()
    .toLowerCase()
    .split("-")[0];
  return code || "hu";
}

/** BCP-47 tag for Intl.DateTimeFormat / NumberFormat. */
export function intlLocaleForLang(lang?: string | null): string {
  const code = shortLang(lang);
  return INTL_BY_LANG[code] || INTL_BY_LANG.hu;
}
