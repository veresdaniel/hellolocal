// src/pages/HomePage.tsx
import { useState, useEffect, useLayoutEffect, useMemo, useRef, lazy, Suspense } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useRouteCtx } from "../app/useRouteCtx";
import { useHostScope } from "../app/hostScope";
import {
  getPlaces,
  getEvents,
  getMapSettings,
  getPlatformSettings,
  getPublicTowns,
  type PublicTown,
} from "../api/places.api";
import { useSeo } from "../seo/useSeo";
import { absoluteCanonical } from "../seo/canonical";
import { firstSentences, resolveSeoFields } from "../seo/resolveSeoFields";
import {
  generateOrganizationSchema,
  generateWebSiteSchema,
  robotsDirective,
} from "../seo/schemaOrg";
import { usePublishedLanguages } from "../hooks/useContentLanguages";
import { Header } from "../ui/layout/Header";
import { buildUrl, categorySelected } from "../app/urls";
import { formatPublicHeading } from "../utils/publicHeading";
import {
  isExploreViewSegment,
  isMapViewSegment,
  isReservedPublicSegment,
  mapViewSegment,
  placeEntityPath,
  townEntityPath,
  townSlugFromPath,
} from "../app/entityPaths";
import { useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { NotFoundPage } from "./NotFoundPage";
import { HAS_MULTIPLE_SITES, type Lang} from "../app/config";
import { BREAKPOINTS } from "../utils/viewport";
import { PublicListSkeleton } from "../components/PublicSkeleton";
import { ErrorState } from "../components/ErrorState";
import { formatDate } from "../utils/formatDateTime";
import { useFiltersStore } from "../stores/useFiltersStore";
import { useViewStore } from "../stores/useViewStore";
import { useMapViewportLock } from "../hooks/useMapViewportLock";
const PlacesListView = lazy(() =>
  import("../components/PlacesListView").then((m) => ({ default: m.PlacesListView }))
);
const MapDock = lazy(() =>
  import("../components/MapDock").then((m) => ({ default: m.MapDock }))
);
const SiteLanding = lazy(() =>
  import("../components/SiteLanding").then((m) => ({ default: m.SiteLanding }))
);
const RegionTownsIndex = lazy(() =>
  import("../components/RegionTownsIndex").then((m) => ({ default: m.RegionTownsIndex }))
);
import {
  clearExploreRequest,
  openSiteExplore,
  peekExploreRequest,
  readSiteLanding,
} from "../utils/siteLanding";
import { usePublicGaOverride } from "../context/PublicGaOverrideContext";
import { usePublicPixelOverride } from "../context/PublicPixelContext";
import { framePoints } from "../lib/mapFrame";
import { publicThemeCssVars } from "../styles/publicThemeColors";
import {
  armPublicSsrRevealFallback,
  isPublicSsrPending,
  revealPublicSpa,
} from "../lib/publicSsrHold";

// MapLibre only when map view is shown — keeps list/landing/overview free of map-vendor
const loadMapComponent = () =>
  import("../components/MapComponent").then((m) => ({ default: m.MapComponent }));
const MapComponent = lazy(loadMapComponent);

/** Map chrome stays classic even when the site preset is atelier. */
const CLASSIC_MAP_THEME_STYLE = publicThemeCssVars({ presetId: "classic" });

/** Optional `townSlugFromRoute` when a parent dispatcher already resolved the town segment. */
export function HomePage({ townSlugFromRoute }: { townSlugFromRoute?: string } = {}) {
  const { t } = useTranslation();
  const { lang, siteKey } = useRouteCtx();
  const navigate = useNavigate();
  const location = useLocation();
  const {
    townSlug: townSlugParam,
    placeSlug: routePlaceSlug,
    exploreView,
    siteKey: siteKeyParam,
  } = useParams<{
    townSlug?: string;
    placeSlug?: string;
    exploreView?: string;
    siteKey?: string;
  }>();
  const hostScope = useHostScope();
  const [searchParams, setSearchParams] = useSearchParams();
  // Region domain: /:lang/:town. Platform: /:lang/:region/:town. A town domain has no slug.
  const onRegionHost =
    hostScope.status === "ready" &&
    hostScope.kind === "site" &&
    !!siteKeyParam &&
    siteKeyParam !== hostScope.siteSlug &&
    !isReservedPublicSegment(siteKeyParam);
  const onTownHost = hostScope.status === "ready" && hostScope.kind === "town";
  // `/:town/:placeOrMap` uses `placeSlug`; legacy explore routes used `exploreView`.
  const viewWord = onRegionHost
    ? routePlaceSlug || townSlugParam
    : onTownHost
      ? siteKeyParam
      : routePlaceSlug || exploreView;
  const pathTownFromParams = onRegionHost
    ? siteKeyParam
    : onTownHost
      ? hostScope.entitySlug
      : townSlugParam && !isExploreViewSegment(townSlugParam)
        ? townSlugParam
        : undefined;
  // Pathname fallback keeps town list scope if route params are missing under a dispatcher.
  const pathTownFromUrl = townSlugFromPath(
    location.pathname,
    hostScope.status === "ready" ? hostScope : undefined
  );
  const pathTown =
    (townSlugFromRoute && !isExploreViewSegment(townSlugFromRoute)
      ? townSlugFromRoute
      : undefined) ||
    pathTownFromParams ||
    (pathTownFromUrl && pathTownFromUrl !== siteKey ? pathTownFromUrl : undefined);
  const townSlug =
    pathTown ||
    (hostScope.status === "ready" && hostScope.kind === "town" ? hostScope.entitySlug : undefined) ||
    searchParams.get("town")?.trim() ||
    undefined;
  const mapWord = mapViewSegment(lang);
  const pathTail = location.pathname.split("/").filter(Boolean).at(-1);
  // URL tail is the source of truth: `…/szeged/terkep` must open the map even when
  // the matched param is named `placeSlug` (not legacy `exploreView`).
  const viewIsMap =
    isMapViewSegment(pathTail) ||
    isMapViewSegment(viewWord) ||
    (onTownHost && siteKeyParam === mapWord);
  // Region-level map (`/:region/terkep`) — no town segment in the path.
  const regionMap = viewIsMap && !pathTown;

  // Use Zustand stores for state management with persistence
  const {
    selectedCategories,
    selectedPriceBands,
    isOpenNow,
    hasEventToday,
    within30Minutes,
    rainSafe,
    userLocation,
    _hasHydrated,
    showUserLocation,
    setSelectedCategories,
    setSelectedPriceBands,
    setIsOpenNow,
    setHasEventToday,
    setWithin30Minutes,
    setRainSafe,
    setUserLocation,
  } = useFiltersStore();

  const categoryQuery = searchParams.get("category") || "";
  useEffect(() => {
    const next = categoryQuery
      ? categoryQuery.split(",").map((item) => item.trim()).filter(Boolean)
      : [];
    setSelectedCategories(next);
  }, [categoryQuery, setSelectedCategories]);

  const onCategoriesChange = (categories: string[]) => {
    setSelectedCategories(categories);
    const next = new URLSearchParams(searchParams);
    if (categories.length) next.set("category", categories.join(","));
    else next.delete("category");
    setSearchParams(next, { replace: true });
  };

  const { showMap, mapHeight, mapCenter, setShowMap, setMapHeight, setMapCenter } = useViewStore();

  const [isMobile, setIsMobile] = useState(false);
  const sectionParam = searchParams.get("section");
  const [mapPanel, setMapPanel] = useState<"places" | "events" | "services" | "filters" | null>(
    () =>
      sectionParam === "events" || sectionParam === "services" || sectionParam === "places"
        ? sectionParam
        : null
  );
  const [mapReady, setMapReady] = useState(false);
  const [mapEngineAllowed, setMapEngineAllowed] = useState(false);
  useEffect(() => {
    if (!viewIsMap) return;
    let inner = 0;
    const outer = requestAnimationFrame(() => {
      inner = requestAnimationFrame(() => setMapEngineAllowed(true));
    });
    return () => {
      cancelAnimationFrame(outer);
      cancelAnimationFrame(inner);
    };
  }, [viewIsMap]);
  useEffect(() => {
    if (sectionParam === "events" || sectionParam === "services" || sectionParam === "places") {
      setMapPanel(sectionParam);
    } else if (!sectionParam) {
      setMapPanel(null);
    }
  }, [sectionParam]);
  const [landingDismissed, setLandingDismissed] = useState(() => peekExploreRequest() !== null);

  useEffect(() => {
    setLandingDismissed(peekExploreRequest() !== null);
    clearExploreRequest();
  }, [siteKey]);

  useEffect(() => armPublicSsrRevealFallback(8000), []);

  useEffect(() => {
    const handleResize = () => {
      setIsMobile(window.innerWidth < BREAKPOINTS.tablet);
      // Keep store in sync for consumers; map shell uses 100dvh / 100% now.
      setMapHeight(window.innerHeight);
    };
    handleResize();
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, [setMapHeight]);

  useEffect(() => {
    const handleShowMapView = () => {
      clearExploreRequest();
      setLandingDismissed(true);
      setShowMap(true);
    };
    const handleShowListView = () => {
      clearExploreRequest();
      setLandingDismissed(true);
      setShowMap(false);
    };

    window.addEventListener("showMapView", handleShowMapView);
    window.addEventListener("showListView", handleShowListView);
    return () => {
      window.removeEventListener("showMapView", handleShowMapView);
      window.removeEventListener("showListView", handleShowListView);
    };
  }, [setShowMap]);

  // Load map settings first to avoid flickering
  // Don't cache too aggressively - need to refresh on lang/tenant change
  const {
    data: mapSettings,
    isLoading: isLoadingMapSettings,
  } = useQuery({
    queryKey: ["mapSettings", lang, siteKey],
    queryFn: async () => {
      const result = await getMapSettings(lang, siteKey);
      return result;
    },
    enabled: viewIsMap && !!siteKey,
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
  });

  // Load site settings for SEO + optional opening page
  const { data: platformSettings, isPending: isLoadingPlatformSettings } = useQuery({
    queryKey: ["platformSettings", lang, siteKey],
    queryFn: ({ signal }) => getPlatformSettings(lang, siteKey, { signal }),
    staleTime: 5 * 60 * 1000, // Cache for 5 minutes
  });

  const hasEverLoadedPlaces = useRef(false);
  /** Last URL focus that already positioned the map. User pan and zoom stay until this changes. */
  const appliedMapFocus = useRef<string | null>(null);

  // Load events for "hasEventToday" filter
  const { data: eventsData } = useQuery({
    queryKey: ["events", lang, siteKey],
    queryFn: () => getEvents(lang, siteKey || "default", undefined, undefined, 100, 0),
    enabled: !!siteKey && (!viewIsMap || mapReady),
    staleTime: 5 * 60 * 1000, // Cache for 5 minutes
  });

  const { data: townsPayload, isPending: isLoadingTowns } = useQuery({
    queryKey: ["publicTowns", lang, siteKey],
    queryFn: () => getPublicTowns(lang, siteKey || "default"),
    enabled: !!siteKey,
    staleTime: 5 * 60 * 1000,
  });

  const selectedTown = useMemo(() => {
    if (!townSlug || !townsPayload?.towns?.length) return null;
    return townsPayload.towns.find((t: PublicTown) => t.slug === townSlug) ?? null;
  }, [townSlug, townsPayload]);

  // The path decides the view. A saved map preference must not replace the region page.
  useEffect(() => {
    if (showMap !== viewIsMap) setShowMap(viewIsMap);
  }, [viewIsMap, showMap, setShowMap]);

  const townGaId = selectedTown?.gaMeasurementId ?? null;
  usePublicGaOverride(townGaId);
  usePublicPixelOverride(selectedTown?.metaPixelId ?? null, Boolean(selectedTown));

  const {
    data: placesData,
    isLoading: isLoadingPlaces,
    isError: isPlacesError,
    error: placesError,
  } = useQuery({
    queryKey: ["places", lang, siteKey, selectedCategories, selectedPriceBands, townSlug],
    queryFn: () =>
      getPlaces(
        lang,
        siteKey,
        selectedCategories.length > 0 ? selectedCategories : undefined,
        selectedPriceBands.length > 0 ? selectedPriceBands : undefined,
        undefined,
        200,
        0,
        "place",
        townSlug
      ),
    enabled: !!siteKey && (!viewIsMap || mapReady),
    staleTime: 5 * 60 * 1000, // Consider data fresh for 5 minutes (increased from 60s)
    refetchOnWindowFocus: false, // Don't refetch on window focus (reduce API calls)
    refetchOnMount: false, // Don't refetch on mount if data is fresh
    refetchInterval: 10 * 60 * 1000, // Refetch every 10 minutes in background (increased from 5min)
    retry: false, // Don't retry on error (404 is expected for some languages)
    placeholderData: (previousData) => previousData, // Keep previous data visible while fetching new data (prevents screen flash)
  });

  const { data: servicePlaces = [] } = useQuery({
    queryKey: ["places", lang, siteKey, "service"],
    queryFn: () => getPlaces(lang, siteKey, undefined, undefined, undefined, 200, 0, "service"),
    enabled: mapPanel === "services" && !!siteKey,
    staleTime: 5 * 60 * 1000,
  });

  // Track if we've ever successfully loaded places data
  useEffect(() => {
    if (placesData && Array.isArray(placesData)) {
      hasEverLoadedPlaces.current = true;
    }
  }, [placesData]);

  // Get user location - always try to get it if available, not just for filter
  const [locationPermission, setLocationPermission] = useState<"prompt" | "granted" | "denied">(
    "prompt"
  );
  const hasRequestedLocation = useRef(false);

  // Hydration fallback; GPS pin is owned by MapComponent / useLiveUserGeolocation
  useEffect(() => {
    if (!_hasHydrated) {
      try {
        const stored = localStorage.getItem("home-filters-storage");
        if (stored) {
          const timeoutId = setTimeout(() => {
            const storeState = useFiltersStore.getState();
            if (!storeState._hasHydrated) {
              storeState.setHasHydrated(true);
            }
          }, 50);
          return () => clearTimeout(timeoutId);
        }
      } catch {
        // ignore
      }
    }
  }, [_hasHydrated]);

  // Clear pin when location toggle is off (live watch stops in MapComponent).
  useEffect(() => {
    if (!showUserLocation) {
      hasRequestedLocation.current = false;
      setUserLocation(null);
    }
  }, [showUserLocation, setUserLocation]);

  // Update locationPermission when userLocation changes (for UI feedback)
  // This doesn't trigger watchPosition, just updates permission state
  useEffect(() => {
    if (
      userLocation &&
      typeof userLocation.lat === "number" &&
      typeof userLocation.lng === "number"
    ) {
      setLocationPermission("granted");
    }
  }, [userLocation]);

  // Also handle within30Minutes filter requirement
  useEffect(() => {
    if (
      within30Minutes &&
      !userLocation &&
      navigator.geolocation &&
      locationPermission === "prompt"
    ) {
      // If filter is enabled but we don't have location yet, try again
      navigator.geolocation.getCurrentPosition(
        (position) => {
          setUserLocation({
            lat: position.coords.latitude,
            lng: position.coords.longitude,
          });
          setLocationPermission("granted");
        },
        (error) => {
          if (error.code === error.PERMISSION_DENIED) {
            setLocationPermission("denied");
          }
        },
        { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 }
      );
    }
  }, [within30Minutes, userLocation, locationPermission]);

  // Set user location from map center as fallback when map center is available
  useEffect(() => {
    if (within30Minutes && !userLocation && mapCenter) {
      setUserLocation({ lat: mapCenter.lat, lng: mapCenter.lng });
    }
  }, [within30Minutes, mapCenter, userLocation]);

  const siteUrl = window.location.origin;
  const siteName = platformSettings?.siteName || t("common.siteName");
  const pageCanonical = absoluteCanonical();
  const languages = usePublishedLanguages();

  // Town pages: admin seo* overrides win; otherwise i18n explore title + content cascade.
  const homeResolved = selectedTown
    ? resolveSeoFields(
        {
          seoTitle: selectedTown.seo?.title,
          seoDescription: selectedTown.seo?.description,
          seoImage: selectedTown.seo?.image,
          description: selectedTown.description,
          heroImage: selectedTown.heroImage,
        },
        {
          title: formatPublicHeading(
            t(viewIsMap ? "public.explore.mapTitle" : "public.explore.siteTitle", {
              name: formatPublicHeading(selectedTown.name),
            })
          ),
          description: t("public.home.description"),
          image:
            platformSettings?.defaultPlaceholderCardImage ||
            platformSettings?.defaultShareImage ||
            undefined,
        }
      )
    : resolveSeoFields(
        {
          seoTitle: platformSettings?.seoTitle,
          seoDescription: platformSettings?.seoDescription,
          seoImage: platformSettings?.seoImage,
          name: platformSettings?.site?.name || siteName,
          shortDescription: platformSettings?.site?.shortDescription,
          description: platformSettings?.site?.description,
          heroImage: platformSettings?.site?.heroImage,
        },
        {
          title: t("public.home.title"),
          description: t("public.home.description"),
          image:
            platformSettings?.defaultPlaceholderCardImage ||
            platformSettings?.defaultShareImage ||
            undefined,
        }
      );
  const listName = formatPublicHeading(
    selectedTown?.name || platformSettings?.site?.name || siteName || ""
  );
  const listHeading = formatPublicHeading(
    t("public.explore.siteTitle", {
      name: listName,
      defaultValue: "{{name}} felfedezése",
    })
  );
  const homeTitle = viewIsMap ? homeResolved.title : listHeading;
  const homeDescription = homeResolved.description || t("public.home.description");
  const homeImage = homeResolved.image;
  const homeShareImages = useMemo(() => {
    const cards = (Array.isArray(placesData) ? placesData : [])
      .map((place) => place.cardImage || place.heroImage || place.seo?.image || "")
      .filter(Boolean);
    return Array.from(new Set([homeImage || "", ...cards].filter(Boolean))).slice(0, 8);
  }, [homeImage, placesData]);

  const homeKeywords =
    (!townSlug && Array.isArray(platformSettings?.seoKeywords)
      ? platformSettings.seoKeywords
      : Array.isArray(platformSettings?.seo?.defaultKeywords)
        ? platformSettings.seo.defaultKeywords
        : []) || [];

  const homeSeo = useMemo(
    () => ({
      title: homeTitle,
      description: homeDescription,
      image: homeShareImages[0] || homeImage,
      images: homeShareImages.slice(1),
      keywords: homeKeywords.length ? homeKeywords : undefined,
      canonical: pageCanonical,
      robots: robotsDirective(
        townSlug ? selectedTown?.isCrawlable : platformSettings?.isCrawlable
      ),
      og: {
        type: "website" as const,
        title: homeTitle || siteName,
        description: homeDescription,
        image: homeShareImages[0] || homeImage,
        images: homeShareImages.slice(1),
      },
      twitter: {
        card: (homeShareImages[0] || homeImage ? "summary_large_image" : "summary") as
          | "summary_large_image"
          | "summary",
        title: homeTitle || siteName,
        description: homeDescription,
        image: homeShareImages[0] || homeImage,
      },
      schemaOrg: selectedTown
        ? {
            type: "WebPage" as const,
            data: {
              name: homeTitle,
              description: homeDescription,
              url: pageCanonical,
              inLanguage: lang,
              isPartOf: { name: siteName, url: siteUrl },
            },
          }
        : {
            type: "Graph" as const,
            data: [
              generateOrganizationSchema({
                name: siteName,
                description: homeDescription,
                url: pageCanonical,
                logo: platformSettings?.faviconUrl || undefined,
              }),
              generateWebSiteSchema({
                name: siteName,
                description: homeDescription,
                url: pageCanonical,
                potentialAction: {
                  "@type": "SearchAction",
                  target: {
                    "@type": "EntryPoint",
                    urlTemplate: `${pageCanonical}/?q={search_term_string}`,
                  },
                  "query-input": "required name=search_term_string",
                },
              }),
            ],
          },
    }),
    [
      homeTitle,
      homeDescription,
      homeImage,
      homeShareImages,
      homeKeywords,
      pageCanonical,
      platformSettings?.isCrawlable,
      platformSettings?.faviconUrl,
      siteName,
      selectedTown,
      lang,
      siteUrl,
    ]
  );

  useSeo(homeSeo, {
    siteName: platformSettings?.siteName,
    languages,
    lang,
  });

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
  const isPlaceOpenNow = (place: (typeof placesData)[0]): boolean => {
    if (
      !place.openingHours ||
      !Array.isArray(place.openingHours) ||
      place.openingHours.length === 0
    )
      return false;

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
      // Check if event overlaps with today
      return eventStart < tomorrow && eventEnd >= today;
    });
  };

  // Helper function to check if place is within 10 minutes walking distance (~1 km)
  const isWithin10MinutesWalk = (place: (typeof placesData)[0]): boolean => {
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
  const isRainSafe = (place: (typeof placesData)[0]): boolean => {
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

  // Filter places based on context filters
  // Handle case where placesData is undefined (e.g., 404 error or no data)
  // Also apply category/price filters client-side so placeholderData cannot keep
  // unrelated places (or look like a mixed feed) while the query refetches.
  const filteredPlaces = useMemo(() => {
    const source = mapPanel === "services" ? servicePlaces : placesData;
    if (!source || !Array.isArray(source)) return [];
    const priceSet = new Set(selectedPriceBands.map((id) => id.toLowerCase()));
    return source.filter((place) => {
      const kind = place.categoryKind ?? "place";
      if (mapPanel === "services") {
        if (kind !== "service") return false;
      } else if (kind === "service") {
        return false;
      }
      if (mapPanel !== "services" && !categorySelected(selectedCategories, place.category)) {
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
    placesData,
    servicePlaces,
    mapPanel,
    selectedCategories,
    selectedPriceBands,
    isOpenNow,
    hasEventToday,
    within30Minutes,
    rainSafe,
    userLocation,
    eventsData,
  ]);

  // Keep map markers aligned with list: places + showOnMap events (with coords)
  // on the unfiltered map — same merge rules as PlacesListView.
  const markers = useMemo(() => {
    const placeMarkers = (filteredPlaces || [])
      .filter(
        (place) => place.location && place.location.lat != null && place.location.lng != null
      )
      .map((place) => ({
        id: place.slug || place.id,
        lat: place.location!.lat!,
        lng: place.location!.lng!,
        name: place.name,
        category: place.category,
        categoryColor: place.categoryColor,
        kind: place.categoryKind === "service" ? "service" : "place",
        summary: firstSentences(place.shortDescription || place.description, 2),
        mapImage: place.mapImage ?? null,
        cardImage: place.cardImage ?? null,
        heroImage: place.heroImage ?? null,
        onClick: place.slug
          ? () => {
              const path = buildUrl({
                lang,
                siteKey,
                path: placeEntityPath(lang, place.slug, place.townSlug),
              });
              navigate(path);
            }
          : undefined,
      }));

    if (mapPanel === "services" || selectedCategories.length > 0) {
      return placeMarkers;
    }

    const now = Date.now();
    const eventMarkers =
      eventsData && Array.isArray(eventsData)
        ? eventsData
            .filter((event) => {
              if (event.showOnMap === false || !event.slug) return false;
              if (event.location?.lat == null || event.location?.lng == null) return false;
              const end = event.endDate ? new Date(event.endDate).getTime() : null;
              const start = new Date(event.startDate).getTime();
              if (end != null ? end < now : start < now - 24 * 60 * 60 * 1000) return false;
              return true;
            })
            .map((event) => ({
              id: `event-${event.slug}`,
              lat: event.location!.lat,
              lng: event.location!.lng,
              name: event.name,
              category: event.category,
              kind: "event" as const,
              summary: firstSentences(event.shortDescription || event.description, 2),
              when: formatDate(event.startDate, lang, {
                month: "short",
                day: "numeric",
                hour: "2-digit",
                minute: "2-digit",
              }),
              mapImage: null as string | null,
              heroImage: event.heroImage ?? null,
              onClick: () => {
                const path = buildUrl({
                  lang,
                  siteKey,
                  path: `event/${event.slug}`,
                });
                navigate(path);
              },
            }))
        : [];

    return [...placeMarkers, ...eventMarkers];
  }, [
    filteredPlaces,
    eventsData,
    mapPanel,
    selectedCategories,
    lang,
    siteKey,
    navigate,
  ]);

  const placeSlug = searchParams.get("place")?.trim() || undefined;
  const mapSpotlight = useMemo(() => {
    if (placeSlug) {
      const place = placesData?.find((row) => row.slug === placeSlug);
      if (place) {
        return {
          title: place.name,
          kicker: place.category,
          summary: firstSentences(place.shortDescription || place.description, 1),
          image: place.mapImage || place.cardImage || place.heroImage || null,
          onOpen: place.slug
            ? () =>
                navigate(
                  buildUrl({
                    lang,
                    siteKey,
                    path: placeEntityPath(lang, place.slug!, place.townSlug),
                  })
                )
            : undefined,
        };
      }
    }
    if (selectedTown) {
      return {
        title: selectedTown.name,
        kicker: platformSettings?.site?.name || platformSettings?.siteName || null,
        summary: firstSentences(selectedTown.description, 1),
        image: selectedTown.heroImage,
      };
    }
    const site = platformSettings?.site;
    const title = site?.name || platformSettings?.siteName || "";
    if (!title) return null;
    return {
      title,
      summary: firstSentences(site?.shortDescription || site?.description, 1),
      image: site?.heroImage || null,
    };
  }, [placeSlug, placesData, selectedTown, platformSettings, lang, siteKey, navigate]);

  const mapFocusKey = `${siteKey || ""}|${townSlug || ""}|${placeSlug || ""}`;

  // Position once per URL. A later pan or zoom is left alone.
  useEffect(() => {
    if (appliedMapFocus.current === mapFocusKey) return;
    if (isLoadingMapSettings) return;

    if (placeSlug) {
      if (isLoadingPlaces) return;
      const place = placesData?.find((row) => row.slug === placeSlug);
      if (place?.location?.lat != null && place.location.lng != null) {
        setMapCenter({ lat: place.location.lat, lng: place.location.lng, zoom: 16 });
        appliedMapFocus.current = mapFocusKey;
        return;
      }
    }

    if (townSlug) {
      if (isLoadingTowns) return;
      if (selectedTown?.lat != null && selectedTown.lng != null) {
        setMapCenter({
          lat: selectedTown.lat,
          lng: selectedTown.lng,
          zoom: selectedTown.zoom ?? mapSettings?.zoom ?? 15,
        });
        appliedMapFocus.current = mapFocusKey;
        return;
      }
      if (isLoadingPlaces) return;
      const townPoints = (placesData || []).flatMap((place) =>
        place.location?.lat != null && place.location.lng != null ? [place.location] : []
      );
      if (townPoints.length > 0) {
        setMapCenter(framePoints(townPoints, selectedTown?.zoom ?? mapSettings?.zoom ?? 15));
        appliedMapFocus.current = mapFocusKey;
        return;
      }
    }

    if (isLoadingTowns || isLoadingPlaces) return;
    if (mapSettings?.lat != null && mapSettings.lng != null && mapSettings.zoom != null) {
      setMapCenter({
        lat: mapSettings.lat,
        lng: mapSettings.lng,
        zoom: mapSettings.zoom,
      });
      appliedMapFocus.current = mapFocusKey;
      return;
    }
    const townPoints = (townsPayload?.towns || []).flatMap((town) =>
      town.lat != null && town.lng != null ? [{ lat: town.lat, lng: town.lng }] : []
    );
    const placePoints = (placesData || []).flatMap((place) =>
      place.location?.lat != null && place.location.lng != null ? [place.location] : []
    );
    const areaPoints = townPoints.length > 0 ? townPoints : placePoints;
    if (areaPoints.length > 0) {
      setMapCenter(framePoints(areaPoints, 15));
      appliedMapFocus.current = mapFocusKey;
      return;
    }
    if (mapSettings?.lat != null && mapSettings.lng != null) {
      setMapCenter({
        lat: mapSettings.lat,
        lng: mapSettings.lng,
        zoom: mapSettings.zoom ?? 13,
      });
      appliedMapFocus.current = mapFocusKey;
      return;
    }
    setMapCenter({ lat: 47.4979, lng: 19.0402, zoom: 13 });
    appliedMapFocus.current = mapFocusKey;
  }, [
    mapFocusKey,
    placeSlug,
    townSlug,
    selectedTown,
    townsPayload,
    placesData,
    mapSettings,
    isLoadingMapSettings,
    isLoadingTowns,
    isLoadingPlaces,
    setMapCenter,
  ]);

  // Calculate center and zoom - use stored center, don't recalculate on filter changes
  // If mapCenter is not set yet, use mapSettings directly as fallback
  const { centerLat, centerLng, defaultZoom } = useMemo(() => {
    if (mapCenter) {
      return {
        centerLat: mapCenter.lat,
        centerLng: mapCenter.lng,
        defaultZoom: mapCenter.zoom,
      };
    }

    // Fallback to mapSettings if available
    if (mapSettings?.lat != null && mapSettings?.lng != null) {
      return {
        centerLat: mapSettings.lat,
        centerLng: mapSettings.lng,
        defaultZoom: mapSettings.zoom ?? 15,
      };
    }

    // Final fallback (shouldn't happen if useEffect works correctly)
    return {
      centerLat: 47.4979,
      centerLng: 19.0402,
      defaultZoom: 15,
    };
  }, [mapCenter, mapSettings]);

  // Paint the map as soon as any center exists. Do not wait for the place list.
  const isCriticalDataLoading =
    viewIsMap &&
    mapCenter?.lat == null &&
    mapSettings?.lat == null &&
    selectedTown?.lat == null &&
    (isLoadingMapSettings || isLoadingTowns);

  // Hold SSR until this page can paint the real destination (no skeleton flash).
  useLayoutEffect(() => {
    if (!isPublicSsrPending()) return;

    const openingGate = !landingDismissed && !pathTown && !regionMap;
    if (openingGate) {
      if (isLoadingPlatformSettings || isLoadingTowns) return;
      const landing = readSiteLanding(platformSettings?.site);
      const isRegion = !!townsPayload?.isRegion && (townsPayload.towns?.length || 0) > 1;
      if (isRegion || landing) {
        revealPublicSpa();
        return;
      }
    }

    if (viewIsMap) {
      if (!isCriticalDataLoading) revealPublicSpa();
      return;
    }

    // List: wait for the first places payload so card skeletons never replace SSR.
    // Events and curator chips must not hold the page — that made every list feel late.
    if (isLoadingPlaces && !hasEverLoadedPlaces.current) return;
    if (isLoadingPlatformSettings || isLoadingTowns) return;
    revealPublicSpa();
  }, [
    landingDismissed,
    pathTown,
    regionMap,
    isLoadingPlatformSettings,
    isLoadingTowns,
    platformSettings,
    townsPayload,
    viewIsMap,
    isCriticalDataLoading,
    isLoadingPlaces,
    placesData,
  ]);

  // Must run on every render — opening-gate early returns below used to skip this
  // and trip React #310 on region hard-loads (e.g. /hu/csongrad-megye).
  useMapViewportLock(viewIsMap);

  // Wait for platform settings before choosing opening page vs map/list,
  // so a filled landing does not flash the map while settings load.
  // Multi-town régió → public region index of települések (only when régió exists).
  // Single-settlement sites (Szeged) keep current landing / map behavior.
  if (!landingDismissed && !pathTown && !regionMap) {
    if (isLoadingPlatformSettings || isLoadingTowns) {
      // Keep parked SSR visible — never paint a skeleton under it.
      if (isPublicSsrPending()) return null;
      // Paint the real discover H1 immediately (SSR og:title) so lab LCP is not
      // stuck behind platform/towns/places — matches PlacesListView title class.
      const bootName =
        (typeof document !== "undefined" &&
          (
            document.querySelector('meta[property="og:title"]')?.getAttribute("content") ||
            document.title ||
            ""
          )
            .split(/\s+[—|-]\s+/)[0]
            ?.trim()) ||
        "";
      const bootTitle = bootName
        ? formatPublicHeading(
            t("public.explore.siteTitle", {
              name: formatPublicHeading(bootName),
              defaultValue: "{{name}} felfedezése",
            })
          )
        : undefined;
      return <PublicListSkeleton label={t("common.loading")} title={bootTitle} />;
    }
    const landing = readSiteLanding(platformSettings?.site);
    const isRegion = !!townsPayload?.isRegion && (townsPayload.towns?.length || 0) > 1;
    if (isRegion) {
      const selectTown = (town: PublicTown) => {
        openSiteExplore("list");
        navigate(
          buildUrl({
            lang,
            siteKey: siteKey || "",
            path: townEntityPath(lang, town.slug, "list"),
          }),
          { replace: true }
        );
      };
      return (
        <Suspense fallback={<PublicListSkeleton label={t("common.loading")} />}>
        <RegionTownsIndex
          lang={lang}
          siteKey={siteKey || ""}
          regionName={platformSettings?.site?.name || platformSettings?.siteName || ""}
          landing={landing}
          towns={townsPayload!.towns}
          onSelectTown={selectTown}
        />
        </Suspense>
      );
    }
    if (landing) {
      return (
        <Suspense fallback={<PublicListSkeleton label={t("common.loading")} />}>
          <SiteLanding lang={lang} siteKey={siteKey || siteKeyParam || ""} landing={landing} />
        </Suspense>
      );
    }
  }

  if (pathTown && !isLoadingTowns && townsPayload && !selectedTown) {
    return <NotFoundPage />;
  }

  // Map view: reserve a full-viewport shell so the map does not jump in from a
  // card-grid skeleton. List view: skip this gate — PlacesListView already paints
  // FloatingHeader + filters + card skeletons, so a bare grid here caused CLS.
  if (viewIsMap && isCriticalDataLoading) {
    if (isPublicSsrPending()) return null;
    return (
      <div
        role="status"
        aria-busy="true"
        aria-label={t("common.loading")}
        style={{
          width: "100%",
          height: "100%",
          minHeight: 320,
          background: "var(--hl-bg, #1b1730)",
        }}
      />
    );
  }

  // List still hydrating under parked SSR — stay invisible until places arrive.
  if (
    isPublicSsrPending() &&
    !viewIsMap &&
    isLoadingPlaces &&
    !hasEverLoadedPlaces.current
  ) {
    return null;
  }

  // If we have an error loading places, show error state
  if (isPlacesError && !placesData) {
    return (
      <ErrorState
        title={t("error.errorOccurred")}
        message={t("public.errorLoadingPlaces")}
        variant="minimal"
      />
    );
  }

  return (
    <div
      data-theme={viewIsMap ? "classic" : undefined}
      style={{
        display: viewIsMap ? (isMobile ? "block" : "flex") : "block",
        flexDirection: viewIsMap && !isMobile ? "column" : undefined,
        position: "relative",
        width: "100%",
        height: viewIsMap ? "100%" : "auto",
        maxHeight: viewIsMap ? "100%" : undefined,
        overflow: viewIsMap ? "hidden" : "visible",
        margin: 0,
        padding: 0,
        ...(viewIsMap ? CLASSIC_MAP_THEME_STYLE : null),
      }}
    >
      {viewIsMap ? (
        <>
          {/* Map container - fills locked 100dvh shell; dock is position:fixed on mobile */}
          <div
            style={{
              ...(isMobile
                ? {
                    height: "100%",
                    position: "relative",
                    overflow: "hidden",
                    margin: 0,
                    padding: 0,
                    boxSizing: "border-box",
                  }
                : {
                    flex: 1,
                    minHeight: 0,
                    position: "relative",
                    overflow: "hidden",
                  }),
            }}
          >
            <Header />
            <Suspense
              fallback={
                <div
                  role="status"
                  aria-busy="true"
                  aria-label={t("common.loading")}
                  style={{
                    width: "100%",
                    height: "100%",
                    minHeight: 320,
                    background: "var(--hl-bg, #1b1730)",
                  }}
                />
              }
            >
              {mapEngineAllowed ? (
              <MapComponent
                latitude={centerLat}
                longitude={centerLng}
                markers={mapReady ? markers : []}
                onStyleReady={() => setMapReady(true)}
                spotlight={mapSpotlight}
                dockPanel={mapPanel}
                onDismissDock={() => setMapPanel(null)}
                userLocation={userLocation || useFiltersStore.getState().userLocation}
                showRoutes={false}
                height="100%"
                interactive={true}
                defaultZoom={defaultZoom}
                mapStyle="default"
              />
              ) : (
                <div
                  role="status"
                  aria-busy="true"
                  aria-label={t("common.loading")}
                  style={{
                    width: "100%",
                    height: "100%",
                    minHeight: 320,
                    background: "var(--hl-bg, #1b1730)",
                  }}
                />
              )}
            </Suspense>
            <Suspense fallback={null}>
            <MapDock
              lang={lang}
              panel={mapPanel}
              onListView={() => {
                navigate({
                  pathname: buildUrl({
                    lang,
                    siteKey: siteKey || "",
                    path: townSlug ? townEntityPath(lang, townSlug, "list") : "",
                  }),
                  search: location.search || "",
                });
              }}
              selectedCategories={selectedCategories}
              selectedPriceBands={selectedPriceBands}
              onPanelChange={(panel) => {
                setMapPanel(panel);
                const next = new URLSearchParams(searchParams);
                if (panel === "events" || panel === "services" || panel === "places") {
                  next.set("section", panel);
                } else if (panel !== "filters") {
                  next.delete("section");
                }
                setSearchParams(next, { replace: true });
              }}
              onCategoriesChange={onCategoriesChange}
              onPriceBandsChange={setSelectedPriceBands}
              isOpenNow={isOpenNow}
              hasEventToday={hasEventToday}
              within30Minutes={within30Minutes}
              rainSafe={rainSafe}
              onOpenNowChange={setIsOpenNow}
              onHasEventTodayChange={setHasEventToday}
              onWithin30MinutesChange={setWithin30Minutes}
              onRainSafeChange={setRainSafe}
            />
            </Suspense>
          </div>
        </>
      ) : (
        <>
          <Suspense fallback={<PublicListSkeleton label={t("common.loading")} />}>
          <PlacesListView
            mapTownSlug={townSlug}
            onMapViewClick={() => {
              /* Map URL is owned by FloatingHeader.openExplore */
            }}
            selectedCategories={selectedCategories}
            selectedPriceBands={selectedPriceBands}
            onCategoriesChange={onCategoriesChange}
            onPriceBandsChange={setSelectedPriceBands}
            isOpenNow={isOpenNow}
            hasEventToday={hasEventToday}
            within30Minutes={within30Minutes}
            rainSafe={rainSafe}
            onOpenNowChange={setIsOpenNow}
            onHasEventTodayChange={setHasEventToday}
            onWithin30MinutesChange={setWithin30Minutes}
            onRainSafeChange={setRainSafe}
          />
          </Suspense>
        </>
      )}
    </div>
  );
}
