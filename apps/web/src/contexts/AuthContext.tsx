/**
 * Auth provider: loads JWT user from storage, exposes login/register/logout,
 * and shows a session-expiration modal in admin areas (not public/auth pages).
 */
import { useEffect, ReactNode } from "react";
import { AuthContext, type AuthContextType } from "./AuthContext.shared";
import { getSessionExtendedAt, useAuthStore } from "../stores/authStore";
import { TIMING } from "../app/config";
import { SessionExpirationModal } from "../components/SessionExpirationModal";
import { getTokenExpiration } from "../utils/tokenUtils";
import { ACCESS_TOKEN_KEY } from "../constants/authStorage";

/** After a successful extend, do not re-open the modal for this long. */
const SESSION_EXTEND_COOLDOWN_MS = 2 * 60 * 1000;

/** Provide auth state + session warning modal to the app tree. */
export function AuthProvider({ children }: { children: ReactNode }) {
  const {
    user,
    isLoading,
    showSessionModal,
    login,
    register,
    logout,
    refreshUser,
    loadUserFromStorage,
    setShowSessionModal,
    refreshTokenIfNeeded,
    extendSession,
  } = useAuthStore();

  // Load user from storage on mount
  useEffect(() => {
    loadUserFromStorage();
  }, [loadUserFromStorage]);

  // Check if session is expiring soon and show modal
  useEffect(() => {
    const checkSessionExpiring = () => {
      const currentPath = window.location.pathname;
      // Admin lives under /admin and /:lang/admin — treat both as protected.
      const isAdminArea = /(?:^|\/)admin(?:\/|$)/.test(currentPath);
      const isAuthPage = /(?:^|\/)admin\/(login|register|forgot-password|reset-password)(?:\/|$)/.test(
        currentPath
      );
      const isPublicPage = !isAdminArea || isAuthPage;

      if (isPublicPage || !user) {
        setShowSessionModal(false);
        return;
      }

      // User just extended — keep the modal closed while the new token settles.
      if (Date.now() - getSessionExtendedAt() < SESSION_EXTEND_COOLDOWN_MS) {
        setShowSessionModal(false);
        return;
      }

      const accessToken = localStorage.getItem(ACCESS_TOKEN_KEY);
      if (!accessToken) {
        setShowSessionModal(false);
        return;
      }

      const expirationTime = getTokenExpiration(accessToken);
      if (!expirationTime) {
        setShowSessionModal(false);
        return;
      }

      const now = Date.now();
      const timeUntilExpiry = expirationTime - now;
      const warningMs = TIMING.SESSION_WARNING_THRESHOLD_MS;

      // Show modal if token expires within the warning window
      if (timeUntilExpiry <= warningMs && timeUntilExpiry > 0) {
        setShowSessionModal(true);
      } else {
        setShowSessionModal(false);
      }
    };

    // Check immediately
    checkSessionExpiring();

    // Check every second for accurate timing
    const interval = setInterval(checkSessionExpiring, TIMING.SESSION_CHECK_INTERVAL_MS);

    return () => clearInterval(interval);
  }, [user, setShowSessionModal]);

  // Proactive token refresh on user activity
  useEffect(() => {
    let lastActivityTime = Date.now();
    let isRefreshing = false;

    const handleActivity = async () => {
      const now = Date.now();
      // Only refresh if at least 1 minute has passed since last activity
      if (now - lastActivityTime > 60000) {
        lastActivityTime = now;

        const currentPath = window.location.pathname;
        const isAdminArea = /(?:^|\/)admin(?:\/|$)/.test(currentPath);
        const isAuthPage =
          /(?:^|\/)admin\/(login|register|forgot-password|reset-password)(?:\/|$)/.test(
            currentPath
          );
        const isPublicPage = !isAdminArea || isAuthPage;

        if (isPublicPage || isRefreshing) {
          return;
        }

        isRefreshing = true;
        try {
          await refreshTokenIfNeeded();
        } finally {
          isRefreshing = false;
        }
      }
    };

    const events = ["mousedown", "keydown", "scroll", "touchstart"];
    events.forEach((event) => {
      window.addEventListener(event, handleActivity, { passive: true });
    });

    return () => {
      events.forEach((event) => {
        window.removeEventListener(event, handleActivity);
      });
    };
  }, [refreshTokenIfNeeded]);

  const contextValue: AuthContextType = {
    user,
    isLoading,
    isAuthenticated: !!user,
    login,
    register,
    logout,
    refreshUser,
  };

  return (
    <AuthContext.Provider value={contextValue}>
      {children}
      {showSessionModal && (
        <SessionExpirationModal
          onExtend={async () => extendSession()}
          onDismiss={() => setShowSessionModal(false)}
        />
      )}
    </AuthContext.Provider>
  );
}

// Re-export for backward compatibility
export { AuthContext, type AuthContextType } from "./AuthContext.shared";
export { useAuth } from "./useAuth";
