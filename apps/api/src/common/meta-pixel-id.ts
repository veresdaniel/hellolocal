import { BadRequestException } from "@nestjs/common";

/** Meta Pixel IDs are numeric, typically 15–16 digits. */
export const META_PIXEL_ID_PATTERN = /^\d{5,20}$/;

/** Empty clears the pixel. Non-empty must be digits only. */
export function normalizeMetaPixelId(raw: string | null | undefined): string | null {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return null;
  if (!META_PIXEL_ID_PATTERN.test(trimmed)) {
    throw new Error("INVALID_META_PIXEL_ID");
  }
  return trimmed;
}

export function metaPixelOrThrow(raw: string | null | undefined): string | null {
  try {
    return normalizeMetaPixelId(raw);
  } catch {
    throw new BadRequestException(
      "Érvénytelen Meta Pixel azonosító. Csak számjegyek, például 123456789012345."
    );
  }
}

export function isValidMetaPixelIdInput(raw: string | null | undefined): boolean {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return true;
  return META_PIXEL_ID_PATTERN.test(trimmed);
}

export const PLATFORM_META_PIXEL_ID_KEY = "platform.metaPixelId";

type AppSettingReader = {
  appSetting: {
    findUnique: (args: { where: { key: string } }) => Promise<{ value: string | null } | null>;
  };
};

/** Platform pixel. Invalid stored values are ignored. */
export async function readPlatformMetaPixelId(prisma: AppSettingReader): Promise<string | null> {
  const row = await prisma.appSetting.findUnique({ where: { key: PLATFORM_META_PIXEL_ID_KEY } });
  const trimmed = (row?.value ?? "").trim();
  if (!trimmed || !META_PIXEL_ID_PATTERN.test(trimmed)) return null;
  return trimmed;
}

/** Most-specific wins. Pass candidates from specific → general. */
export function resolveMetaPixelId(
  ...candidates: Array<string | null | undefined>
): string | null {
  for (const raw of candidates) {
    const trimmed = (raw ?? "").trim();
    if (!trimmed) continue;
    try {
      const normalized = normalizeMetaPixelId(trimmed);
      if (normalized) return normalized;
    } catch {
      /* skip invalid */
    }
  }
  return null;
}

/** Local candidates, then the platform pixel. */
export async function resolvePublicMetaPixelId(
  prisma: AppSettingReader,
  ...candidates: Array<string | null | undefined>
): Promise<string | null> {
  const local = resolveMetaPixelId(...candidates);
  if (local) return local;
  return readPlatformMetaPixelId(prisma);
}
