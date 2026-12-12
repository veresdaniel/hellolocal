import { useEffect, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { HAS_MULTIPLE_SITES, type Lang} from "../app/config";
import { useSiteContext } from "../app/site/useSiteContext";
import { getPlaces } from "../api/places.api";
import { useFiltersStore } from "../stores/useFiltersStore";
import { comparePriceLabels, visitorPriceLabel } from "../utils/priceLabel";
import "../styles/public-skeleton.css";

export interface FilterControlProps {
  lang: Lang;
  selectedCategories: string[];
  selectedPriceBands: string[];
  onCategoriesChange: (categories: string[]) => void;
  onPriceBandsChange: (priceBands: string[]) => void;
  isOpenNow: boolean;
  hasEventToday: boolean;
  within30Minutes: boolean;
  rainSafe: boolean;
  onOpenNowChange: (value: boolean) => void;
  onHasEventTodayChange: (value: boolean) => void;
  onWithin30MinutesChange: (value: boolean) => void;
  onRainSafeChange: (value: boolean) => void;
  /** List pages: Helyek / Szolgáltatások / Események. Null means neither chip is on. */
  section?: "places" | "services" | "events" | null;
  onSectionChange?: (section: "places" | "services" | "events" | null) => void;
}

export function activeFilterCount(props: FilterControlProps) {
  return (
    props.selectedCategories.length +
    props.selectedPriceBands.length +
    Number(props.isOpenNow) +
    Number(props.hasEventToday) +
    Number(props.within30Minutes) +
    Number(props.rainSafe)
  );
}

export function clearFilters(props: FilterControlProps) {
  props.onCategoriesChange([]);
  props.onPriceBandsChange([]);
  props.onOpenNowChange(false);
  props.onHasEventTodayChange(false);
  props.onWithin30MinutesChange(false);
  props.onRainSafeChange(false);
}

function toggle(list: string[], id: string, onChange: (next: string[]) => void) {
  onChange(list.includes(id) ? list.filter((item) => item !== id) : [...list, id]);
}

export function FilterControls(props: FilterControlProps) {
  const { t } = useTranslation();
  const { siteKey } = useSiteContext();
  const effectiveSiteKey = HAS_MULTIPLE_SITES ? siteKey : undefined;
  const userLocation = useFiltersStore((state) => state.userLocation);

  const { data: places, isPending: isPlacesPending } = useQuery({
    queryKey: ["places", props.lang, effectiveSiteKey, [], []],
    queryFn: () => getPlaces(props.lang, effectiveSiteKey || "", undefined, undefined),
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
    enabled: !!props.lang && !!effectiveSiteKey,
  });
  const showFilterSkeletons = isPlacesPending && !!effectiveSiteKey;

  const categories = useMemo(() => {
    if (!places || !Array.isArray(places)) return [];
    const names = new Set<string>();
    places.forEach((place) => {
      if (place.categoryKind === "service") return;
      if (place.category) names.add(place.category);
    });
    return Array.from(names).map((name) => ({ id: name, name }));
  }, [places]);

  const priceBands = useMemo(() => {
    if (!places || !Array.isArray(places)) return [];
    const bands = new Map<string, { id: string; name: string }>();
    places.forEach((place) => {
      if (!place.priceBand) return;
      const id = place.priceBandId || place.priceBand;
      if (!bands.has(id)) bands.set(id, { id, name: visitorPriceLabel(place.priceBand) });
    });
    return Array.from(bands.values()).sort((a, b) => comparePriceLabels(a.name, b.name));
  }, [places]);

  useEffect(() => {
    if (showFilterSkeletons) return;
    if (categories.length < 2 && props.selectedCategories.length > 0) {
      props.onCategoriesChange([]);
    }
    if (priceBands.length < 2 && props.selectedPriceBands.length > 0) {
      props.onPriceBandsChange([]);
    }
    // Drop the hidden Helyek section once category chips take its place.
    if (categories.length > 1 && props.section === "places") {
      props.onSectionChange?.(null);
    }
  }, [
    showFilterSkeletons,
    categories.length,
    priceBands.length,
    props.selectedCategories.length,
    props.selectedPriceBands.length,
    props.section,
    props.onCategoriesChange,
    props.onPriceBandsChange,
    props.onSectionChange,
  ]);

  const quick = [
    {
      key: "open",
      label: t("public.filters.openNow"),
      pressed: props.isOpenNow,
      onClick: () => props.onOpenNowChange(!props.isOpenNow),
    },
    {
      key: "today",
      label: t("public.filters.eventToday"),
      pressed: props.hasEventToday,
      onClick: () => props.onHasEventTodayChange(!props.hasEventToday),
    },
    ...(userLocation
      ? [
          {
            key: "walk",
            label: t("public.filters.within10MinutesWalk"),
            pressed: props.within30Minutes,
            onClick: () => props.onWithin30MinutesChange(!props.within30Minutes),
          },
        ]
      : []),
    {
      key: "rain",
      label: t("public.filters.rainSafe"),
      pressed: props.rainSafe,
      onClick: () => props.onRainSafeChange(!props.rainSafe),
    },
  ];

  return (
    <div className="map-dock__filter-row">
      {showFilterSkeletons ? (
        <div className="map-dock__filter-group" aria-hidden="true">
          {[96, 112, 88, 104].map((width, i) => (
            <span
              key={`filter-skel-${i}`}
              className="map-dock__chip hl-skel"
              style={{
                width,
                pointerEvents: "none",
                borderColor: "transparent",
                color: "transparent",
              }}
            >
              &nbsp;
            </span>
          ))}
        </div>
      ) : categories.length > 1 ? (
        <div className="map-dock__filter-group">
          {categories.map((category) => (
            <button
              key={category.id}
              type="button"
              className="map-dock__chip"
              aria-pressed={props.selectedCategories.includes(category.id)}
              onClick={() =>
                toggle(props.selectedCategories, category.id, props.onCategoriesChange)
              }
            >
              {category.name}
            </button>
          ))}
        </div>
      ) : null}
      {props.onSectionChange && (
        <div className="map-dock__filter-group map-dock__filter-group--kind">
          {(["places", "services", "events"] as const)
            // Categories already scope the place list, so Helyek is redundant next to them.
            .filter((key) => key !== "places" || categories.length <= 1)
            .map((key) => (
            <button
              key={key}
              type="button"
              className="map-dock__chip"
              aria-pressed={props.section === key}
              onClick={() => props.onSectionChange?.(props.section === key ? null : key)}
            >
              {t(
                key === "places"
                  ? "public.placesTab"
                  : key === "services"
                    ? "public.servicesTab"
                    : "public.events"
              )}
            </button>
          ))}
        </div>
      )}
      <div className="map-dock__filter-group map-dock__filter-group--quick">
        {quick.map((chip) => (
          <button
            key={chip.key}
            type="button"
            className="map-dock__chip"
            aria-pressed={chip.pressed}
            onClick={chip.onClick}
          >
            {chip.label}
          </button>
        ))}
      </div>
      {showFilterSkeletons ? (
        <div className="map-dock__filter-group" aria-hidden="true">
          <span className="map-dock__chip-label">{t("public.filters.price")}</span>
          {[56, 48, 64].map((width, i) => (
            <span
              key={`price-skel-${i}`}
              className="map-dock__chip hl-skel"
              style={{
                width,
                pointerEvents: "none",
                borderColor: "transparent",
                color: "transparent",
              }}
            >
              &nbsp;
            </span>
          ))}
        </div>
      ) : priceBands.length > 1 ? (
        <div className="map-dock__filter-group">
          <span className="map-dock__chip-label">{t("public.filters.price")}</span>
          {priceBands.map((band) => (
            <button
              key={band.id}
              type="button"
              className="map-dock__chip"
              aria-pressed={props.selectedPriceBands.includes(band.id)}
              onClick={() => toggle(props.selectedPriceBands, band.id, props.onPriceBandsChange)}
            >
              {band.name}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
