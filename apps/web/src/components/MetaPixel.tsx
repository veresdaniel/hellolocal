import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { COOKIE_CONSENT_EVENT, hasCookieConsent } from "../lib/cookieConsent";
import { normalizeMetaPixelId } from "../lib/metaPixelId";

declare global {
  interface Window {
    fbq?: ((...args: unknown[]) => void) & { callMethod?: (...args: unknown[]) => void; queue?: unknown[]; loaded?: boolean; version?: string; push?: unknown };
    _fbq?: Window["fbq"];
    __hlPixelLoaded?: string;
  }
}

type Props = { pixelId?: string | null };

function ensureFbq() {
  if (typeof window.fbq === "function") return;
  const n = function (this: unknown, ...args: unknown[]) {
    const fn = n as Window["fbq"];
    if (fn?.callMethod) fn.callMethod.apply(fn, args);
    else fn?.queue?.push(args);
  } as Window["fbq"];
  if (!n) return;
  if (!window._fbq) window._fbq = n;
  n.push = n;
  n.loaded = true;
  n.version = "2.0";
  n.queue = [];
  window.fbq = n;
  const script = document.createElement("script");
  script.async = true;
  script.src = "https://connect.facebook.net/en_US/fbevents.js";
  const first = document.getElementsByTagName("script")[0];
  first?.parentNode?.insertBefore(script, first);
}

function installPixel(id: string) {
  ensureFbq();
  if (window.__hlPixelLoaded !== id) {
    window.fbq?.("init", id);
    window.__hlPixelLoaded = id;
  }
  window.fbq?.("track", "PageView");
}

/**
 * Loads Meta's pixel after cookie consent. No ID means nothing is inserted.
 * Route changes send another PageView on the same pixel.
 */
export function MetaPixel({ pixelId }: Props) {
  const location = useLocation();
  const [consent, setConsent] = useState(() => hasCookieConsent());
  const id = normalizeMetaPixelId(pixelId);

  useEffect(() => {
    const onConsent = () => setConsent(true);
    window.addEventListener(COOKIE_CONSENT_EVENT, onConsent);
    return () => window.removeEventListener(COOKIE_CONSENT_EVENT, onConsent);
  }, []);

  useEffect(() => {
    if (!consent || !id) return;
    installPixel(id);
  }, [consent, id, location.pathname]);

  return null;
}
