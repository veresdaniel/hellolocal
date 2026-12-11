/**
 * Domain input with enable checkbox — shared admin field chrome.
 */

import { useId, type CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import { LanguageSelectOptions } from "./LanguageSelectOptions";

export interface DomainInputProps {
  value: string;
  onChange: (value: string) => void;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  /** Language this hostname opens in. Shown when onLangChange is set. */
  lang?: string;
  onLangChange?: (lang: string) => void;
  label?: string;
  placeholder?: string;
  error?: string;
  style?: CSSProperties;
  required?: boolean;
}

export function DomainInput({
  value,
  onChange,
  checked,
  onCheckedChange,
  lang,
  onLangChange,
  label,
  placeholder,
  error,
  style,
  required = false,
}: DomainInputProps) {
  const { t } = useTranslation();
  const hasError = !!error;
  const reactId = useId();
  const checkboxId = `${reactId}-domain-checkbox`;
  const inputId = `${reactId}-domain-input`;
  const errorId = `${reactId}-domain-error`;
  const hintId = `${reactId}-domain-hint`;
  const fieldLabel = label || t("admin.domainInput.label") || "Custom domain";
  const defaultPlaceholder =
    t("admin.domainInput.placeholder") || "example.com (opcionális egyedi domain)";

  return (
    <div className="admin-field admin-field--lg admin-domain-field" style={style}>
      <div className="admin-toggle" style={{ marginBottom: 8 }}>
        <label className="admin-toggle__label" htmlFor={checkboxId}>
          <input
            type="checkbox"
            id={checkboxId}
            className="admin-toggle__input"
            checked={checked}
            onChange={(e) => onCheckedChange(e.target.checked)}
          />
          <span className="admin-toggle__text">
            <span className="admin-toggle__title">{fieldLabel}</span>
          </span>
        </label>
      </div>
      <label htmlFor={inputId} className="hl-visually-hidden">
        {fieldLabel}
      </label>
      <input
        id={inputId}
        type="text"
        className={hasError ? "admin-input--error" : undefined}
        value={checked ? value : ""}
        onChange={(e) => onChange(e.target.value)}
        disabled={!checked}
        placeholder={checked ? placeholder || defaultPlaceholder : defaultPlaceholder}
        required={required && checked}
        aria-invalid={hasError || undefined}
        aria-describedby={hasError ? errorId : !checked ? hintId : undefined}
      />
      {checked && onLangChange ? (
        <label className="admin-domain-field__lang">
          <span>{t("admin.domainInput.language")}</span>
          <select
            value={lang || "hu"}
            onChange={(e) => onLangChange(e.target.value)}
            aria-label={t("admin.domainInput.language")}
          >
            <LanguageSelectOptions variant="endonym" codes={["hu", "en", "de"]} />
          </select>
        </label>
      ) : null}
      {error ? (
        <div id={errorId} role="alert" className="admin-field__error">
          {error}
        </div>
      ) : null}
      {!error && !checked ? (
        <div id={hintId} className="admin-field__hint">
          {t("admin.domainInput.disabledHint") ||
            "Kapcsold be a checkbox-ot az egyedi domain megadásához"}
        </div>
      ) : null}
    </div>
  );
}
