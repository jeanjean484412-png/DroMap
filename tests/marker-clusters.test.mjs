import assert from "node:assert/strict";
import { test } from "node:test";
import { loadSource } from "./security/load-source.mjs";

const { clusterView, clusterDefaults, parseClusters } = loadSource("lib/dromap/marker-clusters.ts");
const settings = { ...clusterDefaults, enabled: true };
const point = (x, y = 0) => ({
  type: "Feature", id: String(x),
  properties: { type: "marker", style: {}, meta: { version: 1 }, label: String(x) },
  geometry: { type: "Point", coordinates: [x, y] },
});

test("zoom, filtrage, désactivation et intégrité des points", () => {
  const text = { ...point(4), properties: { type: "text" } };
  const source = [point(0), point(1), point(90), text];
  const before = structuredClone(source);
  assert.equal(clusterView(source, settings, 4).members.size, 2);
  assert.equal(clusterView(source, settings, 10).members.size, 3);
  assert.equal(clusterView(source.slice(0, 2), settings, 4).members.size, 1);
  assert.equal(clusterView(source, clusterDefaults, 4).features, source);
  assert.deepEqual(source, before);
});

test("antiméridien et groupes manuels indépendants du zoom", () => {
  const source = [point(179.9), point(-179.9), point(0)];
  for (const manual of [true, false]) {
    const view = clusterView(source, { ...settings, manual, groups: 2 }, manual ? 17 : 5);
    assert.equal(view.members.size, 2);
    assert.equal(Math.abs(view.features[1].geometry.coordinates[0]), 180);
    assert.equal(view.features[1].properties.style.markerSize, settings.max);
    assert.equal(view.features[0].properties.style.color, settings.low);
  }
  assert.equal(clusterView([point(1), point(1)], { ...settings, manual: true }, 5).members.size, 1);
});

test("légende et rendu SVG, personnalisation sans changer les membres", () => {
  const { getLegendEntries } = loadSource("editor/legend-entry.ts");
  const { getMarkerSymbolHtml } = loadSource("editor/marker-symbol.ts");
  const points = Array.from({ length: 5000 }, (_, i) => point(i / 100, i % 60));
  const view = clusterView(points, { ...settings, manual: true, groups: 30 }, 6);
  assert.equal([...view.members.values()].flat().length, 5000);
  assert.ok(getLegendEntries(view.features).length <= 5);
  const same = clusterView(points, { ...settings, manual: true, groups: 30, gradient: false, numbers: false, proportional: false }, 6);
  assert.equal(same.members.values().next().value, view.members.values().next().value);
  assert.match(getMarkerSymbolHtml(view.features[0]), /<text/);
  assert.doesNotMatch(getMarkerSymbolHtml(same.features[0]), /<text/);
  assert.equal(parseClusters({ low: "bad", groups: -2 }).groups, 1);
  assert.equal(parseClusters({ low: "bad" }).low, settings.low);
});

test("sélection mixte, superposition et compatibilité des anciens carrés", () => {
  const { getFeaturesByDrawOrder } = loadSource("lib/dromap/feature-order.ts");
  const area = {
    ...point(80), properties: { type: "zone", style: {}, layerRenderOrder: 50, order: 1e9 },
    geometry: { type: "Polygon", coordinates: [[[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]] }
  };
  const line = {
    ...point(81), properties: { type: "line", style: {} },
    geometry: { type: "LineString", coordinates: [[0, 0], [1, 0]] }
  };
  const text = { ...point(82), properties: { type: "text", style: {} } };
  const items = [area, line, text, point(4), point(5)];
  const before = structuredClone(items);
  const config = { ...settings, ids: ["81", "82", "4"], manual: true, groups: 1, shape: "diamond" };
  const result = clusterView(items, config, 4);
  assert.equal(result.members.values().next().value.length, 3);
  assert.deepEqual(result.features.slice(0, 2), [area, items[4]]);
  const group = getFeaturesByDrawOrder(result.features).at(-1);
  assert.equal(group.properties.style.clusterBadge.shape, "diamond");
  assert.equal(clusterView(items, { ...config, ids: [] }, 4).features, items);
  assert.equal(parseClusters({ square: true }).shape, "square");
  assert.deepEqual(items, before);
});

test("la densité additionne les contributions et suit la sélection sans perdre les zones", () => {
  const { density } = loadSource("lib/dromap/cluster-heat.ts");
  const zone = {
    ...point(80), properties: { type: "zone", style: {} },
    geometry: { type: "Polygon", coordinates: [[[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]] }
  };
  const config = { ...settings, ids: ["80", "0.5"], shape: "heat" };
  const result = clusterView([zone, point(.5, .5), point(2)], config, 6);
  assert.equal(result.features.length, 2);
  const field = result.features.at(-1).properties.style.clusterBadge.heat;
  assert.equal(field.points.length, 2);
  const { getLegendEntries } = loadSource("editor/legend-entry.ts");
  const { getMarkerSymbolHtml } = loadSource("editor/marker-symbol.ts");
  const { getExportLegendEntrySymbolMetrics } = loadSource("editor/export-legend-layout.ts");
  const { getLocalization } = loadSource("lib/dromap/i18n/locale.ts");
  const [entry] = getLegendEntries([result.features.at(-1)]);
  assert.equal(entry.label, "Densité relative");
  assert.equal(getLegendEntries(entry.features, { t: getLocalization("en").t })[0].label, "Relative density");
  const metrics = getExportLegendEntrySymbolMetrics(entry, 48);
  const svg = getMarkerSymbolHtml(entry.representativeFeature, {size: metrics.symbolSize, legendArtwork: true});
  assert.ok(svg.includes('width="' + metrics.symbolBoxWidth + '"'));
  assert.deepEqual([...svg.matchAll(/>(\d+)%<\/text>/g)].map(match => Number(match[1])), [0,25,50,75,100]);
  const grid = density(field);
  assert.ok(grid.peak > 1.9);
  assert.ok(grid.values.some(n => n > 0 && n < 1));
  assert.equal(grid.values[0], 0);
  assert.ok(grid.west < .5 && grid.east > .5 && grid.north > .5 && grid.south < .5);
});

test("GeoJSON filtré, géométries multiples, rendu mixte et restauration des calques", () => {
  const { groupGeoJsonLayers } = loadSource("editor/geojson-clusters.ts", {
    "@/stores/editor-layers": {},
  });
  const feature = (type, coordinates, category = "A") => ({
    type: "Feature", geometry: { type, coordinates }, properties: { category },
  });
  const layer = {
    id: "sites", name: "Sites", visible: true, opacity: 1, style: { strokeOpacity: 1 },
    data: { type: "FeatureCollection", features: [
      feature("Point", [1, 1], "B"),
      feature("MultiPoint", [[0, 0], [1, 1], [60, 60]]),
      feature("LineString", [[0, 0], [1, 1]]),
      feature("Polygon", [[[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]]),
    ] },
  };
  const bounds = { southWest: { lat: -1, lng: -1 }, northEast: { lat: 2, lng: 2 } };
  const source = [layer, { ...layer, id: "hidden", visible: false }];
  const original = structuredClone(source);
  const filter = { layerId: "sites", enabled: true, attribute: "category", value: "A" };
  const config = parseClusters({ ...settings, geoFilters: [filter, { ...filter, layerId: "hidden" }] });
  assert.equal(config.geoFilters.length, 2);
  assert.equal(clusterDefaults.geoFilters.length, 0);
  const view = groupGeoJsonLayers(source, config, bounds);
  assert.equal(view.points.length, 2);
  assert.equal(view.layers[0].data.features[0], layer.data.features[0]);
  assert.deepEqual(view.layers[0].data.features[1].geometry.coordinates, [[60, 60]]);
  assert.equal(view.layers[1], source[1]);
  const all = parseClusters({ ...config, geoFilters: [{ ...filter, includePaths: true }] });
  const mixed = groupGeoJsonLayers(source, all, bounds);
  assert.equal(mixed.points.length, 4);
  const markers = [point(0)];
  assert.equal(clusterView(markers, { ...all, manual: true, groups: 1 }, 5, mixed.points)
    .features[0].properties.style.clusterBadge.count, 5);
  assert.equal(clusterView(markers, { ...all, shape: "heat", ids: [] }, 5, mixed.points)
    .features.at(-1).properties.style.clusterBadge.heat.points.length, 4);
  assert.equal(groupGeoJsonLayers(source, { ...config, enabled: false }, bounds).layers, source);
  assert.deepEqual(source, original);
});
