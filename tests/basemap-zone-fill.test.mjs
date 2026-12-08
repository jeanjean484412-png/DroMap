import assert from "node:assert/strict";
import { test } from "node:test";
import { loadSource } from "./security/load-source.mjs";

const country = [[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]];
const lake = [[4, 4], [6, 4], [6, 6], [4, 6], [4, 4]];
const neighboringCountry = [[10, 0], [20, 0], [20, 10], [10, 10], [10, 0]];
const openLine = [[25, 0], [30, 0], [30, 5], [25, 5]];
const collection = {
  type: "FeatureCollection",
  features: [
    { type: "Feature", properties: { NAME: "Pays A" }, geometry: { type: "Polygon", coordinates: [country, lake] } },
    { type: "Feature", properties: { NAME: "Pays B" }, geometry: { type: "Polygon", coordinates: [neighboringCountry] } },
    { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: openLine } },
  ],
};

test("le fond colore les zones fermées en préservant les trous", () => {
  const { getDromapBasemapConfig } = loadSource("lib/dromap/basemap.ts");
  const { getRenderableBasemapPolygons } = loadSource("lib/dromap/basemap-boundaries.ts");
  const [layer] = getDromapBasemapConfig("white-borders").boundaryOverlay.layers;
  assert.deepEqual(getRenderableBasemapPolygons(collection, layer), [
    [country, lake],
    [neighboringCountry],
  ]);
});

test("la suggestion de remplissage exige une même zone délimitée pour tous les clics", async () => {
  const boundaries = loadSource("lib/dromap/basemap-boundaries.ts");
  const { findBasemapFillTerritory } = loadSource("editor/zone-fill.ts", {
    "@/lib/dromap/basemap-boundaries": {
      ...boundaries,
      loadDromapBoundaryFeatureCollection: async () => collection,
    },
    "@/stores/editor-geojson-layers": {},
  });
  assert.equal((await findBasemapFillTerritory("white-borders", [1, 1], [[1, 2], [2, 1]])).sourceLabel, "Pays A");
  assert.equal(await findBasemapFillTerritory("white-borders", [1, 1], [[11, 1]]), null);
  assert.equal(await findBasemapFillTerritory("white-borders", [5, 5], [[5, 4.5]]), null);
  assert.equal(await findBasemapFillTerritory("white-borders", [26, 1], [[27, 1]]), null);
});

test("seuls les remplissages locaux visibles remplacent la couleur de fond", () => {
  const { getBasemapZoneColorOverrides } = loadSource("editor/zone-style.ts");
  const feature = {
    geometry: { type: "Polygon", coordinates: [country, lake] },
    properties: { type: "zone", zoneVariant: "boundary-fill", style: { fillOpacity: 0.25 } },
  };
  assert.deepEqual(getBasemapZoneColorOverrides([feature]), [[country, lake]]);
  for (const style of [{ fillOpacity: 0 }, { zoneFillEnabled: false }]) {
    assert.deepEqual(getBasemapZoneColorOverrides([
      { ...feature, properties: { ...feature.properties, style } },
    ]), []);
  }
});

test("la légende affiche la couleur par défaut du fond blanc vectoriel, même sans dessin", () => {
  const { getDromapBasemapConfig } = loadSource("lib/dromap/basemap.ts");
  const { getLegendEntries } = loadSource("editor/legend-entry.ts");
  const basemap = getDromapBasemapConfig("white-borders");
  const [initialEntry] = getLegendEntries([], { basemap });
  assert.equal(initialEntry.label, "Zones par défaut");
  assert.equal(initialEntry.representativeFeature.properties.style.fillColor, "#ffffff");
  assert.equal(initialEntry.representativeFeature.properties.style.zoneStrokeEnabled, true);

  const [coloredEntry] = getLegendEntries([], {
    basemap,
    basemapZoneColor: "#D8E9AF",
    legendGroupLabels: { [initialEntry.dedupeKey]: "Territoires" },
  });
  assert.equal(coloredEntry.label, "Territoires");
  assert.equal(coloredEntry.dedupeKey, initialEntry.dedupeKey);
  assert.equal(coloredEntry.representativeFeature.properties.style.fillColor, "#d8e9af");
  for (const id of ["blank-white", "ign-plan"]) {
    assert.deepEqual(getLegendEntries([], { basemap: getDromapBasemapConfig(id), basemapZoneColor: "#d8e9af" }), []);
  }
});
