/**
 * Public URL builders: platform slug paths vs custom-domain short paths.
 * Respects {@link getHostScope} so links omit the entity the hostname already is.
 */
// src/app/urls.ts
import { HAS_MULTIPLE_SITES } from "./config";
import type { Lang } from "./config";
import {
  isReservedPublicSegment,
  mapViewSegment,
  placeEntityPath,
  platformLandingPath,
  regionListSegment,
  townEntityPath,
} from "./entityPaths";
import { getHostScope } from "./hostScope";
import { getPlatformOrigin, getPlatformOriginForLang, platformHostMatches } from "./platformOrigin";

type BuildArgs = {
  lang: Lang;
  /** Public region slug (Prisma Site). Param name kept for API compatibility. */
  siteKey?: string;
  /** Relative path under the region, e.g. place slug or `"event/xyz"`. */
  path?: string;
};

const PLATFORM_HOSTS = new Set([
  "localhost",
  "127.0.0.1",
  "hello-local.io",
  "www.hello-local.io",
  "api.hello-local.io",
  "beta.hello-local.io",
  "api.beta.hello-local.io",
  "devel.hello-local.io",
  "api.devel.hello-local.io",
  // Production marketing hosts — sync allowlist so /:lang does not boot as
  // "loading" (PublicBootShell) before getPublicPlatformHost returns.
  "hellolocal.hu",
  "www.hellolocal.hu",
  "hellolocal.eu",
  "www.hellolocal.eu",
]);

/**
 * Platform multi-tenant hosts (slug paths). Custom SiteDomain hosts are false.
 * Includes beta/devel — without this, DomainRedirect treats beta as a custom domain
 * and mis-routes `/` and `/:lang`.
 */
export function isPlatformHost(hostname: string): boolean {
  const host = hostname.toLowerCase().split(":")[0];
  if (!host || PLATFORM_HOSTS.has(host)) return true;
  if (host.endsWith(".hello-local.io")) return true;
  if (platformHostMatches(host)) return true;
  return /^\d{1,3}(\.\d{1,3}){3}$/.test(host);
}

function hostFromDomain(raw?: string | null): string | null {
  const domain = raw?.trim().replace(/^https?:\/\//, "").split("/")[0];
  return domain || null;
}

/** Custom domain when the region has one. Otherwise the slug path on this site. */
export function regionAddress({
  lang,
  slug,
  primaryDomain,
  path = "",
}: {
  lang: string;
  slug: string;
  primaryDomain?: string | null;
  path?: string;
}): string {
  const clean = path.replace(/^\//, "");
  const tail = clean ? `/${clean}` : "";
  const domain = hostFromDomain(primaryDomain);
  if (domain) {
    const root = `https://${domain}/${lang}${tail}`;
    return root.replace(/\/$/, "");
  }
  return buildUrl({ lang: lang as Lang, siteKey: slug, path });
}

/**
 * Public URL for a town or place. Prefer the entity's own customDomain (root of that host);
 * otherwise fall back to the region host or platform slug path.
 */
export function entityPublicAddress({
  lang,
  siteSlug,
  entityType,
  entitySlug,
  primaryDomain,
  customDomain,
  townSlug,
}: {
  lang: string;
  siteSlug: string;
  entityType: "town" | "place";
  entitySlug: string;
  primaryDomain?: string | null;
  customDomain?: string | null;
  /** Place only: town segment before the place slug when the place belongs to a town. */
  townSlug?: string | null;
}): string {
  const own = hostFromDomain(customDomain);
  if (own) return `https://${own}/${lang}`;
  const path =
    entityType === "town"
      ? townEntityPath(lang, entitySlug)
      : placeEntityPath(lang, entitySlug, townSlug);
  return regionAddress({
    lang,
    slug: siteSlug,
    primaryDomain,
    path,
  });
}

function platformAbsolute(lang: string, siteKey: string, clean: string): string {
  const path = clean ? `/${lang}/${siteKey}/${clean}` : `/${lang}/${siteKey}`;
  if (typeof window === "undefined" || isPlatformHost(window.location.hostname)) return path;
  const origin = import.meta.env.DEV ? window.location.origin : getPlatformOrigin();
  return `${origin}${path}`;
}

/**
 * Marketing / app overview (“Áttekintés”).
 * On a platform host: relative `/:lang`. On a region custom domain: absolute
 * URL to the matching platform host so we leave helloetyek.hu → hellolocal.hu.
 */
export function platformLandingHref(lang: string): string {
  const path = platformLandingPath(lang);
  if (typeof window === "undefined") return path;
  if (isPlatformHost(window.location.hostname)) return path;
  return `${getPlatformOriginForLang(lang)}${path}`;
}

/**
 * Build a public path for the current host scope.
 * On a custom host, strips the redundant region/entity prefix; otherwise
 * emits `/:lang/:siteKey/...` in multi-site mode.
 *
 * Hostname wins over host-scope state: on a platform host we never collapse a
 * town link to `/{lang}` (that is the marketing landing, not the town list).
 */
export function buildUrl({ lang, siteKey, path = "" }: BuildArgs) {
  const clean = path.replace(/^\//, "").replace(/\/$/, "");
  const scope = getHostScope();
  const hostname = typeof window !== "undefined" ? window.location.hostname : "";
  const onPlatformHost = !hostname || isPlatformHost(hostname);
  if (!onPlatformHost && scope.status === "ready" && scope.kind !== "platform") {
    if (scope.kind === "collection") {
      if (!siteKey) return `/${lang}`;
      return platformAbsolute(lang, siteKey, clean);
    }
    const sameRegion = !siteKey || siteKey === scope.siteSlug;
    if (!sameRegion && siteKey) return platformAbsolute(lang, siteKey, clean);
    let tail = clean;
    if (scope.kind === "town") {
      const slug = scope.entitySlug;
      const mapWord = mapViewSegment(lang);
      if (tail === slug) tail = "";
      else if (tail === `${slug}/${mapWord}`) tail = mapWord;
    }
    // Place host: strip bare place slug or `{town}/{place}` self-link.
    if (scope.kind === "place") {
      const bare = placeEntityPath(lang, scope.entitySlug);
      if (tail === bare || tail.endsWith(`/${bare}`)) tail = "";
    }
    if (scope.kind === "event" && tail === `event/${scope.entitySlug}`) tail = "";
    return tail ? `/${lang}/${tail}` : `/${lang}`;
  }
  const key = siteKey;
  if (HAS_MULTIPLE_SITES) {
    // If siteKey is not provided in multi-site mode, use lang-only URL
    // This is used for site list pages and other pages without site context
    if (!key) {
      return `/${lang}/${clean}`.replace(/\/$/, "");
    }
    return `/${lang}/${key}/${clean}`.replace(/\/$/, "");
  }
  return `/${lang}/${clean}`.replace(/\/$/, "");
}

/**
 * Public “home” for the current host after logout.
 * Custom domain → `/{lang}`. Platform region path → `/{lang}/{siteKey}`.
 * Otherwise marketing `/{lang}`.
 */
export function publicSiteHomePath(lang: string): string {
  const scope = getHostScope();
  const hostname = typeof window !== "undefined" ? window.location.hostname : "";
  if (hostname && !isPlatformHost(hostname)) {
    return `/${lang}`;
  }
  if (scope.status === "ready") {
    if (scope.kind === "site" || scope.kind === "town" || scope.kind === "place" || scope.kind === "event") {
      return buildUrl({ lang: lang as Lang, siteKey: scope.siteSlug, path: "" });
    }
    if (scope.kind === "collection") {
      return `/${lang}`;
    }
  }
  if (typeof window !== "undefined" && HAS_MULTIPLE_SITES) {
    const parts = window.location.pathname.split("/").filter(Boolean);
    const siteSeg = parts[0] === lang ? parts[1] : parts[0];
    if (
      siteSeg &&
      siteSeg !== "admin" &&
      siteSeg !== "login" &&
      siteSeg !== "collections" &&
      !isReservedPublicSegment(siteSeg)
    ) {
      return `/${lang}/${siteSeg}`;
    }
  }
  return `/${lang}`;
}

/**
 * Town directory/list href. On the platform host always keeps
 * `/{lang}/{siteKey}/{townSlug}` so crumbs never collapse to the marketing `/{lang}`.
 * Custom region host → `/{lang}/{townSlug}`; town host for that town → `/{lang}`.
 */
/** Stable filter id for a category label (`Templomok` → `templomok`). */
export function categoryKey(name: string | null | undefined): string {
  return String(name || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "-");
}

/** True when a selected filter id matches a category label or its key. */
export function categorySelected(
  selected: string[],
  name: string | null | undefined
): boolean {
  if (!selected.length) return true;
  const key = categoryKey(name);
  const lower = String(name || "").trim().toLowerCase();
  return selected.some((item) => {
    const value = item.trim().toLowerCase();
    return value === lower || value === key || categoryKey(item) === key;
  });
}

/**
 * Place, event, or service list for a region or town, optionally narrowed to one category.
 * Region: `/{lang}/{region}`. Town: `/{lang}/{region}/{town}`.
 * Category and section live in the query so the same list page is the filtered view.
 */
export function scopedListHref({
  lang,
  siteKey,
  townSlug,
  category,
  section,
}: {
  lang: string;
  siteKey: string;
  townSlug?: string | null;
  category?: string | null;
  section?: "events" | "services" | "places" | null;
}): string {
  const town = String(townSlug || "").replace(/^\/+|\/+$/g, "");
  const base = town
    ? townExploreHref(lang, siteKey, town)
    : buildUrl({ lang, siteKey, path: "" });
  const params = new URLSearchParams();
  const key = categoryKey(category);
  if (key) params.set("category", key);
  if (section && section !== "places") params.set("section", section);
  const query = params.toString();
  return query ? `${base}?${query}` : base;
}

export function townExploreHref(lang: string, siteKey: string, townSlug: string): string {
  const town = String(townSlug || "").replace(/^\/+|\/+$/g, "");
  const region = String(siteKey || "").replace(/^\/+|\/+$/g, "");
  if (!town) return region ? `/${lang}/${region}` : `/${lang}`;

  const hostname = typeof window !== "undefined" ? window.location.hostname : "";
  const scope = getHostScope();
  if (hostname && !isPlatformHost(hostname) && scope.status === "ready") {
    if (scope.kind === "town" && scope.entitySlug === town) {
      return `/${lang}`;
    }
    if (scope.kind === "site" || scope.kind === "town" || scope.kind === "place" || scope.kind === "event") {
      return `/${lang}/${town}`;
    }
  }
  if (!region) return `/${lang}/${town}`;
  return `/${lang}/${region}/${town}`;
}

/**
 * Builds a public URL for an entity based on its type and slug.
 * Places: `/{lang}/{siteKey}/{townSlug?}/{slug}`; events keep `/event/`.
 *
 * @returns Public URL path (e.g., "/hu/csongrad-megye/szeged/kalvin-templom")
 */
export function buildPublicUrl({
  lang,
  siteKey,
  entityType,
  slug,
  townSlug,
}: {
  lang: string;
  siteKey?: string;
  entityType: "place" | "event" | "town" | "page" | "region" | "placeType";
  slug: string;
  /** When set for places, inserted before the place slug (replaces legacy `hely`). */
  townSlug?: string | null;
}): string {
  const safeLang = lang as Lang;
  if (entityType === "town") {
    return townExploreHref(safeLang, siteKey || "", slug);
  }
  let path: string;
  switch (entityType) {
    case "place":
      path = placeEntityPath(safeLang, slug, townSlug);
      break;
    case "region":
      // Region list index (slug unused); language-specific list path
      path = regionListSegment(safeLang);
      break;
    case "page":
      path = `static-page/${slug}`;
      break;
    case "placeType":
      path = `place-type/${slug}`;
      break;
    case "event":
    default:
      path = `event/${slug}`;
      break;
  }
  return buildUrl({
    lang: safeLang,
    siteKey: entityType === "region" || entityType === "page" ? undefined : siteKey,
    path,
  });
}
