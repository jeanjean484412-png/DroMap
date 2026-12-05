import type { DroMapCustomMarkerDefinition } from "@/stores/editor-custom-markers";
import { getCustomMarkerCanvasImage } from "./custom-marker-rendering";

export const MARKER_HIT_AREA_SIZE = 128;
const MAX_CACHED_AREAS = 128;

type MarkerHitArea = { path: string; top: number; right: number; bottom: number; left: number };
type MarkerHitAreaCacheEntry = {
  dataUrl: string;
  area?: MarkerHitArea | null;
  pending: Promise<MarkerHitArea | null>;
};
const cache = new Map<string, MarkerHitAreaCacheEntry>();

function measureMarkerHitArea(image: HTMLImageElement): MarkerHitArea | null {
  const size = MARKER_HIT_AREA_SIZE;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const context = canvas.getContext("2d");
  if (!context || !image.naturalWidth || !image.naturalHeight) return null;

  const fit = size / Math.max(image.naturalWidth, image.naturalHeight);
  const width = image.naturalWidth * fit;
  const height = image.naturalHeight * fit;
  context.drawImage(image, (size - width) / 2, (size - height) / 2, width, height);
  const { data } = context.getImageData(0, 0, size, size);
  const runs: string[] = [];
  let firstRow = size;
  let lastRow = 0;
  let firstColumn = size;
  let lastColumn = 0;

  for (let y = 0; y < size; y++) {
    let start = -1;
    for (let x = 0; x <= size; x++) {
      const visible = x < size && data[(y * size + x) * 4 + 3] > 8;
      if (visible && start < 0) start = x;
      if (!visible && start >= 0) {
        const length = x - start;
        runs.push(`M${start} ${y}h${length}v1h-${length}z`);
        firstRow = Math.min(firstRow, y);
        lastRow = y + 1;
        firstColumn = Math.min(firstColumn, start);
        lastColumn = Math.max(lastColumn, x);
        start = -1;
      }
    }
  }
  return runs.length ? { path: runs.join(""), top: firstRow / size, right: lastColumn / size,
    bottom: lastRow / size, left: firstColumn / size } : null;
}

export function getCachedMarkerHitArea(marker: DroMapCustomMarkerDefinition) {
  const entry = cache.get(marker.id);
  return entry?.dataUrl === marker.dataUrl ? entry.area : undefined;
}

export function loadMarkerHitArea(marker: DroMapCustomMarkerDefinition) {
  const cached = cache.get(marker.id);
  if (cached?.dataUrl === marker.dataUrl) return cached.pending;

  const image = getCustomMarkerCanvasImage(marker);
  if (!image || typeof document === "undefined") return Promise.resolve(null);
  const entry: MarkerHitAreaCacheEntry = {
    dataUrl: marker.dataUrl,
    pending: image.decode()
      .then(() => measureMarkerHitArea(image))
      .catch(() => null)
      .then((area) => {
        entry.area = area;
        return area;
      }),
  };
  if (cache.size >= MAX_CACHED_AREAS && !cached) {
    const oldestId = cache.keys().next().value;
    if (oldestId !== undefined) cache.delete(oldestId);
  }
  cache.set(marker.id, entry);
  return entry.pending;
}
