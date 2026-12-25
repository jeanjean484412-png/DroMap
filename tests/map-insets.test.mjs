import assert from "node:assert/strict";
import { test } from "node:test";
import { loadSource } from "./security/load-source.mjs";

const mainBounds = {
  southWest: { lat: 45, lng: 1 },
  northEast: { lat: 47, lng: 4 },
};
const insetBounds = {
  southWest: { lat: -34, lng: 150 },
  northEast: { lat: -33, lng: 151 },
};

test("l’éditeur et le rendu de l’encart réutilisent le style Classique", async (t) => {
  const { resolveDromapMapLibreStyle } = loadSource("editor/openfreemap-maplibre.ts");
  const url = "https://tiles.openfreemap.org/styles/liberty";
  const fetchStyle = t.mock.method(globalThis, "fetch", async () => Response.json({
    version: 8,
    glyphs: "../fonts/{fontstack}/{range}.pbf",
    sources: { map: { tiles: ["../planet/date/{z}/{x}/{y}.pbf"] } },
  }));
  const [editorStyle, insetStyle] = await Promise.all([
    resolveDromapMapLibreStyle(url),
    resolveDromapMapLibreStyle(url),
  ]);
  assert.equal(fetchStyle.mock.callCount(), 1);
  assert.equal(insetStyle.glyphs, "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf");
  assert.equal(insetStyle.sources.map.tiles[0], "https://tiles.openfreemap.org/planet/date/{z}/{x}/{y}.pbf");
  editorStyle.sources.map.tiles.length = 0;
  assert.equal(insetStyle.sources.map.tiles.length, 1);
});

test("les encarts conservent leurs cartes et leur disposition lors d’une restauration", () => {
  const {
    createBlankDromapEditorProjectSnapshot,
    createDromapEditorProjectSnapshot,
    restoreDromapEditorProjectSnapshot,
  } = loadSource("lib/dromap/editor-project-persistence.ts");
  const project = createBlankDromapEditorProjectSnapshot();
  const first = createBlankDromapEditorProjectSnapshot("osm");
  const second = createBlankDromapEditorProjectSnapshot();
  delete first.exportSettings;
  delete second.exportSettings;
  first.workspaceBounds = insetBounds;
  second.workspaceBounds = mainBounds;
  second.showBasemapLabels = false;
  project.workspaceBounds = mainBounds;
  project.exportSettings.mapInsets = [
    { id: "situation", title: "Situation", x: 0.2, y: 0.9, width: 0.23, scaleBarEnabled: true,
      scaleBarStyle: "boxed", scaleBarSize: 1.5, scaleBarPosition: "top-right",
      scaleBarMapPosition: { x: 0.6, y: 0.4 }, map: first },
    {
      id: "detail", title: "Détail", x: 0.7, y: 0.9, width: 0.29, map: second,
      visible: false, frame: false, showBoundary: true, showConnector: true,
    },
  ];

  restoreDromapEditorProjectSnapshot(JSON.parse(JSON.stringify(project)));
  const saved = createDromapEditorProjectSnapshot();
  assert.deepEqual(saved.workspaceBounds, mainBounds);
  assert.deepEqual(saved.exportSettings.mapInsets, project.exportSettings.mapInsets);

  delete project.exportSettings.mapInsets;
  restoreDromapEditorProjectSnapshot(project);
  assert.deepEqual(createDromapEditorProjectSnapshot().exportSettings.mapInsets, []);
});

test("l’échelle d’un encart suit ses propres limites et reste lisible sur un petit cadre", () => {
  const { drawInsetScaleBar } = loadSource("editor/export-scale.ts");
  const frame = { x: 400, y: 250, width: 100, height: 70 };
  const labels = [];
  const ctx = new Proxy({
    fillText: (...args) => labels.push(args),
  }, {
    get: (target, key) => target[key] ?? (() => {}),
  });
  const inset = { map: { workspaceBounds: insetBounds } };
  drawInsetScaleBar(ctx, inset, frame);
  assert.equal(labels.length, 0);

  drawInsetScaleBar(ctx, { ...inset, scaleBarEnabled: true }, frame);
  drawInsetScaleBar(ctx, { ...inset, scaleBarEnabled: true, map: { workspaceBounds: mainBounds } }, frame);
  assert.deepEqual(labels.map(([label]) => label), ["20 km", "50 km"]);
  for (const [, x, y, maxWidth] of labels) {
    assert.ok(x > frame.x && x + maxWidth < frame.x + frame.width);
    assert.ok(y > frame.y + frame.height / 2 && y < frame.y + frame.height);
  }
});

test("l’échelle reste dans l’encart après déplacement et agrandissement", () => {
  const { getInsetScaleBarPlacement } = loadSource("editor/export-scale.ts");
  const inset = {
    map: { workspaceBounds: insetBounds },
    scaleBarEnabled: true, scaleBarStyle: "boxed", scaleBarSize: 2,
  };
  for (const rect of [{ x: 400, y: 250, width: 110, height: 45 }, { x: 10, y: 20, width: 40, height: 20 }]) {
    for (const [x, y] of [[-1, -1], [2, 2]]) {
      const placement = getInsetScaleBarPlacement({
        ...inset, scaleBarMapPosition: { x, y, space: "page" },
      }, rect);
      assert.ok(placement.x >= rect.x && placement.y >= rect.y);
      assert.ok(placement.x + placement.boxWidth <= rect.x + rect.width);
      assert.ok(placement.y + placement.boxHeight <= rect.y + rect.height);
    }
  }
  const rect = { x: 0, y: 0, width: 250, height: 150 };
  assert.ok(getInsetScaleBarPlacement(inset, rect).boxHeight >
    getInsetScaleBarPlacement({ ...inset, scaleBarSize: 1 }, rect).boxHeight);
});

test("les poignées gardent le coin opposé fixe et conservent les proportions", () => {
  const { getInsetRect, resizeInsetFromCorner } = loadSource("lib/dromap/map-insets.ts");
  const page = { width: 1000, height: 800 };
  const inset = { x: 0.5, y: 0.5, width: 0.25, map: { workspaceBounds: insetBounds } };
  const start = getInsetRect(inset, page);
  for (const x of [-1, 1]) {
    for (const y of [-1, 1]) {
      const patch = resizeInsetFromCorner(start, page, { x, y }, { x: 60 * x, y: 40 * y });
      const resized = getInsetRect({ ...inset, ...patch }, page);
      assert.ok(resized.width > start.width);
      assert.ok(Math.abs(resized.width / resized.height - start.width / start.height) < 1e-8);
      assert.ok(Math.abs(resized.x + (x < 0 ? resized.width : 0) - start.x - (x < 0 ? start.width : 0)) < 1e-8);
      assert.ok(Math.abs(resized.y + (y < 0 ? resized.height : 0) - start.y - (y < 0 ? start.height : 0)) < 1e-8);
    }
  }
});

test("les délimitations suivent la projection et s’arrêtent au cadre de la carte principale", () => {
  const { getInsetBoundary } = loadSource("lib/dromap/map-insets.ts");
  const rect = { x: 40, y: 60, width: 700, height: 600 };
  assert.equal(getInsetBoundary(insetBounds, mainBounds, rect), null);
  assert.deepEqual(getInsetBoundary(mainBounds, mainBounds, rect), rect);
  const partial = { southWest: { lat: 46, lng: -2 }, northEast: { lat: 48, lng: 2 } };
  const outline = getInsetBoundary(partial, mainBounds, rect);
  assert.equal(outline.x, rect.x);
  assert.equal(outline.y, rect.y);
  assert.ok(outline.height > 0 && outline.height < rect.height);
  const northernMain = { southWest: { lat: 60, lng: 0 }, northEast: { lat: 80, lng: 20 } };
  const northernInset = { southWest: { lat: 65, lng: 5 }, northEast: { lat: 75, lng: 10 } };
  const mercator = (latitude) => Math.asinh(Math.tan(latitude * Math.PI / 180));
  const expectedY = (latitude) => rect.y + rect.height *
    (mercator(80) - mercator(latitude)) / (mercator(80) - mercator(60));
  const boundary = getInsetBoundary(northernInset, northernMain, rect);
  assert.ok(Math.abs(boundary.x - (rect.x + rect.width * 0.25)) < 1e-8);
  assert.ok(Math.abs(boundary.y - expectedY(75)) < 1e-8);
  assert.ok(Math.abs(boundary.y + boundary.height - expectedY(65)) < 1e-8);
});

test("les marqueurs des encarts visibles rejoignent la légende avec des identifiants distincts", () => {
  const { getInsetLegendMarkers } = loadSource("editor/legend-entry.ts");
  const marker = {
    id: "point",
    type: "Feature",
    geometry: { type: "Point", coordinates: [150.4, -33.4] },
    properties: { type: "marker", style: {} },
  };
  const map = { workspaceBounds: insetBounds, features: [marker,
    { ...marker, id: "outside", geometry: { ...marker.geometry, coordinates: [0, 0] } },
    { ...marker, id: "text", properties: { ...marker.properties, type: "text" } },
  ] };
  const entries = getInsetLegendMarkers([{ id: "a", map }, { id: "b", map }, { id: "hidden", map, visible: false }]);
  assert.deepEqual(entries.map(({ id }) => JSON.parse(id.slice("inset:".length))), [["a", "point"], ["b", "point"]]);
});

test("les réglages de composition conservent une opacité et une marge à zéro", () => {
  const { getDefaultDromapEditorExportSettings, normalizeDromapEditorExportSettings } =
    loadSource("lib/dromap/editor-project-persistence.ts");
  const { resolveDromapPreferences } = loadSource("lib/dromap/preferences.ts");
  const defaults = getDefaultDromapEditorExportSettings();
  assert.equal(defaults.insetMargin, 0.03);
  assert.equal(resolveDromapPreferences({}).creditsPlacement, "map");
  assert.equal(resolveDromapPreferences({ creditsPlacement: "frame" }).creditsPlacement, "frame");
  const settings = normalizeDromapEditorExportSettings({ insetMargin: 0, legendMapBackgroundOpacity: 0 });
  assert.equal(settings.insetMargin, 0);
  assert.equal(settings.legendMapBackgroundOpacity, 0);
  const legacy = normalizeDromapEditorExportSettings({ legendMapBorderEnabled: false });
  assert.equal(legacy.legendMapBackgroundOpacity, 0);
});

test("les marges permettent de placer un encart hors carte et le cadre suit le bord tourné vers celle-ci", () => {
  const { createExportLayout, normalizeLegendAppearance } = loadSource("editor/export-layout.ts");
  const { getInsetFacingEdge, getInsetPosition, getInsetRect } = loadSource("lib/dromap/map-insets.ts");
  const options = {
    workspaceBounds: mainBounds, legendPosition: "map", exportFormat: "auto",
    legendFeaturesCount: 0, appearance: normalizeLegendAppearance({}),
  };
  const initial = createExportLayout(options);
  assert.deepEqual(initial.mapRect, { x: 0, y: 0, width: initial.canvasWidth, height: initial.canvasHeight });
  const expanded = createExportLayout({ ...options, insetMargin: 0.5 });
  assert.equal(expanded.mapRect.width, initial.mapRect.width);
  assert.equal(expanded.mapRect.height, initial.mapRect.height);
  assert.equal(expanded.legendRect.width, initial.legendRect.width * expanded.legendRenderScale);
  assert.equal(expanded.legendRect.height, initial.legendRect.height * expanded.legendRenderScale);
  assert.ok(expanded.legendRenderScale >= 1.99);
  const page = { width: expanded.canvasWidth, height: expanded.canvasHeight, reference: expanded.insetReference };
  const inset = {
    ...getInsetPosition(page, page.reference.x * 0.4, page.height / 2),
    width: 0.2, map: { workspaceBounds: insetBounds },
  };
  const rect = getInsetRect(inset, page);
  assert.ok(rect.x + rect.width < expanded.mapRect.x);
  assert.equal(getInsetFacingEdge(rect, expanded.mapRect), "right");

  const sideOptions = { ...options, legendPosition: "right", legendFeaturesCount: 3 };
  const side = createExportLayout(sideOptions);
  const expandedSide = createExportLayout({ ...sideOptions, insetMargin: 0.5 });
  assert.ok(Math.abs(
    expandedSide.legendRect.width / expandedSide.canvasWidth - side.legendRect.width / side.canvasWidth
  ) < 0.001);
  assert.ok(expandedSide.legendRect.x >= expandedSide.mapRect.x + expandedSide.mapRect.width);
  assert.ok(expandedSide.legendRect.x + expandedSide.legendRect.width <= expandedSide.canvasWidth);

  const edgeGap = (layout, position) => {
    const { legendRect: { x, y, width, height }, canvasWidth, canvasHeight } = layout;
    switch (position) {
      case "left": return x;
      case "right": return canvasWidth - x - width;
      case "top": return y;
      case "bottom": return canvasHeight - y - height;
    }
  };
  for (const legendPosition of ["left", "right", "top", "bottom"]) {
    const options = { ...sideOptions, legendPosition };
    const base = createExportLayout(options);
    for (const insetMargin of [0.1, 0.25, 0.5]) {
      const expanded = createExportLayout({ ...options, insetMargin });
      assert.ok(Math.abs(edgeGap(expanded, legendPosition) / expanded.legendRenderScale -
        edgeGap(base, legendPosition)) < 0.01);
    }
  }
});

test("un seul jeu de stores édite les cartes sans remplacer la carte principale du projet", () => {
  const {
    activateDromapEditorMap, createBlankDromapEditorProjectSnapshot,
    createDromapEditorProjectSnapshot, restoreDromapEditorProjectSnapshot,
  } = loadSource("lib/dromap/editor-project-persistence.ts");
  const main = createBlankDromapEditorProjectSnapshot();
  main.workspaceBounds = mainBounds;
  main.exportSettings.insetMargin = 0.25;
  const secondary = createBlankDromapEditorProjectSnapshot("osm");
  secondary.workspaceBounds = insetBounds;
  secondary.showBasemapLabels = false;
  delete secondary.exportSettings;
  main.exportSettings.mapInsets = [
    { id: "situation", title: "", x: -0.17, y: 0.63, width: 0.2, frameSide: "near", map: secondary },
  ];
  restoreDromapEditorProjectSnapshot(main);
  activateDromapEditorMap("situation");
  const whileEditing = createDromapEditorProjectSnapshot();
  assert.deepEqual(whileEditing.workspaceBounds, mainBounds);
  assert.equal(whileEditing.showBasemapLabels, true);
  assert.equal(whileEditing.exportSettings.insetMargin, 0.25);
  assert.equal(whileEditing.exportSettings.mapInsets[0].frameSide, "near");
  assert.equal(whileEditing.exportSettings.mapInsets[0].x, -0.17);
  assert.equal(whileEditing.exportSettings.mapInsets[0].map.showBasemapLabels, false);
  assert.deepEqual(whileEditing.exportSettings.mapInsets[0].map.workspaceBounds, insetBounds);
  activateDromapEditorMap(null);
  assert.deepEqual(createDromapEditorProjectSnapshot().workspaceBounds, mainBounds);
});

test("un fichier projet DroMap relit les zones et la position des encarts valides", () => {
  const { parseDromapProjectJson } = loadSource("editor/project-file-import.ts");
  const { getInsetRect } = loadSource("lib/dromap/map-insets.ts");
  const map = { schemaVersion: 1, savedAt: "2026-12-10", features: [], workspaceBounds: insetBounds };
  const project = {
    schema: "dromap.project",
    workspace: { bounds: mainBounds },
    legend: {},
    export: { mainMapPlacement: { x: 0.6, y: 0.4, width: 0.35 },
      scaleBar: { mapPosition: { x: 0.13, y: 0.78, space: "page" } }, mapInsets: [
      { id: "situation", title: "Situation", x: 1, y: 1, width: 0.3, map },
      { id: "invalide", map: { ...map, workspaceBounds: null } },
    ] },
  };

  const imported = parseDromapProjectJson(JSON.stringify(project));
  assert.deepEqual(imported.mapInsets, project.export.mapInsets.slice(0, 1));
  assert.deepEqual(imported.mainMapPlacement, project.export.mainMapPlacement);
  assert.deepEqual(imported.scaleBarMapPosition, project.export.scaleBar.mapPosition);
  const frame = getInsetRect(imported.mapInsets[0], { width: 1000, height: 600 });
  assert.equal(frame.width, 300);
  assert.equal(frame.x + frame.width, 1000);
  assert.equal(frame.y + frame.height, 600);
});

test("un cadre proche dessine deux traits partiels pour un encart en diagonale", () => {
  const { drawInsetFrame } = loadSource("lib/dromap/map-insets.ts");
  const commands = [];
  const ctx = {
    save() {}, restore() {}, beginPath() {}, stroke() {},
    moveTo(...p) { commands.push(p); },
    lineTo(...p) { commands.push(p); },
  };
  drawInsetFrame(ctx, { frameSide: "near", frameGap: 8, frameWidth: 4, frameColor: "#244452" },
    { x: 20, y: 20, width: 100, height: 100 }, { x: 150, y: 150, width: 100, height: 100 });
  assert.deepEqual(commands.map((point) => point.map(Math.round)), [[130, 77], [130, 130], [77, 130]]);
  assert.equal(ctx.strokeStyle, "#244452");
  assert.equal(ctx.lineWidth, 4);
});

test("les tirets grandissent dans les deux dimensions avec le trait", () => {
  const { drawInsetDelimitations } = loadSource("lib/dromap/map-insets.ts");
  const patterns = [];
  const ctx = {
    save() {}, restore() {}, beginPath() {}, stroke() {}, moveTo() {}, lineTo() {},
    setLineDash(pattern) { patterns.push(pattern); },
  };
  const inset = { map: { workspaceBounds: mainBounds }, showConnector: true };
  const rect = { x: 10, y: 10, width: 100, height: 100 };
  drawInsetDelimitations(ctx, inset, rect, mainBounds, rect);
  drawInsetDelimitations(ctx, { ...inset, boundaryWidth: 6 }, rect, mainBounds, rect);
  assert.deepEqual(patterns, [[6, 4], [18, 12]]);
});

test("la légende conserve sa hauteur et son échelle de texte après un changement de largeur", () => {
  const { createExportLayout, normalizeLegendAppearance } = loadSource("editor/export-layout.ts");
  const options = {
    workspaceBounds: mainBounds, legendPosition: "right", exportFormat: "auto",
    legendFeaturesCount: 2, insetMargin: 0.25, appearance: normalizeLegendAppearance({}),
  };
  const initial = createExportLayout(options);
  const { legendRect: { height, width }, canvasHeight, canvasWidth } = initial;
  const resized = createExportLayout({
    ...options, legendPlacement: { x: 0.5, y: 0.5, width: width / canvasWidth / 2, height: height / canvasHeight },
  });
  assert.ok(Math.abs(resized.legendRect.width - width / 2) < 1e-8);
  assert.ok(Math.abs(resized.legendRect.height - height) < 1e-8);
  assert.equal(resized.legendRenderScale, initial.legendRenderScale);
});

test("le fantôme, le marqueur posé et le rendu utilisent la même référence de zoom", () => {
  const { getExportMapVisualZoom } = loadSource("editor/export-layout.ts");
  const { ensureFeatureVisualReferenceZoom, getFeatureVisualScaleForStaticRender, getVisualZoomScale,
    scaleFeatureForVisualZoom, setEditorFeatureVisualScalingEnabled } =
    loadSource("lib/dromap/feature-visual-scale.ts");
  const preset = { properties: { type: "marker", style: { markerSize: 120 } } };
  setEditorFeatureVisualScalingEnabled(true);
  for (const [bounds, width, height, zoom] of [[mainBounds, 1000, 800, 9], [insetBounds, 200, 150, 10]]) {
    const placed = ensureFeatureVisualReferenceZoom(preset, zoom);
    const editorZoom = zoom + 0.25;
    const ghostSize = 120 * getVisualZoomScale(editorZoom, zoom);
    const editorSize = scaleFeatureForVisualZoom(placed, editorZoom, zoom).properties.style.markerSize;
    assert.equal(editorSize, ghostSize);

    const renderZoom = getExportMapVisualZoom(bounds, { x: 0, y: 0, width, height });
    const previewSize = scaleFeatureForVisualZoom(placed, renderZoom, zoom, { useStoredReference: true }).properties.style.markerSize;
    const canvasSize = 120 * getFeatureVisualScaleForStaticRender(placed, renderZoom, zoom);
    assert.equal(previewSize, canvasSize);
    assert.ok(Math.abs(canvasSize / editorSize - 2 ** (renderZoom - editorZoom)) < 1e-8);
  }
});
