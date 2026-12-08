"use client";

import { useEffect, useMemo, useState } from "react";
import L from "leaflet";
import { ImageOverlay, Pane, Rectangle, useMap } from "react-leaflet";

import type { DromapBasemapConfig } from "@/lib/dromap/basemap";
import {
  DROMAP_FULL_WORLD_WORKSPACE_BOUNDS,
  toLatLngBounds,
} from "@/lib/dromap/workspace-bounds";
import { useEditorWorldSnapshotStore } from "@/stores/editor-world-snapshot";
import { useEditorWorkspaceStore } from "@/stores/editor-workspace";
import { BASEMAP_SYMBOLS_PANE, getBasemapSymbolsPane } from "./basemap-symbol-panes";

import {
  getWorldBasemapSnapshot,
  type WorldBasemapSnapshot,
} from "./world-basemap-snapshot";

const WORLD_SNAPSHOT_PANE = "dromapWorldBasemapSnapshotPane";
const WORLD_FIT_PADDING: [number, number] = [32, 32];

export function WorldBasemapSnapshotLayer({
  basemap,
  showBasemapLabels,
  stackBasemapSymbols,
}: {
  basemap: DromapBasemapConfig;
  showBasemapLabels: boolean;
  stackBasemapSymbols: boolean;
}) {
  const map = useMap();
  const workspaceBasemapBaseZoom = useEditorWorkspaceStore(
    (state) => state.workspaceBasemapBaseZoom,
  );
  const setWorldSnapshotStatus = useEditorWorldSnapshotStore(
    (state) => state.setWorldSnapshotStatus,
  );
  const [snapshot, setSnapshot] = useState<{
    base: WorldBasemapSnapshot;
    symbols: WorldBasemapSnapshot | null;
  } | null>(null);
  const splitSymbols =
    basemap.kind === "maplibre" && showBasemapLabels && stackBasemapSymbols;
  const basePass =
    basemap.kind === "maplibre" && (!showBasemapLabels || splitSymbols)
      ? "base"
      : "full";
  const [hasError, setHasError] = useState(false);
  const worldBoundsExpression = useMemo(
    () => toLatLngBounds(DROMAP_FULL_WORLD_WORKSPACE_BOUNDS),
    [],
  );

  useEffect(() => {
    if (basemap.kind === "solid") {
      setSnapshot(null);
      setHasError(false);
      setWorldSnapshotStatus({
        basemapId: basemap.id,
        status: "ready",
      });
      return;
    }

    let isCancelled = false;
    const worldBounds = L.latLngBounds(worldBoundsExpression);
    const automaticDetailZoom = map.getBoundsZoom(
      worldBounds,
      false,
      L.point(WORLD_FIT_PADDING[0] * 2, WORLD_FIT_PADDING[1] * 2),
    );
    const detailLeafletZoom =
      typeof workspaceBasemapBaseZoom === "number" &&
      Number.isFinite(workspaceBasemapBaseZoom)
        ? workspaceBasemapBaseZoom
        : automaticDetailZoom;

    setSnapshot(null);
    setHasError(false);
    setWorldSnapshotStatus({
      basemapId: basemap.id,
      status: "loading",
    });

    if (splitSymbols) getBasemapSymbolsPane(map);

    Promise.all([
      getWorldBasemapSnapshot(basemap, detailLeafletZoom, basePass),
      splitSymbols ? getWorldBasemapSnapshot(basemap, detailLeafletZoom, "symbols") : null,
    ])
      .then(([base, symbols]) => {
        if (isCancelled) {
          return;
        }

        setSnapshot({ base, symbols });
        setHasError(false);
        setWorldSnapshotStatus({
          basemapId: basemap.id,
          status: "ready",
        });
      })
      .catch((error) => {
        if (isCancelled) {
          return;
        }

        const errorMessage =
          error instanceof Error
            ? error.message
            : "Impossible de préparer le fond monde.";

        console.error("Fond monde figé impossible à générer :", error);
        setSnapshot(null);
        setHasError(true);
        setWorldSnapshotStatus({
          basemapId: basemap.id,
          status: "error",
          errorMessage,
        });
      });

    return () => {
      isCancelled = true;
    };
  }, [
    basemap,
    basePass,
    map,
    setWorldSnapshotStatus,
    splitSymbols,
    workspaceBasemapBaseZoom,
    worldBoundsExpression,
  ]);

  if (basemap.kind === "solid" || hasError) {
    return null;
  }

  return (
    <>
      <Pane
        name={WORLD_SNAPSHOT_PANE}
        style={{ zIndex: 200, pointerEvents: "none" }}
      >
        <Rectangle
          bounds={worldBoundsExpression}
          pathOptions={{
            stroke: false,
            fill: true,
            fillColor: basemap.exportBackground,
            fillOpacity: 1,
            interactive: false,
          }}
        />

        {snapshot ? (
          <ImageOverlay
            key={snapshot.base.url}
            url={snapshot.base.url}
            bounds={worldBoundsExpression}
            opacity={1}
            interactive={false}
            crossOrigin="anonymous"
            zIndex={200}
          />
        ) : null}
      </Pane>
      {snapshot?.symbols && splitSymbols ? (
        <ImageOverlay
          key={snapshot.symbols.url}
          url={snapshot.symbols.url}
          bounds={worldBoundsExpression}
          interactive={false}
          pane={BASEMAP_SYMBOLS_PANE}
        />
      ) : null}
    </>
  );
}
