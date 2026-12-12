"use client";

import { useId, useLayoutEffect, useMemo, useRef } from "react";
import type L from "leaflet";
import { createPortal } from "react-dom";
import { useMap } from "react-leaflet";

import { isFullWorldWorkspaceBounds, type WorkspaceBounds } from "@/lib/dromap/workspace-bounds";
import { useEditorModeStore } from "@/stores/editor-mode";
import { useEditorWorkspaceStore } from "@/stores/editor-workspace";

type LatLngPoint = {
  lat: number;
  lng: number;
};

type WorkspaceBoundsNumbers = {
  south: number;
  west: number;
  north: number;
  east: number;
};

function getWorkspaceBoundsNumbers(bounds: unknown): WorkspaceBoundsNumbers | null {
  if (!bounds) return null;

  const maybeLeafletBounds = bounds as {
    getSouth?: () => number;
    getWest?: () => number;
    getNorth?: () => number;
    getEast?: () => number;
  };

  if (
    typeof maybeLeafletBounds.getSouth === "function" &&
    typeof maybeLeafletBounds.getWest === "function" &&
    typeof maybeLeafletBounds.getNorth === "function" &&
    typeof maybeLeafletBounds.getEast === "function"
  ) {
    return {
      south: maybeLeafletBounds.getSouth(),
      west: maybeLeafletBounds.getWest(),
      north: maybeLeafletBounds.getNorth(),
      east: maybeLeafletBounds.getEast(),
    };
  }

  const raw = bounds as {
    south?: number;
    west?: number;
    north?: number;
    east?: number;
    sw?: LatLngPoint;
    ne?: LatLngPoint;
    southWest?: LatLngPoint;
    northEast?: LatLngPoint;
    _southWest?: LatLngPoint;
    _northEast?: LatLngPoint;
  };

  if (
    typeof raw.south === "number" &&
    typeof raw.west === "number" &&
    typeof raw.north === "number" &&
    typeof raw.east === "number"
  ) {
    return {
      south: raw.south,
      west: raw.west,
      north: raw.north,
      east: raw.east,
    };
  }

  const sw = raw.sw ?? raw.southWest ?? raw._southWest;
  const ne = raw.ne ?? raw.northEast ?? raw._northEast;

  if (
    sw &&
    ne &&
    typeof sw.lat === "number" &&
    typeof sw.lng === "number" &&
    typeof ne.lat === "number" &&
    typeof ne.lng === "number"
  ) {
    return {
      south: sw.lat,
      west: sw.lng,
      north: ne.lat,
      east: ne.lng,
    };
  }

  console.warn("WorkspaceMaskLayer: format de workspaceBounds non reconnu", bounds);
  return null;
}


export function WorkspaceMaskLayer({ fixedBounds }: { fixedBounds?: WorkspaceBounds } = {}) {
  const map = useMap();
  const maskId = useId();
  const openingRef = useRef<SVGRectElement>(null);
  const currentMode = useEditorModeStore((state) => fixedBounds ? "edit" : state.currentMode);
  const workspaceBounds = useEditorWorkspaceStore((state) => fixedBounds ?? state.workspaceBounds);
  const bounds = useMemo(() => getWorkspaceBoundsNumbers(workspaceBounds), [workspaceBounds]);

  useLayoutEffect(() => {
    const opening = openingRef.current;
    if (currentMode !== "edit" || !bounds || !opening) return;

    const northWest: L.LatLngTuple = [bounds.north, bounds.west];
    const southEast: L.LatLngTuple = [bounds.south, bounds.east];
    const mapPane = map.getPane("mapPane");

    const updateMask = (event?: L.LeafletEvent) => {
      const zoomAnimation = event?.type === "zoomanim" ? (event as L.ZoomAnimEvent) : null;
      const zoom = zoomAnimation?.zoom ?? map.getZoom();
      const paneOffset = map.layerPointToContainerPoint([0, 0]);
      const origin = zoomAnimation
        ? map.project(zoomAnimation.center, zoom)
            .subtract(map.getSize().divideBy(2)).add(paneOffset).round()
        : map.getPixelOrigin();
      const topLeft = map.project(northWest, zoom).subtract(origin).add(paneOffset);
      const bottomRight = map.project(southEast, zoom).subtract(origin).add(paneOffset);
      const size = bottomRight.subtract(topLeft);

      // Match Leaflet's native animation and update directly during drag/pinch/wheel.
      opening.style.transition = mapPane?.classList.contains("leaflet-zoom-anim")
        ? "transform 250ms cubic-bezier(0,0,0.25,1)"
        : "none";
      opening.style.transform = `translate(${topLeft.x}px, ${topLeft.y}px) scale(${Math.max(0, size.x)}, ${Math.max(0, size.y)})`;
    };

    // Leaflet emits move for each drag/continuous zoom frame.
    const events = "move resize viewreset zoomanim";
    updateMask();
    map.on(events, updateMask);
    return () => {
      map.off(events, updateMask);
    };
  }, [bounds, currentMode, map]);

  if (currentMode !== "edit" || !bounds) return null;
  const fullWorld = isFullWorldWorkspaceBounds(workspaceBounds);

  return createPortal(
    <svg
      aria-hidden="true"
      data-dromap-workspace-mask
      width="100%"
      height="100%"
      style={{ position: "absolute", inset: 0, pointerEvents: "none", zIndex: 700 }}
    >
      <mask id={maskId} x="0" y="0" width="100%" height="100%" maskUnits="userSpaceOnUse">
        <rect width="100%" height="100%" fill="white" />
        <rect ref={openingRef} width="1" height="1" fill="black" style={{ transformOrigin: "0 0" }} />
      </mask>
      <rect
        width="100%"
        height="100%"
        fill={fullWorld ? "#d1d5db" : "#000"}
        fillOpacity={fullWorld ? 1 : 0.75}
        mask={`url(#${maskId})`}
      />
    </svg>,
    map.getContainer(),
  );
}
