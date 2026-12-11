import { decryptSecret } from "./secret-box";
import { normalizeFbAppId, normalizeFbAppSecret, resolveFbAppId } from "./fb-app-id";

export const PLATFORM_FB_APP_ID_KEY = "platform.facebookAppId";
export const PLATFORM_FB_APP_SECRET_KEY = "platform.facebookAppSecret";

type AppSettingReader = {
  appSetting: {
    findUnique: (args: { where: { key: string } }) => Promise<{ value: string | null } | null>;
  };
};

function readSetting(prisma: AppSettingReader, key: string): Promise<{ value: string | null } | null> {
  return prisma.appSetting.findUnique({ where: { key } });
}

/** Public platform App ID. Invalid stored values are ignored. */
export async function readPlatformFbAppId(prisma: AppSettingReader): Promise<string | null> {
  const row = await readSetting(prisma, PLATFORM_FB_APP_ID_KEY);
  try {
    return normalizeFbAppId(row?.value);
  } catch {
    return null;
  }
}

/** Decrypted platform App Secret. Never send this on a public response. */
export async function readPlatformFbAppSecret(prisma: AppSettingReader): Promise<string | null> {
  const row = await readSetting(prisma, PLATFORM_FB_APP_SECRET_KEY);
  const stored = row?.value ?? "";
  if (!stored.trim()) return null;
  try {
    return normalizeFbAppSecret(decryptSecret(stored));
  } catch {
    return null;
  }
}

export async function readPlatformFacebookApp(
  prisma: AppSettingReader
): Promise<{ appId: string | null; appSecret: string | null }> {
  const [appId, appSecret] = await Promise.all([
    readPlatformFbAppId(prisma),
    readPlatformFbAppSecret(prisma),
  ]);
  return { appId, appSecret };
}

/** Entity App ID, then the platform App ID. A complete secret pair is chosen separately. */
export async function resolvePublicFbAppId(
  prisma: AppSettingReader,
  ...candidates: Array<string | null | undefined>
): Promise<string | null> {
  const local = resolveFbAppId(...candidates);
  if (local) return local;
  return readPlatformFbAppId(prisma);
}
