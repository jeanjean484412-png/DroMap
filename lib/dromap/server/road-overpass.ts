import "server-only";
import { getDromapRoadImportMaxAreaKm2, type DromapRoadImportCategory } from "../road-import";
import { OverpassUnavailableError, queryOverpass } from "./overpass";

export type RoadQueryBounds = {
  south: number;
  west: number;
  north: number;
  east: number;
};

const ROAD_QUERY_TIMEOUT_MS = 47_000;
const CELL_TIMEOUT_MS = 14_000;
const MAX_ACTIVE_CELLS = 3;
const MAX_RAW_ROAD_WAYS = 60_000;
const MAX_ROAD_DATA_BYTES = 48 * 1024 * 1024;
const EUROPE_OVERPASS_ENDPOINT = "https://ovp.dresel.systems/api/interpreter";

export class RoadImportTooLargeError extends Error {
  constructor() {
    super("La zone contient trop de données routières pour une sélection interactive. Réduis la zone ou choisis moins de catégories.");
  }
}

function getBoundsDimensions({ south, west, north, east }: RoadQueryBounds) {
  const latitude = (south + north) / 2;
  return {
    width: (east - west) * 111.32 * Math.max(0.05, Math.cos(latitude * Math.PI / 180)),
    height: (north - south) * 111.32,
  };
}

export function getRoadQueryAreaKm2(bounds: RoadQueryBounds) {
  const { width, height } = getBoundsDimensions(bounds);
  return width * height;
}

function splitBounds(bounds: RoadQueryBounds): [RoadQueryBounds, RoadQueryBounds] {
  const { width, height } = getBoundsDimensions(bounds);
  if (width >= height) {
    const middle = (bounds.west + bounds.east) / 2;
    return [{ ...bounds, east: middle }, { ...bounds, west: middle }];
  }
  const middle = (bounds.south + bounds.north) / 2;
  return [{ ...bounds, north: middle }, { ...bounds, south: middle }];
}

function buildRoadQuery(bounds: RoadQueryBounds, highwayValues: string[]) {
  const bbox = [bounds.south, bounds.west, bounds.north, bounds.east].join(",");
  const ways = highwayValues.map((value) => `way["highway"="${value}"](${bbox});`);
  // Keep the full ways and node IDs so junctions can be rebuilt across cells.
  return `[out:json][timeout:11];\n(\n${ways.join("\n")}\n);\nout body geom qt;`;
}

export async function fetchRoadWays(
  bounds: RoadQueryBounds,
  highwayValues: string[],
  categories: DromapRoadImportCategory[],
  requestSignal: AbortSignal,
) {
  const maxArea = Math.min(75_000, getDromapRoadImportMaxAreaKm2(categories) / 4);
  const cells = [bounds];
  for (let index = 0; index < cells.length;) {
    if (getRoadQueryAreaKm2(cells[index]) <= maxArea) index += 1;
    else cells.splice(index, 1, ...splitBounds(cells[index]));
  }

  const controller = new AbortController();
  const signal = AbortSignal.any([
    requestSignal,
    controller.signal,
    AbortSignal.timeout(ROAD_QUERY_TIMEOUT_MS),
  ]);
  const ways = new Map<number, Record<string, unknown>>();
  let bytes = 0;
  let nextCell = 0;

  async function loadCell(cell: RoadQueryBounds, allowSplit: boolean): Promise<void> {
    if (signal.aborted) throw new OverpassUnavailableError("Requête routière interrompue.");
    const { south, west, north, east } = cell;
    const preferredEndpoint = south >= 41 && west >= -6 && north <= 52 && east <= 10
      ? EUROPE_OVERPASS_ENDPOINT
      : undefined;

    let result: Awaited<ReturnType<typeof queryOverpass>>;
    try {
      result = await queryOverpass(buildRoadQuery(cell, highwayValues), {
        preferredEndpoint, signal, timeoutMs: CELL_TIMEOUT_MS, subdivideOnFailure: false,
      });
    } catch (error) {
      if (!(error instanceof OverpassUnavailableError) || !allowSplit || signal.aborted) throw error;
      for (const subcell of splitBounds(cell)) await loadCell(subcell, false);
      return;
    }

    for (const way of result.elements) {
      if (way.type !== "way" || typeof way.id !== "number" || ways.has(way.id)) continue;
      bytes += Buffer.byteLength(JSON.stringify(way));
      if (ways.size >= MAX_RAW_ROAD_WAYS || bytes > MAX_ROAD_DATA_BYTES) {
        throw new RoadImportTooLargeError();
      }
      ways.set(way.id, way);
    }
  }

  async function runWorker() {
    while (nextCell < cells.length) {
      const cell = cells[nextCell++];
      await loadCell(cell, true);
    }
  }

  try {
    await Promise.all(Array.from({ length: Math.min(MAX_ACTIVE_CELLS, cells.length) }, runWorker));
    return { elements: [...ways.keys()].sort((a, b) => a - b).map((id) => ways.get(id)!) };
  } finally {
    controller.abort();
  }
}
