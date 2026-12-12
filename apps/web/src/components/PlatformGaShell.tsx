// Platform public shell: cookie consent + host-scoped GTM (not legacy GA4).
import { createContext, Suspense, useEffect, useState, type ReactNode } from "react";
import { Outlet } from "react-router-dom";
import { GoogleTagManager } from "./GoogleTagManager";
import { MetaPixel } from "./MetaPixel";
import { PublicBootShell } from "./PublicSkeleton";
import { getPublicPlatformPixel, resolvePublicHostGtm } from "../api/public.api";
import { PublicPixelProvider, usePublicPixelOverrideState } from "../context/PublicPixelContext";

/** Set around a region layout so nested shells know site chrome is already mounted. */
export const InsideSiteChrome = createContext(false);

type Props = {
  children?: ReactNode;
};

export function PlatformGaShell({ children }: Props) {
  return (
    <PublicPixelProvider>
      <PlatformGaShellBody>{children}</PlatformGaShellBody>
    </PublicPixelProvider>
  );
}

function PlatformGaShellBody({ children }: Props) {
  const [gtmContainerId, setGtmContainerId] = useState<string | null>(null);
  const [platformPixelId, setPlatformPixelId] = useState<string | null>(null);
  const pixelOverride = usePublicPixelOverrideState();

  useEffect(() => {
    let cancelled = false;
    const host = typeof window !== "undefined" ? window.location.hostname : "";
    void getPublicPlatformPixel()
      .then((id) => {
        if (!cancelled) setPlatformPixelId(id);
      })
      .catch(() => {
        if (!cancelled) setPlatformPixelId(null);
      });
    void resolvePublicHostGtm(host)
      .then((id) => {
        if (!cancelled) setGtmContainerId(id);
      })
      .catch(() => {
        if (!cancelled) setGtmContainerId(null);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Prefer null on the SSR overview path: PublicBootShell is a navy blank that
  // wiped nav+hero+map for ~250ms after createRoot cleared the server HTML.
  const overviewPaint =
    typeof document !== "undefined" &&
    document.documentElement.classList.contains("hl-overview-paint");
  const fallback = overviewPaint ? null : <PublicBootShell />;

  return (
    <>
      <Suspense fallback={fallback}>{children ?? <Outlet />}</Suspense>
      {/* Host-scoped GTM on every public page for this hostname (platform + custom). */}
      <GoogleTagManager containerId={gtmContainerId} />
      <MetaPixel pixelId={pixelOverride.active ? pixelOverride.id : platformPixelId} />
    </>
  );
}
