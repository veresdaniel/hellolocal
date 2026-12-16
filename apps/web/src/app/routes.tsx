/**
 * Application React Router tree: public multi-tenant paths, custom-host shortcuts,
 * auth pages, and role-gated `/admin` routes (eager shell + lazy heavy pages).
 */
// src/app/routes.tsx
import { lazy, Suspense, type ReactNode } from "react";
import {
  createBrowserRouter,
  Outlet,
  ScrollRestoration,
  useParams,
  Navigate,
  useLocation,
} from "react-router-dom";
import { HAS_MULTIPLE_SITES, DEFAULT_SITE_SLUG, type Lang, isLang } from "./config";
import { SiteLayout } from "./site/SiteLayout";
import { ProtectedRoute } from "../components/ProtectedRoute";
import { DomainRedirect } from "../components/DomainRedirect";
import { RootRedirect } from "../components/RootRedirect";
import { AdminPageSkeleton } from "../components/AdminPageSkeleton";
import { PublicBootShell } from "../components/PublicSkeleton";
import { FloatingHeader } from "../components/FloatingHeader";
import { OverviewPage } from "../pages/OverviewPage";
import { PlatformGaShell } from "../components/PlatformGaShell";
import { PublicAnalytics } from "../components/PublicAnalytics";
import { UnderConstructionGate } from "../components/UnderConstructionGate";
import { CookieConsent } from "../components/CookieConsent";
import { ROLE_VIEWER, ROLE_EDITOR, ROLE_ADMIN, ROLE_SUPERADMIN } from "../types/enums";
import {
  legalKeyFromSegment,
  legalPathAliases,
  legalSegment,
  isPlacePathSegment,
  isReservedPublicSegment,
  mapViewSegment,
  overviewPathAliases,
  placePathAliases,
  pricingPathAliases,
  regionListPathAliases,
  type LegalPageKey,
} from "./entityPaths";
import { useQuery } from "@tanstack/react-query";
import { resolveSlug } from "../api/resolve.api";
import { guidePathAliases, isGuidePathSegment } from "./guidePaths";
import { PathSegmentsBoot } from "../components/PathSegmentsBoot";
import { canonicalHostPath, useHostScope } from "./hostScope";
import { buildPublicUrl, isPlatformHost } from "./urls";
import { useRouteCtx } from "./useRouteCtx";
import { useAdminSite } from "../contexts/useAdminSite";

// Public entry / shell pages — keep eager (auth, error paths). HomePage is lazy so
// platform overview does not pull MapDock / explore into the first paint graph.
// OverviewPage stays lazy (eager Overview bloated unused JS on custom-host explore).
import { SitesListPage } from "../pages/SitesListPage";
import { StaticPagesRouteGuard } from "../components/StaticPagesRouteGuard";
import { NotFoundPage } from "../pages/NotFoundPage";
import { ErrorPage } from "../pages/ErrorPage";
import { OfflinePage } from "../pages/OfflinePage";

const HomePage = lazy(() =>
  import("../pages/HomePage").then((m) => ({ default: m.HomePage }))
);
const PlatformGuidePage = lazy(() =>
  import("../pages/PlatformGuidePage").then((m) => ({ default: m.PlatformGuidePage }))
);

const LoginPage = lazy(() =>
  import("../pages/auth/LoginPage").then((m) => ({ default: m.LoginPage }))
);
const RegisterPage = lazy(() =>
  import("../pages/auth/RegisterPage").then((m) => ({ default: m.RegisterPage }))
);
const ForgotPasswordPage = lazy(() =>
  import("../pages/auth/ForgotPasswordPage").then((m) => ({ default: m.ForgotPasswordPage }))
);
const ResetPasswordPage = lazy(() =>
  import("../pages/auth/ResetPasswordPage").then((m) => ({ default: m.ResetPasswordPage }))
);
const AdminLayout = lazy(() =>
  import("../components/AdminLayout").then((m) => ({ default: m.AdminLayout }))
);

function AuthPage({ children }: { children: ReactNode }) {
  return <Suspense fallback={<PublicBootShell />}>{children}</Suspense>;
}

// Heavy public pages — route-level code split (SSR overview meta stays in server.js / renderOverview.js)
const PlaceDetailPage = lazy(() =>
  import("../pages/PlaceDetailPage").then((m) => ({ default: m.PlaceDetailPage }))
);
const EventDetailPage = lazy(() =>
  import("../pages/EventDetailPage").then((m) => ({ default: m.EventDetailPage }))
);
const LegalPage = lazy(() =>
  import("../pages/LegalPage").then((m) => ({ default: m.LegalPage }))
);
const PricingPage = lazy(() =>
  import("../pages/PricingPage").then((m) => ({ default: m.PricingPage }))
);
const PublicPricingPage = lazy(() =>
  import("../pages/PublicPricingPage").then((m) => ({ default: m.PublicPricingPage }))
);
const StaticPageDetailPage = lazy(() =>
  import("../pages/StaticPageDetailPage").then((m) => ({ default: m.StaticPageDetailPage }))
);
const ProductsPage = lazy(() =>
  import("../pages/ProductsPage").then((m) => ({ default: m.ProductsPage }))
);

// Admin pages - lazy loaded (only needed when user is logged in)
const AdminDashboardWrapper = lazy(() =>
  import("../pages/admin/AdminDashboardWrapper").then((m) => ({ default: m.AdminDashboardWrapper }))
);
const UserProfilePage = lazy(() =>
  import("../pages/admin/UserProfilePage").then((m) => ({ default: m.UserProfilePage }))
);
const AccountBillingPage = lazy(() =>
  import("../pages/admin/AccountBillingPage").then((m) => ({ default: m.AccountBillingPage }))
);
const UsersPage = lazy(() =>
  import("../pages/admin/UsersPage").then((m) => ({ default: m.UsersPage }))
);
const CategoriesPage = lazy(() =>
  import("../pages/admin/CategoriesPage").then((m) => ({ default: m.CategoriesPage }))
);
const TagsPage = lazy(() =>
  import("../pages/admin/TagsPage").then((m) => ({ default: m.TagsPage }))
);
const PriceBandsPage = lazy(() =>
  import("../pages/admin/PriceBandsPage").then((m) => ({ default: m.PriceBandsPage }))
);
const TownsPage = lazy(() =>
  import("../pages/admin/TownsPage").then((m) => ({ default: m.TownsPage }))
);
const LegalPagesPage = lazy(() =>
  import("../pages/admin/LegalPagesPage").then((m) => ({ default: m.LegalPagesPage }))
);
const StaticPagesPage = lazy(() =>
  import("../pages/admin/StaticPagesPage").then((m) => ({ default: m.StaticPagesPage }))
);
const GalleriesPage = lazy(() =>
  import("../pages/admin/GalleriesPage").then((m) => ({ default: m.GalleriesPage }))
);
const ProductsAdminPage = lazy(() =>
  import("../pages/admin/ProductsAdminPage").then((m) => ({ default: m.ProductsAdminPage }))
);
const SitesPage = lazy(() =>
  import("../pages/admin/SitesPage").then((m) => ({ default: m.SitesPage }))
);
const SiteEditPage = lazy(() =>
  import("../pages/admin/SiteEditPage").then((m) => ({ default: m.SiteEditPage }))
);
const SubscriptionOverviewPage = lazy(() =>
  import("../pages/admin/SubscriptionOverviewPage").then((m) => ({
    default: m.SubscriptionOverviewPage,
  }))
);
const SubscriptionsDashboardPage = lazy(() =>
  import("../pages/admin/SubscriptionsDashboardPage").then((m) => ({
    default: m.SubscriptionsDashboardPage,
  }))
);
const DomainsPage = lazy(() =>
  import("../pages/admin/DomainsPage").then((m) => ({ default: m.DomainsPage }))
);
const CountriesPage = lazy(() =>
  import("../pages/admin/CountriesPage").then((m) => ({ default: m.CountriesPage }))
);
const SiteMembershipsPage = lazy(() =>
  import("../pages/admin/SiteMembershipsPage").then((m) => ({ default: m.SiteMembershipsPage }))
);
const PlaceMembershipsPage = lazy(() =>
  import("../pages/admin/PlaceMembershipsPage").then((m) => ({ default: m.PlaceMembershipsPage }))
);
const PlacesPage = lazy(() =>
  import("../pages/admin/PlacesPage").then((m) => ({ default: m.PlacesPage }))
);
const PlacePriceListPage = lazy(() =>
  import("../pages/admin/PlacePriceListPage").then((m) => ({ default: m.PlacePriceListPage }))
);
const EventsPage = lazy(() =>
  import("../pages/admin/EventsPage").then((m) => ({ default: m.EventsPage }))
);
const AppSettingsPage = lazy(() =>
  import("../pages/admin/AppSettingsPage").then((m) => ({ default: m.AppSettingsPage }))
);
const UiCopyPage = lazy(() =>
  import("../pages/admin/UiCopyPage").then((m) => ({ default: m.UiCopyPage }))
);
const PlatformGuidesPage = lazy(() =>
  import("../pages/admin/PlatformGuidesPage").then((m) => ({ default: m.PlatformGuidesPage }))
);
const I18nAdminPage = lazy(() =>
  import("../pages/admin/I18nAdminPage").then((m) => ({ default: m.I18nAdminPage }))
);
const EventLogPage = lazy(() =>
  import("../pages/admin/EventLogPage").then((m) => ({ default: m.EventLogPage }))
);
const SignupSignalsPage = lazy(() =>
  import("../pages/admin/SignupSignalsPage").then((m) => ({ default: m.SignupSignalsPage }))
);
const QuoteRequestsPage = lazy(() =>
  import("../pages/admin/QuoteRequestsPage").then((m) => ({ default: m.QuoteRequestsPage }))
);
const SiteAnalyticsPage = lazy(() =>
  import("../pages/admin/SiteAnalyticsPage").then((m) => ({ default: m.SiteAnalyticsPage }))
);
const GlobalAnalyticsPage = lazy(() =>
  import("../pages/admin/GlobalAnalyticsPage").then((m) => ({ default: m.GlobalAnalyticsPage }))
);
const PlaceAnalyticsPage = lazy(() =>
  import("../pages/admin/PlaceAnalyticsPage").then((m) => ({ default: m.PlaceAnalyticsPage }))
);
const TownAnalyticsPage = lazy(() =>
  import("../pages/admin/TownAnalyticsPage").then((m) => ({ default: m.TownAnalyticsPage }))
);
const EventAnalyticsPage = lazy(() =>
  import("../pages/admin/EventAnalyticsPage").then((m) => ({ default: m.EventAnalyticsPage }))
);
const SiteStatusPage = lazy(() =>
  import("../pages/admin/SiteStatusPage").then((m) => ({ default: m.SiteStatusPage }))
);
const CollectionsPage = lazy(() =>
  import("../pages/admin/CollectionsPage").then((m) => ({ default: m.CollectionsPage }))
);
const NewContentPage = lazy(() =>
  import("../pages/admin/NewContentPage").then((m) => ({ default: m.NewContentPage }))
);
const WizardHome = lazy(() =>
  import("../pages/wizard/WizardHome").then((m) => ({ default: m.WizardHome }))
);
const PlaceWizard = lazy(() =>
  import("../pages/wizard/PlaceWizard").then((m) => ({ default: m.PlaceWizard }))
);
const EventWizard = lazy(() =>
  import("../pages/wizard/EventWizard").then((m) => ({ default: m.EventWizard }))
);
const CollectionEditPage = lazy(() =>
  import("../pages/admin/CollectionEditPage").then((m) => ({ default: m.CollectionEditPage }))
);
const CollectionDetailPage = lazy(() =>
  import("../pages/CollectionDetailPage").then((m) => ({ default: m.CollectionDetailPage }))
);

function PublicLangLayout() {
  const scope = useHostScope();
  const location = useLocation();
  const host = typeof window !== "undefined" ? window.location.hostname : "";
  if (host && !isPlatformHost(host) && scope.status === "loading") {
    return <PublicBootShell />;
  }
  const shortPath = canonicalHostPath(location.pathname, scope);
  if (shortPath) {
    return <Navigate to={`${shortPath}${location.search}${location.hash}`} replace />;
  }
  if (
    scope.status === "ready" &&
    (scope.kind === "site" || scope.kind === "town" || scope.kind === "place" || scope.kind === "event")
  ) {
    return <SiteLayout />;
  }
  return (
    <>
      <DomainRedirect />
      <Outlet />
    </>
  );
}

/**
 * Header + overview body in one sync paint — no Suspense blank between SSR wipe
 * and page mount (that flash removed the hero then snapped the eyebrow up).
 */
function OverviewEntry() {
  return (
    <>
      <FloatingHeader hideMapViewButton />
      <OverviewPage />
    </>
  );
}

function LangIndex() {
  const scope = useHostScope();
  // Custom hosts resolve asynchronously — never flash the platform overview
  // (or "Rólunk"/landing copy) while domain lookup is still in flight.
  // On SSR overview paint, keep OverviewEntry (navy PublicBootShell blanked the hero).
  const overviewPaint =
    typeof document !== "undefined" &&
    document.documentElement.classList.contains("hl-overview-paint");
  if (scope.status === "loading") {
    return overviewPaint ? <OverviewEntry /> : <PublicBootShell />;
  }
  if (scope.status === "ready" && scope.kind === "place") return <PlaceDetailPage />;
  if (scope.status === "ready" && scope.kind === "event") return <EventDetailPage />;
  if (scope.status === "ready" && scope.kind === "collection") return <CollectionDetailPage />;
  if (scope.status === "ready" && (scope.kind === "site" || scope.kind === "town")) return <HomePage />;
  return <OverviewEntry />;
}

function HostPlaceRoute() {
  const scope = useHostScope();
  const { lang, slug } = useParams<{ lang: string; slug: string }>();
  const safeLang: Lang = isLang(lang) ? lang : "hu";
  if (scope.status === "loading") return <PublicBootShell />;
  if (scope.kind === "place" && slug === scope.entitySlug) {
    return <Navigate to={`/${safeLang}`} replace />;
  }
  if (scope.kind === "site" || scope.kind === "town" || scope.kind === "place" || scope.kind === "event") {
    return <PlaceDetailPage />;
  }
  return <RedirectToSiteRoute entityType="place" />;
}

function HostEventRoute() {
  const scope = useHostScope();
  const { lang, slug } = useParams<{ lang: string; slug: string }>();
  const safeLang: Lang = isLang(lang) ? lang : "hu";
  if (scope.status === "loading") return <PublicBootShell />;
  if (scope.kind === "event") {
    if (!slug || slug === scope.entitySlug) return <Navigate to={`/${safeLang}`} replace />;
    return <EventDetailPage />;
  }
  if (scope.kind === "site" || scope.kind === "town" || scope.kind === "place" || scope.kind === "event") {
    return <EventDetailPage />;
  }
  return <RedirectToSiteRoute entityType="event" />;
}

/**
 * Short place URLs share `/:region/:slug` with towns. Resolve the slug:
 * place → PlaceDetailPage, town → explore, map word → region map.
 */
function RegionSlugDispatcher() {
  const params = useParams<{ lang: string; siteKey?: string; townSlug?: string }>();
  const { lang, siteKey } = useRouteCtx();
  const scope = useHostScope();
  const safeLang: Lang = isLang(params.lang) ? params.lang : lang;
  const onRegionHost =
    scope.status === "ready" &&
    scope.kind === "site" &&
    !!params.siteKey &&
    params.siteKey !== scope.siteSlug;
  const rawSlug = onRegionHost ? params.siteKey : params.townSlug;

  if (!rawSlug) return <NotFoundPage />;
  if (rawSlug === mapViewSegment(safeLang)) return <HomePage />;
  if (isReservedPublicSegment(rawSlug)) return <NotFoundPage />;

  // Region-host `/:lang/:town` stays town explore (no resolve).
  if (onRegionHost) return <HomePage townSlugFromRoute={rawSlug} />;

  return <ResolvedRegionSlug lang={safeLang} siteKey={siteKey} slug={rawSlug} />;
}

function ResolvedRegionSlug({
  lang,
  siteKey,
  slug,
}: {
  lang: Lang;
  siteKey: string;
  slug: string;
}) {
  const location = useLocation();
  const q = useQuery({
    queryKey: ["resolve", lang, siteKey, slug],
    queryFn: () => resolveSlug({ lang, siteKey, slug }),
    enabled: Boolean(lang && siteKey && slug),
    staleTime: 60_000,
    retry: (count, err: { status?: number }) => {
      if (err?.status === 404) return false;
      return count < 2;
    },
  });

  if (q.isLoading || q.isPending) return <PublicBootShell />;
  if (q.isError || !q.data) return <NotFoundPage />;
  // Admin slug rename, or place that belongs under a town → latest canonical path.
  if (q.data.canonical) {
    const target = buildPublicUrl({
      lang: q.data.canonical.lang,
      siteKey: q.data.canonical.siteKey,
      entityType: q.data.entityType,
      slug: q.data.canonical.slug,
      townSlug: q.data.canonical.townSlug,
    });
    const townMissing =
      q.data.entityType === "place" &&
      !!q.data.canonical.townSlug &&
      !location.pathname.includes(`/${q.data.canonical.townSlug}/`);
    if (q.data.needsRedirect || townMissing) {
      return <Navigate to={target} replace />;
    }
  }
  if (q.data.entityType === "place") return <PlaceDetailPage />;
  if (q.data.entityType === "town") {
    return <HomePage townSlugFromRoute={q.data.canonical?.slug || slug} />;
  }
  return <NotFoundPage />;
}

/**
 * `/:region/:town/:placeOrMap` — town map view, or a place under that town.
 */
function TownPlaceDispatcher() {
  const params = useParams<{ lang: string; siteKey?: string; townSlug?: string; placeSlug?: string }>();
  const { lang, siteKey } = useRouteCtx();
  const scope = useHostScope();
  const safeLang: Lang = isLang(params.lang) ? params.lang : lang;
  const onRegionHost =
    scope.status === "ready" &&
    scope.kind === "site" &&
    !!params.siteKey &&
    params.siteKey !== scope.siteSlug;

  // On a region custom host: /:lang/:town/:place → siteKey param is town, townSlug is place.
  const townSlug = onRegionHost ? params.siteKey : params.townSlug;
  const placeSlug = onRegionHost ? params.townSlug : params.placeSlug;

  if (!townSlug || !placeSlug) return <NotFoundPage />;
  // Town map: `/{town}/terkep` (list lives on bare `/{town}`).
  if (placeSlug === mapViewSegment(safeLang)) {
    return <HomePage townSlugFromRoute={townSlug} />;
  }
  if (isReservedPublicSegment(placeSlug) || isReservedPublicSegment(townSlug)) {
    return <NotFoundPage />;
  }

  return (
    <ResolvedTownPlace
      lang={safeLang}
      siteKey={onRegionHost ? scope.siteSlug : siteKey}
      townSlug={townSlug}
      placeSlug={placeSlug}
    />
  );
}

function ResolvedTownPlace({
  lang,
  siteKey,
  townSlug,
  placeSlug,
}: {
  lang: Lang;
  siteKey: string;
  townSlug: string;
  placeSlug: string;
}) {
  const q = useQuery({
    queryKey: ["resolve", lang, siteKey, placeSlug],
    queryFn: () => resolveSlug({ lang, siteKey, slug: placeSlug }),
    enabled: Boolean(lang && siteKey && placeSlug),
    staleTime: 60_000,
    retry: (count, err: { status?: number }) => {
      if (err?.status === 404) return false;
      return count < 2;
    },
  });

  if (q.isLoading || q.isPending) return <PublicBootShell />;
  if (q.isError || !q.data || q.data.entityType !== "place") return <NotFoundPage />;

  const canonicalTown = q.data.canonical.townSlug || null;
  const target = buildPublicUrl({
    lang: q.data.canonical.lang,
    siteKey: q.data.canonical.siteKey,
    entityType: "place",
    slug: q.data.canonical.slug,
    townSlug: canonicalTown,
  });
  if (
    q.data.needsRedirect ||
    q.data.canonical.slug !== placeSlug ||
    (canonicalTown && canonicalTown !== townSlug) ||
    (!canonicalTown && townSlug)
  ) {
    return <Navigate to={target} replace />;
  }

  return <PlaceDetailPage />;
}

function HostOwnedPage({ tail, element }: { tail: string; element: ReactNode }) {
  const scope = useHostScope();
  const { lang } = useParams<{ lang: string }>();
  const safeLang: Lang = isLang(lang) ? lang : "hu";
  if (scope.status === "loading") return <PublicBootShell />;
  if (scope.kind === "site" || scope.kind === "town" || scope.kind === "place" || scope.kind === "event") return <>{element}</>;
  return <Navigate to={`/${safeLang}/${DEFAULT_SITE_SLUG}/${tail}`} replace />;
}

// Redirect URLs without region slug to the default region
function RedirectToSiteRoute({ entityType }: { entityType: "place" | "event" }) {
  const { lang, slug } = useParams<{ lang: string; slug: string }>();
  if (!lang || !slug) return null;
  const safeLang: Lang = isLang(lang) ? lang : "hu";
  const tail = entityType === "place" ? slug : `event/${slug}`;
  return <Navigate to={`/${safeLang}/${DEFAULT_SITE_SLUG}/${tail}`} replace />;
}

/** Admin alias: /admin/regions → /admin/sites (Site model kept; UI says Régió) */
function RedirectRegionsToSites() {
  const { lang, id } = useParams<{ lang: string; id?: string }>();
  if (!lang) return null;
  const tail = id ? `/sites/${id}/edit` : "/sites";
  return <Navigate to={`/${lang}/admin${tail}`} replace />;
}

/** Legacy /admin/site-instances → region edit Instances tab (or regions list) */
function RedirectSiteInstancesToRegion() {
  const { lang } = useParams<{ lang: string }>();
  const { selectedSiteId } = useAdminSite();
  if (!lang) return null;
  if (selectedSiteId) {
    return (
      <Navigate to={`/${lang}/admin/sites/${selectedSiteId}/edit?tab=instances`} replace />
    );
  }
  return <Navigate to={`/${lang}/admin/sites`} replace />;
}

/** Admin alias: /admin/analytics/region → /admin/analytics/site */
function RedirectRegionAnalytics() {
  const { lang } = useParams<{ lang: string }>();
  if (!lang) return null;
  return <Navigate to={`/${lang}/admin/analytics/site`} replace />;
}

const placeDetailRoutes = placePathAliases().map((segment) => ({
  path: `${segment}/:slug`,
  element: <PlaceDetailPage />,
}));

const townExploreRoutes = [
  // `/:region/:town/:place` or `/:region/:town/terkep`
  { path: ":townSlug/:placeSlug", element: <TownPlaceDispatcher /> },
  // Bare `/:region/:slug` is place (no town) or town — resolve at runtime.
  { path: ":townSlug", element: <RegionSlugDispatcher /> },
];

function LegalPath({ pageKey }: { pageKey: LegalPageKey }) {
  const params = useParams();
  const location = useLocation();
  const canonical = legalSegment(params.lang || "hu", pageKey);
  const parts = location.pathname.split("/");
  let changed = false;
  const next = parts.map((part) => {
    if (legalKeyFromSegment(part) === pageKey && part !== canonical) {
      changed = true;
      return canonical;
    }
    return part;
  });
  if (changed) {
    return <Navigate to={`${next.join("/")}${location.search}${location.hash}`} replace />;
  }
  return <LegalPage pageKey={pageKey} />;
}

function legalPageRoutes() {
  return legalPathAliases().map((segment) => ({
    path: segment,
    element: <LegalPath pageKey={legalKeyFromSegment(segment)!} />,
  }));
}

/** Guide or place under `/:lang/:segment/:slug` for any UiLanguage path word. */
function PlatformSegmentDispatcher() {
  const params = useParams<{ lang?: string; segment?: string; slug?: string }>();
  const scope = useHostScope();
  const segment = params.segment ?? "";
  const slug = params.slug ?? "";
  const lang: Lang = isLang(params.lang) ? params.lang : "hu";
  if (isGuidePathSegment(segment)) {
    return (
      <Suspense fallback={<PublicBootShell />}>
        <PlatformGuidePage />
      </Suspense>
    );
  }
  if (isPlacePathSegment(segment)) return <HostPlaceRoute />;
  // Same shape as `/:lang/:region/:town` (and `/:region/terkep`). `..` resolved to
  // `/:lang` and sent Szeged (and every town URL) to the platform opener.
  if (!segment || !slug || isReservedPublicSegment(segment)) {
    return <Navigate to=".." replace />;
  }
  // Custom region host: `/{lang}/{town}/{place}` (or `{town}/terkep`). The town is not a siteKey —
  // using it for resolve caused soft-404 after SSR (helloetyek.hu/hu/etyek/rokusfalvy-birtok).
  if (scope.status === "loading") return <PublicBootShell />;
  if (scope.status === "ready" && scope.kind === "site") {
    if (slug === mapViewSegment(lang)) {
      return <HomePage townSlugFromRoute={segment} />;
    }
    if (isReservedPublicSegment(slug)) return <NotFoundPage />;
    return (
      <ResolvedTownPlace
        lang={lang}
        siteKey={scope.siteSlug}
        townSlug={segment}
        placeSlug={slug}
      />
    );
  }
  if (slug === mapViewSegment(lang)) {
    return (
      <SiteLayout>
        <HomePage />
      </SiteLayout>
    );
  }
  return (
    <SiteLayout>
      <ResolvedRegionSlug lang={lang} siteKey={segment} slug={slug} />
    </SiteLayout>
  );
}

/** Legacy `/attekintes|overview|ueberblick` → language root landing. */
function OverviewPath() {
  const params = useParams();
  const location = useLocation();
  const lang = params.lang || "hu";
  return <Navigate to={`/${lang}${location.search}${location.hash}`} replace />;
}

function overviewRoutes() {
  return overviewPathAliases().map((segment) => ({
    path: segment,
    element: <OverviewPath />,
  }));
}

const regionListRoutes = [
  ...regionListPathAliases().map((segment) => ({
    path: segment,
    element: <SitesListPage />,
  })),
];

// One with site slug (region key) and one without
// IMPORTANT: These routes should NOT match /admin paths
const createPublicRoutes = () => {
  const baseChildren = [
    { index: true, element: <HomePage /> },
    ...placeDetailRoutes,
    ...townExploreRoutes,
    { path: "event/:slug", element: <EventDetailPage /> },
    { path: "static-pages", element: <StaticPagesRouteGuard /> },
    { path: "products", element: <ProductsPage /> },
    { path: "static-page/:id", element: <StaticPageDetailPage /> },
    ...regionListRoutes,
    ...legalPageRoutes(),
    { path: "pricing", element: <PricingPage /> },
    { path: "tarife", element: <PricingPage /> },
    { path: "preise", element: <PricingPage /> },
    ...overviewRoutes(),
    { path: "offline", element: <OfflinePage /> },
  ];

  if (HAS_MULTIPLE_SITES) {
    // Multi-site mode:
    // - /:lang → marketing overview (public opener)
    // - /:lang/:siteKey → region map/list (Prisma Site slug)
    // Region list stays at regiok / regions / regionen.
    return [
      {
        path: `/:lang`,
        element: <PublicLangLayout />,
        errorElement: <ErrorPage />,
        children: [
          {
            element: <PlatformGaShell />,
            children: [
              { index: true, element: <LangIndex /> },
              ...guidePathAliases().map((segment) => ({
                path: `${segment}/:slug`,
                element: (
                  <Suspense fallback={<PublicBootShell />}>
                    <PlatformGuidePage />
                  </Suspense>
                ),
              })),
              ...regionListRoutes,
              ...overviewRoutes(),
              ...pricingPathAliases().map((segment) => ({
                path: segment,
                element: <PublicPricingPage />,
              })),
              ...legalPageRoutes(),
              ...placePathAliases().map((segment) => ({
                path: `${segment}/:slug`,
                element: <HostPlaceRoute />,
              })),
              // Catch-all for admin-customized path words not in the boot dictionary.
              { path: ":segment/:slug", element: <PlatformSegmentDispatcher /> },
              { path: "event/:slug", element: <HostEventRoute /> },
              {
                path: "products",
                element: <HostOwnedPage tail="products" element={<ProductsPage />} />,
              },
              {
                path: "static-pages",
                element: <StaticPagesRouteGuard />,
              },
              {
                path: "static-page/:id",
                element: <StaticPageDetailPage />,
              },
            ],
          },
          { path: "login", element: <AuthPage><LoginPage /></AuthPage> },
          { path: "register", element: <AuthPage><RegisterPage /></AuthPage> },
          { path: "forgot-password", element: <AuthPage><ForgotPasswordPage /></AuthPage> },
          { path: "reset-password", element: <AuthPage><ResetPasswordPage /></AuthPage> },
          {
            // Explicit curator route — admin "view" and bookmarks land here without
            // going through SiteLayout's `/:lang/:siteKey` platform lookup (mobile 404).
            // SSR still 301s `/collections/:slug` → short `/{lang}/{slug}` for SEO.
            path: "collections/:slug",
            element: (
              <Suspense fallback={<PublicBootShell />}>
                <CollectionDetailPage />
              </Suspense>
            ),
          },
        ],
      },
      {
        // siteKey = public region slug
        path: `/:lang/:siteKey`,
        element: <SiteLayout />,
        errorElement: <ErrorPage />,
        children: baseChildren,
      },
    ];
  } else {
    return [
      {
        path: `/:lang`,
        element: <SiteLayout />,
        errorElement: <ErrorPage />,
        children: [
          { path: "login", element: <AuthPage><LoginPage /></AuthPage> },
          { path: "register", element: <AuthPage><RegisterPage /></AuthPage> },
          { path: "forgot-password", element: <AuthPage><ForgotPasswordPage /></AuthPage> },
          { path: "reset-password", element: <AuthPage><ResetPasswordPage /></AuthPage> },
          ...baseChildren,
        ],
      },
    ];
  }
};

/** Resets window scroll on forward navigations; restores position on browser Back. */
function RootScrollLayout() {
  return (
    <>
      <PathSegmentsBoot />
      <ScrollRestoration />
      {/* Public dataLayer events (page_view, scroll). Admin paths skipped. */}
      <PublicAnalytics />
      {/* One global consent UI — covers overview, map view, and site pages. */}
      <CookieConsent />
      <Outlet />
    </>
  );
}

/** Top-level browser router: offline, legacy admin redirects, platform + custom-host trees. */
export const router = createBrowserRouter([
  {
    element: <RootScrollLayout />,
    children: [
  // Offline page - accessible without language prefix for service worker redirects
  { path: "/offline", element: <OfflinePage /> },

  // Legacy admin routes redirect to language-specific routes
  // IMPORTANT: These MUST be defined BEFORE any other routes that could match /admin/*
  { path: "/admin", element: <RootRedirect /> },
  { path: "/admin/login", element: <RootRedirect /> },
  { path: "/admin/register", element: <RootRedirect /> },
  { path: "/admin/forgot-password", element: <RootRedirect /> },
  { path: "/admin/reset-password", element: <RootRedirect /> },
  { path: "/admin/*", element: <RootRedirect /> },

  // Admin routes (with language prefix) - MUST come before /:lang route to avoid conflicts
  // (and outside UnderConstructionGate so admin stays open when the public site is locked)
  {
    path: `/:lang/admin`,
    element: <Outlet />, // Add explicit Outlet to prevent SiteLayout from being used
    errorElement: <ErrorPage />,
    children: [
      {
        // Auth pages use platform-wide GA (consent-gated), not site IDs
        element: <PlatformGaShell />,
        children: [
          { path: "login", element: <AuthPage><LoginPage /></AuthPage> },
          { path: "register", element: <AuthPage><RegisterPage /></AuthPage> },
          { path: "forgot-password", element: <AuthPage><ForgotPasswordPage /></AuthPage> },
          { path: "reset-password", element: <AuthPage><ResetPasswordPage /></AuthPage> },
        ],
      },
      {
        path: "",
        element: (
          <ProtectedRoute requiredRole={ROLE_VIEWER}>
            <Suspense fallback={<AdminPageSkeleton />}>
              <AdminLayout>
                <AdminDashboardWrapper />
              </AdminLayout>
            </Suspense>
          </ProtectedRoute>
        ),
      },
      {
        path: "profile",
        element: (
          <ProtectedRoute requiredRole={ROLE_VIEWER}>
            <Suspense fallback={<AdminPageSkeleton />}>
              <AdminLayout>
                <UserProfilePage />
              </AdminLayout>
            </Suspense>
          </ProtectedRoute>
        ),
      },
      {
        path: "billing",
        element: (
          <ProtectedRoute requiredRole={ROLE_VIEWER}>
            <Suspense fallback={<AdminPageSkeleton />}>
              <AdminLayout>
                <AccountBillingPage />
              </AdminLayout>
            </Suspense>
          </ProtectedRoute>
        ),
      },
      {
        path: "users",
        element: (
          <ProtectedRoute requiredRole={ROLE_SUPERADMIN}>
            <Suspense fallback={<AdminPageSkeleton />}>
              <AdminLayout>
                <UsersPage />
              </AdminLayout>
            </Suspense>
          </ProtectedRoute>
        ),
      },
      {
        path: "content/new",
        element: (
          <ProtectedRoute requiredRole="viewer" scopeGate="places">
            <Suspense fallback={<AdminPageSkeleton />}>
              <AdminLayout>
                <NewContentPage />
              </AdminLayout>
            </Suspense>
          </ProtectedRoute>
        ),
      },
      {
        path: "wizard",
        element: (
          <ProtectedRoute requiredRole="viewer" scopeGate="places">
            <Suspense fallback={<AdminPageSkeleton />}>
              <AdminLayout>
                <WizardHome />
              </AdminLayout>
            </Suspense>
          </ProtectedRoute>
        ),
      },
      {
        path: "wizard/place",
        element: (
          <ProtectedRoute requiredRole="viewer" scopeGate="places">
            <Suspense fallback={<AdminPageSkeleton />}>
              <AdminLayout>
                <PlaceWizard />
              </AdminLayout>
            </Suspense>
          </ProtectedRoute>
        ),
      },
      {
        path: "wizard/event",
        element: (
          <ProtectedRoute requiredRole="viewer" scopeGate="places">
            <Suspense fallback={<AdminPageSkeleton />}>
              <AdminLayout>
                <EventWizard />
              </AdminLayout>
            </Suspense>
          </ProtectedRoute>
        ),
      },
      {
        path: "categories",
        element: (
          <ProtectedRoute requiredRole={ROLE_SUPERADMIN}>
            <Suspense fallback={<AdminPageSkeleton />}>
              <AdminLayout>
                <CategoriesPage />
              </AdminLayout>
            </Suspense>
          </ProtectedRoute>
        ),
      },
      {
        path: "tags",
        element: (
          <ProtectedRoute requiredRole={ROLE_SUPERADMIN}>
            <Suspense fallback={<AdminPageSkeleton />}>
              <AdminLayout>
                <TagsPage />
              </AdminLayout>
            </Suspense>
          </ProtectedRoute>
        ),
      },
      {
        path: "price-bands",
        element: (
          <ProtectedRoute requiredRole={ROLE_SUPERADMIN}>
            <Suspense fallback={<AdminPageSkeleton />}>
              <AdminLayout>
                <PriceBandsPage />
              </AdminLayout>
            </Suspense>
          </ProtectedRoute>
        ),
      },
      {
        path: "places",
        element: (
          <ProtectedRoute requiredRole="viewer" scopeGate="places">
            <Suspense fallback={<AdminPageSkeleton />}>
              <AdminLayout>
                <PlacesPage />
              </AdminLayout>
            </Suspense>
          </ProtectedRoute>
        ),
      },
      {
        path: "places/:placeId/pricelist",
        element: (
          <ProtectedRoute requiredRole="editor">
            <Suspense fallback={<AdminPageSkeleton />}>
              <AdminLayout>
                <PlacePriceListPage />
              </AdminLayout>
            </Suspense>
          </ProtectedRoute>
        ),
      },
      {
        path: "places/:placeId/analytics",
        element: (
          <ProtectedRoute requiredRole="editor" considerSiteRole={true}>
            <Suspense fallback={<AdminPageSkeleton />}>
              <AdminLayout>
                <PlaceAnalyticsPage />
              </AdminLayout>
            </Suspense>
          </ProtectedRoute>
        ),
      },
      {
        path: "towns/:townId/analytics",
        element: (
          <ProtectedRoute requiredRole="viewer" scopeGate="towns">
            <Suspense fallback={<AdminPageSkeleton />}>
              <AdminLayout>
                <TownAnalyticsPage />
              </AdminLayout>
            </Suspense>
          </ProtectedRoute>
        ),
      },
      {
        path: "events/:eventId/analytics",
        element: (
          <ProtectedRoute requiredRole="editor" considerSiteRole={true}>
            <Suspense fallback={<AdminPageSkeleton />}>
              <AdminLayout>
                <EventAnalyticsPage />
              </AdminLayout>
            </Suspense>
          </ProtectedRoute>
        ),
      },
      {
        path: "towns",
        element: (
          <ProtectedRoute requiredRole="viewer" scopeGate="ownTowns">
            <Suspense fallback={<AdminPageSkeleton />}>
              <AdminLayout>
                <TownsPage />
              </AdminLayout>
            </Suspense>
          </ProtectedRoute>
        ),
      },
      {
        path: "legal",
        element: (
          <ProtectedRoute requiredRole={ROLE_SUPERADMIN}>
            <Suspense fallback={<AdminPageSkeleton />}>
              <AdminLayout>
                <LegalPagesPage />
              </AdminLayout>
            </Suspense>
          </ProtectedRoute>
        ),
      },
      {
        path: "static-pages",
        element: (
          <ProtectedRoute requiredRole={ROLE_SUPERADMIN}>
            <Suspense fallback={<AdminPageSkeleton />}>
              <AdminLayout>
                <StaticPagesPage />
              </AdminLayout>
            </Suspense>
          </ProtectedRoute>
        ),
      },
      {
        path: "galleries",
        element: (
          <ProtectedRoute requiredRole="editor">
            <Suspense fallback={<AdminPageSkeleton />}>
              <AdminLayout>
                <GalleriesPage />
              </AdminLayout>
            </Suspense>
          </ProtectedRoute>
        ),
      },
      {
        path: "products",
        element: (
          <ProtectedRoute requiredRole="editor">
            <Suspense fallback={<AdminPageSkeleton />}>
              <AdminLayout>
                <ProductsAdminPage />
              </AdminLayout>
            </Suspense>
          </ProtectedRoute>
        ),
      },
      {
        path: "sites",
        element: HAS_MULTIPLE_SITES ? (
          <ProtectedRoute requiredRole={ROLE_SUPERADMIN}>
            <Suspense fallback={<AdminPageSkeleton />}>
              <AdminLayout>
                <SitesPage />
              </AdminLayout>
            </Suspense>
          </ProtectedRoute>
        ) : (
          <NotFoundPage />
        ),
      },
      {
        path: "sites/:id/edit",
        element: HAS_MULTIPLE_SITES ? (
          <ProtectedRoute requiredRole={ROLE_SUPERADMIN}>
            <Suspense fallback={<AdminPageSkeleton />}>
              <AdminLayout>
                <SiteEditPage />
              </AdminLayout>
            </Suspense>
          </ProtectedRoute>
        ) : (
          <NotFoundPage />
        ),
      },
      // Additive aliases: UI says Régió / Region; Prisma model stays Site
      { path: "regions", element: <RedirectRegionsToSites /> },
      { path: "regions/:id/edit", element: <RedirectRegionsToSites /> },
      {
        path: "collections",
        element: (
          <ProtectedRoute requiredRole={ROLE_SUPERADMIN}>
            <Suspense fallback={<AdminPageSkeleton />}>
              <AdminLayout>
                <CollectionsPage />
              </AdminLayout>
            </Suspense>
          </ProtectedRoute>
        ),
      },
      {
        path: "collections/:id/edit",
        element: (
          <ProtectedRoute requiredRole={ROLE_SUPERADMIN}>
            <Suspense fallback={<AdminPageSkeleton />}>
              <AdminLayout>
                <CollectionEditPage />
              </AdminLayout>
            </Suspense>
          </ProtectedRoute>
        ),
      },
      {
        path: "collections/new",
        element: (
          <ProtectedRoute requiredRole={ROLE_SUPERADMIN}>
            <Suspense fallback={<AdminPageSkeleton />}>
              <AdminLayout>
                <CollectionEditPage />
              </AdminLayout>
            </Suspense>
          </ProtectedRoute>
        ),
      },
      {
        path: "analytics",
        element: (
          <ProtectedRoute requiredRole={ROLE_SUPERADMIN}>
            <Suspense fallback={<AdminPageSkeleton />}>
              <AdminLayout>
                <GlobalAnalyticsPage />
              </AdminLayout>
            </Suspense>
          </ProtectedRoute>
        ),
      },
      {
        path: "analytics/site",
        element: (
          <ProtectedRoute requiredRole="editor" considerSiteRole={true}>
            <Suspense fallback={<AdminPageSkeleton />}>
              <AdminLayout>
                <SiteAnalyticsPage />
              </AdminLayout>
            </Suspense>
          </ProtectedRoute>
        ),
      },
      { path: "analytics/region", element: <RedirectRegionAnalytics /> },
      {
        path: "subscription-overview",
        element: HAS_MULTIPLE_SITES ? (
          <ProtectedRoute requiredRole={ROLE_SUPERADMIN}>
            <Suspense fallback={<AdminPageSkeleton />}>
              <AdminLayout>
                <SubscriptionOverviewPage />
              </AdminLayout>
            </Suspense>
          </ProtectedRoute>
        ) : (
          <NotFoundPage />
        ),
      },
      {
        path: "subscriptions",
        element: (
          <ProtectedRoute requiredRole={ROLE_SUPERADMIN}>
            <Suspense fallback={<AdminPageSkeleton />}>
              <AdminLayout>
                <SubscriptionsDashboardPage />
              </AdminLayout>
            </Suspense>
          </ProtectedRoute>
        ),
      },
      {
        path: "signup-signals",
        element: (
          <ProtectedRoute requiredRole={ROLE_SUPERADMIN}>
            <Suspense fallback={<AdminPageSkeleton />}>
              <AdminLayout>
                <SignupSignalsPage />
              </AdminLayout>
            </Suspense>
          </ProtectedRoute>
        ),
      },
      {
        path: "quote-requests",
        element: (
          <ProtectedRoute requiredRole={ROLE_SUPERADMIN}>
            <Suspense fallback={<AdminPageSkeleton />}>
              <AdminLayout>
                <QuoteRequestsPage />
              </AdminLayout>
            </Suspense>
          </ProtectedRoute>
        ),
      },
      {
        path: "countries",
        element: (
          <ProtectedRoute requiredRole={ROLE_SUPERADMIN}>
            <Suspense fallback={<AdminPageSkeleton />}>
              <AdminLayout>
                <CountriesPage />
              </AdminLayout>
            </Suspense>
          </ProtectedRoute>
        ),
      },
      {
        path: "domains",
        element: (
          <ProtectedRoute requiredRole={ROLE_SUPERADMIN}>
            <Suspense fallback={<AdminPageSkeleton />}>
              <AdminLayout>
                <DomainsPage />
              </AdminLayout>
            </Suspense>
          </ProtectedRoute>
        ),
      },
      {
        // Legacy global Site Instances → Régió edit Instances tab
        path: "site-instances",
        element: (
          <ProtectedRoute requiredRole={ROLE_SUPERADMIN}>
            <RedirectSiteInstancesToRegion />
          </ProtectedRoute>
        ),
      },
      {
        path: "site-memberships",
        element: (
          <ProtectedRoute requiredRole={ROLE_SUPERADMIN}>
            <Suspense fallback={<AdminPageSkeleton />}>
              <AdminLayout>
                <SiteMembershipsPage />
              </AdminLayout>
            </Suspense>
          </ProtectedRoute>
        ),
      },
      {
        path: "place-memberships",
        element: (
          <ProtectedRoute requiredRole={ROLE_ADMIN} considerSiteRole={true} scopeGate="regionAdmin">
            <Suspense fallback={<AdminPageSkeleton />}>
              <AdminLayout>
                <PlaceMembershipsPage />
              </AdminLayout>
            </Suspense>
          </ProtectedRoute>
        ),
      },
      {
        path: "platform-settings",
        element: (
          <ProtectedRoute requiredRole={ROLE_SUPERADMIN}>
            <Suspense fallback={<AdminPageSkeleton />}>
              <AdminLayout>
                <AppSettingsPage />
              </AdminLayout>
            </Suspense>
          </ProtectedRoute>
        ),
      },
      {
        path: "i18n",
        element: (
          <ProtectedRoute requiredRole={ROLE_SUPERADMIN}>
            <Suspense fallback={<AdminPageSkeleton />}>
              <AdminLayout>
                <I18nAdminPage />
              </AdminLayout>
            </Suspense>
          </ProtectedRoute>
        ),
      },
      {
        path: "ui-copy",
        element: (
          <ProtectedRoute requiredRole={ROLE_SUPERADMIN}>
            <Suspense fallback={<AdminPageSkeleton />}>
              <AdminLayout>
                <UiCopyPage />
              </AdminLayout>
            </Suspense>
          </ProtectedRoute>
        ),
      },
      {
        path: "platform-guides",
        element: (
          <ProtectedRoute requiredRole={ROLE_SUPERADMIN}>
            <Suspense fallback={<AdminPageSkeleton />}>
              <AdminLayout>
                <PlatformGuidesPage />
              </AdminLayout>
            </Suspense>
          </ProtectedRoute>
        ),
      },
      {
        path: "platform-guides/:id",
        element: (
          <ProtectedRoute requiredRole={ROLE_SUPERADMIN}>
            <Suspense fallback={<AdminPageSkeleton />}>
              <AdminLayout>
                <PlatformGuidesPage />
              </AdminLayout>
            </Suspense>
          </ProtectedRoute>
        ),
      },
      {
        path: "events",
        element: (
          <ProtectedRoute requiredRole="viewer" scopeGate="events">
            <Suspense fallback={<AdminPageSkeleton />}>
              <AdminLayout>
                <EventsPage />
              </AdminLayout>
            </Suspense>
          </ProtectedRoute>
        ),
      },
      {
        path: "event-log",
        element: (
          <ProtectedRoute requiredRole="viewer" scopeGate="places">
            <Suspense fallback={<AdminPageSkeleton />}>
              <AdminLayout>
                <EventLogPage />
              </AdminLayout>
            </Suspense>
          </ProtectedRoute>
        ),
      },
      {
        path: "site-status",
        element: (
          <ProtectedRoute requiredRole={ROLE_SUPERADMIN}>
            <Suspense fallback={<AdminPageSkeleton />}>
              <AdminLayout>
                <SiteStatusPage />
              </AdminLayout>
            </Suspense>
          </ProtectedRoute>
        ),
      },
    ],
  },

  // Public site routes — under-development gate (admin routes above stay open)
  {
    element: <UnderConstructionGate />,
    children: [
      { path: "/", element: <RootRedirect /> },
      ...createPublicRoutes(),
      { path: "*", element: <NotFoundPage /> },
    ],
  },
    ],
  },
]);
