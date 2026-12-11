/**
 * Poll for a new frontend deploy version and toast + reload when it changes.
 * Soft updates keep the session; hard updates (major / forceSessionReset) clear auth.
 */
import { useEffect, useRef, useState } from "react";
import {
  checkVersionChange,
  fetchVersionInfo,
  getStoredVersion,
  handleVersionUpdate,
  resolveVersionUpdateMode,
  type VersionInfo,
} from "../services/version.service";
import { useToast } from "../contexts/ToastContext";
import { useTranslation } from "react-i18next";

const VERSION_CHECK_INTERVAL = 15 * 60 * 1000;

export function useVersionCheck() {
  const { showToast } = useToast();
  const { t } = useTranslation();
  const [versionInfo, setVersionInfo] = useState<VersionInfo | null>(null);
  const checkingRef = useRef(false);

  useEffect(() => {
    const performCheck = async () => {
      if (checkingRef.current) return;
      checkingRef.current = true;

      try {
        const previous = getStoredVersion();
        const hasChanged = await checkVersionChange();
        if (hasChanged) {
          const serverVersion = await fetchVersionInfo(false);
          if (serverVersion) {
            setVersionInfo(serverVersion);
            const mode = resolveVersionUpdateMode(previous, serverVersion);
            showToast(
              t(
                mode === "hard"
                  ? "common.newVersionRequiresRelogin"
                  : "common.newVersionAvailable"
              ),
              "info"
            );
            await handleVersionUpdate(serverVersion, mode);
          }
        }
      } catch (error) {
        console.error("[useVersionCheck] Error checking version:", error);
      } finally {
        checkingRef.current = false;
      }
    };

    const initialTimer = setTimeout(performCheck, 5000);
    const interval = setInterval(performCheck, VERSION_CHECK_INTERVAL);

    return () => {
      clearTimeout(initialTimer);
      clearInterval(interval);
    };
  }, [showToast, t]);

  return { versionInfo };
}
