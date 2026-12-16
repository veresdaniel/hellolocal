// src/components/FloatingHeader.tsx
import { useState, useEffect, useLayoutEffect, useRef, useContext, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { buildUrl, platformLandingHref } from "../app/urls";
import {
  isMapViewSegment,
  isOverviewPathSegment,
  isReservedPublicSegment,
  legalSegment,
  mapViewSegment,
  pathnameHasLegal,
  townEntityPath,
  townSlugFromPath,
} from "../app/entityPaths";
import { isGuidePathSegment } from "../app/guidePaths";
import { useRouteCtx } from "../app/useRouteCtx";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { usePlatformSettingsContextOptional } from "../context/PlatformSettingsContext";
import { adminLocaleReady, loadAdminLocale } from "../i18n/loadAdminLocale";
import { LanguageSelector } from "./LanguageSelector";
import { AuthContext } from "../contexts/AuthContext";
import { useAdminSite } from "../contexts/useAdminSite";
import { activateFreeSite } from "../api/sites.api";
import { getCurrentUser } from "../api/admin.api";
import { useToast } from "../contexts/ToastContext";
import { DEFAULT_LANG, DEFAULT_SITE_SLUG } from "../app/config";
import { ROLE_SUPERADMIN } from "../types/enums";
import { useViewStore } from "../stores/useViewStore";
import { useHostScope } from "../app/hostScope";
import { openSiteExplore } from "../utils/siteLanding";
import { BREAKPOINTS } from "../utils/viewport";
import { USER_KEY } from "../constants/authStorage";
import { rememberAuthReturn } from "../auth/visitorAuth";
import { useViewHeading } from "../app/viewTitle";
import { HeaderCrumb } from "./HeaderCrumb";
import { openCookieConsentSettings } from "../lib/cookieConsent";
import { trackGtmAuthClick, trackGtmSelectContent } from "../lib/gtmEvents";

interface FloatingHeaderProps {
  onMapViewClick?: () => void;
  editUrl?: string; // Admin edit URL for current page (e.g., "/hu/admin/places/123")
  showEditButton?: boolean; // Whether to show edit button (based on permissions)
  hideMapViewButton?: boolean; // Whether to hide the map view button
  landingMode?: boolean; // Opening page: keep the map action available
  visitorAuth?: boolean; // Region, place, event, curator list: public sign-in
  /** Map view of this settlement keeps its name in the URL. */
  mapTownSlug?: string | null;
  /** Short curator URLs (`/hu/templomok-szegeden`) are not `/collections/` and not host-scoped. */
  collectionPage?: boolean;
}

export function FloatingHeader({
  onMapViewClick,
  editUrl,
  showEditButton = false,
  hideMapViewButton = false,
  collectionPage = false,
  landingMode = false,
  visitorAuth = false,
  mapTownSlug = null,
}: FloatingHeaderProps = {}) {
  const { t, i18n } = useTranslation();
  const { lang, siteKey, siteKeyParam } = useRouteCtx();
  const location = useLocation();
  const navigate = useNavigate();
  const authContext = useContext(AuthContext);
  const user = authContext?.user ?? null;
  const [adminCopyReady, setAdminCopyReady] = useState(() => adminLocaleReady(i18n.language));
  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    void loadAdminLocale(i18n.language).then(() => {
      if (!cancelled) setAdminCopyReady(adminLocaleReady(i18n.language));
    });
    return () => {
      cancelled = true;
    };
  }, [user, i18n.language]);
  const isLoading = authContext?.isLoading ?? false;
  const { reloadSites } = useAdminSite();
  const { showToast } = useToast();
  const [isVisible, setIsVisible] = useState(true);
  const [scrollReady, setScrollReady] = useState(false);
  const lastScrollYRef = useRef(0);
  const scrollHideArmedRef = useRef(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  // Sync width before paint so PWA/mobile never flashes desktop chrome (or no hamburger).
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth < BREAKPOINTS.tablet : false
  );
  const [showActivationModal, setShowActivationModal] = useState(false);
  const [isActivating, setIsActivating] = useState(false);

  // Get showMap state from store to check if we're actually on map view (not just on home page)
  const { showMap } = useViewStore();
  const hostScope = useHostScope();
  const isLangLanding =
    location.pathname === `/${lang}` || location.pathname === `/${lang}/`;
  // Apex `/` and /:lang are the sales overview on a platform host. A region domain uses /:lang for the map/list.
  const onPlatform = hostScope.status === "ready" && hostScope.kind === "platform";
  const isOverview =
    location.pathname === "/" ||
    location.pathname.split("/").some((part) => isOverviewPathSegment(part)) ||
    (isLangLanding && onPlatform);
  const onGuide = location.pathname.split("/").some((part) => isGuidePathSegment(part));
  const brandHref = onGuide
    ? platformLandingHref(lang)
    : buildUrl({ lang, siteKey: siteKey || undefined, path: "" });
  const scrollToDemo = () => {
    setIsMobileMenuOpen(false);
    window.requestAnimationFrame(() => {
      const node = document.getElementById("demo-request");
      if (node) {
        node.scrollIntoView({ behavior: "smooth", block: "start" });
        return;
      }
      window.dispatchEvent(new CustomEvent("overview:reveal-demo"));
    });
  };
  const homePath = buildUrl({ lang, siteKey: siteKey || DEFAULT_SITE_SLUG, path: "" });
  const isOnSiteHome =
    location.pathname === homePath || location.pathname === `${homePath}/`;
  // List discovery: site name belongs in the page H1 ("Szeged - látnivalók és programok"), not as a left nav label.
  const isListDiscover = isOnSiteHome && !showMap && !landingMode && !isOverview && onPlatform;
  // Short curator URLs resolve platform.kind=collection under `/:lang/:siteKey`.
  // Read the cache so map↔list keeps `?view=map` even before collectionPage is set.
  const cachedPlatform = useQueryClient().getQueryData<{ kind?: string }>([
    "platformSettings",
    lang,
    siteKeyParam || siteKey,
  ]);
  const isCollectionPage =
    collectionPage ||
    location.pathname.includes("/collections/") ||
    (hostScope.status === "ready" && hostScope.kind === "collection") ||
    cachedPlatform?.kind === "collection";
  const headerBrand =
    isListDiscover || isCollectionPage
      ? t("common.siteName", { defaultValue: "HelloLocal" }) || "HelloLocal"
      : "";
  const collectionOnMap = isCollectionPage && new URLSearchParams(location.search).get("view") === "map";
  // Label follows the URL only. A saved map preference made short curator
  // URLs paint "Lista nézet" and then jump to "Térkép nézet".
  const pathTail = location.pathname.split("/").filter(Boolean).at(-1);
  const isOnMapView = isCollectionPage ? collectionOnMap : isMapViewSegment(pathTail);

  /** Always land on this region's (or town's) map/list URL — never the marketing `/{lang}`. */
  const openExplore = (mode: "map" | "list") => {
    setIsMobileMenuOpen(false);
    // Curator pages keep their own path; only toggle `?view=map` so pins stay collection-scoped.
    if (isCollectionPage) {
      const next = new URLSearchParams(location.search);
      if (mode === "map") next.set("view", "map");
      else next.delete("view");
      const search = next.toString();
      navigate({ pathname: location.pathname, search: search ? `?${search}` : "" });
      onMapViewClick?.();
      return;
    }
    // Platform paths are `/{lang}/{region}/…`. Prefer the region segment from the URL so a
    // stale/empty route ctx cannot build `/{lang}/terkep` (SiteLayout then sends that to `/{lang}`).
    const parts = location.pathname.split("/").filter(Boolean);
    const afterLang = parts[0] === lang ? parts.slice(1) : parts;
    const regionFromPath = afterLang[0];
    const regionKey =
      regionFromPath &&
      !isReservedPublicSegment(regionFromPath) &&
      !isMapViewSegment(regionFromPath)
        ? regionFromPath
        : siteKeyParam &&
            !isReservedPublicSegment(siteKeyParam) &&
            !isMapViewSegment(siteKeyParam)
          ? siteKeyParam
          : siteKey || DEFAULT_SITE_SLUG;
    const rawTown =
      mapTownSlug?.trim() ||
      townSlugFromPath(location.pathname, hostScope.status === "ready" ? hostScope : undefined) ||
      "";
    // Region slug must never be treated as a town (would yield /{region}/{region}/terkep).
    const townSlug = rawTown && rawTown !== regionKey ? rawTown : "";
    const nextPath = buildUrl({
      lang,
      siteKey: regionKey,
      path: townSlug
        ? townEntityPath(lang, townSlug, mode)
        : mode === "map"
          ? mapViewSegment(lang)
          : "",
    });
    openSiteExplore(mode);
    // Keep category / section / other list filters when flipping map ↔ list.
    const search = location.search || "";
    if (location.pathname !== nextPath && location.pathname !== `${nextPath}/`) {
      navigate({ pathname: nextPath, search });
    } else if (mode === "map") {
      // Already on the map URL (or same path): still force map chrome.
      useViewStore.getState().setShowMap(true);
    }
    onMapViewClick?.();
  };
  const menuButton = (primary: boolean, wide: boolean): CSSProperties => ({
    flex: wide ? 1 : undefined,
    minHeight: wide ? 52 : 44,
    padding: wide ? "12px 16px" : "0 18px",
    border: wide
      ? "1px solid var(--hl-nav-ghost-border, rgba(27, 23, 48, 0.18))"
      : primary
        ? "1px solid var(--hl-nav-primary-bg, #fffdf9)"
        : "1px solid var(--hl-nav-ghost-border, rgba(242, 244, 251, 0.28))",
    borderRadius: wide ? 12 : "var(--hl-radius-control, 999px)",
    background: wide
      ? primary
        ? "var(--hl-nav-wide-primary-bg, #1b1730)"
        : "transparent"
      : primary
        ? "var(--hl-nav-primary-bg, #fffdf9)"
        : "var(--hl-nav-ghost-bg, rgba(242, 244, 251, 0.08))",
    color: wide
      ? primary
        ? "var(--hl-nav-wide-primary-fg, #fffdf9)"
        : "var(--hl-nav-on-drawer, #1b1730)"
      : primary
        ? "var(--hl-nav-primary-fg, #1b1730)"
        : "var(--hl-nav-fg, #f2f4fb)",
    fontWeight: 700,
    fontSize: wide ? 16 : 15,
    letterSpacing: "-0.01em",
    cursor: "pointer",
    fontFamily: "Inter, system-ui, sans-serif",
    textDecoration: "none",
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    whiteSpace: "nowrap",
    boxSizing: "border-box",
    lineHeight: 1,
  });
  const exploreModes = (wide: boolean) => (
    <div
      style={{
        display: "flex",
        gap: 8,
        width: wide ? "100%" : "auto",
      }}
    >
      {(
        [
          ["map", t("public.mapView"), true],
          ["list", t("public.listView"), false],
        ] as const
      ).map(([mode, label, primary]) => (
        <button key={mode} type="button" onClick={() => openExplore(mode)} style={menuButton(primary, wide)}>
          {label}
        </button>
      ))}
    </div>
  );

  // Use site settings from context (loaded once at TenantLayout level)
  // If context is not available (e.g., on TenantsListPage), use undefined
  const platformSettings = usePlatformSettingsContextOptional();

  const { title: siteName, crumbs, pending: headingPending } = useViewHeading();
  const brandBadgeIcon = platformSettings?.placeholders.avatar;
  const showBrandMark =
    !(crumbs && crumbs.length > 0) && (!headingPending || isCollectionPage);
  const [logoError, setLogoError] = useState(false);

  // Detect mobile viewport before paint so overview tools (HU / Menü) match first frame.
  useLayoutEffect(() => {
    const checkMobile = () => {
      setIsMobile(window.innerWidth < BREAKPOINTS.tablet);
    };
    checkMobile();
    window.addEventListener("resize", checkMobile);
    return () => window.removeEventListener("resize", checkMobile);
  }, []);

  // Keep nav locked visible through launch / PWA resume. Scroll-hide only after a grace window
  // so iOS synthetic scroll cannot tuck the bar away for seconds on cold start.
  useEffect(() => {
    lastScrollYRef.current = window.scrollY || 0;
    setIsVisible(true);
    scrollHideArmedRef.current = false;

    const armId = window.setTimeout(() => {
      scrollHideArmedRef.current = true;
      setScrollReady(true);
    }, 2800);

    const show = () => setIsVisible(true);
    const handleScroll = () => {
      const currentScrollY = window.scrollY || 0;
      const last = lastScrollYRef.current;
      const delta = currentScrollY - last;
      lastScrollYRef.current = currentScrollY;

      if (!scrollHideArmedRef.current) {
        setIsVisible(true);
        return;
      }
      if (currentScrollY < 80) {
        setIsVisible(true);
        return;
      }
      // Ignore tiny iOS rubber-band / chrome-resize jitter.
      if (Math.abs(delta) < 8) return;
      if (delta > 0) setIsVisible(false);
      else setIsVisible(true);
    };

    const onVisibility = () => {
      if (document.visibilityState === "visible") show();
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    window.addEventListener("pageshow", show);
    window.addEventListener("focus", show);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearTimeout(armId);
      window.removeEventListener("scroll", handleScroll);
      window.removeEventListener("pageshow", show);
      window.removeEventListener("focus", show);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  // Close mobile menu when clicking outside
  useEffect(() => {
    if (!isMobileMenuOpen) return;

    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (!target.closest("[data-mobile-menu]") && !target.closest("[data-mobile-menu-button]")) {
        setIsMobileMenuOpen(false);
      }
    };

    document.addEventListener("click", handleClickOutside);
    return () => document.removeEventListener("click", handleClickOutside);
  }, [isMobileMenuOpen]);

  // Prevent body scroll when mobile menu is open
  useEffect(() => {
    if (isMobile && isMobileMenuOpen) {
      const originalStyle = window.getComputedStyle(document.body).overflow;
      document.body.style.overflow = "hidden";
      return () => {
        document.body.style.overflow = originalStyle;
      };
    }
  }, [isMobile, isMobileMenuOpen]);

  // Check if user is a visitor (activeSiteId === null)
  // Superadmin is never a visitor - they have access to everything
  const isSuperadmin = user?.role === ROLE_SUPERADMIN;
  const isVisitor =
    user && !isSuperadmin && (user.activeSiteId === null || user.activeSiteId === undefined);
  const hasActiveSite =
    user && (isSuperadmin || (user.activeSiteId !== null && user.activeSiteId !== undefined));
  // Show auth buttons on all non-map view pages
  // FloatingHeader only appears on non-map view pages, so we should always show buttons here
  // The onMapViewClick prop indicates we're on a list view page (definitely show buttons)
  // If onMapViewClick is undefined, we're still on a non-map page (like detail pages), so show buttons
  const showAuthButtons = true; // Logged-in chrome on content pages
  const reserveVisitorLinks = visitorAuth && !isOverview && isLoading && !user;
  const showVisitorLinks = visitorAuth && !isOverview && !user && !isLoading;

  const handleActivateFree = async () => {
    try {
      setIsActivating(true);
      // Pass the current siteKey so the backend knows which site to assign
      // Only pass siteKey if it's actually in the URL (not the default fallback)
      const effectiveSiteKey = siteKeyParam || undefined;
      const result = await activateFreeSite(lang, effectiveSiteKey);
      showToast(t("public.activateFree.success"), "success");

      // Fetch fresh user data from API to get updated activeSiteId
      try {
        const freshUser = await getCurrentUser();
        // Backend now returns siteIds directly, but also has sites array
        // Use siteIds if available, otherwise extract from sites array
        const siteIds =
          (freshUser as any).siteIds ||
          freshUser.sites?.map((s: { siteId: string }) => s.siteId) ||
          [];
        const userData = {
          ...freshUser,
          siteIds,
          role: freshUser.role.toLowerCase() as "superadmin" | "admin" | "editor" | "viewer",
        };
        // Update localStorage with fresh user data
        localStorage.setItem(USER_KEY, JSON.stringify(userData));

        // Trigger AuthContext refresh to update UI
        if (authContext && authContext.refreshUser) {
          await authContext.refreshUser();
          // Wait a bit for AuthContext to update, then reload sites in AdminSiteContext
          // This ensures the user object with updated siteIds is available
          setTimeout(() => {
            reloadSites();
          }, 200);
        } else {
          // If refreshUser is not available, still try to reload sites
          reloadSites();
        }
      } catch (refreshError) {
        console.error("Failed to refresh user data after activation:", refreshError);
        // Still try to refresh from context even if API call fails
        if (authContext && authContext.refreshUser) {
          await authContext.refreshUser();
        }
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : t("public.activateFree.error"), "error");
    } finally {
      setIsActivating(false);
      setShowActivationModal(false);
    }
  };

  // Always show header - works on all pages including TenantsListPage

  return (
    <>
      {/* Modal animations */}
      <style>{`
        @keyframes fadeIn {
          from {
            opacity: 0;
          }
          to {
            opacity: 1;
          }
        }
        
        @keyframes modalSlideIn {
          from {
            opacity: 0;
            transform: translateY(-20px) scale(0.95);
          }
          to {
            opacity: 1;
            transform: translateY(0) scale(1);
          }
        }
      `}</style>
      <header
        className="hl-floating-header"
        data-hidden={isVisible ? "false" : "true"}
        data-ready={scrollReady ? "true" : "false"}
        style={{
          zIndex: isMobileMenuOpen ? 10001 : 1000,
          color: "#fffdf9",
        }}
      >
        <div
          className="hl-floating-header__inner"
          style={{
            // Match SSR shell: 16/8 mobile, 24 desktop — no extra brand inset.
            paddingLeft: isMobile ? 16 : 24,
            paddingRight: isMobile ? 8 : 24,
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 16,
              flexShrink: 1,
              minWidth: 0,
              boxSizing: "border-box",
            }}
          >
            {showBrandMark ? (
              <Link
                className="hl-floating-header__brand"
                to={brandHref}
                aria-label={
                  headerBrand ||
                  siteName ||
                  t("common.siteName", { defaultValue: "HelloLocal" }) ||
                  "HelloLocal"
                }
                style={{
                  textDecoration: "none",
                  color: "#fffdf9",
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  // 18px matches SSR / index.html first paint (was 20 → brand jump).
                  fontSize: 18,
                  fontWeight: 700,
                  letterSpacing: "-0.02em",
                  fontFamily:
                    "'Poppins', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                  lineHeight: 1,
                  margin: 0,
                  padding: 0,
                  flexShrink: 0,
                }}
              >
                {brandBadgeIcon && !logoError && (
                  <img
                    src={brandBadgeIcon}
                    alt=""
                    style={{
                      height: 32,
                      width: "auto",
                      objectFit: "contain",
                      borderRadius: 4,
                      display: "block",
                      verticalAlign: "middle",
                      flexShrink: 0,
                    }}
                    onError={(e) => {
                      console.warn("[FloatingHeader] Failed to load brandBadgeIcon:", brandBadgeIcon);
                      setLogoError(true);
                      e.currentTarget.style.display = "none";
                    }}
                    onLoad={() => {
                      setLogoError(false);
                    }}
                  />
                )}
                {/* On list discovery the site name lives in the page title; keep logo or product brand only. */}
                {(!isListDiscover || !brandBadgeIcon || logoError) && (
                  <span
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      lineHeight: 1,
                      maxWidth: isMobile ? "min(58vw, 220px)" : "min(42vw, 560px)",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    <span
                      style={{
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {headerBrand ||
                        siteName ||
                        t("common.siteName", { defaultValue: "HelloLocal" }) ||
                        "HelloLocal"}
                    </span>
                  </span>
                )}
              </Link>
            ) : null}
            {crumbs && crumbs.length > 0 ? <HeaderCrumb crumbs={crumbs} /> : null}
          </div>

          {/* Desktop Navigation */}
          <nav
            style={{
              display: isMobile ? "none" : "flex",
              gap: "clamp(8px, 1.5vw, 16px)",
              alignItems: "center",
              flexShrink: 0,
              paddingRight: isMobile ? 16 : 24,
              boxSizing: "border-box",
              flexWrap: "wrap",
              justifyContent: "flex-end",
              maxWidth: "100%",
              alignSelf: "center",
            }}
          >
            {(isOverview || showVisitorLinks || reserveVisitorLinks) && (
              <div
                style={{
                  display: "flex",
                  gap: 8,
                  alignItems: "center",
                  visibility: reserveVisitorLinks ? "hidden" : "visible",
                }}
                aria-hidden={reserveVisitorLinks || undefined}
              >
                {isOverview && (
                  <button
                    type="button"
                    className="hl-pill hl-pill--sm hl-pill--outline"
                    onClick={scrollToDemo}
                  >
                    {t("public.overview.demo.submit")}
                  </button>
                )}
                {(showVisitorLinks || reserveVisitorLinks) && (
                  <>
                    <Link
                      to={buildUrl({ lang, path: "login" })}
                      onClick={rememberAuthReturn}
                      style={menuButton(false, false)}
                    >
                      {t("public.visitorAuth.login")}
                    </Link>
                    <Link
                      to={buildUrl({ lang, path: "register" })}
                      onClick={rememberAuthReturn}
                      style={menuButton(true, false)}
                    >
                      {t("public.visitorAuth.register")}
                    </Link>
                  </>
                )}
              </div>
            )}
            {(showVisitorLinks || reserveVisitorLinks) && (
              <div
                style={{
                  width: 1,
                  height: 24,
                  background: "var(--hl-nav-divider, rgba(242, 244, 251, 0.18))",
                  visibility: reserveVisitorLinks ? "hidden" : "visible",
                }}
              />
            )}

            {/* Logged in: User info and action buttons */}
            {!isOverview && user && showAuthButtons && (
              <>
                {/* Edit button - shown if user has edit permissions for current page */}
                {showEditButton && editUrl && (
                  <>
                    <button
                      onClick={() => navigate(editUrl)}
                      style={{
                        padding: "6px 10px",
                        background: "rgba(196, 92, 38, 0.1)",
                        border: "1px solid rgba(196, 92, 38, 0.3)",
                        borderRadius: 6,
                        cursor: "pointer",
                        fontSize: "clamp(12px, 2.5vw, 16px)",
                        fontFamily:
                          "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                        transition: "all 0.2s ease",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        color: "#c45c26",
                        fontWeight: 600,
                        height: "clamp(36px, 4vw, 40px)",
                        boxSizing: "border-box",
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.background = "rgba(196, 92, 38, 0.2)";
                        e.currentTarget.style.borderColor = "rgba(196, 92, 38, 0.5)";
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.background = "rgba(196, 92, 38, 0.1)";
                        e.currentTarget.style.borderColor = "rgba(196, 92, 38, 0.3)";
                      }}
                      title={t("admin.edit") || "Szerkesztés"}
                    >
                      ✏️
                    </button>
                    {/* Vertical separator */}
                    <div
                      style={{
                        width: 1,
                        height: 24,
                        background: "var(--hl-nav-divider, rgba(242, 244, 251, 0.18))",
                      }}
                    />
                  </>
                )}
                {/* Visitor - Switch to free plan */}
                {isVisitor && !visitorAuth && (
                  <>
                    <button
                      onClick={() => setShowActivationModal(true)}
                      style={{
                        background: "var(--hl-nav-drawer-bg, #fffdf9)",
                        border: "none",
                        borderRadius: 8,
                        color: "var(--hl-nav-on-drawer, #1b1730)",
                        fontSize: "clamp(12px, 2.5vw, 16px)",
                        fontWeight: 600,
                        fontFamily:
                          "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                        cursor: "pointer",
                        padding: "clamp(8px, 1.5vw, 10px) clamp(16px, 2.5vw, 20px)",
                        transition: "all 0.2s",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: "clamp(4px, 1vw, 8px)",
                        height: "clamp(36px, 4vw, 40px)",
                        lineHeight: 1,
                        boxSizing: "border-box",
                        boxShadow: "0 4px 12px rgba(0, 0, 0, 0.22)",
                        whiteSpace: "nowrap",
                        flexShrink: 0,
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.transform = "translateY(-2px)";
                        e.currentTarget.style.boxShadow = "0 6px 16px rgba(0, 0, 0, 0.3)";
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.transform = "translateY(0)";
                        e.currentTarget.style.boxShadow = "0 4px 12px rgba(0, 0, 0, 0.22)";
                      }}
                    >
                      ✨ {t("public.activateFree.cta")}
                    </button>
                    {/* Vertical separator */}
                    <div
                      style={{
                        width: 1,
                        height: 24,
                        background: "var(--hl-nav-divider, rgba(242, 244, 251, 0.18))",
                      }}
                    />
                  </>
                )}
                {/* Has active site - Dashboard button */}
                {hasActiveSite && (
                  <>
                    <Link
                      to={buildUrl({ lang, path: "admin" })}
                      style={{
                        textDecoration: "none",
                        background: "var(--hl-nav-drawer-bg, #fffdf9)",
                        color: "var(--hl-nav-on-drawer, #1b1730)",
                        fontSize: "clamp(12px, 2.5vw, 16px)",
                        fontWeight: 600,
                        fontFamily:
                          "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                        padding: "clamp(8px, 1.5vw, 10px) clamp(16px, 2.5vw, 20px)",
                        borderRadius: 8,
                        transition: "all 0.2s",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: "clamp(4px, 1vw, 8px)",
                        height: "clamp(36px, 4vw, 40px)",
                        boxShadow: "0 4px 12px rgba(0, 0, 0, 0.22)",
                        whiteSpace: "nowrap",
                        flexShrink: 0,
                        boxSizing: "border-box",
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.transform = "translateY(-2px)";
                        e.currentTarget.style.boxShadow = "0 6px 16px rgba(0, 0, 0, 0.3)";
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.transform = "translateY(0)";
                        e.currentTarget.style.boxShadow = "0 4px 12px rgba(0, 0, 0, 0.22)";
                      }}
                    >
                      📊 {t("admin.dashboard", {
                        defaultValue:
                          lang === "en" ? "Dashboard" : lang === "de" ? "Dashboard" : "Irányítópult",
                      })}
                    </Link>
                    {/* Vertical separator */}
                    <div
                      style={{
                        width: 1,
                        height: 24,
                        background: "var(--hl-nav-divider, rgba(242, 244, 251, 0.18))",
                      }}
                    />
                  </>
                )}
              </>
            )}

            {/* Áttekintés only on the portfolio opener — not in region/place chrome. */}
            {/* Map ↔ list toggle (collection uses ?view=map; region/town uses path + store). */}
            {!(hideMapViewButton && !isCollectionPage) &&
              !isOverview &&
              !location.pathname.includes("/admin") && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      trackGtmSelectContent(isOnMapView ? "list_view" : "map_view");
                      openExplore(isOnMapView ? "list" : "map");
                    }}
                    style={{
                      background: "var(--hl-nav-ghost-bg, rgba(242, 244, 251, 0.08))",
                      border: "1px solid var(--hl-nav-ghost-border, rgba(242, 244, 251, 0.28))",
                      borderRadius: 999,
                      color: "var(--hl-nav-fg, #f2f4fb)",
                      fontSize: "clamp(12px, 2.5vw, 16px)",
                      fontWeight: 600,
                      height: "clamp(36px, 4vw, 40px)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      boxSizing: "border-box",
                      fontFamily:
                        "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                      cursor: "pointer",
                      padding: "8px 16px",
                      transition: "all 0.2s",
                      gap: 6,
                      lineHeight: 1,
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.background = "rgba(242, 244, 251, 0.16)";
                      e.currentTarget.style.borderColor = "rgba(242, 244, 251, 0.42)";
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.background = "rgba(242, 244, 251, 0.08)";
                      e.currentTarget.style.borderColor = "rgba(242, 244, 251, 0.28)";
                    }}
                  >
                    {isOnMapView ? t("public.listView") : `📍 ${t("public.mapView")}`}
                  </button>
                  {/* Vertical separator */}
                  <div
                    style={{
                      width: 1,
                      height: 24,
                      background: "var(--hl-nav-divider, rgba(242, 244, 251, 0.18))",
                    }}
                  />
                </>
              )}
            {/* Language selector on list view */}
            <div className="hl-floating-header__lang">
              <LanguageSelector />
              <style>{`
                /* Match Áttekintés / Térkép ghost controls — same height + border, no black frame */
                .hl-floating-header__lang .hl-lang-switch__trigger {
                  box-sizing: border-box !important;
                  display: inline-flex !important;
                  align-items: center !important;
                  gap: 6px !important;
                  min-height: clamp(36px, 4vw, 40px) !important;
                  height: clamp(36px, 4vw, 40px) !important;
                  padding: 0 16px !important;
                  border: 1px solid var(--hl-nav-ghost-border, rgba(242, 244, 251, 0.28)) !important;
                  border-radius: 999px !important;
                  font-size: clamp(12px, 2.5vw, 16px) !important;
                  font-weight: 600 !important;
                  letter-spacing: normal !important;
                  line-height: 1 !important;
                  color: var(--hl-nav-fg, #f2f4fb) !important;
                  background: var(--hl-nav-ghost-bg, rgba(242, 244, 251, 0.08)) !important;
                }
                .hl-floating-header__lang .hl-lang-switch__trigger:hover {
                  color: var(--hl-nav-fg, #f2f4fb) !important;
                  border-color: rgba(242, 244, 251, 0.42) !important;
                  background: rgba(242, 244, 251, 0.16) !important;
                }
                .hl-floating-header__lang .hl-lang-switch__trigger svg {
                  margin-right: 0 !important;
                  width: 12px;
                  height: 12px;
                }
              `}</style>
            </div>

            {/* Username + logout — far right, after primary nav */}
            {!isOverview && user && showAuthButtons && (
              <>
                <div
                  style={{
                    width: 1,
                    height: 24,
                    background: "var(--hl-nav-divider, rgba(242, 244, 251, 0.18))",
                  }}
                />
                <span
                  style={{
                    fontSize: "clamp(12px, 2.5vw, 16px)",
                    fontWeight: 500,
                    color: "var(--hl-nav-fg, #f2f4fb)",
                    fontFamily:
                      "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                    maxWidth: "clamp(80px, 15vw, 200px)",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                    flexShrink: 1,
                    display: "flex",
                    alignItems: "center",
                    lineHeight: 1,
                  }}
                  title={user.username || user.email || t("admin.user") || ""}
                >
                  {user.username || user.email || t("admin.user") || "User"}
                </span>
                <div
                  style={{
                    width: 1,
                    height: 24,
                    background: "var(--hl-nav-divider, rgba(242, 244, 251, 0.18))",
                  }}
                />
                <button
                  onClick={async () => {
                    if (authContext) {
                      await authContext.logout(true);
                    }
                  }}
                  style={{
                    background: "transparent",
                    border: "1px solid var(--hl-nav-ghost-border, rgba(242, 244, 251, 0.28))",
                    borderRadius: 999,
                    color: "var(--hl-nav-fg, #f2f4fb)",
                    fontSize: "clamp(12px, 2.5vw, 16px)",
                    fontWeight: 500,
                    fontFamily:
                      "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                    cursor: "pointer",
                    padding: "clamp(8px, 1.5vw, 10px) clamp(16px, 2.5vw, 20px)",
                    transition: "all 0.2s",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: "clamp(4px, 1vw, 8px)",
                    height: "clamp(36px, 4vw, 40px)",
                    boxShadow: "none",
                    whiteSpace: "nowrap",
                    flexShrink: 0,
                    boxSizing: "border-box",
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.transform = "translateY(-2px)";
                    e.currentTarget.style.background = "#fffdf9";
                    e.currentTarget.style.color = "#1b1730";
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.transform = "translateY(0)";
                    e.currentTarget.style.background = "transparent";
                    e.currentTarget.style.color = "#f2f4fb";
                  }}
                >
                  🚪 {t("admin.logout")}
                </button>
              </>
            )}
          </nav>

          {/* Platform overview in the browser: iOS already owns the top-right menu.
              Show language and sign-in instead of a second hamburger. */}
          {isMobile && isOverview ? (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 2,
                marginRight: 10,
                flexShrink: 0,
              }}
            >
              <div className="hl-floating-header__lang" style={{ flex: "0 0 auto", width: "auto" }}>
                <LanguageSelector />
              </div>
              {user && showAuthButtons && hasActiveSite && !isLoading && adminCopyReady ? (
                <Link
                  to={buildUrl({ lang, path: "admin" })}
                  className="hl-floating-header__tool"
                  style={{
                    color: "var(--hl-nav-fg, #f2f4fb)",
                    fontSize: 15,
                    fontWeight: 700,
                    textDecoration: "none",
                    padding: "10px 8px",
                    minHeight: 44,
                    display: "inline-flex",
                    alignItems: "center",
                    whiteSpace: "nowrap",
                    flexShrink: 0,
                  }}
                >
                  {t("admin.dashboard", {
                    defaultValue:
                      lang === "en" ? "Dashboard" : lang === "de" ? "Dashboard" : "Irányítópult",
                  })}
                </Link>
              ) : (
                // SSR chrome is logged-out Belépés. Keep that label until auth + admin
                // locale settle — avoids Belépés → "admin.dashboard" → Irányítópult.
                <Link
                  to={`/${lang}/admin/login`}
                  className="hl-floating-header__tool"
                  style={{
                    color: "var(--hl-nav-fg, #f2f4fb)",
                    fontSize: 15,
                    fontWeight: 700,
                    textDecoration: "none",
                    padding: "10px 8px",
                    minHeight: 44,
                    display: "inline-flex",
                    alignItems: "center",
                    whiteSpace: "nowrap",
                    flexShrink: 0,
                  }}
                >
                  {t("public.visitorAuth.login", {
                    defaultValue: lang === "en" ? "Log in" : lang === "de" ? "Anmelden" : "Belépés",
                  })}
                </Link>
              )}
              <button
                type="button"
                data-mobile-menu-button
                onClick={(e) => {
                  e.stopPropagation();
                  setIsMobileMenuOpen(!isMobileMenuOpen);
                }}
                aria-expanded={isMobileMenuOpen}
                aria-label={t("public.menu")}
                style={{
                  background: "none",
                  border: "none",
                  color: "var(--hl-nav-fg, #f2f4fb)",
                  fontSize: 15,
                  fontWeight: 700,
                  fontFamily: "inherit",
                  cursor: "pointer",
                  padding: "10px 8px",
                  minHeight: 44,
                  display: "inline-flex",
                  alignItems: "center",
                  flexShrink: 0,
                }}
              >
                {t("public.menu")}
              </button>
            </div>
          ) : isMobile ? (
            <button
              data-mobile-menu-button
              onClick={(e) => {
                e.stopPropagation();
                setIsMobileMenuOpen(!isMobileMenuOpen);
              }}
              style={{
                background: "none",
                border: "none",
                cursor: "pointer",
                padding: 10,
                minWidth: 44,
                minHeight: 44,
                display: "flex",
                flexDirection: "column",
                gap: 4,
                alignItems: "center",
                justifyContent: "center",
                marginRight: 8,
                boxSizing: "border-box",
                position: "relative",
                flexShrink: 0,
              }}
              aria-label={t("public.menu") || "Menu"}
            >
              <span
                style={{
                  width: 24,
                  height: 2,
                  background: isMobileMenuOpen
                    ? "transparent"
                    : "var(--hl-nav-fg, #f2f4fb)",
                  transition: "all 0.3s ease",
                  transform: isMobileMenuOpen ? "rotate(45deg)" : "none",
                  position: isMobileMenuOpen ? "absolute" : "relative",
                }}
              />
              <span
                style={{
                  width: 24,
                  height: 2,
                  background: "var(--hl-nav-fg, #f2f4fb)",
                  transition: "all 0.3s ease",
                  opacity: isMobileMenuOpen ? 0 : 1,
                }}
              />
              <span
                style={{
                  width: 24,
                  height: 2,
                  background: "var(--hl-nav-fg, #f2f4fb)",
                  transition: "all 0.3s ease",
                  transform: isMobileMenuOpen ? "rotate(-45deg)" : "none",
                  position: isMobileMenuOpen ? "absolute" : "relative",
                }}
              />
            </button>
          ) : null}
        </div>

        {/* Mobile menu is portaled: the header's transform and blur would trap a fixed layer inside the bar. */}
        {isMobile &&
          typeof document !== "undefined" &&
          createPortal(
            <nav
              className="hl-mobile-drawer"
              data-mobile-menu
              data-open={isMobileMenuOpen ? "true" : "false"}
              aria-hidden={!isMobileMenuOpen}
              onClick={(e) => {
                if (e.target === e.currentTarget) setIsMobileMenuOpen(false);
              }}
            >
              <div className="hl-mobile-drawer__header">
                <p className="hl-mobile-drawer__brand">
                  {headerBrand ||
                    siteName ||
                    t("common.siteName", { defaultValue: "HelloLocal" }) ||
                    "HelloLocal"}
                </p>
                <div className="hl-mobile-drawer__header-tools">
                  <LanguageSelector />
                  <button
                    type="button"
                    className="hl-mobile-drawer__close"
                    onClick={(e) => {
                      e.stopPropagation();
                      setIsMobileMenuOpen(false);
                    }}
                    aria-label={t("public.close")}
                  >
                    <svg width="16" height="16" viewBox="0 0 18 18" aria-hidden="true">
                      <path
                        d="M4.5 4.5 13.5 13.5M13.5 4.5 4.5 13.5"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                      />
                    </svg>
                  </button>
                </div>
              </div>

              <div className="hl-mobile-drawer__actions">
                {isOverview ? (
                  <>
                    <button
                      type="button"
                      className="hl-mobile-drawer__btn hl-mobile-drawer__btn--primary"
                      onClick={scrollToDemo}
                    >
                      {t("public.overview.demo.submit")}
                    </button>
                    <a
                      href="#how"
                      className="hl-mobile-drawer__btn hl-mobile-drawer__btn--secondary"
                      onClick={() => setIsMobileMenuOpen(false)}
                    >
                      {t("public.overview.ctaSecondary")}
                    </a>
                    {user && showAuthButtons && hasActiveSite ? (
                      <Link
                        to={buildUrl({ lang, path: "admin" })}
                        className="hl-mobile-drawer__btn hl-mobile-drawer__btn--secondary"
                        onClick={() => setIsMobileMenuOpen(false)}
                      >
                        {t("admin.dashboard", {
                          defaultValue:
                            lang === "en" ? "Dashboard" : lang === "de" ? "Dashboard" : "Irányítópult",
                        })}
                      </Link>
                    ) : null}
                    {!user ? (
                      <Link
                        to={`/${lang}/admin/login`}
                        className="hl-mobile-drawer__btn hl-mobile-drawer__btn--secondary"
                        onClick={() => setIsMobileMenuOpen(false)}
                      >
                        {t("public.visitorAuth.login", {
                          defaultValue:
                            lang === "en" ? "Log in" : lang === "de" ? "Anmelden" : "Belépés",
                        })}
                      </Link>
                    ) : null}
                  </>
                ) : (
                  <>
                    {showVisitorLinks ? (
                      <div className="hl-mobile-drawer__row">
                        <Link
                          to={buildUrl({ lang, path: "login" })}
                          className="hl-mobile-drawer__btn hl-mobile-drawer__btn--secondary"
                          onClick={() => {
                            trackGtmAuthClick("login");
                            rememberAuthReturn();
                            setIsMobileMenuOpen(false);
                          }}
                        >
                          {t("public.visitorAuth.login")}
                        </Link>
                        <Link
                          to={buildUrl({ lang, path: "register" })}
                          className="hl-mobile-drawer__btn hl-mobile-drawer__btn--primary"
                          onClick={() => {
                            trackGtmAuthClick("register");
                            rememberAuthReturn();
                            setIsMobileMenuOpen(false);
                          }}
                        >
                          {t("public.visitorAuth.register")}
                        </Link>
                      </div>
                    ) : null}

                    {user && showAuthButtons ? (
                      <>
                        {isVisitor && !visitorAuth ? (
                          <button
                            type="button"
                            className="hl-mobile-drawer__btn hl-mobile-drawer__btn--primary"
                            onClick={() => {
                              setIsMobileMenuOpen(false);
                              setShowActivationModal(true);
                            }}
                          >
                            {t("public.activateFree.cta")}
                          </button>
                        ) : null}
                        {hasActiveSite ? (
                          <Link
                            to={buildUrl({ lang, path: "admin" })}
                            className="hl-mobile-drawer__btn hl-mobile-drawer__btn--primary"
                            onClick={() => setIsMobileMenuOpen(false)}
                          >
                            {t("admin.dashboard", {
                              defaultValue:
                                lang === "en"
                                  ? "Dashboard"
                                  : lang === "de"
                                    ? "Dashboard"
                                    : "Irányítópult",
                            })}
                          </Link>
                        ) : null}
                      </>
                    ) : null}

                    {!(hideMapViewButton && !isCollectionPage) &&
                    !location.pathname.includes("/admin") ? (
                      <button
                        type="button"
                        className="hl-mobile-drawer__btn hl-mobile-drawer__btn--secondary"
                        onClick={() => {
                          trackGtmSelectContent(isOnMapView ? "list_view" : "map_view");
                          openExplore(isOnMapView ? "list" : "map");
                        }}
                      >
                        {isOnMapView ? t("public.listView") : t("public.mapView")}
                      </button>
                    ) : null}
                  </>
                )}
              </div>

              <div className="hl-mobile-drawer__meta">
                {(
                  [
                    {
                      key: "imprint",
                      to: buildUrl({ lang, path: legalSegment(lang, "imprint") }),
                      label: t("public.legal.imprint.title"),
                      active: pathnameHasLegal(location.pathname, "imprint"),
                    },
                    {
                      key: "terms",
                      to: buildUrl({ lang, path: legalSegment(lang, "terms") }),
                      label: t("public.legal.terms.title"),
                      active: pathnameHasLegal(location.pathname, "terms"),
                    },
                    {
                      key: "privacy",
                      to: buildUrl({ lang, path: legalSegment(lang, "privacy") }),
                      label: t("public.legal.privacy.title"),
                      active: pathnameHasLegal(location.pathname, "privacy"),
                    },
                    {
                      key: "static",
                      to: buildUrl({ lang, path: "static-pages" }),
                      label: t("admin.dashboardCards.staticPages"),
                      active: location.pathname.includes("static-pages"),
                    },
                  ] as const
                ).map((item) => (
                  <Link
                    key={item.key}
                    to={item.to}
                    className={`hl-mobile-drawer__link${item.active ? " is-active" : ""}`}
                    aria-current={item.active ? "page" : undefined}
                    onClick={() => setIsMobileMenuOpen(false)}
                  >
                    {item.label}
                  </Link>
                ))}
                <button
                  type="button"
                  className="hl-mobile-drawer__link"
                  onClick={() => {
                    setIsMobileMenuOpen(false);
                    openCookieConsentSettings();
                  }}
                >
                  {t("cookieConsent.settings")}
                </button>
              </div>

              {user && showAuthButtons ? (
                <div className="hl-mobile-drawer__account">
                  <p className="hl-mobile-drawer__user">
                    {user.username || user.email || t("admin.user") || "User"}
                  </p>
                  <button
                    type="button"
                    className="hl-mobile-drawer__btn hl-mobile-drawer__btn--ghost"
                    onClick={async () => {
                      setIsMobileMenuOpen(false);
                      if (authContext) await authContext.logout(true);
                    }}
                  >
                    {t("admin.logout")}
                  </button>
                </div>
              ) : null}
            </nav>,
            document.body
          )}

        {/* Activation Confirmation Modal */}
        {showActivationModal && (
          <div
            style={{
              position: "fixed",
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              background: "rgba(0, 0, 0, 0.5)",
              backdropFilter: "blur(4px)",
              WebkitBackdropFilter: "blur(4px)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              zIndex: 10002,
              padding: isMobile ? 16 : 24,
              animation: "fadeIn 0.2s ease-out",
            }}
            onClick={(e) => {
              if (e.target === e.currentTarget && !isActivating) {
                setShowActivationModal(false);
              }
            }}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="activate-free-modal-title"
              style={{
                background: "white",
                borderRadius: 12,
                padding: "clamp(20px, 4vw, 32px)",
                maxWidth: isMobile ? "calc(100% - 32px)" : "min(500px, calc(100% - 48px))",
                width: "100%",
                maxHeight: "calc(100vh - 48px)",
                overflowY: "auto",
                boxSizing: "border-box",
                boxShadow: "0 20px 60px rgba(0, 0, 0, 0.3)",
                animation: "modalSlideIn 0.3s ease-out",
                transform: "translateY(0)",
                display: "flex",
                flexDirection: "column",
                gap: "clamp(16px, 3vw, 24px)",
                position: "relative",
                margin: "auto",
              }}
              onClick={(e) => e.stopPropagation()}
            >
              <h2
                id="activate-free-modal-title"
                style={{
                  margin: 0,
                  marginBottom: 16,
                  fontSize: isMobile ? 20 : 24,
                  fontWeight: 700,
                  fontFamily:
                    "'Poppins', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                  color: "#1a1a1a",
                }}
              >
                {t("public.activateFree.modal.title")}
              </h2>
              <p
                style={{
                  margin: 0,
                  marginBottom: 24,
                  fontSize: "clamp(14px, 3.5vw, 16px)",
                  fontFamily:
                    "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                  color: "#666",
                  lineHeight: 1.6,
                }}
              >
                {t("public.activateFree.modal.description")}
              </p>
              <div
                style={{
                  display: "flex",
                  gap: 12,
                  justifyContent: "flex-end",
                  flexWrap: "wrap",
                }}
              >
                <button
                  onClick={() => setShowActivationModal(false)}
                  disabled={isActivating}
                  style={{
                    padding: "10px 20px",
                    fontSize: "clamp(14px, 3.5vw, 16px)",
                    fontFamily:
                      "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                    fontWeight: 500,
                    background: "#f5f5f5",
                    color: "#666",
                    border: "none",
                    borderRadius: 8,
                    cursor: isActivating ? "not-allowed" : "pointer",
                    transition: "all 0.2s",
                    opacity: isActivating ? 0.5 : 1,
                  }}
                  onMouseEnter={(e) => {
                    if (!isActivating) {
                      e.currentTarget.style.background = "#e0e0e0";
                    }
                  }}
                  onMouseLeave={(e) => {
                    if (!isActivating) {
                      e.currentTarget.style.background = "#f5f5f5";
                    }
                  }}
                >
                  {t("common.cancel")}
                </button>
                <button
                  onClick={handleActivateFree}
                  disabled={isActivating}
                  style={{
                    padding: "10px 20px",
                    fontSize: "clamp(14px, 3.5vw, 16px)",
                    fontFamily:
                      "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                    fontWeight: 600,
                    background: isActivating
                      ? "#999"
                      : "#1b1730",
                    color: "white",
                    border: "none",
                    borderRadius: 8,
                    cursor: isActivating ? "not-allowed" : "pointer",
                    transition: "all 0.2s",
                    boxShadow: isActivating ? "none" : "0 4px 12px rgba(196, 92, 38, 0.3)",
                  }}
                  onMouseEnter={(e) => {
                    if (!isActivating) {
                      e.currentTarget.style.transform = "translateY(-2px)";
                      e.currentTarget.style.boxShadow = "0 6px 16px rgba(196, 92, 38, 0.4)";
                    }
                  }}
                  onMouseLeave={(e) => {
                    if (!isActivating) {
                      e.currentTarget.style.transform = "translateY(0)";
                      e.currentTarget.style.boxShadow = "0 4px 12px rgba(196, 92, 38, 0.3)";
                    }
                  }}
                >
                  {isActivating ? t("common.loading") : t("public.activateFree.modal.confirm")}
                </button>
              </div>
            </div>
          </div>
        )}
      </header>
    </>
  );
}
