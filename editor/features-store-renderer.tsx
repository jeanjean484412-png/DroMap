"use client";

import { heatImage } from "@/lib/dromap/cluster-heat";
import { useClusterView } from "./marker-cluster-controls";
import { useLanguage } from "@/components/dromap-product/language-provider";
import { getDromapRuntimeFontFamily } from "@/lib/dromap/font-family";

import { useEffect, useMemo, useRef } from "react";
import L from "leaflet";
import { useMap } from "react-leaflet";

import type { DroMapFeature } from "@/lib/dromap/feature";
import { getFeaturesByDrawOrder } from "@/lib/dromap/feature-order";
import { placeFeaturePane } from "./basemap-symbol-panes";
import {
  getFeatureVisualReferenceZoom,
  getFeatureVisualScale,
  scaleFeatureForVisualZoom,
} from "@/lib/dromap/feature-visual-scale";
import { getFeatureMarkerSize, getLeafletDashArray } from "./feature-style";
import {
  createLineArrowBodyLeafletLayer,
  createLineArrowLeafletLayer,
  featureHasDecoratedLineBody,
  featureHasLineArrow,
  getLineArrowStyle,
} from "./line-arrow";
import { createAttachedFeatureLeafletLayers } from "./attached-feature-layers";
import { createMarkerLeafletIcon, featureNeedsMarkerSymbolCatalog } from "./marker-symbol";
import { useMarkerSymbolCatalog } from "./use-marker-symbol-catalog";
import { getLeafletEventZoom, scaleLeafletPointArtwork } from "./leaflet-feature-zoom";
import { consumeSyncedFeatureStyle } from "./features-style-sync";
import {
  createTextDivIconRender,
  getTextFeatureReferenceZoom,
  getTextMapZoomScale,
} from "./text-rendering";
import { createZoneHatchingLeafletLayer } from "./zone-hatching";
import {
  createAlignedZoneOutlineLeafletLayer,
  shouldUseAlignedZoneOutline,
} from "./zone-outline";
import {
  getZoneDotsEnabled,
  getZoneHatchingEnabled,
  getZoneStrokeEnabled,
  getZoneVisibleFillOpacity,
  getZoneVisibleStrokeOpacity,
} from "./zone-style";
import { bindLayerGeomanEvents } from "@/lib/dromap/geoman-sync";
import {
  DROMAP_FEATURE_ID_SET_EVENT,
  getLayerFeatureId,
  setLayerFeatureId,
} from "@/lib/dromap/layer-id";
import {
  DROMAP_FEATURE_BODY_DRAG_PREVIEW_EVENT,
  type FeatureBodyDragPreviewDetail,
  translateFeatureDragLatLng,
} from "@/lib/dromap/drag-preview";
import { useEditorFeaturesStore } from "@/stores/editor-features";
import { useFeaturesWithSettingsPreview } from "@/stores/editor-feature-settings-preview";
import { useEditorCustomMarkersStore } from "@/stores/editor-custom-markers";
import { useEditorToolStore } from "@/stores/editor-tool";
import { useEditorWorkspaceStore } from "@/stores/editor-workspace";
import { useEditorSelectionStore } from "@/stores/editor-selection";
import { useEditorMapLabelsStore } from "@/stores/editor-map-labels";
import {
  getRenderableFeaturesForLayers,
  isFeatureEffectivelyLocked,
  useEditorLayersStore,
} from "@/stores/editor-layers";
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
import type { WorkspaceBounds } from "@/lib/dromap/workspace-bounds";

const LINE_SELECTION_HITBOX_EXTRA_WEIGHT = 4;
const LINE_SELECTION_HITBOX_MIN_WEIGHT = 7;
const DROMAP_FEATURE_PANE_PREFIX = "dromap-feature-pane-";
const DROMAP_FEATURE_PANE_BASE_Z_INDEX = 430;
const DROMAP_FEATURE_PANE_STEP = 8;
const DROMAP_FEATURE_PANE_MAX_Z_INDEX = 19_800;
const DROMAP_FEATURE_LABEL_PANE = "dromap-feature-label-pane";
const DROMAP_FEATURE_LABEL_PANE_Z_INDEX_GAP = 100;

function shouldUseInteractiveFeatureHitboxes(activeTool: string) {
  return activeTool === "select" || activeTool === "edit";
}

function getPanePointerEventsForTool(activeTool: string) {
  return shouldUseInteractiveFeatureHitboxes(activeTool) ? "auto" : "none";
}

function getFeaturePaneName(featureId: string) {
  return `${DROMAP_FEATURE_PANE_PREFIX}${featureId.replace(/[^a-zA-Z0-9_-]/g, "-")}`;
}

function ensureFeaturePane(
  map: L.Map,
  feature: DroMapFeature,
  drawIndex: number,
  activeTool: string,
) {
  const paneName = getFeaturePaneName(feature.id);
  const pane = placeFeaturePane(map, paneName, feature.properties.belowBasemapLabels === true);

  pane.style.zIndex = String(
    Math.min(
      DROMAP_FEATURE_PANE_BASE_Z_INDEX + drawIndex * DROMAP_FEATURE_PANE_STEP,
      DROMAP_FEATURE_PANE_MAX_Z_INDEX,
    ),
  );
  pane.style.pointerEvents = getPanePointerEventsForTool(activeTool);

  return paneName;
}

function getFeaturePaneNamesById(
  map: L.Map,
  features: DroMapFeature[],
  activeTool: string,
) {
  const paneNamesById = new Map<string, string>();

  features.forEach((feature, index) => {
    paneNamesById.set(
      feature.id,
      ensureFeaturePane(map, feature, index, activeTool),
    );
  });

  return paneNamesById;
}

type DromapLayer = L.Layer & {
  dromapFeatureId?: string;
};

type DromapArrowLayer = L.Layer & {
  dromapArrowOwnerId?: string;
  dromapArrowKind?: "line-body" | "line-end";
};

type DromapLineHitboxLayer = L.Layer & {
  dromapHitboxOwnerId?: string;
};

type DromapZoneHatchingLayer = L.Layer & {
  dromapHatchOwnerId?: string;
};

type DromapZoneOutlineLayer = L.Layer & {
  dromapZoneOutlineOwnerId?: string;
};

type GeomanEditableLayer = L.Layer & {
  pm?: {
    enabled?: () => boolean;
    disable?: () => void;
    enable?: () => void;
  };
};

type LayerWithPaneOption = L.Layer & {
  options?: {
    pane?: string;
  };
};

function layerUsesExpectedPane(layer: L.Layer, paneName?: string) {
  if (!paneName) {
    return true;
  }

  return (layer as LayerWithPaneOption).options?.pane === paneName;
}

function refreshGeomanEditHandles(layer: L.Layer) {
  const geomanLayer = layer as GeomanEditableLayer;
  const pm = geomanLayer.pm;

  if (!pm?.enabled || !pm.disable || !pm.enable) {
    return;
  }

  if (!pm.enabled()) {
    return;
  }

  pm.disable();
  pm.enable();
}

function getLayerDrawOrderOwnerId(layer: L.Layer) {
  const dromapLayer = layer as DromapLayer &
    DromapArrowLayer &
    DromapLineHitboxLayer;

  return (
    dromapLayer.dromapFeatureId ??
    dromapLayer.dromapArrowOwnerId ??
    dromapLayer.dromapHitboxOwnerId ??
    (dromapLayer as DromapZoneHatchingLayer).dromapHatchOwnerId ??
    (dromapLayer as DromapZoneOutlineLayer).dromapZoneOutlineOwnerId
  );
}

function isDromapArrowLayer(layer: L.Layer): layer is DromapArrowLayer {
  return Boolean((layer as DromapArrowLayer).dromapArrowOwnerId);
}

function removeLineArrowLayersForFeature(map: L.Map, featureId: string) {
  const layersToRemove: L.Layer[] = [];

  map.eachLayer((layer) => {
    if (
      isDromapArrowLayer(layer) &&
      (layer as DromapArrowLayer).dromapArrowOwnerId === featureId
    ) {
      layersToRemove.push(layer);
    }
  });

  for (const layer of layersToRemove) {
    map.removeLayer(layer);
  }
}

function removeLineArrowLayers(map: L.Map) {
  const layersToRemove: L.Layer[] = [];

  map.eachLayer((layer) => {
    if (isDromapArrowLayer(layer)) {
      layersToRemove.push(layer);
    }
  });

  for (const layer of layersToRemove) {
    map.removeLayer(layer);
  }
}

function isDromapLineHitboxLayer(
  layer: L.Layer,
): layer is DromapLineHitboxLayer {
  return Boolean((layer as DromapLineHitboxLayer).dromapHitboxOwnerId);
}

function isDromapZoneHatchingLayer(
  layer: L.Layer,
): layer is DromapZoneHatchingLayer {
  return Boolean((layer as DromapZoneHatchingLayer).dromapHatchOwnerId);
}

function removeLineHitboxLayers(map: L.Map) {
  const layersToRemove: L.Layer[] = [];

  map.eachLayer((layer) => {
    if (isDromapLineHitboxLayer(layer)) {
      layersToRemove.push(layer);
    }
  });

  for (const layer of layersToRemove) {
    map.removeLayer(layer);
  }
}

function removeZoneHatchingLayers(map: L.Map) {
  const layersToRemove: L.Layer[] = [];

  map.eachLayer((layer) => {
    if (isDromapZoneHatchingLayer(layer)) {
      layersToRemove.push(layer);
    }
  });

  for (const layer of layersToRemove) {
    map.removeLayer(layer);
  }
}

function isDromapZoneOutlineLayer(
  layer: L.Layer,
): layer is DromapZoneOutlineLayer {
  return Boolean((layer as DromapZoneOutlineLayer).dromapZoneOutlineOwnerId);
}

function removeZoneOutlineLayers(map: L.Map) {
  const layersToRemove: L.Layer[] = [];

  map.eachLayer((layer) => {
    if (isDromapZoneOutlineLayer(layer)) {
      layersToRemove.push(layer);
    }
  });

  for (const layer of layersToRemove) {
    map.removeLayer(layer);
  }
}

function getLineHitboxWeight(feature: DroMapFeature) {
  const weight = feature.properties.style.weight ?? 3;

  return Math.max(
    weight + LINE_SELECTION_HITBOX_EXTRA_WEIGHT,
    LINE_SELECTION_HITBOX_MIN_WEIGHT,
  );
}

function createLineHitboxLayer(
  feature: DroMapFeature,
  paneName?: string,
): L.Polyline | null {
  if (feature.geometry.type !== "LineString") {
    return null;
  }

  const latLngs = feature.geometry.coordinates.map((coordinate) =>
    lngLatToLatLng(coordinate),
  );

  return L.polyline(latLngs, {
    color: "transparent",
    opacity: 1,
    weight: getLineHitboxWeight(feature),
    lineCap: "round",
    lineJoin: "round",
    interactive: true,
    bubblingMouseEvents: false,
    className: "dromap-line-selection-hitbox",
    pmIgnore: true,
    ...(paneName ? { pane: paneName } : {}),
  } as L.PolylineOptions & { pmIgnore: boolean });
}

function syncLineHitboxLayers(
  map: L.Map,
  features: DroMapFeature[],
  paneNamesById: Map<string, string>,
) {
  removeLineHitboxLayers(map);

  for (const feature of features) {
    const hitboxLayer = createLineHitboxLayer(
      feature,
      paneNamesById.get(feature.id),
    );

    if (!hitboxLayer) {
      continue;
    }

    (hitboxLayer as DromapLineHitboxLayer).dromapHitboxOwnerId = feature.id;
    hitboxLayer.addTo(map);
  }
}

function syncZoneHatchingLayers(
  map: L.Map,
  features: DroMapFeature[],
  paneNamesById: Map<string, string>,
  fallbackReferenceZoom: number,
) {
  removeZoneHatchingLayers(map);

  for (const feature of features) {
    if (feature.properties.type !== "zone" ||
      (!getZoneHatchingEnabled(feature) && !getZoneDotsEnabled(feature))) {
      continue;
    }

    const hatchingLayer = createZoneHatchingLeafletLayer(
      feature,
      map,
      L,
      paneNamesById.get(feature.id),
      { referenceZoom: getFeatureVisualReferenceZoom(feature, fallbackReferenceZoom) },
    );

    if (!hatchingLayer) {
      continue;
    }

    (hatchingLayer as DromapZoneHatchingLayer).dromapHatchOwnerId = feature.id;
    hatchingLayer.addTo(map);
  }
}

function syncZoneOutlineLayers(
  map: L.Map,
  features: DroMapFeature[],
  paneNamesById: Map<string, string>,
) {
  removeZoneOutlineLayers(map);

  for (const feature of features) {
    if (feature.properties.type !== "zone") {
      continue;
    }

    const outlineLayer = createAlignedZoneOutlineLeafletLayer(
      feature,
      map,
      L,
      paneNamesById.get(feature.id),
    );

    if (!outlineLayer) {
      continue;
    }

    (outlineLayer as DromapZoneOutlineLayer).dromapZoneOutlineOwnerId =
      feature.id;
    outlineLayer.eachLayer((layer) => {
      (layer as DromapZoneOutlineLayer).dromapZoneOutlineOwnerId = feature.id;
    });
    outlineLayer.addTo(map);
  }
}

function addLineArrowLayersForFeature(
  map: L.Map,
  feature: DroMapFeature,
  paneName: string | undefined,
  fallbackReferenceZoom: number,
) {
  for (const layer of createAttachedFeatureLeafletLayers(feature, map, paneName,
    (attached) => createLayerFromFeature(attached, paneName, map.getZoom(), false),
    getFeatureVisualReferenceZoom(feature, fallbackReferenceZoom),
  )) {
    const branch = layer as DromapArrowLayer;
    branch.dromapArrowOwnerId = feature.id;
    branch.dromapArrowKind = "line-end";
    branch.addTo(map);
  }
  const bodyLayer = createLineArrowBodyLeafletLayer(
    feature,
    map,
    L,
    getPathOptions(feature, {
      interactionOnly: false,
      paneName,
    }),
  );

  if (bodyLayer) {
    const dromapBodyLayer = bodyLayer as DromapArrowLayer;
    dromapBodyLayer.dromapArrowOwnerId = feature.id;
    dromapBodyLayer.dromapArrowKind = "line-body";
    bodyLayer.addTo(map);
  }

  const arrowLayer = createLineArrowLeafletLayer(feature, map, L, paneName);
  if (!arrowLayer) return;

  const dromapArrowLayer = arrowLayer as DromapArrowLayer;
  dromapArrowLayer.dromapArrowOwnerId = feature.id;
  dromapArrowLayer.dromapArrowKind = "line-end";
  if (arrowLayer instanceof L.LayerGroup) {
    arrowLayer.eachLayer((layer) => {
      const arrowPart = layer as DromapArrowLayer;
      arrowPart.dromapArrowOwnerId = feature.id;
      arrowPart.dromapArrowKind = "line-end";
    });
  }
  arrowLayer.addTo(map);
}

function syncLineArrowLayers(
  map: L.Map,
  features: DroMapFeature[],
  paneNamesById: Map<string, string>,
  fallbackReferenceZoom: number,
) {
  removeLineArrowLayers(map);

  for (const feature of features) {
    if (!featureHasDecoratedLineBody(feature) && !feature.properties.lineAttachments?.length) continue;
    addLineArrowLayersForFeature(
      map,
      feature,
      paneNamesById.get(feature.id),
      fallbackReferenceZoom,
    );
  }
}

type LayerWithBringToFront = L.Layer & {
  bringToFront?: () => void;
};

function layerCanBringToFront(layer: L.Layer): layer is LayerWithBringToFront {
  return typeof (layer as LayerWithBringToFront).bringToFront === "function";
}

function applyFeatureLayerDrawOrder(
  map: L.Map,
  featuresByDrawOrder: DroMapFeature[],
  paneNamesById: Map<string, string>,
  activeTool: string,
) {
  const orderIndexByFeatureId = new Map<string, number>();
  const layersByFeatureId = new Map<string, L.Layer[]>();

  featuresByDrawOrder.forEach((feature, index) => {
    orderIndexByFeatureId.set(feature.id, index);

    const paneName = paneNamesById.get(feature.id);
    const pane = paneName ? map.getPane(paneName) : null;

    if (pane) {
      pane.style.zIndex = String(
        Math.min(
          DROMAP_FEATURE_PANE_BASE_Z_INDEX + index * DROMAP_FEATURE_PANE_STEP,
          DROMAP_FEATURE_PANE_MAX_Z_INDEX,
        ),
      );
      pane.style.pointerEvents = getPanePointerEventsForTool(activeTool);
    }
  });

  map.eachLayer((layer) => {
    const ownerId = getLayerDrawOrderOwnerId(layer);

    if (!ownerId || !orderIndexByFeatureId.has(ownerId)) {
      return;
    }

    const currentLayers = layersByFeatureId.get(ownerId) ?? [];
    currentLayers.push(layer);
    layersByFeatureId.set(ownerId, currentLayers);

    if (layer instanceof L.Marker) {
      layer.setZIndexOffset(0);
    }
  });

  for (const feature of featuresByDrawOrder) {
    const layers = layersByFeatureId.get(feature.id) ?? [];

    for (const layer of layers) {
      if (layerCanBringToFront(layer)) {
        layer.bringToFront?.();
      }
    }
  }
}

function getPathOptions(
  feature: DroMapFeature,
  options: { interactionOnly?: boolean; paneName?: string } = {},
): L.PathOptions {
  const style = feature.properties.style;
  const shouldHideFullArrowLine =
    options.interactionOnly === true && featureHasDecoratedLineBody(feature);

  const displayOpacity = featureHasLineArrow(feature)
    ? getLineArrowStyle(feature).opacity
    : (style.opacity ?? 1);

  const isZone = feature.properties.type === "zone";
  const zoneStrokeOpacity = isZone
    ? getZoneVisibleStrokeOpacity(feature)
    : displayOpacity;
  const zoneFillOpacity = isZone ? getZoneVisibleFillOpacity(feature) : 0;
  const useAlignedZoneOutline = isZone && shouldUseAlignedZoneOutline(feature);

  return {
    color: style.color ?? "#e63946",
    opacity:
      shouldHideFullArrowLine || useAlignedZoneOutline ? 0 : zoneStrokeOpacity,
    weight:
      getZoneStrokeEnabled(feature) && !useAlignedZoneOutline
        ? (style.weight ?? 3)
        : 0,
    stroke:
      !isZone || (getZoneStrokeEnabled(feature) && !useAlignedZoneOutline),
    fill: isZone ? true : false,
    fillColor: style.fillColor ?? style.color ?? "#e63946",
    fillOpacity: zoneFillOpacity,
    dashArray: useAlignedZoneOutline ? undefined : getLeafletDashArray(feature),
    lineCap: "round",
    lineJoin: "round",
    className: "dromap-selectable-layer",
    ...(options.paneName ? { pane: options.paneName } : {}),
  };
}

function createTextIcon(feature: DroMapFeature, currentZoom: number, interactive: boolean) {
  const referenceZoom = getTextFeatureReferenceZoom(feature, currentZoom);
  const renderedText = createTextDivIconRender(feature, {
    scale: getTextMapZoomScale(currentZoom, referenceZoom),
    minWidth: 56,
    maxWidth: 520,
  });

  return L.divIcon({
    className: interactive ? "dromap-text-icon" : "",
    iconSize: [renderedText.width, renderedText.height],
    iconAnchor: [renderedText.anchorX, renderedText.anchorY],
    html: renderedText.html,
  });
}

function createPointIcon(feature: DroMapFeature, currentZoom: number, interactive = true) {
  if (feature.properties.type === "text") {
    return createTextIcon(feature, currentZoom, interactive);
  }

  return createMarkerLeafletIcon(feature, L, { interactiveShape: interactive });
}

type DromapFeatureMapLabelLayer = L.Marker & {
  dromapFeatureMapLabelOwnerId?: string;
};

function getLayerDragPreviewOwnerId(layer: L.Layer) {
  return (
    (layer as DromapArrowLayer).dromapArrowOwnerId ??
    (layer as DromapLineHitboxLayer).dromapHitboxOwnerId ??
    (layer as DromapZoneHatchingLayer).dromapHatchOwnerId ??
    (layer as DromapZoneOutlineLayer).dromapZoneOutlineOwnerId ??
    (layer as DromapFeatureMapLabelLayer).dromapFeatureMapLabelOwnerId
  );
}

function translateDragPreviewLayer(map: L.Map, layer: L.Layer, offset: FeatureBodyDragPreviewDetail) {
  const translate = (point: L.LatLng) => translateFeatureDragLatLng(map, point, offset);
  type LatLngs = L.LatLng | LatLngs[];
  const translatePath = (value: LatLngs): LatLngs =>
    Array.isArray(value) ? value.map(translatePath) : translate(value);

  if (layer instanceof L.Marker) {
    layer.setLatLng(translate(layer.getLatLng()));
  } else if (layer instanceof L.Polyline) {
    layer.setLatLngs(translatePath(layer.getLatLngs()) as L.LatLngExpression[]);
  } else if (layer instanceof L.ImageOverlay) {
    const bounds = layer.getBounds();
    layer.setBounds(L.latLngBounds(translate(bounds.getSouthWest()), translate(bounds.getNorthEast())));
  }
}

function ensureFeatureMapLabelPane(map: L.Map, featureCount: number) {
  const pane =
    map.getPane(DROMAP_FEATURE_LABEL_PANE) ??
    map.createPane(DROMAP_FEATURE_LABEL_PANE);
  const highestFeaturePaneZIndex =
    DROMAP_FEATURE_PANE_BASE_Z_INDEX +
    Math.max(0, featureCount - 1) * DROMAP_FEATURE_PANE_STEP;

  // Les étiquettes doivent rester au-dessus de tous les objets, y compris
  // quand un calque converti contient des milliers d'entités et donc beaucoup
  // de panes d'ordre distinctes.
  pane.style.zIndex = String(
    Math.min(
      highestFeaturePaneZIndex + DROMAP_FEATURE_LABEL_PANE_Z_INDEX_GAP,
      19_900,
    ),
  );
  // Le pane reste transparent aux événements ; seule l’icône sélectionnée
  // réactive pointer-events pour permettre son glisser-déposer.
  pane.style.pointerEvents = "none";

  return DROMAP_FEATURE_LABEL_PANE;
}

function measureFeatureMapLabelTextWidth(text: string, fontSize: number) {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");

  if (!context) {
    return text.length * fontSize * 0.58;
  }

  context.font = `700 ${fontSize}px ${getDromapRuntimeFontFamily()}`;
  return context.measureText(text).width;
}

function createFeatureMapLabelIcon(
  layout: ReturnType<typeof createFeatureMapLabelScreenLayouts> extends Map<
    string,
    infer T
  >
    ? T
    : never,
  draggable: boolean,
  outlineWidth: number,
) {
  const content = document.createElement("span");
  content.className = "dromap-feature-map-label";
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

  return L.divIcon({
    className: draggable
      ? "dromap-feature-map-label-icon dromap-feature-map-label-icon--draggable"
      : "dromap-feature-map-label-icon",
    html: content,
    iconSize: [layout.width, layout.height],
    iconAnchor: [layout.width / 2, layout.height / 2],
  });
}

function removeFeatureMapLabelLayers(map: L.Map) {
  const layersToRemove: L.Layer[] = [];

  map.eachLayer((layer) => {
    if ((layer as DromapFeatureMapLabelLayer).dromapFeatureMapLabelOwnerId) {
      layersToRemove.push(layer);
    }
  });

  for (const layer of layersToRemove) {
    map.removeLayer(layer);
  }
}

function clearLegacyFeatureMapLabel(layer: L.Layer) {
  const tooltipLayer = layer as L.Layer & {
    unbindTooltip?: () => L.Layer;
  };

  tooltipLayer.unbindTooltip?.();
}

function syncFeatureMapLabelLayers(
  map: L.Map,
  features: DroMapFeature[],
  workspaceBounds: WorkspaceBounds | null,
  showAllGeoJsonFeatureLabels: boolean,
  showAllFeatureLabels: boolean,
  labelScale: number,
  selectedFeatureId: string | null,
  activeTool: string,
  layers: ReturnType<typeof useEditorLayersStore.getState>["layers"],
  outlineWidth: number,
) {
  removeFeatureMapLabelLayers(map);
  const paneName = ensureFeatureMapLabelPane(map, features.length);
  const mapSize = map.getSize();
  const currentZoom = map.getZoom();
  const visibleLabelFeatures = features.filter((feature) =>
    shouldShowFeatureMapLabel(
      feature,
      showAllGeoJsonFeatureLabels,
      showAllFeatureLabels,
    ),
  );
  const requests = visibleLabelFeatures.flatMap((feature) => {
    const label = getFeatureMapLabelText(feature);
    const anchor = getFeatureMapLabelAnchor(feature, workspaceBounds);

    if (!label || !anchor) {
      return [];
    }

    const point = map.latLngToContainerPoint([anchor.lat, anchor.lng]);
    const manualOffset = getFeatureMapLabelManualOffsetAtZoom(
      feature,
      currentZoom,
    );

    return [
      {
        feature,
        text: label,
        anchorX: point.x,
        anchorY: point.y,
        labelScale: labelScale * getFeatureMapLabelScale(feature),
        markerRadius:
          feature.geometry.type === "Point" &&
          feature.properties.type === "marker"
            ? getFeatureMarkerSize(feature) / 2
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
            FEATURE_MAP_LABEL_MAX_WIDTH_PX * labelScale * getFeatureMapLabelScale(feature),
            mapSize.x * 0.34,
          ),
        ),
      },
    ];
  });
  const markerObstacles = features.flatMap((feature) => {
    if (
      feature.geometry.type !== "Point" ||
      feature.properties.type !== "marker"
    ) {
      return [];
    }

    const point = map.latLngToContainerPoint([
      feature.geometry.coordinates[1],
      feature.geometry.coordinates[0],
    ]);

    return [
      {
        featureId: feature.id,
        centerX: point.x,
        centerY: point.y,
        radius: getFeatureMarkerSize(feature) / 2,
      },
    ];
  });
  const layouts = createFeatureMapLabelScreenLayouts(
    requests,
    { x: 0, y: 0, width: mapSize.x, height: mapSize.y },
    measureFeatureMapLabelTextWidth,
    markerObstacles,
    getWorkspaceLabelViewport(workspaceBounds, (coordinates) => map.latLngToContainerPoint(coordinates)),
  );

  const resolvedOffsets: Record<string, { x: number; y: number }> = {};

  for (const request of requests) {
    const layout = layouts.get(request.feature.id);

    if (!layout) {
      continue;
    }

    resolvedOffsets[request.feature.id] = {
      x: layout.offsetX,
      y: layout.offsetY,
    };

    const canDragLabel =
      selectedFeatureId === request.feature.id &&
      !request.feature.properties.featureGroupId &&
      shouldUseInteractiveFeatureHitboxes(activeTool) &&
      !isFeatureEffectivelyLocked(request.feature, layers);
    const labelCenterLatLng = map.containerPointToLatLng([
      layout.centerX,
      layout.centerY,
    ]);
    const labelLayer = L.marker(labelCenterLatLng, {
      icon: createFeatureMapLabelIcon(layout, canDragLabel, outlineWidth),
      pane: paneName,
      title: canDragLabel ? "Glisser pour déplacer l’étiquette" : undefined,
      interactive: canDragLabel,
      draggable: canDragLabel,
      keyboard: false,
      bubblingMouseEvents: false,
      autoPan: false,
    }) as DromapFeatureMapLabelLayer;

    labelLayer.dromapFeatureMapLabelOwnerId = request.feature.id;

    if (canDragLabel) {
      labelLayer.on("add", () => {
        const element = labelLayer.getElement();
        if (element) {
          L.DomEvent.disableClickPropagation(element);
          L.DomEvent.disableScrollPropagation(element);
        }
      });
      labelLayer.on("dragstart", () => {
        map.getContainer().classList.add("dromap-label-dragging");
      });
      labelLayer.on("dragend", () => {
        map.getContainer().classList.remove("dromap-label-dragging");
        const latestFeature = useEditorFeaturesStore
          .getState()
          .features.find((feature) => feature.id === request.feature.id);

        if (
          !latestFeature ||
          isFeatureEffectivelyLocked(
            latestFeature,
            useEditorLayersStore.getState().layers,
          )
        ) {
          return;
        }

        const latestAnchor = getFeatureMapLabelAnchor(
          latestFeature,
          useEditorWorkspaceStore.getState().workspaceBounds,
        );
        if (!latestAnchor) {
          return;
        }

        const anchorPoint = map.latLngToContainerPoint([
          latestAnchor.lat,
          latestAnchor.lng,
        ]);
        const labelPoint = map.latLngToContainerPoint(labelLayer.getLatLng());
        const offsetX = labelPoint.x - anchorPoint.x;
        const offsetY = labelPoint.y - anchorPoint.y;
        const referenceZoom = map.getZoom();

        useEditorFeaturesStore
          .getState()
          .updateFeatureWithHistory(request.feature.id, (feature) => ({
            ...feature,
            properties: {
              ...feature.properties,
              mapLabelOffset: {
                x: offsetX,
                y: offsetY,
                referenceZoom,
              },
            },
          }));
      });
    }

    labelLayer.addTo(map);
  }

  return resolvedOffsets;
}

function lngLatToLatLng(coordinates: [number, number]): L.LatLngExpression {
  const [lng, lat] = coordinates;
  return [lat, lng];
}

function createLayerFromFeature(
  feature: DroMapFeature,
  paneName: string | undefined,
  currentZoom: number,
  interactive = true,
): L.Layer | null {
  const geometry = feature.geometry;

  if (geometry.type === "Point") {
    return L.marker(lngLatToLatLng(geometry.coordinates), {
      icon: createPointIcon(feature, currentZoom, interactive),
      ...(paneName ? { pane: paneName } : {}),
    });
  }

  if (geometry.type === "LineString") {
    const latLngs = geometry.coordinates.map((coordinate) =>
      lngLatToLatLng(coordinate),
    );

    return L.polyline(
      latLngs,
      { ...getPathOptions(feature, {
        interactionOnly: featureHasDecoratedLineBody(feature),
        paneName,
      }), smoothFactor: feature.properties.lineVariant === "curved" ? 0 : 1 },
    );
  }

  if (geometry.type === "Polygon") {
    const rings = geometry.coordinates.map((ring) =>
      ring.map((coordinate) => lngLatToLatLng(coordinate)),
    );

    return L.polygon(rings, getPathOptions(feature, { paneName }));
  }

  return null;
}

function updateExistingLayerFromFeature(
  layer: L.Layer,
  feature: DroMapFeature,
  paneName: string | undefined,
  currentZoom: number,
  updateGeometry: boolean,
  updateStyle: boolean,
): boolean {
  if (!layerUsesExpectedPane(layer, paneName)) {
    return false;
  }

  const geometry = feature.geometry;

  if (geometry.type === "Point" && layer instanceof L.Marker) {
    if (updateGeometry) {
      layer.setLatLng(lngLatToLatLng(geometry.coordinates));
    }
    if (updateStyle) layer.setIcon(createPointIcon(feature, currentZoom));
    if (updateGeometry) refreshGeomanEditHandles(layer);
    return true;
  }

  if (geometry.type === "LineString" && layer instanceof L.Polyline) {
    if (updateGeometry) {
      layer.setLatLngs(geometry.coordinates.map(lngLatToLatLng));
      refreshGeomanEditHandles(layer);
    }
    if (updateStyle) {
      layer.setStyle(getPathOptions(feature, { interactionOnly: featureHasDecoratedLineBody(feature), paneName }));
    }
    return true;
  }

  if (geometry.type === "Polygon" && layer instanceof L.Polygon) {
    if (updateGeometry) {
      layer.setLatLngs(geometry.coordinates.map((ring) => ring.map(lngLatToLatLng)));
      refreshGeomanEditHandles(layer);
    }
    if (updateStyle) layer.setStyle(getPathOptions(feature, { paneName }));
    return true;
  }

  return false;
}

export function FeaturesStoreRenderer() {
  const map = useMap();
  const featureLayersByIdRef = useRef(new Map<string, L.Layer>());
  const appliedFeaturesRef = useRef(new WeakMap<L.Layer, DroMapFeature>());
  const previousStyleContextRef = useRef<readonly unknown[]>([]);
  const derivedContextRef = useRef<readonly unknown[]>([]);
  const hatchingContextRef = useRef<readonly unknown[]>([]);
  const derivedLayersByFeatureIdRef = useRef(
    new Map<string, Set<L.Layer>>(),
  );

  const features = useFeaturesWithSettingsPreview();
  const markerCatalog = useMarkerSymbolCatalog(features.some(featureNeedsMarkerSymbolCatalog));
  const layers = useEditorLayersStore((state) => state.layers);
  const customMarkers = useEditorCustomMarkersStore((state) => state.customMarkers);
  const activeTool = useEditorToolStore((state) => state.activeTool);
  const workspaceBounds = useEditorWorkspaceStore(
    (state) => state.workspaceBounds,
  );
  const workspaceBasemapBaseZoom = useEditorWorkspaceStore(
    (state) => state.workspaceBasemapBaseZoom,
  );
  const showAllFeatureLabels = useEditorMapLabelsStore(
    (state) => state.showAllFeatureLabels,
  );
  const showAllGeoJsonFeatureLabels = useEditorMapLabelsStore(
    (state) => state.showAllGeoJsonFeatureLabels,
  );
  const featureMapLabelScale = useEditorMapLabelsStore(
    (state) => state.featureMapLabelScale,
  );
  const featureMapLabelOutlineWidth = useEditorMapLabelsStore(
    (state) => state.featureMapLabelOutlineWidth,
  );
  const selectedFeatureId = useEditorSelectionStore(
    (state) => state.selectedFeatureId,
  );
  const { t } = useLanguage();
  const visible = useMemo(() => getRenderableFeaturesForLayers(features, layers, { workspaceBounds }),
    [features, layers, workspaceBounds]);
  const view = useClusterView(visible);
  const sourceFeaturesByDrawOrder = useMemo(() => getFeaturesByDrawOrder(
    view.members.size ? view.features.filter(f => !view.members.has(f.id)) : visible,
  ), [view, visible]);

  useEffect(() => {
    if (!view.members.size) return;
    const group = L.layerGroup().addTo(map);
    const paneName = "dromap-grouped-objects";
    const pane = placeFeaturePane(map, paneName, false);
    pane.style.zIndex = String(DROMAP_FEATURE_PANE_MAX_Z_INDEX + 1);
    pane.style.pointerEvents = "none";
    for (const f of view.features) {
      const members = view.members.get(f.id);
      if (!members || f.geometry.type !== "Point") continue;
      const [lng, lat] = f.geometry.coordinates;
      const badge = f.properties.style.clusterBadge;
      if (badge?.heat) {
        const image = heatImage(badge.heat);
        group.addLayer(L.imageOverlay(image.canvas.toDataURL(), [
          [image.south, image.west], [image.north, image.east],
        ], { pane: paneName, opacity: f.properties.style.opacity, interactive: false, pmIgnore: true }));
        continue;
      }
      const title = badge?.objects
        ? members.length === 1 ? t("1 objet") : t("{0} objets", members.length)
        : members.length === 1 ? t("1 marqueur") : t("{0} marqueurs", members.length);
      const marker = L.marker([lat,lng], {
        pane: paneName, icon: createMarkerLeafletIcon(f,L), title, pmIgnore: true, bubblingMouseEvents: false,
      }).addTo(group);
      marker.bindPopup(() => {
        const list = document.createElement("div");
        list.style.cssText = "max-height:220px;overflow:auto;min-width:170px";
        const heading = document.createElement("strong");
        heading.textContent = title;
        list.append(heading);
        for (const member of members) {
          const row = document.createElement("div");
          const [x,y] = member.geometry.coordinates;
          row.textContent = (member.properties.label || member.id) + " · " + y.toFixed(5) + ", " + x.toFixed(5);
          list.append(row);
        }
        return list;
      });
    }
    return () => { group.remove(); };
  }, [map, view, t]);
  const sourceFeaturesById = useMemo(() => new Map(
    features.map((feature) => [feature.id, feature]),
  ), [features]);

  useEffect(() => {
    const container = map.getContainer();
    const enabledClass = "dromap-feature-hitboxes-enabled";
    container.classList.toggle(enabledClass, shouldUseInteractiveFeatureHitboxes(activeTool));
    return () => container.classList.remove(enabledClass);
  }, [activeTool, map]);

  useEffect(() => {
    const featureLayersById = featureLayersByIdRef.current;
    const derivedLayersByFeatureId = derivedLayersByFeatureIdRef.current;
    const observedLayers = new Set<L.Layer>();

    const unregisterLayer = (layer: L.Layer) => {
      const featureId = getLayerFeatureId(layer);

      if (featureId && featureLayersById.get(featureId) === layer) {
        featureLayersById.delete(featureId);
      }

      const ownerId = getLayerDragPreviewOwnerId(layer);
      const ownedLayers = ownerId
        ? derivedLayersByFeatureId.get(ownerId)
        : null;

      if (ownerId && ownedLayers) {
        ownedLayers.delete(layer);

        if (ownedLayers.size === 0) {
          derivedLayersByFeatureId.delete(ownerId);
        }
      }
    };

    const registerLayer = (layer: L.Layer) => {
      const featureId = getLayerFeatureId(layer);
      if (!featureId) return;

      const previousLayer = featureLayersById.get(featureId);
      if (
        previousLayer &&
        previousLayer !== layer &&
        map.hasLayer(previousLayer)
      ) {
        map.removeLayer(previousLayer);
      }

      featureLayersById.set(featureId, layer);
    };

    const registerDerivedLayer = (layer: L.Layer) => {
      const ownerId = getLayerDragPreviewOwnerId(layer);
      if (!ownerId) return;

      const ownedLayers = derivedLayersByFeatureId.get(ownerId) ?? new Set();
      ownedLayers.add(layer);
      derivedLayersByFeatureId.set(ownerId, ownedLayers);
    };

    const handleFeatureIdSet: L.LeafletEventHandlerFn = (event) => {
      registerLayer(event.target as L.Layer);
    };

    const observeLayer = (layer: L.Layer) => {
      if (observedLayers.has(layer)) return;

      observedLayers.add(layer);
      layer.on(DROMAP_FEATURE_ID_SET_EVENT, handleFeatureIdSet);
      registerLayer(layer);
      registerDerivedLayer(layer);
    };

    const forgetLayer = (layer: L.Layer) => {
      if (observedLayers.delete(layer)) {
        layer.off(DROMAP_FEATURE_ID_SET_EVENT, handleFeatureIdSet);
      }

      unregisterLayer(layer);
    };

    const handleLayerAdd = (event: L.LayerEvent) => {
      observeLayer(event.layer);
    };

    const handleLayerRemove = (event: L.LayerEvent) => {
      forgetLayer(event.layer);
    };

    // Une seule passe initialise l'index pour les couches déjà présentes.
    // Les ajouts, suppressions et identifiants assignés après layeradd sont
    // ensuite suivis de façon incrémentale.
    map.eachLayer(observeLayer);
    map.on("layeradd", handleLayerAdd);
    map.on("layerremove", handleLayerRemove);

    return () => {
      map.off("layeradd", handleLayerAdd);
      map.off("layerremove", handleLayerRemove);

      for (const layer of observedLayers) {
        layer.off(DROMAP_FEATURE_ID_SET_EVENT, handleFeatureIdSet);
      }

      observedLayers.clear();
      featureLayersById.clear();
      derivedLayersByFeatureId.clear();
      derivedContextRef.current = [];
      hatchingContextRef.current = [];
      removeFeatureMapLabelLayers(map);
      removeLineArrowLayers(map);
      removeLineHitboxLayers(map);
      removeZoneHatchingLayers(map);
      removeZoneOutlineLayers(map);
    };
  }, [map]);

  useEffect(() => {
    const featureLayersById = featureLayersByIdRef.current;
    const derivedLayersByFeatureId = derivedLayersByFeatureIdRef.current;
    const appliedFeatures = appliedFeaturesRef.current;
    const featureIds = new Set(sourceFeaturesByDrawOrder.map((feature) => feature.id));
    const fallbackReferenceZoom =
      typeof workspaceBasemapBaseZoom === "number" &&
      Number.isFinite(workspaceBasemapBaseZoom)
        ? workspaceBasemapBaseZoom
        : map.getZoom();

    const getCurrentFeatureMapLabelScale = () =>
      clampFeatureMapLabelRenderScale(
        getTextMapZoomScale(map.getZoom(), fallbackReferenceZoom) *
          featureMapLabelScale,
      );

    let displayZoom: number | undefined;
    let displayFeaturesByDrawOrder: DroMapFeature[] = [];
    const renderAtCurrentZoom = () => {
      const currentZoom = map.getZoom();
      if (displayZoom !== currentZoom) {
        displayZoom = currentZoom;
        displayFeaturesByDrawOrder = sourceFeaturesByDrawOrder.map((feature) =>
          scaleFeatureForVisualZoom(feature, currentZoom, fallbackReferenceZoom, { scaleText: false }),
        );
      }
      const styleContext = [currentZoom, fallbackReferenceZoom, layers, markerCatalog, customMarkers, getDromapRuntimeFontFamily()];
      const styleContextChanged = styleContext.some((value, index) => value !== previousStyleContextRef.current[index]);
      previousStyleContextRef.current = styleContext;
      const paneNamesById = getFeaturePaneNamesById(
        map,
        displayFeaturesByDrawOrder,
        activeTool,
      );
      const pixelOrigin = map.getPixelOrigin();
      const hitboxesEnabled = shouldUseInteractiveFeatureHitboxes(activeTool);
      const derivedContext = [sourceFeaturesByDrawOrder, currentZoom, fallbackReferenceZoom, pixelOrigin.x, pixelOrigin.y, hitboxesEnabled, markerCatalog];
      const updateDerivedLayers = derivedContext.some((value, index) => value !== derivedContextRef.current[index]);
      derivedContextRef.current = derivedContext;
      const hatchingContext = [sourceFeaturesByDrawOrder, workspaceBasemapBaseZoom];
      const updateHatching = hatchingContext.some((value, index) => value !== hatchingContextRef.current[index]);
      hatchingContextRef.current = hatchingContext;

      for (const [featureId, layer] of Array.from(featureLayersById)) {
        if (!featureIds.has(featureId)) {
          map.removeLayer(layer);
        }
      }

      if (updateDerivedLayers) {
        if (hitboxesEnabled) {
          syncLineHitboxLayers(map, displayFeaturesByDrawOrder, paneNamesById);
        } else {
          removeLineHitboxLayers(map);
        }
      }

      for (const feature of displayFeaturesByDrawOrder) {
        const sourceFeature = sourceFeaturesById.get(feature.id) ?? feature;
        const indexedLayer = featureLayersById.get(feature.id);
        const existingLayer =
          indexedLayer && map.hasLayer(indexedLayer) ? indexedLayer : null;

        if (indexedLayer && !existingLayer) {
          featureLayersById.delete(feature.id);
        }

        if (existingLayer) {
          const previousFeature = appliedFeatures.get(existingLayer);
          const styleWasSynced = consumeSyncedFeatureStyle(existingLayer);
          const updated = updateExistingLayerFromFeature(
            existingLayer,
            feature,
            paneNamesById.get(feature.id),
            currentZoom,
            previousFeature?.geometry !== sourceFeature.geometry,
            previousFeature?.properties !== sourceFeature.properties || styleContextChanged || styleWasSynced,
          );

          if (updated) {
            appliedFeatures.set(existingLayer, sourceFeature);
            clearLegacyFeatureMapLabel(existingLayer);
            continue;
          }

          map.removeLayer(existingLayer);
        }

        const layer = createLayerFromFeature(
          feature,
          paneNamesById.get(feature.id),
          currentZoom,
        );

        if (!layer) {
          continue;
        }

        setLayerFeatureId(layer, feature.id);
        clearLegacyFeatureMapLabel(layer);
        bindLayerGeomanEvents(layer);
        layer.addTo(map);
        featureLayersById.set(feature.id, layer);
        appliedFeatures.set(layer, sourceFeature);
      }

      const currentFeatureMapLabelRenderScale =
        getCurrentFeatureMapLabelScale();

      const resolvedFeatureMapLabelOffsets = syncFeatureMapLabelLayers(
        map,
        displayFeaturesByDrawOrder,
        workspaceBounds,
        showAllGeoJsonFeatureLabels,
        showAllFeatureLabels,
        currentFeatureMapLabelRenderScale,
        selectedFeatureId,
        activeTool,
        layers,
        featureMapLabelOutlineWidth,
      );

      useEditorMapLabelsStore
        .getState()
        .setEditorFeatureMapLabelRenderContext(
          currentFeatureMapLabelRenderScale,
          currentZoom,
          resolvedFeatureMapLabelOffsets,
        );
      if (updateDerivedLayers) {
        syncLineArrowLayers(map, displayFeaturesByDrawOrder, paneNamesById, fallbackReferenceZoom);
      }
      if (updateHatching) {
        syncZoneHatchingLayers(map, sourceFeaturesByDrawOrder, paneNamesById, fallbackReferenceZoom);
      }
      if (updateDerivedLayers) {
        syncZoneOutlineLayers(map, displayFeaturesByDrawOrder, paneNamesById);
      }
      applyFeatureLayerDrawOrder(
        map,
        displayFeaturesByDrawOrder,
        paneNamesById,
        activeTool,
      );
    };

    const handleFeatureGeometryPreview = (event: Event) => {
      const detail = (event as CustomEvent<{
        featureId?: string;
        geometry?: DroMapFeature["geometry"];
      }>).detail;
      const featureId = detail?.featureId;
      const geometry = detail?.geometry;

      if (!featureId || !geometry) {
        return;
      }

      const sourceFeature = sourceFeaturesByDrawOrder.find(
        (feature) => feature.id === featureId,
      );
      if (
        !sourceFeature ||
        sourceFeature.geometry.type !== geometry.type ||
        (!featureHasDecoratedLineBody(sourceFeature) && !sourceFeature.properties.lineAttachments?.length)
      ) {
        return;
      }

      const previewFeature = scaleFeatureForVisualZoom(
        {
          ...sourceFeature,
          geometry,
        },
        map.getZoom(),
        fallbackReferenceZoom,
        { scaleText: false },
      );

      // Pendant le déplacement d'un sommet, la polyline Geoman invisible se
      // met déjà à jour. On ne remplace ici que les couches visibles dérivées
      // (corps coupé + pointe) afin que la flèche suive la poignée en direct.
      derivedContextRef.current = [];
      removeLineArrowLayersForFeature(map, featureId);
      addLineArrowLayersForFeature(
        map,
        previewFeature,
        getFeaturePaneName(featureId),
        fallbackReferenceZoom,
      );
    };

    const handleFeatureBodyDragPreview = (event: Event) => {
      const detail = (event as CustomEvent<FeatureBodyDragPreviewDetail>)
        .detail;
      const featureId = detail?.featureId;
      if (!featureId) return;

      const primaryLayer = featureLayersById.get(featureId);

      if (
        primaryLayer &&
        primaryLayer !== detail.sourceLayer &&
        map.hasLayer(primaryLayer)
      ) {
        appliedFeatures.delete(primaryLayer);
        translateDragPreviewLayer(map, primaryLayer, detail);
      }

      const derivedLayers = derivedLayersByFeatureId.get(featureId);
      if (derivedLayers) {
        derivedContextRef.current = [];
        hatchingContextRef.current = [];
        for (const derivedLayer of derivedLayers) {
          if (
            derivedLayer !== detail.sourceLayer &&
            map.hasLayer(derivedLayer)
          ) {
            translateDragPreviewLayer(map, derivedLayer, detail);
          }
        }
      }

      if (detail.refreshEditHandles && primaryLayer) {
        refreshGeomanEditHandles(primaryLayer);
      }
    };

    renderAtCurrentZoom();

    const pointMarkers = sourceFeaturesByDrawOrder.filter((feature) =>
      feature.geometry.type === "Point" && feature.properties.type === "marker",
    );
    const scaleMarkersDuringZoom = (event: L.LeafletEvent) => {
      const zoom = getLeafletEventZoom(map, event);
      for (const feature of pointMarkers) {
        const layer = featureLayersById.get(feature.id);
        if (!(layer instanceof L.Marker)) continue;
        const scale = getFeatureVisualScale(feature, zoom, fallbackReferenceZoom);
        scaleLeafletPointArtwork(layer, feature, scale);
      }
    };

    let renderFrame: number | null = null;
    const scheduleRender = () => {
      if (renderFrame !== null) return;
      renderFrame = window.requestAnimationFrame(() => {
        renderFrame = null;
        renderAtCurrentZoom();
      });
    };
    const finishZoom = () => {
      if (renderFrame !== null) window.cancelAnimationFrame(renderFrame);
      renderFrame = null;
      renderAtCurrentZoom();
    };
    map.on("zoom zoomanim", scaleMarkersDuringZoom);
    map.on("zoomend", finishZoom);
    map.on("moveend resize", scheduleRender);
    window.addEventListener(
      "dromap:feature-geometry-preview",
      handleFeatureGeometryPreview,
    );
    window.addEventListener(
      DROMAP_FEATURE_BODY_DRAG_PREVIEW_EVENT,
      handleFeatureBodyDragPreview,
    );

    return () => {
      map.off("zoom zoomanim", scaleMarkersDuringZoom);
      map.off("zoomend", finishZoom);
      map.off("moveend resize", scheduleRender);
      if (renderFrame !== null) window.cancelAnimationFrame(renderFrame);
      window.removeEventListener(
        "dromap:feature-geometry-preview",
        handleFeatureGeometryPreview,
      );
      window.removeEventListener(
        DROMAP_FEATURE_BODY_DRAG_PREVIEW_EVENT,
        handleFeatureBodyDragPreview,
      );
    };
  }, [
    sourceFeaturesByDrawOrder,
    sourceFeaturesById,
    layers,
    activeTool,
    markerCatalog,
    customMarkers,
    map,
    workspaceBounds,
    workspaceBasemapBaseZoom,
    showAllGeoJsonFeatureLabels,
    showAllFeatureLabels,
    featureMapLabelScale,
    featureMapLabelOutlineWidth,
    selectedFeatureId,
  ]);

  return (
    <style>{`
      .dromap-editor-map .dromap-marker-outline-hitbox {
        pointer-events: none !important;
      }

      .dromap-editor-map.dromap-feature-hitboxes-enabled:not(.dromap-placement-mode-active)
        .dromap-marker-outline-hitbox.leaflet-interactive .dromap-custom-marker-hit-target {
        pointer-events: visiblePainted;
      }

      .dromap-feature-map-label-icon {
        border: 0 !important;
        background: transparent !important;
        pointer-events: none !important;
      }

      .dromap-feature-map-label-icon--draggable {
        pointer-events: auto !important;
        cursor: grab !important;
      }

      .dromap-feature-map-label-icon--draggable::after {
        content: "";
        position: absolute;
        left: -6px;
        bottom: -6px;
        width: 14px;
        height: 14px;
        border: 1px solid white;
        border-radius: 50%;
        background: #2563eb url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' fill='none' stroke='white' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M8 1v14M1 8h14M5.5 3.5 8 1l2.5 2.5m-5 9L8 15l2.5-2.5m2-7L15 8l-2.5 2.5m-9-5L1 8l2.5 2.5'/%3E%3C/svg%3E") center / 10px 10px no-repeat;
        box-shadow: 0 1px 3px rgb(15 23 42 / 25%);
      }

      .dromap-feature-map-label-icon--draggable:active,
      .dromap-label-dragging .dromap-feature-map-label-icon--draggable {
        cursor: grabbing !important;
      }

      .dromap-feature-map-label {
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
        /* Les retours sont déjà calculés par feature-map-labels.ts. Le DOM
           doit respecter ces lignes sans en créer d'autres selon ses propres
           arrondis de métriques de police. */
        white-space: pre;
        overflow-wrap: normal;
        word-break: normal;
        writing-mode: horizontal-tb;
        pointer-events: none !important;
        user-select: none;
      }
    `}</style>
  );
}
