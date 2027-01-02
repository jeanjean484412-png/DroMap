import assert from "node:assert/strict";
import { test } from "node:test";
import { loadSource } from "./security/load-source.mjs";

test("un marqueur enregistré au-dessus de 800 px est plafonné avant la mise à l’échelle de la carte", () => {
  const { getMarkerSizeForVisualScale, scaleFeatureForVisualZoom } = loadSource("lib/dromap/feature-visual-scale.ts");
  const feature = { properties: { type: "marker", style: { markerSize: 1200 } } };
  assert.equal(getMarkerSizeForVisualScale(feature, 0.5), 400);
  assert.equal(scaleFeatureForVisualZoom(feature, 10, 10).properties.style.markerSize, 800);
});

test("les anciens marqueurs et textes fusionnés retrouvent une taille modifiable au zoom de la carte", () => {
  const { restoreLegacyFeatureSizes, getFeatureVisualScaleForStaticRender } = loadSource("lib/dromap/feature-visual-scale.ts");
  const { getFeatureMarkerSize } = loadSource("editor/feature-style.ts");
  const make = (type, style) => ({
    type: "Feature", id: type, geometry: { type: "Point", coordinates: [0, 0] },
    properties: { type, style, featureGroupId: "group", label: type },
  });
  const source = [
    make("marker", { markerSize: 2098, visualReferenceZoom: 40, renderScale: 1 }),
    make("text", { fontSize: 704, textReferenceZoom: 40 }),
    make("marker", { markerSize: 800, visualReferenceZoom: 5.75 }),
  ];
  source[0].properties.symbol = { type: "custom-image", id: "image" };
  const restored = restoreLegacyFeatureSizes(source, 5.75);
  assert.equal(getFeatureMarkerSize(restored[0]), 2098 / 64);
  assert.equal(restored[1].properties.style.fontSize, 11);
  assert.equal(restored[0].properties.style.renderScale, undefined);
  assert.equal(restored[2], source[2]);
  assert.equal(source[0].properties.style.markerSize, 2098);
  for (const feature of restored) {
    assert.equal(getFeatureVisualScaleForStaticRender(feature, 6.75, 5.75), 2);
    assert.equal(feature.properties.featureGroupId, "group");
  }
  assert.deepEqual(restoreLegacyFeatureSizes(restored, 5.75), restored);
});

test("les limites de taille préservent l’écart entre les objets", () => {
  const { getSharedSizeRange } = loadSource("editor/feature-style.ts");
  assert.deepEqual(getSharedSizeRange(20, [
    { size: 20, min: 10, max: 100 },
    { size: 35, min: 12, max: 60 },
  ]), { min: 10, max: 45 });
});

test("les objets fusionnés se sélectionnent ensemble et leur déplacement est annulable en une fois", () => {
  const featuresModule = loadSource("stores/editor-features.ts");
  const selectionModule = loadSource("stores/editor-selection.ts", {
    "@/stores/editor-features": featuresModule,
  });
  const { translateGeometryByPixels } = loadSource("editor/feature-duplication.ts", {
    "@/stores/editor-features": featuresModule,
    "@/stores/editor-selection": selectionModule,
  });
  const features = featuresModule.useEditorFeaturesStore;
  const selection = selectionModule.useEditorSelectionStore;
  const marker = (id, coordinates) => ({
    type: "Feature", id, geometry: { type: "Point", coordinates },
    properties: { type: "marker", label: id, style: {}, meta: { version: 1 } },
  });
  features.getState().replaceFeatures([marker("a", [1, 2]), marker("b", [8, 9]), marker("c", [30, 30])]);
  features.getState().updateFeaturesWithHistory(["a", "b"], (feature) => ({
    ...feature, properties: { ...feature.properties, featureGroupId: "group" },
  }));
  selection.getState().setSelectedFeatureId("b");
  assert.deepEqual(selection.getState().selectedFeatureIds, ["b", "a"]);
  selection.getState().setSelectedFeatureId("b", { focusOnMap: true, individual: true });
  assert.deepEqual(selection.getState().selectedFeatureIds, ["b"]);
  selection.getState().setSelectedFeatureId("b");
  const map = {
    getZoom: () => 10,
    project: ([lat, lng]) => ({ add: ([x, y]) => [lng + x, lat + y] }),
    unproject: ([lng, lat]) => ({ lng, lat }),
  };
  features.getState().updateFeaturesWithHistory(selection.getState().selectedFeatureIds, (feature) => ({
    ...feature, geometry: translateGeometryByPixels(feature.geometry, map, { x: 5, y: -2 }),
  }));
  const positions = () => features.getState().features.map((feature) => feature.geometry.coordinates);
  assert.deepEqual(positions(), [[6, 0], [13, 7], [30, 30]]);
  features.getState().undo();
  assert.deepEqual(positions(), [[1, 2], [8, 9], [30, 30]]);

  selection.getState().toggleFeatureSelection("a");
  assert.deepEqual(selection.getState().selectedFeatureIds, []);
  features.getState().undo();
  selection.getState().setSelectedFeatureId("b");
  assert.deepEqual(selection.getState().selectedFeatureIds, ["b"]);
});
