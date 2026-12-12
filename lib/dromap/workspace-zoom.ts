import type { DromapBasemapConfig } from "./basemap";

export const EDIT_MAP_ZOOM_OPTIONS = {
  zoomSnap: 0.25,
  zoomDelta: 0.25,
  wheelPxPerZoomLevel: 220,
};

const TILE_BASEMAP_EXTRA_SHARP_ZOOM = 1.35;
const SOLID_BASEMAP_EXTRA_GRAPHIC_ZOOM = 5;
const EDIT_EXTRA_DEZOOM_LEVELS = 1.25;

export function getLockedMinZoom(lockedBasemapZoom: number | null, fallbackZoom: number) {
  if (lockedBasemapZoom === null || !Number.isFinite(lockedBasemapZoom)) return fallbackZoom;
  return Math.max(0, lockedBasemapZoom - EDIT_EXTRA_DEZOOM_LEVELS);
}

export function getLockedMaxZoom(
  basemap: DromapBasemapConfig,
  lockedBasemapZoom: number | null,
  fallbackZoom: number,
) {
  if (lockedBasemapZoom === null || !Number.isFinite(lockedBasemapZoom)) return fallbackZoom;
  if (basemap.id === "ign-satellite" && basemap.kind === "tile") {
    return basemap.maxNativeZoom ?? basemap.maxZoom;
  }
  if (basemap.kind === "tile" || basemap.kind === "maplibre") {
    return Math.min(basemap.maxZoom, Math.floor(lockedBasemapZoom) + TILE_BASEMAP_EXTRA_SHARP_ZOOM);
  }
  return lockedBasemapZoom + SOLID_BASEMAP_EXTRA_GRAPHIC_ZOOM;
}
