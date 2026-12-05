"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useMap } from "react-leaflet";

import type { DroMapFeature } from "@/lib/dromap/feature";
import { scaleFeatureForVisualZoom } from "@/lib/dromap/feature-visual-scale";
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
import {
  getFeatureMarkerRotation,
  getFeatureMarkerSymbol,
  isRotatableCustomMarkerFeature,
} from "./marker-symbol";

const HANDLE_SIZE = 20;
const HANDLE_STEM = 24;
const HANDLE_GAP = 5;
const SAFE_PADDING = 32;
const RESIZE_CORNERS = [["left", "top"], ["right", "top"], ["right", "bottom"], ["left", "bottom"]] as const;
const FULL_BOUNDS = { left: 0, top: 0, right: 1, bottom: 1 };

type MarkerPointFeature = DroMapFeature & {
  geometry: { type: "Point"; coordinates: [number, number] };
};

function isRotatableMarkerPointFeature(
  feature: DroMapFeature | undefined,
): feature is MarkerPointFeature {
  return Boolean(
    feature?.properties.type === "marker" &&
    feature.geometry.type === "Point" &&
    isRotatableCustomMarkerFeature(feature),
  );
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
  const symbol = selectedFeature ? getFeatureMarkerSymbol(selectedFeature) : null;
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
    map.on("zoom move zoomend moveend resize", refresh);
    return () => {
      map.off("zoom move zoomend moveend resize", refresh);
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
    isRotatableMarkerPointFeature(selectedFeature) &&
    isFeatureLayerVisible(selectedFeature, layers) &&
    !isFeatureEffectivelyLocked(selectedFeature, layers);
  const overlayRef = usePointFeatureHandlePosition(map, shouldShow ? effectiveFeatureId : null);

  if (!shouldShow || !isRotatableMarkerPointFeature(selectedFeature)) {
    return null;
  }

  const fallbackReferenceZoom =
    typeof workspaceBasemapBaseZoom === "number" &&
    Number.isFinite(workspaceBasemapBaseZoom)
      ? workspaceBasemapBaseZoom
      : map.getZoom();
  const markerSize = getFeatureMarkerSize(scaleFeatureForVisualZoom(
    selectedFeature, map.getZoom(), fallbackReferenceZoom, { scaleText: false },
  ));
  const rotation = getFeatureMarkerRotation(selectedFeature);
  const overlaySize =
    markerSize + (SAFE_PADDING + HANDLE_STEM + HANDLE_SIZE) * 2;
  const overlayCenter = overlaySize / 2;
  const area = (customMarker && (getCachedMarkerHitArea(customMarker) ??
    (markerBounds?.dataUrl === customMarker.dataUrl ? markerBounds.area : null))) ?? FULL_BOUNDS;
  const markerTop = overlayCenter + markerSize * (area.top - 0.5);
  const stemBottom = markerTop - HANDLE_GAP;
  const handleY = stemBottom - HANDLE_STEM;

  const updateRotation = (
    event: PointerEvent | React.PointerEvent<HTMLButtonElement>,
  ) => {
    const latest = useEditorFeaturesStore
      .getState()
      .features.find((feature) => feature.id === selectedFeature.id);
    if (
      !isRotatableMarkerPointFeature(latest) ||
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

  function startResize(event: React.PointerEvent<HTMLButtonElement>) {
    if (!selectedFeature || !isRotatableMarkerPointFeature(selectedFeature)) return;
    const [lng, lat] = selectedFeature.geometry.coordinates;
    const center = map.latLngToContainerPoint([lat, lng]);
    const container = map.getContainer().getBoundingClientRect();
    const handle = event.currentTarget.getBoundingClientRect();
    const dx = handle.left + handle.width / 2 - container.left - center.x;
    const dy = handle.top + handle.height / 2 - container.top - center.y;
    const squaredDistance = dx * dx + dy * dy;
    if (squaredDistance < 1) return;
    const { clientX, clientY } = event;
    const initialSize = getFeatureMarkerSize(selectedFeature);

    startDrag(event, (pointer) => {
      const change = ((pointer.clientX - clientX) * dx + (pointer.clientY - clientY) * dy) / squaredDistance;
      resizeMarker(initialSize * (1 + change));
    }, "resize");
  }

  function resizeMarker(size: number, recordHistory = false) {
    const latest = useEditorFeaturesStore.getState().features.find((feature) => feature.id === effectiveFeatureId);
    if (!latest || getFeatureMarkerSymbol(latest).type !== "custom-image" ||
        isFeatureEffectivelyLocked(latest, useEditorLayersStore.getState().layers)) return;
    const markerSize = clampMarkerSizeForSymbol(size, latest.properties.symbol);
    if (markerSize === getFeatureMarkerSize(latest)) return;
    if (recordHistory) commitFeaturesHistory();
    updateFeature(latest.id, {
      ...latest,
      properties: { ...latest.properties, style: { ...latest.properties.style, markerSize } },
    });
  }

  return createPortal(
    <div
      ref={overlayRef}
      style={{
        position: "absolute",
        width: `${overlaySize}px`,
        height: `${overlaySize}px`,
        zIndex: 10000,
        pointerEvents: "none",
        transform: `translate(-50%, -50%) rotate(${rotation}deg)`,
        transformOrigin: "center center",
        userSelect: "none",
      }}
    >
      <span
        aria-hidden="true"
        style={{
          position: "absolute",
          left: `${overlayCenter - 1}px`,
          top: `${handleY}px`,
          width: "2px",
          height: `${HANDLE_STEM}px`,
          borderRadius: "999px",
          background: "#2563eb",
          boxShadow: "0 1px 3px rgba(15,23,42,0.30)",
        }}
      />
      <button
        type="button"
        title="Tourner le marqueur"
        aria-label="Tourner le marqueur"
        onPointerDown={(event) => startDrag(event, updateRotation, "rotation")}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          suppressNextMapClick();
        }}
        style={{
          position: "absolute",
          left: `${overlayCenter - HANDLE_SIZE / 2}px`,
          top: `${handleY - HANDLE_SIZE / 2}px`,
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
      {symbol?.type === "custom-image" && RESIZE_CORNERS.map(([horizontal, vertical], index) => {
        const x = markerSize * (area[horizontal] - 0.5) + (horizontal === "left" ? -3 : 3);
        const y = markerSize * (area[vertical] - 0.5) + (vertical === "top" ? -3 : 3);
        const angle = Math.atan2(y, x) * 180 / Math.PI + rotation;
        const cursor = ["ew-resize", "nwse-resize", "ns-resize", "nesw-resize"][((Math.round(angle / 45) % 4) + 4) % 4];
        return (
          <button
            key={index}
            type="button"
            title="Redimensionner le marqueur"
            aria-label="Redimensionner le marqueur"
            onPointerDown={startResize}
            onClick={(event) => { event.stopPropagation(); suppressNextMapClick(); }}
            onKeyDown={(event) => {
              const direction = event.key === "ArrowUp" || event.key === "ArrowRight" ? 1
                : event.key === "ArrowDown" || event.key === "ArrowLeft" ? -1 : 0;
              if (!direction) return;
              event.preventDefault();
              event.stopPropagation();
              resizeMarker(getFeatureMarkerSize(selectedFeature) + direction * (event.shiftKey ? 5 : 1), true);
            }}
            className="pointer-events-auto absolute h-3.5 w-3.5 touch-none rounded-sm border-2 border-blue-600 bg-white shadow"
            style={{ left: overlayCenter + x, top: overlayCenter + y, transform: "translate(-50%, -50%)", cursor }}
          />
        );
      })}
    </div>,
    map.getContainer(),
  );
}
