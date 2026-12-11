import { useContext, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { AdminPageHeader } from "../../components/AdminPageHeader";
import { PlaceBillingSection } from "../../components/PlaceBillingSection";
import { LoadingSpinner } from "../../components/LoadingSpinner";
import { AuthContext } from "../../contexts/AuthContext";
import { getMyPlaces } from "../../api/admin.api";
import { findTranslation } from "../../utils/langHelpers";
import type { Lang } from "../../types/enums";

type BillingPlace = {
  id: string;
  siteId: string;
  plan?: "free" | "basic" | "pro";
  isFeatured?: boolean;
  featuredUntil?: string | null;
  membershipRole?: string;
  translations?: Array<{ lang: string; name: string }>;
};

export function AccountBillingPage() {
  const { t, i18n } = useTranslation();
  const auth = useContext(AuthContext);
  const role = auth?.user?.role || "viewer";
  const lang = ((i18n.language || "hu").split("-")[0] || "hu") as Lang;
  const [places, setPlaces] = useState<BillingPlace[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    getMyPlaces()
      .then((rows) => {
        if (!cancelled) setPlaces(Array.isArray(rows) ? rows : []);
      })
      .catch(() => {
        if (!cancelled) setPlaces([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (role === "superadmin") {
    return (
      <div className="admin-page-content">
        <AdminPageHeader title={t("admin.profile.billingTitle")} showNewButton={false} />
        <p>{t("admin.profile.billingEmpty")}</p>
      </div>
    );
  }

  return (
    <div className="admin-page-content">
      <AdminPageHeader title={t("admin.profile.billingTitle")} showNewButton={false} />
      <p style={{ marginTop: 0, color: "#4b5563" }}>{t("admin.profile.billingHint")}</p>
      <LoadingSpinner isLoading={loading} />
      {!loading && places.length === 0 && <p>{t("admin.profile.billingEmpty")}</p>}
      <div style={{ display: "flex", flexDirection: "column", gap: 28 }}>
        {places.map((place) => {
          const name = findTranslation(place.translations || [], lang)?.name || place.id;
          const owns = place.membershipRole === "owner" || place.membershipRole === "manager";
          const plan = place.plan === "basic" || place.plan === "pro" ? place.plan : "free";
          return (
            <section key={place.id}>
              <h2 style={{ fontSize: 18, margin: "0 0 12px" }}>{name}</h2>
              <PlaceBillingSection
                placeId={place.id}
                siteId={place.siteId}
                currentPlan={plan}
                currentIsFeatured={Boolean(place.isFeatured)}
                currentFeaturedUntil={place.featuredUntil || ""}
                userRole={role === "admin" || role === "editor" || role === "viewer" ? role : "viewer"}
                canManage={owns || role === "admin"}
              />
            </section>
          );
        })}
      </div>
    </div>
  );
}
