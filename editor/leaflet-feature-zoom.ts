import L from "leaflet";

import type { DroMapFeature } from "@/lib/dromap/feature";
import { getMarkerSizeForVisualScale } from "@/lib/dromap/feature-visual-scale";

export function getLeafletEventZoom(map: L.Map, event: L.LeafletEvent) {
  return event.type === "zoomanim" ? (event as L.ZoomAnimEvent).zoom : map.getZoom();
}

export function scaleLeafletPointArtwork(
  layer: L.Marker,
  feature: DroMapFeature,
  visualScale: number,
  initialVisualScale = 1,
) {
  const artwork = layer.getElement()?.firstElementChild;
  const iconSize = layer.options.icon?.options.iconSize;
  if (!(artwork instanceof HTMLElement) || !iconSize) return;

  const ratio = String(feature.properties.type === "marker"
    ? getMarkerSizeForVisualScale(feature, visualScale) / L.point(iconSize).x
    : visualScale / initialVisualScale);
  if (artwork.style.scale !== ratio) artwork.style.scale = ratio;
}
