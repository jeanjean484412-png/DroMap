import assert from "node:assert/strict";
import { test } from "node:test";
import { loadSource } from "./security/load-source.mjs";

const first = "nato-mission-test-a";
const second = "nato-mission-test-b";
const third = "nato-mission-test-c";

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
