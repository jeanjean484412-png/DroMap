import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { EventEmitter } from "node:events";
import { fileURLToPath } from "node:url";
import { compileFunction } from "node:vm";
import { test } from "node:test";
import { JSDOM } from "jsdom";
import { act, createElement } from "react";
import ts from "typescript";
import { loadSource } from "./security/load-source.mjs";

const nativeRequire = createRequire(import.meta.url);
const languageProvider = loadComponent("components/dromap-product/language-provider.tsx", {
  "@/lib/dromap/i18n/locale": loadSource("lib/dromap/i18n/locale.ts"),
});
const plans = loadSource("lib/dromap/plans.ts");

function loadComponent(relativePath, mocks) {
  const filename = fileURLToPath(new URL(`../${relativePath}`, import.meta.url));
  const code = ts.transpileModule(readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const loaded = { exports: {} };
  compileFunction(code, ["require", "module", "exports"], { filename })(
    name => {
      if (Object.hasOwn(mocks, name)) return mocks[name];
      if (name === "./language-provider" || name === "@/components/dromap-product/language-provider") return languageProvider;
      if (name === "@/lib/dromap/plans") return plans;
      return nativeRequire(name);
    }, loaded, loaded.exports,
  );
  return loaded.exports;
}

function setupDom(t) {
  const dom = new JSDOM('<div id="root"></div><div id="map"></div>', { url: "http://localhost" });
  const saved = new Map();
  for (const [key, value] of Object.entries({ window: dom.window, document: dom.window.document, HTMLElement: dom.window.HTMLElement, CustomEvent: dom.window.CustomEvent, IS_REACT_ACT_ENVIRONMENT: true })) {
    saved.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  }
  dom.window.requestAnimationFrame = () => 1;
  dom.window.cancelAnimationFrame = () => {};
  const { createRoot } = nativeRequire("react-dom/client");
  const root = createRoot(dom.window.document.getElementById("root"));
  t.after(async () => {
    await act(() => root.unmount());
    dom.window.close();
    for (const [key, descriptor] of saved) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  });
  return { root, document: dom.window.document, window: dom.window };
}

test("un encart relance automatiquement son aperçu puis permet un rechargement manuel", async (t) => {
  const { root, document, window } = setupDom(t);
  const timers = new Map();
  let nextTimer = 0;
  t.mock.method(window, "setTimeout", (callback) => {
    timers.set(++nextTimer, callback);
    return nextTimer;
  });
  t.mock.method(window, "clearTimeout", (id) => timers.delete(id));
  t.mock.method(console, "warn", () => {});
  let attempts = 0;
  const createInsetPreview = t.mock.fn(async () => {
    if (++attempts < 3) throw new Error("Fond indisponible");
    return "data:image/png;base64,AA==";
  });
  const { InsetArtwork } = loadComponent("editor/inset-artwork.tsx", {
    "./export-download": { createInsetPreview },
  });
  async function fireTimer() {
    const [id, callback] = timers.entries().next().value;
    timers.delete(id);
    await act(async () => { await callback(); });
  }
  await act(() => root.render(createElement(InsetArtwork, { inset: { id: "inset", map: {} }, width: 100, height: 100 })));
  await fireTimer();
  assert.equal(document.querySelector("button"), null);
  await fireTimer();
  const reload = document.querySelector("button");
  assert.equal(reload?.textContent, "Recharger l’encart");
  await act(() => reload.click());
  await fireTimer();
  assert.ok(document.querySelector("img"));
  assert.equal(createInsetPreview.mock.callCount(), 3);
});

test("l’aperçu d’un encart conserve son canvas pour le téléchargement PNG", async (t) => {
  const { window } = setupDom(t);
  const drawn = [];
  t.mock.method(window.HTMLCanvasElement.prototype, "getContext", () => ({
    scale() {},
    fillRect() {},
    strokeRect() {},
    save() {},
    restore() {},
    beginPath() {},
    rect() {},
    clip() {},
    drawImage(source) {
      assert.ok(source.width > 0 && source.height > 0);
      drawn.push(source);
    },
  }));
  const encoded = [];
  t.mock.method(window.HTMLCanvasElement.prototype, "toDataURL", function () {
    assert.ok(this.width > 0 && this.height > 0);
    encoded.push(this);
    return "data:image/png;base64,";
  });
  t.mock.method(window.HTMLCanvasElement.prototype, "toBlob", (callback) => {
    callback(new Blob(["png"], { type: "image/png" }));
  });
  const download = t.mock.method(window.HTMLAnchorElement.prototype, "click", function () {
    assert.match(this.download, /\.png$/);
  });

  const { createInsetPreview, createCanvasExportPreviewDataUrl, downloadCanvasExportAsPng } =
    loadSource("editor/export-download.ts");
  const { createExportLayout, normalizeLegendAppearance } = loadSource("editor/export-layout.ts");
  const { getDefaultDromapEditorExportSettings } = loadSource("lib/dromap/editor-project-persistence.ts");
  const { getInsetRect } = loadSource("lib/dromap/map-insets.ts");
  const settings = getDefaultDromapEditorExportSettings();
  const workspaceBounds = { southWest: { lat: 45, lng: 1 }, northEast: { lat: 48, lng: 5 } };
  const inset = {
    id: "inset-preview-export",
    title: "",
    x: 0.75,
    y: 0.25,
    width: 0.3,
    map: { basemapId: "blank-white", features: [], workspaceBounds },
  };
  const input = {
    ...settings,
    basemapId: "blank-white",
    features: [],
    legendTitle: "",
    workspaceBounds,
    workspaceBasemapZoom: null,
    scaleBarEnabled: false,
    northArrowEnabled: false,
    mapInsets: [inset],
  };
  const layout = createExportLayout({
    workspaceBounds,
    legendPosition: "map",
    legendFeaturesCount: 0,
    exportFormat: settings.exportFormat,
    appearance: normalizeLegendAppearance({}),
  });
  const { width, height } = getInsetRect(inset, {
    width: layout.canvasWidth, height: layout.canvasHeight, reference: layout.insetReference,
  });

  await createInsetPreview(inset, { width, height });
  await createInsetPreview(inset, { width, height });
  await createCanvasExportPreviewDataUrl(input);
  await downloadCanvasExportAsPng(input);

  assert.equal(encoded[1], encoded[0]);
  assert.ok(encoded[0].width > 0);
  assert.equal(encoded[2].width, 0);
  assert.deepEqual(drawn, [encoded[0], encoded[0]]);
  assert.equal(download.mock.callCount(), 1);
});

test("les exports OpenFreeMap réessaient une panne de tuiles et refusent un fond vide", async (t) => {
  const { document, window } = setupDom(t);
  const captureOptions = [];
  let mode = "transient";
  let removed = 0;
  t.mock.method(globalThis, "fetch", async () => ({ ok: true, json: async () => ({ version: 8 }) }));
  const canvasPixels = new WeakMap();
  t.mock.method(window.HTMLCanvasElement.prototype, "getContext", function () {
    return {
      drawImage: (source) => canvasPixels.set(this, canvasPixels.get(source)),
      getImageData: () => ({ data: new Uint8ClampedArray([0, 0, 0, canvasPixels.get(this) ?? 0]) }),
    };
  });
  window.maplibregl = {
    Map: class extends EventEmitter {
      constructor(options) {
        super();
        this.cache = options.transformRequest("https://tiles.openfreemap.org/planet/tiles/0/0/0.pbf").cache;
        captureOptions.push({
          cache: this.cache,
          pixels: parseInt(options.container.style.width) * parseInt(options.container.style.height) * options.pixelRatio ** 2,
        });
      }

      setStyle() { this.emit("style.load"); }
      getCanvas() {
        const canvas = document.createElement("canvas");
        canvas.width = 400;
        canvas.height = 300;
        canvasPixels.set(canvas, mode === "transparent" || mode === "graphics" && this.cache === "force-cache" ? 0 : 255);
        return canvas;
      }
      remove() { removed += 1; }

      triggerRepaint() {
        if (mode === "transient" && this.cache === "force-cache") {
          this.emit("error", { error: new Error("Tile request failed"), tile: {} });
        } else {
          const tile = mode === "missing" ? {} : { latestFeatureIndex: { rawTileData: new ArrayBuffer(4) } };
          this.emit("sourcedata", { tile, source: { type: "vector" } });
        }
        this.emit("idle");
      }
    },
  };
  const { renderMapLibreStyleToCanvas } = loadComponent("editor/openfreemap-maplibre.ts", {});
  const input = {
    bounds: { southWest: { lat: 48, lng: 2 }, northEast: { lat: 49, lng: 3 } },
    width: 400,
    height: 300,
    fitToDrawingBuffer: true,
  };

  for (const style of ["liberty", "positron"]) {
    const request = { ...input, styleUrl: `https://tiles.openfreemap.org/styles/${style}` };
    const canvas = await renderMapLibreStyleToCanvas(request);
    assert.equal(canvas.width, 400);
    for (let attempt = 0; attempt < 9; attempt += 1) {
      assert.equal(await renderMapLibreStyleToCanvas(request), canvas);
    }
    assert.deepEqual(captureOptions.splice(0).map(({ cache }) => cache), ["force-cache", "reload"]);
  }

  const styleUrl = "https://tiles.openfreemap.org/styles/liberty";
  mode = "missing";
  await assert.rejects(renderMapLibreStyleToCanvas({ ...input, styleUrl, width: 401 }), /Aucune tuile OpenFreeMap/);
  mode = "transparent";
  await assert.rejects(renderMapLibreStyleToCanvas({ ...input, styleUrl, width: 402 }), /n’a produit aucune image/);
  await renderMapLibreStyleToCanvas({ ...input, styleUrl, pass: "symbols" });
  captureOptions.length = 0;
  mode = "graphics";
  await renderMapLibreStyleToCanvas({ ...input, styleUrl, width: 8800, height: 5200, detailLeafletZoom: 14 });
  assert.deepEqual(captureOptions.map(({ cache }) => cache), ["force-cache", "reload"]);
  assert.ok(captureOptions[0].pixels <= 8_388_609 && captureOptions[0].pixels > 2_097_153);
  assert.ok(captureOptions[1].pixels <= 2_097_153);
  assert.equal(removed, 11);
  assert.equal(document.querySelectorAll('div[aria-hidden="true"]').length, 0);
});

test("les poignées du groupe redimensionnent les géométries et les figurés autour du même point", () => {
  const { resizeGroupedFeature } = loadComponent("editor/selected-feature-group-frame.tsx", {
    leaflet: {},
    "react-leaflet": {},
    "@/lib/dromap/feature": {},
    "@/lib/dromap/drag-preview": {},
    "@/stores/editor-features": {},
    "@/stores/editor-feature-settings-preview": {},
    "@/stores/editor-layers": {},
    "@/stores/editor-mode": {},
    "@/stores/editor-tool": {},
    "./feature-style": { getFeatureMarkerSize: (feature) => feature.properties.style.markerSize },
    "./text-rendering": { getTextFeatureFontSize: (feature) => feature.properties.style.fontSize },
    "./selected-feature-actions": {},
  });
  const map = {
    containerPointToLatLng: ([lng, lat]) => [lat, lng],
    project: ([lat, lng]) => ({ x: lng, y: lat }),
    unproject: ([lng, lat]) => ({ lng, lat }),
  };
  const marker = {
    geometry: { type: "Point", coordinates: [3, 5] },
    properties: { type: "marker", style: { markerSize: 20 }, featureGroupId: "group" },
  };
  const route = {
    geometry: { type: "LineString", coordinates: [[2, 1], [4, 5]] },
    properties: { type: "line", style: { color: "red" }, featureGroupId: "group" },
  };
  const anchor = { x: 2, y: 1 };
  const resizedMarker = resizeGroupedFeature(marker, map, anchor, 2);
  const resizedRoute = resizeGroupedFeature(route, map, anchor, 2);
  assert.deepEqual(resizedMarker.geometry.coordinates, [4, 9]);
  assert.equal(resizedMarker.properties.style.markerSize, 40);
  assert.deepEqual(resizedRoute.geometry.coordinates, [[2, 1], [6, 9]]);
  assert.equal(resizedRoute.properties.featureGroupId, "group");
});

test("le cadre du groupe suit les images du zoom et centre les poignées sur ses coins", async (t) => {
  const { root, document, window } = setupDom(t);
  const container = document.getElementById("map");
  const pane = document.createElement("div");
  let artwork = { left: 20, top: 30, right: 80, bottom: 90 };
  let projected = { x: 50, y: 60 };
  let nextFrame = 0;
  const animationFrames = new Map();
  window.requestAnimationFrame = (callback) => {
    animationFrames.set(++nextFrame, callback);
    return nextFrame;
  };
  window.cancelAnimationFrame = (id) => animationFrames.delete(id);
  function paint() {
    const callbacks = [...animationFrames.values()];
    animationFrames.clear();
    callbacks.forEach((callback) => callback());
  }
  const listeners = new Map();
  const map = {
    getContainer: () => container,
    getPane: () => pane,
    latLngToContainerPoint: () => projected,
    on(events, callback) {
      for (const event of events.split(" ")) listeners.set(event, callback);
    },
    off(events) {
      for (const event of events.split(" ")) listeners.delete(event);
    },
  };
  const { SelectedFeatureGroupFrame } = loadComponent("editor/selected-feature-group-frame.tsx", {
    leaflet: { default: { DomEvent: { disableClickPropagation() {} } } },
    "react-leaflet": { useMap: () => map },
    "@/lib/dromap/feature": { isFeatureGeometryLocked: () => false, isBoundaryFillZoneFeature: () => false },
    "@/lib/dromap/drag-preview": { DROMAP_GROUP_MOVE_PREVIEW_EVENT: "group-move" },
    "@/stores/editor-features": {},
    "@/stores/editor-feature-settings-preview": {},
    "@/stores/editor-layers": { isFeatureEffectivelyLocked: () => false, useEditorLayersStore: () => [] },
    "@/stores/editor-mode": { useEditorModeStore: (select) => select({ currentMode: "edit" }) },
    "@/stores/editor-tool": { useEditorToolStore: (select) => select({ activeTool: "select" }) },
    "./feature-style": {},
    "./text-rendering": {},
    "./selected-feature-actions": { getSelectedObjectScreenRect: () => artwork },
  });
  const features = ["a", "b"].map((id) => ({
    id, geometry: { type: "Point", coordinates: [0, 0] }, properties: { type: "zone" },
  }));
  await act(() => root.render(createElement(SelectedFeatureGroupFrame, { features })));
  paint();
  const handles = document.querySelectorAll("button");
  const frame = handles[0].parentElement;
  assert.equal(frame.hidden, false);
  assert.equal(frame.style.width, "72px");
  assert.deepEqual([...handles].map(({ style }) => [style.left, style.top, style.transform]), [
    ["0px", "0px", "translate(-50%, -50%)"],
    ["100%", "0px", "translate(-50%, -50%)"],
    ["0px", "100%", "translate(-50%, -50%)"],
    ["100%", "100%", "translate(-50%, -50%)"],
  ]);

  pane.classList.add("leaflet-zoom-anim");
  listeners.get("zoomanim")();
  projected = { x: 250, y: 250 };
  artwork = { left: 15, top: 20, right: 95, bottom: 105 };
  paint();
  assert.equal(frame.style.left, "9px");
  assert.equal(frame.style.width, "92px");
  artwork = { left: 10, top: 10, right: 120, bottom: 125 };
  paint();
  assert.equal(frame.style.width, "122px");

  pane.classList.remove("leaflet-zoom-anim");
  projected = { x: 50, y: 60 };
  listeners.get("zoomend")();
  paint();
  assert.equal(animationFrames.size, 0);

  artwork = { left: 18, top: 24, right: 90, bottom: 102 };
  listeners.get("move")();
  assert.equal(frame.style.left, "12px");
  assert.equal(frame.style.width, "84px");
});

test("Mes projets : Dupliquer reste accessible hors du cadre de la vignette", async (t) => {
  const { root, document, window } = setupDom(t);
  const project = {
    id: "original",
    name: "Ma carte",
    setupComplete: true,
    setup: { basemapId: "white-borders" },
    createdAt: "2026-01-01",
    updatedAt: "2026-01-01",
  };
  const duplicateProject = t.mock.fn(async () => "copy");
  const push = t.mock.fn();
  const state = {
    userMode: "authenticated",
    projects: [project, { ...project, id: "copy", name: "Ma carte — copie" }],
    duplicateProject,
  };
  const useDromapProductStore = Object.assign((select) => select(state), { getState: () => state });
  const renderChildren = ({ children }) => children;
  const empty = () => null;
  t.mock.method(globalThis, "fetch", async () => Response.json({ publications: [] }));

  const { DromapDashboardClient } = loadComponent("components/dromap-product/dashboard-client.tsx", {
    "next/dynamic": { default: () => empty },
    "next/navigation": { useRouter: () => ({ push }), useSearchParams: () => new URLSearchParams() },
    "./product-bootstrap": { DromapProductBootstrap: renderChildren },
    "./product-shell": { DromapProductShell: renderChildren },
    "./dashboard-project-card.module.css": { default: {} },
    "@/components/dromap-ui/button": { DromapButton: renderChildren },
    "@/components/dromap-ui/dialog": { DromapDialog: empty },
    "@/components/dromap-ui/empty-state": { DromapEmptyState: empty },
    "@/components/dromap-ui/status-badge": { DromapStatusBadge: empty },
    "@/lib/dromap/product": { getProjectStatusLabel: () => "Enregistré" },
    "@/lib/dromap/editor-project-persistence": {},
    "@/lib/dromap/basemap": { getDromapBasemapConfig: () => ({ kind: "solid", label: "Fond blanc" }) },
    "@/lib/dromap/preferences": { resolveDromapPreferences: () => ({ dashboardView: "grid" }) },
    "@/editor/use-viewport-popover": { useViewportPopover: () => {} },
    "@/stores/dromap-product": { useDromapProductStore },
  });

  await act(() => root.render(createElement(DromapDashboardClient)));
  const trigger = document.querySelector('button[aria-label="Actions pour Ma carte"]');
  await act(() => trigger.click());
  const menu = document.getElementById(trigger.getAttribute("aria-controls"));
  const duplicate = [...menu.querySelectorAll("button")].find((button) => button.textContent.trim() === "Dupliquer le projet");
  assert.equal(menu.parentElement, document.body);
  assert.equal(document.activeElement, duplicate);
  await act(() => document.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape" })));
  assert.equal(document.activeElement, trigger);
  await act(() => trigger.click());
  await act(async () => {
    document.getElementById(trigger.getAttribute("aria-controls")).querySelector("button").click();
  });
  assert.deepEqual(duplicateProject.mock.calls[0].arguments, ["original"]);
  assert.deepEqual(push.mock.calls[0].arguments, ["/projects/copy/editor"]);
});

test("rendu : fermer le panneau ne recopie pas les réglages de légende", async t => {
  const { root } = setupDom(t);
  const { createStore } = nativeRequire("zustand");
  let legendCopies = 0;
  const useEditorExportStore = createStore(() => ({
    isExportPanelOpen: true,
    legendTitle: "Légende",
    customLegendEntries: [{
      get label() {
        legendCopies += 1;
        return "Entrée";
      },
    }],
  }));
  const { RenderKeyboardHistory } = loadComponent("editor/render-keyboard-history.tsx", {
    "@/stores/editor-export": { useEditorExportStore },
    "@/stores/editor-map-labels": { useEditorMapLabelsStore: createStore(() => ({})) },
    "@/stores/editor-workspace": { useEditorWorkspaceStore: createStore(() => ({ workspaceBasemapZoom: null })) },
  });
  await act(() => root.render(createElement(RenderKeyboardHistory)));
  assert.ok(legendCopies > 0);

  legendCopies = 0;
  await act(() => useEditorExportStore.setState({ legendTitle: "Nouveau titre" }));
  assert.ok(legendCopies > 0);

  legendCopies = 0;
  await act(() => useEditorExportStore.setState({ isExportPanelOpen: false }));
  assert.equal(legendCopies, 0);
});

test("synchronisation : un conflit ouvre la fenêtre avec les deux versions", async t => {
  const { root, document } = setupDom(t);
  const { create } = nativeRequire("zustand");
  const noop = () => {};
  const choices = [];
  const useDromapProductStore = create(set => ({
    hydrated: true,
    userMode: "authenticated",
    projects: [{ id: "carte", name: "Carte de test" }],
    projectConflicts: {},
    bootstrap: noop,
    purgeExpiredTrash: noop,
    resolveProjectConflict: async (projectId, choice) => {
      choices.push([projectId, choice]);
      set({ projectConflicts: {} });
      return true;
    },
  }));
  const storeModule = { useDromapProductStore };
  const { DromapProductBootstrap } = loadComponent("components/dromap-product/product-bootstrap.tsx", {
    "@/stores/dromap-product": storeModule,
    "@/lib/dromap/preferences": { resolveDromapPreferences: () => ({ reduceMotion: false }) },
    "@/components/dromap-ui/page-skeleton": { DromapPageSkeleton: () => null },
    "./personal-library-sync": { DromapPersonalLibrarySync: () => null },
    "./single-device-guard": { DromapSingleDeviceGuard: () => null },
    "./project-sync-conflict-dialog": loadComponent("components/dromap-product/project-sync-conflict-dialog.tsx", {
      "@/stores/dromap-product": storeModule,
      "@/components/dromap-ui/button": loadComponent("components/dromap-ui/button.tsx", {}),
      "@/components/dromap-ui/dialog": loadComponent("components/dromap-ui/dialog.tsx", {}),
    }),
  });
  await act(() => root.render(createElement(DromapProductBootstrap)));
  assert.equal(document.querySelector('[role="dialog"]'), null);

  await act(() => useDromapProductStore.setState({
    projectConflicts: { carte: { localUpdatedAt: "2026-12-01T09:00:00Z", remote: { updatedAt: "2026-11-20T09:00:00Z" } } },
  }));
  const dialog = document.querySelector('[role="dialog"]');
  assert.equal(dialog?.querySelector("h2").textContent, "Deux versions de ce projet existent");
  assert.match(dialog.textContent, /Carte de test/);
  const buttons = [...dialog.querySelectorAll("footer button")];
  assert.deepEqual(buttons.map(button => button.textContent), ["Utiliser la version en ligne", "Conserver ma version"]);
  await act(async () => buttons[1].click());
  assert.deepEqual(choices, [["carte", "local"]]);
  assert.equal(document.querySelector('[role="dialog"]'), null);
});

test("inspecteur : le changement mobile appelle le dernier callback et une sélection rouvre le panneau", async t => {
  const { root, document, window } = setupDom(t);
  let onMediaChange;
  window.matchMedia = () => ({ matches: false, addEventListener: (_name, callback) => { onMediaChange = callback; }, removeEventListener: () => {} });
  const selection = { selectedFeatureIds: [], selectedFeatureId: null, selectedFromObjectsPanel: false, mapSelectionRequestId: 0 };
  const { DromapEditorInspector } = loadComponent("components/dromap-product/editor-inspector.tsx", {
    "./editor-inspector.module.css": { default: {} },
    "@/editor/legend-panel": { LegendPanel: () => null },
    "@/stores/editor-features": { useEditorFeaturesStore: selector => selector({ features: [] }) },
    "@/stores/editor-selection": { useEditorSelectionStore: selector => selector(selection) },
  });
  const calls = [];
  await act(() => root.render(createElement(DromapEditorInspector, { onCollapsedChange: value => calls.push(["old", value]) })));
  await act(() => root.render(createElement(DromapEditorInspector, { onCollapsedChange: value => calls.push(["current", value]) })));
  await act(() => onMediaChange({ matches: true }));
  assert.equal(document.querySelector("aside").dataset.collapsed, "true");
  assert.deepEqual(calls, [["current", true]]);
  selection.selectedFeatureId = "marker";
  selection.mapSelectionRequestId = 1;
  await act(() => root.render(createElement(DromapEditorInspector, { onCollapsedChange: value => calls.push(["current", value]) })));
  assert.equal(document.querySelector("aside").dataset.collapsed, "false");
  assert.deepEqual(calls.at(-1), ["current", false]);
});

test("texte : le brouillon survit aux changements de style et suit la carte sans perdre son édition", async t => {
  const { root, document } = setupDom(t);
  let feature = { id: "text-1", geometry: { type: "Point", coordinates: [2, 48] }, properties: { type: "text", label: "Mon brouillon", style: {} } };
  let point = { x: 100, y: 200 };
  let refreshMap;
  const map = { on: (_events, callback) => { refreshMap = callback; }, off: () => {}, getZoom: () => 10, latLngToContainerPoint: () => point, getContainer: () => document.getElementById("map") };
  const textRendering = {
    getTextBackgroundEnabled: () => false, getTextBorderEnabled: () => false,
    getTextFeatureReferenceZoom: () => 10, getTextMapZoomScale: () => 1,
    getTextFeatureFontSize: () => 20, getTextFeatureRotation: () => 0,
    getTextFeatureBold: () => false, getTextFeatureItalic: () => false,
    measureTextBlock: () => ({ width: 150, height: 40, fontSize: 20, lineHeight: 24 }),
  };
  const { SelectedTextInlineEditor } = loadComponent("editor/selected-text-inline-editor.tsx", {
    "react-leaflet": { useMap: () => map },
    "@/stores/editor-features": { useEditorFeaturesStore: selector => selector({ features: [feature], updateFeatureWithHistory: () => {} }) },
    "@/stores/editor-layers": { useEditorLayersStore: selector => selector({ layers: [] }), isFeatureLayerVisible: () => true, isFeatureEffectivelyLocked: () => false },
    "@/stores/editor-text-edit": { useEditorTextEditStore: selector => selector({ editingTextFeatureId: feature.id, stopEditingTextFeature: () => {} }) },
    "./text-rendering": textRendering,
  });
  await act(() => root.render(createElement(SelectedTextInlineEditor)));
  assert.equal(document.querySelector("textarea").value, "Mon brouillon");
  feature = { ...feature, properties: { ...feature.properties, label: "Autre valeur du store", style: { color: "red" } } };
  await act(() => root.render(createElement(SelectedTextInlineEditor)));
  assert.equal(document.querySelector("textarea").value, "Mon brouillon", "une actualisation du même objet ne doit pas réinitialiser la saisie");
  point = { x: 300, y: 400 };
  await act(() => refreshMap());
  assert.equal(document.querySelector("textarea").style.left, "300px");
  assert.equal(document.querySelector("textarea").value, "Mon brouillon");
  feature = { ...feature, id: "text-2", properties: { ...feature.properties, label: "Nouveau texte" } };
  await act(() => root.render(createElement(SelectedTextInlineEditor)));
  assert.equal(document.querySelector("textarea").value, "Nouveau texte");
});

for (const kind of ["building", "route"]) {
  test(`${kind} : une présélection identique ne réinitialise pas les choix manuels`, async t => {
    const { root, document } = setupDom(t);
    const componentName = kind === "building" ? "BuildingSelectionModal" : "RouteSelectionModal";
    const loaded = loadComponent(`editor/${kind}-selection-modal.tsx`, {
      leaflet: {}, "leaflet/dist/leaflet.css": {},
      "react-leaflet": { MapContainer: () => null, Rectangle: () => null, TileLayer: () => null },
      "@/lib/dromap/road-import": { getDromapRoadImportCategoryLabel: () => "Route" },
    });
    const geometry = kind === "building"
      ? { type: "Polygon", coordinates: [[[2, 48], [3, 48], [3, 49], [2, 48]]] }
      : { type: "LineString", coordinates: [[2, 48], [3, 49]] };
    const features = ["a", "b"].map(id => ({ id, type: "Feature", geometry, properties: { name: id } }));
    let confirmed;
    const props = { features, bounds: { south: 47, west: 1, north: 50, east: 4 }, allowEmptyConfirm: true, onCancel: () => {}, onConfirm: value => { confirmed = value; } };
    const render = ids => root.render(createElement(loaded[componentName], { ...props, initialSelectedIds: ids }));
    const clearButton = () => [...document.querySelectorAll("button")].find(button => button.textContent.trim() === "Tout désélectionner");
    await act(() => render(["a"]));
    assert.equal(clearButton().disabled, false);
    await act(() => clearButton().click());
    await act(() => render(["a"]));
    assert.equal(clearButton().disabled, true, "un nouveau tableau avec les mêmes IDs ne doit pas effacer le choix manuel");
    await act(() => render(["b"]));
    assert.equal(clearButton().disabled, false, "une nouvelle présélection doit être prise en compte");
    const buttons = document.querySelectorAll("footer button");
    await act(() => buttons[buttons.length - 1].click());
    assert.deepEqual(confirmed.map(feature => feature.id), ["b"]);
  });
}
