/**
 * Public place/service/event list with infinite scroll.
 * CLS: initial load and "fetch next page" use PublicCardSkeletonGrid sized to the
 * in-flight batch only (aspect-ratio / min-height reserved in list-card CSS) — never
 * a full-list blank void.
 */
import { useState, useEffect, useRef, useMemo } from "react";
import { useLocation, useSearchParams, Link } from "react-router-dom";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useRouteCtx } from "../app/useRouteCtx";
import { useViewTitle } from "../app/viewTitle";
import {
  getPlaces,
  getEvents,
  getExploreCollections,
  getPublicTowns,
  type Event,
  getPlatformSettings,
} from "../api/places.api";
import type { Place } from "../types/place";
import { PlaceCard } from "../ui/place/PlaceCard";
import { EventGridCard } from "../ui/event/EventGridCard";
import "../styles/list-card.css";
import { MapFilters } from "./MapFilters";
import { PublicSearchField } from "./PublicSearchField";
import { FloatingHeader } from "./FloatingHeader";
import { HAS_MULTIPLE_SITES } from "../app/config";
import { PublicCardSkeletonGrid, PublicSkeletonBlock } from "./PublicSkeleton";
import { ImageWithSkeleton } from "./ImageWithSkeleton";
import { EmptyResults } from "./EmptyResults";
import { SafeHtml } from "./SafeHtml";
import { useFiltersStore } from "../stores/useFiltersStore";
import { hasVisibleHtml } from "../utils/hasVisibleHtml";
import { sanitizeImageUrl } from "../utils/urlValidation";
import { isPlaceholderImageUrl } from "../seo/cloudinaryImage";
import { buildUrl, categoryKey, categorySelected, townExploreHref } from "../app/urls";
import { collectionSlugFromPath } from "../app/entityPaths";
import { formatPublicHeading, samePublicHref } from "../utils/publicHeading";
import { filterExploreChipsForPage } from "../utils/listChipTopic";

interface PlacesListViewProps {
  onMapViewClick: () => void;
  /** Keep settlement map URLs when list is scoped to a town. */
  mapTownSlug?: string | null;
  selectedCategories?: string[];
  selectedPriceBands?: string[];
  onCategoriesChange?: (categories: string[]) => void;
  onPriceBandsChange?: (priceBands: string[]) => void;
  isOpenNow?: boolean;
  hasEventToday?: boolean;
  within30Minutes?: boolean;
  rainSafe?: boolean;
  onOpenNowChange?: (value: boolean) => void;
  onHasEventTodayChange?: (value: boolean) => void;
  onWithin30MinutesChange?: (value: boolean) => void;
  onRainSafeChange?: (value: boolean) => void;
}

const ITEMS_PER_PAGE = 12;

export function PlacesListView({
  onMapViewClick,
  mapTownSlug = null,
  selectedCategories: propSelectedCategories,
  selectedPriceBands: propSelectedPriceBands,
  onCategoriesChange: propOnCategoriesChange,
  onPriceBandsChange: propOnPriceBandsChange,
  isOpenNow: propIsOpenNow,
  hasEventToday: propHasEventToday,
  within30Minutes: propWithin30Minutes,
  rainSafe: propRainSafe,
  onOpenNowChange: propOnOpenNowChange,
  onHasEventTodayChange: propOnHasEventTodayChange,
  onWithin30MinutesChange: propOnWithin30MinutesChange,
  onRainSafeChange: propOnRainSafeChange,
}: PlacesListViewProps) {
  const { t } = useTranslation();
  const { lang, siteKey } = useRouteCtx();
  const location = useLocation();
  const viewTitle = useViewTitle();
  const currentListHref = `${location.pathname}${location.search}`;

  const storeFilters = useFiltersStore();
  const selectedCategories = propSelectedCategories ?? storeFilters.selectedCategories;
  const selectedPriceBands = propSelectedPriceBands ?? storeFilters.selectedPriceBands;
  const isOpenNow = propIsOpenNow ?? storeFilters.isOpenNow;
  const hasEventToday = propHasEventToday ?? storeFilters.hasEventToday;
  const within30Minutes = propWithin30Minutes ?? storeFilters.within30Minutes;
  const rainSafe = propRainSafe ?? storeFilters.rainSafe;
  const userLocation = storeFilters.userLocation;

  const setSelectedCategories = propOnCategoriesChange ?? storeFilters.setSelectedCategories;
  const setSelectedPriceBands = propOnPriceBandsChange ?? storeFilters.setSelectedPriceBands;
  const setIsOpenNow = propOnOpenNowChange ?? storeFilters.setIsOpenNow;
  const setHasEventToday = propOnHasEventTodayChange ?? storeFilters.setHasEventToday;
  const setWithin30Minutes = propOnWithin30MinutesChange ?? storeFilters.setWithin30Minutes;
  const setRainSafe = propOnRainSafeChange ?? storeFilters.setRainSafe;

  const [searchQuery, setSearchQuery] = useState("");
  const [searchParams, setSearchParams] = useSearchParams();
  const sectionParam = searchParams.get("section");
  const section: "places" | "services" | "events" | null =
    sectionParam === "events" || sectionParam === "services" || sectionParam === "places"
      ? sectionParam
      : null;
  const setSection = (value: "places" | "services" | "events" | null) => {
    const next = new URLSearchParams(searchParams);
    if (value) next.set("section", value);
    else next.delete("section");
    setSearchParams(next, { replace: true });
  };
  const observerTarget = useRef<HTMLDivElement>(null);

  // Fetch places with infinite scroll
  const {
    data,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isLoading,
    isError,
    // error, // unused for now
  } = useInfiniteQuery({
    queryKey: [
      "places",
      lang,
      siteKey,
      selectedCategories,
      selectedPriceBands,
      searchQuery,
      section,
      mapTownSlug || null,
    ],
    queryFn: async ({ pageParam = 0 }) => {
      // Note: getPlaces now accepts arrays for OR logic filtering
      const categoryParam = selectedCategories.length > 0 ? selectedCategories : undefined;
      const priceBandParam = selectedPriceBands.length > 0 ? selectedPriceBands : undefined;

      const places = await getPlaces(
        lang,
        siteKey,
        categoryParam,
        priceBandParam,
        searchQuery || undefined,
        ITEMS_PER_PAGE,
        pageParam as number,
        section === "services" ? "service" : "place",
        mapTownSlug || undefined
      );

      return {
        places,
        nextOffset:
          places.length === ITEMS_PER_PAGE ? (pageParam as number) + ITEMS_PER_PAGE : undefined,
      };
    },
    getNextPageParam: (lastPage) => lastPage.nextOffset,
    initialPageParam: 0,
  });

  const allPlaces = data?.pages.flatMap((page) => page.places) ?? [];

  // Fetch events for context-based filters + pinned rows in the list.
  // Gate first paint on this too — otherwise pinned events prepend after
  // places render and shove the grid (large CLS on explore).
  const { data: eventsData = [], isPending: isEventsPending } = useQuery({
    queryKey: ["events", lang, siteKey],
    queryFn: () => getEvents(lang, siteKey ?? "", undefined, undefined, 100, 0),
    staleTime: 5 * 60 * 1000, // 5 minutes
  });

  // Fetch site settings for placeholder image (shares cache with SiteLayout)
  const { data: platformSettings, isPending: isPlatformSettingsPending } = useQuery({
    queryKey: ["platformSettings", lang, siteKey],
    queryFn: ({ signal }) => getPlatformSettings(lang, siteKey, { signal }),
    staleTime: 5 * 60 * 1000, // 5 minutes
  });

  const { data: townsPayload } = useQuery({
    queryKey: ["publicTowns", lang, siteKey],
    queryFn: () => getPublicTowns(lang, siteKey || "default"),
    enabled: !!siteKey,
    staleTime: 5 * 60 * 1000,
  });
  const townPickerTowns =
    !mapTownSlug && (townsPayload?.towns?.length || 0) > 1 ? townsPayload!.towns : [];
  const regionListHref = buildUrl({ lang, siteKey: siteKey || undefined, path: "" });

  // Get user location for "within30Minutes" filter
  useEffect(() => {
    if (within30Minutes && navigator.geolocation && !userLocation) {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          storeFilters.setUserLocation({
            lat: position.coords.latitude,
            lng: position.coords.longitude,
          });
        },
        (error) => {
          console.warn("Geolocation error:", error);
        },
        { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 }
      );
    }
  }, [within30Minutes, userLocation, storeFilters]);

  // Helper function to calculate distance in km using Haversine formula
  const calculateDistance = (lat1: number, lng1: number, lat2: number, lng2: number): number => {
    const R = 6371; // Earth's radius in km
    const dLat = ((lat2 - lat1) * Math.PI) / 180;
    const dLng = ((lng2 - lng1) * Math.PI) / 180;
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos((lat1 * Math.PI) / 180) *
        Math.cos((lat2 * Math.PI) / 180) *
        Math.sin(dLng / 2) *
        Math.sin(dLng / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
  };

  // Helper function to check if place is open now
  const isPlaceOpenNow = (place: Place): boolean => {
    if (!place.openingHours || place.openingHours.length === 0) return false;

    const now = new Date();
    const currentDayOfWeek = (now.getDay() + 6) % 7; // Convert Sunday (0) to last (6), Monday (1) to 0, etc.
    const currentTime = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;

    // Find today's opening hours
    const todayHours = place.openingHours.find((oh) => oh.dayOfWeek === currentDayOfWeek);

    if (!todayHours) return false;
    if (todayHours.isClosed) return false;
    if (!todayHours.openTime || !todayHours.closeTime) return false;

    // Check if current time is between open and close time
    return currentTime >= todayHours.openTime && currentTime <= todayHours.closeTime;
  };

  // Helper function to check if place has event today
  const hasEventTodayForPlace = (placeId: string | null | undefined): boolean => {
    if (!eventsData || !placeId) return false;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);

    return eventsData.some((event) => {
      if (event.placeId !== placeId) return false;
      const eventStart = new Date(event.startDate);
      const eventEnd = event.endDate ? new Date(event.endDate) : eventStart;
      return eventStart < tomorrow && eventEnd >= today;
    });
  };

  // Helper function to check if place is within 10 minutes walking distance (~1 km)
  const isWithin10MinutesWalk = (place: Place): boolean => {
    if (!within30Minutes || !userLocation || !place.location) return false;
    const distance = calculateDistance(
      userLocation.lat,
      userLocation.lng,
      place.location.lat,
      place.location.lng
    );
    return distance <= 1; // 1 km ≈ 10 minutes walking at average pace
  };

  // Helper function to check if place is rain-safe
  // A place is rain-safe if it has at least one event today that is rain-safe
  const isRainSafe = (place: Place): boolean => {
    if (!rainSafe || !eventsData || !place.id) return false;

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);

    // Check if place has a rain-safe event today
    return eventsData.some((event) => {
      if (event.placeId !== place.id) return false;
      if (!event.isRainSafe) return false;

      const eventStart = new Date(event.startDate);
      const eventEnd = event.endDate ? new Date(event.endDate) : eventStart;
      return eventStart < tomorrow && eventEnd >= today;
    });
  };

  // Filter places based on context filters. Category/price are also applied
  // client-side so a stale page cache cannot mix other categories into the list.
  const places = useMemo(() => {
    const priceSet = new Set(selectedPriceBands.map((id) => id.toLowerCase()));
    return allPlaces.filter((place) => {
      if (
        section !== "services" &&
        section !== "events" &&
        !categorySelected(selectedCategories, place.category)
      ) {
        return false;
      }
      if (priceSet.size > 0) {
        const priceId = (place.priceBandId || place.priceBand || "").toLowerCase();
        if (!priceSet.has(priceId)) return false;
      }
      if (isOpenNow && !isPlaceOpenNow(place)) return false;
      if (hasEventToday && !hasEventTodayForPlace(place.id)) return false;
      if (within30Minutes && !isWithin10MinutesWalk(place)) return false;
      if (rainSafe && !isRainSafe(place)) return false;
      return true;
    });
  }, [
    allPlaces,
    section,
    selectedCategories,
    selectedPriceBands,
    isOpenNow,
    hasEventToday,
    within30Minutes,
    rainSafe,
    userLocation,
    eventsData,
  ]);

  // Fetch events (filtered and deduplicated)
  const events = useMemo(() => {
    const now = new Date();
    const filtered = eventsData.filter((event) => {
      if (event.endDate) {
        return new Date(event.endDate) >= now;
      }
      return new Date(event.startDate) >= now;
    });

    // Deduplicate events by ID and slug (in case backend returns duplicates with/without slugs)
    // Prefer events with valid slugs (slug !== id) over those without
    const seenById = new Map<string, Event>();
    const seenBySlug = new Map<string, Event>(); // Also track by slug to catch duplicates with different IDs

    filtered.forEach((event) => {
      const hasValidSlug = event.slug && event.slug !== event.id;

      // Check for duplicate by ID
      const existingById = seenById.get(event.id);
      if (existingById) {
        // Duplicate ID found - prefer the one with a valid slug
        const existingHasValidSlug = existingById.slug && existingById.slug !== existingById.id;

        if (hasValidSlug && !existingHasValidSlug) {
          // Current event has valid slug, existing doesn't - replace
          seenById.set(event.id, event);
          if (hasValidSlug) {
            seenBySlug.set(event.slug, event);
          }
        }
        // Otherwise keep existing (do nothing)
        return; // Skip this duplicate
      }

      // Check for duplicate by slug (if valid slug)
      if (hasValidSlug) {
        const existingBySlug = seenBySlug.get(event.slug);
        if (existingBySlug) {
          // Same slug but different ID - prefer the one with valid slug over ID fallback
          const existingHasValidSlug =
            existingBySlug.slug && existingBySlug.slug !== existingBySlug.id;
          if (hasValidSlug && !existingHasValidSlug) {
            // Current has valid slug, existing doesn't - replace
            seenById.delete(existingBySlug.id);
            seenById.set(event.id, event);
            seenBySlug.set(event.slug, event);
          }
          // Otherwise keep existing (do nothing)
          return; // Skip this duplicate
        }
      }

      // New event - add it
      seenById.set(event.id, event);
      if (hasValidSlug) {
        seenBySlug.set(event.slug, event);
      }
    });

    return Array.from(seenById.values());
  }, [eventsData]);

  // Combine places and events, sort by date (pinned events first, then by start date)
  const combinedItems = useMemo(() => {
    // Additional deduplication check - ensure no duplicate events by ID
    const eventIds = new Set<string>();
    const uniqueEvents = events.filter((event) => {
      if (eventIds.has(event.id)) {
        return false; // Skip duplicate
      }
      if (mapTownSlug && event.townSlug !== mapTownSlug) return false;
      if (section === "events" && !categorySelected(selectedCategories, event.category)) {
        return false;
      }
      eventIds.add(event.id);
      return true;
    });

    const pinnedEvents = uniqueEvents.filter((e) => e.isPinned);
    const regularEvents = uniqueEvents.filter((e) => !e.isPinned);
    const eventItems = [
      ...pinnedEvents.map((event) => ({
        type: "event" as const,
        data: event,
        sortDate: new Date(event.startDate),
      })),
      ...regularEvents.map((event) => ({
        type: "event" as const,
        data: event,
        sortDate: new Date(event.startDate),
      })),
    ];
    if (section === "events") return eventItems;

    // Use a fixed date for places (far in the past) so events are sorted by date and appear first
    const placesDefaultDate = new Date(2000, 0, 1);
    const visiblePlaces = places.filter((place) =>
      section === "services" ? place.categoryKind === "service" : (place.categoryKind ?? "place") !== "service"
    );
    // A place category (for example Szállás) is a place filter. Events stay on the
    // unfiltered places list and on the events tab, and must not be merged back in.
    if (section != null || selectedCategories.length > 0) {
      return visiblePlaces.map((place) => ({
        type: "place" as const,
        data: place,
        sortDate: placesDefaultDate,
      }));
    }

    // Create a combined array with type information
    const items: Array<{ type: "place" | "event"; data: Place | Event; sortDate: Date }> = [
      ...visiblePlaces.map((place) => ({
        type: "place" as const,
        data: place,
        sortDate: placesDefaultDate,
      })),
      ...regularEvents.map((event) => ({
        type: "event" as const,
        data: event,
        sortDate: new Date(event.startDate),
      })),
    ];

    // Sort by date (newest first)
    items.sort((a, b) => b.sortDate.getTime() - a.sortDate.getTime());

    // Prepend pinned events at the top
    return [
      ...pinnedEvents.map((event) => ({
        type: "event" as const,
        data: event,
        sortDate: new Date(event.startDate),
      })),
      ...items,
    ];
  }, [places, events, section, selectedCategories, mapTownSlug]);

  const listIntroHtml = platformSettings?.site?.listIntroHtml;
  // Seed used to copy hero/picsum into listIntroImage; ImageWithSkeleton then
  // swapped picsum for /marketing/map-szeged — a huge unintended map on the list.
  const listIntroImageRaw = sanitizeImageUrl(platformSettings?.site?.listIntroImage);
  const listIntroImage =
    listIntroImageRaw && !isPlaceholderImageUrl(listIntroImageRaw) ? listIntroImageRaw : null;
  const townRecord = mapTownSlug
    ? townsPayload?.towns?.find((town) => town.slug === mapTownSlug)
    : undefined;
  const listName = townRecord?.name || viewTitle || platformSettings?.site?.name || "";
  const customIntro = mapTownSlug
    ? hasVisibleHtml(townRecord?.description) ? townRecord?.description || "" : ""
    : hasVisibleHtml(listIntroHtml) ? listIntroHtml || "" : "";
  const listLead = listName
    ? t("public.explore.listLead", { name: listName })
    : "";
  const showListIntro = Boolean(customIntro || listLead);
  const currentCollectionSlug = collectionSlugFromPath(location.pathname) || "";
  const pageCategoryKeys = useMemo(
    () =>
      selectedCategories
        .map((item) => categoryKey(item))
        .filter(Boolean),
    [selectedCategories]
  );
  const { data: exploreCollections = [] } = useQuery({
    queryKey: [
      "exploreCollections",
      lang,
      siteKey,
      mapTownSlug || "",
      currentCollectionSlug || "",
      pageCategoryKeys.join(","),
    ],
    queryFn: () =>
      getExploreCollections(
        lang,
        siteKey || "default",
        mapTownSlug,
        currentCollectionSlug || null,
        {
          excludeTownSlug: mapTownSlug || null,
          excludeCategoryKeys: pageCategoryKeys,
        }
      ),
    // Town list: town chips (API falls back to region). Region list: region chips.
    enabled: !!siteKey,
    staleTime: 5 * 60 * 1000,
  });
  const listCollectionChips = useMemo(
    () =>
      filterExploreChipsForPage(
        exploreCollections.map((item) => ({
          ...item,
          href: buildUrl({ lang, path: item.slug }),
        })),
        {
          href: currentListHref,
          townSlug: mapTownSlug,
          townName: townRecord?.name || null,
          categoryKeys: pageCategoryKeys,
        },
        samePublicHref
      ),
    [
      exploreCollections,
      lang,
      currentListHref,
      mapTownSlug,
      townRecord?.name,
      pageCategoryKeys,
    ]
  );
  const discoverHeading = useMemo(() => {
    const name = formatPublicHeading(viewTitle || platformSettings?.siteName || "");
    if (!name) return formatPublicHeading(t("public.explore.title"));
    return formatPublicHeading(
      t("public.explore.siteTitle", {
        name,
        defaultValue: "{{name}} felfedezése",
      })
    );
  }, [viewTitle, platformSettings?.siteName, t]);

  // Intersection Observer for infinite scroll
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && hasNextPage && !isFetchingNextPage) {
          fetchNextPage();
        }
      },
      { threshold: 0.1 }
    );

    const currentTarget = observerTarget.current;
    if (currentTarget) {
      observer.observe(currentTarget);
    }

    return () => {
      if (currentTarget) {
        observer.unobserve(currentTarget);
      }
    };
  }, [fetchNextPage, hasNextPage, isFetchingNextPage]);

  const renderDiscoverControls = (inIntro: boolean) => (
    <div
      className={`places-discover__controls${inIntro ? " is-in-intro" : ""}`}
    >
      <div className="places-discover__form">
        <PublicSearchField
          id="places-discover-search"
          className="places-discover__search-wrap"
          placeholder={t("public.searchPlaces") || "Keresés..."}
          label={t("public.searchPlaces") || t("common.search")}
          value={searchQuery}
          onChange={setSearchQuery}
        />
        <div className="places-discover__filters">
          <MapFilters
            variant="toolbar"
            selectedCategories={selectedCategories}
            selectedPriceBands={selectedPriceBands}
            onCategoriesChange={setSelectedCategories}
            onPriceBandsChange={setSelectedPriceBands}
            isOpenNow={isOpenNow}
            hasEventToday={hasEventToday}
            within30Minutes={within30Minutes}
            rainSafe={rainSafe}
            onOpenNowChange={setIsOpenNow}
            onHasEventTodayChange={setHasEventToday}
            onWithin30MinutesChange={setWithin30Minutes}
            onRainSafeChange={setRainSafe}
            section={section}
            onSectionChange={setSection}
            lang={lang}
          />
        </div>
        {townPickerTowns.length > 0 ? (
          <div
            className="places-discover__towns"
            role="navigation"
            aria-label={t("public.region.townsHeading")}
          >
            {!samePublicHref(regionListHref, currentListHref) ? (
              <Link to={regionListHref} className="places-discover__town-chip">
                {t("public.region.allTowns") || t("public.region.townsHeading")}
              </Link>
            ) : (
              <span className="places-discover__town-chip is-active" aria-current="page">
                {t("public.region.allTowns") || t("public.region.townsHeading")}
              </span>
            )}
            {townPickerTowns.map((town) => {
              const href = townExploreHref(lang, siteKey || "", town.slug);
              if (samePublicHref(href, currentListHref)) {
                return (
                  <span
                    key={town.id}
                    className="places-discover__town-chip is-active"
                    aria-current="page"
                  >
                    {formatPublicHeading(town.name)}
                  </span>
                );
              }
              return (
                <Link key={town.id} to={href} className="places-discover__town-chip">
                  {formatPublicHeading(town.name)}
                </Link>
              );
            })}
          </div>
        ) : null}
      </div>
    </div>
  );

  return (
    <>
      <FloatingHeader visitorAuth onMapViewClick={onMapViewClick} mapTownSlug={mapTownSlug} />
      <style>{`
        /* Spacing scale: 8 / 12 / 16 / 24 */
        .places-discover {
          --pd-1: 8px;
          --pd-2: 12px;
          --pd-3: var(--hl-public-pad-x, 16px);
          --pd-4: 24px;
          --pd-5: 32px;
          min-height: 100vh;
          background: transparent;
          padding: var(--hl-nav-clearance, clamp(80px, 8vw, 96px)) var(--pd-3) var(--pd-5);
        }
        .places-discover__heading {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 16px 24px;
          flex-wrap: wrap;
          margin: 0 0 var(--pd-3);
        }
        .places-discover__title {
          margin: 0;
          min-height: 1.2em;
          font-size: clamp(28px, 2.2vw, 44px);
          font-weight: 700;
          font-family: var(--font-heading);
          color: var(--hl-ink-strong);
          letter-spacing: -0.02em;
          word-wrap: break-word;
          overflow-wrap: break-word;
        }
        .places-discover__chrome-skel {
          display: flex;
          flex-direction: column;
          gap: var(--pd-3);
          margin: 0 0 clamp(28px, 4vw, 40px);
        }
        /* Match no-intro controls height (search + filters). A tall intro
           skeleton caused ~0.5 CLS on sites without listIntroHtml. */
        .places-discover__chrome-skel-card {
          display: flex;
          flex-direction: column;
          gap: var(--pd-3);
        }
        .places-discover__intro {
          display: grid;
          gap: var(--pd-3);
          margin: 0 0 clamp(28px, 4vw, 40px);
          padding: var(--pd-3);
          border-radius: var(--hl-radius-card, 14px);
          background: var(--hl-card);
          border: 1px solid var(--hl-line-on-card, rgba(27, 23, 48, 0.1));
          box-shadow: 0 10px 24px rgba(0, 0, 0, 0.16);
          color: var(--hl-ink-on-card, var(--hl-ink, #1b1730));
        }
        .places-discover__intro-media {
          position: relative;
          margin: 0;
          border-radius: 10px;
          overflow: hidden;
          aspect-ratio: 16 / 9;
          background: rgba(27, 23, 48, 0.06);
        }
        .places-discover__intro-media > div,
        .places-discover__intro-media img {
          position: absolute;
          inset: 0;
          display: block;
          width: 100%;
          height: 100%;
          object-fit: cover;
        }
        .places-discover__intro-main {
          display: flex;
          flex-direction: column;
          gap: var(--pd-3);
          min-width: 0;
          width: 100%;
          max-width: none;
        }
        .places-discover__intro-copy {
          width: 100%;
          max-width: none;
          font-family: var(--font-body);
          font-size: clamp(17px, 2.4vw, 19px);
          line-height: 1.6;
          color: var(--hl-ink-on-card, var(--hl-ink, #1b1730));
        }
        .places-discover__intro-copy :is(p, ul, ol) {
          margin: 0 0 0.75em;
        }
        .places-discover__intro-copy :is(p, ul, ol):last-child {
          margin-bottom: 0;
        }
        .places-discover__intro-copy a {
          color: var(--hl-accent, #c45c26);
        }
        .places-discover__towns {
          display: flex;
          flex-wrap: wrap;
          gap: 8px;
          margin-top: var(--pd-2);
          padding-top: 2px;
        }
        .places-discover__town-chip {
          display: inline-flex;
          align-items: center;
          min-height: 36px;
          padding: 0 14px;
          border-radius: 999px;
          border: 1px solid rgba(27, 23, 48, 0.12);
          background: rgba(255, 253, 249, 0.92);
          color: var(--hl-ink, #1b1730);
          font-family: var(--font-body);
          font-size: 14px;
          font-weight: 600;
          line-height: 1;
          text-decoration: none;
          transition: background 0.15s ease, border-color 0.15s ease, color 0.15s ease;
        }
        .places-discover__town-chip:hover {
          border-color: rgba(27, 23, 48, 0.22);
          background: #fff;
        }
        .places-discover__town-chip.is-active {
          border-color: rgba(27, 23, 48, 0.28);
          background: var(--hl-ink, #1b1730);
          color: #fffdf9;
        }
        @media (min-width: 720px) {
          .places-discover__intro.has-image {
            grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.1fr);
            align-items: start;
          }
          .places-discover__intro.has-image .places-discover__intro-media {
            aspect-ratio: 4 / 3;
          }
        }
        .places-discover__form {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 8px;
          width: 100%;
          min-width: 0;
          max-width: 100%;
          box-sizing: border-box;
          padding: 10px 12px;
          border-radius: 14px;
          background: var(--hl-card, #fffdf9);
          border: 1px solid var(--hl-line-on-card, rgba(27, 23, 48, 0.1));
          box-shadow: 0 8px 20px rgba(0, 0, 0, 0.1);
        }
        .places-discover__controls {
          display: flex;
          flex-direction: column;
          gap: var(--pd-3);
        }
        .places-discover__controls:not(.is-in-intro) {
          margin-bottom: clamp(20px, 3vw, 28px);
        }
        .places-discover__intro .places-discover__controls {
          margin-top: var(--pd-1);
          padding-top: var(--pd-3);
          border-top: 1px solid var(--hl-line-on-card, rgba(27, 23, 48, 0.1));
        }
        .places-discover__intro .places-discover__form {
          padding: 0;
          border: 0;
          box-shadow: none;
          background: transparent;
        }
        .places-discover__search-wrap {
          flex: 0 1 340px;
          width: 340px;
          max-width: 100%;
        }
        .places-discover__search-wrap .hl-search__input,
        .places-discover__filters .map-filters-inline--toolbar .map-dock__chip {
          height: 48px;
          min-height: 48px;
          box-sizing: border-box;
        }
        .places-discover__filters .map-filters-inline--toolbar .map-dock__chip {
          display: inline-flex;
          align-items: center;
          padding-top: 0;
          padding-bottom: 0;
        }
        .places-discover__filters {
          display: contents;
        }
        .places-discover__filters .map-filters-inline--toolbar {
          background: transparent;
          border: 0;
          box-shadow: none;
          backdrop-filter: none;
          -webkit-backdrop-filter: none;
          padding: 0;
          border-radius: 0;
        }
        .places-discover__filters .map-filters-inline--toolbar,
        .places-discover__filters .map-filters-inline--toolbar .map-dock__filter-row,
        .places-discover__filters .map-filters-inline--toolbar .map-dock__filter-group {
          display: contents;
        }
        /* Keep quick filters as one box so margin before Most nyitva survives display:contents. */
        .places-discover__filters .map-filters-inline--toolbar .map-dock__filter-group--quick {
          display: inline-flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 8px;
          margin-inline-start: 16px;
        }
        .places-discover__filters .map-filters-inline--toolbar .map-dock__chip,
        .places-discover__filters .map-filters-inline--toolbar .map-dock__chip-label {
          font-family: "Source Sans 3", Inter, system-ui, sans-serif;
          font-size: 13px;
          font-weight: 650;
          padding: 0 14px;
          border-radius: 8px;
          color: var(--hl-ink, #1b1730);
        }
        .places-discover__filters .map-filters-inline--toolbar .map-dock__chip-label {
          min-height: 0;
          padding: 0 2px 0 8px;
          border: 0;
          background: transparent;
          color: #6d6578;
          font-size: 12px;
          font-weight: 700;
          letter-spacing: 0.04em;
          text-transform: uppercase;
        }
        .places-discover__filters .map-filters-inline--toolbar .map-dock__chip[aria-pressed="true"] {
          background: var(--hl-navy, #1b1730);
          border-color: var(--hl-navy, #1b1730);
          color: #fff;
        }
        @media (max-width: 640px) {
          .places-discover,
          .places-discover__controls {
            min-width: 0;
            max-width: 100%;
          }
          .places-discover__search-wrap {
            flex: 1 1 100%;
            width: 100%;
          }
          .places-discover__form {
            align-items: stretch;
            justify-content: flex-start;
          }
          .places-discover__filters .map-filters-inline--toolbar,
          .places-discover__filters .map-filters-inline--toolbar .map-dock__filter-row,
          .places-discover__filters .map-filters-inline--toolbar .map-dock__filter-group,
          .places-discover__filters .map-filters-inline--toolbar .map-dock__filter-group--kind {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            align-content: flex-start;
            justify-content: flex-start;
            width: 100%;
            min-width: 0;
            max-width: 100%;
            gap: 8px;
            margin: 0;
            padding: 0;
          }
          .places-discover__filters .map-filters-inline--toolbar .map-dock__filter-group,
          .places-discover__filters .map-filters-inline--toolbar .map-dock__filter-group--kind,
          .places-discover__filters .map-filters-inline--toolbar .map-dock__filter-group--quick {
            flex: 1 1 100%;
          }
          .places-discover__filters .map-filters-inline--toolbar .map-dock__filter-group--quick {
            margin-inline-start: 0;
            margin-block-start: 8px;
          }
          .places-discover__filters .map-filters-inline--toolbar .map-dock__chip-label {
            margin: 0;
            padding: 0;
          }
          .places-discover__filters .map-filters-inline--toolbar .map-dock__chip,
          .places-discover__filters .map-filters-inline--toolbar .map-dock__chip-label {
            max-width: 100%;
            min-width: 0;
            white-space: normal;
          }
          .places-discover__filters .map-filters-inline--toolbar .map-dock__chip-label {
            flex: 1 0 100%;
          }
        }
        .places-discover__filters .map-filters-inline__clear {
          align-self: flex-start;
          min-height: 32px;
          padding: 0 4px;
          border: 0;
          background: transparent;
          color: var(--hl-accent, #c45c26);
          font: inherit;
          font-size: 14px;
          font-weight: 700;
          cursor: pointer;
        }
        .places-list {
          container-type: inline-size;
          container-name: places;
        }
        .places-grid {
          display: grid;
          grid-template-columns: 1fr;
          gap: clamp(16px, 1.6vw, 24px);
          margin-bottom: var(--pd-5);
          width: 100%;
          max-width: 100%;
          min-height: 280px;
        }
        .places-grid > * {
          width: 100%;
          max-width: 100%;
          min-width: 0;
        }
        .places-grid > * > article {
          max-width: 100%;
          min-width: 0;
        }
        @container (min-width: 680px) {
          .places-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
        }
        @container (min-width: 1040px) {
          .places-grid {
            grid-template-columns: repeat(3, minmax(0, 1fr));
          }
        }
        .places-discover__collections { margin: 0 0 0 auto; }
        .places-discover__collections ul {
          display: flex;
          flex-wrap: wrap;
          justify-content: flex-end;
          gap: 8px;
          margin: 0;
          padding: 0;
          list-style: none;
        }
        @media (max-width: 720px) {
          .places-discover__heading {
            align-items: flex-start;
            flex-direction: column;
          }
          .places-discover__collections {
            margin-left: 0;
          }
          .places-discover__collections ul {
            justify-content: flex-start;
          }
        }
        .places-discover__collections a {
          display: inline-block;
          padding: 6px 12px;
          border-radius: 999px;
          background: #fff;
          color: var(--hl-ink, #1b1730);
          text-decoration: none;
          border: 1px solid var(--hl-line-on-card, rgba(27, 23, 48, 0.16));
        }
        .places-discover__collections a:hover,
        .places-discover__collections a:focus-visible {
          color: var(--hl-accent, #c45c26);
          border-color: var(--hl-accent, #c45c26);
        }
        @container (min-width: 1400px) {
          .places-grid {
            grid-template-columns: repeat(4, minmax(0, 1fr));
          }
        }
      `}</style>
      <div className="places-discover">
        <div className="places-list hl-public-width">
          <div className="places-discover__heading">
          <h1 className="places-discover__title">{discoverHeading}</h1>
          {listCollectionChips.length > 0 ? (
            <nav className="places-discover__collections" aria-label={t("public.explore.collectionsLabel")}>
              <ul>
                {listCollectionChips.map((item) => (
                  <li key={item.slug}>
                    <Link
                      to={buildUrl({ lang, path: item.slug })}
                      state={{
                        collection: {
                          slug: item.slug,
                          title: formatPublicHeading(item.title),
                        },
                      }}
                    >
                      {formatPublicHeading(item.title)}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ) : null}
          </div>
          {/* Hold discover chrome until site settings settle so listIntro
              does not insert a large block under the title after first paint. */}
          {isPlatformSettingsPending ? (
            <div
              className="places-discover__chrome-skel"
              role="status"
              aria-busy="true"
              aria-label={t("common.loading")}
            >
              <div className="places-discover__chrome-skel-card">
                <PublicSkeletonBlock style={{ height: 44, width: "100%", borderRadius: 12 }} />
                <PublicSkeletonBlock
                  style={{ height: 240, width: "100%", borderRadius: 14 }}
                />
              </div>
            </div>
          ) : showListIntro ? (
            <section
              className={`places-discover__intro${listIntroImage ? " has-image" : ""}`}
              aria-label={t("public.explore.introLabel", { defaultValue: "Bevezető" })}
            >
              {listIntroImage ? (
                <figure className="places-discover__intro-media">
                  <ImageWithSkeleton
                    src={listIntroImage}
                    alt=""
                    priority
                    width={960}
                    height={540}
                    sizes="(max-width: 720px) 92vw, 40vw"
                    style={{
                      width: "100%",
                      height: "100%",
                      objectFit: "cover",
                      objectPosition: "center top",
                      display: "block",
                    }}
                    skeletonStyle={{ borderRadius: 0 }}
                  />
                </figure>
              ) : null}
              <div className="places-discover__intro-main">
                {customIntro ? (
                  <SafeHtml html={customIntro} className="places-discover__intro-copy" />
                ) : (
                  <p className="places-discover__intro-copy">{listLead}</p>
                )}
              </div>
            </section>
          ) : null}
          {!isPlatformSettingsPending ? renderDiscoverControls(false) : null}

          {!isLoading && isError ? (
            <div style={{ textAlign: "center", padding: "40px 0", color: "#f87171" }}>
              {t("public.errorLoadingPlaces") || "Hiba a helyek betöltésekor"}
            </div>
          ) : (isLoading || isEventsPending) && places.length === 0 ? (
            <PublicCardSkeletonGrid
              count={ITEMS_PER_PAGE}
              variant="places"
              label={t("common.loading")}
            />
          ) : !isLoading && !isEventsPending && combinedItems.length === 0 ? (
            <EmptyResults
              title={
                section === "services"
                  ? t("public.noServices")
                  : section === "events"
                    ? t("public.noEvents")
                    : t("public.noPlacesFound")
              }
              description={
                section === "services" || section === "events"
                  ? undefined
                  : t("public.emptyResultsDefaultHint")
              }
            />
          ) : (
            <>
              <div className="places-grid">
                {combinedItems.map((item, index) => {
                  if (item.type === "place") {
                    const place = item.data as Place;
                    return (
                      <PlaceCard
                        key={place.slug || place.id}
                        place={place}
                        index={index}
                        showTownTag={!mapTownSlug}
                        listTownSlug={mapTownSlug}
                      />
                    );
                  } else {
                    const event = item.data as Event;
                    return (
                      <EventGridCard
                        key={event.id}
                        event={event}
                        index={index}
                        placeholderImage={platformSettings?.defaultEventPlaceholderCardImage}
                        showTownTag={!mapTownSlug}
                        listTownSlug={mapTownSlug}
                      />
                    );
                  }
                })}
              </div>
              {/* Only reserve space for the next batch while fetching — not blank void. */}
              {hasNextPage ? (
                <div ref={observerTarget} style={{ marginTop: 16, marginBottom: 24 }}>
                  {isFetchingNextPage ? (
                    <PublicCardSkeletonGrid
                      count={Math.min(ITEMS_PER_PAGE, 6)}
                      variant="places"
                      label={t("common.loading")}
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => fetchNextPage()}
                      style={{
                        display: "block",
                        margin: "8px auto 0",
                        minHeight: 44,
                        padding: "10px 22px",
                        borderRadius: 999,
                        border: "1px solid rgba(242, 244, 251, 0.28)",
                        background: "transparent",
                        color: "var(--hl-on-dark, #f2f4fb)",
                        fontWeight: 650,
                        cursor: "pointer",
                      }}
                    >
                      {t("public.loadMore")}
                    </button>
                  )}
                </div>
              ) : null}
            </>
          )}
        </div>
      </div>
    </>
  );
}
