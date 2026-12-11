export const COLLECTION_FOOTER_KEY = "collectionFooterFallback";

export const COLLECTION_FOOTER_FALLBACK: Record<string, string> = {
  hu: "Helyi gyűjtemény",
  en: "Local collection",
  de: "Lokale Sammlung",
};

export function parseFooterFallback(raw: string | null | undefined): Record<string, string> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const out: Record<string, string> = {};
    for (const lang of ["hu", "en", "de"]) {
      const value = parsed?.[lang];
      if (typeof value === "string" && value.trim()) out[lang] = value.trim();
    }
    return out;
  } catch {
    return {};
  }
}

/** Saved text for the language, then Hungarian, then the built-in phrase. */
export function footerFallbackText(stored: Record<string, string>, lang: string): string {
  return (
    stored[lang] ||
    stored.hu ||
    COLLECTION_FOOTER_FALLBACK[lang] ||
    COLLECTION_FOOTER_FALLBACK.hu
  );
}
