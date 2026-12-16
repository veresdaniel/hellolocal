/**
 * Public curated collection of regions: hero, SEO, and linked site cards.
 * On a collection custom domain loads by host; otherwise by `/{lang}/{slug}`.
 */
// src/pages/CollectionDetailPage.tsx
import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useFooterBrand } from "../ui/layout/footerBrand";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Link, useParams, useNavigate, useLocation, useSearchParams } from "react-router-dom";
import { useSeo } from "../seo/useSeo";
import { absoluteCanonical } from "../seo/canonical";
import { firstSentences, resolveSeoFields, stripHtml } from "../seo/resolveSeoFields";
import { getCollectionByDomain, getCollectionBySlug, getPlatformSettings } from "../api/places.api";
import { CollectionListSkeleton } from "../components/PublicSkeleton";
import { useRouteCtx } from "../app/useRouteCtx";
import { useHostScope } from "../app/hostScope";
import { useHasPixelProvider, usePublicPixelOverride } from "../context/PublicPixelContext";
import { MetaPixel } from "../components/MetaPixel";
import { FloatingHeader } from "../components/FloatingHeader";
import { PublicSearchField } from "../components/PublicSearchField";
import { ImageWithSkeleton } from "../components/ImageWithSkeleton";
import { Badge } from "../components/Badge";
import { ListCardShare } from "../components/ListCardShare";
import { Header } from "../ui/layout/Header";
import type { Place } from "../types/place";
import { DEFAULT_LANG, type Lang, isLang} from "../app/config";
import { buildPublicUrl, buildUrl } from "../app/urls";
import { sanitizeHtml } from "../utils/sanitizeHtml";
import { sanitizeImageUrl } from "../utils/urlValidation";
import { formatPublicHeading } from "../utils/publicHeading";
import "../styles/list-card.css";
import { usePublishedLanguages } from "../hooks/useContentLanguages";
import { NotFoundPage } from "./NotFoundPage";
import { useApplyPublicTheme, publicThemeStyle } from "../hooks/useApplyPublicTheme";
import { publicThemeCssVars, resolvePublicThemePreset } from "../styles/publicThemeColors";
import { publicFontCssVars } from "../styles/publicFonts";
import {
  armPublicSsrRevealFallback,
  isPublicSsrPending,
  revealPublicSpa,
} from "../lib/publicSsrHold";
import { useMapViewportLock } from "../hooks/useMapViewportLock";
import { hasRichTextContent } from "../utils/htmlUtils";
import { isMapViewSegment } from "../app/entityPaths";

const loadMapComponent = () =>
  import("../components/MapComponent").then((m) => ({ default: m.MapComponent }));
const MapComponent = lazy(loadMapComponent);
const MapDock = lazy(() =>
  import("../components/MapDock").then((m) => ({ default: m.MapDock }))
);

const CLASSIC_MAP_THEME_STYLE = publicThemeCssVars({ presetId: "classic" });

/** Route page for a curated collection of regions (lazy-loaded from the router). */
export function CollectionDetailPage({ slugOverride }: { slugOverride?: string } = {}) {
  const { t, i18n } = useTranslation();
  const params = useParams<{ lang?: string; slug?: string; siteKey?: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const pathTail = location.pathname.split("/").filter(Boolean).at(-1);
  // Canonical curator map is `?view=map`. Legacy/mistaken `/{slug}/terkep` also opens the map.
  const showMap = searchParams.get("view") === "map" || isMapViewSegment(pathTail);
  useMapViewportLock(showMap);

  // `/{lang}/{slug}/terkep` → `/{lang}/{slug}?view=map` so MapDock/HomePage never see a fake siteKey path.
  useEffect(() => {
    if (!isMapViewSegment(pathTail)) return;
    const parts = location.pathname.split("/").filter(Boolean);
    if (parts.length < 2) return;
    const basePath = `/${parts.slice(0, -1).join("/")}`;
    const next = new URLSearchParams(searchParams);
    next.set("view", "map");
    navigate(
      { pathname: basePath, search: `?${next.toString()}` },
      { replace: true }
    );
  }, [pathTail, location.pathname, navigate, searchParams]);
  const { lang: routeLang } = useRouteCtx();

  // Determine language
  const langParam = params.lang || routeLang;
  const lang: Lang = isLang(langParam) ? langParam : DEFAULT_LANG;

  const slug = slugOverride || params.slug;

  const { setLabel: setFooterBrand } = useFooterBrand();
  const hostname = typeof window !== "undefined" ? window.location.hostname : "";
  const hostScope = useHostScope();
  const isDomainBased = hostScope.status === "ready" && hostScope.kind === "collection";

  // Load collection
  const {
    data: collection,
    isLoading,
    error,
  } = useQuery({
    queryKey: ["collection", lang, slug, hostname],
    queryFn: async () => {
      if (isDomainBased) {
        return getCollectionByDomain(hostname, lang);
      } else if (slug) {
        return getCollectionBySlug(slug, lang);
      }
      throw new Error("No domain or slug provided");
    },
    enabled: !!slug || isDomainBased,
  });
  usePublicPixelOverride(collection?.metaPixelId ?? null, Boolean(collection));
  useEffect(() => armPublicSsrRevealFallback(8000), []);
  // Curator pages never called reveal — #root stayed hidden until the 8s fallback
  // (cream LCP → empty navy → sudden SPA). Reveal on mount so the skeleton paints.
  useLayoutEffect(() => {
    if (isPublicSsrPending()) revealPublicSpa();
  }, []);
  const pixelInsideSite = useHasPixelProvider();

  // Theme/SEO from a linked region — never DEFAULT_SITE_SLUG (was leaking "Etyek–Budai" into titles).
  const platformSiteKey =
    collection?.items?.find((item) => item.siteSlug)?.siteSlug || undefined;
  const { data: platformSettings } = useQuery({
    queryKey: ["platformSettings", lang, platformSiteKey],
    queryFn: () => getPlatformSettings(lang, platformSiteKey!),
    enabled: !!platformSiteKey,
    staleTime: 5 * 60 * 1000,
  });

  const collectionSiteTheme = platformSettings?.siteTheme;
  const collectionBrandTheme = platformSettings?.brand?.theme;
  useApplyPublicTheme(collectionSiteTheme, collectionBrandTheme);

  // Sync i18n language
  useEffect(() => {
    if (lang && i18n.language !== lang) {
      i18n.changeLanguage(lang);
      localStorage.setItem("i18nextLng", lang);
    }
  }, [lang, i18n]);

  // Admin slug rename → always the latest collection slug.
  useEffect(() => {
    if (isDomainBased || !collection?.needsRedirect || !collection.slug) return;
    if (slug && slug === collection.slug) return;
    navigate(`/${lang}/${collection.slug}${location.search}${location.hash}`, {
      replace: true,
    });
  }, [
    collection?.needsRedirect,
    collection?.slug,
    isDomainBased,
    lang,
    location.hash,
    location.search,
    navigate,
    slug,
  ]);

  useEffect(() => {
    setFooterBrand(collection?.scopeLabel ?? "");
    return () => setFooterBrand(null);
  }, [collection?.scopeLabel, setFooterBrand]);

  const [itemQuery, setItemQuery] = useState("");
  const [visibleCount, setVisibleCount] = useState(12);
  const [mapPanel, setMapPanel] = useState<"places" | "events" | "services" | "filters" | null>(
    null
  );
  const [mapReady, setMapReady] = useState(false);
  const [mapEngineAllowed, setMapEngineAllowed] = useState(false);
  useEffect(() => {
    if (!showMap) return;
    let inner = 0;
    const outer = requestAnimationFrame(() => {
      inner = requestAnimationFrame(() => setMapEngineAllowed(true));
    });
    return () => {
      cancelAnimationFrame(outer);
      cancelAnimationFrame(inner);
    };
  }, [showMap]);
  const loadMoreRef = useRef<HTMLDivElement>(null);
  const filteredItems = useMemo(() => {
    const items = collection?.items || [];
    const query = itemQuery.trim().toLowerCase();
    if (!query) return items;
    return items.filter((item) => {
      const title = item.title.toLowerCase();
      const description = stripHtml(item.description || "").toLowerCase();
      return title.includes(query) || description.includes(query);
    });
  }, [collection?.items, itemQuery]);
  const shownItems = filteredItems.slice(0, visibleCount);

  const mapMarkers = useMemo(
    () =>
      filteredItems
        .filter(
          (item) =>
            item.lat != null &&
            item.lng != null &&
            Number.isFinite(item.lat) &&
            Number.isFinite(item.lng)
        )
        .map((item) => ({
          id: item.id,
          lat: item.lat as number,
          lng: item.lng as number,
          name: item.title,
          kind: (item.kind === "event" ? "event" : "place") as "place" | "event",
          summary: firstSentences(item.description || "", 2),
          mapImage: item.image ?? null,
          heroImage: item.image ?? null,
          onClick: item.contentSlug
            ? () => {
                const path = buildPublicUrl({
                  lang,
                  siteKey: item.siteSlug,
                  entityType: item.kind === "event" ? "event" : "place",
                  slug: item.contentSlug!,
                  townSlug: item.townSlug,
                });
                if (path.startsWith("http")) window.location.href = path;
                else navigate(path);
              }
            : undefined,
        })),
    [filteredItems, lang, navigate]
  );

  const mapCenter = useMemo(() => {
    if (mapMarkers.length === 0) return { lat: 46.253, lng: 20.141 };
    const lat =
      mapMarkers.reduce((sum, marker) => sum + marker.lat, 0) / mapMarkers.length;
    const lng =
      mapMarkers.reduce((sum, marker) => sum + marker.lng, 0) / mapMarkers.length;
    return { lat, lng };
  }, [mapMarkers]);

  // Collection dock lists every item under Places (events have no startDate here).
  const dockPlaces = useMemo(
    (): Place[] =>
      filteredItems.map((item) => ({
        id: item.id,
        slug: item.contentSlug ?? null,
        name: item.title,
        category: item.regionName || item.townName || null,
        shortDescription: item.description || undefined,
        description: item.description || undefined,
        heroImage: item.image || undefined,
        mapImage: item.image || undefined,
        cardImage: item.image || undefined,
        siteKey: item.siteSlug || null,
        townSlug: item.townSlug,
        townName: item.townName,
        categoryKind: "place" as const,
      })),
    [filteredItems]
  );

  const mapSpotlight = useMemo(() => {
    if (!collection) return null;
    return {
      title: collection.title,
      kicker: collection.scopeLabel || null,
      summary: firstSentences(collection.description || "", 1),
      image: collection.heroImage || null,
    };
  }, [collection]);

  const noopFilters = useMemo(
    () => ({
      selectedCategories: [] as string[],
      selectedPriceBands: [] as string[],
      onCategoriesChange: (_categories: string[]) => undefined,
      onPriceBandsChange: (_priceBands: string[]) => undefined,
      isOpenNow: false,
      hasEventToday: false,
      within30Minutes: false,
      rainSafe: false,
      onOpenNowChange: (_value: boolean) => undefined,
      onHasEventTodayChange: (_value: boolean) => undefined,
      onWithin30MinutesChange: (_value: boolean) => undefined,
      onRainSafeChange: (_value: boolean) => undefined,
    }),
    []
  );

  useEffect(() => {
    setVisibleCount(12);
  }, [itemQuery, collection?.id]);

  useEffect(() => {
    const node = loadMoreRef.current;
    if (!node || shownItems.length >= filteredItems.length) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisibleCount((count) => count + 12);
        }
      },
      { rootMargin: "240px" }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [shownItems.length, filteredItems.length]);

  const languages = usePublishedLanguages();

  // SEO — empty seo* cascades from title / description / heroImage
  const globalOn = platformSettings?.globalIndexable ?? platformSettings?.isCrawlable ?? true;
  const isCrawlable = collection ? globalOn && collection.isCrawlable !== false : globalOn;
  const pageCanonical = absoluteCanonical();

  const seo = useMemo(() => {
    // Skip while loading / missing so SSR robots/title are not overwritten.
    if (!collection) return undefined;

    const resolved = resolveSeoFields(
      {
        seoTitle: collection.seo?.title,
        seoDescription: collection.seo?.description,
        seoImage: collection.seo?.image,
        title: collection.title,
        description: collection.description,
        heroImage: collection.heroImage,
      },
      {
        title: t("public.collections.title"),
        description: t("public.collections.description", {
          defaultValue: t("public.collections.title"),
        }),
      }
    );

    const cards = (collection.items || [])
      .map((item) => item?.image || "")
      .filter(Boolean);
    const shareImages = Array.from(
      new Set([resolved.image || "", ...cards].filter(Boolean))
    ).slice(0, 8);

    return {
      title: resolved.title,
      description: resolved.description,
      image: shareImages[0] || resolved.image,
      images: shareImages.slice(1),
      keywords: collection.seo?.keywords || [],
      canonical: pageCanonical,
      robots: !isCrawlable ? "noindex, nofollow" : undefined,
      og: {
        type: "website" as const,
        title: resolved.title,
        description: resolved.description,
        image: shareImages[0] || resolved.image,
        images: shareImages.slice(1),
      },
      twitter: {
        card: (shareImages[0] || resolved.image ? "summary_large_image" : "summary") as
          | "summary_large_image"
          | "summary",
        title: resolved.title,
        description: resolved.description,
        image: shareImages[0] || resolved.image,
      },
      schemaOrg: isCrawlable
        ? {
            type: "WebPage" as const,
            data: {
              name: collection.title,
              description: stripHtml(collection.description) || resolved.description,
              url: pageCanonical,
              inLanguage: lang,
              isPartOf: platformSettings?.siteName
                ? {
                    name: platformSettings.siteName,
                    url: typeof window !== "undefined" ? window.location.origin : "",
                  }
                : undefined,
            },
          }
        : undefined,
    };
  }, [collection, platformSettings, isCrawlable, pageCanonical, lang, t]);

  useSeo(seo, {
    siteName: platformSettings?.siteName,
    languages,
    lang,
  });

  if (isLoading && !showMap) {
    return (
      <>
        <FloatingHeader visitorAuth collectionPage />
        <CollectionListSkeleton label={t("common.loading")} />
      </>
    );
  }

  if ((error || !collection) && !(showMap && isLoading)) {
    return <NotFoundPage />;
  }

  return (
    <>
    {pixelInsideSite ? null : <MetaPixel pixelId={collection?.metaPixelId} />}
    <div
      className="hl-public"
      data-theme={
        showMap
          ? "classic"
          : resolvePublicThemePreset(collectionSiteTheme, collectionBrandTheme)
      }
      style={{
        ...publicFontCssVars(collectionBrandTheme),
        ...publicThemeStyle(collectionSiteTheme, collectionBrandTheme),
        minHeight: showMap ? 0 : "100dvh",
        ...(showMap
          ? {
              ...CLASSIC_MAP_THEME_STYLE,
              height: "100dvh",
              maxHeight: "100dvh",
              overflow: "hidden",
            }
          : null),
      }}
    >
      {showMap ? null : <FloatingHeader visitorAuth collectionPage />}
      {showMap ? (
        <div
          style={{
            position: "relative",
            width: "100%",
            height: "100%",
            overflow: "hidden",
            margin: 0,
            padding: 0,
            background: "var(--hl-bg, #1b1730)",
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
                  background: "var(--hl-bg, #1b1730)",
                }}
              />
            }
          >
            {mapEngineAllowed ? (
            <MapComponent
              latitude={mapCenter.lat}
              longitude={mapCenter.lng}
              markers={mapReady ? mapMarkers : []}
              onStyleReady={() => setMapReady(true)}
              spotlight={mapSpotlight}
              dockPanel={mapPanel}
              onDismissDock={() => setMapPanel(null)}
              height="100%"
              interactive
              defaultZoom={mapMarkers.length > 1 ? 12 : 14}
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
                  background: "var(--hl-bg, #1b1730)",
                }}
              />
            )}
          </Suspense>
          <Suspense fallback={null}>
            <MapDock
              lang={lang}
              panel={mapPanel}
              onPanelChange={setMapPanel}
              onListView={() => {
                const next = new URLSearchParams(searchParams);
                next.delete("view");
                const search = next.toString();
                navigate(
                  {
                    pathname: location.pathname,
                    search: search ? `?${search}` : "",
                  },
                  { replace: true }
                );
              }}
              placesOverride={dockPlaces}
              eventsOverride={[]}
              servicesOverride={[]}
              extraFilterCount={itemQuery.trim() ? 1 : 0}
              onClearFilters={() => setItemQuery("")}
              filtersChildren={
                <div style={{ padding: "4px 2px 8px" }}>
                  <PublicSearchField
                    id="collection-map-search"
                    value={itemQuery}
                    onChange={setItemQuery}
                    placeholder={t("public.collections.search")}
                  />
                </div>
              }
              {...noopFilters}
            />
          </Suspense>
        </div>
      ) : collection ? (
      <div
        className={`hl-detail-shell${
          sanitizeImageUrl(collection.heroImage) ? " hl-detail-shell--bleed-hero" : ""
        }`}
      >
        {/* Hero: fixed aspect-ratio + skeleton for LCP/CLS */}
        {sanitizeImageUrl(collection.heroImage) && (
          <div
            style={{
              width: "100%",
              maxWidth: 1920,
              margin: "0 auto 32px",
              aspectRatio: "16 / 9",
              maxHeight: 640,
              overflow: "hidden",
              position: "relative",
            }}
          >
            <ImageWithSkeleton
              src={sanitizeImageUrl(collection.heroImage) || collection.heroImage}
              alt={collection.title}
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
            />
            {collection.tags && collection.tags.length > 0 && (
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
                {collection.tags.map((tag) => (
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
          className="places-list hl-public-width hl-public-pad-x"
          style={{ paddingBottom: "clamp(16px, 4vw, 24px)" }}
        >
        <div className="collection-heading">
          <h1 className="hl-page-title collection-heading__title">
            {formatPublicHeading(collection.title)}
          </h1>
          {collection.items.length > 0 && (
            <PublicSearchField
              id="collection-item-search"
              className="collection-heading__search"
              value={itemQuery}
              onChange={setItemQuery}
              placeholder={t("public.collections.search")}
            />
          )}
        </div>
        {hasRichTextContent(collection.description) && (
          <div
            className="hl-content-card"
            style={{
              fontSize: "1.1em",
              lineHeight: 1.6,
              padding: "clamp(16px, 4vw, 24px)",
              marginBottom: 32,
            }}
            dangerouslySetInnerHTML={{ __html: sanitizeHtml(collection.description) }}
          />
        )}

        {collection.items.length > 0 && (
          <div>
            {filteredItems.length === 0 ? (
              <p className="hl-page-muted">{t("public.collections.noMatches")}</p>
            ) : null}
            <div className="places-grid">
              {shownItems.map((item, index) => {
                const siteUrl = item.contentSlug
                  ? buildPublicUrl({
                      lang,
                      siteKey: item.siteSlug,
                      entityType: item.kind === "event" ? "event" : "place",
                      slug: item.contentSlug,
                      townSlug: item.townSlug,
                    })
                  : buildUrl({
                      lang,
                      siteKey: item.siteSlug,
                      path: "",
                    });
                const itemImage = sanitizeImageUrl(item.image);
                const hit = (
                  <>
                    <div className="list-card__media">
                      {itemImage ? (
                        <div className="list-card__media-fill">
                          <ImageWithSkeleton
                            src={itemImage}
                            alt={item.title}
                            priority={index === 0}
                            width={500}
                            height={320}
                            sizes="(max-width: 680px) 92vw, (max-width: 1040px) 45vw, 30vw"
                            style={{
                              width: "100%",
                              height: "100%",
                              objectFit: "cover",
                              objectPosition: "center top",
                              display: "block",
                            }}
                          />
                        </div>
                      ) : null}
                    </div>
                    <div className="list-card__body">
                      <p className="list-card__title">{item.title}</p>
                      {item.description ? (
                        <div
                          className="list-card__copy"
                          dangerouslySetInnerHTML={{ __html: sanitizeHtml(item.description) }}
                        />
                      ) : (
                        <div className="list-card__copy" aria-hidden="true" />
                      )}
                    </div>
                  </>
                );
                const footer = (
                  <div className="list-card__footer">
                    <ListCardShare
                      pathOrUrl={siteUrl}
                      title={item.title}
                      description={stripHtml(item.description || "")}
                      contentType={item.kind === "event" ? "event" : "place"}
                      itemId={item.id}
                    />
                    <span className="card-read-more">{t("public.open")}</span>
                  </div>
                );

                return (
                  <div key={item.id} className="list-card-wrap">
                    <article className="list-card">
                      {siteUrl.startsWith("http") ? (
                        <a href={siteUrl} className="list-card__hit">
                          {hit}
                        </a>
                      ) : (
                        <Link
                          to={siteUrl}
                          state={{ collection: { slug: collection.slug, title: collection.title } }}
                          className="list-card__hit"
                        >
                          {hit}
                        </Link>
                      )}
                      {footer}
                    </article>
                  </div>
                );
              })}
            </div>
            {shownItems.length < filteredItems.length ? (
              <div ref={loadMoreRef} style={{ marginTop: 16 }}>
                <button
                  type="button"
                  onClick={() => setVisibleCount((count) => count + 12)}
                  style={{
                    display: "block",
                    margin: "0 auto",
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
              </div>
            ) : null}
          </div>
        )}

        {collection.items.length === 0 && (
          <div className="hl-page-muted" style={{ padding: 48, textAlign: "center" }}>
            <p>{t("public.collections.noItems")}</p>
          </div>
        )}
        </div>
      </div>
      ) : null}
    </div>
    </>
  );
}
