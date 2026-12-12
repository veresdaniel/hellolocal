export type TileScope = {
  unrestricted: boolean;
  siteIds: string[];
  regionEditorSiteIds: string[];
  regionAdminSiteIds: string[];
  townIds: string[];
  placeIds: string[];
};

/** Content-section dashboard tiles (daily editorial work). */
export type ContentTileId =
  | "mobileWizard"
  | "newContent"
  | "towns"
  | "places"
  | "events"
  | "collections"
  | "access"
  | "eventLog"
  | "siteStatus";

export type ScopeGate = "towns" | "ownTowns" | "places" | "events" | "regionEditor" | "regionAdmin";

export function scopeAllows(
  gate: ScopeGate,
  role: string | null,
  scope: TileScope | null
): boolean {
  if (role === "superadmin" || scope?.unrestricted) return true;
  if (!scope) return false;
  if (gate === "ownTowns") return scope.townIds.length > 0;
  if (gate === "towns") {
    return scope.regionEditorSiteIds.length > 0 || scope.townIds.length > 0;
  }
  if (gate === "places" || gate === "events") {
    return (
      scope.regionEditorSiteIds.length > 0 ||
      scope.townIds.length > 0 ||
      scope.placeIds.length > 0
    );
  }
  if (gate === "regionEditor") return scope.regionEditorSiteIds.length > 0;
  return scope.regionAdminSiteIds.length > 0;
}

/**
 * Content hub tiles. Categories live under Platform (superadmin only), not here.
 *
 * Mobile: one create entry (`mobileWizard`) — do not also show `newContent`
 * (same job: start a place/event). Desktop: classic `newContent` picker only.
 * Order: create → browse/manage destinations.
 */
export function visibleContentTiles(
  role: string | null,
  scope: TileScope | null,
  opts?: { isMobile?: boolean }
): ContentTileId[] {
  const isMobile = opts?.isMobile === true;
  const createTile: ContentTileId = isMobile ? "mobileWizard" : "newContent";
  if (role === "superadmin" || scope?.unrestricted) {
    return [createTile, "places", "events", "collections"];
  }
  if (!scope) return [];
  const regionEditor = scope.regionEditorSiteIds.length > 0;
  const townAdmin = scope.townIds.length > 0 && !regionEditor;
  const placeAdmin = scope.placeIds.length > 0 && !regionEditor && scope.townIds.length === 0;
  const canEditorial = regionEditor || townAdmin || placeAdmin;
  const tiles: ContentTileId[] = [];
  if (townAdmin) tiles.push("towns");
  if (canEditorial) {
    tiles.push(createTile, "places", "events");
  }
  if (regionEditor || townAdmin || placeAdmin) tiles.push("eventLog");
  return tiles;
}
