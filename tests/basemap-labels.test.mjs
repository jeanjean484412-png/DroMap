import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { compileFunction } from "node:vm";
import { JSDOM } from "jsdom";
import { act, createElement, Fragment } from "react";
import ts from "typescript";
import { create } from "zustand";
import { loadSource } from "./security/load-source.mjs";

const require = createRequire(import.meta.url);

function loadModule(path, mocks) {
  const filename = new URL(`../${path}`, import.meta.url);
  const source = ts.transpileModule(readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const loaded = { exports: {} };
  compileFunction(source, ["require", "module", "exports"], { filename: filename.href })(
    (name) => mocks[name] ?? require(name), loaded, loaded.exports,
  );
  return loaded.exports;
}

test("les variantes sans écritures et les deux commandes partagent le même réglage", (t) => {
  const dom = new JSDOM('<div id="root"></div>', { pretendToBeVisual: true });
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const root = require("react-dom/client").createRoot(document.getElementById("root"));
  t.after(() => {
    act(() => root.unmount());
    dom.window.close();
    delete globalThis.window;
    delete globalThis.document;
    delete globalThis.IS_REACT_ACT_ENVIRONMENT;
  });

  const exportStore = create((set) => ({
    showBasemapLabels: true,
    setShowBasemapLabels: (showBasemapLabels) => set({ showBasemapLabels }),
  }));
  const runtime = {
    enabled: true,
    capabilities: { canCustomizeBasemapRender: true },
    requestRestriction: t.mock.fn(),
  };
  const { getLocalization } = loadSource("lib/dromap/i18n/locale.ts");
  let language = "fr";
  const mocks = {
    "@/components/dromap-product/language-provider": { useLanguage: () => getLocalization(language) },
    "@/stores/editor-export": { useEditorExportStore: exportStore },
    "@/stores/editor-workspace": { useEditorWorkspaceStore: create(() => ({ workspaceBounds: null })) },
    "@/components/dromap-product/product-runtime": { useDromapProductRuntime: () => runtime },
  };
  mocks["@/lib/dromap/basemap"] = loadModule("lib/dromap/basemap.ts", mocks);
  mocks["@/stores/editor-basemap"] = loadModule("stores/editor-basemap.ts", mocks);
  mocks["./floating-panel-z-index"] = loadModule("editor/floating-panel-z-index.ts", mocks);
  mocks["./map-dock-button"] = loadModule("editor/map-dock-button.tsx", mocks);
  mocks["./basemap-labels-button"] = loadModule("editor/basemap-labels-button.tsx", mocks);
  mocks["./use-viewport-popover"] = loadModule("editor/use-viewport-popover.ts", mocks);
  mocks["./color-picker"] = loadModule("editor/color-picker.tsx", mocks);
  const { BasemapControls } = loadModule("editor/basemap-controls.tsx", mocks);
  const { BasemapLabelsButton, BASEMAP_RENDER_RESTRICTION } = mocks["./basemap-labels-button"];
  const basemapStore = mocks["@/stores/editor-basemap"].useEditorBasemapStore;
  const render = () => act(() => root.render(createElement(Fragment, null,
    createElement(BasemapControls), createElement(BasemapLabelsButton),
  )));
  const menu = () => document.querySelector("[data-dromap-basemap-control]");
  const menuButton = (text) => [...menu().querySelectorAll("button")]
    .find((button) => button.textContent.includes(text));
  const openMenu = () => act(() => menu().querySelector('[aria-label="Fond de carte"]').click());
  const checkbox = () => menu().querySelector('input[type="checkbox"]');
  const search = (query) => act(() => {
    const input = menu().querySelector('input[placeholder^="Rechercher"]');
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set.call(input, query);
    input.dispatchEvent(new window.Event("input", { bubbles: true }));
  });

  render();
  openMenu();
  assert.equal(checkbox().checked, true);
  for (const label of ["Classique", "Clair", "Plan IGN"]) {
    assert.ok(menuButton(`${label} sans écritures`));
  }
  assert.equal(menuButton("Vue satellite sans écritures"), undefined);

  search("plan ign sans ecritures");
  assert.equal(menuButton("Clair sans écritures"), undefined);
  act(() => menuButton("Plan IGN sans écritures").click());
  assert.equal(basemapStore.getState().basemapId, "ign-plan");
  openMenu();
  assert.equal(checkbox().checked, false);
  assert.equal(menuButton("Plan IGN sans écritures").getAttribute("aria-current"), "true");
  act(() => checkbox().click());
  const renderButton = document.querySelector("#root > button");
  assert.equal(renderButton.textContent, "Masquer les écritures du fond");
  act(() => renderButton.click());
  assert.equal(checkbox().checked, false);

  search("");
  const fitRequest = basemapStore.getState().basemapFitRequestId;
  act(() => menuButton("Plan IGN").click());
  assert.equal(basemapStore.getState().basemapFitRequestId, fitRequest);
  assert.equal(exportStore.getState().showBasemapLabels, true);

  openMenu();
  const zoneColorButton = () => menu().querySelector('[aria-label="Couleur par défaut des zones du fond blanc"]');
  assert.equal(zoneColorButton(), null);
  act(() => basemapStore.getState().setBasemapId("white-borders"));
  assert.match(zoneColorButton().title, /#FFFFFF/);
  act(() => basemapStore.getState().setBasemapZoneColor("#A1C2D3"));
  assert.match(zoneColorButton().title, /#A1C2D3/);
  act(() => menuButton("Fermer").click());
  assert.equal(zoneColorButton().textContent.includes("Couleur par défaut des zones"), true);
  assert.match(zoneColorButton().title, /#A1C2D3/);
  language = "en";
  render();
  const englishPicker = menu().querySelector('[aria-label="Default area color for the white basemap"]');
  assert.ok(englishPicker.textContent.includes("Default color of areas"));
  language = "fr";
  render();
  openMenu();
  act(() => basemapStore.getState().setBasemapId("blank-white"));
  assert.equal(zoneColorButton(), null);
  act(() => basemapStore.getState().setBasemapId("ign-plan"));

  runtime.capabilities.canCustomizeBasemapRender = false;
  render();
  assert.equal(checkbox().disabled, true);
  act(() => menuButton("Plan IGN sans écritures").click());
  assert.equal(exportStore.getState().showBasemapLabels, true);
  assert.deepEqual(runtime.requestRestriction.mock.calls[0].arguments, [BASEMAP_RENDER_RESTRICTION]);
});

test("trois clics reconnus sur le fond blanc déclenchent la suggestion", async (t) => {
  const dom = new JSDOM('<div id="root"></div>', { pretendToBeVisual: true });
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const root = require("react-dom/client").createRoot(document.getElementById("root"));
  t.after(() => {
    act(() => root.unmount());
    dom.window.close();
    delete globalThis.window;
    delete globalThis.document;
    delete globalThis.IS_REACT_ACT_ENVIRONMENT;
  });

  const listeners = new Map();
  const map = {
    on: (type, listener) => listeners.set(type, listener),
    off: (type) => listeners.delete(type),
  };
  const eventName = "dromap:suggest-zone-fill";
  const findTerritory = t.mock.fn(async () => ({ sourceLabel: "Pays A" }));
  const basemapStore = create(() => ({ basemapId: "white-borders" }));
  const mocks = {
    leaflet: {},
    "react-leaflet": { useMap: () => map },
    "@/lib/dromap/basemap": loadModule("lib/dromap/basemap.ts", {}),
    "@/stores/editor-basemap": { useEditorBasemapStore: basemapStore },
    "@/stores/editor-tool": { useEditorToolStore: create(() => ({ activeTool: "select" })) },
    "@/stores/editor-mode": { useEditorModeStore: create(() => ({ currentMode: "edit" })) },
    "@/stores/editor-drawing-options": { useEditorDrawingOptionsStore: create(() => ({})) },
    "@/stores/editor-features": {},
    "@/stores/editor-geojson-layers": {},
    "@/stores/editor-workspace": {},
    "./zone-fill": { DROMAP_SUGGEST_ZONE_FILL_EVENT: eventName, findBasemapFillTerritory: findTerritory },
  };
  const { ZoneFillToolLayer } = loadModule("editor/zone-fill-tool-layer.tsx", mocks);
  const showSuggestion = t.mock.fn();
  window.addEventListener(eventName, showSuggestion);
  act(() => root.render(createElement(ZoneFillToolLayer)));

  const click = (lng) => listeners.get("click")({
    latlng: { lat: 1, lng },
    containerPoint: { distanceTo: () => 6 },
  });
  await click(1);
  await click(2);
  assert.equal(showSuggestion.mock.callCount(), 0);
  await click(3);
  assert.deepEqual(findTerritory.mock.calls[0].arguments, ["white-borders", [3, 1], [[1, 1], [2, 1]]]);
  assert.equal(showSuggestion.mock.callCount(), 1);
  act(() => basemapStore.setState({ basemapId: "blank-white" }));
  assert.equal(listeners.has("click"), false);
});
