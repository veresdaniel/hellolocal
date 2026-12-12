/**
 * Draggable floating dock on the explore map: places, events, services, and filters.
 * Remembers position in localStorage (separate keys for mobile vs desktop).
 */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { getEvents, getPlaces, getPlatformSettings, type Event } from "../api/places.api";
import type { Place } from "../types/place";
import { useRouteCtx } from "../app/useRouteCtx";
import { buildUrl } from "../app/urls";
import { placeEntityPath } from "../app/entityPaths";
import {
  FilterControls,
  activeFilterCount,
  clearFilters,
  type FilterControlProps,
} from "./FilterControls";
import "../styles/map-dock.css";
import { formatDate } from "../utils/formatDateTime";

type Panel = "places" | "events" | "services" | "filters" | null;
type Point = { left: number; top: number };

const MOBILE_MQ = "(max-width: 767px)";
const POS_KEY = "map-dock-pos";

function storageKey(mobile: boolean) {
  return mobile ? `${POS_KEY}-mobile` : POS_KEY;
}

function readPosition(mobile: boolean): Point | null {
  try {
    const raw = localStorage.getItem(storageKey(mobile));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Point;
    if (typeof parsed.left === "number" && typeof parsed.top === "number") return parsed;
  } catch {
    return null;
  }
  return null;
}

function savePosition(mobile: boolean, pos: Point) {
  localStorage.setItem(storageKey(mobile), JSON.stringify(pos));
}

function clampPosition(
  pos: Point,
  parentWidth: number,
  parentHeight: number,
  width: number,
  height: number
): Point {
  const maxLeft = Math.max(8, parentWidth - width - 8);
  const maxTop = Math.max(8, parentHeight - Math.min(height, parentHeight - 16) - 8);
  return {
    left: Math.min(Math.max(8, pos.left), maxLeft),
    top: Math.min(Math.max(8, pos.top), maxTop),
  };
}

function upcomingEvents(data: Event[]) {
  const now = new Date();
  const filtered = data.filter((event) => {
    if (event.showOnMap === false) return false;
    if (event.endDate) return new Date(event.endDate) >= now;
    return new Date(event.startDate) >= now;
  });

  const seenById = new Map<string, Event>();
  const seenBySlug = new Map<string, Event>();
  filtered.forEach((event) => {
    const hasValidSlug = !!event.slug && event.slug !== event.id;
    const existingById = seenById.get(event.id);
    if (existingById) {
      const existingHasValidSlug = !!existingById.slug && existingById.slug !== existingById.id;
      if (hasValidSlug && !existingHasValidSlug) {
        seenById.set(event.id, event);
        seenBySlug.set(event.slug, event);
      }
      return;
    }
    if (hasValidSlug) {
      const existingBySlug = seenBySlug.get(event.slug);
      if (existingBySlug) {
        const existingHasValidSlug =
          !!existingBySlug.slug && existingBySlug.slug !== existingBySlug.id;
        if (!existingHasValidSlug) {
          seenById.delete(existingBySlug.id);
          seenById.set(event.id, event);
          seenBySlug.set(event.slug, event);
        }
        return;
      }
      seenBySlug.set(event.slug, event);
    }
    seenById.set(event.id, event);
  });

  return Array.from(seenById.values()).sort((a, b) => {
    if (a.isPinned && !b.isPinned) return -1;
    if (!a.isPinned && b.isPinned) return 1;
    return new Date(a.startDate).getTime() - new Date(b.startDate).getTime();
  });
}

/** Explore-map floating control dock; forwards filter props to {@link FilterControls}. */
export function MapDock(
  props: FilterControlProps & {
    onPanelChange?: (panel: Panel) => void;
    /** When set, the parent owns which panel is open (so a pin click can close it). */
    panel?: Panel;
    onListView?: () => void;
    /** When set, skip the region places fetch and use these rows (collection map). */
    placesOverride?: Place[];
    /** When set, skip the region events fetch and use these rows. */
    eventsOverride?: Event[];
    /** When set, skip the region services fetch and use these rows. */
    servicesOverride?: Place[];
    /** Replace the default filter chips (e.g. collection search). */
    filtersChildren?: ReactNode;
    /** Extra active-filter badge count when using custom filtersChildren. */
    extraFilterCount?: number;
    /** Called with clearFilters when the filters panel clear button is pressed. */
    onClearFilters?: () => void;
  }
) {
  const {
    onPanelChange,
    panel: panelProp,
    onListView,
    placesOverride,
    eventsOverride,
    servicesOverride,
    filtersChildren,
    extraFilterCount = 0,
    onClearFilters,
    ...filters
  } = props;
  const { t, i18n } = useTranslation();
  const { siteKey } = useRouteCtx();
  const [panelState, setPanelState] = useState<Panel>(null);
  const panel = panelProp !== undefined ? panelProp : panelState;
  const setPanel = (value: Panel) => {
    setPanelState(value);
    onPanelChange?.(value);
  };
  const [pos, setPos] = useState<Point | null>(null);
  const [mobile, setMobile] = useState(false);
  const [dragging, setDragging] = useState(false);
  const dockRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<Panel>(null);
  const dragRef = useRef<{
    id: number;
    x: number;
    y: number;
    left: number;
    top: number;
    moved: boolean;
  } | null>(null);
  const suppressClick = useRef(false);
  panelRef.current = panel;
  const filterCount = activeFilterCount(filters) + extraFilterCount;

  useLayoutEffect(() => {
    let lastMobile = window.matchMedia(MOBILE_MQ).matches;
    let placed = false;
    const place = () => {
      const dock = dockRef.current;
      const parent = dock?.parentElement;
      if (!dock || !parent || dragRef.current) return;
      const isMobile = window.matchMedia(MOBILE_MQ).matches;
      const crossed = placed && isMobile !== lastMobile;
      lastMobile = isMobile;
      placed = true;
      setMobile(isMobile);
      // Mobile: CSS pins the dock edge-to-edge at the bottom (no drag position).
      if (isMobile) {
        setPos(null);
        return;
      }
      const saved = readPosition(false);
      // No saved drag: CSS keeps the bar in the top-right as its width changes.
      if (!saved || crossed) {
        setPos(null);
        return;
      }
      const parentBox = parent.getBoundingClientRect();
      const width = dock.offsetWidth || 360;
      const height = dock.offsetHeight || 56;
      setPos(clampPosition(saved, parentBox.width, parentBox.height, width, height));
    };
    place();
    window.addEventListener("resize", place);
    const dock = dockRef.current;
    const observer = dock ? new ResizeObserver(place) : null;
    if (dock) observer?.observe(dock);
    return () => {
      window.removeEventListener("resize", place);
      observer?.disconnect();
    };
  }, []);

  useLayoutEffect(() => {
    const dock = dockRef.current;
    if (!dock) return;
    if (mobile || !panel) {
      dock.style.removeProperty("--map-dock-panel-max");
      return;
    }
    const parent = dock.parentElement;
    const bar = dock.querySelector<HTMLElement>(".map-dock__bar");
    if (!parent || !bar) return;
    const available = bar.getBoundingClientRect().right - parent.getBoundingClientRect().left - 16;
    dock.style.setProperty(
      "--map-dock-panel-max",
      `${Math.max(240, Math.min(440, available))}px`
    );
  }, [mobile, panel, pos]);

  const { data: platformSettings } = useQuery({
    queryKey: ["platformSettings", props.lang, siteKey],
    queryFn: () => getPlatformSettings(props.lang, siteKey),
    staleTime: 5 * 60 * 1000,
  });

  const useEventsOverride = eventsOverride !== undefined;
  const useServicesOverride = servicesOverride !== undefined;
  const usePlacesOverride = placesOverride !== undefined;

  const { data: eventsFetched = [], isLoading: eventsLoading } = useQuery({
    queryKey: ["events", props.lang, siteKey],
    queryFn: () => getEvents(props.lang, siteKey ?? "", undefined, undefined, 100, 0),
    staleTime: 5 * 60 * 1000,
    select: upcomingEvents,
    refetchInterval: useEventsOverride ? false : 5 * 60 * 1000,
    enabled: !useEventsOverride,
  });
  const events = useEventsOverride ? eventsOverride : eventsFetched;
  const isLoading = useEventsOverride ? false : eventsLoading;

  const { data: servicesFetched = [], isLoading: servicesLoadingFetched } = useQuery({
    queryKey: ["places", props.lang, siteKey, "service"],
    queryFn: () =>
      getPlaces(props.lang, siteKey ?? "", undefined, undefined, undefined, 200, 0, "service"),
    staleTime: 5 * 60 * 1000,
    select: (rows: Place[]) => rows.filter((place) => place.categoryKind === "service"),
    enabled: !useServicesOverride,
  });
  const services = useServicesOverride ? servicesOverride : servicesFetched;
  const servicesLoading = useServicesOverride ? false : servicesLoadingFetched;

  const { data: placesFetched = [], isLoading: placesLoadingFetched } = useQuery({
    queryKey: ["places", props.lang, siteKey, "place"],
    queryFn: () =>
      getPlaces(props.lang, siteKey ?? "", undefined, undefined, undefined, 200, 0, "place"),
    staleTime: 5 * 60 * 1000,
    select: (rows: Place[]) => rows.filter((place) => (place.categoryKind ?? "place") !== "service"),
    enabled: !usePlacesOverride,
  });
  const places = usePlacesOverride ? placesOverride : placesFetched;
  const placesLoading = usePlacesOverride ? false : placesLoadingFetched;

  useEffect(() => {
    if (panel === "places" && !placesLoading && places.length === 0) setPanel(null);
    if (panel === "events" && !isLoading && events.length === 0) setPanel(null);
    if (panel === "services" && !servicesLoading && services.length === 0) setPanel(null);
  }, [panel, placesLoading, places.length, isLoading, events.length, servicesLoading, services.length]);

  const open = (next: Exclude<Panel, null>) => {
    if (suppressClick.current) {
      suppressClick.current = false;
      return;
    }
    const value = panel === next ? null : next;
    setPanel(value);
    props.onPanelChange?.(value);
  };

  const mobileRef = useRef(mobile);
  mobileRef.current = mobile;

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    // Mobile dock is CSS-pinned; desktop only is draggable.
    if (event.button !== 0 || !pos || mobileRef.current) return;
    dragRef.current = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      left: pos.left,
      top: pos.top,
      moved: false,
    };
  };

  useEffect(() => {
    const onPointerMove = (event: PointerEvent) => {
      const drag = dragRef.current;
      const parent = dockRef.current?.parentElement;
      if (!drag || drag.id !== event.pointerId || !parent) return;
      const dx = event.clientX - drag.x;
      const dy = event.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) < 6) return;
      drag.moved = true;
      setDragging(true);
      const parentBox = parent.getBoundingClientRect();
      if (mobileRef.current) return;
      const width = dockRef.current?.offsetWidth || 320;
      const height = dockRef.current?.offsetHeight || 56;
      const next = clampPosition(
        {
          left: drag.left + dx,
          top: drag.top + dy,
        },
        parentBox.width,
        parentBox.height,
        width,
        height
      );
      setPos(next);
    };
    const onPointerUp = (event: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag || drag.id !== event.pointerId) return;
      dragRef.current = null;
      setDragging(false);
      if (!drag.moved) return;
      suppressClick.current = true;
      window.setTimeout(() => {
        suppressClick.current = false;
      }, 0);
      if (mobileRef.current) return;
      const parent = dockRef.current?.parentElement;
      if (!parent) return;
      const parentBox = parent.getBoundingClientRect();
      const width = dockRef.current?.offsetWidth || 320;
      const height = dockRef.current?.offsetHeight || 56;
      const next = clampPosition(
        {
          left: drag.left + (event.clientX - drag.x),
          top: drag.top + (event.clientY - drag.y),
        },
        parentBox.width,
        parentBox.height,
        width,
        height
      );
      setPos(next);
      savePosition(false, next);
    };
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
    };
  }, []);

  const panelTitle =
    panel === "filters"
      ? t("public.filtersTitle")
      : panel === "services"
        ? t("public.servicesTab")
        : panel === "places"
          ? t("public.placesTab")
          : t("public.events");

  const placeRows = (rows: Place[]) =>
    rows.map((place) => {
      const body = (
        <span className="map-dock__event-body">
          <strong>{place.name}</strong>
          {place.category && <span className="map-dock__meta">{place.category}</span>}
        </span>
      );
      const hasValidSlug = !!place.slug && place.slug !== place.id;
      if (!hasValidSlug) {
        return (
          <div key={place.id} className="map-dock__event">
            {body}
          </div>
        );
      }
      return (
        <Link
          key={place.id}
          className="map-dock__event"
          to={buildUrl({
            lang: props.lang,
            siteKey: place.siteKey || siteKey,
            path: placeEntityPath(props.lang, place.slug, place.townSlug),
          })}
        >
          {body}
        </Link>
      );
    });

  return (
    <div
      ref={dockRef}
      className={`map-dock${mobile ? " map-dock--mobile" : ""}${dragging ? " is-dragging" : ""}${panel ? " is-open" : ""}`}
      style={
        !mobile && pos
          ? {
              left: pos.left,
              top: pos.top,
              right: "auto",
              bottom: "auto",
            }
          : undefined
      }
    >
      <div
        className="map-dock__bar"
        role="toolbar"
        aria-label={t("public.mapDock.label", { defaultValue: "Térkép eszközök" })}
        onPointerDown={onPointerDown}
      >
        <span className="map-dock__grip" aria-hidden="true" />
        {!placesLoading && places.length > 0 && (
          <button
            type="button"
            className="map-dock__tab"
            aria-pressed={panel === "places"}
            onClick={() => open("places")}
          >
            <span className="map-dock__tab-label">{t("public.placesTab")}</span>
            <span className="map-dock__count">{places.length}</span>
          </button>
        )}
        {!isLoading && events.length > 0 && (
          <button
            type="button"
            className="map-dock__tab"
            aria-pressed={panel === "events"}
            onClick={() => open("events")}
          >
            <span className="map-dock__tab-label">{t("public.events")}</span>
            <span className="map-dock__count">{events.length}</span>
          </button>
        )}
        {!servicesLoading && services.length > 0 && (
          <button
            type="button"
            className="map-dock__tab"
            aria-pressed={panel === "services"}
            onClick={() => open("services")}
          >
            <span className="map-dock__tab-label">{t("public.servicesTab")}</span>
            <span className="map-dock__count">{services.length}</span>
          </button>
        )}
        <button
          type="button"
          className="map-dock__tab"
          aria-pressed={panel === "filters"}
          onClick={() => open("filters")}
        >
          <span className="map-dock__tab-label">{t("public.filtersTitle")}</span>
          {filterCount > 0 && <span className="map-dock__count">{filterCount}</span>}
        </button>
        {onListView && (
          <>
            <span className="map-dock__split" aria-hidden="true" />
            <button type="button" className="map-dock__tab map-dock__tab--view" onClick={onListView}>
              <span className="map-dock__tab-label">{t("public.listView")}</span>
            </button>
          </>
        )}
      </div>

      {panel && (
        <div
          className="map-dock__panel"
          role="region"
          aria-label={panelTitle}
        >
          <div className="map-dock__panel-head">
            <h2>{panelTitle}</h2>
            {panel === "filters" && filterCount > 0 ? (
              <button
                type="button"
                className="map-dock__clear"
                onClick={() => {
                  clearFilters(filters);
                  onClearFilters?.();
                }}
              >
                {t("public.filters.clear")}
              </button>
            ) : (
              <button
                type="button"
                className="map-dock__close"
                aria-label={t("public.close", {
                  defaultValue: i18n.language === "hu" ? "Bezárás" : "Close",
                })}
                onClick={() => {
                  setPanel(null);
                  props.onPanelChange?.(null);
                }}
              >
                ×
              </button>
            )}
          </div>

          {panel === "filters" ? (
            filtersChildren ?? <FilterControls {...filters} />
          ) : panel === "services" ? (
            servicesLoading ? (
              <p className="map-dock__empty">{t("common.loading")}</p>
            ) : services.length === 0 ? (
              <p className="map-dock__empty">{t("public.noServices")}</p>
            ) : (
              <div className="map-dock__events">{placeRows(services)}</div>
            )
          ) : panel === "places" ? (
            placesLoading ? (
              <p className="map-dock__empty">{t("common.loading")}</p>
            ) : places.length === 0 ? (
              <p className="map-dock__empty">{t("public.noPlaces")}</p>
            ) : (
              <div className="map-dock__events">{placeRows(places)}</div>
            )
          ) : isLoading ? (
            <p className="map-dock__empty">{t("common.loading")}</p>
          ) : events.length === 0 ? (
            <p className="map-dock__empty">{t("public.noEvents")}</p>
          ) : (
            <div className="map-dock__events">
              {events.map((event) => {
                const image =
                  event.heroImage?.trim() ||
                  platformSettings?.defaultEventPlaceholderCardImage?.trim() ||
                  "";
                const when = formatDate(event.startDate, props.lang, {
                  month: "short",
                  day: "numeric",
                  hour: "2-digit",
                  minute: "2-digit",
                });
                const body = (
                  <>
                    {image ? (
                      <span
                        className="map-dock__photo"
                        style={{ backgroundImage: `url(${image})` }}
                      />
                    ) : (
                      <span className="map-dock__photo" />
                    )}
                    <span className="map-dock__event-body">
                      {event.isPinned && (
                        <span className="map-dock__pin">{t("public.featured")}</span>
                      )}
                      <strong>{event.name}</strong>
                      <span className="map-dock__meta">{when}</span>
                      {event.placeName && <span className="map-dock__meta">{event.placeName}</span>}
                    </span>
                  </>
                );
                const hasValidSlug = !!event.slug && event.slug !== event.id;
                if (!hasValidSlug) {
                  return (
                    <div key={event.id} className="map-dock__event">
                      {body}
                    </div>
                  );
                }
                return (
                  <Link
                    key={event.id}
                    className="map-dock__event"
                    to={buildUrl({
                      lang: props.lang,
                      siteKey: event.siteKey || siteKey,
                      path: `event/${event.slug}`,
                    })}
                  >
                    {body}
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
