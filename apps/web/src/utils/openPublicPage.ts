/**
 * Open a public URL from admin.
 * Installed PWAs and narrow phones often break or 404 on `window.open(..., "_blank")`
 * (popup blockers / leaving the app scope), so those use same-tab navigation.
 */
export function openPublicPage(url: string): void {
  if (typeof window === "undefined") return;
  const href =
    /^https?:\/\//i.test(url) || url.startsWith("//")
      ? url
      : `${window.location.origin}${url.startsWith("/") ? url : `/${url}`}`;

  const nav = window.navigator as Navigator & { standalone?: boolean };
  const standalone =
    window.matchMedia?.("(display-mode: standalone)")?.matches === true ||
    nav.standalone === true;
  const narrow =
    window.matchMedia?.("(max-width: 767px)")?.matches === true ||
    (typeof window.innerWidth === "number" && window.innerWidth > 0 && window.innerWidth < 768);

  // Same-origin relative opens stay in the SPA; absolute cross-host leaves the PWA.
  if (standalone || narrow) {
    window.location.assign(href);
    return;
  }

  const opened = window.open(href, "_blank", "noopener,noreferrer");
  if (!opened) {
    window.location.assign(href);
  }
}
