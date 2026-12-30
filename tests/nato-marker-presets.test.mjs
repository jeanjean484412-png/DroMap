import assert from "node:assert/strict";
import { test } from "node:test";
import { loadSource } from "./security/load-source.mjs";

const first = "nato-mission-test-a";
const second = "nato-mission-test-b";
const third = "nato-mission-test-c";

test("changer d’affiliation garde l’unité, ses réglages et un seul raccourci", async () => {
  const { getNatoUnitVariants, loadMarkerSymbolCatalog } = loadSource("editor/marker-symbol.ts");
  const { NATO_CATALOGUE_SYMBOLS } = await loadMarkerSymbolCatalog();
  const { resolveNatoPlacementStyle } = loadSource("lib/dromap/nato-marker-style.ts");
  const { useEditorToolShortcutsStore: store } = loadSource("stores/editor-tool-shortcuts.ts");
  for (const { id, affiliation } of NATO_CATALOGUE_SYMBOLS) {
    const variants = getNatoUnitVariants(id);
    assert.equal(variants.length, affiliation ? 4 : 0, id);
    for (const variant of variants) {
      assert.equal(variant.id.slice(0, 8) + variant.id.slice(9), id.slice(0, 8) + id.slice(9));
    }
  }
  assert.deepEqual(getNatoUnitVariants("circle"), []);
  const ami = "nato-130310000012110200000000000000";
  const hostile = getNatoUnitVariants(ami).find(({ id }) => id[8] === "6");
  const shortcut = (id) => ({
    key: "marker:builtin:" + id, tool: "marker", label: "Infanterie mécanisée",
    symbol: { type: "builtin", id }, lastUsed: 1,
  });
  const source = shortcut(ami);
  const target = shortcut(hostile.id);
  store.getState().restoreShortcuts([source, target]);
  const style = {
    markerSize: 85, opacity: 0.6, markerFilled: false, weight: 4, fillOpacity: 0.3,
    natoEchelon: "company", natoTaskForce: true, natoDesignation: "A", natoHigherFormation: "B",
    color: hostile.color,
  };
  store.getState().switchNatoUnitShortcut(source.key, target, style);
  const { shortcuts, natoMarkerPresets } = store.getState();
  assert.deepEqual(shortcuts, [target]);
  store.getState().restoreShortcuts(JSON.parse(JSON.stringify(shortcuts)), JSON.parse(JSON.stringify(natoMarkerPresets)));
  assert.deepEqual(resolveNatoPlacementStyle(hostile.id, {}, store.getState().natoMarkerPresets), style);
  assert.equal(hostile.color, "#dc2626");
});

test("le raccourci de remplissage automatique conserve les quatre autres et ses réglages", () => {
  const { getToolbarShortcuts, rememberToolShortcut, useEditorToolShortcutsStore: store } =
    loadSource("stores/editor-tool-shortcuts.ts");
  const recent = ["line", "zone", "shape", "freehand"].map((tool, lastUsed) => ({
    key: tool, tool, label: tool, lastUsed,
  }));
  const [fill, ...others] = getToolbarShortcuts(recent, true);
  assert.equal(fill.tool, "fill-zone");
  assert.deepEqual(others, recent);
  const saved = rememberToolShortcut(recent, { ...fill, zoneStyle: { color: "#abcdef" } });
  store.getState().restoreShortcuts(saved);
  const restored = store.getState().shortcuts;
  assert.deepEqual(getToolbarShortcuts(restored, false), recent);
  assert.equal(getToolbarShortcuts(restored, true)[0].zoneStyle.color, "#abcdef");
  assert.equal(getToolbarShortcuts(restored, true).length, 5);
  const next = rememberToolShortcut(restored, { key: "marker", tool: "marker", label: "Marqueur", lastUsed: 5 });
  assert.deepEqual(next.map(({ key }) => key), ["marker", "zone", "shape", "freehand", "fill-zone"]);
});

test("les réglages OTAN du compte, du projet et du pictogramme se superposent", () => {
  const { normalizeNatoMarkerDefaults, resolveNatoPlacementStyle } = loadSource("lib/dromap/nato-marker-style.ts");
  const { useEditorToolShortcutsStore: store } = loadSource("stores/editor-tool-shortcuts.ts");
  const account = normalizeNatoMarkerDefaults({ markerSize: 64, color: "#ABCDEF" });
  const style = (id) => resolveNatoPlacementStyle(id, account, store.getState().natoMarkerPresets);

  assert.equal(style(second).markerSize, 64);
  assert.equal(style(second).color, "#abcdef");
  assert.equal(style("circle"), undefined);

  store.getState().updateNatoMarkerPreset(first, { markerSize: 72, opacity: 0.8 });
  assert.equal(style(second).markerSize, 72);
  store.getState().updateNatoMarkerPreset(second, { markerSize: 54 });
  store.getState().updateNatoMarkerPreset(first, { opacity: 0.6 });
  assert.equal(style(second).markerSize, 54);
  assert.equal(style(second).opacity, 0.6);
  assert.equal(style(third).markerSize, 72);

  const saved = JSON.parse(JSON.stringify(store.getState().natoMarkerPresets));
  store.getState().restoreShortcuts(undefined);
  assert.equal(style(second).markerSize, 64);
  store.getState().restoreShortcuts(undefined, saved);
  assert.equal(style(second).markerSize, 54);
  store.getState().resetNatoMarkerOverride(second);
  assert.equal(style(second).markerSize, 72);
});

test("un ancien raccourci garde les réglages qui diffèrent de son style d’origine", () => {
  const { getNatoPlacementStyle, resolveNatoPlacementStyle } = loadSource("lib/dromap/nato-marker-style.ts");
  const { useEditorToolShortcutsStore: store } = loadSource("stores/editor-tool-shortcuts.ts");
  store.getState().restoreShortcuts([{
    key: "marker:test",
    tool: "marker",
    label: "Pictogramme",
    lastUsed: 1,
    symbol: { type: "builtin", id: first },
    markerStyle: { ...getNatoPlacementStyle(first), markerSize: 80 },
  }]);
  const presets = store.getState().natoMarkerPresets;
  assert.deepEqual(presets.overrides[first], { markerSize: 80 });
  assert.equal(resolveNatoPlacementStyle(second, {}, presets).markerSize, 50);
});
