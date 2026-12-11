import { useTranslation } from "react-i18next";

type Props = {
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Override the default “Aktív” label. */
  label?: string;
  description?: string;
  disabled?: boolean;
};

/** Plain active flag — same chrome as CrawlableToggle / DomainInput. */
export function AdminActiveToggle({
  checked,
  onChange,
  label,
  description,
  disabled,
}: Props) {
  const { t } = useTranslation();
  return (
    <div className="admin-toggle">
      <label className={`admin-toggle__label${disabled ? " admin-toggle__label--disabled" : ""}`}>
        <input
          type="checkbox"
          className="admin-toggle__input"
          checked={checked}
          disabled={disabled}
          onChange={(e) => {
            if (disabled) return;
            onChange(e.target.checked);
          }}
        />
        <span className="admin-toggle__text">
          <span className="admin-toggle__title">{label || t("common.active")}</span>
          {description ? <span className="admin-toggle__hint">{description}</span> : null}
        </span>
      </label>
    </div>
  );
}
