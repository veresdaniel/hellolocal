/**
 * Default list order is alphabetical. Drag-and-drop later overrides sortOrder/order.
 * On create, insert at the alphabetical index within the same scope group.
 */

export function alphabeticalInsertIndex(
  existingNames: string[],
  newName: string,
  locale = "hu"
): number {
  const needle = newName.trim();
  if (!needle) return existingNames.length;
  for (let index = 0; index < existingNames.length; index++) {
    if (
      existingNames[index].localeCompare(needle, locale, {
        sensitivity: "base",
        numeric: true,
      }) > 0
    ) {
      return index;
    }
  }
  return existingNames.length;
}

/** Prefer hu, else first non-empty translation name/title. */
export function pickDisplayName(
  translations: Array<{ lang: string; name?: string | null; title?: string | null }>,
  fallback = ""
): string {
  const hu = translations.find((row) => row.lang === "hu");
  const fromHu = (hu?.name || hu?.title || "").trim();
  if (fromHu) return fromHu;
  for (const row of translations) {
    const value = (row.name || row.title || "").trim();
    if (value) return value;
  }
  return fallback;
}
