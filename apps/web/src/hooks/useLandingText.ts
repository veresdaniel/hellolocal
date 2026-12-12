/**
 * Platform overview copy: UiMessage (DB) is the live source once seeded.
 * Locale JSON (`public.json` overview) is seed + cold fallback only.
 *
 * Precedence (CSR):
 * 1. i18n bundle = JSON deep-merged with public UiMessage rows
 * 2. `{{count}}` repaired via bundled template if DB dropped the placeholder
 * 3. Exception: `eyebrow` + `title` always use bundled JSON (SSR pins the same)
 *    so deferred UiMessage cannot reflow the hero on hydrate.
 *
 * Do not read `planOverrides.landingCopy` — that path is retired; edit via
 * Admin → i18n (overview) or Public plans editor (plan cards → UiMessage).
 */
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import type { Lang } from "../app/config";
import { landingDefault, fillCountWithFallback } from "../components/landingCopy";

/** Hero keys: keep bundled JSON so SSR HTML and SPA first paint never diverge. */
const BUNDLED_HERO_PATHS = new Set(["eyebrow", "title"]);

export function useLandingText(lang: Lang) {
  const { t } = useTranslation();

  return useCallback(
    (path: string, options?: { count?: string | number }) => {
      const bundled = landingDefault(lang, path);
      // Eyebrow/title: SPA defers UiMessage; prefer bundle so hydrate matches SSR.
      if (BUNDLED_HERO_PATHS.has(path) && bundled.trim()) {
        return bundled;
      }
      const translated = String(t(`public.overview.${path}`, { defaultValue: "" }));
      let primary = translated.trim() || bundled;
      // Stale UiMessage: "{{count}} nyelv" (pre-nyelvesítés). Prefer bundled.
      if (
        path === "plans.languages" &&
        bundled.trim() &&
        /\{\{\s*count\s*\}\}\s*nyelv\s*$/i.test(primary) &&
        !/nyelvesítés/i.test(primary)
      ) {
        primary = bundled;
      }
      if (options?.count === undefined) return primary;
      return fillCountWithFallback(primary, bundled || primary, options.count);
    },
    [t, lang]
  );
}
