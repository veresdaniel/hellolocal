import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { resolveSlug } from "../api/resolve.api";
import {
  getCollectionByDomain,
  getCollectionBySlug,
  getEventById,
  getPlaceById,
  getPublicTowns,
} from "../api/places.api";
import { usePlatformSettingsContextOptional } from "../context/PlatformSettingsContext";
import {
  collectionSlugFromPath,
  eventSlugFromPath,
  placeSlugFromPath,
  townSlugFromPath,
} from "./entityPaths";
import { useHostScope } from "./hostScope";
import { useRouteCtx } from "./useRouteCtx";
import { buildUrl, townExploreHref } from "./urls";
import { formatPublicHeading, headingFromSlug } from "../utils/publicHeading";

export type ViewCrumb = { label: string; to?: string };

/** Name of whatever the visitor is looking at: event, place, curator list, town, or region. */
export function useViewTitle(): string {
  return useViewHeading().title;
}

export type ViewHeading = {
  title: string;
  crumbs: ViewCrumb[] | null;
  /** True while a trail page is still resolving — keep the brand mark hidden to avoid logo→crumb flash. */
  pending: boolean;
};

/**
 * Header trail: region → town (when present) → place/event.
 * Each parent step links back so visitors can walk up one level at a time.
 * Region list page itself only opens when the region has multiple towns.
 */
export function useViewHeading(): ViewHeading {
  const { t } = useTranslation();
  const { lang, siteKey } = useRouteCtx();
  const location = useLocation();
  const hostScope = useHostScope();
  const platformSettings = usePlatformSettingsContextOptional();
  const hostname = typeof window !== "undefined" ? window.location.hostname : "";

  const pathEvent = eventSlugFromPath(location.pathname);
  const pathPlace = placeSlugFromPath(location.pathname);
  const pathCollection = collectionSlugFromPath(location.pathname);
  const hostReady = hostScope.status === "ready";
  const eventSlug =
    pathEvent ||
    (!pathPlace && !pathCollection && hostReady && hostScope.kind === "event"
      ? hostScope.entitySlug
      : "");
  const placeSlug =
    pathPlace ||
    (!pathEvent && !pathCollection && hostReady && hostScope.kind === "place"
      ? hostScope.entitySlug
      : "");
  const entitySlug = eventSlug || placeSlug;
  const pathTownSlug =
    !entitySlug && !pathCollection
      ? townSlugFromPath(location.pathname, hostReady ? hostScope : undefined) ||
        (hostReady && hostScope.kind === "town" ? hostScope.entitySlug : "")
      : "";
  const domainCollection = hostReady && hostScope.kind === "collection";
  // Short `/{lang}/{slug}` curator URLs reuse the siteKey param; platform returns kind=collection.
  const cachedPlatform = useQueryClient().getQueryData<{ kind?: string; slug?: string }>([
    "platformSettings",
    lang,
    siteKey,
  ]);
  const shortCollectionSlug =
    !pathCollection &&
    !entitySlug &&
    cachedPlatform?.kind === "collection"
      ? cachedPlatform.slug || siteKey || ""
      : "";
  const collectionSlug =
    pathCollection ||
    shortCollectionSlug ||
    (!entitySlug && hostReady && hostScope.kind === "collection" ? hostScope.slug : "");

  // Ambiguous `/{site}/{slug}`: may be town or place-without-town — resolve to decide.
  const ambiguousSlug =
    !entitySlug && !collectionSlug && pathTownSlug ? pathTownSlug : "";

  const towns = useQuery({
    queryKey: ["publicTowns", lang, siteKey],
    queryFn: () => getPublicTowns(lang, siteKey || "default"),
    enabled:
      (!!pathTownSlug || !!placeSlug || !!eventSlug || !!ambiguousSlug) &&
      !collectionSlug &&
      cachedPlatform?.kind !== "collection",
    staleTime: 5 * 60 * 1000,
  });

  const resolved = useQuery({
    queryKey: ["resolve", lang, siteKey, entitySlug || ambiguousSlug],
    queryFn: () =>
      resolveSlug({ lang, siteKey: siteKey || "", slug: entitySlug || ambiguousSlug }),
    enabled: !!(entitySlug || ambiguousSlug) && !!lang && !!siteKey,
    staleTime: 60_000,
  });
  const resolvedId = resolved.data?.entityId;
  const resolvedType = resolved.data?.entityType;

  const place = useQuery({
    queryKey: ["place", resolvedId, lang, siteKey],
    queryFn: () => getPlaceById(lang, siteKey || "", resolvedId || ""),
    enabled: resolvedType === "place" && !!resolvedId && !!lang && !!siteKey,
    staleTime: 60_000,
  });

  const event = useQuery({
    queryKey: ["event", resolvedId, lang, siteKey],
    queryFn: () => getEventById(lang, siteKey || "", resolvedId || ""),
    enabled: resolvedType === "event" && !!resolvedId && !!lang && !!siteKey,
    staleTime: 60_000,
  });

  const collection = useQuery({
    queryKey: ["collection", lang, collectionSlug || undefined, hostname],
    queryFn: () =>
      domainCollection && !pathCollection && !shortCollectionSlug
        ? getCollectionByDomain(hostname, lang)
        : getCollectionBySlug(collectionSlug, lang),
    enabled: !!collectionSlug,
    staleTime: 5 * 60 * 1000,
  });

  const effectivePlaceSlug =
    placeSlug || (ambiguousSlug && resolvedType === "place" ? ambiguousSlug : "");
  const effectiveEventSlug =
    eventSlug || (ambiguousSlug && resolvedType === "event" ? ambiguousSlug : "");
  const townSlug =
    pathTownSlug && resolvedType !== "place" && resolvedType !== "event" ? pathTownSlug : "";

  const detailTownSlug =
    (effectivePlaceSlug && place.data?.townSlug) ||
    (effectiveEventSlug && event.data?.townSlug) ||
    "";
  const detailTownName =
    (effectivePlaceSlug && place.data?.townName) ||
    (effectiveEventSlug && event.data?.townName) ||
    "";

  const regionName =
    platformSettings?.site.name || t("common.siteName", { defaultValue: "" });
  // Prefer canonical/site from the resolved entity so crumbs keep the region key.
  const crumbSiteKey =
    (effectivePlaceSlug && place.data?.siteKey) ||
    (effectiveEventSlug && event.data?.siteKey) ||
    resolved.data?.canonical.siteKey ||
    siteKey ||
    "";
  const regionHome = buildUrl({ lang, siteKey: crumbSiteKey || undefined, path: "" });
  const categoryParam = new URLSearchParams(location.search).get("category") || "";
  const sectionParam = new URLSearchParams(location.search).get("section") || "";
  const filterLabel = categoryParam
    ? categoryParam
        .split(",")
        .map((part) => headingFromSlug(part))
        .filter(Boolean)
        .join(", ")
    : sectionParam === "events"
      ? t("public.events")
      : sectionParam === "services"
        ? t("public.services", { defaultValue: "Szolgáltatások" })
        : "";
  const named = (title: string, pending = false): ViewHeading => ({
    title,
    crumbs: null,
    pending,
  });
  const fromCollection = (
    location.state as { collection?: { slug?: string; title?: string } } | null
  )?.collection;
  const fromCollectionTrail = (pageName: string): ViewHeading | null => {
    const slug = fromCollection?.slug || "";
    const label = fromCollection?.title || "";
    if (!pageName || !slug || !label) return null;
    return {
      title: pageName,
      crumbs: [
        { label, to: `/${lang}/${slug}` },
        { label: pageName },
      ],
      pending: false,
    };
  };

  /**
   * Region → optional town → current page.
   * Region step links to region home (towns index when multi-town, else explore).
   * Town step must land on the town list, never the platform marketing `/{lang}` root.
   */
  const trail = (
    pageName: string,
    opts?: { townSlug?: string; townLabel?: string; includeRegion?: boolean }
  ): ViewHeading => {
    if (!pageName) return named("", true);
    const townKey = opts?.townSlug || "";
    const listed =
      townKey && towns.data?.towns.find((item) => item.slug === townKey)?.name;
    const townLabel = opts?.townLabel || listed || "";
    if (townKey && !townLabel && towns.isPending) {
      return named("", true);
    }
    const crumbs: ViewCrumb[] = [];
    const showRegion = opts?.includeRegion !== false && !!regionName;
    if (showRegion) {
      crumbs.push({
        label: regionName,
        to: regionHome,
      });
    }
    if (townKey && townLabel && crumbSiteKey) {
      crumbs.push({
        label: townLabel,
        // Never go through buildUrl host-shortening — that collapsed town → /{lang}.
        to: townExploreHref(lang, crumbSiteKey, townKey),
      });
    }
    crumbs.push({ label: pageName });
    return { title: pageName, crumbs, pending: false };
  };

  if (effectiveEventSlug) {
    if (resolvedType === "event" && event.data?.name) {
      const back = fromCollectionTrail(event.data.name);
      if (back) return back;
      return trail(event.data.name, {
        townSlug: detailTownSlug || undefined,
        townLabel: detailTownName || undefined,
      });
    }
    if (resolved.isError || event.isError || (resolved.data && resolvedType !== "event")) {
      return named(regionName);
    }
    return named("", true);
  }

  if (effectivePlaceSlug) {
    if (resolvedType === "place" && place.data?.name) {
      const back = fromCollectionTrail(place.data.name);
      if (back) return back;
      return trail(place.data.name, {
        townSlug: detailTownSlug || undefined,
        townLabel: detailTownName || undefined,
      });
    }
    if (resolved.isError || place.isError || (resolved.data && resolvedType !== "place")) {
      return named(regionName);
    }
    return named("", true);
  }

  if (collectionSlug) {
    if (collection.data?.title) return named(formatPublicHeading(collection.data.title));
    if (collection.isPending) return named("", true);
    return named(regionName);
  }

  if (townSlug) {
    const town = towns.data?.towns.find((item) => item.slug === townSlug);
    if (town?.name) {
      if (filterLabel) {
        return trail(filterLabel, { townSlug, townLabel: town.name });
      }
      // Település page: region step-back when the region has a name.
      if (regionName) {
        return trail(town.name, { includeRegion: true });
      }
      // Town known but region label still hydrating — wait so the logo does not flash first.
      if (!platformSettings) return named("", true);
      return named(town.name);
    }
    if (towns.isPending || (ambiguousSlug && resolved.isPending)) return named("", true);
    return named(regionName);
  }

  if (filterLabel && regionName) return trail(filterLabel);
  return named(regionName);
}
