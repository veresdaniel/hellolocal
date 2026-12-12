/**
 * Open a public URL from admin. Installed PWAs often break or 404 on
 * `window.open(..., "_blank")`, so standalone display uses same-tab navigation.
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

  if (standalone) {
    window.location.assign(href);
    return;
  }

  const opened = window.open(href, "_blank", "noopener,noreferrer");
  if (!opened) {
    window.location.assign(href);
  }
}
