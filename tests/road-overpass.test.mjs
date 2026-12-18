import assert from "node:assert/strict";
import { test } from "node:test";
import { loadSource } from "./security/load-source.mjs";

const bounds = { south: 43.185, west: -1.5, north: 49.815, east: 8.5 };
const highwayValues = ["motorway", "motorway_link"];
const categories = ["motorways"];
const sharedWay = { type: "way", id: 8, nodes: [101, 102], geometry: [{ lat: 46, lon: 3 }, { lat: 48, lon: 4 }] };
class OverpassUnavailableError extends Error {}

function roadOverpass(queryOverpass) {
  return loadSource("lib/dromap/server/road-overpass.ts", {
    "./overpass": { OverpassUnavailableError, queryOverpass },
  });
}

function readBounds(query) {
  const [south, west, north, east] = query.match(/\(([-.\d]+(?:,[-.\d]+){3})\)/)[1].split(",").map(Number);
  return { south, west, north, east };
}

test("les autoroutes d’une zone d’environ 565 000 km² sont demandées par secteurs dès le départ", async () => {
  const cells = [];
  let active = 0;
  let maxActive = 0;
  const { fetchRoadWays, getRoadQueryAreaKm2 } = roadOverpass(async (query, options) => {
    assert.match(query, /way\["highway"="motorway_link"\]/);
    assert.match(query, /out body geom qt/);
    assert.equal(options.subdivideOnFailure, false);
    const cell = readBounds(query);
    cells.push(cell);
    const id = 100 + cells.length;
    maxActive = Math.max(maxActive, ++active);
    await Promise.resolve();
    active -= 1;
    return { elements: [sharedWay, { type: "way", id }] };
  });

  const { elements } = await fetchRoadWays(bounds, highwayValues, categories, new AbortController().signal);
  assert.ok(cells.length > 1);
  assert.ok(maxActive <= 3);
  assert.ok(cells.every((cell) => getRoadQueryAreaKm2(cell) <= 75_000));
  const surface = (cell) => (cell.north - cell.south) * (cell.east - cell.west);
  assert.ok(Math.abs(cells.reduce((sum, cell) => sum + surface(cell), 0) - surface(bounds)) < 1e-8);
  assert.equal(elements.length, cells.length + 1);
  assert.deepEqual(elements[0], sharedWay);
});

test("seul un secteur en échec est redécoupé et un résultat partiel est refusé", async () => {
  const smallBounds = { south: 44, west: 0, north: 45, east: 1 };
  let failSubcell = false;
  const cells = [];
  const { fetchRoadWays } = roadOverpass(async (query) => {
    const cell = readBounds(query);
    cells.push(cell);
    if (cell.north - cell.south === 1 || (failSubcell && cell.south === 44)) {
      throw new OverpassUnavailableError("Délai dépassé");
    }
    return { elements: [sharedWay] };
  });

  assert.deepEqual(
    (await fetchRoadWays(smallBounds, highwayValues, categories, new AbortController().signal)).elements,
    [sharedWay],
  );
  assert.equal(cells.length, 3);
  failSubcell = true;
  await assert.rejects(
    fetchRoadWays(smallBounds, highwayValues, categories, new AbortController().signal),
    OverpassUnavailableError,
  );
});

test("l’API conserve la limite autoroutière et distingue une panne de la source", async () => {
  const { getRoadQueryAreaKm2 } = roadOverpass(async () => ({ elements: [] }));
  let unavailable = false;
  const { GET } = loadSource("app/api/dromap/routes/route.ts", {
    "next/server": { NextResponse: Response },
    "@/lib/dromap/server/request-security": { withRequestSecurity: (handler) => handler },
    "@/lib/dromap/server/overpass": { OverpassUnavailableError },
    "@/lib/dromap/server/road-overpass": {
      getRoadQueryAreaKm2,
      RoadImportTooLargeError: class extends Error {},
      fetchRoadWays: async (_bounds, highways) => {
        assert.deepEqual(highways, highwayValues);
        if (unavailable) throw new OverpassUnavailableError("Délai dépassé");
        return { elements: [{ ...sharedWay, tags: { highway: "motorway", ref: "A1" } }] };
      },
    },
  });
  const params = new URLSearchParams({ ...bounds, categories: "motorways" });
  const request = { nextUrl: { searchParams: params }, signal: new AbortController().signal };
  const success = await GET(request);
  assert.equal(success.status, 200);
  assert.equal((await success.json()).features.length, 1);
  unavailable = true;
  const failure = await GET(request);
  assert.equal(failure.status, 503);
  assert.equal((await failure.json()).code, "ROAD_SOURCE_UNAVAILABLE");
  params.set("categories", "local");
  const tooLarge = await GET(request);
  assert.equal(tooLarge.status, 413);
  assert.equal((await tooLarge.json()).code, "ZONE_TOO_LARGE");
});
