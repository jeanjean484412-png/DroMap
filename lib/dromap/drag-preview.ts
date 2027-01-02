import L from "leaflet";

export const DROMAP_FEATURE_BODY_DRAG_PREVIEW_EVENT =
  "dromap:feature-body-drag-preview";
export const DROMAP_GROUP_RESIZE_EVENT = "dromap:group-resize";
export type GroupResizeDetail = { groupId: string; scale: number };

export const DROMAP_GROUP_MOVE_PREVIEW_EVENT = "dromap:group-move-preview";

export type GroupMovePreviewDetail = { featureId: string; x: number; y: number };

export type FeatureBodyDragOffset =
  | { xDelta: number; yDelta: number }
  | { latDelta: number; lngDelta: number };

export type FeatureBodyDragPreviewDetail = FeatureBodyDragOffset & {
  featureId: string;
  sourceLayer: L.Layer;
  refreshEditHandles?: boolean;
};

export function translateFeatureDragLatLng(map: L.Map, point: L.LatLng, offset: FeatureBodyDragOffset): L.LatLng {
  if ("xDelta" in offset) {
    return map.unproject(map.project(point).add([offset.xDelta, offset.yDelta]));
  }
  return L.latLng(point.lat + offset.latDelta, point.lng + offset.lngDelta);
}

export function dispatchFeatureBodyDragPreview(
  detail: FeatureBodyDragPreviewDetail,
): void {
  const [x, y] = "xDelta" in detail ? [detail.xDelta, detail.yDelta] : [detail.lngDelta, detail.latDelta];
  if (typeof window === "undefined" || !Number.isFinite(x) || !Number.isFinite(y) || (x === 0 && y === 0)) {
    return;
  }

  window.dispatchEvent(
    new CustomEvent<FeatureBodyDragPreviewDetail>(
      DROMAP_FEATURE_BODY_DRAG_PREVIEW_EVENT,
      { detail },
    ),
  );
}
