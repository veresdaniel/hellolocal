// src/main.tsx
import { StrictMode, useEffect } from "react";
import ReactDOM from "react-dom/client";
import { RouterProvider } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AuthProvider } from "./contexts/AuthContext";
import { AdminSiteProvider } from "./contexts/AdminSiteContext";
import { ToastProvider } from "./contexts/ToastContext";
import { ToastContainer } from "./components/Toast";
import { ConfirmationModalProvider } from "./contexts/ConfirmationModalContext";
import { router } from "./app/routes";
import { HostScopeProvider } from "./app/hostScope";
import "./styles/public-tokens.css";
import "./styles/public-surfaces.css";
import "./styles/public-theme-atelier.css";
import "./styles/fonts.css";
import "./i18n/config";
import "./i18n/loadUiCopy";
import { useDefaultLanguage } from "./hooks/useDefaultLanguage";
import { NotificationService } from "./services/notification.service";
import { armMapEnginePrefetch } from "./lib/prefetchMapEngine";
import { ErrorBoundary } from "./components/ErrorBoundary";
import type { ReactNode } from "react";
import {
  armPublicSsrRevealFallback,
  isOverviewSsrBoot,
  isPublicSsrPending,
  parkPublicSsr,
} from "./lib/publicSsrHold";
import { claimBootNavChrome } from "./lib/bootNavChrome";

/** Keep SSR HTML for bots; React mounts into a cleared #root underneath. */
parkPublicSsr();

if (typeof document !== "undefined") {
  // Overview keeps #root hidden until OverviewPage + async CSS are ready (avoids FOUC).
  // Explore SSR also parks into pending — always arm a fallback so a stuck layout
  // (SiteLayout null while loading) cannot leave an empty blue page forever.
  if (isOverviewSsrBoot()) {
    // Keep the server hero visible. Hiding #root until SPA CSS made LCP wait on JS.
    document.documentElement.classList.remove("hl-booting");
  } else {
    document.documentElement.classList.remove("hl-booting");
  }
  if (document.documentElement.classList.contains("hl-boot-admin")) {
    claimBootNavChrome();
  }
  if (isPublicSsrPending()) {
    armPublicSsrRevealFallback(8000);
  }
  // Safety: if a route never mounts FloatingHeader (map-only), drop the boot bar.
  window.setTimeout(() => {
    if (document.getElementById("hl-nav-chrome")) claimBootNavChrome();
  }, 12000);
}

// Backup filter for "tabReply" deprecation warnings from browser extensions
// The main filter runs in index.html, but this ensures coverage if extensions inject later
if (typeof window !== "undefined" && typeof console !== "undefined") {
  const filterTabReply = (...args: unknown[]) => {
    const message = String(args.join(" "));
    return message.includes("tabReply") || message.includes("tabReply will be removed");
  };

  const methods = ["warn", "error", "log", "info"] as const;
  methods.forEach((method) => {
    if (console[method]) {
      const current = console[method];
      console[method] = function (...args: unknown[]) {
        if (filterTabReply(...args)) {
          return; // Suppress tabReply warnings
        }
        current.apply(console, args);
      } as (typeof console)[typeof method];
    }
  });
}

// Component to initialize default language and service worker
function AppInitializer({ children }: { children: ReactNode }) {
  useDefaultLanguage();

  // Register service worker on mount (production only — SW can pin stale Vite modules in dev).
  useEffect(() => {
    if (typeof window === "undefined") return;

    if (import.meta.env.DEV) {
      void navigator.serviceWorker?.getRegistrations?.().then((regs) => {
        regs.forEach((reg) => void reg.unregister());
      });
      void caches?.keys?.().then((keys) => {
        keys
          .filter((key) => key.startsWith("hellolocal-"))
          .forEach((key) => void caches.delete(key));
      });
      return;
    }

    void NotificationService.register().then(() => armMapEnginePrefetch());
  }, []);

  return <>{children}</>;
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30 * 1000, // Default: consider data stale after 30 seconds
      refetchOnWindowFocus: true, // Refetch when window regains focus
      refetchOnMount: true, // Refetch when component mounts
      retry: 1, // Retry failed requests once
    },
  },
});

ReactDOM.createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <AppInitializer>
          <ToastProvider>
            <ConfirmationModalProvider>
              <AuthProvider>
                <AdminSiteProvider>
                  <HostScopeProvider>
                    <RouterProvider router={router} />
                  </HostScopeProvider>
                </AdminSiteProvider>
              </AuthProvider>
            </ConfirmationModalProvider>
            <ToastContainer />
          </ToastProvider>
        </AppInitializer>
      </QueryClientProvider>
    </ErrorBoundary>
  </StrictMode>
);
