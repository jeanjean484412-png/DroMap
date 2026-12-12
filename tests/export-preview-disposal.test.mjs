import assert from "node:assert/strict";
import { test } from "node:test";
import { loadSource } from "./security/load-source.mjs";

test("le retrait d’un gros aperçu rend régulièrement la main au navigateur", (t) => {
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  const originalPerformance = Object.getOwnPropertyDescriptor(globalThis, "performance");
  const frames = new Map();
  let time = 0;
  let nextFrame = 0;
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      requestAnimationFrame(callback) {
        frames.set(++nextFrame, callback);
        return nextFrame;
      },
      cancelAnimationFrame(id) { frames.delete(id); },
    },
  });
  Object.defineProperty(globalThis, "performance", { configurable: true, value: { now: () => time } });
  t.after(() => {
    if (originalWindow) Object.defineProperty(globalThis, "window", originalWindow);
    else delete globalThis.window;
    Object.defineProperty(globalThis, "performance", originalPerformance);
  });

  class Renderer {}
  class Canvas extends Renderer {}
  const { disposeExportPreviewLayers, isExportPreviewRetiring } = loadSource(
    "editor/export-preview-disposal.ts",
    { leaflet: { Renderer, Canvas } },
  );
  const makeGroup = (children) => {
    const layers = new Set(children);
    return {
      getLayers: () => [...layers],
      removeLayer(layer) {
        layers.delete(layer);
        time += 0.1;
      },
    };
  };
  const inner = makeGroup(Array.from({ length: 30000 }, () => ({})));
  const outer = makeGroup([inner]);
  const renderer = new Canvas();
  const layers = new Set([outer, inner, renderer]);
  const map = {
    eachLayer: (callback) => layers.forEach(callback),
    hasLayer: (layer) => layers.has(layer),
    removeLayer: (layer) => layers.delete(layer),
  };
  let complete = false;
  disposeExportPreviewLayers(map, () => { complete = true; });
  assert.equal(isExportPreviewRetiring(map), true);
  assert.equal(inner.getLayers().length, 30000);

  let batches = 0;
  while (frames.size > 0) {
    const [id, callback] = frames.entries().next().value;
    frames.delete(id);
    const started = time;
    callback();
    assert.ok(time - started < 4.2);
    batches += 1;
  }
  assert.ok(batches > 1);
  assert.equal(inner.getLayers().length, 0);
  assert.equal(outer.getLayers().length, 0);
  assert.equal(map.hasLayer(renderer), false);
  assert.equal(complete, true);
});
