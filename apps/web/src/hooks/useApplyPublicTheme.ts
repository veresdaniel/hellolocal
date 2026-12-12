import { useEffect } from "react";
import {
  publicThemeCssVars,
  resolvePublicThemePreset,
} from "../styles/publicThemeColors";

/** Sets public --hl-* color tokens on :root from site → brand → preset defaults. */
export function useApplyPublicTheme(siteTheme?: unknown, brandTheme?: unknown) {
  // Value-based deps: inline theme objects from parents won't retrigger every render.
  const siteKey = JSON.stringify(siteTheme ?? null);
  const brandKey = JSON.stringify(brandTheme ?? null);

  useEffect(() => {
    const parsedSite = siteKey === "null" ? undefined : JSON.parse(siteKey);
    const parsedBrand = brandKey === "null" ? undefined : JSON.parse(brandKey);
    const vars = publicThemeCssVars(parsedSite, parsedBrand);
    const presetId = resolvePublicThemePreset(parsedSite, parsedBrand);
    const root = document.documentElement;
    root.setAttribute("data-theme", presetId);
    for (const [key, value] of Object.entries(vars)) {
      root.style.setProperty(key, value);
    }
    // Re-assert navy header chrome after any theme write — atelier used to paint
    // --hl-nav-fg as ink and turn SSR-white domain/brand black post-hydrate.
    root.style.setProperty("--hl-nav-bg", "rgba(22, 19, 42, 0.92)");
    root.style.setProperty("--hl-nav-fg", "#f2f4fb");
    root.style.setProperty("--hl-nav-fg-strong", "#fffdf9");
    // Never let theme inline styles own clearance — that yanked overview under the nav.
    root.style.removeProperty("--hl-nav-clearance");
    root.style.removeProperty("--hl-nav-clearance-bleed");
    root.style.removeProperty("--hl-nav-height");
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) themeMeta.setAttribute("content", "#1b1730");
    // Do not strip vars on cleanup — route transitions were flashing classic
    // :root navy from the CSS bundle between unmount and the next effect.
  }, [siteKey, brandKey]);
}

/** Inline style object of the same `--hl-*` tokens (for non-hook call sites). */
export function publicThemeStyle(
  siteTheme?: unknown,
  brandTheme?: unknown
): Record<string, string> {
  return publicThemeCssVars(siteTheme, brandTheme);
}
