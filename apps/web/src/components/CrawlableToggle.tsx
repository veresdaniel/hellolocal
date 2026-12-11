import { useTranslation } from "react-i18next";

export function CrawlableToggle({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="admin-toggle">
      <label className="admin-toggle__label">
        <input
          type="checkbox"
          className="admin-toggle__input"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
        />
        <span className="admin-toggle__text">
          <span className="admin-toggle__title">{t("admin.isCrawlable")}</span>
          <span className="admin-toggle__hint">{t("admin.isCrawlableDescription")}</span>
        </span>
      </label>
    </div>
  );
}
