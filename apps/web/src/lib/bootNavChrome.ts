/** Instant public nav painted in index.html outside `#root`. */

const CHROME_ID = "hl-nav-chrome";
const LIVE_CLASS = "hl-nav-live";

/** Hide / remove the HTML boot bar once the real FloatingHeader (or admin) owns chrome. */
export function claimBootNavChrome(): void {
  if (typeof document === "undefined") return;
  document.documentElement.classList.add(LIVE_CLASS);
  document.getElementById(CHROME_ID)?.remove();
}
