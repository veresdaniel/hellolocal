// src/services/version.service.ts
import { APP_VERSION } from "../app/config";
import {
  ACCESS_TOKEN_KEY,
  REFRESH_TOKEN_KEY,
  USER_KEY,
  clearAuthStorage,
} from "../constants/authStorage";

export interface VersionInfo {
  version: string;
  buildHash: string;
  timestamp: number;
  /** When true, soft reload is not enough — drop local session. */
  forceSessionReset?: boolean;
}

export type VersionUpdateMode = "soft" | "hard";

const VERSION_STORAGE_KEY = "hellolocal_app_version";
const VERSION_JSON_PATH = "/version.json";

/** Prefs / session keys preserved on soft updates (cache+reload only). */
const SOFT_KEEP_PREFIXES = ["publicAuthBadgePosition"];

const SOFT_KEEP_KEYS = new Set([
  VERSION_STORAGE_KEY,
  "i18nextLng",
  ACCESS_TOKEN_KEY,
  REFRESH_TOKEN_KEY,
  USER_KEY,
  "auth-store",
  "admin-site-store",
  "adminSelectedSiteId",
  "home-filters-storage",
  "home-view-storage",
  "auth_token", // legacy
  "refresh_token", // legacy
]);

/**
 * Get current stored version fingerprint from localStorage.
 * Format: `version` (legacy) or `version|buildHash`.
 */
export function getStoredVersion(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(VERSION_STORAGE_KEY);
}

export function storeVersion(versionOrFingerprint: string): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(VERSION_STORAGE_KEY, versionOrFingerprint);
}

export function versionFingerprint(info: Pick<VersionInfo, "version" | "buildHash">): string {
  return info.buildHash ? `${info.version}|${info.buildHash}` : info.version;
}

export function parseStoredVersion(raw: string | null | undefined): {
  version: string;
  buildHash?: string;
} {
  const value = String(raw || "").trim();
  if (!value) return { version: "" };
  const pipe = value.indexOf("|");
  if (pipe === -1) return { version: value };
  return {
    version: value.slice(0, pipe),
    buildHash: value.slice(pipe + 1) || undefined,
  };
}

function majorOf(version: string): number {
  const n = parseInt(String(version).split(".")[0] || "0", 10);
  return Number.isFinite(n) ? n : 0;
}

/**
 * Soft (default): keep session, clear asset caches, reload.
 * Hard: major bump or explicit forceSessionReset — clear auth and most local state.
 */
export function resolveVersionUpdateMode(
  previousFingerprint: string | null | undefined,
  next: VersionInfo
): VersionUpdateMode {
  if (next.forceSessionReset) return "hard";
  const prev = parseStoredVersion(previousFingerprint).version;
  if (!prev) return "soft";
  if (majorOf(prev) !== majorOf(next.version)) return "hard";
  return "soft";
}

// Throttle version.json requests - cache last fetch time
let lastFetchTime = 0;
let cachedVersion: VersionInfo | null = null;
const FETCH_THROTTLE = 60 * 1000; // Max 1 request per minute

/**
 * Fetch version info from server (with throttling)
 */
export async function fetchVersionInfo(forceRefresh = false): Promise<VersionInfo | null> {
  const now = Date.now();

  if (!forceRefresh && cachedVersion && now - lastFetchTime < FETCH_THROTTLE) {
    return cachedVersion;
  }

  try {
    const cacheBust = forceRefresh || !cachedVersion ? `?t=${Date.now()}` : "";
    const response = await fetch(`${VERSION_JSON_PATH}${cacheBust}`, {
      cache: cachedVersion ? "default" : "no-store",
      headers: cachedVersion
        ? {}
        : {
            "Cache-Control": "no-cache",
          },
    });
    if (!response.ok) {
      console.warn("[VersionService] Failed to fetch version.json:", response.status);
      return cachedVersion;
    }
    const data = await response.json();
    const versionInfo: VersionInfo = {
      version: data.version || APP_VERSION,
      buildHash: data.buildHash || "",
      timestamp: data.timestamp || Date.now(),
      forceSessionReset: Boolean(data.forceSessionReset),
    };

    cachedVersion = versionInfo;
    lastFetchTime = now;

    return versionInfo;
  } catch (error) {
    console.warn("[VersionService] Error fetching version info:", error);
    return cachedVersion;
  }
}

/**
 * Check if deployed app version/build changed vs local fingerprint.
 */
export async function checkVersionChange(): Promise<boolean> {
  const storedRaw = getStoredVersion();
  const stored = parseStoredVersion(storedRaw);
  const serverVersionInfo = await fetchVersionInfo();

  if (!serverVersionInfo) {
    return false;
  }

  if (!stored.version) {
    storeVersion(versionFingerprint(serverVersionInfo));
    return false;
  }

  // Legacy version-only storage: same package version → adopt buildHash, no reload.
  if (!stored.buildHash && stored.version === serverVersionInfo.version) {
    storeVersion(versionFingerprint(serverVersionInfo));
    return false;
  }

  if (stored.version !== serverVersionInfo.version) {
    return true;
  }

  if (stored.buildHash && serverVersionInfo.buildHash && stored.buildHash !== serverVersionInfo.buildHash) {
    return true;
  }

  return false;
}

async function clearServiceWorkerAndCaches(): Promise<void> {
  if ("caches" in window) {
    try {
      const cacheNames = await caches.keys();
      await Promise.all(cacheNames.map((cacheName) => caches.delete(cacheName)));
    } catch (error) {
      console.warn("[VersionService] Error clearing service worker caches:", error);
    }
  }

  if ("serviceWorker" in navigator) {
    try {
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.all(registrations.map((registration) => registration.unregister()));
    } catch (error) {
      console.warn("[VersionService] Error unregistering service workers:", error);
    }
  }
}

function shouldKeepOnSoft(key: string): boolean {
  if (SOFT_KEEP_KEYS.has(key)) return true;
  return SOFT_KEEP_PREFIXES.some((prefix) => key === prefix || key.startsWith(`${prefix}_`));
}

/**
 * Soft update: drop SW/asset caches only. Session and admin prefs stay.
 */
export async function clearCachesSoft(): Promise<void> {
  await clearServiceWorkerAndCaches();
}

/**
 * Hard update: clear auth + most localStorage/sessionStorage + SW caches.
 */
export async function clearCachesHard(): Promise<void> {
  clearAuthStorage();

  const allKeys = Object.keys(localStorage);
  allKeys.forEach((key) => {
    if (key === VERSION_STORAGE_KEY || key === "i18nextLng") return;
    localStorage.removeItem(key);
  });

  sessionStorage.clear();
  await clearServiceWorkerAndCaches();
}

/** @deprecated Prefer clearCachesSoft / clearCachesHard. */
export async function clearAllCaches(): Promise<void> {
  await clearCachesHard();
}

/**
 * Apply version update: soft (default) keeps login; hard forces re-auth.
 */
export async function handleVersionUpdate(
  newVersion: VersionInfo | string,
  mode: VersionUpdateMode = "soft"
): Promise<VersionUpdateMode> {
  const info: VersionInfo =
    typeof newVersion === "string"
      ? { version: newVersion, buildHash: "", timestamp: Date.now() }
      : newVersion;

  storeVersion(versionFingerprint(info));

  if (mode === "hard") {
    await clearCachesHard();
  } else {
    await clearCachesSoft();
  }

  setTimeout(() => {
    window.location.reload();
  }, 2000);

  return mode;
}
