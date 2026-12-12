"use client";

import { useEffect, useMemo } from "react";
import L from "leaflet";
import { useMap } from "react-leaflet";

import {
  DEFAULT_BASEMAP_ZONE_COLOR,
  getDromapBasemapConfig,
  getDromapDisplayedBoundaryOverlay,
  isDromapFillableBoundaryLayer,
  supportsDromapBasemapZoneColor,
  type DromapBasemapBoundaryLayer,
  type DromapBasemapBoundaryOverlay,
} from "@/lib/dromap/basemap";
import { useEditorBasemapStore } from "@/stores/editor-basemap";
import { useEditorFeaturesStore } from "@/stores/editor-features";
import { getRenderableFeaturesForLayers, useEditorLayersStore } from "@/stores/editor-layers";
import { useEditorWorkspaceStore } from "@/stores/editor-workspace";
import type { DromapBoundaryLineString } from "@/lib/dromap/basemap-boundaries";
import {
  getDromapBoundaryRenderableLineStrings,
  loadDromapBoundaryFeatureCollection,
  getRenderableBasemapPolygons,
} from "@/lib/dromap/basemap-boundaries";
import { getBasemapZoneColorOverrides } from "./zone-style";

type BasemapBoundariesLayerProps = {
  source?: import("@/lib/dromap/editor-project-persistence").DromapEditorProjectSnapshot;
  boundaryOverlay?: DromapBasemapBoundaryOverlay;
  renderBounds?: L.LatLngBoundsExpression;
};

function getLineStringBounds(lineString: DromapBoundaryLineString) {
  const bounds = L.latLngBounds([]);

  for (const [longitude, latitude] of lineString) {
    if (!Number.isFinite(longitude) || !Number.isFinite(latitude)) {
      continue;
    }

    bounds.extend([latitude, longitude]);
  }

  return bounds.isValid() ? bounds : null;
}

function lineStringIntersectsBounds(
  lineString: DromapBoundaryLineString,
  bounds: L.LatLngBounds,
) {
  const lineBounds = getLineStringBounds(lineString);

  if (!lineBounds) {
    return false;
  }

  return lineBounds.intersects(bounds);
}

function getPaddedRenderBounds(bounds?: L.LatLngBounds) {
  if (!bounds?.isValid()) {
    return undefined;
  }

  const latPadding = Math.max(
    0.25,
    (bounds.getNorth() - bounds.getSouth()) * 0.15,
  );
  const lngPadding = Math.max(
    0.25,
    (bounds.getEast() - bounds.getWest()) * 0.15,
  );

  return L.latLngBounds(
    [bounds.getSouth() - latPadding, bounds.getWest() - lngPadding],
    [bounds.getNorth() + latPadding, bounds.getEast() + lngPadding],
  );
}

function normalizeLeafletBounds(
  bounds?: L.LatLngBoundsExpression,
): L.LatLngBounds | undefined {
  if (!bounds) {
    return undefined;
  }

  if (bounds instanceof L.LatLngBounds) {
    return bounds;
  }

  return L.latLngBounds(bounds as L.LatLngExpression[]);
}

function createLeafletBoundaryLayer(
  layerConfig: DromapBasemapBoundaryLayer,
  featureCollection: Awaited<
    ReturnType<typeof loadDromapBoundaryFeatureCollection>
  >,
  renderBounds?: L.LatLngBounds,
) {
  const paddedRenderBounds = getPaddedRenderBounds(renderBounds);
  const lineStrings = getDromapBoundaryRenderableLineStrings(
    featureCollection,
    layerConfig,
  ).filter((lineString) =>
    paddedRenderBounds
      ? lineStringIntersectsBounds(lineString, paddedRenderBounds)
      : true,
  );

  const lineFeatureCollection = {
    type: "FeatureCollection" as const,
    features: lineStrings.map((lineString) => ({
      type: "Feature" as const,
      properties: {},
      geometry: {
        type: "LineString" as const,
        coordinates: lineString,
      },
    })),
  };

  return L.geoJSON(lineFeatureCollection as Parameters<typeof L.geoJSON>[0], {
    interactive: false,
    bubblingMouseEvents: false,
    style: {
      color: layerConfig.strokeColor,
      opacity: layerConfig.strokeOpacity,
      weight: layerConfig.strokeWeight,
      fill: false,
      lineCap: "round",
      lineJoin: "round",
      dashArray: layerConfig.strokeDashArray,
    },
  });
}

export function BasemapBoundariesLayer({
  boundaryOverlay,
  renderBounds,
  source,
}: BasemapBoundariesLayerProps) {
  const map = useMap();
  const basemapId = useEditorBasemapStore((state) => source?.basemapId ?? state.basemapId);
  const zoneColor = useEditorBasemapStore((state) => source ? source.basemapZoneColor ?? DEFAULT_BASEMAP_ZONE_COLOR : state.basemapZoneColor);
  const showZoneColor = zoneColor !== DEFAULT_BASEMAP_ZONE_COLOR &&
    supportsDromapBasemapZoneColor(getDromapBasemapConfig(basemapId));
  const features = useEditorFeaturesStore((state) => showZoneColor ? source?.features ?? state.features : null);
  const layers = useEditorLayersStore((state) => showZoneColor ? source ? source.layers ?? null : state.layers : null);
  const workspaceBounds = useEditorWorkspaceStore((state) => showZoneColor ? source ? source.workspaceBounds : state.workspaceBounds : null);
  const showCountryNeighborContext = useEditorBasemapStore(
    (state) => source ? source.showCountryNeighborContext !== false : state.showCountryNeighborContext,
  );
  const leafletRenderBounds = useMemo(
    () => normalizeLeafletBounds(renderBounds),
    [renderBounds],
  );
  const displayedBoundaryOverlay = useMemo(
    () =>
      getDromapDisplayedBoundaryOverlay(
        boundaryOverlay,
        showCountryNeighborContext,
      ),
    [boundaryOverlay, showCountryNeighborContext],
  );

  useEffect(() => {
    if (!showZoneColor || !displayedBoundaryOverlay) return;
    const pane = map.getPane("basemapZoneColorPane") ?? map.createPane("basemapZoneColorPane");
    pane.style.zIndex = "390";
    pane.style.pointerEvents = "none";
    let disposed = false;
    const fills = L.layerGroup().addTo(map);
    const bounds = getPaddedRenderBounds(leafletRenderBounds);
    const fillLayers = displayedBoundaryOverlay.layers.filter(isDromapFillableBoundaryLayer);
    void Promise.allSettled(fillLayers.map((layer) => loadDromapBoundaryFeatureCollection(layer.dataUrl)))
      .then((collections) => {
        if (disposed) return;
        const polygons = collections.flatMap((collection, index) => {
          if (collection.status === "rejected") {
            console.warn("Zones du fond non chargées :", collection.reason);
            return [];
          }
          return getRenderableBasemapPolygons(collection.value, fillLayers[index]);
        }).filter(([ring]) => !bounds || lineStringIntersectsBounds(ring, bounds));
        for (const polygon of polygons) {
          L.polygon(polygon.map((ring) => ring.map(([lng, lat]) => L.latLng(lat, lng))), {
            pane: "basemapZoneColorPane", stroke: false, fillColor: zoneColor, fillOpacity: 1, interactive: false,
          }).addTo(fills);
        }
      });
    return () => {
      disposed = true;
      fills.removeFrom(map);
    };
  }, [displayedBoundaryOverlay, leafletRenderBounds, map, showZoneColor, zoneColor]);

  useEffect(() => {
    if (!features || !layers) return;
    const polygons = getBasemapZoneColorOverrides(getRenderableFeaturesForLayers(features, layers, { workspaceBounds }));
    if (!polygons.length) return;
    const pane = map.getPane("basemapZoneColorOverridePane") ?? map.createPane("basemapZoneColorOverridePane");
    pane.style.zIndex = "391";
    pane.style.pointerEvents = "none";
    const overrides = L.featureGroup(polygons.map((polygon) => L.polygon(
      polygon.map((ring) => ring.map(([lng, lat]) => L.latLng(lat, lng))), {
        pane: "basemapZoneColorOverridePane", stroke: false, fillColor: DEFAULT_BASEMAP_ZONE_COLOR,
        fillOpacity: 1, interactive: false,
      },
    ))).addTo(map);
    return () => { overrides.removeFrom(map); };
  }, [features, layers, map, workspaceBounds]);

  useEffect(() => {
    if (!displayedBoundaryOverlay) {
      return;
    }

    const overlay = displayedBoundaryOverlay;

    let isDisposed = false;
    const group = L.featureGroup().addTo(map);

    async function loadLayers() {
      for (const layerConfig of overlay.layers) {
        try {
          const featureCollection = await loadDromapBoundaryFeatureCollection(
            layerConfig.dataUrl,
          );

          if (isDisposed) {
            return;
          }

          const layer = createLeafletBoundaryLayer(
            layerConfig,
            featureCollection,
            leafletRenderBounds,
          );

          layer.addTo(group);
        } catch (error) {
          console.warn("Fond frontières non chargé :", error);
        }
      }

      group.bringToBack();
    }

    void loadLayers();

    return () => {
      isDisposed = true;
      group.removeFrom(map);
    };
  }, [displayedBoundaryOverlay, leafletRenderBounds, map]);

  return null;
}
