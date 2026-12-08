import assert from "node:assert/strict";
import { test } from "node:test";
import { loadSource } from "./security/load-source.mjs";

const { getFeatureMapLabelAnchor, createFeatureMapLabelScreenLayouts } =
  loadSource("editor/feature-map-labels.ts");

const polygon = (...rings) => ({
  id: "zone",
  geometry: { type: "Polygon", coordinates: rings },
});
const bounds = (west, south, east, north) => ({
  southWest: { lng: west, lat: south },
  northEast: { lng: east, lat: north },
});
const rectangle = (west, south, east, north) => [
  [west, south], [east, south], [east, north], [west, north], [west, south],
];

test("l’étiquette se centre dans la portion visible de la zone", () => {
  const feature = polygon(rectangle(0, 0, 10, 10));
  assert.deepEqual(getFeatureMapLabelAnchor(feature, bounds(8, 2, 12, 4)), {
    lng: 9, lat: 3, placement: "center",
  });
  assert.deepEqual(getFeatureMapLabelAnchor(feature, bounds(-1, -1, 11, 11)), {
    lng: 5, lat: 5, placement: "center",
  });
  assert.equal(getFeatureMapLabelAnchor(feature, bounds(10, 2, 12, 4)), null);
});

test("l’étiquette évite les trous et retrouve une intersection étroite dans un coin", () => {
  const withHole = polygon(rectangle(0, 0, 10, 10), rectangle(2, 2, 8, 8));
  assert.equal(getFeatureMapLabelAnchor(withHole, bounds(3, 3, 7, 7)), null);
  assert.deepEqual(getFeatureMapLabelAnchor(withHole, bounds(1, 3, 5, 7)), {
    lng: 1.5, lat: 5, placement: "center",
  });

  const triangle = polygon([[0, 0], [8, 0], [0, 8], [0, 0]]);
  const anchor = getFeatureMapLabelAnchor(triangle, bounds(7, 0, 10, 5));
  assert.ok(anchor.lng > 7 && anchor.lat > 0 && anchor.lng + anchor.lat < 8);
});

test("une zone près de l’antiméridien utilise le cadrage de la zone de travail", () => {
  const feature = polygon([[178, 0], [-178, 0], [-178, 4], [178, 4], [178, 0]]);
  assert.deepEqual(getFeatureMapLabelAnchor(feature, bounds(179, 1, 183, 3)), {
    lng: 180.5, lat: 2, placement: "center",
  });
});

test("le texte d’une zone reste dans le cadre malgré un décalage manuel", () => {
  const feature = polygon(rectangle(0, 0, 10, 10));
  const viewport = { x: 0, y: 0, width: 400, height: 300 };
  const workspace = { x: 100, y: 80, width: 200, height: 130 };
  const layout = createFeatureMapLabelScreenLayouts([{
    feature,
    text: "Nom de la zone",
    anchorX: 120,
    anchorY: 100,
    preferredPlacement: "center",
    labelScale: 1,
    markerRadius: 0,
    maxTextWidth: 120,
    manualOffsetX: -80,
    manualOffsetY: 180,
  }], viewport, (text) => text.length * 6, [], workspace).get(feature.id);
  assert.equal(layout.centerX - layout.width / 2, workspace.x);
  assert.equal(layout.centerY + layout.height / 2, workspace.y + workspace.height);
});
