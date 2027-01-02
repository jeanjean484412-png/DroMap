"use client";

import { useLanguage } from "@/components/dromap-product/language-provider";
import { useCallback, useEffect, useLayoutEffect, useRef, type PointerEvent } from "react";
import { useMap } from "react-leaflet";
import L, { type Map as LeafletMap } from "leaflet";
import { isBoundaryFillZoneFeature, isFeatureGeometryLocked, type DroMapFeature } from "@/lib/dromap/feature";
import { DROMAP_GROUP_RESIZE_EVENT, type GroupResizeDetail, DROMAP_GROUP_MOVE_PREVIEW_EVENT, type GroupMovePreviewDetail } from "@/lib/dromap/drag-preview";
import { useEditorFeaturesStore } from "@/stores/editor-features";
import { useEditorFeatureSettingsPreview } from "@/stores/editor-feature-settings-preview";
import { isFeatureEffectivelyLocked, useEditorLayersStore } from "@/stores/editor-layers";
import { useEditorModeStore } from "@/stores/editor-mode";
import { useEditorToolStore } from "@/stores/editor-tool";
import { getFeatureMarkerSize, getFeatureMarkerSizeLimits } from "./feature-style";
import { getTextFeatureFontSize, MAX_TEXT_FONT_SIZE, MIN_TEXT_FONT_SIZE } from "./text-rendering";
import { getSelectedObjectScreenRect } from "./selected-feature-actions";

type Frame = { left: number; top: number; right: number; bottom: number };
type Point = { x: number; y: number };
type Coordinate = [number, number];
const corners = [
  { right: false, bottom: false, label: "haut gauche" },
  { right: true, bottom: false, label: "haut droite" },
  { right: false, bottom: true, label: "bas gauche" },
  { right: true, bottom: true, label: "bas droite" },
];
const FRAME_PADDING = 6;

function getGroupFrame(map: LeafletMap, features: DroMapFeature[], animatedZoom = false): Frame | null {
  const container = map.getContainer();
  const viewport = container.getBoundingClientRect();
  const artwork = getSelectedObjectScreenRect(features.map((feature) => feature.id), container, {
    includeLabels: false,
    useRenderedArtwork: true,
  });
  if (!artwork) return null;
  const frame = {
    left: artwork.left - viewport.left, right: artwork.right - viewport.left,
    top: artwork.top - viewport.top, bottom: artwork.bottom - viewport.top,
  };
  // Leaflet switches its projection to the destination before the CSS transition ends.
  if (animatedZoom) return frame;
  for (const { geometry } of features) {
    const coordinates = geometry.type === "Point" ? [geometry.coordinates]
      : geometry.type === "Polygon" ? geometry.coordinates.flat() : geometry.coordinates;
    for (const [lng, lat] of coordinates) {
      const { x, y } = map.latLngToContainerPoint([lat, lng]);
      frame.left = Math.min(frame.left, x);
      frame.right = Math.max(frame.right, x);
      frame.top = Math.min(frame.top, y);
      frame.bottom = Math.max(frame.bottom, y);
    }
  }
  return frame;
}

function getScaleLimits(features: DroMapFeature[]) {
  let min = 0;
  let max = Infinity;
  for (const feature of features) {
    if (feature.properties.type === "marker") {
      const size = getFeatureMarkerSize(feature);
      const limits = getFeatureMarkerSizeLimits(feature);
      min = Math.max(min, limits.min / size);
      max = Math.min(max, limits.max / size);
    } else if (feature.properties.type === "text") {
      const size = getTextFeatureFontSize(feature);
      min = Math.max(min, MIN_TEXT_FONT_SIZE / size);
      max = Math.min(max, MAX_TEXT_FONT_SIZE / size);
    }
  }
  return { min: min || 0.1, max: Number.isFinite(max) ? max : 8 };
}

export function resizeGroupedFeature(feature: DroMapFeature, map: LeafletMap, anchor: Point, scale: number): DroMapFeature {
  const origin = map.project(map.containerPointToLatLng([anchor.x, anchor.y]));
  const rescale = ([lng, lat]: Coordinate): Coordinate => {
    const point = map.project([lat, lng]);
    const next = map.unproject([
      origin.x + (point.x - origin.x) * scale,
      origin.y + (point.y - origin.y) * scale,
    ]);
    return [next.lng, next.lat];
  };
  const geometry = feature.geometry;
  const style = { ...feature.properties.style };
  if (feature.properties.type === "marker") style.markerSize = getFeatureMarkerSize(feature) * scale;
  if (feature.properties.type === "text") style.fontSize = getTextFeatureFontSize(feature) * scale;
  return {
    ...feature,
    geometry: geometry.type === "Point" ? { ...geometry, coordinates: rescale(geometry.coordinates) }
      : geometry.type === "LineString" ? { ...geometry, coordinates: geometry.coordinates.map(rescale) }
      : { ...geometry, coordinates: geometry.coordinates.map((ring) => ring.map(rescale)) },
    properties: { ...feature.properties, style },
  };
}

export function SelectedFeatureGroupFrame({ features }: { features: DroMapFeature[] }) {
  const { t } = useLanguage();
  const map = useMap();
  const layers = useEditorLayersStore((state) => state.layers);
  const editing = useEditorModeStore((state) => state.currentMode === "edit");
  const tool = useEditorToolStore((state) => state.activeTool);
  const visible = editing && (tool === "select" || tool === "edit");
  const overlay = useRef<HTMLDivElement | null>(null);
  const frame = useRef<Frame | null>(null);
  const gesture = useRef<{ frame: Frame; anchor: Point; vector: Point; start: Point; pointerId: number } | null>(null);
  const startingMoveFrame = useRef<Frame | null>(null);
  const bindFrame = useCallback((element: HTMLDivElement | null) => {
    overlay.current = element;
    if (element) L.DomEvent.disableClickPropagation(element);
  }, []);
  const showFrame = useCallback((next: Frame | null) => {
    frame.current = next;
    const element = overlay.current;
    if (!element) return;
    element.hidden = !next;
    if (!next) return;
    element.style.left = `${next.left - FRAME_PADDING}px`;
    element.style.top = `${next.top - FRAME_PADDING}px`;
    element.style.width = `${next.right - next.left + 2 * FRAME_PADDING}px`;
    element.style.height = `${next.bottom - next.top + 2 * FRAME_PADDING}px`;
  }, []);

  const movable = features.every((feature) => !isFeatureEffectivelyLocked(feature, layers) &&
    !isFeatureGeometryLocked(feature) && !isBoundaryFillZoneFeature(feature));
  const limits = getScaleLimits(features);

  useLayoutEffect(() => {
    if (!visible) return;
    let raf: number | null = null;
    const mapPane = map.getPane("mapPane");
    const ids = new Set(features.map((feature) => feature.id));
    const isZoomAnimating = () => Boolean(mapPane?.classList.contains("leaflet-zoom-anim"));
    function syncFrame() {
      if (startingMoveFrame.current || gesture.current) return;
      const animatedZoom = isZoomAnimating();
      const next = getGroupFrame(map, features, animatedZoom);
      if (next || !animatedZoom) showFrame(next);
    }
    function refresh() {
      if (raf !== null) return;
      raf = window.requestAnimationFrame(() => {
        raf = null;
        syncFrame();
        if (isZoomAnimating()) refresh();
      });
    }
    function onMove() {
      if (!isZoomAnimating()) syncFrame();
    }
    function resizeFromPanel(event: Event) {
      const { groupId, scale } = (event as CustomEvent<GroupResizeDetail>).detail;
      if (!movable || gesture.current || groupId !== features[0]?.properties.featureGroupId ||
          !Number.isFinite(scale) || scale <= 0) return;
      const base = getGroupFrame(map, features);
      if (!base) return;
      const center = { x: (base.left + base.right) / 2, y: (base.top + base.bottom) / 2 };
      const factor = Math.max(limits.min, Math.min(limits.max, scale));
      if (factor === 1) return;
      useEditorFeaturesStore.getState().updateFeaturesWithHistory(
        features.map(feature => feature.id),
        feature => resizeGroupedFeature(feature, map, center, factor),
      );
    }
    function startMove(event: Event) {
      const { featureId } = (event as CustomEvent<{ featureId: string }>).detail;
      if (ids.has(featureId)) startingMoveFrame.current = getGroupFrame(map, features);
    }
    function previewMove(event: Event) {
      const { featureId, x, y } = (event as CustomEvent<GroupMovePreviewDetail>).detail;
      const origin = startingMoveFrame.current;
      if (!origin || !ids.has(featureId)) return;
      showFrame({ left: origin.left + x, right: origin.right + x, top: origin.top + y, bottom: origin.bottom + y });
    }
    function endMove() {
      if (!startingMoveFrame.current) return;
      startingMoveFrame.current = null;
      refresh();
    }
    refresh();
    map.on("move", onMove);
    map.on("zoomanim zoomend resize layeradd layerremove", refresh);
    window.addEventListener(DROMAP_GROUP_RESIZE_EVENT, resizeFromPanel);
    window.addEventListener("dromap:feature-drag-start", startMove);
    window.addEventListener(DROMAP_GROUP_MOVE_PREVIEW_EVENT, previewMove);
    window.addEventListener("dromap:feature-drag-end", endMove);
    return () => {
      if (raf !== null) window.cancelAnimationFrame(raf);
      map.off("move", onMove);
      map.off("zoomanim zoomend resize layeradd layerremove", refresh);
      window.removeEventListener(DROMAP_GROUP_RESIZE_EVENT, resizeFromPanel);
      window.removeEventListener("dromap:feature-drag-start", startMove);
      window.removeEventListener(DROMAP_GROUP_MOVE_PREVIEW_EVENT, previewMove);
      window.removeEventListener("dromap:feature-drag-end", endMove);
    };
  }, [features, limits.max, limits.min, map, movable, showFrame, visible]);

  useEffect(() => () => {
    if (gesture.current) {
      gesture.current = null;
      useEditorFeatureSettingsPreview.setState({ groupTransform: new Map() });
    }
  }, []);

  if (!visible) return null;

  function getAnchor(base: Frame, corner: typeof corners[number]) {
    return { x: corner.right ? base.left : base.right, y: corner.bottom ? base.top : base.bottom };
  }

  function apply(anchor: Point, scale: number) {
    if (scale === 1) return;
    useEditorFeaturesStore.getState().updateFeaturesWithHistory(
      features.map((feature) => feature.id),
      (feature) => resizeGroupedFeature(feature, map, anchor, scale),
    );
  }

  function cancelResize() {
    const active = gesture.current;
    if (!active) return;
    gesture.current = null;
    useEditorFeatureSettingsPreview.setState({ groupTransform: new Map() });
    showFrame(active.frame);
  }

  function position(event: PointerEvent<HTMLButtonElement>, commit: boolean) {
    const active = gesture.current;
    if (!active || active.pointerId !== event.pointerId) return;
    const { anchor, vector, start, frame: original } = active;
    const lengthSquared = vector.x ** 2 + vector.y ** 2;
    if (!lengthSquared) return;
    const change = ((event.clientX - start.x) * vector.x + (event.clientY - start.y) * vector.y) /
      lengthSquared;
    const scale = Math.max(limits.min, Math.min(limits.max, 1 + change));
    const nextFrame = {
      left: anchor.x + (original.left - anchor.x) * scale,
      right: anchor.x + (original.right - anchor.x) * scale,
      top: anchor.y + (original.top - anchor.y) * scale,
      bottom: anchor.y + (original.bottom - anchor.y) * scale,
    };
    if (commit) {
      gesture.current = null;
      showFrame(nextFrame);
      apply(anchor, scale);
      useEditorFeatureSettingsPreview.setState({ groupTransform: new Map() });
      return;
    }
    useEditorFeatureSettingsPreview.setState({
      groupTransform: new Map(features.map((feature) => [feature.id, {
        original: feature,
        edited: resizeGroupedFeature(feature, map, anchor, scale),
      }])),
    });
    showFrame(nextFrame);
  }

  return (
    <div ref={bindFrame} hidden className="pointer-events-none absolute z-[1050] outline-2 -outline-offset-1 outline-teal-500">
      {movable && corners.map((corner) => (
        <button key={corner.label} type="button" aria-label={t("Redimensionner le groupe, coin {0}", corner.label)}
          className="pointer-events-auto absolute h-3.5 w-3.5 touch-none rounded-sm border border-teal-800 bg-white focus-visible:outline-2 focus-visible:outline-teal-700"
          style={{
            left: corner.right ? "100%" : 0,
            top: corner.bottom ? "100%" : 0,
            transform: "translate(-50%, -50%)",
            cursor: corner.right === corner.bottom ? "nwse-resize" : "nesw-resize",
          }}
          onPointerDown={(event) => {
            const base = frame.current;
            if (!base || event.button !== 0 || !event.isPrimary) return;
            event.preventDefault();
            event.stopPropagation();
            event.currentTarget.setPointerCapture(event.pointerId);
            const anchor = getAnchor(base, corner);
            gesture.current = { frame: base, anchor, start: { x: event.clientX, y: event.clientY }, pointerId: event.pointerId,
              vector: { x: (corner.right ? base.right : base.left) - anchor.x,
                y: (corner.bottom ? base.bottom : base.top) - anchor.y } };
          }}
          onClick={(event) => event.stopPropagation()}
          onPointerMove={(event) => position(event, false)}
          onPointerUp={(event) => position(event, true)}
          onPointerCancel={cancelResize}
          onLostPointerCapture={cancelResize}
          onKeyDown={(event) => {
            const base = frame.current;
            if (!base || (event.key !== "+" && event.key !== "-")) return;
            event.preventDefault();
            event.stopPropagation();
            apply(getAnchor(base, corner), Math.max(limits.min, Math.min(limits.max, event.key === "+" ? 1.05 : 0.95)));
          }} />
      ))}
    </div>
  );
}
