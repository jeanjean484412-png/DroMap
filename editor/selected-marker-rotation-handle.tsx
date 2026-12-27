"use client";

import { useLanguage } from "@/components/dromap-product/language-provider";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useMap } from "react-leaflet";

import type { DroMapFeature } from "@/lib/dromap/feature";
import { scaleFeatureForVisualZoom } from "@/lib/dromap/feature-visual-scale";
import { clampNatoMissionDimension, getNatoMarkerDefaultColor, isNatoMissionSymbol, type NatoMissionDimension } from "@/lib/dromap/nato-marker-style";
import { useEditorExportStore } from "@/stores/editor-export";
import { useEditorCustomMarkersStore } from "@/stores/editor-custom-markers";
import { useEditorFeaturesStore } from "@/stores/editor-features";
import {
  isFeatureEffectivelyLocked,
  isFeatureLayerVisible,
  useEditorLayersStore,
} from "@/stores/editor-layers";
import { useEditorModeStore } from "@/stores/editor-mode";
import { useEditorWorkspaceStore } from "@/stores/editor-workspace";
import { useEditorSelectionStore } from "@/stores/editor-selection";
import { useEditorToolStore } from "@/stores/editor-tool";
import { clampMarkerSizeForSymbol, getFeatureMarkerSize } from "./feature-style";
import { getCachedMarkerHitArea, loadMarkerHitArea } from "./custom-marker-hit-area";
import { usePointFeatureHandlePosition } from "./use-point-feature-handle-position";
import { getLeafletEventZoom } from "./leaflet-feature-zoom";
import { getNatoMissionBounds, getNatoMissionGeometry } from "./nato-marker-symbols";
import {
  getFeatureMarkerRotation,
  getFeatureMarkerSymbol,
  isRotatableMarkerFeature,
} from "./marker-symbol";

const HANDLE_SIZE = 20;
const HANDLE_STEM = 24;
const HANDLE_GAP = 5;
const SAFE_PADDING = 32;
const SELECTION_RING_OFFSET = 3.5;
const RESIZE_CORNERS = [["left", "top"], ["right", "top"], ["right", "bottom"], ["left", "bottom"]] as const;
const FULL_BOUNDS = { left: 0, top: 0, right: 1, bottom: 1 };
const OVERLAY_PADDING = SAFE_PADDING + HANDLE_STEM + HANDLE_SIZE;

function markerLength(factor: number, offset = 0) {
  return `calc(var(--dromap-handle-marker-size) * ${factor} + ${offset}px)`;
}

function getHandleMarkerSize(marker: DroMapFeature, zoom: number, referenceZoom: number) {
  return getFeatureMarkerSize(scaleFeatureForVisualZoom(marker, zoom, referenceZoom, { scaleText: false }));
}

type MarkerPointFeature = DroMapFeature & {
  geometry: { type: "Point"; coordinates: [number, number] };
};

function isMarkerPointFeature(
  feature: DroMapFeature | undefined,
): feature is MarkerPointFeature {
  return feature?.properties.type === "marker" && feature.geometry.type === "Point";
}

function usesCornerHandles(symbol: ReturnType<typeof getFeatureMarkerSymbol>) {
  return symbol.type === "custom-image" ||
    (symbol.type === "builtin" && Boolean(getNatoMarkerDefaultColor(symbol.id)));
}

function normalizeRotation(value: number) {
  let rotation = Number.isFinite(value) ? value : 0;
  while (rotation > 180) rotation -= 360;
  while (rotation < -180) rotation += 360;
  return Math.round(rotation);
}

function suppressNextMapClick() {
  const win = window as Window & { dromapSuppressNextClick?: boolean };
  win.dromapSuppressNextClick = true;
  window.setTimeout(() => {
    win.dromapSuppressNextClick = false;
  }, 350);
}

export function SelectedMarkerRotationHandle({
  featureId,
}: {
  featureId?: string;
} = {}) {
  const { t } = useLanguage();
  const map = useMap();
  const [, setViewportVersion] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [markerBounds, setMarkerBounds] = useState<{
    dataUrl: string;
    area: NonNullable<ReturnType<typeof getCachedMarkerHitArea>>;
  } | null>(null);
  const cleanupDragRef = useRef<(() => void) | null>(null);
  const wasMapDraggingEnabledRef = useRef(false);

  const isExportPanelOpen = useEditorExportStore(
    (state) => state.isExportPanelOpen,
  );
  const currentMode = useEditorModeStore((state) => state.currentMode);
  const activeTool = useEditorToolStore((state) => state.activeTool);
  const workspaceBasemapBaseZoom = useEditorWorkspaceStore(
    (state) => state.workspaceBasemapBaseZoom,
  );
  const storeSelectedFeatureId = useEditorSelectionStore(
    (state) => state.selectedFeatureId,
  );
  const effectiveFeatureId = featureId ?? storeSelectedFeatureId;
  const selectedFeature = useEditorFeaturesStore((state) =>
    state.features.find((feature) => feature.id === effectiveFeatureId),
  );
  const marker = isMarkerPointFeature(selectedFeature) ? selectedFeature : null;
  const symbol = marker ? getFeatureMarkerSymbol(marker) : null;
  const customMarker = useEditorCustomMarkersStore((state) =>
    symbol && symbol.type !== "builtin"
      ? state.customMarkers.find((marker) => marker.id === symbol.id)
      : undefined,
  );
  const updateFeature = useEditorFeaturesStore(
    (state) => state.updateFeature,
  );
  const commitFeaturesHistory = useEditorFeaturesStore(
    (state) => state.commitFeaturesHistory,
  );
  const layers = useEditorLayersStore((state) => state.layers);

  useEffect(() => {
    if (!customMarker) return;
    let active = true;
    void loadMarkerHitArea(customMarker).then((area) => {
      if (active && area) setMarkerBounds({ dataUrl: customMarker.dataUrl, area });
    });
    return () => { active = false; };
  }, [customMarker]);

  useEffect(() => {
    const refresh = () => setViewportVersion((value) => value + 1);
    map.on("zoomend", refresh);
    return () => {
      map.off("zoomend", refresh);
    };
  }, [map]);

  useEffect(() => {
    return () => {
      cleanupDragRef.current?.();
      if (wasMapDraggingEnabledRef.current && !map.dragging.enabled()) {
        map.dragging.enable();
      }
    };
  }, [map]);

  const shouldShow =
    !isExportPanelOpen &&
    currentMode === "edit" &&
    (activeTool === "select" || activeTool === "edit") &&
    marker &&
    isFeatureLayerVisible(marker, layers) &&
    !isFeatureEffectivelyLocked(marker, layers);
  const overlayRef = usePointFeatureHandlePosition(map, shouldShow ? effectiveFeatureId : null, true);

  useLayoutEffect(() => {
    const overlay = overlayRef.current;
    if (!overlay || !marker || !shouldShow) return;
    const syncSize = (event?: L.LeafletEvent) => {
      const zoom = event ? getLeafletEventZoom(map, event) : map.getZoom();
      const size = getHandleMarkerSize(marker, zoom, workspaceBasemapBaseZoom ?? map.getZoom());
      overlay.style.setProperty("--dromap-handle-marker-size", `${size}px`);
    };
    syncSize();
    map.on("zoom zoomanim", syncSize);
    return () => { map.off("zoom zoomanim", syncSize); };
  }, [map, marker, overlayRef, shouldShow, workspaceBasemapBaseZoom]);

  if (!shouldShow || !marker || !symbol) {
    return null;
  }

  const selectedMarker = marker;
  const canRotate = isRotatableMarkerFeature(selectedMarker);
  const hasCornerHandles = usesCornerHandles(symbol);
  const fallbackReferenceZoom =
    typeof workspaceBasemapBaseZoom === "number" &&
    Number.isFinite(workspaceBasemapBaseZoom)
      ? workspaceBasemapBaseZoom
      : map.getZoom();
  const markerSize = getHandleMarkerSize(selectedMarker, map.getZoom(), fallbackReferenceZoom);
  const rotation = getFeatureMarkerRotation(selectedMarker);
  const missionHandles = symbol?.type === "builtin"
    ? getNatoMissionGeometry(symbol.id, selectedMarker.properties.style)?.handles ?? []
    : [];
  const missionId = symbol?.type === "builtin" && isNatoMissionSymbol(symbol.id) ? symbol.id : null;
  const area = missionId
    ? getNatoMissionBounds(missionId, selectedMarker.properties.style)
    : (customMarker && (getCachedMarkerHitArea(customMarker) ??
      (markerBounds?.dataUrl === customMarker.dataUrl ? markerBounds.area : null))) ?? FULL_BOUNDS;
  const resizeGap = symbol?.type === "builtin" ? 6 : 3;
  // Keep the 16 px corner targets clear of the 20 px mission targets at the extended tips.
  const horizontalResizeGap = missionHandles.some(({ dimension }) => dimension === "natoMissionSpacing") ? 26 : resizeGap;
  const resizeHandles = hasCornerHandles
    ? RESIZE_CORNERS.map(([horizontal, vertical]) => ({
        xFactor: area[horizontal] - 0.5,
        yFactor: area[vertical] - 0.5,
        xOffset: horizontal === "left" ? -horizontalResizeGap : horizontalResizeGap,
        yOffset: vertical === "top" ? -resizeGap : resizeGap,
      }))
    : [{ xFactor: 0.5, yFactor: 0, xOffset: SELECTION_RING_OFFSET, yOffset: 0 }];
  const handleOffset = OVERLAY_PADDING - HANDLE_GAP - HANDLE_STEM;

  const updateRotation = (
    event: PointerEvent | React.PointerEvent<HTMLButtonElement>,
  ) => {
    const latest = useEditorFeaturesStore
      .getState()
      .features.find((feature) => feature.id === selectedMarker.id);
    if (
      !isMarkerPointFeature(latest) ||
      !isRotatableMarkerFeature(latest) ||
      isFeatureEffectivelyLocked(
        latest,
        useEditorLayersStore.getState().layers,
      )
    ) {
      return;
    }

    const [latestLng, latestLat] = latest.geometry.coordinates;
    const latestCenter = map.latLngToContainerPoint([latestLat, latestLng]);
    const rect = map.getContainer().getBoundingClientRect();
    const pointerX = event.clientX - rect.left;
    const pointerY = event.clientY - rect.top;
    const dx = pointerX - latestCenter.x;
    const dy = pointerY - latestCenter.y;
    if (Math.hypot(dx, dy) < 8) return;

    const markerRotation = normalizeRotation(
      (Math.atan2(dx, -dy) * 180) / Math.PI,
    );
    updateFeature(latest.id, {
      ...latest,
      properties: {
        ...latest.properties,
        style: {
          ...latest.properties.style,
          markerRotation,
        },
      },
    });
  };

  const startDrag = (
    event: React.PointerEvent<HTMLButtonElement>,
    update: (pointer: PointerEvent) => void,
    dragKind: "rotation" | "resize",
  ) => {
    if (event.button !== 0 || !event.isPrimary) return;
    event.preventDefault();
    event.stopPropagation();
    suppressNextMapClick();
    cleanupDragRef.current?.();
    commitFeaturesHistory();
    setIsDragging(dragKind === "rotation");
    wasMapDraggingEnabledRef.current = map.dragging.enabled();
    if (wasMapDraggingEnabledRef.current) map.dragging.disable();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    if (dragKind === "rotation") update(event.nativeEvent);

    const pointerId = event.pointerId;
    const onMove = (pointerEvent: PointerEvent) => {
      if (pointerEvent.pointerId !== pointerId) return;
      pointerEvent.preventDefault();
      pointerEvent.stopPropagation();
      update(pointerEvent);
    };
    const stop = (pointerEvent?: PointerEvent) => {
      if (pointerEvent && pointerEvent.pointerId !== pointerId) return;
      pointerEvent?.preventDefault();
      pointerEvent?.stopPropagation();
      suppressNextMapClick();
      document.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerup", stop);
      document.removeEventListener("pointercancel", stop);
      if (wasMapDraggingEnabledRef.current && !map.dragging.enabled()) {
        map.dragging.enable();
      }
      wasMapDraggingEnabledRef.current = false;
      cleanupDragRef.current = null;
      setIsDragging(false);
    };
    cleanupDragRef.current = () => {
      document.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerup", stop);
      document.removeEventListener("pointercancel", stop);
    };
    document.addEventListener("pointermove", onMove, { passive: false });
    document.addEventListener("pointerup", stop, { passive: false });
    document.addEventListener("pointercancel", stop, { passive: false });
  };

  function startResize(
    event: React.PointerEvent<HTMLButtonElement>,
    x: number,
    y: number,
  ) {
    const angle = Math.atan2(y, x) + rotation * Math.PI / 180;
    const axisX = Math.cos(angle);
    const axisY = Math.sin(angle);
    const resizeRadius = !hasCornerHandles ? markerSize / 2
      : missionId ? Math.hypot(x, y)
      : symbol?.type === "builtin" ? markerSize / Math.SQRT2
      : Math.hypot(x, y);
    const container = map.getContainer();
    const viewportScale = container.getBoundingClientRect().width / container.clientWidth;
    if (!Number.isFinite(viewportScale) || viewportScale <= 0) return;
    const { clientX, clientY } = event;
    const initialSize = getFeatureMarkerSize(selectedMarker);
    const sizeStep = symbol?.type === "custom-image" ? null : hasCornerHandles ? 0.5 : 1;

    startDrag(event, (pointer) => {
      const screenDelta = (pointer.clientX - clientX) * axisX + (pointer.clientY - clientY) * axisY;
      const size = initialSize * (1 + screenDelta / (viewportScale * resizeRadius));
      resizeMarker(sizeStep === null ? size : Math.round(size / sizeStep) * sizeStep);
    }, "resize");
  }

  function resizeMarker(size: number, recordHistory = false) {
    const latest = useEditorFeaturesStore.getState().features.find((feature) => feature.id === effectiveFeatureId);
    if (!isMarkerPointFeature(latest) ||
        isFeatureEffectivelyLocked(latest, useEditorLayersStore.getState().layers)) return;
    const markerSize = clampMarkerSizeForSymbol(size, latest.properties.symbol);
    if (markerSize === getFeatureMarkerSize(latest)) return;
    if (recordHistory) commitFeaturesHistory();
    updateFeature(latest.id, {
      ...latest,
      properties: { ...latest.properties, style: { ...latest.properties.style, markerSize } },
    });
  }

  function setMissionDimension(dimension: NatoMissionDimension, value: number, recordHistory = false) {
    const latest = useEditorFeaturesStore.getState().features.find((feature) => feature.id === selectedMarker.id);
    if (!latest || getFeatureMarkerSymbol(latest).id !== symbol?.id ||
        isFeatureEffectivelyLocked(latest, useEditorLayersStore.getState().layers)) return;
    const next = clampNatoMissionDimension(dimension, value);
    if (next === (latest.properties.style?.[dimension] ?? 0)) return;
    if (recordHistory) commitFeaturesHistory();
    updateFeature(latest.id, {
      ...latest,
      properties: { ...latest.properties, style: { ...latest.properties.style, [dimension]: next } },
    });
  }

  function startMissionResize(event: React.PointerEvent<HTMLButtonElement>, dimension: NatoMissionDimension, direction: number, slope: number) {
    const { clientX, clientY } = event;
    const angle = rotation * Math.PI / 180;
    const axisX = direction * Math.cos(angle) - slope * Math.sin(angle);
    const axisY = direction * Math.sin(angle) + slope * Math.cos(angle);
    const container = map.getContainer();
    const viewportScale = container.getBoundingClientRect().width / container.clientWidth;
    if (!Number.isFinite(viewportScale) || viewportScale <= 0) return;
    const initial = selectedMarker.properties.style?.[dimension] ?? 0;
    startDrag(event, (pointer) => {
      const localDelta = (pointer.clientX - clientX) * axisX + (pointer.clientY - clientY) * axisY;
      setMissionDimension(dimension, initial + localDelta * 24 / (markerSize * viewportScale * (1 + slope * slope)));
    }, "resize");
  }

  return createPortal(
    <div
      ref={overlayRef}
      className="dromap-marker-handles"
      style={{
        position: "absolute",
        width: markerLength(1, OVERLAY_PADDING * 2),
        height: markerLength(1, OVERLAY_PADDING * 2),
        zIndex: 10000,
        pointerEvents: "none",
        transform: `translate(-50%, -50%) rotate(${rotation}deg)`,
        transformOrigin: "center center",
        userSelect: "none",
      }}
    >
      {missionId && (
        <span
          aria-hidden="true"
          className="absolute rounded-xs border border-dashed border-blue-600"
          style={{
            left: markerLength(area.left, OVERLAY_PADDING - horizontalResizeGap),
            top: markerLength(area.top, OVERLAY_PADDING - resizeGap),
            width: markerLength(area.right - area.left, 2 * horizontalResizeGap),
            height: markerLength(area.bottom - area.top, 2 * resizeGap),
          }}
        />
      )}
      {canRotate ? (
        <>
          <span
            aria-hidden="true"
            style={{
              position: "absolute",
              left: markerLength(0.5, OVERLAY_PADDING - 1),
              top: markerLength(area.top, handleOffset),
              width: "2px",
              height: `${HANDLE_STEM}px`,
              borderRadius: "999px",
              background: "#2563eb",
              boxShadow: "0 1px 3px rgba(15,23,42,0.30)",
            }}
          />
          <button
            type="button"
            title={t("Tourner le marqueur")}
            aria-label={t("Tourner le marqueur")}
            onPointerDown={(event) => startDrag(event, updateRotation, "rotation")}
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              suppressNextMapClick();
            }}
            style={{
              position: "absolute",
              left: markerLength(0.5, OVERLAY_PADDING - HANDLE_SIZE / 2),
              top: markerLength(area.top, handleOffset - HANDLE_SIZE / 2),
              display: "flex",
              width: `${HANDLE_SIZE}px`,
              height: `${HANDLE_SIZE}px`,
              alignItems: "center",
              justifyContent: "center",
              border: "2px solid #ffffff",
              borderRadius: "999px",
              background: "#2563eb",
              color: "#ffffff",
              cursor: isDragging ? "grabbing" : "grab",
              boxShadow: "0 3px 9px rgba(15,23,42,0.32)",
              pointerEvents: "auto",
              touchAction: "none",
              userSelect: "none",
            }}
          >
            <svg
              viewBox="0 0 24 24"
              width="12"
              height="12"
              fill="none"
              style={{ transform: `rotate(${-rotation}deg)` }}
            >
              <path
                d="M20 12A8 8 0 1 1 17.66 6.34"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d="M20 4V10H14"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        </>
      ) : null}
      {missionHandles.map(({ dimension, x, y, direction, slope = 0 }) => {
        const adjustsSpacing = dimension === "natoMissionSpacing";
        const label = adjustsSpacing ? "Ajuster l’écartement des deux Z"
          : dimension === "natoMissionRadius" ? "Agrandir le cercle" : "Allonger la mission";
        const handleAngle = rotation + Math.atan2(slope, direction) * 180 / Math.PI;
        const cursor = ["ew-resize", "nwse-resize", "ns-resize", "nesw-resize"][((Math.round(handleAngle / 45) % 4) + 4) % 4];
        return (
          <button
            key={`${dimension}-${direction}`}
            type="button"
            title={label}
            aria-label={label}
            onPointerDown={(event) => startMissionResize(event, dimension, direction, slope)}
            onClick={(event) => { event.stopPropagation(); suppressNextMapClick(); }}
            onKeyDown={(event) => {
              const step = event.key === "ArrowUp" || event.key === "ArrowRight" ? 1
                : event.key === "ArrowDown" || event.key === "ArrowLeft" ? -1 : 0;
              if (!step) return;
              event.preventDefault();
              event.stopPropagation();
              setMissionDimension(dimension, (selectedMarker.properties.style?.[dimension] ?? 0) + step * (event.shiftKey ? 5 : 1), true);
            }}
            className="pointer-events-auto absolute grid h-5 w-5 touch-none place-items-center rounded-sm"
            style={{
              left: markerLength(x / 24, OVERLAY_PADDING + direction * 5),
              top: markerLength(y / 24, OVERLAY_PADDING + slope * 5),
              transform: "translate(-50%, -50%)",
              cursor,
            }}
          >
            <span aria-hidden="true" className={`h-3 w-3 rotate-45 rounded-xs border-2 border-white shadow ${adjustsSpacing ? "bg-violet-700" : "bg-teal-700"}`} />
          </button>
        );
      })}
      {resizeHandles.map(({ xFactor, yFactor, xOffset, yOffset }, index) => {
        const x = markerSize * xFactor + xOffset;
        const y = markerSize * yFactor + yOffset;
        const angle = Math.atan2(y, x) * 180 / Math.PI + rotation;
        const cursor = ["ew-resize", "nwse-resize", "ns-resize", "nesw-resize"][((Math.round(angle / 45) % 4) + 4) % 4];
        return (
          <button
            key={index}
            type="button"
            title={t("Redimensionner le marqueur")}
            aria-label={t("Redimensionner le marqueur")}
            onPointerDown={(event) => startResize(event, x, y)}
            onClick={(event) => { event.stopPropagation(); suppressNextMapClick(); }}
            onKeyDown={(event) => {
              const direction = event.key === "ArrowUp" || event.key === "ArrowRight" ? 1
                : event.key === "ArrowDown" || event.key === "ArrowLeft" ? -1 : 0;
              if (!direction) return;
              event.preventDefault();
              event.stopPropagation();
              resizeMarker(getFeatureMarkerSize(selectedMarker) + direction * (event.shiftKey ? 5 : 1), true);
            }}
            className={`pointer-events-auto absolute grid touch-none place-items-center rounded-sm ${hasCornerHandles ? "h-4 w-4" : "h-5 w-5"}`}
            style={{ left: markerLength(0.5 + xFactor, OVERLAY_PADDING + xOffset), top: markerLength(0.5 + yFactor, OVERLAY_PADDING + yOffset), transform: "translate(-50%, -50%)", cursor }}
          >
            <span
              aria-hidden="true"
              className={hasCornerHandles
                ? "h-2.5 w-2.5 rounded-xs border border-blue-600 bg-white shadow"
                : "h-3.5 w-3.5 rounded-full border-2 border-white bg-blue-600 shadow-md"}
            />
          </button>
        );
      })}
    </div>,
    map.getContainer(),
  );
}
