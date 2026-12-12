/**
 * Auth pages sit outside AdminLayout's useVersionCheck. If a returning client is
 * still on a pre-deploy entry shell, clear SW/HTTP caches and reload once the
 * new auth chunk is running so the next paint gets the matching CSS.
 */
import {
  fetchVersionInfo,
  getStoredVersion,
  parseStoredVersion,
  clearCachesSoft,
  storeVersion,
  versionFingerprint,
} from "../../services/version.service";

const RELOAD_GUARD = "hl-auth-version-reload";

void (async () => {
  if (typeof window === "undefined") return;
  try {
    if (sessionStorage.getItem(RELOAD_GUARD) === "1") return;
    const server = await fetchVersionInfo(false);
    if (!server?.version) return;
    const stored = parseStoredVersion(getStoredVersion());
    const fingerprint = versionFingerprint(server);
    if (!stored.version) {
      storeVersion(fingerprint);
      return;
    }
    const changed =
      stored.version !== server.version ||
      (Boolean(stored.buildHash) &&
        Boolean(server.buildHash) &&
        stored.buildHash !== server.buildHash);
    if (!changed) {
      storeVersion(fingerprint);
      return;
    }
    sessionStorage.setItem(RELOAD_GUARD, "1");
    storeVersion(fingerprint);
    await clearCachesSoft();
    window.location.reload();
  } catch {
    // ignore — login still usable without the bump
  }
})();
