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
  patternReferenceZoom?: number,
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
  const visualScale = feature.properties.style.renderScale ?? 1;
  const attachments = getAttachedFeatures(feature, visualScale);
  const referenceAttachments = patternReferenceZoom !== undefined && visualScale !== 1 &&
    attachments.some((attached) => attached.geometry.type === "Polygon")
    ? getAttachedFeatures(feature, 1)
    : attachments;
  for (const [index, attached] of attachments.entries()) {
    if (attached.properties.type !== "zone" && attached.properties.style.opacity === 0) continue;
    if (attached.geometry.type === "LineString") {
      const options = { ...getLineArrowStyle(attached), dashArray: getLeafletDashArray(attached), pane, smoothFactor: 0 };
      add(createLineArrowBodyLeafletLayer(attached, map, L, options) ??
        L.polyline(attached.geometry.coordinates.map(([lng, lat]) => [lat, lng]), options));
      add(createLineArrowLeafletLayer(attached, map, L, pane));
    } else {
      add(createLayer(attached));
      if (attached.geometry.type === "Polygon") {
        add(createZoneHatchingLeafletLayer(referenceAttachments[index], map, L, pane, {
          referenceZoom: patternReferenceZoom,
        }));
        add(createAlignedZoneOutlineLeafletLayer(attached, map, L, pane));
      }
    }
  }
  return layers;
}
