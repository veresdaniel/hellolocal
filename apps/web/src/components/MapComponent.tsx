/**
 * Public / admin MapLibre map: place markers, user geolocation, distance/route
 * overlays, and filter-aware marker cards. Used by explore and detail pages.
 */
// src/components/MapComponent.tsx
import {
  useState,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useMemo,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { flushSync } from "react-dom";
import { useTranslation } from "react-i18next";
import { Map as ReactMapGl, Marker, Source, Layer } from "react-map-gl/maplibre";
import type { MapRef } from "react-map-gl/maplibre";
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import "../lib/maplibreWorker";
import "../styles/map-markers.css";
import { MAX_DISTANCE_KM } from "../app/config";
import { useToast } from "../contexts/ToastContext";
import { useFiltersStore } from "../stores/useFiltersStore";
import { useLiveUserGeolocation } from "../hooks/useLiveUserGeolocation";
import { GEO_FRESH, coordsFromPosition } from "../lib/geolocation";
import { sanitizeImageUrl } from "../utils/urlValidation";
import { preferModernImageUrl } from "../seo/cloudinaryImage";
import { devLog } from "../lib/devLog";
import {
  VINTAGE_WINE_REGION_STYLE_ID,
  vintageWineRegionStyle,
} from "../lib/mapStyles/vintageWineRegion";

/** Declarative react-map-gl Source/Layer ids for the Navigáció polyline. */
const ROUTE_SOURCE_ID = "hl-navigation-route";
const ROUTE_LAYER_ID = "hl-navigation-route-line";

const ROUTE_LINE_LAYOUT = {
  "line-join": "round" as const,
  "line-cap": "round" as const,
};

const ROUTE_LINE_PAINT = {
  "line-color": "#2563eb",
  "line-width": 5,
  "line-opacity": 0.92,
};

function buildRouteGeoJson(coordinates: number[][]) {
  return {
    type: "FeatureCollection" as const,
    features: [
      {
        type: "Feature" as const,
        properties: {},
        geometry: {
          type: "LineString" as const,
          coordinates,
        },
      },
    ],
  };
}

interface MapComponentProps {
  latitude: number | null;
  longitude: number | null;
  onLocationChange?: (lat: number, lng: number) => void;
  onZoomChange?: (zoom: number) => void;
  markers?: Array<{
    id: string;
    lat: number;
    lng: number;
    name?: string;
    category?: string | null;
    /** Place, service, or event — picks the pin glyph. */
    kind?: "place" | "event" | "service";
    /** Category color from admin, when the place has one. */
    categoryColor?: string | null;
    /** One-line plain text for the side card. */
    summary?: string | null;
    /** Event date label, already formatted. */
    when?: string | null;
    /** Optional map-card image; falls back to cardImage, then heroImage. */
    mapImage?: string | null;
    cardImage?: string | null;
    heroImage?: string | null;
    onClick?: () => void;
    distance?: number; // Distance in km from user location
    walkingTime?: number; // Walking time in minutes
    cyclingTime?: number; // Cycling time in minutes
    isRouteDistance?: boolean; // Whether distance is based on route or straight-line
  }>;
  userLocation?: { lat: number; lng: number } | null; // User's current location
  showRoutes?: boolean; // Whether to show routes to markers
  height?: number | string;
  interactive?: boolean;
  defaultZoom?: number;
  mapStyle?: "default" | "hand-drawn" | "pastel";
  hideLocationButton?: boolean; // Hide the "show my location" button (for admin pages)
  /** Open map dock panel. While set, the side card stays closed. */
  dockPanel?: string | null;
  /** Close the dock panel when a pin is chosen, so the two cards do not stack. */
  onDismissDock?: () => void;
  /** Fired once the MapLibre style is on screen so the page can fetch pins. */
  onStyleReady?: () => void;
  /** Shown in the side card until a marker is chosen (region, town, or open event). */
  spotlight?: {
    title: string;
    kicker?: string | null;
    summary?: string | null;
    image?: string | null;
    onOpen?: () => void;
  } | null;
}

// Constants for distance calculations
const EARTH_RADIUS_KM = 6371; // Earth's radius in kilometers
const DEGREES_TO_RADIANS = Math.PI / 180;

// Helper function to calculate distance in km using Haversine formula
const calculateDistance = (lat1: number, lng1: number, lat2: number, lng2: number): number => {
  const dLat = (lat2 - lat1) * DEGREES_TO_RADIANS;
  const dLng = (lng2 - lng1) * DEGREES_TO_RADIANS;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * DEGREES_TO_RADIANS) *
      Math.cos(lat2 * DEGREES_TO_RADIANS) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_KM * c;
};

// Constants for distance formatting
const METERS_PER_KM = 1000;
const DISTANCE_THRESHOLD_KM = 1; // Show meters if distance is less than this

// Helper function to format distance
const formatDistance = (distance: number): string => {
  if (distance < DISTANCE_THRESHOLD_KM) {
    return `${Math.round(distance * METERS_PER_KM)} m`;
  }
  return `${distance.toFixed(1)} km`;
};

// Constants for travel time calculations
const WALKING_SPEED_KMH = 5; // Average walking speed in km/h
const CYCLING_SPEED_KMH = 15; // Average cycling speed in km/h
const MINUTES_PER_HOUR = 60;

// Helper function to calculate walking time (average walking speed: 5 km/h = 83.33 m/min)
const calculateWalkingTime = (distanceKm: number): number => {
  const timeHours = distanceKm / WALKING_SPEED_KMH;
  return timeHours * MINUTES_PER_HOUR;
};

// Helper function to calculate cycling time (average cycling speed: 15 km/h)
const calculateCyclingTime = (distanceKm: number): number => {
  const timeHours = distanceKm / CYCLING_SPEED_KMH;
  return timeHours * MINUTES_PER_HOUR;
};

// Helper function to format walking time (will be called inside component to access t())
const formatWalkingTime = (minutes: number, t: (key: string) => string): string => {
  if (minutes < 1) {
    return `< 1 ${t("public.minute")}`;
  }
  if (minutes < 60) {
    return `${Math.round(minutes)} ${Math.round(minutes) === 1 ? t("public.minute") : t("public.minutes")}`;
  }
  const hours = Math.floor(minutes / 60);
  const mins = Math.round(minutes % 60);
  if (mins === 0) {
    return `${hours} ${hours === 1 ? t("public.hour") : t("public.hours")}`;
  }
  return `${hours} ${hours === 1 ? t("public.hour") : t("public.hours")} ${mins} ${mins === 1 ? t("public.minute") : t("public.minutes")}`;
};

type LatLng = { lat: number; lng: number };

function hasCoords(
  point: { lat?: number | null; lng?: number | null } | null | undefined
): point is LatLng {
  return !!point && Number.isFinite(point.lat) && Number.isFinite(point.lng);
}

const DIRECTIONS_BUTTON_STYLE: React.CSSProperties = {
  pointerEvents: "auto",
  alignSelf: "stretch",
  marginTop: 6,
  minHeight: 48,
  minWidth: 48,
  boxSizing: "border-box",
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  padding: "12px 16px",
  border: "none",
  borderRadius: 12,
  background: "#c45c26",
  color: "#fffdf9",
  fontSize: 15,
  fontWeight: 650,
  fontFamily: "'Source Sans 3', Inter, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
  letterSpacing: "-0.01em",
  lineHeight: 1.2,
  textDecoration: "none",
  whiteSpace: "nowrap",
  cursor: "pointer",
  touchAction: "manipulation",
  WebkitTapHighlightColor: "transparent",
};

/** In-app Navigáció — draws walking route on the map; never opens external maps. */
function DirectionsButton({
  label,
  onNavigate,
}: {
  label: string;
  onNavigate: () => void;
}) {
  // Do NOT stop touchEnd — that prevents the synthetic click on mobile.
  const guard = (event: React.SyntheticEvent) => {
    event.stopPropagation();
  };

  return (
    <button
      type="button"
      data-directions="walking"
      style={DIRECTIONS_BUTTON_STYLE}
      onPointerDown={guard}
      onMouseDown={guard}
      onTouchStart={guard}
      onClick={(event) => {
        event.stopPropagation();
        event.preventDefault();
        onNavigate();
      }}
    >
      {label}
    </button>
  );
}

// Constants for zoom level thresholds
const ZOOM_CLOSE_THRESHOLD = 13;
const ZOOM_MEDIUM_THRESHOLD = 10;
const ZOOM_FAR_THRESHOLD = 7;

// Helper function to determine zoom level category
type ZoomLevel = "close" | "medium" | "far" | "veryFar";
const getZoomLevel = (zoom: number): ZoomLevel => {
  if (zoom >= ZOOM_CLOSE_THRESHOLD) return "close";
  if (zoom >= ZOOM_MEDIUM_THRESHOLD) return "medium";
  if (zoom >= ZOOM_FAR_THRESHOLD) return "far";
  return "veryFar";
};

/** Names start small, well before street-level zoom, and the type grows as you come closer. */
const LABEL_ZOOM_MIN = 10.5;

function labelMetrics(zoom: number) {
  const t = Math.min(1, Math.max(0, (zoom - LABEL_ZOOM_MIN) / 5));
  const font = 7.5 + t * 6.5;
  const max = 88 + t * 132;
  return { font, max, char: font * 0.52, pad: font * 1.15 };
}

/**
 * Names sit above their pins and share one size for the current zoom.
 * They appear together, and only once every name on screen has room.
 * Until then none of them show. A selected pin always keeps its name.
 */
function layoutPinLabels(
  pins: Array<{ id: string; x: number; y: number; w: number; h: number; selected: boolean }>
): Map<string, { x: number; y: number; hidden: boolean }> {
  const pinHeight = 36;
  const gap = 3;
  const boxes = pins.map((pin) => {
    const left = pin.x - pin.w / 2;
    const top = pin.y - pinHeight - gap - pin.h;
    return {
      pin,
      l: left - gap,
      t: top - gap,
      r: left + pin.w + gap,
      b: top + pin.h + gap,
    };
  });
  const overlaps = (a: (typeof boxes)[number], b: (typeof boxes)[number]) =>
    a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;
  let anyOverlap = false;
  for (let i = 0; i < boxes.length && !anyOverlap; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      if (boxes[i].pin.selected || boxes[j].pin.selected) continue;
      if (overlaps(boxes[i], boxes[j])) {
        anyOverlap = true;
        break;
      }
    }
  }
  const layouts = new Map<string, { x: number; y: number; hidden: boolean }>();
  for (const pin of pins) {
    layouts.set(pin.id, { x: 0, y: 0, hidden: anyOverlap && !pin.selected });
  }
  return layouts;
}

/** Pin stays small; zoom only nudges it, it does not grow into a teardrop. */
function markerScale(zoom: number): number {
  return Math.min(1.08, Math.max(0.82, 0.48 + zoom * 0.038));
}

/** Thumbtack: round red head, thin needle, tip anchored to the coordinate. */
function PlaceMapPin({
  zoom,
  kind,
  isSelected,
  isHovered,
  isMuted,
  count = 1,
}: {
  zoom: number;
  kind: "place" | "event" | "service";
  color?: string | null;
  isSelected: boolean;
  isHovered: boolean;
  isMuted: boolean;
  count?: number;
}) {
  const scale = markerScale(zoom);
  const className = [
    "hl-map-marker",
    `hl-map-marker--${kind}`,
    isSelected ? "is-selected" : "",
    isHovered ? "is-hovered" : "",
    isMuted ? "is-muted" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <span
      className={className}
      style={{ ["--hl-pin-scale" as string]: String(scale) }}
      aria-hidden="true"
    >
      <span className="hl-map-marker__shadow" />
      <span className="hl-map-marker__pin">
        <span className="hl-map-marker__head" />
        <span className="hl-map-marker__needle" />
      </span>
      {count > 1 ? <span className="hl-map-marker__count">{count}</span> : null}
    </span>
  );
}

// Simple clustering: group markers by grid cells to avoid overcrowding at veryFar zoom
// Returns only one representative marker per cell at veryFar zoom
function clusterMarkers<T extends { lat: number; lng: number }>(markers: T[], zoom: number): T[] {
  const zoomLevel = getZoomLevel(zoom);

  // Only cluster at veryFar zoom level
  if (zoomLevel !== "veryFar") {
    return markers;
  }

  // Constants for clustering
  const CLUSTER_CELL_SIZE_DEGREES = 0.1; // degrees (roughly 11km at equator)

  // Grid cell size for clustering (larger cells = fewer markers shown)
  // At veryFar zoom (< 7), use larger cells to show fewer markers
  const cellSize = CLUSTER_CELL_SIZE_DEGREES;

  // Group markers by grid cell
  // Use native JavaScript Map (not the react-map-gl Map component)
  const cellMap = new Map<string, T>();

  markers.forEach((marker) => {
    // Calculate grid cell coordinates
    const cellLat = Math.floor(marker.lat / cellSize);
    const cellLng = Math.floor(marker.lng / cellSize);
    const cellKey = `${cellLat},${cellLng}`;

    // Only keep the first marker in each cell (or could use center marker)
    if (!cellMap.has(cellKey)) {
      cellMap.set(cellKey, marker);
    }
  });

  return Array.from(cellMap.values());
}

/**
 * Pins that sit on top of each other become one thumbtack.
 * The radius follows the pin's size on screen (about 32px), and stays between
 * 20 m and 80 m so a shared meadow merges while a street of cellars can split
 * once you zoom in.
 */
function sameSpotRadiusKm(zoom: number, lat: number): number {
  const z = Number.isFinite(zoom) ? zoom : 13;
  const latitude = Number.isFinite(lat) ? lat : 47.5;
  const metersPerPixel =
    (156543.03392 * Math.cos((latitude * Math.PI) / 180)) / 2 ** z;
  const fromScreen = (32 * metersPerPixel) / 1000;
  return Math.min(0.08, Math.max(0.02, fromScreen));
}

function groupSameSpot<T extends { id: string; lat: number; lng: number; kind?: string }>(
  markers: T[],
  radiusKm: number
): Array<{ anchor: T; members: T[] }> {
  const groups: T[][] = [];
  for (const marker of markers) {
    const group = groups.find(
      (members) =>
        calculateDistance(members[0].lat, members[0].lng, marker.lat, marker.lng) <= radiusKm
    );
    if (group) group.push(marker);
    else groups.push([marker]);
  }
  return groups.map((members) => {
    const anchor = members.find((member) => member.kind !== "event") ?? members[0];
    const rest = members.filter((member) => member.id !== anchor.id);
    return { anchor, members: [anchor, ...rest] };
  });
}

/** Screen-pixel scale for admin pin drag. The pin stays under the cursor; Shift is finer. */
function pinDragSensitivity(_zoom: number, fine: boolean): number {
  return fine ? 0.35 : 1;
}

/**
 * Interactive MapLibre map centered on `latitude`/`longitude`.
 * @param markers - Place pins with optional card image and click handlers
 * @param userLocation - When set, shows the user pin and enables distance/route UI
 * @param onLocationChange - Admin/edit: fires when the map center is dragged
 * @param hideLocationButton - Hide geolocation control (admin editors)
 */
export function MapComponent({
  latitude,
  longitude,
  onLocationChange,
  onZoomChange,
  markers = [],
  userLocation: userLocationProp = null,
  showRoutes = false,
  height = 400,
  interactive = true,
  defaultZoom = 13,
  mapStyle = "default",
  hideLocationButton = false,
  dockPanel = null,
  onDismissDock,
  onStyleReady,
  spotlight = null,
}: MapComponentProps) {
  const { t } = useTranslation();
  const { showToast } = useToast();
  const {
    showUserLocation,
    setShowUserLocation,
    userLocation: userLocationFromStore,
    setUserLocation,
  } = useFiltersStore();

  // Use userLocation from store if available, otherwise use prop
  const userLocation = userLocationFromStore || userLocationProp;

  const mapRef = useRef<MapRef | null>(null);
  const mapRootRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<maplibregl.Map | null>(null);
  const [glReady, setGlReady] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setGlReady(true), 0);
    return () => window.clearTimeout(timer);
  }, []);

  // Fresh GPS on enable / PWA resume + watch while moving (public maps only).
  useLiveUserGeolocation({ enabled: Boolean(showUserLocation && !hideLocationButton) });

  const getMap = useCallback((): maplibregl.Map | null => {
    return mapRef.current?.getMap?.() ?? mapInstanceRef.current;
  }, []);

  const [routes, setRoutes] = useState<
    Array<{ coordinates: number[][]; markerId: string; distance?: number; duration?: number }>
  >([]);
  const [loadingRoutes, setLoadingRoutes] = useState<Set<string>>(new Set());
  const routesRef = useRef<
    Array<{ coordinates: number[][]; markerId: string; distance?: number; duration?: number }>
  >([]);
  const loadingRoutesRef = useRef<Set<string>>(new Set());
  const [selectedMarkerId, setSelectedMarkerId] = useState<string | null>(null);
  /** Visitor closed the region/town card. A marker click brings it back after close. */
  const [spotlightHidden, setSpotlightHidden] = useState(false);
  /** Place the walking route was drawn to. Survives closing the card. */
  const [navigationMarkerId, setNavigationMarkerId] = useState<string | null>(null);
  const navigationMarkerIdRef = useRef<string | null>(null);
  const [hoveredMarkerId, setHoveredMarkerId] = useState<string | null>(null);
  const hoverCloseTimerRef = useRef<number | null>(null);
  /** After Navigáció, ignore hover on that pin until the pointer actually leaves. */
  const suppressHoverIdRef = useRef<string | null>(null);
  const [pinnedMarkerId, setPinnedMarkerId] = useState<string | null>(null);

  useEffect(() => {
    if (!dockPanel) return;
    setSelectedMarkerId(null);
    setPinnedMarkerId(null);
    setHoveredMarkerId(null);
  }, [dockPanel]);
  const lastClickTimeRef = useRef<{ [key: string]: number }>({});
  /** MapLibre often fires map click after HTML marker/card clicks — ignore those. */
  const suppressMapClickUntilRef = useRef(0);
  /** True while a Navigáció / selected route should stay on the map. */
  const shouldHaveRoutesRef = useRef(false);

  const suppressNextMapClick = useCallback((ms = 600) => {
    suppressMapClickUntilRef.current = Date.now() + ms;
  }, []);

  // MapLibre also emits a map click for HTML markers. Capture it before React
  // so that click cannot clear the pin we just selected.
  useEffect(() => {
    const root = mapRootRef.current;
    if (!root) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (target.closest(".maplibregl-marker, .hl-map-sheet, .hl-map-marker-card")) {
        suppressMapClickUntilRef.current = Date.now() + 800;
      }
    };
    root.addEventListener("pointerdown", onPointerDown, true);
    return () => root.removeEventListener("pointerdown", onPointerDown, true);
  }, []);

  const cancelHoverClose = useCallback(() => {
    if (hoverCloseTimerRef.current !== null) {
      window.clearTimeout(hoverCloseTimerRef.current);
      hoverCloseTimerRef.current = null;
    }
  }, []);

  useEffect(() => cancelHoverClose, [cancelHoverClose]);

  const isDesktop =
    typeof window !== "undefined" && !window.matchMedia("(pointer: coarse)").matches;
  // Only treat mouseenter as hover on devices that actually hover (skip sticky touch "hover").
  const canHoverPreview =
    typeof window !== "undefined" &&
    window.matchMedia("(hover: hover) and (pointer: fine)").matches;

  // Constants for location control positioning
  /** Desktop default: bottom-left corner of the map (above the edge, left of attribution). */
  const LOCATION_CONTROL_DESKTOP_BOTTOM = 16;
  const LOCATION_CONTROL_DESKTOP_LEFT = 16;
  /** Gap above the closed mobile map dock when no saved position. */
  const LOCATION_CONTROL_MOBILE_GAP = 8;
  /** Fallback when `.map-dock__bar` is not measured yet (~bar without safe-area). */
  const LOCATION_CONTROL_MOBILE_BAR_FALLBACK = 56;
  const LOCATION_CONTROL_MOBILE_LEFT = 12;
  const LOCATION_CONTROL_MAX_WIDTH = 200; // Maximum width for position calculation
  const LOCATION_CONTROL_STORAGE_PREFIX = "mapLocationControlPosition_";

  const defaultPositionDesktop = {
    bottom: LOCATION_CONTROL_DESKTOP_BOTTOM,
    left: LOCATION_CONTROL_DESKTOP_LEFT,
  };

  /** Mobile default: sit just above the closed edge-to-edge map dock bar. */
  const measureMobileLocationDefault = (
    mapRoot: Element | null | undefined
  ): { bottom: number; left: number } => {
    const bar = (mapRoot?.parentElement ?? mapRoot)?.querySelector<HTMLElement>(".map-dock__bar");
    const barHeight = bar?.offsetHeight || LOCATION_CONTROL_MOBILE_BAR_FALLBACK;
    return {
      bottom: barHeight + LOCATION_CONTROL_MOBILE_GAP,
      left: LOCATION_CONTROL_MOBILE_LEFT,
    };
  };

  const defaultPositionMobile = {
    bottom: LOCATION_CONTROL_MOBILE_BAR_FALLBACK + LOCATION_CONTROL_MOBILE_GAP,
    left: LOCATION_CONTROL_MOBILE_LEFT,
  };

  // Draggable position for user location control (device-specific)
  const [locationControlPosition, setLocationControlPosition] = useState(() => {
    if (typeof window === "undefined") return defaultPositionDesktop;
    const deviceKey = isDesktop ? "desktop" : "mobile";
    const saved = localStorage.getItem(`${LOCATION_CONTROL_STORAGE_PREFIX}${deviceKey}`);
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch {
        return isDesktop ? defaultPositionDesktop : defaultPositionMobile;
      }
    }
    return isDesktop ? defaultPositionDesktop : defaultPositionMobile;
  });

  // Constants for drag handling
  const DRAG_RESET_DELAY_MS = 100; // Delay before resetting drag flag to allow click

  const [isDraggingLocationControl, setIsDraggingLocationControl] = useState(false);
  const [dragOffsetLocationControl, setDragOffsetLocationControl] = useState({ x: 0, y: 0 });
  const locationControlRef = useRef<HTMLDivElement>(null);
  const dragStartPosLocationControlRef = useRef({ x: 0, y: 0 });
  const locationMovedRef = useRef(false);
  /** Latest mobile default (dock-aware); used so we don't persist the automatic slot. */
  const defaultMobilePosRef = useRef(defaultPositionMobile);

  // Load position when device type changes
  useEffect(() => {
    const narrow = window.matchMedia("(max-width: 767px)").matches;
    if (narrow) return;
    const deviceKey = isDesktop ? "desktop" : "mobile";
    const saved = localStorage.getItem(`${LOCATION_CONTROL_STORAGE_PREFIX}${deviceKey}`);
    if (saved) {
      try {
        const savedPos = JSON.parse(saved);
        setLocationControlPosition(savedPos);
        return;
      } catch {
        // fall through to default
      }
    }
    if (isDesktop) {
      setLocationControlPosition(defaultPositionDesktop);
    }
  }, [isDesktop]);

  // Save position to localStorage (device-specific)
  useEffect(() => {
    const deviceKey = isDesktop ? "desktop" : "mobile";
    const defaultPos = isDesktop ? defaultPositionDesktop : defaultMobilePosRef.current;
    // Only save if position differs from default (user has moved it)
    if (
      locationControlPosition.bottom !== defaultPos.bottom ||
      locationControlPosition.left !== defaultPos.left
    ) {
      localStorage.setItem(
        `${LOCATION_CONTROL_STORAGE_PREFIX}${deviceKey}`,
        JSON.stringify(locationControlPosition)
      );
    } else {
      // Remove saved position if it's back to default
      localStorage.removeItem(`${LOCATION_CONTROL_STORAGE_PREFIX}${deviceKey}`);
    }
  }, [locationControlPosition, isDesktop]);

  // Handle dragging for location control - mouse
  const handleLocationControlMouseDown = (e: React.MouseEvent) => {
    if (!isDesktop || !locationControlRef.current) return;
    // Don't allow dragging from the checkbox input itself (but allow from label)
    const target = e.target as HTMLElement;
    if (target.tagName === "INPUT" && (target as HTMLInputElement).type === "checkbox") {
      return;
    }
    locationMovedRef.current = false;
    const rect = locationControlRef.current.getBoundingClientRect();
    dragStartPosLocationControlRef.current = { x: e.clientX, y: e.clientY };
    setDragOffsetLocationControl({
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    });
    setIsDraggingLocationControl(true);
  };

  // Handle dragging for location control - touch
  const handleLocationControlTouchStart = (e: React.TouchEvent) => {
    if (!locationControlRef.current) return;
    // Don't allow dragging from the checkbox input itself (but allow from label)
    const target = e.target as HTMLElement;
    if (target.tagName === "INPUT" && (target as HTMLInputElement).type === "checkbox") {
      return;
    }
    locationMovedRef.current = false;
    const touch = e.touches[0];
    const rect = locationControlRef.current.getBoundingClientRect();
    dragStartPosLocationControlRef.current = { x: touch.clientX, y: touch.clientY };
    setDragOffsetLocationControl({
      x: touch.clientX - rect.left,
      y: touch.clientY - rect.top,
    });
    setIsDraggingLocationControl(true);
  };

  // Handle mouse/touch move and up for location control
  useEffect(() => {
    if (!isDraggingLocationControl) return;

    const handleMouseMove = (e: MouseEvent) => {
      const moved =
        Math.abs(e.clientX - dragStartPosLocationControlRef.current.x) > 5 ||
        Math.abs(e.clientY - dragStartPosLocationControlRef.current.y) > 5;
      if (!moved) return;
      locationMovedRef.current = true;
      if (locationControlRef.current) {
        const newX = e.clientX - dragOffsetLocationControl.x;
        const newY = e.clientY - dragOffsetLocationControl.y;
        const elementHeight = locationControlRef.current.offsetHeight || 50;
        // Convert top to bottom positioning
        const newBottom = window.innerHeight - newY - elementHeight;
        setLocationControlPosition({
          bottom: Math.max(0, Math.min(window.innerHeight - 50, newBottom)),
          left: Math.max(0, Math.min(window.innerWidth - LOCATION_CONTROL_MAX_WIDTH, newX)),
        });
      }
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      e.preventDefault(); // Prevent scroll only during drag
      const touch = e.touches[0];
      const moved =
        Math.abs(touch.clientX - dragStartPosLocationControlRef.current.x) > 5 ||
        Math.abs(touch.clientY - dragStartPosLocationControlRef.current.y) > 5;
      if (!moved) return;
      locationMovedRef.current = true;
      if (locationControlRef.current) {
        const newX = touch.clientX - dragOffsetLocationControl.x;
        const newY = touch.clientY - dragOffsetLocationControl.y;
        const elementHeight = locationControlRef.current.offsetHeight || 50;
        // Convert top to bottom positioning
        const newBottom = window.innerHeight - newY - elementHeight;
        setLocationControlPosition({
          bottom: Math.max(0, Math.min(window.innerHeight - 50, newBottom)),
          left: Math.max(0, Math.min(window.innerWidth - LOCATION_CONTROL_MAX_WIDTH, newX)),
        });
      }
    };

    const handleMouseUp = () => {
      setIsDraggingLocationControl(false);
      // Reset drag flag after a short delay to allow click to work if no drag occurred
      setTimeout(() => {
        locationMovedRef.current = false;
      }, DRAG_RESET_DELAY_MS);
    };

    const handleTouchEnd = () => {
      setIsDraggingLocationControl(false);
      setTimeout(() => {
        locationMovedRef.current = false;
      }, DRAG_RESET_DELAY_MS);
    };

    document.addEventListener("mousemove", handleMouseMove);
    document.addEventListener("mouseup", handleMouseUp);
    // Use passive: false only during actual drag to prevent scroll
    document.addEventListener("touchmove", handleTouchMove, { passive: false });
    document.addEventListener("touchend", handleTouchEnd, { passive: true });

    return () => {
      document.removeEventListener("mousemove", handleMouseMove);
      document.removeEventListener("mouseup", handleMouseUp);
      document.removeEventListener("touchmove", handleTouchMove);
      document.removeEventListener("touchend", handleTouchEnd);
    };
  }, [isDraggingLocationControl, dragOffsetLocationControl]);

  // Keep refs in sync with state
  useEffect(() => {
    routesRef.current = routes;
  }, [routes]);

  useEffect(() => {
    loadingRoutesRef.current = loadingRoutes;
  }, [loadingRoutes]);
  const [viewState, setViewState] = useState(() => ({
    longitude: longitude ?? 19.0402, // Default: Budapest
    latitude: latitude ?? 47.4979,
    zoom: defaultZoom,
  }));

  // Track if this is the initial mount to prevent unnecessary updates
  const isInitialMount = useRef(true);

  const isDraggingRef = useRef(false);
  const prevLatRef = useRef<number | null>(latitude);
  const prevLngRef = useRef<number | null>(longitude);
  // Disables map pan while the pin moves.
  const [pinDragging, setPinDragging] = useState(false);
  // Live pin while precision-dragging (MapLibre native drag is 1:1 and too coarse).
  const [dragPosition, setDragPosition] = useState<{ lat: number; lng: number } | null>(null);
  const pinDragRef = useRef<{
    startX: number;
    startY: number;
    startLat: number;
    startLng: number;
    fine: boolean;
  } | null>(null);
  const pinDragRafRef = useRef<number | null>(null);

  // Track zoom separately to allow smooth transitions
  const prevZoomRef = useRef<number | null>(defaultZoom);

  // Sync map center from lat/lng props (inputs / click commit). Never reset zoom here —
  // that caused the jump back to defaultZoom on every pin click/drag echo.
  useEffect(() => {
    if (isDraggingRef.current) {
      prevLatRef.current = latitude ?? prevLatRef.current;
      prevLngRef.current = longitude ?? prevLngRef.current;
      return;
    }

    if (latitude == null || longitude == null) return;

    if (isInitialMount.current) {
      setViewState({
        longitude,
        latitude,
        zoom: defaultZoom,
      });
      prevLatRef.current = latitude;
      prevLngRef.current = longitude;
      prevZoomRef.current = defaultZoom;
      isInitialMount.current = false;
      return;
    }

    const prevLat = prevLatRef.current;
    const prevLng = prevLngRef.current;
    const latDiff = prevLat == null ? Infinity : Math.abs(latitude - prevLat);
    const lngDiff = prevLng == null ? Infinity : Math.abs(longitude - prevLng);
    // ~10m — ignore tiny float noise from form string round-trips
    if (latDiff > 0.0001 || lngDiff > 0.0001) {
      setViewState((prev) => ({
        ...prev,
        latitude,
        longitude,
      }));
    }

    prevLatRef.current = latitude;
    prevLngRef.current = longitude;
  }, [latitude, longitude, defaultZoom]);

  // Drop the drag overlay once the committed coordinates have arrived as props.
  useEffect(() => {
    if (!dragPosition || isDraggingRef.current) return;
    if (latitude == null || longitude == null) return;
    if (
      Math.abs(latitude - dragPosition.lat) < 0.00005 &&
      Math.abs(longitude - dragPosition.lng) < 0.00005
    ) {
      setDragPosition(null);
    }
  }, [latitude, longitude, dragPosition]);

  // Apply zoom only when the defaultZoom prop itself changes (e.g. town zoom field).
  useEffect(() => {
    if (defaultZoom == null || prevZoomRef.current === defaultZoom) return;
    setViewState((prev) => ({
      ...prev,
      zoom: defaultZoom,
    }));
    prevZoomRef.current = defaultZoom;
  }, [defaultZoom]);

  const handleMapClick = useCallback(
    (event: {
      lngLat: { lng: number; lat: number };
      originalEvent?: { target?: EventTarget | null; composedPath?: () => EventTarget[] };
    }) => {
      // Clicks on marker HTML / Navigáció bubble as map clicks in MapLibre — ignore those.
      if (Date.now() < suppressMapClickUntilRef.current) {
        return;
      }
      const fromMarker = (node: EventTarget | null | undefined) =>
        node instanceof Element &&
        !!node.closest(".maplibregl-marker, .hl-map-sheet, .hl-map-marker-card");
      if (
        fromMarker(event.originalEvent?.target) ||
        event.originalEvent?.composedPath?.().some((node) => fromMarker(node))
      ) {
        return;
      }

      // Outside click closes the card. The walking route stays until another place,
      // location off, or the destination leaves the map.
      if (selectedMarkerId) {
        setSelectedMarkerId(null);
        setSpotlightHidden(false);
      }
      if (pinnedMarkerId) setPinnedMarkerId(null);
      if (hoveredMarkerId) setHoveredMarkerId(null);

      if (!interactive || !onLocationChange || isDraggingRef.current) return;
      const { lng, lat } = event.lngLat;
      setViewState((prev) => ({
        ...prev,
        longitude: lng,
        latitude: lat,
      }));
      onLocationChange(lat, lng);
    },
    [interactive, onLocationChange, selectedMarkerId, pinnedMarkerId, hoveredMarkerId]
  );

  // The pin follows the pointer 1:1. Shift drag is finer. Map pan stays off
  // for the gesture so the pin does not slip away from the cursor.
  const endPinDrag = useCallback(
    (lat: number, lng: number) => {
      if (pinDragRafRef.current != null) {
        cancelAnimationFrame(pinDragRafRef.current);
        pinDragRafRef.current = null;
      }
      pinDragRef.current = null;
      isDraggingRef.current = false;
      setPinDragging(false);
      // Keep the dragged point until the form props echo it back. Clearing
      // immediately falls through to the old latitude and the pin snaps.
      setDragPosition({ lat, lng });
      setViewState((prev) => ({
        ...prev,
        longitude: lng,
        latitude: lat,
      }));
      prevLatRef.current = lat;
      prevLngRef.current = lng;
      onLocationChange?.(lat, lng);
    },
    [onLocationChange]
  );

  const handlePinPointerDown = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (!interactive || !onLocationChange) return;
      event.preventDefault();
      event.stopPropagation();
      suppressNextMapClick();

      const startLat = latitude != null ? latitude : viewState.latitude;
      const startLng = longitude != null ? longitude : viewState.longitude;
      pinDragRef.current = {
        startX: event.clientX,
        startY: event.clientY,
        startLat,
        startLng,
        fine: event.shiftKey,
      };
      isDraggingRef.current = true;
      setPinDragging(true);
      setDragPosition({ lat: startLat, lng: startLng });

      const pointerId = event.pointerId;
      // Window listeners: MapLibre recreates the marker node when its lat/lng
      // updates, which drops pointer capture on the pin itself.
      const onMove = (moveEvent: PointerEvent) => {
        if (moveEvent.pointerId !== pointerId) return;
        const drag = pinDragRef.current;
        const map = getMap();
        if (!drag || !map) return;
        drag.fine = moveEvent.shiftKey;
        const sensitivity = pinDragSensitivity(map.getZoom(), drag.fine);
        const dx = (moveEvent.clientX - drag.startX) * sensitivity;
        const dy = (moveEvent.clientY - drag.startY) * sensitivity;
        const origin = map.project([drag.startLng, drag.startLat]);
        const next = map.unproject([origin.x + dx, origin.y + dy]);
        // Paint during the gesture. rAF is deferred until pointerup in Chrome,
        // so the pin otherwise only jumps when the pointer is released.
        flushSync(() => {
          setDragPosition({ lat: next.lat, lng: next.lng });
        });
      };

      const onUp = (upEvent: PointerEvent) => {
        if (upEvent.pointerId !== pointerId) return;
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onUp);
        // A drag longer than the pointerdown suppress window still emits a map
        // click at the finger. That click was placing the pin there on release.
        suppressNextMapClick(800);
        const drag = pinDragRef.current;
        const map = getMap();
        if (!drag || !map) {
          isDraggingRef.current = false;
          setPinDragging(false);
          setDragPosition(null);
          return;
        }
        const sensitivity = pinDragSensitivity(map.getZoom(), upEvent.shiftKey || drag.fine);
        const dx = (upEvent.clientX - drag.startX) * sensitivity;
        const dy = (upEvent.clientY - drag.startY) * sensitivity;
        const origin = map.project([drag.startLng, drag.startLat]);
        const next = map.unproject([origin.x + dx, origin.y + dy]);
        endPinDrag(next.lat, next.lng);
      };

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onUp);
    },
    [
      interactive,
      onLocationChange,
      latitude,
      longitude,
      viewState.latitude,
      viewState.longitude,
      getMap,
      suppressNextMapClick,
      endPinDrag,
    ]
  );

  const currentLat = dragPosition?.lat ?? (latitude != null ? latitude : viewState.latitude);
  const currentLng = dragPosition?.lng ?? (longitude != null ? longitude : viewState.longitude);

  const fitMapToRoute = useCallback((coordinates: number[][]) => {
    const map = getMap();
    if (!map || coordinates.length < 2) return;

    try {
      const first = coordinates[0] as [number, number];
      const bounds = coordinates.reduce(
        (b, coord) => b.extend(coord as [number, number]),
        new maplibregl.LngLatBounds(first, first)
      );
      map.fitBounds(bounds, { padding: 72, maxZoom: 16, duration: 750 });
    } catch (error) {
      console.warn("Failed to fit map to route:", error);
    }
  }, [getMap]);

  const applyStraightLineRoute = useCallback(
    (
      origin: LatLng,
      markerLat: number,
      markerLng: number,
      markerId: string,
      shouldFit: boolean
    ) => {
      // GeoJSON LineString is [lng, lat]
      const coordinates = [
        [origin.lng, origin.lat],
        [markerLng, markerLat],
      ];
      const distance = calculateDistance(origin.lat, origin.lng, markerLat, markerLng);
      const newRoute = {
        coordinates,
        markerId,
        distance,
        duration: calculateWalkingTime(distance),
      };
      if (navigationMarkerIdRef.current !== markerId) return;
      shouldHaveRoutesRef.current = true;
      setRoutes([newRoute]);
      if (shouldFit) fitMapToRoute(coordinates);
      devLog.debug("navigation:straight-line", { markerId, distance });
    },
    [fitMapToRoute]
  );

  // Fetch walking route: paint straight line immediately, then upgrade with OSRM when available.
  const fetchRoute = useCallback(
    async (
      markerLat: number,
      markerLng: number,
      markerId: string,
      originOverride?: LatLng,
      shouldFit = false
    ) => {
      const origin = originOverride ?? (hasCoords(userLocation) ? userLocation : null);
      if (!origin) {
        return;
      }

      // Immediate visible polyline so Navigáció never looks like a no-op.
      applyStraightLineRoute(origin, markerLat, markerLng, markerId, shouldFit);

      setLoadingRoutes((prev) => new Set(prev).add(markerId));

      try {
        const start = `${origin.lng},${origin.lat}`;
        const end = `${markerLng},${markerLat}`;
        // The public project-osrm.org demo only has the car graph, so "walking"
        // there follows driveable roads and skips shorter foot paths.
        // This host is a foot graph; the URL profile name stays "driving".
        const response = await fetch(
          `https://routing.openstreetmap.de/routed-foot/route/v1/driving/${start};${end}?overview=full&geometries=geojson`
        );

        if (!response.ok) {
          console.warn(
            `OSRM API failed for marker ${markerId}:`,
            response.status,
            response.statusText
          );
          return;
        }

        const data = await response.json();

        if (data.code === "Ok" && data.routes && data.routes[0] && data.routes[0].geometry) {
          const coordinates = data.routes[0].geometry.coordinates as number[][];
          const distance = data.routes[0].distance / 1000;
          const osrmWalkingMinutes = data.routes[0].duration / 60;
          const walkingDuration =
            Number.isFinite(osrmWalkingMinutes) && osrmWalkingMinutes > 0
              ? osrmWalkingMinutes
              : calculateWalkingTime(distance);

          if (navigationMarkerIdRef.current !== markerId) return;
          shouldHaveRoutesRef.current = true;
          setRoutes([
            {
              coordinates,
              markerId,
              distance,
              duration: walkingDuration,
            },
          ]);
          if (shouldFit) fitMapToRoute(coordinates);
          devLog.debug("navigation:osrm", { markerId, distance });
        }
      } catch (error) {
        console.warn(`Failed to fetch route for marker ${markerId}:`, error);
        // Straight-line Source/Layer already committed via applyStraightLineRoute.
      } finally {
        setLoadingRoutes((prev) => {
          const next = new Set(prev);
          next.delete(markerId);
          return next;
        });
      }
    },
    [userLocation, applyStraightLineRoute, fitMapToRoute]
  );

  // Keep track of last route fetch position to avoid excessive API calls
  const lastRouteFetchPosition = useRef<{ lat: number; lng: number; markerId: string } | null>(
    null
  );

  // Store fetchRoute in a ref to avoid dependency issues
  const fetchRouteRef = useRef(fetchRoute);
  useEffect(() => {
    fetchRouteRef.current = fetchRoute;
  }, [fetchRoute]);

  // Keep an existing Navigáció route updated when the user moves (>50m).
  // Do NOT auto-draw on mere marker select — only Navigáció starts a route.
  // Do NOT clear routes here when selection briefly flickers (map-click race).
  useEffect(() => {
    if (
      !shouldHaveRoutesRef.current ||
      !showUserLocation ||
      !navigationMarkerId ||
      !hasCoords(userLocation)
    ) {
      return;
    }

    const selectedMarker = markers.find((m) => m.id === navigationMarkerId);
    if (!selectedMarker || !Number.isFinite(selectedMarker.lat) || !Number.isFinite(selectedMarker.lng)) {
      return;
    }

    const isLoading = loadingRoutesRef.current.has(navigationMarkerId);
    const lastFetch = lastRouteFetchPosition.current;
    const shouldUpdate =
      !!lastFetch &&
      lastFetch.markerId === navigationMarkerId &&
      (Math.abs(lastFetch.lat - userLocation.lat) > 0.0005 ||
        Math.abs(lastFetch.lng - userLocation.lng) > 0.0005);

    if (!isLoading && shouldUpdate) {
      lastRouteFetchPosition.current = {
        lat: userLocation.lat,
        lng: userLocation.lng,
        markerId: navigationMarkerId,
      };
      fetchRouteRef.current(selectedMarker.lat, selectedMarker.lng, navigationMarkerId);
    }
  }, [navigationMarkerId, userLocation, markers, showUserLocation]);

  // Clear the card if that place was filtered out. Drop the route only when its destination is gone.
  useEffect(() => {
    if (selectedMarkerId && !markers.some((m) => m.id === selectedMarkerId)) {
      setSelectedMarkerId(null);
    }
    if (navigationMarkerId && !markers.some((m) => m.id === navigationMarkerId)) {
      navigationMarkerIdRef.current = null;
      setNavigationMarkerId(null);
      setRoutes([]);
      shouldHaveRoutesRef.current = false;
      lastRouteFetchPosition.current = null;
    }
  }, [markers, selectedMarkerId, navigationMarkerId]);

  // Location off: drop route polyline, but keep sticky card selection.
  useEffect(() => {
    if (!showUserLocation) {
      navigationMarkerIdRef.current = null;
      setNavigationMarkerId(null);
      setRoutes([]);
      shouldHaveRoutesRef.current = false;
      lastRouteFetchPosition.current = null;
    }
  }, [showUserLocation]);

  // Calculate distances for markers
  // ONLY use route distance from API - don't show straight-line distance
  // Wait for API to return route before showing distance
  // Only calculate if showUserLocation is enabled
  const markersWithDistance = useMemo(() => {
    if (!showUserLocation || !userLocation) return markers;

    return markers.map((marker) => {
      // Only use route distance for the currently selected marker
      // This prevents showing stale route data when switching between markers
      const route =
        selectedMarkerId === marker.id || navigationMarkerId === marker.id
          ? routes.find((r) => r.markerId === marker.id)
          : null;

      // Only show distance if we have route data from API
      // Don't use fallback straight-line calculation
      const distance = route?.distance;
      const walkingTime = route?.duration;
      const cyclingTime = distance !== undefined ? calculateCyclingTime(distance) : undefined;

      return {
        ...marker,
        distance,
        walkingTime,
        cyclingTime,
        isRouteDistance: !!route?.distance, // Flag to indicate if this is route distance or straight-line
      };
    });
  }, [markers, userLocation, routes, selectedMarkerId, navigationMarkerId, showUserLocation]);

  // Apply clustering to reduce marker density at veryFar zoom
  const visibleMarkers = useMemo(() => {
    return clusterMarkers(markersWithDistance, viewState.zoom);
  }, [markersWithDistance, viewState.zoom]);

  const spotGroups = useMemo(
    () =>
      groupSameSpot(
        visibleMarkers,
        sameSpotRadiusKm(viewState.zoom, viewState.latitude)
      ),
    [visibleMarkers, viewState.zoom, viewState.latitude]
  );

  const labelLayouts = useMemo(() => {
    if (viewState.zoom < LABEL_ZOOM_MIN) {
      return new Map<string, { x: number; y: number; hidden: boolean }>();
    }
    const map = getMap();
    if (!map) return new Map<string, { x: number; y: number; hidden: boolean }>();
    const pins: Array<{ id: string; x: number; y: number; w: number; h: number; selected: boolean }> =
      [];
    for (const group of spotGroups) {
      const marker = group.anchor;
      if (!marker.name) continue;
      let point: { x: number; y: number };
      try {
        point = map.project([marker.lng, marker.lat]);
      } catch {
        continue;
      }
      const metrics = labelMetrics(viewState.zoom);
      const natural = marker.name.length * metrics.char + metrics.pad;
      const width = Math.min(metrics.max, Math.max(64, natural));
      const height = natural > metrics.max ? metrics.font * 1.25 * 2 + 10 : metrics.font * 1.25 + 10;
      pins.push({
        id: marker.id,
        x: point.x,
        y: point.y,
        w: width,
        h: height,
        selected: group.members.some((member) => member.id === selectedMarkerId),
      });
    }
    return layoutPinLabels(pins);
  }, [
    spotGroups,
    selectedMarkerId,
    viewState.zoom,
    viewState.latitude,
    viewState.longitude,
    getMap,
  ]);

  // First click opens the side card. Clicking the same pin again closes it.
  // The card's Open button goes to the place or event page.
  const handleMarkerClick = useCallback(
    (marker: (typeof markersWithDistance)[0], event: React.MouseEvent | React.TouchEvent) => {
      const now = Date.now();
      const lastClickTime = lastClickTimeRef.current[marker.id] || 0;

      if (now - lastClickTime < 300) {
        return;
      }
      lastClickTimeRef.current[marker.id] = now;

      event.stopPropagation();
      suppressNextMapClick();

      setPinnedMarkerId(null);
      setHoveredMarkerId(null);

      if (selectedMarkerId === marker.id) {
        setSelectedMarkerId(null);
        setSpotlightHidden(false);
        return;
      }

      if (navigationMarkerIdRef.current && navigationMarkerIdRef.current !== marker.id) {
        navigationMarkerIdRef.current = null;
        setNavigationMarkerId(null);
        setRoutes([]);
        shouldHaveRoutesRef.current = false;
        lastRouteFetchPosition.current = null;
      }
      setSelectedMarkerId(marker.id);
      onDismissDock?.();
      if (Number.isFinite(marker.lat) && Number.isFinite(marker.lng)) {
        setViewState((prev) => ({
          ...prev,
          latitude: marker.lat,
          longitude: marker.lng,
        }));
        const map = getMap();
        if (map) {
          const mobile = window.matchMedia("(max-width: 767px)").matches;
          map.easeTo({
            center: [marker.lng, marker.lat],
            duration: 650,
            essential: true,
            // Phone sheet covers the bottom; keep the pin in the open middle.
            padding: mobile
              ? { top: 64, bottom: 200, left: 16, right: 16 }
              : { top: 0, bottom: 0, left: 0, right: 0 },
          });
        }
      }
    },
    [getMap, onDismissDock, selectedMarkerId, suppressNextMapClick]
  );

  /** Start in-app walking route: select place, ensure geolocation, draw polyline. Never opens external maps. */
  const startInAppNavigation = useCallback(
    (marker: { id: string; lat: number; lng: number }) => {
      // Keep map-click dismiss from racing the Navigáció click / geolocation prompt.
      suppressNextMapClick(1500);
      setPinnedMarkerId(null);
      cancelHoverClose();
      suppressHoverIdRef.current = marker.id;
      setHoveredMarkerId(null);
      setSelectedMarkerId(marker.id);
      navigationMarkerIdRef.current = marker.id;
      setNavigationMarkerId(marker.id);
      shouldHaveRoutesRef.current = true;
      devLog.debug("navigation:start", {
        markerId: marker.id,
        hasUserLocation: showUserLocation && hasCoords(userLocation),
      });

      if (showUserLocation && hasCoords(userLocation)) {
        lastRouteFetchPosition.current = {
          lat: userLocation.lat,
          lng: userLocation.lng,
          markerId: marker.id,
        };
        shouldHaveRoutesRef.current = true;
        void fetchRouteRef.current(marker.lat, marker.lng, marker.id, userLocation, true);
        return;
      }

      if (typeof navigator === "undefined" || !navigator.geolocation) {
        showToast(t("public.locationPermissionPrompt"), "warning");
        return;
      }

      // Gesture-scoped permission + fresh fix; live watch continues via useLiveUserGeolocation.
      navigator.geolocation.getCurrentPosition(
        (position) => {
          const origin = coordsFromPosition(position);
          setUserLocation(origin);
          setShowUserLocation(true);
          lastRouteFetchPosition.current = {
            lat: origin.lat,
            lng: origin.lng,
            markerId: marker.id,
          };
          shouldHaveRoutesRef.current = true;
          void fetchRouteRef.current(marker.lat, marker.lng, marker.id, origin, true);
        },
        (error) => {
          console.warn("Geolocation error:", error);
          setShowUserLocation(false);
          setUserLocation(null);
          navigationMarkerIdRef.current = null;
          setNavigationMarkerId(null);
          setRoutes([]);
          shouldHaveRoutesRef.current = false;
          lastRouteFetchPosition.current = null;
          if (error.code === error.PERMISSION_DENIED) {
            showToast(t("public.locationPermissionDenied"), "warning");
          } else {
            showToast(t("public.locationPermissionPrompt"), "warning");
          }
        },
        GEO_FRESH
      );
    },
    [
      showUserLocation,
      userLocation,
      setUserLocation,
      setShowUserLocation,
      showToast,
      t,
      suppressNextMapClick,
      cancelHoverClose,
    ]
  );

  // Keyless OpenFreeMap planet tiles + glyphs/sprites. Never use Carto (API KEY watermark).
  // Default is a custom vintage wine-region palette on Bright layer structure — not a stock OFM URL.
  // Bump MAP_STYLE_REV when swapping styles so HMR/SW cannot keep a stale style.
  const MAP_STYLE_REV = VINTAGE_WINE_REGION_STYLE_ID;
  const memoizedMapStyle = useMemo(() => {
    void MAP_STYLE_REV;
    if (mapStyle === "hand-drawn") {
      return "https://tiles.openfreemap.org/styles/fiord";
    }
    if (mapStyle === "pastel") {
      return "https://tiles.openfreemap.org/styles/positron";
    }
    // default: parchment / olive / sepia custom style (OFM tiles, no key)
    return vintageWineRegionStyle;
  }, [mapStyle]);

  // Only the latest Navigáció destination is drawn. A previous route must not stay in front.
  const activeRoute =
    (navigationMarkerId && routes.find((route) => route.markerId === navigationMarkerId)) || null;

  // SVG overlay: always-visible route even when MapLibre style/tiles never finish loading.
  const [routeOverlayPath, setRouteOverlayPath] = useState<string | null>(null);
  useEffect(() => {
    const coords = activeRoute?.coordinates;
    const map = getMap();
    if (!map || !coords || coords.length < 2) {
      setRouteOverlayPath(null);
      return;
    }

    const update = () => {
      try {
        const parts = coords.map(([lng, lat], index) => {
          const point = map.project([lng as number, lat as number]);
          return `${index === 0 ? "M" : "L"}${point.x.toFixed(1)} ${point.y.toFixed(1)}`;
        });
        setRouteOverlayPath(parts.join(" "));
      } catch (error) {
        console.warn("Failed to project navigation route overlay:", error);
      }
    };

    update();
    map.on("move", update);
    map.on("resize", update);
    map.on("pitch", update);
    map.on("rotate", update);
    return () => {
      map.off("move", update);
      map.off("resize", update);
      map.off("pitch", update);
      map.off("rotate", update);
    };
  }, [activeRoute, getMap, viewState.latitude, viewState.longitude, viewState.zoom]);

  // Convert height to CSS value
  const heightStyle = typeof height === "number" ? `${height}px` : height;

  const selectedMarker =
    markersWithDistance.find((marker) => marker.id === selectedMarkerId) ?? null;
  const selectedSpot =
    spotGroups.find((group) => group.members.some((member) => member.id === selectedMarkerId))
      ?.members ?? [];
  const sheetPhoto = (raw: string | null | undefined) => {
    const safe = sanitizeImageUrl(raw);
    if (!safe) return null;
    const sized = preferModernImageUrl(safe, { width: 360 });
    if (/\/upload\//.test(sized) && !/w_\d+/.test(sized)) {
      return sized.replace(/\/upload\//, "/upload/w_360,");
    }
    return sized.replace(/(\/upload\/(?:[^/]*?))w_\d+/, `$1w_360`);
  };
  const sheet = !interactive || dockPanel
    ? null
    : selectedMarker
      ? {
          title: selectedMarker.name || "",
          kicker: selectedMarker.when || selectedMarker.category || null,
          summary: selectedMarker.summary || null,
          image: sheetPhoto(
            selectedMarker.mapImage || selectedMarker.cardImage || selectedMarker.heroImage
          ),
          marker: selectedMarker,
          onOpen: undefined as (() => void) | undefined,
        }
      : !spotlightHidden && spotlight?.title
        ? {
            title: spotlight.title,
            kicker: spotlight.kicker || null,
            summary: spotlight.summary || null,
            image: sheetPhoto(spotlight.image),
            marker: null,
            onOpen: spotlight.onOpen,
          }
        : null;

  useLayoutEffect(() => {
    const root = mapRootRef.current;
    if (!root) return;
    const placeSheet = () => {
      if (window.matchMedia("(max-width: 767px)").matches) {
        root.style.removeProperty("--hl-sheet-top");
        const scope = root.parentElement ?? root;
        const bar = scope.querySelector<HTMLElement>(".map-dock__bar");
        const rootBox = root.getBoundingClientRect();
        // Distance from map root bottom → dock bar top, plus a tight 8px gap.
        // Do not add safe-area again — the bar box already includes it.
        const gap = 8;
        const dockClearance = bar
          ? Math.max(gap, rootBox.bottom - bar.getBoundingClientRect().top + gap)
          : 56 + gap;
        root.style.setProperty("--hl-sheet-bottom", `${Math.round(dockClearance)}px`);
        return;
      }
      root.style.removeProperty("--hl-sheet-bottom");
      const rootBox = root.getBoundingClientRect();
      const sheetWidth = Math.min(340, Math.max(0, rootBox.width - 32));
      const sheetLeft = rootBox.right - 16 - sheetWidth;
      const sheetRight = rootBox.right - 16;
      let top = 16;
      const chrome = root.parentElement?.querySelectorAll<HTMLElement>(
        ".map-dock, [data-map-list-toggle], .hl-floating-header"
      );
      chrome?.forEach((el) => {
        const box = el.getBoundingClientRect();
        if (box.width < 1 || box.height < 1) return;
        const overlaps = box.left < sheetRight - 8 && box.right > sheetLeft + 8;
        if (!overlaps) return;
        const bottom = box.bottom - rootBox.top;
        if (bottom + 12 > top) top = bottom + 12;
      });
      const maxTop = Math.max(16, rootBox.height - 180);
      root.style.setProperty("--hl-sheet-top", `${Math.round(Math.min(top, maxTop))}px`);
    };
    placeSheet();
    const observer = new ResizeObserver(placeSheet);
    observer.observe(root);
    const parent = root.parentElement;
    const watch = parent?.querySelectorAll<HTMLElement>(
      ".map-dock, [data-map-list-toggle], .hl-floating-header"
    );
    watch?.forEach((el) => observer.observe(el));
    const mutations = new MutationObserver(placeSheet);
    watch?.forEach((el) => mutations.observe(el, { attributes: true, attributeFilter: ["style", "class"] }));
    window.addEventListener("resize", placeSheet);
    const vv = window.visualViewport;
    vv?.addEventListener("resize", placeSheet);
    vv?.addEventListener("scroll", placeSheet);
    return () => {
      observer.disconnect();
      mutations.disconnect();
      window.removeEventListener("resize", placeSheet);
      vv?.removeEventListener("resize", placeSheet);
      vv?.removeEventListener("scroll", placeSheet);
    };
  }, []);

  const sheetOpen = Boolean(sheet);
  useLayoutEffect(() => {
    if (hideLocationButton) return;
    const root = mapRootRef.current;
    if (!root) return;
    const apply = () => {
      if (!window.matchMedia("(max-width: 767px)").matches) return;
      const dock = measureMobileLocationDefault(root);
      const sheetEl = root.querySelector<HTMLElement>(".hl-map-sheet");
      let next = dock;
      if (sheetEl) {
        const rootBox = root.getBoundingClientRect();
        const sheetBox = sheetEl.getBoundingClientRect();
        if (sheetBox.height > 0) {
          next = {
            bottom: Math.round(rootBox.bottom - sheetBox.top + LOCATION_CONTROL_MOBILE_GAP),
            left: LOCATION_CONTROL_MOBILE_LEFT,
          };
        }
      }
      defaultMobilePosRef.current = next;
      setLocationControlPosition((current) =>
        current.bottom === next.bottom && current.left === next.left ? current : next
      );
    };
    apply();
    const observer = new ResizeObserver(apply);
    observer.observe(root);
    const sheetEl = root.querySelector<HTMLElement>(".hl-map-sheet");
    if (sheetEl) observer.observe(sheetEl);
    window.addEventListener("resize", apply);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", apply);
    };
  }, [hideLocationButton, sheetOpen]);

  return (
    <div
      ref={mapRootRef}
      className="hl-map-root"
      style={{
        width: "100%",
        height: heightStyle,
        position: "relative",
        overflow: "hidden",
        margin: 0,
        padding: 0,
      }}
    >
      <style>{`
        @keyframes pulse {
          0%, 100% {
            opacity: 0.3;
            transform: translate(-50%, -50%) scale(1);
          }
          50% {
            opacity: 0.6;
            transform: translate(-50%, -50%) scale(1.4);
          }
        }
        @keyframes personPulse {
          0%, 100% {
            transform: scale(1);
          }
          50% {
            transform: scale(1.1);
          }
        }
      `}</style>
      {glReady ? (
      <ReactMapGl
        ref={mapRef}
        {...viewState}
        onMove={(evt) => {
          // Locked maps (place detail) must not follow gestures or drift.
          if (!interactive) return;
          setViewState(evt.viewState);
          if (onZoomChange) {
            onZoomChange(evt.viewState.zoom);
          }
        }}
        onClick={interactive ? handleMapClick : undefined}
        style={{
          width: "100%",
          height: "100%",
          // Block all pointer/touch interaction when locked (pan/zoom/rotate).
          pointerEvents: interactive ? "auto" : "none",
        }}
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        mapLib={maplibregl as any}
        mapStyle={memoizedMapStyle as any}
        cursor={interactive && onLocationChange ? "crosshair" : "default"}
        dragRotate={false}
        touchZoomRotate={interactive}
        touchPitch={false}
        dragPan={interactive && !pinDragging}
        scrollZoom={interactive}
        doubleClickZoom={interactive}
        keyboard={interactive}
        boxZoom={interactive}
        attributionControl={interactive}
        fadeDuration={0}
        onLoad={(evt) => {
          // Reduce scroll wheel zoom sensitivity
          // Default is 1/450, using 1/800 makes it much less sensitive
          const map = evt.target;
          mapInstanceRef.current = map;
          if (interactive && map?.scrollZoom) {
            map.scrollZoom.setWheelZoomRate(1 / 800);
          }
          onStyleReady?.();
          // Kick a repaint once the style reports ready — OSM previously hung forever.
          map.once("idle", () => {
            try {
              map.triggerRepaint();
            } catch {
              /* ignore */
            }
          });
        }}
      >
        {activeRoute &&
          Array.isArray(activeRoute.coordinates) &&
          activeRoute.coordinates.length >= 2 && (
            <Source
              id={ROUTE_SOURCE_ID}
              type="geojson"
              data={buildRouteGeoJson(activeRoute.coordinates)}
            >
              <Layer
                id={ROUTE_LAYER_ID}
                type="line"
                layout={ROUTE_LINE_LAYOUT}
                paint={ROUTE_LINE_PAINT}
              />
            </Source>
          )}
        {/* User location marker - only show if showUserLocation is enabled */}
        {showUserLocation &&
          userLocation &&
          typeof userLocation.lat === "number" &&
          typeof userLocation.lng === "number" && (
            <Marker longitude={userLocation.lng} latitude={userLocation.lat} anchor="bottom">
              <div
                style={{
                  position: "relative",
                  width: 50,
                  height: 50,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  zIndex: 1000,
                }}
              >
                {/* Pulsing circle animation - centered */}
                <div
                  style={{
                    position: "absolute",
                    width: 50,
                    height: 50,
                    borderRadius: "50%",
                    background: "rgba(102, 126, 234, 0.2)",
                    animation: "pulse 2s infinite",
                    top: "50%",
                    left: "50%",
                    transform: "translate(-50%, -50%)",
                  }}
                />
                {/* User location marker - person icon (emoji) - centered on pulsing circle */}
                <div
                  style={{
                    width: 35,
                    height: 35,
                    borderRadius: "50%",
                    background: "#fbbf24",
                    border: "4px solid white",
                    boxShadow: "0 4px 12px rgba(251, 191, 36, 0.4), 0 2px 4px rgba(0, 0, 0, 0.2)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: 20,
                    color: "white",
                    fontWeight: 500,
                    fontFamily:
                      "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                    position: "absolute",
                    top: "50%",
                    left: "50%",
                    transform: "translate(-50%, -50%)",
                    zIndex: 1001,
                    animation: "personPulse 2s ease-in-out infinite",
                    boxSizing: "border-box",
                  }}
                >
                  👤
                </div>
                {/* Label - centered horizontally with person icon center, very close to top of person icon circle */}
                <div
                  style={{
                    position: "absolute",
                    top: "32.5%",
                    left: "50%",
                    transform: "translate(calc(-50% + 17.5px), -100%)",
                    background:
                      "linear-gradient(135deg, rgba(251, 191, 36, 0.98) 0%, rgba(245, 158, 11, 0.98) 100%)",
                    backdropFilter: "blur(12px)",
                    WebkitBackdropFilter: "blur(12px)",
                    padding: "6px 14px",
                    borderRadius: 12,
                    fontSize: "clamp(13px, 3vw, 15px)",
                    fontFamily:
                      "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                    fontWeight: 600,
                    whiteSpace: "nowrap",
                    boxShadow:
                      "0 4px 16px rgba(251, 191, 36, 0.4), 0 2px 8px rgba(0, 0, 0, 0.15), inset 0 1px 0 rgba(255, 255, 255, 0.3)",
                    pointerEvents: "none",
                    color: "#1f2937",
                    border: "1.5px solid rgba(255, 255, 255, 0.5)",
                    zIndex: 1002,
                    boxSizing: "border-box",
                    letterSpacing: "0.01em",
                    marginBottom: "4px",
                  }}
                >
                  {t("public.yourLocation")}
                  {/* Small pointer arrow pointing down to the icon - centered on label */}
                  <div
                    style={{
                      position: "absolute",
                      bottom: "-6px",
                      left: "50%",
                      transform: "translateX(-50%)",
                      width: 0,
                      height: 0,
                      borderLeft: "6px solid transparent",
                      borderRight: "6px solid transparent",
                      borderTop: "6px solid rgba(251, 191, 36, 0.98)",
                      filter: "drop-shadow(0 2px 4px rgba(0, 0, 0, 0.1))",
                    }}
                  />
                </div>
              </div>
            </Marker>
          )}

        {/* Pin only after one is placed. A null lat/lng must not fall back to the map center. */}
        {latitude != null && longitude != null && Number.isFinite(latitude) && Number.isFinite(longitude) && onLocationChange && (
          <Marker longitude={currentLng} latitude={currentLat} anchor="center">
            <div
              onPointerDown={handlePinPointerDown}
              style={{
                width: 28,
                height: 28,
                borderRadius: "50% 50% 50% 0",
                background: "#1b1730",
                border: "3px solid white",
                boxShadow: pinDragging
                  ? "0 6px 16px rgba(0, 123, 255, 0.55), 0 2px 4px rgba(0, 0, 0, 0.25)"
                  : "0 4px 12px rgba(0, 123, 255, 0.4), 0 2px 4px rgba(0, 0, 0, 0.2)",
                cursor: interactive ? (pinDragging ? "grabbing" : "grab") : "default",
                transform: "rotate(-45deg)",
                touchAction: "none",
                userSelect: "none",
                transition: pinDragging ? "none" : "box-shadow 0.2s ease",
              }}
              title={t("admin.clickOrDragMarker")}
            >
              {/* Inner dot */}
              <div
                style={{
                  position: "absolute",
                  top: "50%",
                  left: "50%",
                  transform: "translate(-50%, -50%) rotate(45deg)",
                  width: 10,
                  height: 10,
                  borderRadius: "50%",
                  background: "white",
                }}
              />
            </div>
          </Marker>
        )}

        {/* Additional markers (for places on explore page) */}
        {spotGroups.map(({ anchor: marker, members }) => {
          const groupSelected = members.some((member) => member.id === selectedMarkerId);
          const showLabel = viewState.zoom >= LABEL_ZOOM_MIN && !!marker.name;
          const isClickable = members.some((member) => member.onClick);
          const isSelected = groupSelected;
          const isHovered = members.some((member) => member.id === hoveredMarkerId);
          const isPinned = members.some((member) => member.id === pinnedMarkerId);
          // Locked place/event/collection maps pass pins without onClick — do not
          // treat that as muted (gray). Mute only on interactive explore maps.
          const isMuted = interactive && !isClickable;

          return (
            <Marker
              key={marker.id}
              longitude={marker.lng}
              latitude={marker.lat}
              anchor="bottom"
              style={{ zIndex: isSelected || isHovered || isPinned ? 5 : 1 }}
            >
              <div
                style={{
                  position: "relative",
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  cursor: "pointer",
                }}
                onMouseEnter={() => {
                  if (!canHoverPreview) return;
                  if (suppressHoverIdRef.current === marker.id) return;
                  cancelHoverClose();
                  setHoveredMarkerId(marker.id);
                }}
                onMouseLeave={() => {
                  // Hover preview only — never clear sticky selection.
                  // Delay the close so the pointer can cross onto the card and Navigáció.
                  if (!canHoverPreview) return;
                  if (suppressHoverIdRef.current === marker.id) {
                    suppressHoverIdRef.current = null;
                  }
                  cancelHoverClose();
                  hoverCloseTimerRef.current = window.setTimeout(() => {
                    setHoveredMarkerId((current) => (current === marker.id ? null : current));
                  }, 280);
                }}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  suppressNextMapClick();
                }}
                onMouseDown={(e) => {
                  e.stopPropagation();
                  suppressNextMapClick();
                }}
                onTouchStart={(e) => {
                  e.stopPropagation();
                  suppressNextMapClick();
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  const open = members.find((member) => member.id === selectedMarkerId) ?? marker;
                  handleMarkerClick(open, e as any);
                }}
              >
                <PlaceMapPin
                  zoom={viewState.zoom}
                  kind={marker.kind || "place"}
                  color={marker.categoryColor}
                  isSelected={isSelected}
                  isHovered={isHovered || isPinned}
                  isMuted={isMuted}
                  count={members.length}
                />

                {showLabel && !labelLayouts.get(marker.id)?.hidden && (
                  <span
                    className="hl-map-pin-label"
                    style={{
                      ["--hl-label-font" as string]: `${labelMetrics(viewState.zoom).font}px`,
                      ["--hl-label-max" as string]: `${labelMetrics(viewState.zoom).max}px`,
                    }}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      suppressNextMapClick();
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      suppressNextMapClick();
                      handleMarkerClick(marker, e as any);
                    }}
                  >
                    <span className="hl-map-pin-label__text">{marker.name}</span>
                  </span>
                )}
              </div>
            </Marker>
          );
        })}
      </ReactMapGl>
      ) : null}

      {sheet && (
        <aside
          className={`hl-map-sheet${sheet.image ? " hl-map-sheet--has-media" : ""}`}
          aria-label={sheet.title}
        >
          <button
            type="button"
            className="hl-map-sheet__close"
            aria-label={t("common.close")}
            onClick={() => {
              if (sheet.marker) {
                setSelectedMarkerId(null);
                setSpotlightHidden(false);
              } else setSpotlightHidden(true);
            }}
          >
            ×
          </button>
          <div className="hl-map-sheet__main">
            {sheet.image && (
              <div className="hl-map-sheet__media">
                <img
                  src={sheet.image}
                  alt=""
                  width={340}
                  height={148}
                  decoding="async"
                  fetchPriority="high"
                />
              </div>
            )}
            <div className="hl-map-sheet__copy">
              {sheet.kicker && <p className="hl-map-sheet__kicker">{sheet.kicker}</p>}
              <h2 className="hl-map-sheet__title">{sheet.title}</h2>
              {selectedSpot.length > 1 && (
                <div className="hl-map-sheet__mates" role="listbox" aria-label={sheet.title}>
                  {selectedSpot.map((mate) => (
                    <button
                      key={mate.id}
                      type="button"
                      role="option"
                      aria-selected={mate.id === selectedMarkerId}
                      onClick={() => setSelectedMarkerId(mate.id)}
                    >
                      {mate.name}
                    </button>
                  ))}
                </div>
              )}
              {sheet.summary && <p className="hl-map-sheet__summary">{sheet.summary}</p>}
              {sheet.marker &&
                sheet.marker.distance !== undefined &&
                sheet.marker.distance <= MAX_DISTANCE_KM && (
                  <p className="hl-map-sheet__meta">
                    {sheet.marker.isRouteDistance ? "🛣️" : "📍"}{" "}
                    {formatDistance(sheet.marker.distance)}
                    {sheet.marker.walkingTime !== undefined
                      ? ` · 🚶 ${formatWalkingTime(sheet.marker.walkingTime, t)}`
                      : ""}
                    {sheet.marker.cyclingTime !== undefined
                      ? ` · 🚴 ${formatWalkingTime(sheet.marker.cyclingTime, t)}`
                      : ""}
                  </p>
                )}
            </div>
          </div>
          {sheet.marker && (
            <div className="hl-map-sheet__actions">
              {sheet.marker.onClick && (
                <button type="button" className="hl-map-sheet__open" onClick={sheet.marker.onClick}>
                  {t("public.open")}
                </button>
              )}
              <DirectionsButton
                label={t("public.startNavigation")}
                onNavigate={() => {
                  suppressNextMapClick(1500);
                  startInAppNavigation({
                    id: sheet.marker!.id,
                    lat: sheet.marker!.lat,
                    lng: sheet.marker!.lng,
                  });
                }}
              />
            </div>
          )}
          {!sheet.marker && sheet.onOpen && (
            <div className="hl-map-sheet__actions">
              <button type="button" className="hl-map-sheet__open" onClick={sheet.onOpen}>
                {t("public.open")}
              </button>
            </div>
          )}
        </aside>
      )}

      {routeOverlayPath && (
        <svg
          aria-hidden="true"
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            pointerEvents: "none",
            zIndex: 4,
            overflow: "visible",
          }}
        >
          <path
            d={routeOverlayPath}
            fill="none"
            stroke="#2563eb"
            strokeWidth={5}
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity={0.92}
          />
        </svg>
      )}

      {/* Draggable user location control */}
      {!hideLocationButton && (
        <div
          ref={locationControlRef}
          data-location-control=""
          onMouseDown={handleLocationControlMouseDown}
          onTouchStart={handleLocationControlTouchStart}
          style={{
            position: "absolute",
            bottom: locationControlPosition.bottom,
            left: locationControlPosition.left,
            zIndex: isDraggingLocationControl ? 10000 : 1000, // Dynamic z-index: higher when dragging
            background: "rgba(255, 255, 255, 0.98)",
            backdropFilter: "blur(20px)",
            WebkitBackdropFilter: "blur(20px)",
            borderRadius: isDesktop ? 16 : 12,
            boxShadow: "0 8px 32px rgba(0, 0, 0, 0.12), 0 2px 8px rgba(0, 0, 0, 0.08)",
            border: "1px solid rgba(0, 0, 0, 0.06)",
            padding: 0,
            cursor: isDesktop ? (isDraggingLocationControl ? "grabbing" : "grab") : "default",
            userSelect: "none",
            display: "flex",
            alignItems: "center",
            minWidth: "auto",
            minHeight: 48,
            transition: isDraggingLocationControl ? "none" : "box-shadow 0.2s ease",
            touchAction: "none",
          }}
          onMouseEnter={(e) => {
            if (isDesktop && !isDraggingLocationControl) {
              e.currentTarget.style.boxShadow =
                "0 12px 40px rgba(0, 0, 0, 0.15), 0 4px 12px rgba(0, 0, 0, 0.1)";
            }
          }}
          onMouseLeave={(e) => {
            if (!isDraggingLocationControl) {
              e.currentTarget.style.boxShadow =
                "0 8px 32px rgba(0, 0, 0, 0.12), 0 2px 8px rgba(0, 0, 0, 0.08)";
            }
          }}
        >
          <label
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              cursor: isDraggingLocationControl ? "grabbing" : "pointer",
              flex: 1,
              fontSize: 15,
              fontWeight: 500,
              fontFamily:
                "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
              color: "white",
              whiteSpace: "nowrap",
              userSelect: "none",
              WebkitUserSelect: "none",
              touchAction: "manipulation",
              margin: 0,
              padding: "10px 20px 10px 20px",
              background: "#1b1730",
              borderRadius: isDesktop ? 16 : 12,
              minHeight: 48,
              boxSizing: "border-box",
            }}
            onClick={(e) => {
              if (locationMovedRef.current) return;
              const checkbox = e.currentTarget.querySelector(
                'input[type="checkbox"]'
              ) as HTMLInputElement;
              if (checkbox && (e.target as HTMLElement).tagName !== "INPUT") {
                // Prevent default label behavior and manually toggle
                e.preventDefault();
                e.stopPropagation();
                checkbox.click(); // Trigger checkbox click which will fire onChange
              }
            }}
          >
            <div style={{ position: "relative", display: "inline-block", width: 16, height: 16 }}>
              {showUserLocation && (
                <div
                  style={{
                    position: "absolute",
                    top: "50%",
                    left: "50%",
                    transform: "translate(-50%, -50%)",
                    width: 16,
                    height: 16,
                    borderRadius: 3,
                    backgroundColor: "rgba(102, 126, 234, 0.3)",
                    animation: "pulse 2s ease-in-out infinite",
                    pointerEvents: "none",
                    zIndex: 0,
                  }}
                />
              )}
              <input
                type="checkbox"
                checked={showUserLocation}
                style={{
                  width: 16,
                  height: 16,
                  cursor: "pointer",
                  margin: 0,
                  padding: 0,
                  appearance: "none",
                  WebkitAppearance: "none",
                  MozAppearance: "none",
                  backgroundColor: showUserLocation ? "#c45c26" : "white",
                  border: "2px solid rgba(255, 255, 255, 0.8)",
                  borderRadius: 3,
                  position: "relative",
                  touchAction: "manipulation",
                  WebkitTapHighlightColor: "rgba(255, 255, 255, 0.3)",
                  zIndex: 1,
                }}
                onChange={(e) => {
                  // Must call geolocation API directly in event handler to maintain user gesture context on iOS
                  const checked = e.target.checked;

                  if (checked) {
                    // Toggle on immediately; live watch + resume refresh via useLiveUserGeolocation.
                    // Still request in this gesture for iOS permission / first fix.
                    setShowUserLocation(true);
                    const localHost =
                      typeof window !== "undefined" &&
                      (window.location.hostname === "localhost" ||
                        window.location.hostname === "127.0.0.1");
                    if (navigator.geolocation) {
                      navigator.geolocation.getCurrentPosition(
                        (position) => {
                          setUserLocation(coordsFromPosition(position));
                        },
                        (error) => {
                          console.warn("Geolocation error:", error);
                          if (error.code === error.PERMISSION_DENIED) {
                            setShowUserLocation(false);
                            setUserLocation(null);
                            return;
                          }
                          if (localHost && Number.isFinite(latitude) && Number.isFinite(longitude)) {
                            setUserLocation({ lat: latitude, lng: longitude });
                          }
                        },
                        GEO_FRESH
                      );
                    } else if (
                      localHost &&
                      Number.isFinite(latitude) &&
                      Number.isFinite(longitude)
                    ) {
                      setUserLocation({ lat: latitude, lng: longitude });
                    }
                  } else {
                    setShowUserLocation(false);
                    setUserLocation(null);
                    setSelectedMarkerId(null);
                    navigationMarkerIdRef.current = null;
                    setNavigationMarkerId(null);
                    setRoutes([]);
                    shouldHaveRoutesRef.current = false;
                    lastRouteFetchPosition.current = null;
                  }
                }}
                onClick={(e) => {
                  // Stop propagation to prevent triggering drag on checkbox click
                  e.stopPropagation();
                }}
              />
              {showUserLocation && (
                <svg
                  viewBox="0 0 12 12"
                  style={{
                    width: 9,
                    height: 9,
                    position: "absolute",
                    top: "50%",
                    left: "50%",
                    transform: "translate(-50%, -50%)",
                    pointerEvents: "none",
                    zIndex: 2,
                  }}
                >
                  <path
                    d="M2 6 L5 9 L10 2"
                    stroke="white"
                    strokeWidth="3.5"
                    fill="none"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              )}
            </div>
            <span
              style={{
                fontWeight: 500,
                lineHeight: 1,
                fontFamily:
                  "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
              }}
            >
              {t("public.showMyLocation")}
            </span>
          </label>
        </div>
      )}

      {interactive && onLocationChange && (
        <div
          style={{
            position: "absolute",
            top: 8,
            left: 8,
            background: "white",
            padding: "8px 12px",
            borderRadius: 4,
            fontSize: 12,
            fontFamily:
              "'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
            boxShadow: "0 2px 4px rgba(0,0,0,0.2)",
            zIndex: 1,
          }}
        >
          {t("admin.clickOrDragMarker")}
        </div>
      )}
      <style>{`
        @keyframes pulse {
          0% {
            transform: scale(1);
            opacity: 1;
          }
          100% {
            transform: scale(2);
            opacity: 0;
          }
        }
      `}</style>
    </div>
  );
}
