import L from "leaflet";
import type { DroMapFeature } from "@/lib/dromap/feature";
import { getAttachedFeatures } from "@/lib/dromap/line-attachments";
import { getLeafletDashArray } from "./feature-style";
import { createLineArrowBodyLeafletLayer, createLineArrowLeafletLayer, getLineArrowStyle } from "./line-arrow";
import { createZoneHatchingLeafletLayer } from "./zone-hatching";
import { createAlignedZoneOutlineLeafletLayer } from "./zone-outline";

export function createAttachedFeatureLeafletLayers(
  feature: DroMapFeature,
  map: L.Map,
  pane: string | undefined,
  createLayer: (attachment: DroMapFeature) => L.Layer | null,
) {
  const layers: L.Layer[] = [];
  const add = (layer: L.Layer | null) => {
    if (layer instanceof L.LayerGroup) {
      layer.eachLayer(add);
    } else if (layer) {
      L.Util.setOptions(layer, { interactive: false, keyboard: false, pmIgnore: true });
      layers.push(layer);
    }
  };
  for (const attached of getAttachedFeatures(feature, feature.properties.style.renderScale ?? 1)) {
    if (attached.properties.type !== "zone" && attached.properties.style.opacity === 0) continue;
    if (attached.geometry.type === "LineString") {
      const options = { ...getLineArrowStyle(attached), dashArray: getLeafletDashArray(attached), pane, smoothFactor: 0 };
      add(createLineArrowBodyLeafletLayer(attached, map, L, options) ??
        L.polyline(attached.geometry.coordinates.map(([lng, lat]) => [lat, lng]), options));
      add(createLineArrowLeafletLayer(attached, map, L, pane));
    } else {
      add(createLayer(attached));
      if (attached.geometry.type === "Polygon") {
        add(createZoneHatchingLeafletLayer(attached, map, L, pane));
        add(createAlignedZoneOutlineLeafletLayer(attached, map, L, pane));
      }
    }
  }
  return layers;
}
