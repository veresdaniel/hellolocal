const FB_APP_ID_PATTERN = /^\d{5,20}$/;

export function isValidFbAppIdInput(raw: string | null | undefined): boolean {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return true;
  return FB_APP_ID_PATTERN.test(trimmed);
}
