/** Meta Pixel IDs are numeric, typically 15–16 digits. Empty is allowed. */
export const META_PIXEL_ID_PATTERN = /^\d{5,20}$/;

export function isValidMetaPixelIdInput(raw: string | null | undefined): boolean {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return true;
  return META_PIXEL_ID_PATTERN.test(trimmed);
}

export function normalizeMetaPixelId(raw: string | null | undefined): string | null {
  const trimmed = (raw ?? "").trim();
  if (!trimmed || !META_PIXEL_ID_PATTERN.test(trimmed)) return null;
  return trimmed;
}
