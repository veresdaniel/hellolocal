import { BadRequestException } from "@nestjs/common";

/** Facebook App IDs are numeric, typically 15–16 digits. */
export const FB_APP_ID_PATTERN = /^\d{5,20}$/;

/** Empty clears the App ID. Non-empty must be digits only. */
export function normalizeFbAppId(raw: string | null | undefined): string | null {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return null;
  if (!FB_APP_ID_PATTERN.test(trimmed)) {
    throw new Error("INVALID_FB_APP_ID");
  }
  return trimmed;
}

export function fbAppIdOrThrow(raw: string | null | undefined): string | null {
  try {
    return normalizeFbAppId(raw);
  } catch {
    throw new BadRequestException(
      "Érvénytelen Facebook App ID. Csak számjegyek, például 123456789012345."
    );
  }
}

/** Facebook App Secret is a private hex/token string. Empty clears it. */
export function normalizeFbAppSecret(raw: string | null | undefined): string | null {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return null;
  if (trimmed.length < 8 || trimmed.length > 200 || /\s/.test(trimmed)) {
    throw new Error("INVALID_FB_APP_SECRET");
  }
  return trimmed;
}

export function fbAppSecretOrThrow(raw: string | null | undefined): string | null {
  try {
    return normalizeFbAppSecret(raw);
  } catch {
    throw new BadRequestException("Érvénytelen Facebook App Secret.");
  }
}

export function isValidFbAppIdInput(raw: string | null | undefined): boolean {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return true;
  return FB_APP_ID_PATTERN.test(trimmed);
}

/** Most-specific wins. Pass candidates from specific → general. */
export function resolveFbAppId(...candidates: Array<string | null | undefined>): string | null {
  for (const raw of candidates) {
    const trimmed = (raw ?? "").trim();
    if (!trimmed) continue;
    try {
      const normalized = normalizeFbAppId(trimmed);
      if (normalized) return normalized;
    } catch {
      /* skip invalid */
    }
  }
  return null;
}
