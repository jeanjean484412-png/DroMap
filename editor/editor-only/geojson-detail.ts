import { simplify } from "@turf/simplify";
import type { DromapGeoJsonGeometry, DromapGeoJsonPrecisionMode } from "@/stores/editor-geojson-layers";

type Position = [number, number];
type Polygon = Extract<DromapGeoJsonGeometry, { type: "Polygon" | "MultiPolygon" }>;
export type BoundaryData = { interval: number; geometries: Record<string, [Polygon, Polygon]> };
export type DetailRequest = {
  id: number;
  mode: DromapGeoJsonPrecisionMode;
  zoom: number;
  dataset?: string;
  features: [number, DromapGeoJsonGeometry][];
};
export type DetailResult = [number, DromapGeoJsonGeometry][];

const boundaryIntervals = new Map([
  ["france-regions-detailed", 500],
  ["france-departments-detailed", 500],
  ["natural-earth-countries-110m", 5000],
  ["natural-earth-countries-50m", 5000],
  ["natural-earth-countries-10m", 1000],
]);

export function supportsBoundaryDetail(dataset?: string) {
  return Boolean(dataset && boundaryIntervals.has(dataset));
}

function getTolerance(mode: DromapGeoJsonPrecisionMode, zoom: number) {
  const pixels = mode === "light" ? 2 : mode === "intermediate" ? 1 : 0.6;
  return pixels * 360 / (256 * 2 ** zoom);
}

export function getBoundaryLevel(mode: DromapGeoJsonPrecisionMode, zoom: number, interval: number) {
  const meters = getTolerance(mode, zoom) * 111319.49;
  if (mode === "original" || meters < interval) return -1;
  return meters >= interval * 4 ? 1 : 0;
}

export function getCatalogBoundaryLevel(dataset: string | undefined, mode: DromapGeoJsonPrecisionMode, zoom: number) {
  const interval = dataset && boundaryIntervals.get(dataset);
  return interval ? getBoundaryLevel(mode, zoom, interval) : -1;
}

function simplifyLine(line: Position[], tolerance: number): Position[] {
  if (line.length < 3) return line;
  // Les distances de Turf sont calculées dans le plan Web Mercator.
  // Conserver les références des sommets évite toute reprojection inverse.
  const originals = new Map<number[], Position>();
  const projected = line.map((position) => {
    const [lng, lat] = position;
    const point = [lng, Math.asinh(Math.tan(lat * Math.PI / 180)) * 180 / Math.PI];
    originals.set(point, position);
    return point;
  });
  try {
    const result = simplify(
      { type: "LineString", coordinates: projected },
      { tolerance, highQuality: true, mutate: true },
    );
    const points = result.coordinates.map((point) => originals.get(point));
    if (points.length < 2 || points.some((point) => !point)) return line;
    return points as Position[];
  } catch {
    // Ligne dégénérée ou récursion trop profonde dans Douglas-Peucker.
    return line;
  }
}

async function getBoundaryGeometries(
  features: DetailRequest["features"],
  data: BoundaryData,
  level: number,
): Promise<DetailResult> {
  if (level < 0) return [];
  const result: DetailResult = [];
  for (const [index, geometry] of features) {
    if (geometry.type !== "Polygon" && geometry.type !== "MultiPolygon") continue;
    const bytes = new TextEncoder().encode(JSON.stringify([geometry.type, geometry.coordinates]));
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    const key = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
    const simplified = data.geometries[key]?.[level];
    // Une seule divergence suffit pour conserver tout le calque à pleine précision.
    if (!simplified) return [];
    result.push([index, simplified]);
  }
  return result;
}

export async function prepareGeoJsonDetail(request: DetailRequest, boundaries?: BoundaryData) {
  const { mode, zoom, features } = request;
  if (mode === "original") return [];
  const tolerance = getTolerance(mode, zoom);
  const result: DetailResult = [];
  for (const [index, geometry] of features) {
    if (geometry.type === "LineString") {
      const coordinates = simplifyLine(geometry.coordinates, tolerance);
      if (coordinates.length < geometry.coordinates.length) result.push([index, { type: "LineString", coordinates }]);
    } else if (geometry.type === "MultiLineString") {
      const coordinates = geometry.coordinates.map((line) => simplifyLine(line, tolerance));
      if (coordinates.some((line, i) => line.length < geometry.coordinates[i].length)) {
        result.push([index, { type: "MultiLineString", coordinates }]);
      }
    }
  }
  if (boundaries) {
    const level = getBoundaryLevel(mode, zoom, boundaries.interval);
    result.push(...await getBoundaryGeometries(features, boundaries, level));
  }
  return result;
}
