"use client";

import { useGroupedGeoJsonLayers } from "./marker-cluster-controls";
import { heatImage } from "@/lib/dromap/cluster-heat";
import { useLanguage } from "@/components/dromap-product/language-provider";
import { getDromapRuntimeFontFamily } from "@/lib/dromap/font-family";

import { memo, useEffect, useMemo, useRef } from "react";
import L from "leaflet";
import { MapContainer, Rectangle, TileLayer, useMap } from "react-leaflet";

import "leaflet/dist/leaflet.css";

import type { DroMapFeature } from "@/lib/dromap/feature";
import { getFeaturesByDrawOrder } from "@/lib/dromap/feature-order";
import {
  getFeatureVisualScaleForStaticRender,
  scaleFeatureForVisualZoom,
} from "@/lib/dromap/feature-visual-scale";
import type { WorkspaceBounds } from "@/lib/dromap/workspace-bounds";
import { useEditorMapViewStore } from "@/stores/editor-map-view";
import { useEditorWorkspaceStore } from "@/stores/editor-workspace";
import { useEditorBasemapStore } from "@/stores/editor-basemap";
import { useEditorExportStore } from "@/stores/editor-export";
import { useEditorMapLabelsStore } from "@/stores/editor-map-labels";
import { setTransientCustomMarkers, type DroMapCustomMarkerDefinition } from "@/stores/editor-custom-markers";
import {
  getRenderableGeoJsonLayers,
  type DromapGeoJsonLayer,
  useEditorGeoJsonLayersStore,
} from "@/stores/editor-geojson-layers";

import { getFeatureMarkerSize, getLeafletDashArray } from "./feature-style";
import {
  FEATURE_MAP_LABEL_MAX_WIDTH_PX,
  clampFeatureMapLabelRenderScale,
  createFeatureMapLabelScreenLayouts,
  getFeatureMapLabelScale,
  getFeatureMapLabelAnchor,
  getFeatureMapLabelManualOffsetAtZoom,
  getFeatureMapLabelText,
  getWorkspaceLabelViewport,
  shouldShowFeatureMapLabel,
} from "./feature-map-labels";
import { DEFAULT_DROMAP_BASEMAP_ID, getDromapBasemapConfig, type DromapBasemapConfig } from "@/lib/dromap/basemap";
import { EDIT_MAP_ZOOM_OPTIONS, getLockedMaxZoom, getLockedMinZoom } from "@/lib/dromap/workspace-zoom";
import { getDromapExportAttributionHtml } from "@/lib/dromap/credits";
import { getDromapExportDataAttributionText } from "./export-attribution";
import { BasemapBoundariesLayer } from "./basemap-boundaries-layer";
import { FullGeoJsonLayersRenderer } from "./geojson-layers-renderer";
import { WorkspaceMaskLayer } from "./workspace-mask-layer";
import { isExportPreviewRetiring } from "./export-preview-disposal";
import { MapLibreBasemapLayer } from "./maplibre-basemap-layer";
import { getLeafletEventZoom, scaleLeafletPointArtwork } from "./leaflet-feature-zoom";
import { placeFeaturePane } from "./basemap-symbol-panes";
import {
  createLineArrowBodyLeafletLayer,
  createLineArrowLeafletLayer,
  featureHasDecoratedLineBody,
  featureHasLineArrow,
} from "./line-arrow";
import { createAttachedFeatureLeafletLayers } from "./attached-feature-layers";
import { createMarkerLeafletIcon, featureNeedsMarkerSymbolCatalog } from "./marker-symbol";
import { useMarkerSymbolCatalog } from "./use-marker-symbol-catalog";
import {
  createTextDivIconRender,
  getTextMapZoomScale,
} from "./text-rendering";
import { createZoneHatchingLeafletLayer } from "./zone-hatching";
import {
  createAlignedZoneOutlineLeafletLayer,
  shouldUseAlignedZoneOutline,
} from "./zone-outline";
import {
  getZoneFillEnabled,
  getZoneStrokeEnabled,
  getZoneVisibleFillOpacity,
  getZoneVisibleStrokeOpacity,
} from "./zone-style";

type LatLngPoint = {
  lat: number;
  lng: number;
};

type FeatureStyle = {
  color?: string;
  opacity?: number;
  weight?: number;
  fillColor?: string;
  fillOpacity?: number;
  markerSize?: number;
  fontSize?: number;
  textRotation?: number;
  textBackgroundEnabled?: boolean;
  textBackgroundColor?: string;
  textBackgroundOpacity?: number;
  textBorderEnabled?: boolean;
  textBorderColor?: string;
  textBorderWidth?: number;
  zoneHatchingWeight?: number;
  zoneHatchingSpacing?: number;
  zoneDotsRadius?: number;
  zoneDotsSpacing?: number;
};

const EMPTY_GEOJSON_LAYERS: DromapGeoJsonLayer[] = [];
const EMPTY_OFFSETS = {};

type ExportLeafletPreviewProps = {
  hideAttribution?: boolean;
  features: DroMapFeature[];
  mapRef: React.RefObject<L.Map | null>;
  symbolScale?: number;
  source?: import("@/lib/dromap/editor-project-persistence").DromapEditorProjectSnapshot;
  navigation?: {
    view: import("@/lib/dromap/map-view").DromapMapView | null;
    onMove: (view: import("@/lib/dromap/map-view").DromapMapView) => void;
  };
};

const EXPORT_FEATURE_PANE_PREFIX = "dromap-export-feature-pane-";
const EXPORT_FEATURE_PANE_BASE_Z_INDEX = 430;
const EXPORT_FEATURE_PANE_STEP = 8;
const EXPORT_FEATURE_LABEL_PANE = "dromap-export-feature-label-pane";
const EXPORT_FEATURE_LABEL_PANE_Z_INDEX_GAP = 100;

function getExportFeaturePaneName(featureId: string) {
  return `${EXPORT_FEATURE_PANE_PREFIX}${featureId.replace(/[^a-zA-Z0-9_-]/g, "-")}`;
}

function ensureExportFeaturePane(
  map: L.Map,
  feature: DroMapFeature,
  drawIndex: number,
) {
  const paneName = getExportFeaturePaneName(feature.id);
  const pane = placeFeaturePane(map, paneName, feature.properties.belowBasemapLabels === true);

  pane.style.zIndex = String(
    EXPORT_FEATURE_PANE_BASE_Z_INDEX + drawIndex * EXPORT_FEATURE_PANE_STEP,
  );
  pane.style.pointerEvents = "none";

  return paneName;
}

function ensureExportFeatureLabelPane(map: L.Map, featureCount: number) {
  const pane =
    map.getPane(EXPORT_FEATURE_LABEL_PANE) ??
    map.createPane(EXPORT_FEATURE_LABEL_PANE);
  const highestFeaturePaneZIndex =
    EXPORT_FEATURE_PANE_BASE_Z_INDEX +
    Math.max(0, featureCount - 1) * EXPORT_FEATURE_PANE_STEP;

  pane.style.zIndex = String(
    highestFeaturePaneZIndex + EXPORT_FEATURE_LABEL_PANE_Z_INDEX_GAP,
  );
  pane.style.pointerEvents = "none";

  return EXPORT_FEATURE_LABEL_PANE;
}

function measureExportFeatureMapLabelTextWidth(text: string, fontSize: number) {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");

  if (!context) {
    return text.length * fontSize * 0.58;
  }

  context.font = `700 ${fontSize}px ${getDromapRuntimeFontFamily()}`;
  return context.measureText(text).width;
}

function createExportFeatureMapLabelLayer(
  map: L.Map,
  paneName: string,
  layout: ReturnType<typeof createFeatureMapLabelScreenLayouts> extends Map<
    string,
    infer T
  >
    ? T
    : never,
  outlineWidth: number,
) {
  const content = document.createElement("span");
  content.className = "dromap-export-feature-map-label";
  content.textContent = layout.text;
  content.style.width = `${layout.width}px`;
  content.style.height = `${layout.height}px`;
  content.style.fontSize = `${layout.fontSize}px`;
  content.style.lineHeight = `${layout.lineHeight}px`;
  content.style.webkitTextStroke =
    outlineWidth > 0
      ? `${outlineWidth}px rgba(255, 255, 255, 0.98)`
      : "0 transparent";
  content.style.paintOrder = "stroke fill";
  content.style.textShadow =
    outlineWidth > 0 ? "0 0 1px rgba(255, 255, 255, 0.98)" : "none";

  const icon = L.divIcon({
    className: "dromap-export-feature-map-label-icon",
    html: content,
    iconSize: [layout.width, layout.height],
    iconAnchor: [layout.width / 2, layout.height / 2],
  });

  return L.marker(map.containerPointToLatLng([layout.centerX, layout.centerY]), {
    icon,
    pane: paneName,
    interactive: false,
    keyboard: false,
    bubblingMouseEvents: false,
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function readLatLngPoint(value: unknown): LatLngPoint | null {
  if (!isRecord(value)) {
    return null;
  }

  const lat = value.lat;
  const lng = value.lng;

  if (typeof lat !== "number" || typeof lng !== "number") {
    return null;
  }

  return { lat, lng };
}

function getWorkspaceBoundsPoints(
  workspaceBounds: WorkspaceBounds | null,
): { southWest: LatLngPoint; northEast: LatLngPoint } | null {
  if (!workspaceBounds || !isRecord(workspaceBounds)) {
    return null;
  }

  const southWest =
    readLatLngPoint(workspaceBounds.southWest) ??
    readLatLngPoint(workspaceBounds.sw) ??
    readLatLngPoint(workspaceBounds._southWest);

  const northEast =
    readLatLngPoint(workspaceBounds.northEast) ??
    readLatLngPoint(workspaceBounds.ne) ??
    readLatLngPoint(workspaceBounds._northEast);

  if (southWest && northEast) {
    return { southWest, northEast };
  }

  const south = workspaceBounds.south;
  const west = workspaceBounds.west;
  const north = workspaceBounds.north;
  const east = workspaceBounds.east;

  if (
    typeof south === "number" &&
    typeof west === "number" &&
    typeof north === "number" &&
    typeof east === "number"
  ) {
    return {
      southWest: { lat: south, lng: west },
      northEast: { lat: north, lng: east },
    };
  }

  return null;
}

function workspaceBoundsToLeafletBounds(
  workspaceBounds: WorkspaceBounds | null,
): L.LatLngBounds | null {
  const points = getWorkspaceBoundsPoints(workspaceBounds);

  if (!points) {
    return null;
  }

  return L.latLngBounds(
    L.latLng(points.southWest.lat, points.southWest.lng),
    L.latLng(points.northEast.lat, points.northEast.lng),
  );
}

function getFeatureStyle(
  feature: DroMapFeature,
): Required<
  Pick<
    FeatureStyle,
    "color" | "opacity" | "weight" | "fillColor" | "fillOpacity"
  >
> &
  Pick<FeatureStyle, "fontSize"> {
  const style = feature.properties?.style as FeatureStyle | undefined;
  const color = style?.color ?? "#334155";

  const rawOpacity = style?.opacity ?? 1;
  const opacity =
    featureHasLineArrow(feature) && rawOpacity <= 0.05 ? 1 : rawOpacity;

  return {
    color,
    opacity,
    weight: style?.weight ?? 3,
    fillColor: style?.fillColor ?? color,
    fillOpacity: style?.fillOpacity ?? 0.3,
  };
}

function createPointIcon(feature: DroMapFeature, textScale = 1) {
  if (feature.properties?.type === "text") {
    const renderedText = createTextDivIconRender(feature, {
      scale: textScale,
      minWidth: 56,
      maxWidth: 640,
    });

    return L.divIcon({
      className: "dromap-export-text-icon",
      iconSize: [renderedText.width, renderedText.height],
      iconAnchor: [renderedText.anchorX, renderedText.anchorY],
      html: renderedText.html,
    });
  }

  return createMarkerLeafletIcon(feature, L);
}

function geoJsonPositionToLatLng(position: unknown): L.LatLng | null {
  if (!Array.isArray(position)) {
    return null;
  }

  const lng = position[0];
  const lat = position[1];

  if (typeof lat !== "number" || typeof lng !== "number") {
    return null;
  }

  return L.latLng(lat, lng);
}

function createLeafletLayerFromFeature(
  feature: DroMapFeature,
  map: L.Map,
  paneName?: string,
  textScale = 1,
): L.Layer | null {
  const geometry = feature.geometry;

  if (!geometry) {
    return null;
  }

  const style = getFeatureStyle(feature);

  if (geometry.type === "Point") {
    const latLng = geoJsonPositionToLatLng(geometry.coordinates);

    if (!latLng) {
      return null;
    }

    return L.marker(latLng, {
      icon: createPointIcon(feature, textScale),
      interactive: false,
      keyboard: false,
      zIndexOffset: 0,
      ...(paneName ? { pane: paneName } : {}),
    });
  }

  if (geometry.type === "LineString") {
    const coordinates = geometry.coordinates;

    if (!Array.isArray(coordinates)) {
      return null;
    }

    const latLngs = coordinates
      .map((position) => geoJsonPositionToLatLng(position))
      .filter((latLng): latLng is L.LatLng => latLng !== null);

    if (latLngs.length < 2) {
      return null;
    }

    const pathOptions: L.PathOptions = {
      color: style.color,
      opacity: style.opacity,
      weight: style.weight,
      dashArray: getLeafletDashArray(feature),
      lineCap: "round",
      lineJoin: "round",
      interactive: false,
      ...(paneName ? { pane: paneName } : {}),
    };

    if (featureHasDecoratedLineBody(feature)) {
      return createLineArrowBodyLeafletLayer(feature, map, L, pathOptions);
    }

    return L.polyline(latLngs, { ...pathOptions, smoothFactor: feature.properties.lineVariant === "curved" ? 0 : 1 });
  }

  if (geometry.type === "Polygon") {
    const rings = geometry.coordinates;

    if (!Array.isArray(rings)) {
      return null;
    }

    const latLngRings = rings
      .map((ring) => {
        if (!Array.isArray(ring)) {
          return [];
        }

        return ring
          .map((position) => geoJsonPositionToLatLng(position))
          .filter((latLng): latLng is L.LatLng => latLng !== null);
      })
      .filter((ring) => ring.length >= 3);

    if (latLngRings.length === 0) {
      return null;
    }

    const useAlignedZoneOutline = shouldUseAlignedZoneOutline(feature);

    return L.polygon(latLngRings, {
      color: style.color,
      opacity: useAlignedZoneOutline ? 0 : getZoneVisibleStrokeOpacity(feature),
      weight:
        getZoneStrokeEnabled(feature) && !useAlignedZoneOutline
          ? style.weight
          : 0,
      stroke: getZoneStrokeEnabled(feature) && !useAlignedZoneOutline,
      fill: true,
      fillColor: style.fillColor,
      fillOpacity: getZoneFillEnabled(feature)
        ? getZoneVisibleFillOpacity(feature)
        : 0,
      dashArray: useAlignedZoneOutline
        ? undefined
        : getLeafletDashArray(feature),
      lineCap: "round",
      lineJoin: "round",
      interactive: false,
      ...(paneName ? { pane: paneName } : {}),
    });
  }

  return null;
}

function ExportMapController({ bounds }: { bounds: L.LatLngBounds }) {
  const map = useMap();

  useEffect(() => {
    let animationFrameId: number | null = null;

    function refitMapToWorkspace() {
      animationFrameId = null;
      map.invalidateSize();

      map.fitBounds(bounds, {
        animate: false,
        paddingTopLeft: [0, 0],
        paddingBottomRight: [0, 0],
      });
    }

    function scheduleRefit() {
      if (animationFrameId !== null) {
        window.cancelAnimationFrame(animationFrameId);
      }

      animationFrameId = window.requestAnimationFrame(refitMapToWorkspace);
    }

    const container = map.getContainer();
    const resizeObserver = new ResizeObserver(scheduleRefit);

    resizeObserver.observe(container);
    refitMapToWorkspace();

    return () => {
      if (animationFrameId !== null) {
        window.cancelAnimationFrame(animationFrameId);
      }

      resizeObserver.disconnect();
    };
  }, [bounds, map]);

  return null;
}

function NavigableMapController({ navigation, basemap, lockedZoom }: {
  navigation: NonNullable<ExportLeafletPreviewProps["navigation"]>;
  basemap: DromapBasemapConfig;
  lockedZoom: number | null;
}) {
  const map = useMap();
  const initialView = useRef(navigation.view);
  const onMove = navigation.onMove;
  useEffect(() => {
    const referenceZoom = lockedZoom ?? initialView.current?.zoom ?? map.getZoom();
    const maximum = getLockedMaxZoom(basemap, referenceZoom, map.getMaxZoom());
    const minimum = Math.min(maximum, getLockedMinZoom(referenceZoom, map.getMinZoom()));
    map.setMaxZoom(maximum);
    map.setMinZoom(minimum);

    if (initialView.current) {
      const { center, zoom } = initialView.current;
      map.setView(center, zoom, { animate: false });
    }
  }, [basemap, lockedZoom, map]);
  useEffect(() => {
    const reportView = () => {
      const center = map.getCenter();
      onMove({ center: { lat: center.lat, lng: center.lng }, zoom: map.getZoom() });
    };
    const observer = new ResizeObserver(() => map.invalidateSize());
    observer.observe(map.getContainer());
    map.on("moveend", reportView);
    return () => {
      observer.disconnect();
      map.off("moveend", reportView);
    };
  }, [map, onMove]);
  return null;
}

function ExportFeatureLayers({
  features,
  workspaceBounds,
  fallbackReferenceZoom,
  showAllGeoJsonFeatureLabels,
  showAllFeatureLabels,
  featureMapLabelScale,
  editorFeatureMapLabelRenderScale,
  editorFeatureMapLabelVisualZoom,
  editorFeatureMapLabelOffsets,
  featureMapLabelOutlineWidth,
  navigable = false,
  customMarkers,
}: {
  features: DroMapFeature[];
  workspaceBounds: WorkspaceBounds | null;
  fallbackReferenceZoom: number | null;
  showAllGeoJsonFeatureLabels: boolean;
  showAllFeatureLabels: boolean;
  featureMapLabelScale: number;
  editorFeatureMapLabelRenderScale: number | null;
  editorFeatureMapLabelVisualZoom: number | null;
  editorFeatureMapLabelOffsets: Record<string, { x: number; y: number }>;
  featureMapLabelOutlineWidth: number;
  navigable?: boolean;
  customMarkers?: DroMapCustomMarkerDefinition[];
}) {
  const map = useMap();

  const markerCatalog = useMarkerSymbolCatalog(features.some(featureNeedsMarkerSymbolCatalog));

  useEffect(() => {
    const group = L.layerGroup().addTo(map);
    const featuresByDrawOrder = getFeaturesByDrawOrder(features);
    let drawFrame: number | null = null;
    let lastViewKey = "";
    const pointLayers = new Map<L.Marker, { feature: DroMapFeature; initialVisualScale: number }>();

    const renderFeatures = () => {
      if (isExportPreviewRetiring(map)) return;
      const currentZoom = map.getZoom();
      const { min, max } = map.getPixelBounds();
      const viewKey = `${currentZoom}:${min?.x}:${min?.y}:${max?.x}:${max?.y}`;
      if (viewKey === lastViewKey) return;
      lastViewKey = viewKey;
      if (drawFrame !== null) window.cancelAnimationFrame(drawFrame);
      drawFrame = null;
      group.clearLayers();
      pointLayers.clear();

      const labelPaneName = ensureExportFeatureLabelPane(
        map,
        featuresByDrawOrder.length,
      );

      const safeFallbackReferenceZoom =
        typeof fallbackReferenceZoom === "number" &&
        Number.isFinite(fallbackReferenceZoom)
          ? fallbackReferenceZoom
          : currentZoom;
      const preparedFeatures = featuresByDrawOrder.map((feature) => {
        const previewFeature = scaleFeatureForVisualZoom(
          feature,
          currentZoom,
          safeFallbackReferenceZoom,
          { scaleText: false, useStoredReference: true },
        );
        const featureVisualScale = getFeatureVisualScaleForStaticRender(feature, currentZoom, safeFallbackReferenceZoom);

        return { feature, previewFeature, featureVisualScale };
      });
      // L'éditeur fournit la taille réellement visible et le zoom auquel
      // elle a été mesurée. La preview applique seulement l'écart d'échelle
      // cartographique entre les deux scènes : la taille et la position restent
      // donc strictement proportionnelles aux mêmes objets.
      const hasEditorRenderContext =
        typeof editorFeatureMapLabelRenderScale === "number" &&
        Number.isFinite(editorFeatureMapLabelRenderScale) &&
        typeof editorFeatureMapLabelVisualZoom === "number" &&
        Number.isFinite(editorFeatureMapLabelVisualZoom);
      const previewZoomRatio = hasEditorRenderContext
        ? 2 ** (currentZoom - editorFeatureMapLabelVisualZoom)
        : 1;
      const labelVisualScale = clampFeatureMapLabelRenderScale(
        hasEditorRenderContext
          ? editorFeatureMapLabelRenderScale * previewZoomRatio
          : getTextMapZoomScale(currentZoom, safeFallbackReferenceZoom) *
              featureMapLabelScale,
      );
      const mapSize = map.getSize();
      const labelRequests = preparedFeatures.flatMap(
        ({ previewFeature }) => {
          if (
            !shouldShowFeatureMapLabel(
              previewFeature,
              showAllGeoJsonFeatureLabels,
              showAllFeatureLabels,
            )
          ) {
            return [];
          }

          const label = getFeatureMapLabelText(previewFeature);
          const anchor = getFeatureMapLabelAnchor(previewFeature, workspaceBounds);

          if (!label || !anchor) {
            return [];
          }

          const point = map.latLngToContainerPoint([anchor.lat, anchor.lng]);
          const labelScale = labelVisualScale * getFeatureMapLabelScale(previewFeature);
          const editorResolvedOffset =
            editorFeatureMapLabelOffsets[previewFeature.id];
          const manualOffset = editorResolvedOffset
            ? {
                x: editorResolvedOffset.x * previewZoomRatio,
                y: editorResolvedOffset.y * previewZoomRatio,
              }
            : getFeatureMapLabelManualOffsetAtZoom(
                previewFeature,
                currentZoom,
              );

          return [
            {
              feature: previewFeature,
              text: label,
              anchorX: point.x,
              anchorY: point.y,
              labelScale,
              markerRadius:
                previewFeature.geometry.type === "Point" &&
                previewFeature.properties.type === "marker"
                  ? getFeatureMarkerSize(previewFeature) / 2
                  : 0,
              preferredPlacement: anchor.placement,
              ...(manualOffset
                ? {
                    manualOffsetX: manualOffset.x,
                    manualOffsetY: manualOffset.y,
                  }
                : {}),
              maxTextWidth: Math.max(
                24,
                Math.min(
                  FEATURE_MAP_LABEL_MAX_WIDTH_PX * labelScale,
                  mapSize.x * 0.34,
                ),
              ),
            },
          ];
        },
      );
      const markerObstacles = labelRequests.length === 0 ? [] : preparedFeatures.flatMap(({ previewFeature }) => {
        if (
          previewFeature.geometry.type !== "Point" ||
          previewFeature.properties.type !== "marker"
        ) {
          return [];
        }

        const point = map.latLngToContainerPoint([
          previewFeature.geometry.coordinates[1],
          previewFeature.geometry.coordinates[0],
        ]);

        return [
          {
            featureId: previewFeature.id,
            centerX: point.x,
            centerY: point.y,
            radius: getFeatureMarkerSize(previewFeature) / 2,
          },
        ];
      });
      const labelLayouts = createFeatureMapLabelScreenLayouts(
        labelRequests,
        { x: 0, y: 0, width: mapSize.x, height: mapSize.y },
        measureExportFeatureMapLabelTextWidth,
        markerObstacles,
        getWorkspaceLabelViewport(workspaceBounds, (coordinates) => map.latLngToContainerPoint(coordinates)),
      );

      function drawFeature({
        feature,
        previewFeature,
        featureVisualScale,
      }: (typeof preparedFeatures)[number], drawIndex: number) {
        const paneName = ensureExportFeaturePane(map, feature, drawIndex);
        const badge = feature.properties.style.clusterBadge;
        if (badge?.heat) {
          const image = heatImage(badge.heat);
          group.addLayer(L.imageOverlay(image.canvas.toDataURL(), [
            [image.south, image.west], [image.north, image.east],
          ], { pane: paneName, opacity: feature.properties.style.opacity, interactive: false, pmIgnore: true }));
          return;
        }
        const layer = createLeafletLayerFromFeature(
          previewFeature,
          map,
          paneName,
          featureVisualScale,
        );

        if (layer) {
          group.addLayer(layer);
          if (navigable && layer instanceof L.Marker) {
            pointLayers.set(layer, { feature, initialVisualScale: featureVisualScale });
          }
        }

        const labelLayout = labelLayouts.get(previewFeature.id);
        if (labelLayout) {
          group.addLayer(createExportFeatureMapLabelLayer(
            map,
            labelPaneName,
            labelLayout,
            featureMapLabelOutlineWidth * previewZoomRatio,
          ));
        }

        if (previewFeature.properties.type === "zone") {
          const hatchingLayer = createZoneHatchingLeafletLayer(
            previewFeature,
            map,
            L,
            paneName,
          );

          if (hatchingLayer) {
            group.addLayer(hatchingLayer);
          }

          const outlineLayer = createAlignedZoneOutlineLeafletLayer(
            previewFeature,
            map,
            L,
            paneName,
          );

          if (outlineLayer) {
            group.addLayer(outlineLayer);
          }
        }

        const arrowLayer = createLineArrowLeafletLayer(
          previewFeature,
          map,
          L,
          paneName,
        );

        if (arrowLayer) {
          group.addLayer(arrowLayer);
        }
        for (const branch of createAttachedFeatureLeafletLayers(previewFeature, map, paneName,
          (attached) => createLeafletLayerFromFeature(attached, map, paneName, featureVisualScale),
        )) {
          group.addLayer(branch);
        }
      }

      function withMapMarkers(draw: () => void) {
        const restore = customMarkers ? setTransientCustomMarkers(customMarkers) : undefined;
        try {
          draw();
        } finally {
          restore?.();
        }
      }

      if (preparedFeatures.length < 150) {
        withMapMarkers(() => preparedFeatures.forEach(drawFeature));
        return;
      }

      let nextIndex = 0;
      const drawBatch = () => {
        if (isExportPreviewRetiring(map)) return;
        if (!navigable && !useEditorExportStore.getState().isExportPanelOpen) {
          drawFrame = window.requestAnimationFrame(drawBatch);
          return;
        }
        const deadline = performance.now() + 7;
        withMapMarkers(() => {
          do {
            drawFeature(preparedFeatures[nextIndex], nextIndex);
            nextIndex += 1;
          } while (nextIndex < preparedFeatures.length && performance.now() < deadline);
        });
        drawFrame = nextIndex < preparedFeatures.length ? window.requestAnimationFrame(drawBatch) : null;
      };
      drawFrame = window.requestAnimationFrame(drawBatch);
    };

    let frame: number | null = null;
    const scheduleRender = () => {
      if (frame !== null) return;
      frame = window.requestAnimationFrame(() => {
        frame = null;
        renderFeatures();
      });
    };
    const scalePointsDuringZoom = (event: L.LeafletEvent) => {
      const zoom = getLeafletEventZoom(map, event);
      for (const [layer, { feature, initialVisualScale }] of pointLayers) {
        const scale = getFeatureVisualScaleForStaticRender(feature, zoom, fallbackReferenceZoom ?? map.getZoom());
        scaleLeafletPointArtwork(layer, feature, scale, initialVisualScale);
      }
    };
    const finishZoom = navigable ? renderFeatures : scheduleRender;
    if (navigable) map.on("zoom zoomanim", scalePointsDuringZoom);
    map.on("zoomend", finishZoom);
    map.on("moveend resize", scheduleRender);
    scheduleRender();

    return () => {
      map.off("zoom zoomanim", scalePointsDuringZoom);
      map.off("zoomend", finishZoom);
      map.off("moveend resize", scheduleRender);
      if (frame !== null) window.cancelAnimationFrame(frame);
      if (drawFrame !== null) window.cancelAnimationFrame(drawFrame);
      group.removeFrom(map);
    };
  }, [
    markerCatalog,
    features,
    workspaceBounds,
    map,
    showAllGeoJsonFeatureLabels,
    showAllFeatureLabels,
    fallbackReferenceZoom,
    featureMapLabelScale,
    editorFeatureMapLabelRenderScale,
    editorFeatureMapLabelVisualZoom,
    editorFeatureMapLabelOffsets,
    featureMapLabelOutlineWidth,
    navigable,
    customMarkers,
  ]);

  return null;
}

function getPreviewAttributionHtml(
  basemap: ReturnType<typeof getDromapBasemapConfig>,
) {
  return getDromapExportAttributionHtml(basemap);
}

export const ExportLeafletPreview = memo(function ExportLeafletPreview({
  features,
  mapRef,
  symbolScale = 1,
  source,
  navigation,
  hideAttribution = false,
}: ExportLeafletPreviewProps) {
  const { t } = useLanguage();
  const workspaceBounds = useEditorWorkspaceStore(
    (state) => source ? source.workspaceBounds : state.workspaceBounds,
  );
  const workspaceBasemapZoom = useEditorWorkspaceStore(
    (state) => source ? source.workspaceBasemapZoom ?? null : state.workspaceBasemapZoom,
  );
  const editorZoom = useEditorMapViewStore(state => source ? null : state.currentView?.zoom);
  const workspaceReferenceZoom = useEditorWorkspaceStore(
    (state) => source
      ? source.workspaceBasemapBaseZoom ?? source.workspaceBasemapZoom ?? null
      : state.workspaceBasemapBaseZoom ?? state.workspaceBasemapZoom,
  );
  const basemapId = useEditorBasemapStore((state) => source ? source.basemapId ?? DEFAULT_DROMAP_BASEMAP_ID : state.basemapId);
  const showBasemapLabels = useEditorExportStore(
    (state) => source ? source.showBasemapLabels !== false : state.showBasemapLabels,
  );
  const showAllFeatureLabels = useEditorMapLabelsStore(
    (state) => source ? source.showAllFeatureLabels === true : state.showAllFeatureLabels,
  );
  const showAllGeoJsonFeatureLabels = useEditorMapLabelsStore(
    (state) => source ? source.showAllGeoJsonFeatureLabels === true : state.showAllGeoJsonFeatureLabels,
  );
  const featureMapLabelScale = useEditorMapLabelsStore(
    (state) => source ? source.featureMapLabelScale ?? 1 : state.featureMapLabelScale,
  );
  const featureMapLabelOutlineWidth = useEditorMapLabelsStore(
    (state) => source ? source.featureMapLabelOutlineWidth ?? 1.5 : state.featureMapLabelOutlineWidth,
  );
  const editorFeatureMapLabelRenderScale = useEditorMapLabelsStore(
    (state) => source ? null : state.editorFeatureMapLabelRenderScale,
  );
  const editorFeatureMapLabelVisualZoom = useEditorMapLabelsStore(
    (state) => source ? null : state.editorFeatureMapLabelVisualZoom,
  );
  const editorFeatureMapLabelOffsets = useEditorMapLabelsStore(
    (state) => source ? EMPTY_OFFSETS : state.editorFeatureMapLabelOffsets,
  );
  const basemap = getDromapBasemapConfig(basemapId);
  const mapLibreFallbackBasemap =
    basemap.kind === "maplibre" && basemap.fallbackTileBasemapId
      ? getDromapBasemapConfig(basemap.fallbackTileBasemapId)
      : null;
  const mapLibreFallbackTileUrl =
    mapLibreFallbackBasemap?.kind === "tile"
      ? mapLibreFallbackBasemap.tileUrl
      : undefined;
  const sourceLayers = useEditorGeoJsonLayersStore(
    (state) => source ? source.geoJsonLayers ?? EMPTY_GEOJSON_LAYERS : state.geoJsonLayers,
  );
  const { layers: rawGeoJsonLayers } = useGroupedGeoJsonLayers(sourceLayers, !!source);
  const renderableGeoJsonLayers = useMemo(
    () => getRenderableGeoJsonLayers(rawGeoJsonLayers),
    [rawGeoJsonLayers],
  );
  const dataAttributionText = useMemo(
    () =>
      getDromapExportDataAttributionText(
        features,
        renderableGeoJsonLayers,
      ),
    [features, renderableGeoJsonLayers],
  );

  const previewAttributionHtml = useMemo(
    () => getPreviewAttributionHtml(basemap),
    [basemap],
  );

  const leafletBounds = useMemo(
    () => workspaceBoundsToLeafletBounds(workspaceBounds),
    [workspaceBounds],
  );

  const forcedMapLibreDetailZoom =
    typeof workspaceBasemapZoom === "number" &&
    Number.isFinite(workspaceBasemapZoom)
      ? Math.max(0, Math.min(19, workspaceBasemapZoom))
      : null;
  const forcedTileNativeZoom =
    forcedMapLibreDetailZoom === null
      ? null
      : Math.max(0, Math.min(19, Math.floor(forcedMapLibreDetailZoom)));

  const mapKey = useMemo(() => {
    const points = getWorkspaceBoundsPoints(workspaceBounds);

    if (!points) {
      return "no-workspace";
    }

    return [
      points.southWest.lat,
      points.southWest.lng,
      points.northEast.lat,
      points.northEast.lng,
      basemap.id,
    ].join("-");
  }, [basemap.id, workspaceBounds]);

  if (!leafletBounds) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-slate-100 p-4 text-center text-sm text-slate-500">
        {t("Aucune zone de travail à prévisualiser.")}
      </div>
    );
  }

  const nativeZoomProps =
    forcedTileNativeZoom === null
      ? {}
      : {
          minNativeZoom: forcedTileNativeZoom,
          maxNativeZoom: forcedTileNativeZoom,
        };

  return (
    <div
      className="relative h-full w-full overflow-hidden"
      style={{ background: basemap.exportBackground }}
    >
      <style>{`
        .dromap-export-feature-map-label-icon {
          border: 0 !important;
          background: transparent !important;
          pointer-events: none !important;
        }

        .dromap-export-feature-map-label {
          display: flex;
          align-items: center;
          justify-content: center;
          overflow: visible;
          border: 0;
          background: transparent;
          box-shadow: none;
          color: #0f172a;
          padding: 0;
          font-weight: 700;
          -webkit-text-stroke: 0 transparent;
          paint-order: stroke fill;
          text-shadow: none;
          line-height: 1.15;
          text-align: center;
          text-overflow: clip;
          /* Même règle que le canvas PNG/PDF : seules les lignes calculées
             par createFeatureMapLabelScreenLayouts sont affichées. */
          white-space: pre;
          overflow-wrap: normal;
          word-break: normal;
          writing-mode: horizontal-tb;
          pointer-events: none !important;
          user-select: none;
        }

        .leaflet-tile.dromap-satellite-seamless-tile {
          width: 257px !important;
          height: 257px !important;
          max-width: none !important;
          max-height: none !important;
          outline: 1px solid transparent;
          backface-visibility: visible;
        }
      `}</style>

      <MapContainer
        ref={mapRef}
        key={mapKey}
        bounds={leafletBounds}
        zoomControl={false}
        attributionControl={false}
        dragging={Boolean(navigation)}
        scrollWheelZoom={Boolean(navigation)}
        doubleClickZoom={Boolean(navigation)}
        boxZoom={false}
        keyboard={Boolean(navigation)}
        {...(navigation ? EDIT_MAP_ZOOM_OPTIONS : { zoomSnap: 0, zoomDelta: 0.1 })}
        className="h-full w-full"
        style={{
          height: "100%",
          width: "100%",
          background: basemap.exportBackground,
        }}
      >
        {basemap.kind === "tile" ? (
          <TileLayer
            key={forcedTileNativeZoom ?? "auto"}
            url={basemap.tileUrl}
            attribution={basemap.attribution}
            crossOrigin="anonymous"
            maxZoom={basemap.maxZoom}
            detectRetina={false}
            noWrap={false}
            className={
              basemap.id === "ign-satellite"
                ? "dromap-satellite-seamless-tile"
                : undefined
            }
            {...nativeZoomProps}
          />
        ) : null}

        {basemap.kind === "maplibre" ? (
          <MapLibreBasemapLayer
            key={`${basemap.id}-${basemap.styleUrl}-${forcedMapLibreDetailZoom ?? "auto"}-${showBasemapLabels ? "labels" : "no-labels"}`}
            styleUrl={basemap.styleUrl}
            attribution={basemap.attribution}
            lockedNativeZoom={forcedMapLibreDetailZoom}
            maxCanvasPixels={1_250_000}
            animateLeafletZoom={Boolean(navigation)}
            deferDisposal
            showTextLabels={showBasemapLabels}
            stackBasemapSymbols={renderableGeoJsonLayers.length > 0 || features.some(
              (feature) => feature.properties.belowBasemapLabels === true,
            )}
            fallbackTileUrl={mapLibreFallbackTileUrl}
            fallbackTileMaxZoom={
              mapLibreFallbackBasemap?.kind === "tile"
                ? mapLibreFallbackBasemap.maxZoom
                : undefined
            }
            fallbackTileMaxNativeZoom={
              mapLibreFallbackBasemap?.kind === "tile"
                ? mapLibreFallbackBasemap.maxNativeZoom
                : undefined
            }
          />
        ) : null}

        <BasemapBoundariesLayer boundaryOverlay={basemap.boundaryOverlay} source={source} />

        {navigation ? <>
          <NavigableMapController navigation={navigation} basemap={basemap} lockedZoom={workspaceBasemapZoom ?? workspaceReferenceZoom} />
          {workspaceBounds ? <WorkspaceMaskLayer fixedBounds={workspaceBounds} /> : null}
          <Rectangle bounds={leafletBounds} interactive={false} pathOptions={{ color: "#0f766e", weight: 2, fill: false }} />
        </> : <ExportMapController bounds={leafletBounds} />}
        <FullGeoJsonLayersRenderer graphicScale={symbolScale} editorZoom={editorZoom ?? workspaceReferenceZoom}
          source={{ layers: rawGeoJsonLayers, workspaceBounds }} />
        <ExportFeatureLayers
          features={features}
          workspaceBounds={workspaceBounds}
          fallbackReferenceZoom={workspaceReferenceZoom}
          showAllGeoJsonFeatureLabels={showAllGeoJsonFeatureLabels}
          showAllFeatureLabels={showAllFeatureLabels}
          featureMapLabelScale={featureMapLabelScale}
          editorFeatureMapLabelRenderScale={
            editorFeatureMapLabelRenderScale
          }
          editorFeatureMapLabelVisualZoom={editorFeatureMapLabelVisualZoom}
          editorFeatureMapLabelOffsets={editorFeatureMapLabelOffsets}
          featureMapLabelOutlineWidth={featureMapLabelOutlineWidth}
          navigable={Boolean(navigation)}
          customMarkers={source?.customMarkers}
        />
      </MapContainer>

      {!hideAttribution && (previewAttributionHtml || dataAttributionText) ? (
        <div
          className={[
            "pointer-events-auto absolute bottom-1 right-1 max-w-[70%] px-1 py-px text-right text-[7px] leading-tight",
            basemap.id === "ign-satellite"
              ? "text-slate-700"
              : "text-slate-700/65",
          ].join(" ")}
          style={{
            textShadow:
              "0 0 2px rgba(255,255,255,.92), 0 0 4px rgba(255,255,255,.72)",
          }}
        >
          {previewAttributionHtml ? (
            <span
              dangerouslySetInnerHTML={{
                __html: previewAttributionHtml,
              }}
            />
          ) : null}
          {previewAttributionHtml && dataAttributionText
            ? " · "
            : null}
          {dataAttributionText ? <span>{dataAttributionText}</span> : null}
        </div>
      ) : null}
    </div>
  );
});
