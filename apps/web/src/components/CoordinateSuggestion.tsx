import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { apiGet } from "../api/client";

type GeocodeHit = { lat: number; lng: number; label: string };

type CoordinateSuggestionProps = {
  /** Town name, or place name plus street address. */
  query: string;
  /** When false, a name change fills empty coordinates. A filled pin is left alone. */
  filled: boolean;
  onApply: (lat: number, lng: number) => void;
  /** Place editor: crosshair for the saved address, plus a field to position from another address. */
  withAddressInput?: boolean;
};

export function CoordinateSuggestion({
  query,
  filled,
  onApply,
  withAddressInput = false,
}: CoordinateSuggestionProps) {
  const { t } = useTranslation();
  const [hint, setHint] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [address, setAddress] = useState("");
  const onApplyRef = useRef(onApply);
  onApplyRef.current = onApply;
  const trimmed = query.trim();

  const lookup = async (apply: boolean, source = trimmed) => {
    const q = source.trim();
    if (q.length < 3) return;
    setBusy(true);
    setError("");
    try {
      const hit = await apiGet<GeocodeHit>(`/admin/geocode?q=${encodeURIComponent(q)}`);
      if (apply) onApplyRef.current(hit.lat, hit.lng);
      setHint(t("admin.geocode.suggested", { label: hit.label }));
    } catch {
      setHint("");
      setError(t("admin.geocode.missing"));
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (filled || trimmed.length < 3) return;
    const timer = window.setTimeout(() => {
      void lookup(false);
    }, 700);
    return () => window.clearTimeout(timer);
  }, [trimmed, filled]);

  const crosshair = (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
      <circle cx="9" cy="9" r="5.25" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <path d="M9 1.5v3.2M9 13.3v3.2M1.5 9h3.2M13.3 9h3.2" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 8 }}>
      <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
        <button
          type="button"
          className="admin-btn"
          disabled={busy || trimmed.length < 3}
          onClick={() => void lookup(true)}
          title={t("admin.geocode.suggest")}
          aria-label={t("admin.geocode.suggest")}
          style={
            withAddressInput
              ? {
                  width: 40,
                  height: 40,
                  padding: 0,
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flex: "none",
                }
              : undefined
          }
        >
          {withAddressInput ? crosshair : t("admin.geocode.suggest")}
        </button>
        {withAddressInput ? (
          <input
            type="text"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void lookup(true, address);
              }
            }}
            placeholder={t("admin.geocode.addressPlaceholder")}
            aria-label={t("admin.geocode.addressPlaceholder")}
            style={{ flex: 1, minWidth: 0, height: 40 }}
          />
        ) : null}
      </div>
      {hint ? <p style={{ margin: 0, color: "#166534", fontSize: 13 }}>{hint}</p> : null}
      {error ? <p style={{ margin: 0, color: "#991b1b", fontSize: 13 }}>{error}</p> : null}
    </div>
  );
}
