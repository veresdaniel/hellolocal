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
  hint?: string;
};

/** Numeric Meta Pixel ID stored beside SEO. Empty inherits or disables, depending on the page. */
export function MetaPixelField({ value, onChange, error, hint }: Props) {
  const { t } = useTranslation();
  return (
    <div style={{ marginTop: 16 }}>
      <label style={labelStyle}>{t("admin.metaPixel.label")}</label>
      <input
        type="text"
        inputMode="numeric"
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/[^\d]/g, ""))}
        placeholder="123456789012345"
        autoComplete="off"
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
        {error || hint || t("admin.metaPixel.hint")}
      </p>
    </div>
  );
}
