import type { CSSProperties } from "react";
import { useTranslation } from "react-i18next";

const labelStyle: CSSProperties = {
  display: "block",
  marginBottom: 8,
  fontSize: "clamp(15px, 3.5vw, 16px)",
  fontWeight: 600,
  color: "var(--admin-muted, #475569)",
};

type Props = {
  value: string;
  onChange: (value: string) => void;
  error?: string | null;
};

/** Private Facebook App Secret for this region's Graph scrape. Not rendered on public pages. */
export function FbAppSecretField({ value, onChange, error }: Props) {
  const { t } = useTranslation();
  return (
    <div style={{ marginTop: 16 }}>
      <label style={labelStyle}>{t("admin.fbAppSecret.label")}</label>
      <input
        type="password"
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/\s/g, ""))}
        autoComplete="new-password"
        spellCheck={false}
        style={{
          display: "block",
          width: "100%",
          maxWidth: 360,
          padding: 12,
          fontSize: 16,
          border: error ? "1px solid #dc2626" : "1px solid #ddd",
          borderRadius: 6,
          boxSizing: "border-box",
        }}
      />
      <p style={{ margin: "6px 0 0", color: error ? "#dc2626" : "#6b7280", fontSize: 13 }}>
        {error || t("admin.fbAppSecret.hint")}
      </p>
    </div>
  );
}
