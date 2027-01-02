"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import L from "leaflet";
import { isExportPreviewRetiring } from "./export-preview-disposal";
import { getVisualZoomScale } from "@/lib/dromap/feature-visual-scale";
import { useMap } from "react-leaflet";

import {
  getGeoJsonLayerLoadedDisplayData,
  getRenderableGeoJsonLayers,
  type DromapGeoJsonLayer,
  useEditorGeoJsonLayersStore,
} from "@/stores/editor-geojson-layers";
import { useEditorExportStore } from "@/stores/editor-export";
import { useEditorWorkspaceStore } from "@/stores/editor-workspace";
import type { WorkspaceBounds } from "@/lib/dromap/workspace-bounds";
import {
  applyLeafletGeoJsonLayerStyle,
  createFullLeafletGeoJsonLayer,
  ensureGeoJsonPane,
  getWorkspaceLoadingKey,
  removeGeoJsonPane,
} from "./geojson-leaflet-rendering";

const CANVAS_FEATURE_THRESHOLD = 1000;
const FEATURE_BATCH_SIZE = 128;
const FEATURE_FRAME_BUDGET = 7;

type RenderedGeoJsonLayerEntry = {
  sourceLayer: DromapGeoJsonLayer;
  leafletLayer: L.GeoJSON;
  renderer?: L.Canvas;
  paneName: string;
  loadingKey: string;
  graphicScale: number;
  pointScale: number;
  frame: number | null;
};

function removeRenderedLayer(map: L.Map, entry: RenderedGeoJsonLayerEntry) {
  if (entry.frame !== null) window.cancelAnimationFrame(entry.frame);
  entry.leafletLayer.removeFrom(map);
}

/**
 * Dessine toutes les entités chargées dans la zone de travail, à l'échelle
 * de l'aperçu. Les fichiers exportés sont générés séparément.
 */
export function FullGeoJsonLayersRenderer({ graphicScale = 1, source, editorZoom }: {
  graphicScale?: number;
  editorZoom?: number | null;
  source?: { layers: DromapGeoJsonLayer[]; workspaceBounds: WorkspaceBounds | null };
}) {
  const map = useMap();
  const [zoom, setZoom] = useState(() => map.getZoom());
  useEffect(() => {
    const updateZoom = () => setZoom(map.getZoom());
    map.on("zoomend", updateZoom);
    updateZoom();
    return () => { map.off("zoomend", updateZoom); };
  }, [map]);
  const pointScale = editorZoom == null ? graphicScale : getVisualZoomScale(zoom, editorZoom);
  const layers = useEditorGeoJsonLayersStore((state) => source?.layers ?? state.geoJsonLayers);
  const workspaceBounds = useEditorWorkspaceStore((state) => source ? source.workspaceBounds : state.workspaceBounds);
  const renderedLayersRef = useRef<Map<string, RenderedGeoJsonLayerEntry>>(new Map());

  useEffect(() => {
    if (isExportPreviewRetiring(map)) return;
    const renderedLayers = renderedLayersRef.current;
    const renderableLayers = getRenderableGeoJsonLayers(layers)
      .map((layer) => ({
        layer,
        features: getGeoJsonLayerLoadedDisplayData(layer, workspaceBounds).features,
      }))
      .filter(({ features }) => features.length > 0);
    const loadingKey = getWorkspaceLoadingKey(workspaceBounds);
    const renderableLayerIds = new Set(renderableLayers.map(({ layer }) => layer.id));

    for (const [layerId, entry] of renderedLayers) {
      if (!renderableLayerIds.has(layerId)) {
        removeRenderedLayer(map, entry);
        removeGeoJsonPane(map, entry.paneName, entry.renderer);
        renderedLayers.delete(layerId);
      }
    }

    renderableLayers.forEach(({ layer, features }, index) => {
      const readOnlyLayer = layer.locked ? layer : { ...layer, locked: true };
      const paneName = ensureGeoJsonPane(map, readOnlyLayer, index);
      const previousEntry = renderedLayers.get(layer.id);
      const useCanvas = L.Browser.canvas && features.length >= CANVAS_FEATURE_THRESHOLD;
      const canReuseLayer =
        previousEntry &&
        previousEntry.sourceLayer.data === layer.data &&
        previousEntry.sourceLayer.precisionMode === layer.precisionMode &&
        previousEntry.loadingKey === loadingKey &&
        previousEntry.graphicScale === graphicScale &&
        previousEntry.pointScale === pointScale &&
        Boolean(previousEntry.renderer) === useCanvas;

      if (canReuseLayer && previousEntry.sourceLayer === layer) return;
      if (canReuseLayer && previousEntry.frame === null) {
        applyLeafletGeoJsonLayerStyle(previousEntry.leafletLayer, readOnlyLayer, paneName, graphicScale, previousEntry.renderer, pointScale);
        previousEntry.sourceLayer = layer;
        return;
      }

      if (previousEntry) removeRenderedLayer(map, previousEntry);

      const renderer = useCanvas
        ? previousEntry?.renderer ?? L.canvas({ pane: paneName, padding: 0 })
        : undefined;
      if (previousEntry?.renderer && !renderer) map.removeLayer(previousEntry.renderer);

      const leafletLayer = createFullLeafletGeoJsonLayer(
        readOnlyLayer,
        paneName,
        workspaceBounds,
        graphicScale,
        { renderer, deferData: Boolean(renderer), pointScale },
      );
      leafletLayer.addTo(map);
      const entry: RenderedGeoJsonLayerEntry = {
        sourceLayer: layer,
        leafletLayer,
        renderer,
        paneName,
        loadingKey,
        graphicScale,
        pointScale,
        frame: null,
      };
      renderedLayers.set(layer.id, entry);

      if (renderer) {
        let offset = 0;
        const appendFeatures = () => {
          if (isExportPreviewRetiring(map)) return;
          if (!useEditorExportStore.getState().isExportPanelOpen) {
            entry.frame = window.requestAnimationFrame(appendFeatures);
            return;
          }
          const deadline = performance.now() + FEATURE_FRAME_BUDGET;
          do {
            const batch = features.slice(offset, offset + FEATURE_BATCH_SIZE);
            leafletLayer.addData({
              type: "FeatureCollection",
              features: batch as GeoJSON.Feature[],
            } as GeoJSON.FeatureCollection);
            offset += batch.length;
          } while (offset < features.length && performance.now() < deadline);

          entry.frame = offset < features.length ? window.requestAnimationFrame(appendFeatures) : null;
        };
        // Le fond et les commandes peuvent s'afficher pendant le montage du calque.
        entry.frame = window.requestAnimationFrame(appendFeatures);
      }
    });
  }, [graphicScale, layers, map, pointScale, workspaceBounds]);

  useLayoutEffect(() => {
    const renderedLayers = renderedLayersRef.current;
    return () => {
      // Détacher les canvas avant que MapContainer ne retire les entités.
      // Leaflet n'a ainsi plus de redessin à programmer pour chaque tracé.
      for (const { renderer } of renderedLayers.values()) {
        if (renderer) map.removeLayer(renderer);
      }
    };
  }, [map]);

  useEffect(() => {
    const renderedLayers = renderedLayersRef.current;
    return () => {
      for (const entry of renderedLayers.values()) {
        removeRenderedLayer(map, entry);
        removeGeoJsonPane(map, entry.paneName, entry.renderer);
      }
      renderedLayers.clear();
    };
  }, [map]);

  return null;
}
