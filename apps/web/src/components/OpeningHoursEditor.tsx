// src/components/OpeningHoursEditor.tsx
import { useTranslation } from "react-i18next";

export interface OpeningHour {
  dayOfWeek: number; // 0 = Monday, 1 = Tuesday, ..., 6 = Sunday
  isClosed: boolean;
  openTime: string;
  closeTime: string;
}

interface OpeningHoursEditorProps {
  value: OpeningHour[];
  onChange: (hours: OpeningHour[]) => void;
}

const defaultHours: OpeningHour[] = [
  { dayOfWeek: 0, isClosed: false, openTime: "09:00", closeTime: "17:00" },
  { dayOfWeek: 1, isClosed: false, openTime: "09:00", closeTime: "17:00" },
  { dayOfWeek: 2, isClosed: false, openTime: "09:00", closeTime: "17:00" },
  { dayOfWeek: 3, isClosed: false, openTime: "09:00", closeTime: "17:00" },
  { dayOfWeek: 4, isClosed: false, openTime: "09:00", closeTime: "17:00" },
  { dayOfWeek: 5, isClosed: true, openTime: "", closeTime: "" },
  { dayOfWeek: 6, isClosed: true, openTime: "", closeTime: "" },
];

export function OpeningHoursEditor({ value, onChange }: OpeningHoursEditorProps) {
  const { t } = useTranslation();

  // Initialize with default hours if value is empty
  const hours = value.length === 7 ? value : defaultHours;

  const getDayName = (dayOfWeek: number): string => {
    const dayNames: Record<number, string> = {
      0: t("common.dayOfWeek.0"),
      1: t("common.dayOfWeek.1"),
      2: t("common.dayOfWeek.2"),
      3: t("common.dayOfWeek.3"),
      4: t("common.dayOfWeek.4"),
      5: t("common.dayOfWeek.5"),
      6: t("common.dayOfWeek.6"),
    };
    return dayNames[dayOfWeek] || `Day ${dayOfWeek}`;
  };

  const handleDayChange = (
    dayIndex: number,
    field: "isClosed" | "openTime" | "closeTime",
    newValue: boolean | string
  ) => {
    const newHours = [...hours];
    if (field === "isClosed") {
      newHours[dayIndex].isClosed = newValue as boolean;
      if (newValue) {
        newHours[dayIndex].openTime = "";
        newHours[dayIndex].closeTime = "";
      }
    } else {
      newHours[dayIndex][field] = newValue as string;
    }
    onChange(newHours);
  };

  return (
    <div className="admin-opening-hours">
      <p className="admin-opening-hours__hint">{t("common.openingHoursHint")}</p>

      <div className="admin-opening-hours__list">
        {hours.map((hour, index) => (
          <div key={hour.dayOfWeek} className="admin-opening-hours__day">
            <div className="admin-opening-hours__day-name">{getDayName(hour.dayOfWeek)}</div>

            <div className="admin-opening-hours__controls">
              <label className="admin-opening-hours__closed">
                <input
                  type="checkbox"
                  checked={hour.isClosed}
                  onChange={(e) => handleDayChange(index, "isClosed", e.target.checked)}
                />
                <span>{t("common.closed")}</span>
              </label>

              {!hour.isClosed ? (
                <div className="admin-opening-hours__times">
                  <input
                    type="time"
                    className="admin-opening-hours__time"
                    value={hour.openTime}
                    onChange={(e) => handleDayChange(index, "openTime", e.target.value)}
                    aria-label={t("common.openTime")}
                  />
                  <span className="admin-opening-hours__sep" aria-hidden>
                    –
                  </span>
                  <input
                    type="time"
                    className="admin-opening-hours__time"
                    value={hour.closeTime}
                    onChange={(e) => handleDayChange(index, "closeTime", e.target.value)}
                    aria-label={t("common.closeTime")}
                  />
                </div>
              ) : null}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
