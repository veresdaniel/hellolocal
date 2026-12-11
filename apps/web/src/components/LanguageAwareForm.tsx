// src/components/LanguageAwareForm.tsx
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { CSSProperties, ReactNode } from "react";
import { type Lang } from "../types/enums";
import { useContentLanguages } from "../hooks/useContentLanguages";
import { languageLabel } from "../utils/langFields";

interface LanguageAwareFormProps {
  children: (selectedLang: Lang) => ReactNode;
  defaultLang?: Lang;
  /**
   * Replace the default language row. Receives the ready-to-use language
   * `<select>` and the active lang (e.g. put Nyelv beside Hatókör).
   */
  header?: (languageSelect: ReactNode, selectedLang: Lang) => ReactNode;
}

const selectStyle: CSSProperties = {
  padding: "8px 32px 8px 12px",
  border: "1px solid #ddd",
  borderRadius: 4,
  fontSize: 16,
  lineHeight: 1.4,
  minWidth: "10rem",
  width: "max-content",
  maxWidth: "100%",
  minHeight: "2.5rem",
  background: "white",
  cursor: "pointer",
  boxSizing: "border-box",
  flexShrink: 0,
};

export function LanguageAwareForm({
  children,
  defaultLang = "hu",
  header,
}: LanguageAwareFormProps) {
  const { t, i18n } = useTranslation();
  const languages = useContentLanguages();
  const [selectedLang, setSelectedLang] = useState<Lang>(defaultLang);
  const activeLang = languages.includes(selectedLang) ? selectedLang : languages[0] || defaultLang;

  const languageSelect = (
    <select
      value={activeLang}
      onChange={(e) => setSelectedLang(e.target.value as Lang)}
      aria-label={t("admin.language")}
      style={selectStyle}
    >
      {languages.map((lang) => (
        <option key={lang} value={lang}>
          {t(`admin.languageNames.${lang}`, {
            defaultValue: languageLabel(lang, i18n.language),
          })}
        </option>
      ))}
    </select>
  );

  return (
    <div>
      {header ? (
        header(languageSelect, activeLang)
      ) : (
        <div style={{ marginBottom: 16, display: "flex", alignItems: "center", gap: 12 }}>
          <label
            style={{
              fontWeight: 600,
              fontSize: "clamp(14px, 3.5vw, 16px)",
              color: "var(--admin-muted, #475569)",
              fontFamily:
                "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
            }}
          >
            {t("admin.language")}:
          </label>
          {languageSelect}
        </div>
      )}
      {children(activeLang)}
    </div>
  );
}
