/**
 * Public place detail: hero, SEO, gallery, floorplans, ratings, products, map.
 * Resolves slug → canonical redirect via {@link useResolvedSlugRedirect}.
 */
import { useMemo, useEffect, useLayoutEffect, useRef, useState, lazy, Suspense } from "react";
import { useParams, Link, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import {
  getPlace,
  getPlaceById,
  getPlatformSettings,
  getGallery,
  getPlacePriceList,
  getPlaceFloorplans,
  type PublicGallery,
  type PublicPriceList,
  type PublicFloorplan,
} from "../api/places.api";
import type { FloorplanPin } from "../components/FloorplanImageViewer";
import { createOrUpdateRating, getMyRating } from "../api/rating.api";
import { buildPlaceSeo } from "../seo/buildPlaceSeo";
import { useSeo } from "../seo/useSeo";
import { absoluteCanonical } from "../seo/canonical";
import { buildUrl, townExploreHref } from "../app/urls";
import { useHostScope } from "../app/hostScope";
import { isReservedPublicSegment, placeEntityPath } from "../app/entityPaths";
import { FloatingHeader } from "../components/FloatingHeader";
import { useFooterBrand } from "../ui/layout/footerBrand";
import { SocialShareButtons } from "../components/SocialShareButtons";
import { PublicPageSkeleton, PublicSkeletonBlock } from "../components/PublicSkeleton";
import { ErrorState } from "../components/ErrorState";
import { NotFoundPage } from "./NotFoundPage";
import { sanitizeImageUrl } from "../utils/urlValidation";
import { sanitizeHtml } from "../utils/sanitizeHtml";
import { SafeHtml } from "../components/SafeHtml";
import { stripHtml } from "../seo/resolveSeoFields";
import { HAS_MULTIPLE_SITES, type Lang} from "../app/config";
import { Badge } from "../components/Badge";
import { ImageWithSkeleton } from "../components/ImageWithSkeleton";
import { useResolvedSlugRedirect } from "../hooks/useResolvedSlugRedirect";
import { usePublishedLanguages } from "../hooks/useContentLanguages";
import { devLog } from "../lib/devLog";
import { ShortcodeRenderer } from "../components/ShortcodeRenderer";
import { StarRating } from "../components/StarRating";
import { rememberAuthReturn, visitorAuthPath } from "../auth/visitorAuth";
import { useAuth } from "../contexts/AuthContext";
import { useToast } from "../contexts/ToastContext";
import { formatMoney } from "../utils/formatMoney";
import { PlaceProductStrip } from "../components/PlaceProductStrip";
import { isSuperadmin, isAdmin, canEdit } from "../utils/roleHelpers";
import { track } from "../lib/analytics/track";
import { trackGtmContactClick, trackGtmViewItem } from "../lib/gtmEvents";
import { usePublicGaOverride } from "../context/PublicGaOverrideContext";
import { usePublicPixelOverride } from "../context/PublicPixelContext";
import { intlLocaleForLang } from "../utils/intlLocale";
import {
  armPublicSsrRevealFallback,
  isPublicSsrPending,
  revealPublicSpa,
} from "../lib/publicSsrHold";

const GalleryViewer = lazy(() =>
  import("../components/GalleryViewer").then((mod) => ({ default: mod.GalleryViewer })),
);
const FloorplanImageViewer = lazy(() =>
  import("../components/FloorplanImageViewer").then((mod) => ({ default: mod.FloorplanImageViewer })),
);
const FloorplanFullscreenModal = lazy(() =>
  import("../components/FloorplanFullscreenModal").then((mod) => ({ default: mod.FloorplanFullscreenModal })),
);
const MapComponent = lazy(() =>
  import("../components/MapComponent").then((module) => ({ default: module.MapComponent }))
);

/** Route page for a single public place (lazy-loaded from the router). */
function PlaceWhereLead({
  place,
  longDescription = "",
}: {
  place: {
    name: string;
    townName?: string | null;
    category?: string | null;
    shortDescription?: string | null;
  };
  /** Full body HTML/text — when it already covers the short lead, skip repeating it. */
  longDescription?: string;
}) {
  const town = place.townName || "";
  const category = place.category || "";
  const short = stripHtml(place.shortDescription);
  const longPlain = stripHtml(longDescription);
  const shortCovered =
    Boolean(short) &&
    Boolean(longPlain) &&
    longPlain.toLowerCase().includes(short.toLowerCase().slice(0, Math.min(short.length, 80)));
  const leadText = shortCovered ? "" : short;
  const haystack = `${leadText} ${longPlain}`.toLowerCase();
  const has = (value: string) => Boolean(value) && haystack.includes(value.toLowerCase());
  const extra = [
    town && !has(town) ? town : "",
    category && !has(category) ? category : "",
  ]
    .filter(Boolean)
    .join(". ");
  if (!leadText && !extra) return null;
  return (
    <div
      style={{
        margin: longPlain ? "0 0 1.2em" : 0,
        fontSize: 18,
        lineHeight: 1.5,
        color: "var(--hl-muted, #665d78)",
      }}
    >
      {leadText ? <SafeHtml as="span" html={place.shortDescription || ""} /> : null}
      {extra ? (
        <span>
          {leadText ? " " : ""}
          {extra}.
        </span>
      ) : null}
    </div>
  );
}

export function PlaceDetailPage() {
  const { t } = useTranslation();
  const params = useParams<{
    lang: string;
    siteKey: string;
    segment?: string;
    slug?: string;
    townSlug?: string;
    placeSlug?: string;
  }>();
  const hostScope = useHostScope();
  const lang = params.lang;
  const siteKey =
    params.siteKey ||
    (params.segment && !isReservedPublicSegment(params.segment) ? params.segment : "") ||
    (hostScope.status === "ready" && hostScope.kind !== "platform" && hostScope.kind !== "collection"
      ? hostScope.siteSlug
      : "");
  // `/{town}/{place}` → placeSlug; bare `/{slug}` reuses :townSlug; legacy `hely/:slug` → slug.
  const slug =
    params.placeSlug ||
    params.slug ||
    (!params.placeSlug ? params.townSlug : undefined) ||
    (hostScope.status === "ready" && hostScope.kind === "place" ? hostScope.entitySlug : "");
  const { isAuthenticated, user } = useAuth();
  const [mapReady, setMapReady] = useState(false);
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [isMobile, setIsMobile] = useState(false);
  const [isFloorplanModalOpen, setIsFloorplanModalOpen] = useState(false);
  const [showPremiumTooltip, setShowPremiumTooltip] = useState(false);

  useEffect(() => {
    const checkMobile = () => {
      setIsMobile(window.innerWidth < 768);
    };
    checkMobile();
    window.addEventListener("resize", checkMobile);
    return () => window.removeEventListener("resize", checkMobile);
  }, []);

  useEffect(() => armPublicSsrRevealFallback(8000), []);

  const resolveQ = useResolvedSlugRedirect({
    lang: lang ?? "",
    siteKey: siteKey ?? "",
    slug: slug ?? "",
  });

  // Load place by entityId after slug resolution (stable, future-proof)
  // Only load if slug is resolved, not redirecting, and entity type is place
  const shouldLoadPlace =
    resolveQ.data && !resolveQ.data.needsRedirect && resolveQ.data.entityType === "place";

  const {
    data: place,
    isLoading,
    isError,
    error,
  } = useQuery({
    queryKey: ["place", resolveQ.data?.entityId, lang, siteKey],
    queryFn: () => {
      if (!resolveQ.data || !siteKey) throw new Error("Missing resolve data or siteKey");
      return getPlaceById(lang!, siteKey, resolveQ.data.entityId);
    },
    enabled: shouldLoadPlace && !!siteKey && !!lang,
  });

  usePublicGaOverride(place?.gaMeasurementId);
  usePublicPixelOverride(place?.metaPixelId);

  useEffect(() => {
    if (!place?.id) return;
    trackGtmViewItem({
      itemId: place.id,
      itemName: place.name,
      itemCategory: place.category || undefined,
      itemType: "place",
    });
  }, [place?.id, place?.name, place?.category]);

  useLayoutEffect(() => {
    if (!isPublicSsrPending()) return;
    if (place || isError || resolveQ.isError) revealPublicSpa();
  }, [place, isError, resolveQ.isError]);

  const queryClient = useQueryClient();

  // Load site settings for SEO
  const { data: platformSettings } = useQuery({
    queryKey: ["platformSettings", lang, siteKey],
    queryFn: () => getPlatformSettings(lang, siteKey),
    staleTime: 5 * 60 * 1000, // Cache for 5 minutes
  });

  const { setLabel: setFooterBrand } = useFooterBrand();
  useEffect(() => {
    const region = platformSettings?.site?.name || "";
    const town = place?.townName || "";
    const label = [region, town].filter(Boolean).join(", ");
    setFooterBrand(label);
    return () => setFooterBrand(null);
  }, [place?.townName, platformSettings?.site?.name, setFooterBrand]);

  // Load user's rating if authenticated
  const { data: myRating, refetch: refetchMyRating } = useQuery({
    queryKey: ["myRating", resolveQ.data?.entityId, lang],
    queryFn: () => {
      if (!resolveQ.data?.entityId || !lang) throw new Error("Missing place ID or lang");
      return getMyRating(lang, resolveQ.data.entityId);
    },
    enabled: isAuthenticated && !!resolveQ.data?.entityId && !!lang,
    retry: false, // Don't retry on 401
  });

  // Load price list if place has one
  const { data: priceList, isLoading: isLoadingPriceList } = useQuery({
    queryKey: ["priceList", resolveQ.data?.entityId, lang, siteKey],
    queryFn: () => {
      if (!resolveQ.data?.entityId || !lang || !siteKey)
        throw new Error("Missing place ID, lang, or siteKey");
      return getPlacePriceList(lang, siteKey, resolveQ.data.entityId);
    },
    enabled: shouldLoadPlace && place?.hasPriceList === true && !!siteKey && !!lang,
    retry: false,
  });

  // Load floorplans for the place
  // Only returns floorplans if there's an active subscription (checked on backend)
  const {
    data: floorplans,
    isLoading: isLoadingFloorplans,
    error: floorplansError,
  } = useQuery({
    queryKey: ["floorplans", resolveQ.data?.entityId, lang, siteKey],
    queryFn: () => {
      if (!resolveQ.data?.entityId || !lang || !siteKey)
        throw new Error("Missing place ID, lang, or siteKey");
      return getPlaceFloorplans(lang, siteKey, resolveQ.data.entityId);
    },
    enabled: shouldLoadPlace && !!siteKey && !!lang,
    retry: false,
  });

  // Debug: log floorplans state
  useEffect(() => {
    if (shouldLoadPlace && resolveQ.data?.entityId) {
      if (floorplansError) {
        console.error("PlaceDetailPage - Floorplans error:", floorplansError);
      }
    }
  }, [
    floorplans,
    isLoadingFloorplans,
    floorplansError,
    resolveQ.data?.entityId,
    shouldLoadPlace,
    siteKey,
    lang,
  ]);

  // Extract gallery IDs from description
  const galleryIds = useMemo(() => {
    if (!place?.description) return [];
    const regex = /\[gallery\s+id="([^"]+)"\]/g;
    const matches: string[] = [];
    let match;
    while ((match = regex.exec(place.description)) !== null) {
      matches.push(match[1]);
    }
    return matches;
  }, [place?.description]);

  // Load galleries for the opening hours section
  const {
    data: galleriesData,
    isError: isGalleriesError,
    isLoading: isGalleriesLoading,
  } = useQuery({
    queryKey: ["galleries", galleryIds, lang, siteKey],
    queryFn: async () => {
      if (!lang || !siteKey || galleryIds.length === 0) return {};
      const galleries: Record<string, PublicGallery> = {};
      await Promise.all(
        galleryIds.map(async (galleryId) => {
          try {
            const gallery = await getGallery(lang, siteKey, galleryId);
            galleries[galleryId] = gallery;
          } catch (error) {
            // Log error but don't fail the entire query
            // 404 errors are expected if gallery doesn't exist or is inactive
            const status = (error as Error & { status?: number })?.status;
            if (status === 404) {
              console.warn(`Gallery ${galleryId} not found or inactive`);
            } else {
              console.error(`Failed to load gallery ${galleryId}:`, error);
            }
            // Don't add to galleries object if it fails
          }
        })
      );
      return galleries;
    },
    enabled: galleryIds.length > 0 && !!lang && !!siteKey,
    retry: false, // Don't retry on error
  });

  const galleries = galleriesData || {};
  const galleryPending = galleryIds.length > 0 && isGalleriesLoading && !isGalleriesError;

  // Check if user can edit this place
  const [canEditPlace, setCanEditPlace] = useState(false);
  const [placeSiteId, setPlaceSiteId] = useState<string | null>(null);

  useEffect(() => {
    if (place?.siteId) {
      setPlaceSiteId(place.siteId);
    }
  }, [place?.siteId]);

  // Check place permissions
  useEffect(() => {
    const checkPermissions = async () => {
      if (!isAuthenticated || !user || !resolveQ.data?.entityId || !placeSiteId) {
        setCanEditPlace(false);
        return;
      }

      try {
        // Check global role (superadmin, admin, editor can edit)
        if (isSuperadmin(user.role) || isAdmin(user.role) || canEdit(user.role)) {
          setCanEditPlace(true);
          return;
        }

        // Check site-level role
        const membershipApi = await import("../api/admin.api");
        try {
          const siteMemberships = await membershipApi.getSiteMemberships(placeSiteId, user.id);
          const siteMembership = siteMemberships.find(
            (m) => m.siteId === placeSiteId && m.userId === user.id
          );
          if (
            siteMembership &&
            (siteMembership.role === "siteadmin" || siteMembership.role === "editor")
          ) {
            setCanEditPlace(true);
            return;
          }
        } catch (err) {
          // Site membership check failed, continue to place membership check
        }

        // Check place-level role (owner, manager, editor can edit)
        try {
          const placeMemberships = await membershipApi.getPlaceMemberships(resolveQ.data.entityId, user.id);
          const placeMembership = placeMemberships.find(
            (m) => m.placeId === resolveQ.data.entityId && m.userId === user.id
          );
          if (
            placeMembership &&
            (placeMembership.role === "owner" ||
              placeMembership.role === "manager" ||
              placeMembership.role === "editor")
          ) {
            setCanEditPlace(true);
            return;
          }
        } catch (err) {
          // Place membership check failed
        }

        setCanEditPlace(false);
      } catch (err) {
        console.error("Failed to check place permissions", err);
        setCanEditPlace(false);
      }
    };

    checkPermissions();
  }, [isAuthenticated, user, resolveQ.data?.entityId, placeSiteId]);

  // Handle rating submission
  const [isRatingSaving, setIsRatingSaving] = useState(false);
  const handleRate = async (value: number) => {
    if (!isAuthenticated) {
      // Redirect to login
      sessionStorage.setItem("authReturnUrl", window.location.pathname + window.location.search);
      navigate(`/${lang}/login`);
      return;
    }

    if (!resolveQ.data?.entityId || !lang) return;

    setIsRatingSaving(true);
    try {
      await createOrUpdateRating(lang, resolveQ.data.entityId, value);
      // Refresh place data to get updated rating
      queryClient.invalidateQueries({ queryKey: ["place", resolveQ.data.entityId, lang, siteKey] });
      // Refresh my rating
      await refetchMyRating();
      // Show success toast
      const langCode = lang || "hu";
      if (langCode === "hu") {
        showToast("Köszönjük az értékelést!", "success");
      } else if (langCode === "en") {
        showToast("Thank you for your rating!", "success");
      } else {
        showToast("Vielen Dank für Ihre Bewertung!", "success");
      }
    } catch (error) {
      console.error("Failed to save rating:", error);
      // Show error toast
      const langCode = lang || "hu";
      if (langCode === "hu") {
        showToast("Hiba történt az értékelés mentésekor.", "error");
      } else if (langCode === "en") {
        showToast("An error occurred while saving your rating.", "error");
      } else {
        showToast("Ein Fehler ist beim Speichern Ihrer Bewertung aufgetreten.", "error");
      }
    } finally {
      setIsRatingSaving(false);
    }
  };

  const descriptionRef = useRef<HTMLDivElement>(null);
  const addressRef = useRef<HTMLDivElement>(null);
  const accessibilityRef = useRef<HTMLDivElement>(null);

  // Make images and videos responsive in HTML content
  useEffect(() => {
    const makeMediaResponsive = (container: HTMLElement | null) => {
      if (!container) return;

      // Make all images responsive and add lazy loading with skeleton
      const images = container.querySelectorAll("img");
      images.forEach((img) => {
        // Skip if already wrapped
        if (img.parentElement?.classList.contains("image-skeleton-wrapper")) {
          return;
        }

        img.style.maxWidth = "100%";
        img.style.width = "100%";
        img.style.height = "auto";
        img.style.display = "block";
        img.style.margin = "16px auto";
        img.style.opacity = "0";
        img.style.transition = "opacity 0.3s ease-in-out";
        img.style.boxSizing = "border-box";

        if (!img.hasAttribute("loading")) {
          img.setAttribute("loading", "lazy");
        }

        // Create wrapper with skeleton
        const wrapper = document.createElement("div");
        wrapper.className = "image-skeleton-wrapper";
        wrapper.style.position = "relative";
        wrapper.style.width = "100%";
        wrapper.style.maxWidth = "100%";
        wrapper.style.margin = "16px auto";
        wrapper.style.boxSizing = "border-box";

        // Create skeleton
        const skeleton = document.createElement("div");
        skeleton.className = "image-skeleton";
        skeleton.style.width = "100%";
        skeleton.style.height = img.getAttribute("height") || "auto";
        skeleton.style.minHeight = "200px";
        skeleton.style.background = "linear-gradient(90deg, #f0f0f0 25%, #e0e0e0 50%, #f0f0f0 75%)";
        skeleton.style.backgroundSize = "200% 100%";
        skeleton.style.animation = "skeleton-loading 1.5s ease-in-out infinite";
        skeleton.style.borderRadius = "4px";

        // Insert wrapper before image
        img.parentNode?.insertBefore(wrapper, img);
        wrapper.appendChild(skeleton);
        wrapper.appendChild(img);

        // Handle image load
        const handleLoad = () => {
          img.style.opacity = "1";
          skeleton.style.display = "none";
        };

        if (img.complete) {
          handleLoad();
        } else {
          img.addEventListener("load", handleLoad, { once: true });
          img.addEventListener(
            "error",
            () => {
              skeleton.style.display = "none";
              img.style.opacity = "1";
            },
            { once: true }
          );
        }
      });

      // Make all videos responsive
      const videos = container.querySelectorAll("video");
      videos.forEach((video) => {
        video.style.maxWidth = "100%";
        video.style.height = "auto";
        video.style.display = "block";
        video.style.margin = "16px auto";
      });

      // Make iframes responsive (for embedded videos)
      const iframes = container.querySelectorAll("iframe");
      iframes.forEach((iframe) => {
        iframe.style.maxWidth = "100%";
        iframe.style.height = "auto";
        iframe.style.display = "block";
        iframe.style.margin = "16px auto";
        // Maintain aspect ratio for iframes (16:9)
        const wrapper = document.createElement("div");
        wrapper.style.position = "relative";
        wrapper.style.paddingBottom = "56.25%"; // 16:9 aspect ratio
        wrapper.style.height = "0";
        wrapper.style.overflow = "hidden";
        wrapper.style.margin = "16px auto";
        iframe.style.position = "absolute";
        iframe.style.top = "0";
        iframe.style.left = "0";
        iframe.style.width = "100%";
        iframe.style.height = "100%";
        iframe.parentNode?.insertBefore(wrapper, iframe);
        wrapper.appendChild(iframe);
      });
    };

    makeMediaResponsive(descriptionRef.current);
    makeMediaResponsive(addressRef.current);
    makeMediaResponsive(accessibilityRef.current);

    // Add skeleton animation CSS if not already added
    if (!document.getElementById("skeleton-animation-style")) {
      const style = document.createElement("style");
      style.id = "skeleton-animation-style";
      style.textContent = `
        @keyframes skeleton-loading {
          0% {
            background-position: 200% 0;
          }
          100% {
            background-position: -200% 0;
          }
        }
      `;
      document.head.appendChild(style);
    }
  }, [place?.description, place?.contact?.address, place?.accessibility]);

  const seo = useMemo(() => {
    // Leave SSR head alone while loading; NotFoundPage applies noindex on soft-404.
    if (!place) return undefined;
    const canonical = absoluteCanonical();
    const origin = window.location.origin;
    const breadcrumbs: Array<{ name: string; url: string }> = [
      {
        name: platformSettings?.siteName || t("common.siteName"),
        url: `${origin}${buildUrl({ lang: lang as Lang, siteKey })}`,
      },
    ];
    if (place.townSlug) {
      breadcrumbs.push({
        name: place.townName || place.townSlug.replace(/-/g, " "),
        url: `${origin}${townExploreHref(
          lang as Lang,
          place.siteKey || siteKey || "",
          place.townSlug
        )}`,
      });
    }
    breadcrumbs.push({ name: place.name, url: canonical });
    return buildPlaceSeo(place.seo, place, {
      canonical,
      indexable: place.seo?.indexable ?? platformSettings?.isCrawlable,
      breadcrumbs,
    });
  }, [place, platformSettings, t, lang, siteKey]);

  const languages = usePublishedLanguages();

  useSeo(seo, {
    siteName: platformSettings?.siteName,
    languages,
    lang,
  });

  if (!slug) {
    return <NotFoundPage />;
  }

  if (resolveQ.isLoading) {
    if (isPublicSsrPending()) return null;
    return (
      <>
        <FloatingHeader visitorAuth />
        <PublicPageSkeleton bleedHero label={t("common.loading")} />
      </>
    );
  }

  if (resolveQ.isError) {
    const status = (resolveQ.error as { status?: number })?.status;
    if (status === 404) {
      return <NotFoundPage />;
    }
    devLog.error("[PlaceDetailPage] resolve failed", resolveQ.error);
    return (
      <ErrorState
        title={t("error.internalServerError")}
        message={t("error.serverErrorDescription")}
        variant="minimal"
        statusCode={500}
      />
    );
  }

  // Check if resolved entity type is place
  if (resolveQ.data && resolveQ.data.entityType !== "place") {
    return <NotFoundPage />;
  }

  // Show skeleton while loading place (full-bleed hero + cream sheet — matches paint)
  if (isLoading) {
    if (isPublicSsrPending()) return null;
    return (
      <>
        <FloatingHeader visitorAuth />
        <PublicPageSkeleton bleedHero label={t("common.loading")} />
      </>
    );
  }

  if (isError) {
    const status = (error as { status?: number } | null)?.status;
    if (status === 404) {
      return <NotFoundPage />;
    }
    devLog.error("[PlaceDetailPage] place load failed", error);
    return (
      <ErrorState
        title={t("error.internalServerError")}
        message={t("error.serverErrorDescription")}
        variant="minimal"
        statusCode={500}
      />
    );
  }

  if (!place) {
    return <NotFoundPage />;
  }

  // Build edit URL if user can edit
  const editUrl =
    canEditPlace && resolveQ.data?.entityId
      ? `/${lang}/admin/places?edit=${resolveQ.data.entityId}`
      : undefined;
  const heroSrc =
    sanitizeImageUrl(place.heroImage) ||
    sanitizeImageUrl(platformSettings?.defaultPlaceholderDetailHeroImage) ||
    "";
  const hasHero = Boolean(heroSrc);

  return (
    <>
      <FloatingHeader
        visitorAuth
        editUrl={editUrl}
        showEditButton={canEditPlace}
        mapTownSlug={place.townSlug}
      />
      <div
        className="place-detail-shell"
        style={{
          minHeight: "100vh",
          background: "transparent",
          // Desktop: bleed hero under the fixed header. Mobile: clear the nav
          // so the breadcrumb row does not sit on the hero image.
          paddingTop:
            hasHero && !isMobile ? 0 : "clamp(72px, 8vw, 88px)",
        }}
      >
        <style>{`
          @media (max-width: 767px) {
            .place-detail-article {
              padding-bottom: 20px !important;
            }
            .place-detail-rating {
              margin: 0 16px 12px !important;
            }
            .place-detail-rating__row {
              padding: 10px !important;
              gap: 8px !important;
              align-items: flex-start !important;
            }
            .place-detail-rating__lead {
              min-width: 0 !important;
              flex: 1 1 auto !important;
            }
            .place-detail-back {
              margin: 24px 16px 0 !important;
              padding-top: 16px !important;
              padding-bottom: 0 !important;
            }
          }
        `}</style>
        <article
          className="place-detail-article"
          style={{
            maxWidth: 1920,
            margin: "0 auto",
            paddingBottom: 64,
            width: "100%",
            boxSizing: "border-box",
          }}
        >
          {/* Hero: SPA paints once revealPublicSpa() drops #hl-lcp. */}
          {hasHero && (
            <div
              style={{
                width: "100%",
                maxWidth: 1920,
                margin: "0 auto 16px",
                aspectRatio: "16 / 9",
                maxHeight: 640,
                borderRadius: 0,
                overflow: "hidden",
                boxShadow: "0 12px 24px -16px rgba(0, 0, 0, 0.35)",
                position: "relative",
                boxSizing: "border-box",
              }}
            >
              <ImageWithSkeleton
                src={heroSrc}
                alt={place.name}
                priority
                width={960}
                height={540}
                sizes="100vw"
                style={{
                  width: "100%",
                  height: "100%",
                  maxWidth: "100%",
                  objectFit: "cover",
                  display: "block",
                }}
                skeletonStyle={{
                  borderRadius: "var(--hl-radius-card, 16px)",
                }}
              />

              {/* Edit button - top right */}
              {canEditPlace && editUrl && (
                <Link
                  to={editUrl}
                  style={{
                    position: "absolute",
                    top: 12,
                    right: 12,
                    padding: "10px 12px",
                    background: "rgba(102, 126, 234, 0.9)",
                    border: "none",
                    borderRadius: 8,
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    boxShadow: "0 4px 12px rgba(0, 0, 0, 0.3)",
                    transition: "all 0.2s ease",
                    textDecoration: "none",
                    backdropFilter: "blur(8px)",
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.background = "rgba(102, 126, 234, 1)";
                    e.currentTarget.style.transform = "translateY(-2px)";
                    e.currentTarget.style.boxShadow = "0 6px 16px rgba(0, 0, 0, 0.4)";
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.background = "rgba(102, 126, 234, 0.9)";
                    e.currentTarget.style.transform = "translateY(0)";
                    e.currentTarget.style.boxShadow = "0 4px 12px rgba(0, 0, 0, 0.3)";
                  }}
                  title={t("common.edit") || "Szerkesztés"}
                >
                  <svg
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="white"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M11 4H4C3.46957 4 2.96086 4.21071 2.58579 4.58579C2.21071 4.96086 2 5.46957 2 6V20C2 20.5304 2.21071 21.0391 2.58579 21.4142C2.96086 21.7893 3.46957 22 4 22H18C18.5304 22 19.0391 21.7893 19.4142 21.4142C19.7893 21.0391 20 20.5304 20 20V13" />
                    <path d="M18.5 2.50001C18.8978 2.10219 19.4374 1.87869 20 1.87869C20.5626 1.87869 21.1022 2.10219 21.5 2.50001C21.8978 2.89784 22.1213 3.43741 22.1213 4.00001C22.1213 4.56262 21.8978 5.10219 21.5 5.50001L12 15L8 16L9 12L18.5 2.50001Z" />
                  </svg>
                </Link>
              )}

              {/* Category badges overlaid on image - top left */}
              {place.category && (
                <div
                  style={{
                    position: "absolute",
                    top: 12,
                    left: 12,
                    display: "flex",
                    gap: 8,
                    flexWrap: "wrap",
                    justifyContent: "flex-start",
                  }}
                >
                  <Badge
                    variant="category"
                    color="#c45c26"
                    size="medium"
                    uppercase={true}
                    opacity={0.95}
                    style={{
                      backdropFilter: "blur(8px)",
                      boxShadow: "0 2px 8px rgba(0, 0, 0, 0.2)",
                    }}
                  >
                    {place.category}
                  </Badge>
                  {place.priceBand && (
                    <Badge
                      variant="priceBand"
                      size="medium"
                      opacity={0.95}
                      style={{
                        backdropFilter: "blur(8px)",
                        boxShadow: "0 2px 8px rgba(0, 0, 0, 0.2)",
                      }}
                    >
                      {place.priceBand}
                    </Badge>
                  )}
                </div>
              )}

              {/* Tags overlaid on image - bottom right */}
              {place.tags && place.tags.length > 0 && (
                <div
                  style={{
                    position: "absolute",
                    bottom: 12,
                    right: 12,
                    display: "flex",
                    gap: 8,
                    flexWrap: "wrap",
                    justifyContent: "flex-end",
                  }}
                >
                  {place.tags.map((tag) => (
                    <Badge
                      key={tag}
                      variant="tag"
                      size="medium"
                      opacity={0.95}
                      style={{
                        backdropFilter: "blur(8px)",
                        boxShadow: "0 2px 8px rgba(0, 0, 0, 0.2)",
                      }}
                    >
                      {tag}
                    </Badge>
                  ))}
                </div>
              )}
            </div>
          )}

          <div
            style={{
              maxWidth: "var(--hl-content-max, 960px)",
              margin: "0 auto",
              width: "100%",
              padding: "0 var(--hl-content-pad-x, 0px)",
              boxSizing: "border-box",
            }}
          >
          {/* One cream card: title + lead + long description (no navy duplicate, no SSR LCP echo). */}
          <div
            ref={descriptionRef}
            style={{
              margin: "0 16px 24px",
              background: "var(--hl-card)",
              padding: "clamp(16px, 4vw, 32px)",
              borderRadius: "var(--hl-radius-card, 16px)",
              boxShadow: "0 2px 8px rgba(0, 0, 0, 0.04)",
              width: "calc(100% - 32px)",
              maxWidth: "100%",
              boxSizing: "border-box",
            }}
          >
            <h1
              style={{
                margin: "0 0 12px",
                fontSize: "clamp(28px, 5vw, 42px)",
                fontWeight: 700,
                fontFamily:
                  "'Poppins', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                lineHeight: 1.2,
                letterSpacing: "-0.02em",
                wordWrap: "break-word",
                overflowWrap: "break-word",
                color: "var(--hl-ink, #1b1730)",
              }}
            >
              {place.name}
            </h1>
            <PlaceWhereLead place={place} longDescription={place.description || ""} />
            {place.description?.trim() ? (
                <>
                  <style>{`
                  .description-content {
                    font-family: 'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
                    font-size: clamp(17px, 3.5vw, 19px);
                    line-height: 1.8;
                    color: var(--hl-muted);
                  }
                  .description-content p {
                    font-family: 'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
                    font-size: clamp(17px, 3.5vw, 19px);
                    line-height: 1.8;
                    color: var(--hl-muted);
                    margin: 0 0 1.2em 0;
                  }
                  .description-content p:last-child {
                    margin-bottom: 0;
                  }
                  .description-content h1,
                  .description-content h2,
                  .description-content h3,
                  .description-content h4,
                  .description-content h5,
                  .description-content h6 {
                    font-family: 'Poppins', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
                    color: var(--hl-ink);
                    margin-top: 1.5em;
                    margin-bottom: 0.8em;
                  }
                  .description-content h1:first-child,
                  .description-content h2:first-child,
                  .description-content h3:first-child,
                  .description-content h4:first-child,
                  .description-content h5:first-child,
                  .description-content h6:first-child {
                    margin-top: 0;
                  }
                  .description-content ul,
                  .description-content ol {
                    font-family: 'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
                    font-size: clamp(17px, 3.5vw, 19px);
                    line-height: 1.8;
                    color: var(--hl-muted);
                    margin: 1.2em 0;
                    padding-left: 1.5em;
                  }
                  .description-content li {
                    margin: 0.6em 0;
                  }
                  .description-content a {
                    color: var(--hl-accent);
                    text-decoration: none;
                    transition: color 0.2s;
                  }
                  .description-content a:hover {
                    color: var(--hl-navy);
                    text-decoration: underline;
                  }
                  .description-content strong,
                  .description-content b {
                    font-weight: 600;
                    color: var(--hl-ink);
                  }
                  .description-content em,
                  .description-content i {
                    font-style: italic;
                  }
                  .description-content blockquote {
                    border-left: 4px solid #c45c26;
                    padding-left: 1.5em;
                    margin: 1.5em 0;
                    font-style: italic;
                    color: var(--hl-muted, #665d78);
                  }
                `}</style>
                  <div className="description-content">
                    <ShortcodeRenderer
                      content={place.description}
                      lang={lang!}
                      siteKey={siteKey!}
                      hideGalleries={
                        !place.openingHours?.length &&
                        galleryIds.length > 0 &&
                        (Object.keys(galleries).length > 0 || galleryPending)
                      }
                    />
                  </div>
                </>
              ) : null}
          </div>

          {/* Rating Section with Share Icons in frame */}
          <div className="place-detail-rating" style={{ margin: "0 16px 24px" }}>
            {isAuthenticated ? (
              /* Interactive rating (if authenticated) with share icons */
              <div
                className="place-detail-rating__row"
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "12px",
                  padding: "12px",
                  background: "var(--hl-card)",
                  borderRadius: "8px",
                  border: "1px solid #e5e7eb",
                  flexWrap: "wrap",
                }}
              >
                <div
                  className="place-detail-rating__lead"
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: "4px",
                    flex: 1,
                    minWidth: "200px",
                  }}
                >
                  <span style={{ fontSize: "14px", fontWeight: 500, color: "var(--hl-muted, #665d78)" }}>
                    {!myRating
                      ? lang === "hu"
                        ? "Értékeld a helyet:"
                        : lang === "en"
                          ? "Rate this place:"
                          : "Bewerten Sie diesen Ort:"
                      : lang === "hu"
                        ? "Módosítsd az értékelésed:"
                        : lang === "en"
                          ? "Update your rating:"
                          : "Aktualisieren Sie Ihre Bewertung:"}
                  </span>
                  <StarRating
                    avg={place.rating?.avg ?? null}
                    count={place.rating?.count ?? null}
                    interactive={true}
                    initialValue={myRating?.value ?? null}
                    onRate={handleRate}
                    saving={isRatingSaving}
                    size="md"
                  />
                </div>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end" }}>
                  <SocialShareButtons
                    url={absoluteCanonical()}
                    title={place.name}
                    description={place.description || ""}
                    image={place.heroImage || undefined}
                    contentType="place"
                    itemId={place.id}
                  />
                </div>
              </div>
            ) : (
              /* Read-only rating display (if not authenticated) with share icons */
              <div
                className="place-detail-rating__row"
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "12px",
                  padding: "12px",
                  background: "var(--hl-card)",
                  borderRadius: "8px",
                  border: "1px solid #e5e7eb",
                  flexWrap: "wrap",
                }}
              >
                <div
                  className="place-detail-rating__lead"
                  style={{ flex: 1, minWidth: "200px" }}
                >
                  <StarRating
                    avg={place.rating?.avg ?? null}
                    count={place.rating?.count ?? null}
                    interactive={false}
                    size="md"
                  />
                  <Link
                    to={visitorAuthPath(lang || "hu", "login")}
                    onClick={() => rememberAuthReturn()}
                    style={{
                      display: "inline-block",
                      marginTop: 6,
                      fontSize: 14,
                      fontWeight: 600,
                      color: "var(--hl-ink, #1b1730)",
                      textDecoration: "underline",
                    }}
                  >
                    {t("public.visitorAuth.loginToRate")}
                  </Link>
                </div>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end" }}>
                  <SocialShareButtons
                    url={absoluteCanonical()}
                    title={place.name}
                    description={place.description || ""}
                    image={place.heroImage || undefined}
                    contentType="place"
                    itemId={place.id}
                  />
                </div>
              </div>
            )}
          </div>

          {Number.isFinite(place.location?.lat) && Number.isFinite(place.location?.lng) && (
            (() => {
              // Mobile: ~2/3 of desktop height; map stays locked and centered on the place.
              const mapHeight = isMobile ? 312 : 468;
              return (
            <div
              style={{
                margin: "0 16px 24px",
                height: mapHeight,
                borderRadius: "var(--hl-radius-card, 12px)",
                overflow: "hidden",
                background: "rgba(27, 23, 48, 0.06)",
              }}
            >
              {mapReady ? (
              <Suspense
                fallback={
                  <PublicSkeletonBlock
                    style={{ display: "block", width: "100%", height: "100%", borderRadius: 12 }}
                  />
                }
              >
                <MapComponent
                  latitude={place.location.lat}
                  longitude={place.location.lng}
                  defaultZoom={16}
                  height={mapHeight}
                  interactive={false}
                  hideLocationButton
                  markers={[
                    {
                      id: place.id,
                      lat: place.location.lat,
                      lng: place.location.lng,
                      name: place.name,
                    },
                  ]}
                />
              </Suspense>
              ) : (
                <button
                  type="button"
                  onClick={() => setMapReady(true)}
                  style={{
                    display: "grid",
                    placeItems: "center",
                    width: "100%",
                    height: "100%",
                    border: 0,
                    padding: 16,
                    background:
                      "linear-gradient(180deg, rgba(27, 23, 48, 0.04), rgba(27, 23, 48, 0.1))",
                    color: "var(--hl-ink, #1b1730)",
                    font: "inherit",
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  {place.name}
                </button>
              )}
            </div>
              );
            })()
          )}

          {/* Contact and Opening Hours side by side */}
          {(() => {
            // Check if contact has any actual data (not just null/undefined fields)
            const hasContact =
              place.contact &&
              (place.contact.address ||
                place.contact.phone ||
                place.contact.email ||
                place.contact.website ||
                place.contact.facebook ||
                place.contact.whatsapp);
            const hasOpeningHours = place.openingHours && place.openingHours.length > 0;
            const hasGallery = galleryIds.length > 0 && Object.keys(galleries).length > 0;
            // Reserve gallery column while fetching so contact layout does not jump 1→2 cols
            const showGallerySlot = hasGallery || galleryPending;

            // Show grid if we have contact, opening hours, or gallery (incl. pending)
            if (!hasContact && !hasOpeningHours && !showGallerySlot) {
              return null;
            }

            // Always two columns on desktop if we have gallery or both contact and opening hours
            const shouldShowTwoColumns = (hasContact && hasOpeningHours) || showGallerySlot;

            return (
              <div
                className="contact-opening-hours-grid"
                style={{
                  margin: "0 16px 24px",
                  display: "grid",
                  gridTemplateColumns: shouldShowTwoColumns ? "1fr 1fr" : "1fr",
                  gap: 12,
                  width: "auto",
                  maxWidth: "100%",
                  boxSizing: "border-box",
                }}
              >
                <style>{`
                @media (max-width: 767px) {
                  .contact-opening-hours-grid {
                    grid-template-columns: 1fr !important;
                  }
                  .contact-opening-hours-grid > * {
                    width: 100%;
                    min-width: 0;
                    max-width: 100%;
                  }
                  .gallery-compact {
                    order: 2;
                  }
                }
              `}</style>
                {/* Contact Information - Left */}
                {(() => {
                  const hasContact =
                    place.contact &&
                    (place.contact.address ||
                      place.contact.phone ||
                      place.contact.email ||
                      place.contact.website ||
                      place.contact.facebook ||
                      place.contact.whatsapp);

                  // Use compact mode if gallery is shown on the right (no opening hours)
                  const isCompact = showGallerySlot && !hasOpeningHours;

                  return hasContact ? (
                    <div
                      className="hl-content-card hl-contact-panel"
                      style={{
                        padding: isCompact ? "12px" : "16px",
                        borderRadius: "var(--hl-radius-card, 12px)",
                        display: "flex",
                        flexDirection: "column",
                      }}
                    >
                      <style>{`
                        .hl-contact-panel .hl-contact-row {
                          background: rgba(27, 23, 48, 0.04);
                          border: 1px solid var(--hl-line-on-card);
                          padding: 10px 12px;
                          border-radius: 8px;
                        }
                        .hl-contact-panel .hl-contact-row strong {
                          color: var(--hl-muted) !important;
                        }
                        .hl-contact-panel .hl-contact-row,
                        .hl-contact-panel .hl-contact-row div,
                        .hl-contact-panel .hl-contact-row span,
                        .hl-contact-panel .hl-contact-row p {
                          color: var(--hl-ink) !important;
                        }
                        .hl-contact-panel .hl-contact-row a {
                          color: var(--hl-accent) !important;
                        }
                      `}</style>
                      <h2
                        style={{
                          fontSize: "clamp(18px, 3vw, 24px)",
                          fontWeight: 600,
                          fontFamily:
                            "'Poppins', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                          color: "var(--hl-ink)",
                          marginBottom: isCompact ? "8px" : "clamp(12px, 2vw, 20px)",
                          marginTop: 0,
                        }}
                      >
                        {t("public.contact")}
                      </h2>
                      <div
                        style={{
                          display: "flex",
                          flexDirection: "column",
                          gap: 10,
                        }}
                      >
                        {place.contact.address && (
                          <div
                            className="hl-contact-row"
                            style={{
                              padding: "10px 12px",
                              borderRadius: 8,
                            }}
                          >
                            <strong
                              style={{
                                color: "rgba(255, 255, 255, 0.9)",
                                fontSize: 11,
                                display: "flex",
                                alignItems: "center",
                                gap: 6,
                                marginBottom: 6,
                                textTransform: "uppercase",
                                letterSpacing: "0.05em",
                                fontWeight: 500,
                                fontFamily:
                                  "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                              }}
                            >
                              <span>📍</span>
                              {t("public.address")}
                            </strong>
                            <div
                              ref={addressRef}
                              style={{
                                color: "white",
                                fontSize: "clamp(14px, 3.5vw, 16px)",
                                lineHeight: 1.5,
                                fontFamily:
                                  "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                                fontWeight: 400,
                              }}
                            >
                              <ShortcodeRenderer
                                content={place.contact.address}
                                lang={lang!}
                                siteKey={siteKey!}
                                style={{ color: "var(--hl-ink)" }}
                              />
                            </div>
                          </div>
                        )}
                        {place.contact.phone && (
                          <div
                            className="hl-contact-row"
                            style={{
                              padding: "10px 12px",
                              borderRadius: 8,
                            }}
                          >
                            <strong
                              style={{
                                color: "rgba(255, 255, 255, 0.9)",
                                fontSize: 11,
                                display: "flex",
                                alignItems: "center",
                                gap: 6,
                                marginBottom: 6,
                                textTransform: "uppercase",
                                letterSpacing: "0.05em",
                                fontWeight: 500,
                                fontFamily:
                                  "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                              }}
                            >
                              <span>📱</span>
                              {t("public.phone")}
                            </strong>
                            <a
                              href={`tel:${place.contact.phone.replace(/\s/g, "")}`}
                              onClick={() =>
                                trackGtmContactClick({
                                  method: "phone",
                                  itemId: place.id,
                                  itemName: place.name,
                                  itemType: "place",
                                })
                              }
                              style={{
                                color: "white",
                                textDecoration: "none",
                                fontSize: "clamp(14px, 3.5vw, 16px)",
                                fontFamily:
                                  "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                                fontWeight: 500,
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 6,
                                transition: "all 0.2s",
                              }}
                              onMouseEnter={(e) => {
                                e.currentTarget.style.textDecoration = "underline";
                                e.currentTarget.style.transform = "translateX(4px)";
                              }}
                              onMouseLeave={(e) => {
                                e.currentTarget.style.textDecoration = "none";
                                e.currentTarget.style.transform = "translateX(0)";
                              }}
                            >
                              {place.contact.phone}
                              <span
                                style={{
                                  fontSize: "clamp(13px, 3vw, 15px)",
                                  fontFamily:
                                    "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                                }}
                              >
                                →
                              </span>
                            </a>
                          </div>
                        )}
                        {place.contact.email && (
                          <div
                            className="hl-contact-row"
                            style={{
                              padding: "10px 12px",
                              borderRadius: 8,
                            }}
                          >
                            <strong
                              style={{
                                color: "rgba(255, 255, 255, 0.9)",
                                fontSize: 11,
                                display: "flex",
                                alignItems: "center",
                                gap: 6,
                                marginBottom: 6,
                                textTransform: "uppercase",
                                letterSpacing: "0.05em",
                                fontWeight: 500,
                                fontFamily:
                                  "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                              }}
                            >
                              <span>✉️</span>
                              {t("public.email")}
                            </strong>
                            <a
                              href={`mailto:${place.contact.email}`}
                              onClick={() =>
                                trackGtmContactClick({
                                  method: "email",
                                  itemId: place.id,
                                  itemName: place.name,
                                  itemType: "place",
                                })
                              }
                              style={{
                                color: "white",
                                textDecoration: "none",
                                fontSize: "clamp(14px, 3.5vw, 16px)",
                                fontFamily:
                                  "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                                fontWeight: 400,
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 6,
                                wordBreak: "break-word",
                                transition: "all 0.2s",
                              }}
                              onMouseEnter={(e) => {
                                e.currentTarget.style.textDecoration = "underline";
                                e.currentTarget.style.transform = "translateX(4px)";
                              }}
                              onMouseLeave={(e) => {
                                e.currentTarget.style.textDecoration = "none";
                                e.currentTarget.style.transform = "translateX(0)";
                              }}
                            >
                              {place.contact.email}
                              <span
                                style={{
                                  fontSize: "clamp(13px, 3vw, 15px)",
                                  fontFamily:
                                    "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                                }}
                              >
                                →
                              </span>
                            </a>
                          </div>
                        )}
                        {place.contact.website && (
                          <div
                            className="hl-contact-row"
                            style={{
                              padding: "10px 12px",
                              borderRadius: 8,
                            }}
                          >
                            <strong
                              style={{
                                color: "rgba(255, 255, 255, 0.9)",
                                fontSize: 11,
                                display: "flex",
                                alignItems: "center",
                                gap: 6,
                                marginBottom: 6,
                                textTransform: "uppercase",
                                letterSpacing: "0.05em",
                                fontWeight: 500,
                                fontFamily:
                                  "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                              }}
                            >
                              <span>🌐</span>
                              {t("public.website")}
                            </strong>
                            <a
                              href={place.contact.website}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={() =>
                                trackGtmContactClick({
                                  method: "website",
                                  itemId: place.id,
                                  itemName: place.name,
                                  itemType: "place",
                                })
                              }
                              style={{
                                color: "white",
                                textDecoration: "none",
                                fontSize: "clamp(14px, 3.5vw, 16px)",
                                fontFamily:
                                  "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                                fontWeight: 400,
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 6,
                                wordBreak: "break-all",
                                transition: "all 0.2s",
                              }}
                              onMouseEnter={(e) => {
                                e.currentTarget.style.textDecoration = "underline";
                                e.currentTarget.style.transform = "translateX(4px)";
                              }}
                              onMouseLeave={(e) => {
                                e.currentTarget.style.textDecoration = "none";
                                e.currentTarget.style.transform = "translateX(0)";
                              }}
                            >
                              {place.contact.website.replace(/^https?:\/\//i, "")}
                              <span
                                style={{
                                  fontSize: "clamp(13px, 3vw, 15px)",
                                  fontFamily:
                                    "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                                }}
                              >
                                ↗
                              </span>
                            </a>
                          </div>
                        )}
                        {place.contact.facebook && (
                          <div
                            className="hl-contact-row"
                            style={{
                              padding: "10px 12px",
                              borderRadius: 8,
                            }}
                          >
                            <strong
                              style={{
                                color: "rgba(255, 255, 255, 0.9)",
                                fontSize: 11,
                                display: "flex",
                                alignItems: "center",
                                gap: 6,
                                marginBottom: 6,
                                textTransform: "uppercase",
                                letterSpacing: "0.05em",
                                fontWeight: 500,
                                fontFamily:
                                  "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                              }}
                            >
                              <span>📘</span>
                              Facebook
                            </strong>
                            <a
                              href={place.contact.facebook}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={() =>
                                trackGtmContactClick({
                                  method: "facebook",
                                  itemId: place.id,
                                  itemName: place.name,
                                  itemType: "place",
                                })
                              }
                              style={{
                                color: "white",
                                textDecoration: "none",
                                fontSize: "clamp(14px, 3.5vw, 16px)",
                                fontFamily:
                                  "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                                fontWeight: 400,
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 6,
                                wordBreak: "break-all",
                                transition: "all 0.2s",
                              }}
                              onMouseEnter={(e) => {
                                e.currentTarget.style.textDecoration = "underline";
                                e.currentTarget.style.transform = "translateX(4px)";
                              }}
                              onMouseLeave={(e) => {
                                e.currentTarget.style.textDecoration = "none";
                                e.currentTarget.style.transform = "translateX(0)";
                              }}
                            >
                              {place.contact.facebook.replace(
                                /^https?:\/\/(www\.)?facebook\.com\//i,
                                ""
                              )}
                              <span
                                style={{
                                  fontSize: "clamp(13px, 3vw, 15px)",
                                  fontFamily:
                                    "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                                }}
                              >
                                ↗
                              </span>
                            </a>
                          </div>
                        )}
                        {place.contact.whatsapp && (
                          <div
                            className="hl-contact-row"
                            style={{
                              padding: "10px 12px",
                              borderRadius: 8,
                            }}
                          >
                            <strong
                              style={{
                                color: "rgba(255, 255, 255, 0.9)",
                                fontSize: 11,
                                display: "flex",
                                alignItems: "center",
                                gap: 6,
                                marginBottom: 6,
                                textTransform: "uppercase",
                                letterSpacing: "0.05em",
                                fontWeight: 500,
                                fontFamily:
                                  "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                              }}
                            >
                              <span>💬</span>
                              WhatsApp
                            </strong>
                            <a
                              href={`https://wa.me/${place.contact.whatsapp.replace(/[^\d]/g, "")}`}
                              onClick={() =>
                                trackGtmContactClick({
                                  method: "whatsapp",
                                  itemId: place.id,
                                  itemName: place.name,
                                  itemType: "place",
                                })
                              }
                              target="_blank"
                              rel="noopener noreferrer"
                              style={{
                                color: "white",
                                textDecoration: "none",
                                fontSize: "clamp(14px, 3.5vw, 16px)",
                                fontFamily:
                                  "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                                fontWeight: 500,
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 6,
                                transition: "all 0.2s",
                              }}
                              onMouseEnter={(e) => {
                                e.currentTarget.style.textDecoration = "underline";
                                e.currentTarget.style.transform = "translateX(4px)";
                              }}
                              onMouseLeave={(e) => {
                                e.currentTarget.style.textDecoration = "none";
                                e.currentTarget.style.transform = "translateX(0)";
                              }}
                            >
                              {place.contact.whatsapp}
                              <span
                                style={{
                                  fontSize: "clamp(13px, 3vw, 15px)",
                                  fontFamily:
                                    "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                                }}
                              >
                                →
                              </span>
                            </a>
                          </div>
                        )}
                      </div>
                    </div>
                  ) : null;
                })()}

                {/* Opening Hours - Right, or Gallery if no opening hours but has address */}
                {place.openingHours && place.openingHours.length > 0 ? (
                  <div
                    className="hl-content-card hl-hours-panel"
                    style={{
                      padding: "16px",
                      borderRadius: "var(--hl-radius-card, 12px)",
                      minWidth: 0,
                      width: "100%",
                      boxSizing: "border-box",
                    }}
                  >
                    <h2
                      style={{
                        fontSize: 16,
                        fontWeight: 600,
                        fontFamily:
                          "'Poppins', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                        color: "var(--hl-ink, #1b1730)",
                        marginBottom: 12,
                        display: "flex",
                        alignItems: "center",
                        gap: 6,
                      }}
                    >
                      <span style={{ fontSize: 18 }} aria-hidden>
                        🕐
                      </span>
                      {t("public.openingHours")}
                    </h2>
                    <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                      {place.openingHours.map((oh, index) => {
                        const dayName = t(`common.dayOfWeek.${oh.dayOfWeek}`);
                        const isToday = (() => {
                          const now = new Date();
                          const currentDayOfWeek = (now.getDay() + 6) % 7; // Convert Sunday (0) to last (6), Monday (1) to 0, etc.
                          return oh.dayOfWeek === currentDayOfWeek;
                        })();

                        return (
                          <div
                            key={index}
                            className={isToday ? "hl-hours-today" : undefined}
                            style={{
                              display: "flex",
                              justifyContent: "space-between",
                              alignItems: "center",
                              gap: 12,
                              padding: "8px 10px",
                              background: isToday
                                ? "color-mix(in srgb, var(--hl-accent, #c45c26) 10%, transparent)"
                                : "transparent",
                              borderRadius: 6,
                              border: isToday
                                ? "1px solid color-mix(in srgb, var(--hl-accent, #c45c26) 28%, transparent)"
                                : "1px solid transparent",
                              minWidth: 0,
                            }}
                          >
                            <span
                              style={{
                                fontWeight: isToday ? 600 : 400,
                                fontFamily:
                                  "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                                color: isToday
                                  ? "var(--hl-accent, #c45c26)"
                                  : "var(--hl-ink, #1b1730)",
                                fontSize: "clamp(14px, 3.5vw, 16px)",
                                minWidth: 0,
                              }}
                            >
                              {dayName}
                              {isToday && (
                                <span
                                  style={{
                                    marginLeft: 6,
                                    fontSize: 10,
                                    color: "var(--hl-accent, #c45c26)",
                                    fontWeight: 500,
                                    fontFamily:
                                      "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                                  }}
                                >
                                  (Ma)
                                </span>
                              )}
                            </span>
                            <span
                              style={{
                                color: oh.isClosed
                                  ? "var(--hl-muted, #665d78)"
                                  : "var(--hl-ink, #1b1730)",
                                fontSize: "clamp(14px, 3.5vw, 16px)",
                                fontFamily:
                                  "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                                fontWeight: 400,
                                whiteSpace: "nowrap",
                                flexShrink: 0,
                              }}
                            >
                              {oh.isClosed ? (
                                <span style={{ fontStyle: "italic" }}>{t("common.closed")}</span>
                              ) : oh.openTime && oh.closeTime ? (
                                `${oh.openTime} - ${oh.closeTime}`
                              ) : (
                                "-"
                              )}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : // Gallery in opening hours position if no opening hours (or empty space if no gallery)
                showGallerySlot ? (
                  <div
                    style={{
                      background: "var(--hl-card)",
                      padding: "12px",
                      borderRadius: "var(--hl-radius-card, 12px)",
                      boxShadow: "0 4px 12px rgba(0, 0, 0, 0.08)",
                      border: "1px solid rgba(102, 126, 234, 0.1)",
                      display: "flex",
                      flexDirection: "column",
                      minHeight: 220,
                    }}
                    className="gallery-compact"
                  >
                    {galleryPending ? (
                      <div
                        role="status"
                        aria-busy="true"
                        aria-label={t("common.loading")}
                        style={{
                          display: "grid",
                          gridTemplateColumns: "1fr 1fr",
                          gap: 6,
                        }}
                      >
                        <PublicSkeletonBlock style={{ display: "block", aspectRatio: "4 / 3", borderRadius: 8 }} />
                        <PublicSkeletonBlock style={{ display: "block", aspectRatio: "4 / 3", borderRadius: 8 }} />
                        <PublicSkeletonBlock style={{ display: "block", aspectRatio: "4 / 3", borderRadius: 8 }} />
                        <PublicSkeletonBlock style={{ display: "block", aspectRatio: "4 / 3", borderRadius: 8 }} />
                      </div>
                    ) : (
                        <Suspense fallback={null}>
                          {galleryIds.map((galleryId) => {
                            const gallery = galleries[galleryId];
                            if (!gallery || !gallery.images || gallery.images.length === 0) return null;
                            return (
                              <GalleryViewer
                                key={galleryId}
                                images={gallery.images}
                                name={gallery.name}
                                layout={gallery.layout}
                                aspect={gallery.aspect}
                                compact={true}
                              />
                            );
                          })}
                        </Suspense>
                    )}
                  </div>
                ) : null}
              </div>
            );
          })()}

          {/* Floorplan stays after the hours, when the place has a description. */}
          {place.description && place.description.trim() && (
            <>

              {/* Floorplan - Full width, below description */}
              {floorplans &&
                Array.isArray(floorplans) &&
                floorplans.length > 0 &&
                !isLoadingFloorplans && (
                  <div
                    style={{
                      margin: "0 16px 32px",
                      background: "var(--hl-card)",
                      padding: "clamp(16px, 4vw, 32px)",
                      borderRadius: "var(--hl-radius-card, 16px)",
                      boxShadow: "0 2px 8px rgba(0, 0, 0, 0.04)",
                      width: "calc(100% - 32px)",
                      maxWidth: "100%",
                      boxSizing: "border-box",
                      position: "relative",
                      overflow: "hidden",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        marginBottom: 16,
                        position: "relative",
                      }}
                    >
                      <h2
                        style={{
                          fontSize: "clamp(20px, 5vw, 24px)",
                          fontWeight: 600,
                          fontFamily:
                            "'Poppins', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                          color: "var(--hl-ink, #1b1730)",
                          margin: 0,
                        }}
                      >
                        {t("public.placeDetail.floorplans")}
                      </h2>
                      {/* Premium circle icon */}
                      <div
                        style={{
                          position: "relative",
                          width: 40,
                          height: 40,
                          borderRadius: "50%",
                          background:
                            "linear-gradient(135deg, #fcd34d 0%, #f59e0b 50%, #d97706 100%)",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          boxShadow:
                            "0 4px 16px rgba(251, 191, 36, 0.4), 0 0 0 1px rgba(217, 119, 6, 0.2), inset 0 1px 0 rgba(255, 255, 255, 0.3)",
                          cursor: "help",
                          flexShrink: 0,
                          transition: "all 0.3s cubic-bezier(0.4, 0, 0.2, 1)",
                          overflow: "hidden",
                        }}
                        onMouseEnter={(e) => {
                          setShowPremiumTooltip(true);
                          e.currentTarget.style.transform = "scale(1.1)";
                          e.currentTarget.style.boxShadow =
                            "0 6px 24px rgba(251, 191, 36, 0.5), 0 0 0 1px rgba(217, 119, 6, 0.3), inset 0 1px 0 rgba(255, 255, 255, 0.4)";
                        }}
                        onMouseLeave={(e) => {
                          setShowPremiumTooltip(false);
                          e.currentTarget.style.transform = "scale(1)";
                          e.currentTarget.style.boxShadow =
                            "0 4px 16px rgba(251, 191, 36, 0.4), 0 0 0 1px rgba(217, 119, 6, 0.2), inset 0 1px 0 rgba(255, 255, 255, 0.3)";
                        }}
                      >
                        {/* Shine effect */}
                        <div
                          style={{
                            position: "absolute",
                            top: "-50%",
                            left: "-50%",
                            width: "200%",
                            height: "200%",
                            background:
                              "linear-gradient(135deg, transparent 30%, rgba(255, 255, 255, 0.3) 50%, transparent 70%)",
                            transform: "rotate(45deg)",
                            pointerEvents: "none",
                          }}
                        />
                        <svg
                          width="22"
                          height="22"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="#78350f"
                          strokeWidth="2.5"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          style={{
                            position: "relative",
                            zIndex: 1,
                            filter: "drop-shadow(0 1px 2px rgba(0, 0, 0, 0.2))",
                          }}
                        >
                          <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6" />
                          <path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18" />
                          <path d="M4 22h16" />
                          <path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22" />
                          <path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22" />
                          <path d="M18 2H6v7a6 6 0 0 0 12 0V2Z" />
                        </svg>
                        {/* Tooltip */}
                        {showPremiumTooltip && (
                          <div
                            style={{
                              position: "absolute",
                              bottom: "calc(100% + 12px)",
                              right: 0,
                              background: "#1a1a1a",
                              color: "white",
                              padding: "8px 14px",
                              borderRadius: 8,
                              fontSize: 13,
                              fontFamily:
                                "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                              fontWeight: 500,
                              whiteSpace: "nowrap",
                              boxShadow: "0 4px 16px rgba(0, 0, 0, 0.4)",
                              zIndex: 1000,
                              pointerEvents: "none",
                            }}
                          >
                            {t("common.premiumFeature") || "Prémium funkció"}
                            <div
                              style={{
                                position: "absolute",
                                top: "100%",
                                right: 14,
                                width: 0,
                                height: 0,
                                borderLeft: "6px solid transparent",
                                borderRight: "6px solid transparent",
                                borderTop: "6px solid #1a1a1a",
                              }}
                            />
                          </div>
                        )}
                      </div>
                    </div>
                    {/* Floorplan preview - container size */}
                    {floorplans.length > 0 && (
                      <div style={{ marginBottom: 16 }}>
                        {floorplans.map((floorplan) => {
                          const pins: FloorplanPin[] =
                            floorplan.pins?.map((pin) => ({
                              id: pin.id,
                              x: pin.x,
                              y: pin.y,
                              label: pin.label,
                            })) || [];

                          return (
                            <FloorplanImageViewer
                              key={floorplan.id}
                              imageUrl={floorplan.imageUrl}
                              imageAlt={floorplan.title}
                              pins={pins}
                              showZoomSlider={true}
                              pinCursor="pointer"
                              enableMousePan={true}
                              fitMode="contain"
                              containerStyle={{
                                width: "100%",
                                minHeight: isMobile ? "300px" : "400px",
                                height: isMobile ? "300px" : "400px",
                              }}
                            />
                          );
                        })}
                      </div>
                    )}
                    <button
                      onClick={() => {
                        if (place?.id) {
                          track({
                            type: "cta_click",
                            placeId: place.id,
                            ctaType: "floorplan",
                          }).catch(() => {
                            // Silently fail - analytics should not break the app
                          });
                        }
                        setIsFloorplanModalOpen(true);
                      }}
                      style={{
                        width: "100%",
                        padding: "16px 24px",
                        background: "#1b1730",
                        border: "none",
                        borderRadius: "var(--hl-radius-card, 12px)",
                        color: "white",
                        fontSize: "clamp(16px, 3vw, 18px)",
                        fontWeight: 600,
                        fontFamily:
                          "'Poppins', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                        cursor: "pointer",
                        boxShadow: "0 4px 12px rgba(102, 126, 234, 0.3)",
                        transition: "all 0.2s",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: 8,
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.transform = "translateY(-2px)";
                        e.currentTarget.style.boxShadow = "0 6px 16px rgba(102, 126, 234, 0.4)";
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.transform = "translateY(0)";
                        e.currentTarget.style.boxShadow = "0 4px 12px rgba(102, 126, 234, 0.3)";
                      }}
                    >
                      <svg
                        width="20"
                        height="20"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3" />
                      </svg>
                      {t("public.floorplan.openFullscreen") || "Megnyitás teljes képernyőn"}
                    </button>
                    <FloorplanFullscreenModal
                      floorplans={floorplans}
                      isOpen={isFloorplanModalOpen}
                      onClose={() => setIsFloorplanModalOpen(false)}
                    />
                  </div>
                )}
            </>
          )}

          {/* Floorplan only (if no description but has floorplan) */}
          {(!place.description || !place.description.trim()) &&
            floorplans &&
            Array.isArray(floorplans) &&
            floorplans.length > 0 &&
            !isLoadingFloorplans && (
              <div
                style={{
                  margin: "0 16px 32px",
                  background: "var(--hl-card)",
                  padding: "clamp(16px, 4vw, 32px)",
                  borderRadius: "var(--hl-radius-card, 16px)",
                  boxShadow: "0 2px 8px rgba(0, 0, 0, 0.04)",
                  width: "calc(100% - 32px)",
                  maxWidth: "100%",
                  boxSizing: "border-box",
                  position: "relative",
                  overflow: "hidden",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    marginBottom: 16,
                    position: "relative",
                  }}
                >
                  <h2
                    style={{
                      fontSize: "clamp(20px, 5vw, 24px)",
                      fontWeight: 600,
                      fontFamily:
                        "'Poppins', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                      color: "var(--hl-ink, #1b1730)",
                      margin: 0,
                    }}
                  >
                    {t("public.placeDetail.floorplans")}
                  </h2>
                  {/* Premium circle icon */}
                  <div
                    style={{
                      position: "relative",
                      width: 40,
                      height: 40,
                      borderRadius: "50%",
                      background: "linear-gradient(135deg, #fcd34d 0%, #f59e0b 50%, #d97706 100%)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      boxShadow:
                        "0 4px 16px rgba(251, 191, 36, 0.4), 0 0 0 1px rgba(217, 119, 6, 0.2), inset 0 1px 0 rgba(255, 255, 255, 0.3)",
                      cursor: "help",
                      flexShrink: 0,
                      transition: "all 0.3s cubic-bezier(0.4, 0, 0.2, 1)",
                      overflow: "hidden",
                    }}
                    onMouseEnter={(e) => {
                      setShowPremiumTooltip(true);
                      e.currentTarget.style.transform = "scale(1.1)";
                      e.currentTarget.style.boxShadow =
                        "0 6px 24px rgba(251, 191, 36, 0.5), 0 0 0 1px rgba(217, 119, 6, 0.3), inset 0 1px 0 rgba(255, 255, 255, 0.4)";
                    }}
                    onMouseLeave={(e) => {
                      setShowPremiumTooltip(false);
                      e.currentTarget.style.transform = "scale(1)";
                      e.currentTarget.style.boxShadow =
                        "0 4px 16px rgba(251, 191, 36, 0.4), 0 0 0 1px rgba(217, 119, 6, 0.2), inset 0 1px 0 rgba(255, 255, 255, 0.3)";
                    }}
                  >
                    {/* Shine effect */}
                    <div
                      style={{
                        position: "absolute",
                        top: "-50%",
                        left: "-50%",
                        width: "200%",
                        height: "200%",
                        background:
                          "linear-gradient(135deg, transparent 30%, rgba(255, 255, 255, 0.3) 50%, transparent 70%)",
                        transform: "rotate(45deg)",
                        pointerEvents: "none",
                      }}
                    />
                    <svg
                      width="22"
                      height="22"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="#78350f"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      style={{
                        position: "relative",
                        zIndex: 1,
                        filter: "drop-shadow(0 1px 2px rgba(0, 0, 0, 0.2))",
                      }}
                    >
                      <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6" />
                      <path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18" />
                      <path d="M4 22h16" />
                      <path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22" />
                      <path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22" />
                      <path d="M18 2H6v7a6 6 0 0 0 12 0V2Z" />
                    </svg>
                    {/* Tooltip */}
                    {showPremiumTooltip && (
                      <div
                        style={{
                          position: "absolute",
                          bottom: "calc(100% + 12px)",
                          right: 0,
                          background: "#1a1a1a",
                          color: "white",
                          padding: "8px 14px",
                          borderRadius: 8,
                          fontSize: 13,
                          fontFamily:
                            "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                          fontWeight: 500,
                          whiteSpace: "nowrap",
                          boxShadow: "0 4px 16px rgba(0, 0, 0, 0.4)",
                          zIndex: 1000,
                          pointerEvents: "none",
                        }}
                      >
                        {t("common.premiumFeature") || "Prémium funkció"}
                        <div
                          style={{
                            position: "absolute",
                            top: "100%",
                            right: 14,
                            width: 0,
                            height: 0,
                            borderLeft: "6px solid transparent",
                            borderRight: "6px solid transparent",
                            borderTop: "6px solid #1a1a1a",
                          }}
                        />
                      </div>
                    )}
                  </div>
                </div>
                {/* Floorplan preview - container size */}
                {floorplans.length > 0 && (
                  <div style={{ marginBottom: 16 }}>
                    {floorplans.map((floorplan) => {
                      const pins: FloorplanPin[] =
                        floorplan.pins?.map((pin) => ({
                          id: pin.id,
                          x: pin.x,
                          y: pin.y,
                          label: pin.label,
                        })) || [];

                      return (
                        <FloorplanImageViewer
                          key={floorplan.id}
                          imageUrl={floorplan.imageUrl}
                          imageAlt={floorplan.title}
                          pins={pins}
                          showZoomSlider={true}
                          pinCursor="pointer"
                          enableMousePan={true}
                          fitMode="contain"
                          containerStyle={{
                            width: "100%",
                            minHeight: isMobile ? "300px" : "400px",
                            height: isMobile ? "300px" : "400px",
                          }}
                        />
                      );
                    })}
                  </div>
                )}
                <button
                  onClick={() => {
                    if (place?.id) {
                      track({
                        type: "cta_click",
                        placeId: place.id,
                        ctaType: "floorplan",
                      }).catch(() => {
                        // Silently fail - analytics should not break the app
                      });
                    }
                    setIsFloorplanModalOpen(true);
                  }}
                  style={{
                    width: "100%",
                    padding: "16px 24px",
                    background: "#1b1730",
                    border: "none",
                    borderRadius: "var(--hl-radius-card, 12px)",
                    color: "white",
                    fontSize: "clamp(16px, 3vw, 18px)",
                    fontWeight: 600,
                    fontFamily:
                      "'Poppins', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                    cursor: "pointer",
                    boxShadow: "0 4px 12px rgba(102, 126, 234, 0.3)",
                    transition: "all 0.2s",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 8,
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.transform = "translateY(-2px)";
                    e.currentTarget.style.boxShadow = "0 6px 16px rgba(102, 126, 234, 0.4)";
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.transform = "translateY(0)";
                    e.currentTarget.style.boxShadow = "0 4px 12px rgba(102, 126, 234, 0.3)";
                  }}
                >
                  <svg
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3" />
                  </svg>
                  {t("public.floorplan.openFullscreen") || "Megnyitás teljes képernyőn"}
                </button>
                <FloorplanFullscreenModal
                  floorplans={floorplans}
                  isOpen={isFloorplanModalOpen}
                  onClose={() => setIsFloorplanModalOpen(false)}
                />
              </div>
            )}

          {/* Price List — reserve height while fetching so the block does not pop in */}
          {place.hasPriceList && isLoadingPriceList && (
            <div
              style={{
                background: "var(--hl-card)",
                padding: "clamp(20px, 4vw, 32px)",
                borderRadius: "var(--hl-radius-card, 16px)",
                boxShadow: "0 4px 16px rgba(0, 0, 0, 0.06)",
                margin: "0 16px 32px",
                border: "1px solid rgba(102, 126, 234, 0.1)",
                minHeight: 180,
              }}
              aria-hidden="true"
            >
              <PublicSkeletonBlock style={{ display: "block", height: 28, width: "42%", marginBottom: 24, borderRadius: 8 }} />
              <PublicSkeletonBlock style={{ display: "block", height: 48, width: "100%", marginBottom: 12, borderRadius: 8 }} />
              <PublicSkeletonBlock style={{ display: "block", height: 48, width: "100%", marginBottom: 12, borderRadius: 8 }} />
              <PublicSkeletonBlock style={{ display: "block", height: 48, width: "88%", borderRadius: 8 }} />
            </div>
          )}
          {place.hasPriceList && priceList && !isLoadingPriceList && (
            <div
              style={{
                background: "var(--hl-card)",
                padding: "clamp(20px, 4vw, 32px)",
                borderRadius: "var(--hl-radius-card, 16px)",
                boxShadow: "0 4px 16px rgba(0, 0, 0, 0.06)",
                margin: "0 16px 32px",
                border: "1px solid rgba(102, 126, 234, 0.1)",
              }}
            >
              <h2
                style={{
                  fontSize: "clamp(20px, 5vw, 24px)",
                  fontWeight: 600,
                  fontFamily:
                    "'Poppins', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                  color: "var(--hl-ink, #1b1730)",
                  marginBottom: 24,
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                }}
              >
                <span style={{ fontSize: 24 }}>💰</span>
                {t("public.placeDetail.priceList")}
              </h2>
              <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
                {priceList.blocks.map((block, blockIndex) => (
                  <div
                    key={blockIndex}
                    style={{
                      padding: "clamp(16px, 4vw, 20px)",
                      background: "var(--hl-card)",
                      borderRadius: "var(--hl-radius-card, 12px)",
                      border: "1px solid #e0e0e0",
                    }}
                  >
                    {block.title && (
                      <h4
                        style={{
                          fontSize: "clamp(18px, 4vw, 20px)",
                          fontWeight: 600,
                          fontFamily: "'Poppins', system-ui, sans-serif",
                          color: "#333",
                          marginBottom: 16,
                        }}
                      >
                        {block.title}
                      </h4>
                    )}
                    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                      {block.items.map((item, itemIndex) => (
                        <div
                          key={itemIndex}
                          style={{
                            display: "grid",
                            gridTemplateColumns: "1fr auto",
                            gap: 16,
                            alignItems: "center",
                            padding: "12px",
                            background: "var(--hl-card)",
                            borderRadius: 8,
                            border: "1px solid #e0e0e0",
                          }}
                        >
                          <span
                            style={{
                              fontSize: "clamp(15px, 3.5vw, 17px)",
                              fontFamily: "'Inter', system-ui, sans-serif",
                              color: "#333",
                              fontWeight: 400,
                            }}
                          >
                            {item.label}
                          </span>
                          {item.price !== null && item.price !== undefined ? (
                            <span
                              style={{
                                fontSize: "clamp(16px, 4vw, 18px)",
                                fontFamily: "'Inter', system-ui, sans-serif",
                                color: "var(--hl-accent, #c45c26)",
                                fontWeight: 600,
                                textAlign: "right",
                              }}
                            >
                              {formatMoney(item.price, {
                                locale: platformSettings?.platform?.locale || intlLocaleForLang(lang),
                                currency:
                                  priceList.currency ||
                                  platformSettings?.platform?.currency ||
                                  "HUF",
                              })}
                            </span>
                          ) : (
                            <span
                              style={{
                                fontSize: "clamp(14px, 3.5vw, 16px)",
                                fontFamily: "'Inter', system-ui, sans-serif",
                                color: "#999",
                                fontStyle: "italic",
                                textAlign: "right",
                              }}
                            >
                              {t("public.placeDetail.customPrice")}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
                {priceList.note && (
                  <div
                    style={{
                      marginTop: 16,
                      padding: "16px",
                      background: "#fff9e6",
                      borderRadius: 8,
                      border: "1px solid #ffd700",
                    }}
                  >
                    <div
                      style={{
                        color: "#333",
                        fontSize: "clamp(14px, 3.5vw, 16px)",
                        lineHeight: 1.6,
                        fontFamily: "'Inter', system-ui, sans-serif",
                      }}
                      dangerouslySetInnerHTML={{ __html: sanitizeHtml(priceList.note) }}
                    />
                  </div>
                )}
              </div>
            </div>
          )}

          <PlaceProductStrip lang={lang} siteKey={siteKey} placeId={resolveQ.data?.entityId} />

          {place.parentPlaceName && (
            <p className="hl-page-muted" style={{ margin: "0 16px 16px" }}>
              {t("public.parentPlace")}: {place.parentPlaceName}
            </p>
          )}

          {!!place.services?.length && (
            <div
              style={{
                background: "var(--hl-card)",
                padding: "clamp(20px, 4vw, 32px)",
                borderRadius: "var(--hl-radius-card, 16px)",
                boxShadow: "0 4px 16px rgba(0, 0, 0, 0.06)",
                margin: "0 16px 32px",
              }}
            >
              <h2 style={{ marginTop: 0, color: "#1b1730" }}>{t("public.services")}</h2>
              <div style={{ display: "grid", gap: 10 }}>
                {place.services.map((service) => {
                  const label = service.category ? `${service.name} · ${service.category}` : service.name;
                  const hasSlug = !!service.slug && service.slug !== service.id;
                  if (!hasSlug || !lang || !siteKey) return <div key={service.id}>{label}</div>;
                  return (
                    <Link
                      key={service.id}
                      to={buildUrl({
                        lang: lang as Lang,
                        siteKey,
                        path: placeEntityPath(
                          lang as Lang,
                          service.slug,
                          place.townSlug
                        ),
                      })}
                      style={{ color: "var(--hl-accent, #c45c26)", fontWeight: 650, textDecoration: "none" }}
                    >
                      {label}
                    </Link>
                  );
                })}
              </div>
            </div>
          )}

          {/* Accessibility */}
          {place.accessibility && (
            <div
              style={{
                background: "var(--hl-card)",
                padding: "clamp(20px, 4vw, 32px)",
                borderRadius: "var(--hl-radius-card, 16px)",
                boxShadow: "0 4px 16px rgba(0, 0, 0, 0.06)",
                margin: "0 16px 32px",
                border: "1px solid rgba(102, 126, 234, 0.1)",
              }}
            >
              <h2
                style={{
                  fontSize: 20,
                  fontWeight: 600,
                  fontFamily:
                    "'Poppins', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                  color: "var(--hl-ink, #1b1730)",
                  marginBottom: 16,
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                }}
              >
                <span style={{ fontSize: 22 }}>♿</span>
                {t("public.accessibility")}
              </h2>
              <style>{`
                .accessibility-content {
                  font-family: 'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
                  font-size: clamp(17px, 3.5vw, 19px);
                  line-height: 1.8;
                  color: var(--hl-muted, #665d78);
                }
                .accessibility-content p {
                  font-family: 'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
                  font-size: clamp(17px, 3.5vw, 19px);
                  line-height: 1.8;
                  color: var(--hl-muted, #665d78);
                  margin: 0 0 1.2em 0;
                }
                .accessibility-content p:last-child {
                  margin-bottom: 0;
                }
                .accessibility-content h1,
                .accessibility-content h2,
                .accessibility-content h3,
                .accessibility-content h4,
                .accessibility-content h5,
                .accessibility-content h6 {
                  font-family: 'Poppins', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
                  color: var(--hl-ink, #1b1730);
                  margin-top: 1.5em;
                  margin-bottom: 0.8em;
                }
                .accessibility-content h1:first-child,
                .accessibility-content h2:first-child,
                .accessibility-content h3:first-child,
                .accessibility-content h4:first-child,
                .accessibility-content h5:first-child,
                .accessibility-content h6:first-child {
                  margin-top: 0;
                }
                .accessibility-content ul,
                .accessibility-content ol {
                  font-family: 'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
                  font-size: clamp(17px, 3.5vw, 19px);
                  line-height: 1.8;
                  color: var(--hl-muted, #665d78);
                  margin: 1.2em 0;
                  padding-left: 1.5em;
                }
                .accessibility-content li {
                  margin: 0.6em 0;
                }
                .accessibility-content a {
                  color: var(--hl-accent, #c45c26);
                  text-decoration: none;
                  transition: color 0.2s;
                }
                .accessibility-content a:hover {
                  color: var(--hl-navy, #1b1730);
                  text-decoration: underline;
                }
                .accessibility-content strong,
                .accessibility-content b {
                  font-weight: 600;
                  color: var(--hl-ink, #1b1730);
                }
                .accessibility-content em,
                .accessibility-content i {
                  font-style: italic;
                }
                .accessibility-content blockquote {
                  border-left: 4px solid var(--hl-accent, #c45c26);
                  padding-left: 1.5em;
                  margin: 1.5em 0;
                  font-style: italic;
                  color: var(--hl-muted, #665d78);
                }
              `}</style>
              <div ref={accessibilityRef} className="accessibility-content">
                <ShortcodeRenderer content={place.accessibility} lang={lang!} siteKey={siteKey!} />
              </div>
            </div>
          )}

          {/* Back Link */}
          <div
            className="place-detail-back"
            style={{
              margin: "48px 16px 0",
              paddingTop: 32,
              borderTop: "1px solid var(--hl-line)",
            }}
          >
            <Link
              to={
                place.townSlug
                  ? townExploreHref(
                      lang as Lang,
                      place.siteKey || siteKey || "",
                      place.townSlug
                    )
                  : buildUrl({
                      lang: lang as Lang,
                      siteKey: place.siteKey || siteKey,
                      path: "",
                    })
              }
              className="hl-page-link"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                fontSize: 16,
                fontFamily:
                  "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                minHeight: 44,
              }}
            >
              ← {t("public.backToList")}
            </Link>
          </div>
          </div>
        </article>
      </div>
    </>
  );
}
