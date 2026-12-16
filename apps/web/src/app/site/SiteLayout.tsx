// src/app/site/SiteLayout.tsx
import { Outlet, useParams, Navigate, useLocation } from "react-router-dom";
import {
  isMapViewSegment,
  isOverviewPathSegment,
  isReservedPublicSegment,
  legalKeyFromSegment,
  legalSegment,
  mapViewSegment,
} from "../entityPaths";
import { canonicalHostPath, useHostScope } from "../hostScope";
import { isPlatformHost } from "../urls";
import { lazy, Suspense, useState, type ComponentProps, type ReactNode } from "react";
import { DEFAULT_LANG, DEFAULT_SITE_SLUG, HAS_MULTIPLE_SITES, type Lang, isLang } from "../config";
import { Footer } from "../../ui/layout/Footer";
import { FooterBrandContext } from "../../ui/layout/footerBrand";
import { usePlatformSettings } from "./usePlatformSettings";
import { PlatformSettingsProvider } from "../../context/PlatformSettingsContext";
import { useFavicon } from "../../hooks/useFavicon";
import { useMapViewportLock } from "../../hooks/useMapViewportLock";
import { LoadingSpinner } from "../../components/LoadingSpinner";
import { CollectionListSkeleton, PublicListSkeleton } from "../../components/PublicSkeleton";
import { ErrorState } from "../../components/ErrorState";
import { NotFoundPage } from "../../pages/NotFoundPage";
import { useTranslation } from "react-i18next";
import { devLog } from "../../lib/devLog";
import type { PlatformSettings } from "./SiteOutletContext";
import { publicFontCssVars } from "../../styles/publicFonts";
import { useApplyPublicFonts } from "../../hooks/useApplyPublicFonts";
import { useApplyPublicTheme, publicThemeStyle } from "../../hooks/useApplyPublicTheme";
import { resolvePublicThemePreset } from "../../styles/publicThemeColors";
import { isPublicSsrPending, revealPublicSpa } from "../../lib/publicSsrHold";
import { InsideSiteChrome, PlatformGaShell } from "../../components/PlatformGaShell";
import { PublicGaOverrideProvider } from "../../context/PublicGaOverrideContext";
import { PublicPixelProvider, usePublicPixelOverrideState } from "../../context/PublicPixelContext";
import { MetaPixel } from "../../components/MetaPixel";
import { FloatingHeader } from "../../components/FloatingHeader";

const LegalPage = lazy(() =>
  import("../../pages/LegalPage").then((m) => ({ default: m.LegalPage }))
);
const CollectionDetailPage = lazy(() =>
  import("../../pages/CollectionDetailPage").then((m) => ({ default: m.CollectionDetailPage }))
);
const PublicPricingPage = lazy(() =>
  import("../../pages/PublicPricingPage").then((m) => ({ default: m.PublicPricingPage }))
);

/** Eager header: lazy+null fallback left the PWA chrome blank until the first tap. */
function SiteChromeHeader(props: ComponentProps<typeof FloatingHeader>) {
  return <FloatingHeader {...props} />;
}
export function SiteLayout({ children }: { children?: ReactNode } = {}) {
  const params = useParams();
  const location = useLocation();
  const { t } = useTranslation();

  const langParam = params.lang;
  // `/:lang/:segment/:slug` is the platform catch-all (guide/place words and region/town).
  // Region URLs have no `siteKey` param — the region slug is `segment`.
  const segmentAsSite =
    !params.siteKey && params.segment && !isReservedPublicSegment(params.segment)
      ? params.segment
      : undefined;
  const siteKeyParam = params.siteKey || segmentAsSite;
  const scope = useHostScope();

  const lang: Lang = isLang(langParam) ? langParam : DEFAULT_LANG;
  const hostSlug =
    scope.status === "ready" && scope.kind !== "platform" && scope.kind !== "collection"
      ? scope.siteSlug
      : undefined;

  // Check if we're on a collections route (which doesn't require siteKey)
  const isCollectionsRoute = location.pathname.includes("/collections/");

  const isReservedSiteKey = (value: string | undefined) =>
    !!value && (value === "sites" || value === "admin" || isReservedPublicSegment(value));

  const mapWord = mapViewSegment(lang);
  // A town domain keeps the map at /:lang/terkep. The directory is /:lang.
  const viewOnTownHost =
    scope.status === "ready" && scope.kind === "town" && siteKeyParam === mapWord;
  // Custom region host: /:lang/terkep is the region map. (Platform maps live at /:lang/:site/terkep.)
  const regionMap =
    scope.status === "ready" && scope.kind === "site" && siteKeyParam === mapWord;

  // On a region domain, /:lang/:town uses the town slug where a region slug would be.
  const townOnRegionHost =
    scope.status === "ready" &&
    scope.kind === "site" &&
    !!siteKeyParam &&
    siteKeyParam !== scope.siteSlug &&
    siteKeyParam !== mapWord &&
    !isReservedSiteKey(siteKeyParam);

  // Determine siteKey - use DEFAULT_SITE_SLUG if siteKeyParam is a reserved path
  // For collections route, always use DEFAULT_SITE_SLUG (no siteKey in URL)
  const siteKey = HAS_MULTIPLE_SITES
    ? isCollectionsRoute
      ? DEFAULT_SITE_SLUG
      : viewOnTownHost || townOnRegionHost || regionMap
        ? scope.siteSlug
        : isReservedSiteKey(siteKeyParam)
          ? hostSlug ?? DEFAULT_SITE_SLUG
          : (siteKeyParam ?? hostSlug ?? DEFAULT_SITE_SLUG)
    : DEFAULT_SITE_SLUG;

  // Site-hez kötött platform settings / brand / instance betöltés (API-ból)
  // Hook-okat mindig a komponens elején kell hívni, még a korai return-ek előtt
  const { data: platform, isLoading, isError, error, refetch } = usePlatformSettings({ lang, siteKey });

  const customHost =
    typeof window !== "undefined" && !isPlatformHost(window.location.hostname);
  if (customHost && scope.status === "loading") {
    if (isPublicSsrPending()) return null;
    return (
      <div className="hl-public" style={{ minHeight: "100dvh" }}>
        <SiteChromeHeader visitorAuth />
        <PublicListSkeleton label={t("common.loading")} />
      </div>
    );
  }
  const shortPath = canonicalHostPath(location.pathname, scope);
  if (shortPath) {
    return <Navigate to={`${shortPath}${location.search}${location.hash}`} replace />;
  }

  // Reserved segments are public pages, not site slugs. Render them after hooks
  // so navigating onto one of these paths does not change the hook count.
  // Town and region maps both live at /:lang/terkep (map, karte). Those are views,
  // not unknown slugs — sending them back to /:lang drops the map.
  if (
    HAS_MULTIPLE_SITES &&
    siteKeyParam &&
    isReservedSiteKey(siteKeyParam) &&
    !viewOnTownHost &&
    !regionMap
  ) {
    if (isOverviewPathSegment(siteKeyParam)) {
      // Legacy overview segment → platform landing at /:lang
      return <Navigate to={`/${lang}${location.search}${location.hash}`} replace />;
    }
    // Reserved paths are platform pages — use platform GA, not a site ID
    if (siteKeyParam === "pricing" || siteKeyParam === "preise" || siteKeyParam === "tarife") {
      return (
        <PlatformGaShell>
          <PublicPricingPage />
        </PlatformGaShell>
      );
    }
    const legalKey = legalKeyFromSegment(siteKeyParam);
    if (legalKey) {
      const canonical = legalSegment(lang, legalKey);
      if (siteKeyParam !== canonical) {
        return <Navigate to={`/${lang}/${canonical}${location.search}${location.hash}`} replace />;
      }
      return (
        <PlatformGaShell>
          <LegalPage pageKey={legalKey} />
        </PlatformGaShell>
      );
    }
    // Bare `/{lang}/terkep` on the platform is not a region map (needs /{lang}/{site}/terkep).
    // Do not bounce to the marketing `/{lang}` — that looked like “map → nyitó”.
    if (isMapViewSegment(siteKeyParam)) {
      return <NotFoundPage />;
    }
    return <Navigate to={`/${lang}`} replace />;
  }

  // rossz lang -> redirect a javított langra (megtartva a többit)
  if (langParam !== lang) {
    const prefix = isCollectionsRoute
      ? `/${lang}`
      : HAS_MULTIPLE_SITES
        ? `/${lang}/${siteKey}`
        : `/${lang}`;
    return <Navigate to={prefix} replace />;
  }

  // Ha multi-site és nincs siteKey param, akkor nem kellene ide jönni
  // (mert a /:lang route már kezeli a SitesListPage-et)
  // De ha mégis ide jön, akkor redirectáljuk a default site-ra
  // Exception: collections route doesn't need siteKey
  if (HAS_MULTIPLE_SITES && !siteKeyParam && !hostSlug && !isCollectionsRoute) {
    return <Navigate to={`/${lang}/${DEFAULT_SITE_SLUG}`} replace />;
  }

  const pathTail = location.pathname.split("/").filter(Boolean).pop();
  const routeIsMap = isMapViewSegment(pathTail);
  const collectionOnMap = new URLSearchParams(location.search).get("view") === "map";
  const openMapShell = routeIsMap || collectionOnMap;

  if (isLoading && !openMapShell) {
    // Keep place/event hero LCP while pending; otherwise show the list skeleton
    // instead of empty navy (curator short URLs had no reveal and sat blank ~8s).
    if (isPublicSsrPending()) {
      if (typeof document !== "undefined" && document.getElementById("hl-lcp")) {
        return null;
      }
      revealPublicSpa();
    }
    // Bare `/{lang}/{slug}` may be a curator list — hide map toggle until platform
    // resolves so we do not build `/{slug}/terkep` (region map URL) by mistake.
    const pathParts = location.pathname.split("/").filter(Boolean);
    const bareSlugLoading =
      pathParts.length === 2 &&
      !!siteKeyParam &&
      pathParts[1] === siteKeyParam &&
      !isReservedSiteKey(siteKeyParam) &&
      !viewOnTownHost &&
      !regionMap &&
      !townOnRegionHost;
    return (
      <div className="hl-public" style={{ minHeight: "100dvh" }}>
        <SiteChromeHeader visitorAuth hideMapViewButton={bareSlugLoading} />
        <PublicListSkeleton label={t("common.loading")} />
      </div>
    );
  }

  if (isLoading && openMapShell) {
    if (isPublicSsrPending()) revealPublicSpa();
    // Bare `/{lang}/{slug}?view=map` or mistaken `/{lang}/{slug}/terkep` is often a
    // curator collection. Mounting HomePage called places/towns/events with that slug → 404.
    const pathParts = location.pathname.split("/").filter(Boolean);
    const mapTail = pathParts.length >= 2 && isMapViewSegment(pathParts[pathParts.length - 1]);
    const curatorCandidate =
      !!siteKeyParam &&
      pathParts[1] === siteKeyParam &&
      !isReservedSiteKey(siteKeyParam) &&
      !viewOnTownHost &&
      !regionMap &&
      !townOnRegionHost &&
      (pathParts.length === 2 || (pathParts.length === 3 && mapTail));
    if (curatorCandidate && siteKeyParam) {
      return (
        <Suspense
          fallback={
            <div
              className="hl-public"
              style={{ height: "100dvh", background: "var(--hl-bg, #1b1730)" }}
            />
          }
        >
          <CollectionDetailPage slugOverride={siteKeyParam} />
        </Suspense>
      );
    }
    // Real region/town map: start MapLibre while platform settings are in flight.
    return (
      <PlatformSettingsProvider value={null}>
        <PublicGaOverrideProvider>
          <PublicPixelProvider>
            <SiteLayoutContent lang={lang} siteKey={siteKey} platform={null}>
              {children}
            </SiteLayoutContent>
          </PublicPixelProvider>
        </PublicGaOverrideProvider>
      </PlatformSettingsProvider>
    );
  }

  // Admin-renamed region slug → always the latest SiteKey in the path.
  if (
    platform?.siteKeyRedirected &&
    platform.siteKey &&
    siteKeyParam &&
    platform.siteKey !== siteKeyParam &&
    !isCollectionsRoute &&
    !viewOnTownHost &&
    !townOnRegionHost &&
    !regionMap
  ) {
    const parts = location.pathname.split("/");
    // /:lang/:siteKey/...
    if (parts.length >= 3 && parts[2] === siteKeyParam) {
      parts[2] = platform.siteKey;
      return <Navigate to={`${parts.join("/")}${location.search}${location.hash}`} replace />;
    }
  }

  // Hiba esetén (pl. rossz siteKey): 404 → NotFoundPage, egyéb → 500 state.
  // isError boolean; a HTTP státusz a query error objektumon van.
  if ((platform as { kind?: string } | undefined)?.kind === "collection") {
    const collectionSlug =
      (platform as { slug?: string }).slug || siteKeyParam || "";
    return (
      <Suspense
        fallback={
          collectionOnMap ? (
            <div
              className="hl-public"
              style={{ height: "100dvh", background: "var(--hl-bg, #1b1730)" }}
            />
          ) : (
            <>
              <SiteChromeHeader visitorAuth collectionPage />
              <CollectionListSkeleton label={t("common.loading")} />
            </>
          )
        }
      >
        <CollectionDetailPage slugOverride={collectionSlug} />
      </Suspense>
    );
  }

  if (isError || !platform) {
    // Explore SSR parks #root as visibility:hidden — reveal so errors are visible.
    if (isPublicSsrPending()) revealPublicSpa();
    const queryError = error as { status?: number; response?: { status?: number } } | null;
    const errorStatus = queryError?.status ?? queryError?.response?.status;
    if (errorStatus === 404 || (!isError && !platform)) {
      const pathParts = location.pathname.split("/").filter(Boolean);
      const bareSlug = pathParts.length === 2 && pathParts[1] === siteKeyParam;
      if (bareSlug && siteKeyParam) {
        return (
          <Suspense
            fallback={
              collectionOnMap ? (
                <div
                  className="hl-public"
                  style={{ height: "100dvh", background: "var(--hl-bg, #1b1730)" }}
                />
              ) : (
                <>
                  <SiteChromeHeader visitorAuth collectionPage />
                  <CollectionListSkeleton label={t("common.loading")} />
                </>
              )
            }
          >
            <CollectionDetailPage slugOverride={siteKeyParam} />
          </Suspense>
        );
      }
      devLog.warn("[SiteLayout] site not found", { lang, errorStatus });
      return <NotFoundPage />;
    }
    devLog.error("[SiteLayout] platform load failed", error);
    return (
      <ErrorState
        title={t("error.internalServerError")}
        message={t("error.serverErrorDescription")}
        backLink={`/${lang}`}
        backLinkText={t("error.backToSites")}
        onRetry={() => refetch()}
        variant="default"
        statusCode={500}
      />
    );
  }

  if (platform.visitorHold) {
    return (
      <div
        className="hl-public"
        data-theme={resolvePublicThemePreset(platform.siteTheme, platform.brand?.theme)}
        style={{
          ...publicFontCssVars(platform.brand?.theme),
          ...publicThemeStyle(platform.siteTheme, platform.brand?.theme),
          minHeight: "100dvh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: 24,
          textAlign: "center",
        }}
      >
        <p
          style={{
            margin: 0,
            maxWidth: 420,
            fontSize: 18,
            lineHeight: 1.5,
            color: "var(--hl-on-dark)",
          }}
        >
          {t("error.visitorHold") ||
            "A nyilvános térkép jelenleg nem elérhető. A helyek megmaradtak."}
        </p>
      </div>
    );
  }

  // Outlet context: mindent egy helyen adunk tovább (lang + siteKey + platform)
  // Wrap with PlatformSettingsProvider to provide platform settings to all children (hooks, etc.)
  return (
    <PlatformSettingsProvider value={platform}>
      <PublicGaOverrideProvider>
        <PublicPixelProvider>
          <SiteLayoutContent lang={lang} siteKey={siteKey} platform={platform}>
            {children}
          </SiteLayoutContent>
        </PublicPixelProvider>
      </PublicGaOverrideProvider>
    </PlatformSettingsProvider>
  );
}

// Inner component that uses hooks that require PlatformSettingsProvider
function SiteLayoutContent({
  lang,
  siteKey,
  platform,
  children,
}: {
  lang: Lang;
  siteKey: string;
  platform: PlatformSettings | null;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const location = useLocation();
  const [footerBrand, setFooterBrand] = useState<string | null>(null);
  const routeIsMap = isMapViewSegment(location.pathname.split("/").filter(Boolean).pop());
  const collectionOnMap = new URLSearchParams(location.search).get("view") === "map";
  const onMap = routeIsMap || collectionOnMap;
  useMapViewportLock(onMap);
  // Update favicon dynamically based on site settings (now inside provider)
  useFavicon();
  const pixelOverride = usePublicPixelOverrideState();
  const pixelId = pixelOverride.active
    ? pixelOverride.id
    : platform?.analytics?.metaPixelId || null;
  useApplyPublicFonts(platform?.brand?.theme);
  useApplyPublicTheme(platform?.siteTheme, platform?.brand?.theme);

  // Analytics: host-scoped GTM is loaded once in PlatformGaShell; consent UI is global (RootScrollLayout).

  return (
    <FooterBrandContext.Provider value={{ label: footerBrand, setLabel: setFooterBrand }}>
    <div
      className="hl-public"
      data-theme={
        onMap
          ? "classic"
          : resolvePublicThemePreset(platform?.siteTheme, platform?.brand?.theme)
      }
      style={{
        ...publicFontCssVars(platform?.brand?.theme),
        ...publicThemeStyle(platform?.siteTheme, platform?.brand?.theme),
        display: "flex",
        flexDirection: "column",
        ...(onMap
          ? {
              height: "100dvh",
              maxHeight: "100dvh",
              minHeight: 0,
              overflow: "hidden",
            }
          : { minHeight: "100dvh" }),
      }}
    >
      {/* Landmark <main> covers WCAG bypass-blocks; no skip-link chip in the header. */}
      <MetaPixel pixelId={pixelId} />
      <main
        id="public-main"
        style={
          onMap
            ? { flex: "1 1 auto", minHeight: 0, height: "100%", overflow: "hidden" }
            : { flex: "1 0 auto" }
        }
      >
        <InsideSiteChrome.Provider value={true}>
          <Suspense
            fallback={
              onMap ? (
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
              ) : isPublicSsrPending() ? null : (
                <PublicListSkeleton label={t("common.loading")} />
              )
            }
          >
            {children ?? <Outlet context={{ lang, siteKey, platform }} />}
          </Suspense>
        </InsideSiteChrome.Provider>
      </main>
      {/* Footer always visible at bottom, using flexbox to keep it there */}
      {platform && !onMap && (
        <div style={{ flexShrink: 0 }}>
          <Footer lang={lang} siteSlug={siteKey} platform={platform} />
        </div>
      )}
    </div>
    </FooterBrandContext.Provider>
  );
}
