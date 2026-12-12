import L, { type Layer, type LayerGroup, type Map as LeafletMap } from "leaflet";

const retiringMaps = new WeakSet<LeafletMap>();
const FRAME_BUDGET_MS = 4;

export function isExportPreviewRetiring(map: LeafletMap) {
  return retiringMaps.has(map);
}

function isLayerGroup(layer: Layer): layer is LayerGroup {
  return "getLayers" in layer && "removeLayer" in layer;
}

function* removeGroupLayers(
  group: LayerGroup,
  visited: Set<LayerGroup>,
): Generator<void> {
  if (visited.has(group)) return;
  visited.add(group);
  for (const layer of group.getLayers()) {
    if (isLayerGroup(layer)) yield* removeGroupLayers(layer, visited);
    group.removeLayer(layer);
    yield;
  }
}

export function disposeExportPreviewLayers(map: LeafletMap, onComplete: () => void) {
  retiringMaps.add(map);
  const groups: LayerGroup[] = [];
  const renderers: L.Renderer[] = [];
  map.eachLayer((layer) => {
    if (isLayerGroup(layer)) groups.push(layer);
    if (layer instanceof L.Renderer) renderers.push(layer);
  });
  const visited = new Set<LayerGroup>();
  const removals = (function* () {
    // Un Canvas encore attaché redessinerait après chaque lot de suppressions.
    for (const renderer of renderers) {
      if (renderer instanceof L.Canvas) {
        map.removeLayer(renderer);
        yield;
      }
    }
    for (const group of groups) yield* removeGroupLayers(group, visited);
    for (const renderer of renderers) {
      if (map.hasLayer(renderer)) {
        map.removeLayer(renderer);
        yield;
      }
    }
  })();

  function runBatch() {
    const deadline = performance.now() + FRAME_BUDGET_MS;
    do {
      if (removals.next().done) {
        onComplete();
        return;
      }
    } while (performance.now() < deadline);
    frame = window.requestAnimationFrame(runBatch);
  }
  let frame = window.requestAnimationFrame(runBatch);
  return () => window.cancelAnimationFrame(frame);
}
