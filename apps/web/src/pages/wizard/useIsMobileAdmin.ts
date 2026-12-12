import { useEffect, useState } from "react";

/** Admin mobile breakpoint — keep in sync with AdminDashboard (< 768) and CSS. */
export const ADMIN_MOBILE_MAX_WIDTH = 767;

/** CSS media query string matching {@link ADMIN_MOBILE_MAX_WIDTH}. */
export const ADMIN_MOBILE_MEDIA = `(max-width: ${ADMIN_MOBILE_MAX_WIDTH}px)`;

/**
 * CSS grid that stacks below ~280px columns — prefer over `isMobile ? 1fr : 1fr 1fr`
 * so zoomed / odd viewports still collapse without relying on JS width.
 */
export const ADMIN_RESPONSIVE_2COL =
  "repeat(auto-fit, minmax(min(100%, 280px), 1fr))" as const;

function readIsMobileAdmin(): boolean {
  if (typeof window === "undefined") return false;
  if (typeof window.matchMedia === "function") {
    return window.matchMedia(ADMIN_MOBILE_MEDIA).matches;
  }
  return window.innerWidth <= ADMIN_MOBILE_MAX_WIDTH;
}

/**
 * Prefer matchMedia so DevTools device mode / CSS viewport stay in sync.
 * Layout that must not depend on JS should still use @media (max-width: 767px).
 */
export function useIsMobileAdmin(): boolean {
  const [isMobile, setIsMobile] = useState(readIsMobileAdmin);

  useEffect(() => {
    if (typeof window.matchMedia !== "function") {
      const onResize = () => setIsMobile(readIsMobileAdmin());
      window.addEventListener("resize", onResize);
      return () => window.removeEventListener("resize", onResize);
    }
    const mq = window.matchMedia(ADMIN_MOBILE_MEDIA);
    const onChange = () => setIsMobile(mq.matches);
    onChange();
    if (typeof mq.addEventListener === "function") {
      mq.addEventListener("change", onChange);
      return () => mq.removeEventListener("change", onChange);
    }
    mq.addListener(onChange);
    return () => mq.removeListener(onChange);
  }, []);

  return isMobile;
}
