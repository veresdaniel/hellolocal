// src/components/SiteSelector.tsx
import { useTranslation } from "react-i18next";
import { useContext, useState, useEffect } from "react";
import { AdminSiteContext } from "../contexts/AdminSiteContext";
import { LoadingSpinner } from "./LoadingSpinner";
import { buildUrl } from "../app/urls";
import { getHuTranslation } from "../utils/langHelpers";
import { useToast } from "../contexts/ToastContext";
import { AdminAutocomplete } from "./AdminAutocomplete";

export function SiteSelector() {
  const { t } = useTranslation();
  const context = useContext(AdminSiteContext);
  const { showToast } = useToast();

  // Responsive: show only icon on small screens
  // IMPORTANT: All hooks must be called before any conditional returns
  const [isSmallScreen, setIsSmallScreen] = useState(false);

  useEffect(() => {
    const checkScreenSize = () => {
      setIsSmallScreen(window.innerWidth < 768);
    };

    checkScreenSize();
    window.addEventListener("resize", checkScreenSize);
    return () => window.removeEventListener("resize", checkScreenSize);
  }, []);

  // If context is not available, don't render anything (or render a placeholder)
  if (!context) {
    return null;
  }

  const { selectedSiteId, sites, setSelectedSiteId, isLoading } = context;

  if (isLoading) {
    return (
      <>
        <LoadingSpinner isLoading={isLoading} delay={0} />
        <div
          style={{
            padding: "8px 16px",
            background: "#f5f5f5",
            borderRadius: 4,
            color: "var(--hl-muted, #665d78)",
            visibility: "hidden",
            fontFamily:
              "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
          }}
        >
          {t("common.loading")}...
        </div>
      </>
    );
  }

  if (sites.length === 0) {
    return (
      <div
        style={{
          padding: "8px 16px",
          background: "#fee",
          borderRadius: 4,
          color: "#c00",
          fontSize: "clamp(14px, 3.5vw, 16px)",
          fontFamily:
            "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
          fontWeight: 400,
        }}
      >
        {t("admin.noSites")}
      </div>
    );
  }

  // Helper function to get site name in Hungarian (or first available)
  const getSiteName = (site: (typeof sites)[0]) => {
    const huTranslation = getHuTranslation(site.translations);
    return huTranslation?.name || site.translations[0]?.name || site.slug;
  };

  const handleSiteChange = (raw: string) => {
    const newSiteId = raw || null;
    setSelectedSiteId(newSiteId);

    if (newSiteId) {
      const selectedSite = sites.find((s) => s.id === newSiteId);
      if (selectedSite) {
        showToast(
          t("admin.siteChangedSuccess", { siteName: getSiteName(selectedSite) }),
          "success"
        );
      }
    }
  };

  // One region → read-only name. Several → searchable autocomplete.
  const onlySite = sites.length === 1 ? sites[0] : null;
  const currentSite = sites.find((s) => s.id === selectedSiteId) ?? onlySite;

  // Function to open public page (same tab, not new tab)
  const openPublicPage = () => {
    if (!currentSite) return;
    const publicPath = buildUrl({
      siteKey: currentSite.slug,
      lang: "hu", // Default to Hungarian
      path: "",
    });
    // Navigate in same tab
    window.location.href = publicPath;
  };

  const canClear = sites.length > 1;
  const nameStyle = {
    display: "inline-flex",
    alignItems: "center",
    minHeight: "2.75rem",
    padding: "0 0.875rem",
    fontSize: 16,
    fontFamily: "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
    fontWeight: 600,
    color: "var(--admin-ink, #0f172a)",
    border: "1px solid var(--admin-border, #cbd5e1)",
    borderRadius: 8,
    background: "#fff",
    boxSizing: "border-box",
  } as const;
  return (
    <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
      {onlySite ? (
        <span className="admin-control" style={nameStyle}>
          {getSiteName(onlySite)}
        </span>
      ) : (
        <AdminAutocomplete
          value={selectedSiteId || ""}
          options={sites.map((site) => ({ value: site.id, label: getSiteName(site) }))}
          onChange={handleSiteChange}
          clearOptionLabel={canClear ? t("admin.filters.noneSelected") : undefined}
          placeholder={t("admin.selectSite")}
          fullWidth={false}
          style={{ minWidth: 180 }}
        />
      )}
      <button
        type="button"
        className="admin-btn admin-btn--primary"
        onClick={openPublicPage}
        disabled={!currentSite}
        style={{
          minHeight: "2.75rem",
          padding: "0 0.875rem",
          borderRadius: 8,
          opacity: currentSite ? 1 : 0.55,
          cursor: currentSite ? "pointer" : "not-allowed",
          display: "inline-flex",
          alignItems: "center",
          gap: 6,
          minWidth: isSmallScreen ? "auto" : "fit-content",
        }}
        title={t("admin.openPublicPage")}
        aria-label={t("admin.openPublicPage")}
      >
        <span style={{ fontSize: 18 }} aria-hidden="true">
          🌐
        </span>
        {!isSmallScreen && <span>{t("admin.openPublicPage")}</span>}
      </button>
    </div>
  );
}
