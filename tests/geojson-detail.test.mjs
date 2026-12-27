import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { loadSource } from "./security/load-source.mjs";

const { prepareGeoJsonDetail } = loadSource("editor/editor-only/geojson-detail.ts");
const { createDromapGeoJsonLayerFromFeatures, getGeoJsonLayerLoadedDisplayData } =
  loadSource("stores/editor-geojson-layers.ts");
const { createGeoJsonViewportIndex } = loadSource("editor/editor-only/geojson-viewport-index.ts");

test("les routes gagnent en détail au zoom et les données de sortie restent originales", async () => {
  const coordinates = Array.from({ length: 5000 }, (_, i) => [i / 1000, 48 + Math.sin(i / 30) / 100]);
  const geometry = { type: "LineString", coordinates };
  const original = structuredClone(geometry);
  const layer = createDromapGeoJsonLayerFromFeatures([{ type: "Feature", geometry, properties: {} }], {
    precisionMode: "light",
  });
  const request = { mode: "light", features: [[0, geometry]] };
  const [[, far]] = await prepareGeoJsonDetail({ ...request, zoom: 4 });
  const [[, near]] = await prepareGeoJsonDetail({ ...request, zoom: 14 });
  assert.ok(far.coordinates.length < near.coordinates.length);
  assert.deepEqual(far.coordinates[0], coordinates[0]);
  assert.deepEqual(far.coordinates.at(-1), coordinates.at(-1));
  assert.deepEqual(await prepareGeoJsonDetail({ ...request, mode: "original", zoom: 4 }), []);
  assert.deepEqual(getGeoJsonLayerLoadedDisplayData(layer, null).features[0].geometry, original);
});

test("une frontière commune est simplifiée ensemble ou conservée intégralement", async () => {
  const polygon = (ring) => ({ type: "Polygon", coordinates: [ring] });
  const a = polygon([[0, 0], [1, 0], [1.01, 1], [1, 2], [0, 2], [0, 0]]);
  const b = polygon([[1, 0], [2, 0], [2, 2], [1, 2], [1.01, 1], [1, 0]]);
  const geometries = {};
  for (const shape of [a, b]) {
    const key = createHash("sha256").update(JSON.stringify([shape.type, shape.coordinates])).digest("hex");
    const reduced = polygon(shape.coordinates[0].filter(([x]) => x !== 1.01));
    geometries[key] = [shape, reduced];
  }
  const request = { mode: "light", zoom: 4, features: [[0, a], [1, b]] };
  const boundaries = { interval: 500, geometries };
  const [[, left], [, right]] = await prepareGeoJsonDetail(request, boundaries);
  assert.deepEqual(left.coordinates[0].slice(1, 3), right.coordinates[0].slice(-2).reverse());
  assert.deepEqual(await prepareGeoJsonDetail({ ...request, zoom: 16 }, boundaries), []);
  assert.deepEqual(await prepareGeoJsonDetail(request), []);
  b.coordinates[0][4][0] = 1.02;
  assert.deepEqual(await prepareGeoJsonDetail(request, boundaries), []);
});

test("les frontières françaises préparent deux niveaux et le changement de précision garde la source", () => {
  for (const [dataset, expected] of [["france-regions-detailed", 23], ["france-departments-detailed", 238]]) {
    const { geometries } = JSON.parse(readFileSync(new URL(`../public/geojson-detail/${dataset}.json`, import.meta.url)));
    const features = Object.values(geometries).map(([geometry]) => ({ type: "Feature", geometry, properties: {} }));
    const layer = createDromapGeoJsonLayerFromFeatures(features, { catalogDatasetId: dataset, precisionMode: "original" });
    const index = createGeoJsonViewportIndex({ ...layer, precisionMode: "light" });
    assert.equal(index.sourceData, layer.data);
    for (const level of [0, 1]) {
      const edges = new Map();
      const pairs = new Set();
      Object.values(geometries).forEach((levels, id) => {
        const { type, coordinates } = levels[level];
        const polygons = type === "Polygon" ? [coordinates] : coordinates;
        for (const ring of polygons.flat()) {
          for (let i = 1; i < ring.length; i++) {
            const edge = [String(ring[i - 1]), String(ring[i])].sort().join("|");
            if (edges.has(edge) && edges.get(edge) !== id) pairs.add(`${edges.get(edge)}:${id}`);
            edges.set(edge, id);
          }
        }
      });
      assert.equal(pairs.size, expected);
    }
  }
});
