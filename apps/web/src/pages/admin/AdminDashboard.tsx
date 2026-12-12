// src/pages/admin/AdminDashboard.tsx
import { useTranslation } from "react-i18next";
import { usePageTitle } from "../../hooks/usePageTitle";
import { Link, useParams } from "react-router-dom";
import { useContext, useState, useEffect, useMemo, type ReactNode } from "react";
import { AuthContext } from "../../contexts/AuthContext";
import { useAdminSite } from "../../contexts/useAdminSite";
import {
  DEFAULT_LANG,
  type Lang,
  isLang,
} from "../../app/config";
import { getAccessScope, getSiteMemberships, type AccessScope } from "../../api/admin.api";
import { visibleContentTiles, type ContentTileId } from "../../utils/adminTileAccess";
import { isSuperadmin, hasUserRolePermission } from "../../utils/roleHelpers";
import { ROLE_ADMIN, ROLE_EDITOR } from "../../types/enums";
import type { UserRole } from "../../types/enums";
import { FreeTrialCardVerify } from "../../components/FreeTrialCardVerify";

type DashboardCardItem = {
  key: string;
  title: string;
  description: string;
  link: string;
  icon: string;
  variant: "content" | "admin";
};

export function AdminDashboard() {
  const { t } = useTranslation();
  const authContext = useContext(AuthContext);
  const user = authContext?.user ?? null;
  const { selectedSiteId } = useAdminSite();
  const { lang: langParam } = useParams<{ lang?: string }>();
  usePageTitle("admin.dashboard");
  const [isMobile, setIsMobile] = useState(window.innerWidth < 768);
  const [isTablet, setIsTablet] = useState(window.innerWidth >= 768 && window.innerWidth < 1024);
  const [isSiteAdmin, setIsSiteAdmin] = useState(false);
  const [contentScope, setContentScope] = useState<AccessScope | null>(null);

  // Handle window resize
  useEffect(() => {
    const handleResize = () => {
      const width = window.innerWidth;
      setIsMobile(width < 768);
      setIsTablet(width >= 768 && width < 1024);
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  // Check site-level role (siteadmin)
  useEffect(() => {
    const checkSiteAdminRole = async () => {
      if (!selectedSiteId || !user) {
        setIsSiteAdmin(false);
        return;
      }
      try {
        const memberships = await getSiteMemberships(selectedSiteId, user.id);
        const membership = memberships.find(
          (m) => m.siteId === selectedSiteId && m.userId === user.id
        );
        setIsSiteAdmin(membership?.role === "siteadmin" || false);
      } catch (err) {
        console.error("Failed to check site admin role", err);
        setIsSiteAdmin(false);
      }
    };
    checkSiteAdminRole();
  }, [selectedSiteId, user?.id]);

  useEffect(() => {
    if (!user) {
      setContentScope(null);
      return;
    }
    let cancelled = false;
    getAccessScope()
      .then((scope) => {
        if (!cancelled) setContentScope(scope);
      })
      .catch(() => {
        if (!cancelled) setContentScope(null);
      });
    return () => {
      cancelled = true;
    };
  }, [user?.id]);

  // Get language from URL or use default
  const currentLang: Lang = isLang(langParam) ? langParam : DEFAULT_LANG;

  // Helper to build admin paths with language
  const adminPath = (subPath: string) => `/${currentLang}/admin${subPath}`;

  // Align card visibility with ProtectedRoute ROLE_* guards (presentation only)
  const userRole = (user?.role ?? null) as UserRole | null;
  const userIsSuperadmin = userRole ? isSuperadmin(userRole) : false;
  // Content routes: requiredRole=editor (no considerSiteRole) → editor / admin / superadmin
  const canEditContent = userRole ? hasUserRolePermission(userRole, ROLE_EDITOR) : false;
  // Site admin routes: requiredRole=admin + considerSiteRole → global admin / siteadmin / superadmin
  const canManageSite =
    userIsSuperadmin ||
    (userRole ? hasUserRolePermission(userRole, ROLE_ADMIN) : false) ||
    isSiteAdmin;
  // Tartalom: településadmin a saját települését látja, helyadmin a helyeket. Régiószerep mindkettőt megtartja.
  // Galériák/Termékek/Címkék live under hely in Települések — not top-level cards.
  // Régió card: superadmin label includes region settings; siteadmin/régióadmin sees memberships-only label.
  const contentCards = useMemo((): DashboardCardItem[] => {
    const tileCopy: Record<ContentTileId, DashboardCardItem> = {
      mobileWizard: {
        key: "mobileWizard",
        title: t("admin.dashboardCards.mobileWizard"),
        description: t("admin.dashboardCards.mobileWizardDesc"),
        link: adminPath("/wizard"),
        icon: "📱",
        variant: "content",
      },
      newContent: {
        key: "newContent",
        title: t("admin.dashboardCards.newContent"),
        description: t("admin.dashboardCards.newContentDesc"),
        link: adminPath("/content/new"),
        icon: "✨",
        variant: "content",
      },
      towns: {
        key: "towns",
        title: t("admin.dashboardCards.myTowns"),
        description: t("admin.dashboardCards.myTownsDesc"),
        link: adminPath("/towns"),
        icon: "🏘️",
        variant: "content",
      },
      places: {
        key: "places",
        title: t("admin.dashboardCards.placesList", { defaultValue: t("admin.dashboardCards.places") }),
        description: t("admin.dashboardCards.placesListDesc", { defaultValue: t("admin.dashboardCards.placesDesc") }),
        link: adminPath("/places"),
        icon: "📍",
        variant: "content",
      },
      events: {
        key: "events",
        title: t("admin.dashboardCards.events"),
        description: t("admin.dashboardCards.eventsDesc"),
        link: adminPath("/events"),
        icon: "🗓️",
        variant: "content",
      },
      collections: {
        key: "collections",
        title: t("admin.dashboardCards.collections"),
        description: t("admin.dashboardCards.collectionsDesc"),
        link: adminPath("/collections"),
        icon: "📚",
        variant: "content",
      },
      access: {
        key: "access",
        title: t("admin.access.title"),
        description: t("admin.access.hint"),
        link: adminPath("/place-memberships"),
        icon: "🔐",
        variant: "content",
      },
      eventLog: {
        key: "eventLog",
        title: t("admin.dashboardCards.eventLog"),
        description: t("admin.dashboardCards.eventLogDesc"),
        link: adminPath("/event-log"),
        icon: "📋",
        variant: "content",
      },
      siteStatus: {
        key: "siteStatus",
        title: t("admin.siteStatus.title"),
        description: t("admin.dashboardCards.siteStatusDesc"),
        link: adminPath("/site-status"),
        icon: "📡",
        variant: "content",
      },
    };
    return visibleContentTiles(userRole, contentScope, { isMobile }).map((id) => tileCopy[id]);
  }, [userRole, contentScope, currentLang, t, isMobile]);

  const _legacyContentCards = useMemo((): DashboardCardItem[] => {
    const cards: DashboardCardItem[] = [];
    if (canEditContent) {
      cards.push(
        {
          key: "newPlace",
          title: t("admin.dashboardCards.newPlace"),
          description: t("admin.dashboardCards.newPlaceDesc"),
          link: `${adminPath("/places")}?new=true&from=dashboard`,
          icon: "📍",
          variant: "content",
        },
        {
          key: "newEvent",
          title: t("admin.dashboardCards.newEvent"),
          description: t("admin.dashboardCards.newEventDesc"),
          link: `${adminPath("/events")}?new=true&from=dashboard`,
          icon: "✨",
          variant: "content",
        }
      );
    }
    // Matches site-memberships: ROLE_ADMIN + considerSiteRole
    if (canManageSite) {
      cards.push({
        key: "regionAndMemberships",
        title: userIsSuperadmin
          ? t("admin.dashboardCards.regionAndMemberships")
          : t("admin.dashboardCards.regionMembershipsOnly"),
        description: t("admin.dashboardCards.regionAndMembershipsDesc"),
        link: adminPath("/site-memberships"),
        icon: "🗺️",
        variant: "content",
      });
    }
    if (canEditContent) {
      cards.push(
        {
          key: "contentHierarchy",
          title: t("admin.dashboardCards.contentHierarchy"),
          description: t("admin.dashboardCards.contentHierarchyDesc"),
          link: adminPath("/towns"),
          icon: "🏘️",
          variant: "content",
        },
        {
          key: "placesList",
          title: t("admin.dashboardCards.placesList"),
          description: t("admin.dashboardCards.placesListDesc"),
          link: adminPath("/places"),
          icon: "📍",
          variant: "content",
        }
      );
    }
    // Matches place-memberships: ROLE_ADMIN + considerSiteRole
    if (canManageSite) {
      cards.push({
        key: "placeMemberships",
        title: t("admin.dashboardCards.placeMemberships"),
        description: t("admin.dashboardCards.placeMembershipsDesc"),
        link: adminPath("/place-memberships"),
        icon: "🔐",
        variant: "content",
      });
    }
    if (canEditContent) {
      cards.push({
        key: "categories",
        title: t("admin.dashboardCards.categories"),
        description: t("admin.dashboardCards.categoriesDesc"),
        link: adminPath("/categories"),
        icon: "📁",
        variant: "content",
      });
      cards.push({
        key: "tags",
        title: t("admin.dashboardCards.tags"),
        description: t("admin.dashboardCards.tagsDesc"),
        link: adminPath("/tags"),
        icon: "🏷️",
        variant: "content",
      });
    }
    // Matches event-log: ROLE_ADMIN + considerSiteRole
    if (canManageSite) {
      cards.push({
        key: "eventLog",
        title: t("admin.dashboardCards.eventLog"),
        description: t("admin.dashboardCards.eventLogDesc"),
        link: adminPath("/event-log"),
        icon: "📋",
        variant: "content",
      });
    }
    // Régióállapot: content-scoped; superadmin sees all regions, others only assigned
    if (canManageSite) {
      cards.push({
        key: "siteStatus",
        title: t("admin.siteStatus.title"),
        description: t("admin.dashboardCards.siteStatusDesc"),
        link: adminPath("/site-status"),
        icon: "📡",
        variant: "content",
      });
    }
    return cards;
  }, [canEditContent, canManageSite, userIsSuperadmin, currentLang, t]);

  // Platform / superadmin only — matches ROLE_SUPERADMIN route gates.
  // Régiótagságok is a superadmin assignment, not a content tile.
  const platformCards = useMemo((): DashboardCardItem[] => {
    if (!userIsSuperadmin) return [];
    // Site tree, then people, billing, platform content, system.
    return [
      {
        key: "countries",
        title: t("admin.countriesPage.title"),
        description: t("admin.countriesPage.hint"),
        link: adminPath("/countries"),
        icon: "🌍",
        variant: "admin",
      },
      {
        key: "regionMemberships",
        title: t("admin.dashboardCards.regionAndMemberships"),
        description: t("admin.dashboardCards.regionAndMembershipsDesc"),
        link: adminPath("/site-memberships"),
        icon: "🗺️",
        variant: "admin",
      },
      {
        key: "towns",
        title: t("admin.dashboardCards.contentHierarchy"),
        description: t("admin.dashboardCards.contentHierarchyDesc"),
        link: adminPath("/towns"),
        icon: "🏘️",
        variant: "admin",
      },
      {
        key: "users",
        title: t("admin.users"),
        description: t("admin.dashboardCards.usersDesc"),
        link: adminPath("/users"),
        icon: "👥",
        variant: "admin",
      },
      {
        key: "subscriptions",
        title: t("admin.subscriptionsDashboard"),
        description: t("admin.dashboardCards.subscriptionsDesc"),
        link: adminPath("/subscriptions"),
        icon: "💳",
        variant: "admin",
      },
      {
        key: "signupSignals",
        title: t("admin.signupAbuse.title"),
        description: t("admin.dashboardCards.signupSignalsDesc"),
        link: adminPath("/signup-signals"),
        icon: "🛡️",
        variant: "admin",
      },
      {
        key: "priceBands",
        title: t("admin.dashboardCards.priceBands"),
        description: t("admin.dashboardCards.priceBandsDesc"),
        link: adminPath("/price-bands"),
        icon: "💰",
        variant: "admin",
      },
      {
        key: "categories",
        title: t("admin.dashboardCards.categories"),
        description: t("admin.dashboardCards.categoriesDesc"),
        link: adminPath("/categories"),
        icon: "📁",
        variant: "admin",
      },
      {
        key: "tags",
        title: t("admin.dashboardCards.tags"),
        description: t("admin.dashboardCards.tagsDesc"),
        link: adminPath("/tags"),
        icon: "🏷️",
        variant: "admin",
      },
      {
        key: "staticPages",
        title: t("admin.dashboardCards.staticPages"),
        description: t("admin.dashboardCards.staticPagesDesc"),
        link: adminPath("/static-pages"),
        icon: "📝",
        variant: "admin",
      },
      {
        key: "legalPages",
        title: t("admin.dashboardCards.legalPages"),
        description: t("admin.dashboardCards.legalPagesDesc"),
        link: adminPath("/legal"),
        icon: "📄",
        variant: "admin",
      },
      {
        key: "quoteRequests",
        title: t("admin.quoteRequests.title"),
        description: t("admin.dashboardCards.quoteRequestsDesc"),
        link: adminPath("/quote-requests"),
        icon: "📩",
        variant: "admin",
      },
      {
        key: "appSettings",
        title: t("admin.appSettings"),
        description: t("admin.dashboardCards.appSettingsDesc"),
        link: adminPath("/platform-settings"),
        icon: "⚙️",
        variant: "admin",
      },
      {
        key: "platformGuides",
        title: t("admin.platformGuides"),
        description: t("admin.platformGuidesHint"),
        link: adminPath("/platform-guides"),
        icon: "🗺️",
        variant: "admin",
      },
      {
        key: "i18n",
        title: t("admin.i18n.title"),
        description: t("admin.dashboardCards.i18nDesc"),
        link: adminPath("/i18n"),
        icon: "🌐",
        variant: "admin",
      },
      {
        key: "eventLogAll",
        title: t("admin.eventLog.globalTitle"),
        description: t("admin.eventLog.globalHint"),
        link: `${adminPath("/event-log")}?scope=global`,
        icon: "📋",
        variant: "admin",
      },
      {
        key: "globalAnalytics",
        title: t("admin.dashboardCards.globalAnalytics"),
        description: t("admin.dashboardCards.globalAnalyticsDesc"),
        link: adminPath("/analytics"),
        icon: "📊",
        variant: "admin",
      },
    ];
  }, [userIsSuperadmin, currentLang, t]);

  const gridStyle = {
    display: "grid" as const,
    gridTemplateColumns: isTablet
      ? "repeat(auto-fit, minmax(min(100%, 180px), 1fr))"
      : "repeat(auto-fill, minmax(min(100%, 240px), 1fr))",
    gap: "clamp(16px, 3vw, 24px)",
    width: "100%",
    maxWidth: "100%",
    boxSizing: "border-box" as const,
  };

  const primaryCreate = isMobile
    ? contentCards.find((c) => c.key === "mobileWizard") ?? null
    : null;
  const manageContentCards = isMobile
    ? contentCards.filter((c) => c.key !== "mobileWizard")
    : contentCards;

  return (
    <div>
      <div style={{ marginBottom: "clamp(24px, 5vw, 32px)" }}>
        <h1
          className="admin-page-title"
          style={{
            fontSize: "clamp(20px, 4vw, 28px)",
            fontWeight: 700,
            fontFamily: "var(--admin-font-display)",
            color: "var(--admin-on-chrome, #ffffff)",
            margin: 0,
            marginBottom: 8,
          }}
        >
          {t("admin.dashboard")}
        </h1>
        {!isMobile && (
          <p
            className="admin-page-muted"
            style={{
              fontSize: "clamp(14px, 3.5vw, 16px)",
              fontFamily: "var(--admin-font)",
              fontWeight: 400,
              color: "var(--admin-on-chrome-muted, #dbe4ff)",
              margin: 0,
            }}
          >
            {t("admin.dashboardWelcome")}
          </p>
        )}
      </div>

      <FreeTrialCardVerify compact />

      {isMobile ? (
        <>
          {primaryCreate && (
            <div style={{ marginBottom: 16 }}>
              <MobileCreateHero
                title={primaryCreate.title}
                link={primaryCreate.link}
                cta={t("admin.dashboardCards.createCta")}
              />
            </div>
          )}

          {manageContentCards.length > 0 && (
            <div style={{ marginBottom: 12 }}>
              <MobileCollapsibleSection
                label={t("admin.dashboardCards.manage")}
                count={manageContentCards.length}
              >
                <MobileNavList items={manageContentCards} />
              </MobileCollapsibleSection>
            </div>
          )}

          {platformCards.length > 0 && (
            <div style={{ marginBottom: 12 }}>
              <MobileCollapsibleSection
                label={t("admin.dashboardSections.platform")}
                count={platformCards.length}
              >
                <MobileNavList items={platformCards} />
              </MobileCollapsibleSection>
            </div>
          )}
        </>
      ) : (
        <>
          {contentCards.length > 0 && (
            <div style={{ marginBottom: "clamp(24px, 5vw, 32px)" }}>
              <SectionTitle label={t("admin.dashboardSections.content")} />
              <div style={gridStyle}>
                {contentCards.map((card) => (
                  <DashboardCard
                    key={card.key}
                    title={card.title}
                    description={card.description}
                    link={card.link}
                    icon={card.icon}
                    variant={card.variant}
                  />
                ))}
              </div>
            </div>
          )}

          {platformCards.length > 0 && (
            <div style={{ marginBottom: "clamp(24px, 5vw, 32px)" }}>
              <SectionTitle label={t("admin.dashboardSections.platform")} />
              <div style={gridStyle}>
                {platformCards.map((card) => (
                  <DashboardCard
                    key={card.key}
                    title={card.title}
                    description={card.description}
                    link={card.link}
                    icon={card.icon}
                    variant={card.variant}
                  />
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function SectionTitle({ label }: { label: string }) {
  return (
    <h2
      className="admin-page-section-title"
      style={{
        fontSize: "clamp(14px, 3vw, 16px)",
        fontWeight: 600,
        fontFamily: "var(--admin-font-display)",
        color: "var(--admin-on-chrome, #ffffff)",
        margin: "0 0 12px 0",
        textTransform: "uppercase",
        letterSpacing: "0.5px",
      }}
    >
      {label}
    </h2>
  );
}

function MobileCreateHero({
  title,
  link,
  cta,
}: {
  title: string;
  link: string;
  cta: string;
}) {
  return (
    <div
      className="admin-dash-hero"
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 14,
        width: "100%",
        padding: "18px 16px",
        boxSizing: "border-box",
        borderRadius: 20,
        background: "var(--admin-primary, #4338ca)",
        boxShadow: "0 16px 40px rgba(67, 56, 202, 0.4)",
      }}
    >
      <div
        style={{
          fontSize: 22,
          fontWeight: 800,
          fontFamily: "var(--admin-font-display)",
          letterSpacing: "-0.02em",
          lineHeight: 1.2,
          color: "#fff",
        }}
      >
        {title}
      </div>
      <Link
        to={link}
        style={{
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 8,
          alignSelf: "stretch",
          minHeight: 52,
          padding: "14px 16px",
          borderRadius: 14,
          background: "#fff",
          color: "var(--admin-primary, #4338ca)",
          fontSize: 16,
          fontWeight: 800,
          fontFamily: "var(--admin-font)",
          textDecoration: "none",
          WebkitTapHighlightColor: "transparent",
          boxShadow: "0 4px 14px rgba(15, 23, 42, 0.18)",
        }}
      >
        {cta}
        <span aria-hidden style={{ fontSize: 18, lineHeight: 1 }}>
          →
        </span>
      </Link>
    </div>
  );
}

function MobileCollapsibleSection({
  label,
  count,
  children,
}: {
  label: string;
  count: number;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);

  return (
    <div
      style={{
        borderRadius: 16,
        overflow: "hidden",
        background: "rgba(255, 255, 255, 0.14)",
        border: "1px solid rgba(255, 255, 255, 0.22)",
      }}
    >
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        style={{
          width: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          minHeight: 52,
          padding: "12px 14px",
          border: "none",
          background: "transparent",
          color: "var(--admin-on-chrome, #fff)",
          cursor: "pointer",
          fontFamily: "var(--admin-font-display)",
          WebkitTapHighlightColor: "transparent",
          boxSizing: "border-box",
        }}
      >
        <span
          style={{
            display: "flex",
            alignItems: "baseline",
            gap: 8,
            minWidth: 0,
            textAlign: "left",
          }}
        >
          <span
            style={{
              fontSize: 14,
              fontWeight: 700,
              letterSpacing: "0.04em",
              textTransform: "uppercase",
            }}
          >
            {label}
          </span>
          <span
            style={{
              fontSize: 13,
              fontWeight: 600,
              opacity: 0.75,
            }}
          >
            {count}
          </span>
        </span>
        <span
          aria-hidden
          style={{
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
            minWidth: 44,
            minHeight: 44,
            margin: "-10px -8px -10px 0",
            fontSize: 28,
            lineHeight: 1,
            opacity: 0.95,
          }}
        >
          {open ? "▾" : "▸"}
        </span>
      </button>
      {open ? <div style={{ padding: "0 8px 8px" }}>{children}</div> : null}
    </div>
  );
}

function MobileNavList({ items }: { items: DashboardCardItem[] }) {
  return (
    <div
      style={{
        overflow: "hidden",
        borderRadius: 14,
        background: "var(--admin-surface, #fff)",
        boxShadow: "0 6px 18px rgba(15, 23, 42, 0.1)",
      }}
    >
      {items.map((item, index) => (
        <Link
          key={item.key}
          to={item.link}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 12,
            minHeight: 56,
            padding: "12px 14px",
            textDecoration: "none",
            color: "var(--admin-ink, #0f172a)",
            borderTop:
              index === 0 ? "none" : "1px solid rgba(15, 23, 42, 0.08)",
            WebkitTapHighlightColor: "transparent",
            boxSizing: "border-box",
          }}
        >
          <span
            style={{
              width: 36,
              height: 36,
              borderRadius: 10,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 20,
              lineHeight: 1,
              background: "rgba(67, 56, 202, 0.08)",
              flexShrink: 0,
            }}
            aria-hidden
          >
            {item.icon}
          </span>
          <span
            style={{
              flex: 1,
              minWidth: 0,
              fontSize: 15,
              fontWeight: 700,
              fontFamily: "var(--admin-font-display)",
              lineHeight: 1.25,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {item.title}
          </span>
          <span
            aria-hidden
            style={{
              color: "var(--admin-muted, #94a3b8)",
              fontSize: 18,
              flexShrink: 0,
            }}
          >
            ›
          </span>
        </Link>
      ))}
    </div>
  );
}

function DashboardCard({
  title,
  description,
  link,
  icon,
  variant = "content",
}: {
  title: string;
  description: string;
  link: string;
  icon: string;
  variant?: "content" | "admin";
}) {
  const borderColor =
    variant === "admin"
      ? "var(--admin-border, #cbd5e1)"
      : "var(--admin-border-subtle)";

  return (
    <Link
      to={link}
      className="admin-dash-card"
      style={{
        display: "flex",
        flexDirection: "row",
        alignItems: "center",
        gap: "clamp(10px, 2vw, 12px)",
        padding: "clamp(10px, 2vw, 12px)",
        background: "var(--admin-surface)",
        borderRadius: 12,
        textDecoration: "none",
        color: "var(--admin-ink, #0f172a)",
        transition: "all 0.2s ease",
        boxShadow: "var(--admin-shadow, 0 8px 24px rgba(15, 23, 42, 0.08))",
        minHeight: 70,
        border: `1px solid ${borderColor}`,
      }}
      onMouseEnter={(e) => {
        e.currentTarget.style.transform = "translateY(-2px)";
        e.currentTarget.style.borderColor = "var(--admin-accent, #2563eb)";
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.transform = "translateY(0)";
        e.currentTarget.style.borderColor = borderColor;
      }}
    >
      <div
        style={{
          fontSize: "clamp(30px, 5vw, 34px)",
          flexShrink: 0,
        }}
      >
        {icon}
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <h3
          className="admin-dash-card__title"
          style={{
            margin: "0 0 3px 0",
            fontSize: "clamp(15px, 3.5vw, 16px)",
            fontFamily: "var(--admin-font-display)",
            fontWeight: 700,
            color: "var(--admin-ink, #0f172a)",
            whiteSpace: "nowrap",
            overflow: "hidden",
            textOverflow: "ellipsis",
          }}
        >
          {title}
        </h3>
        <p
          className="admin-dash-card__desc"
          style={{
            margin: 0,
            color: "var(--admin-muted, #475569)",
            fontSize: "clamp(13px, 3vw, 15px)",
            fontFamily: "var(--admin-font)",
            lineHeight: 1.3,
            fontWeight: 400,
            display: "-webkit-box",
            WebkitLineClamp: 2,
            WebkitBoxOrient: "vertical",
            overflow: "hidden",
          }}
        >
          {description}
        </p>
      </div>
    </Link>
  );
}
