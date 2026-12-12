import { useLayoutEffect, useRef } from "react";
import L from "leaflet";
import { getLayerFeatureId } from "@/lib/dromap/layer-id";
import { useEditorFeaturesStore } from "@/stores/editor-features";

export function usePointFeatureHandlePosition(map: L.Map, featureId: string | null, animateZoom = false) {
  const overlayRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const overlay = overlayRef.current;
    if (!overlay || !featureId) return;

    let marker: L.Marker | null = null;
    const positionOverlay = (event?: L.LeafletEvent) => {
      let latLng: L.LatLngExpression | undefined = marker?.getLatLng();
      if (!latLng) {
        const feature = useEditorFeaturesStore.getState().features.find(({ id }) => id === featureId);
        if (feature?.geometry.type !== "Point") return;
        const [lng, lat] = feature.geometry.coordinates;
        latLng = [lat, lng];
      }
      const animation = event?.type === "zoomanim" ? (event as L.ZoomAnimEvent) : null;
      const { x, y } = animation
        ? map.project(latLng, animation.zoom).subtract(map.project(animation.center, animation.zoom)).add(map.getSize().divideBy(2))
        : map.latLngToContainerPoint(latLng);
      overlay.style.left = `${x}px`;
      overlay.style.top = `${y}px`;
    };

    const bindMarker = (layer: L.Layer) => {
      if (!(layer instanceof L.Marker) || getLayerFeatureId(layer) !== featureId) return;
      marker?.off("move", positionOverlay);
      marker = layer;
      marker.on("move", positionOverlay);
      positionOverlay();
    };
    const onLayerAdd = ({ layer }: L.LayerEvent) => bindMarker(layer);
    const onLayerRemove = ({ layer }: L.LayerEvent) => {
      if (layer !== marker) return;
      marker.off("move", positionOverlay);
      marker = null;
      positionOverlay();
    };

    map.eachLayer(bindMarker);
    positionOverlay();
    map.on("layeradd", onLayerAdd);
    map.on("layerremove", onLayerRemove);
    map.on("zoom move resize", positionOverlay);
    if (animateZoom) map.on("zoomanim", positionOverlay);

    return () => {
      marker?.off("move", positionOverlay);
      map.off("layeradd", onLayerAdd);
      map.off("layerremove", onLayerRemove);
      map.off("zoom move resize", positionOverlay);
      if (animateZoom) map.off("zoomanim", positionOverlay);
    };
  }, [featureId, map, animateZoom]);

  return overlayRef;
}
