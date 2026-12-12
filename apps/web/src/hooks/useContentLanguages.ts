import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "react-router-dom";
import { getPlatformSettings } from "../api/places.api";
import { getPublicUiLanguages } from "../api/uiCopy.api";
import { useRouteCtx } from "../app/useRouteCtx";
import { useAdminSite } from "../contexts/useAdminSite";
import { LANG_VALUES, isLang } from "../types/enums";

/** Normalize + dedupe language codes; keep first-seen order. */
export function normalizePublishedLanguages(codes: readonly string[] | undefined): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of codes ?? []) {
    const code = String(raw || "")
      .trim()
      .toLowerCase()
      .split("-")[0];
    if (!isLang(code) || seen.has(code)) continue;
    seen.add(code);
    out.push(code);
  }
  return out;
}

/**
 * Prefer a non-empty list; never collapse to a silent HU-only default when a
 * broader catalog exists. Empty → shipped UI langs (hu/en/de).
 */
export function languagesOrFallback(
  primary: readonly string[] | undefined,
  ...extras: Array<readonly string[] | undefined>
): string[] {
  const merged = normalizePublishedLanguages([...(primary ?? []), ...extras.flatMap((list) => list ?? [])]);
  return merged.length ? merged : [...LANG_VALUES];
}

/** Site published langs ∩ registered UI langs; if no overlap, site list wins. */
export function intersectPublishedLanguages(
  siteLanguages: readonly string[] | undefined,
  registeredLanguages: readonly string[] | undefined
): string[] {
  const site = normalizePublishedLanguages(siteLanguages);
  if (!site.length) return languagesOrFallback(registeredLanguages);
  const registered = normalizePublishedLanguages(registeredLanguages);
  if (!registered.length) return site;
  const overlap = site.filter((code) => registered.includes(code));
  return overlap.length ? overlap : site;
}

function siteLanguageCodes(site: {
  languages?: string[] | null;
  translations?: Array<{ lang?: string | null }> | null;
} | null | undefined): string[] {
  if (!site) return [];
  const fromField = normalizePublishedLanguages(site.languages ?? undefined);
  if (fromField.length) return fromField;
  return normalizePublishedLanguages((site.translations ?? []).map((row) => row.lang || ""));
}

function useRegisteredUiLanguages(): string[] {
  const uiLanguages = useQuery({
    queryKey: ["ui-languages"],
    queryFn: getPublicUiLanguages,
    staleTime: 60_000,
    retry: 1,
  });
  return useMemo(
    () => normalizePublishedLanguages(uiLanguages.data?.languages),
    [uiLanguages.data?.languages]
  );
}

/**
 * Languages for admin content forms (tags, categories, places, árlap, …).
 * Union of the selected site's published languages and registered UiLanguages
 * from the DB so pickers never stick on HU-only when more exist.
 */
export function useContentLanguages(): string[] {
  const { sites, selectedSiteId } = useAdminSite();
  const site = sites.find((item) => item.id === selectedSiteId);
  const registered = useRegisteredUiLanguages();
  return useMemo(
    () => languagesOrFallback(siteLanguageCodes(site), registered),
    [site, registered]
  );
}

/**
 * Languages offered in the header switcher:
 * - Admin / platform: registered UiLanguages (shipped fallback)
 * - Public site routes: site.languages ∩ UiLanguages (no invented extras)
 */
export function usePublishedLanguages(): string[] {
  const location = useLocation();
  const { lang, siteKey } = useRouteCtx();
  const isAdmin = location.pathname.includes("/admin");
  const registered = useRegisteredUiLanguages();
  const { data } = useQuery({
    queryKey: ["platformSettings", lang, siteKey || "default", "languages"],
    queryFn: () => getPlatformSettings(lang, siteKey),
    enabled: !isAdmin && !!siteKey,
    staleTime: 60_000,
    retry: 1,
  });
  return useMemo(() => {
    if (isAdmin || !siteKey) {
      return languagesOrFallback(registered);
    }
    return intersectPublishedLanguages(data?.languages, registered);
  }, [isAdmin, siteKey, registered, data?.languages]);
}
