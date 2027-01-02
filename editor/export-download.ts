"use client";
import { heatImage } from "@/lib/dromap/cluster-heat";
import { cloneJsonValue, isRecord, getRecordValue, parseWorkspaceBounds, parseCoordinatePosition, parseLineCoordinates, parseDromapMarkerSymbol } from "./project-file-import";
import { validateExportGeometry } from "./export-validation";

import { isCurvedLineFeature, getCurvedLegendPoints, readCurveHandleIndices } from "@/lib/dromap/curved-line";
import {
  isFreehandLineFeature,
  type DroMapFeature,
} from "@/lib/dromap/feature";
import { getFeaturesByDrawOrder } from "@/lib/dromap/feature-order";
import {
  getFeatureVisualScaleForStaticRender,
  getMarkerSizeForVisualScale,
  getVisualZoomScale,
} from "@/lib/dromap/feature-visual-scale";
import type { WorkspaceBounds } from "@/lib/dromap/workspace-bounds";
import { drawInsetDelimitations, drawInsetFrame, drawInsetTitle, getInsetRect, type DromapMapInset } from "@/lib/dromap/map-insets";
import { getDefaultDromapEditorExportSettings } from "@/lib/dromap/editor-project-persistence";
import type { DromapCreatorCreditPosition } from "@/lib/dromap/publications";
import type { NatoMarkerPresets } from "@/lib/dromap/nato-marker-style";
import type {
  ExportFormat,
  ExportLegendMapPosition,
  ExportMapElementCustomPosition,
  ExportLegendPosition,
  ExportLegendCustomEntry,
  ExportLegendSymbolStyle,
  ExportMapElementPosition,
  ExportMapTitlePlacement,
  ExportPageTitleAlignment,
  ExportNorthArrowStyle,
  ExportScaleBarStyle,
} from "@/stores/editor-export";
import { getRenderableFeaturesForLayers, type DroMapLayer } from "@/stores/editor-layers";
import {
  setTransientCustomMarkers,
  useEditorCustomMarkersStore,
  type DroMapCustomMarkerDefinition,
} from "@/stores/editor-custom-markers";
import {
  getGeoJsonLayerLoadedDisplayData,
  getRenderableGeoJsonLayers,
  type DromapGeoJsonFeature,
  type DromapGeoJsonGeometry,
  type DromapGeoJsonLayer,
} from "@/stores/editor-geojson-layers";

import type { DromapCreditsPlacement } from "@/lib/dromap/preferences";
import { drawCompositionCredits, getCompositionCredits, getCompositionCreditsLayout } from "./export-attribution";
import {
  getGuestWatermarkFontSize,
  getGuestWatermarkLabel,
  GUEST_WATERMARK_FILL,
  GUEST_WATERMARK_FONT_FAMILY,
  GUEST_WATERMARK_FONT_WEIGHT,
  GUEST_WATERMARK_STROKE,
  normalizeGuestWatermarkText,
  type GuestWatermarkText,
} from "@/lib/dromap/guest-watermark";
import { getFeatureDashGap, getFeatureDashLength, getFeatureDashStyle, getFeatureMarkerSize, MAX_MARKER_SIZE, MIN_MARKER_SIZE } from "./feature-style";
import {
  FEATURE_MAP_LABEL_MAX_WIDTH_PX,
  createFeatureMapLabelScreenLayouts,
  getFeatureMapLabelScale,
  getFeatureMapLabelAnchor,
  getFeatureMapLabelManualOffsetAtZoom,
  getFeatureMapLabelText,
  shouldShowFeatureMapLabel,
} from "./feature-map-labels";
import {
  drawLineArrowOnCanvas,
  featureHasArrowEnd,
  featureHasArrowStart,
  featureHasLineArrow,
  getNatoBoundaryStrokes,
  getLineArrowBodyLineCap,
  getLineVisibleCanvasPoints,
} from "./line-arrow";
import { getAttachedFeatures, readLineAttachmentFrame, readLineAttachments } from "@/lib/dromap/line-attachments";
import { drawMarkerSymbolOnCanvas, featureNeedsMarkerSymbolCatalog, getFeatureMarkerSymbol, loadMarkerSymbolCatalog, preloadCountryFlagImages } from "./marker-symbol";
import { getNatoMissionDimensions, isNatoMissionSymbol } from "@/lib/dromap/nato-marker-style";
import { preloadCustomMarkerImagesForFeatures } from "./custom-marker-rendering";
import {
  DEFAULT_TEXT_CONTENT,
  getTextFeatureAlignment,
  getTextBackgroundColor,
  getTextBackgroundEnabled,
  getTextBackgroundOpacity,
  getTextBorderColor,
  getTextBorderEnabled,
  getTextBorderWidth,
  getTextOutlineColor,
  getTextOutlineEnabled,
  getTextOutlineWidth,
  getTextFeatureBold,
  getTextFeatureContent,
  getTextFeatureFontSize,
  getTextFeatureItalic,
  getTextFeatureRotation,
  hexToRgba,
  splitTextLines,
  TEXT_HORIZONTAL_PADDING,
  TEXT_LINE_HEIGHT_RATIO,
  TEXT_VERTICAL_PADDING,
} from "./text-rendering";

import {
  EXPORT_BASEMAP_MAX_NATIVE_ZOOM,
  createExportLayout,
  getProjectedBounds,
  getSafeLegendTitle,
  getVisibleLegendFeatures,
  getWorkspaceBoundsPoints,
  normalizeExportHexColor,
  normalizeLegendAppearance,
  projectLatLng,
} from "./export-layout";
import type {
  ExportCanvasRect,
  ExportLatLngPoint,
  ExportLayout,
  ExportLegendAppearance,
} from "./export-layout";
import {
  createExportLegendDisplayItems,
  createExportLegendLayout,
  getExportLegendEntrySymbolMetrics,
  getExportLegendEntrySymbolVisualHeight,
  wrapLegendTextLines,
  type ExportLegendDisplayItem,
} from "./export-legend-layout";
import { getInsetLegendMarkers, getLegendDisplayTitle, getLegendEntries, type LegendEntry, type LegendTranslator } from "./legend-entry";
import { mergeLegendEntriesWithGeoJsonLayers } from "./geojson-layer-legend";
import {
  mergeLegendEntriesWithCustomEntries,
} from "./export-custom-legend";
import {
  getEffectiveGeoJsonFeatureStyle,
  getGeoJsonCanvasDashArray,
} from "./geojson-layer-style";
import { drawZoneHatchingOnCanvas } from "./zone-hatching";
import { drawExportScaleBarOnCanvas, drawInsetScaleBar, type ExportScaleUnits } from "./export-scale";
import { drawExportNorthArrowOnCanvas } from "./export-north-arrow";
import { getExportCanvasFontFamily, wrapExportTextLines } from "./export-text-metrics";
import { renderMapLibreStyleToCanvas } from "./openfreemap-maplibre";
import {
  drawAlignedZoneOutlineOnCanvas,
  shouldUseAlignedZoneOutline,
} from "./zone-outline";
import {
  getZoneDotsColor,
  getZoneDotsEnabled,
  getZoneDotsRadius,
  getZoneDotsSpacing,
  getZoneHatchingColor,
  getZoneHatchingEnabled,
  getZoneHatchingSpacing,
  getZoneHatchingStyle,
  getZoneHatchingWeight,
  getZoneStrokeEnabled,
  getZoneVisibleFillOpacity,
  getZoneVisibleStrokeOpacity,
  getBasemapZoneColorOverrides,
} from "./zone-style";
import {
  DEFAULT_DROMAP_BASEMAP_ID,
  DEFAULT_BASEMAP_ZONE_COLOR,
  getDromapBasemapConfig,
  getDromapDisplayedBoundaryOverlay,
  getDromapBasemapExportQualityMode,
  isDromapFillableBoundaryLayer,
  normalizeBasemapZoneColor,
  supportsDromapBasemapZoneColor,
  supportsDromapHighQualityExport,
  type DromapBasemapConfig,
  type DromapBasemapId,
} from "@/lib/dromap/basemap";
import {
  getDromapBoundaryRenderableLineStrings,
  getRenderableBasemapPolygons,
  loadDromapBoundaryFeatureCollection,
} from "@/lib/dromap/basemap-boundaries";

export const EXPORT_CAPTURE_ELEMENT_ID = "dromap-export-capture";

type ProjectedPoint = {
  x: number;
  y: number;
};

type FeatureStyle = {
  color?: string;
  opacity?: number;
  weight?: number;
  fillColor?: string;
  fillOpacity?: number;
  fontSize?: number;
};

export type DownloadCanvasExportInput = {
  t?: LegendTranslator;
  mapInsets?: DromapMapInset[];
  insetMargin?: number;
  mainMapPlacement?: import("@/lib/dromap/map-insets").MainMapPlacement | null;
  legendPlacement?: import("@/lib/dromap/map-insets").MainMapPlacement | null;
  features: DroMapFeature[];
  layers?: DroMapLayer[];
  geoJsonLayers?: DromapGeoJsonLayer[];
  customMarkers?: DroMapCustomMarkerDefinition[];
  workspaceBounds: WorkspaceBounds;
  workspaceBasemapZoom: number | null;
  workspaceBasemapBaseZoom?: number | null;
  basemapId?: DromapBasemapId;
  requireCompleteBasemap?: boolean;
  showBasemapLabels?: boolean;
  mapTitle?: string;
  mapTitlePosition?: ExportLegendMapPosition;
  mapTitlePlacement?: ExportMapTitlePlacement;
  mapTitlePageAlignment?: ExportPageTitleAlignment;
  mapTitleFontSize?: number;
  mapTitleColor?: string;
  guestWatermarkMapPosition?: ExportLegendMapPosition;
  guestWatermarkText?: GuestWatermarkText;
  showCountryNeighborContext?: boolean;
  basemapZoneColor?: string;
  natoMarkerPresets?: NatoMarkerPresets;
  showAllFeatureLabels?: boolean;
  showAllGeoJsonFeatureLabels?: boolean;
  featureMapLabelScale?: number;
  featureMapLabelOutlineWidth?: number;
  featureMapLabelRenderScale?: number;
  geoJsonPointEditorZoom?: number | null;
  featureMapLabelEditorVisualZoom?: number | null;
  featureMapLabelEditorOffsets?: Record<string, { x: number; y: number }>;
  /**
   * Miniatures persistées uniquement : force la lecture du zoom de référence
   * enregistré sur chaque objet, sans dépendre du mode courant de l’éditeur.
   * La preview finale et les exports normaux laissent cette option absente.
   */
  creatorAttribution?: {
    label: string;
    required?: boolean;
    position: DromapCreatorCreditPosition;
    mapPosition?: { x: number; y: number } | null;
  } | null;
  legendTitle: string;
  legendPosition: ExportLegendPosition;
  legendMapPosition?: ExportLegendMapPosition;
  legendMapTitlePosition?: ExportLegendMapPosition;
  exportFormat: ExportFormat;

  legendBackgroundColor: string;
  legendSideWidth: number;
  legendBottomHeight: number;
  legendTitleFontSize: number;
  legendItemFontSize: number;
  legendSectionTitleFontSize: number;
  legendSymbolSize: number;
  legendItemGap: number;
  legendLabelGap: number;
  legendLabelLineHeight: number;
  legendSectionGap: number;
  legendMapBorderEnabled: boolean;
  legendMapBackgroundOpacity?: number;
  legendMapBorderColor: string;
  legendMapBorderWidth: number;
  legendMapBorderRadius: number;
  legendMapPadding: number;
  customLegendEntries: ExportLegendCustomEntry[];
  legendSymbolOverrides: Record<string, ExportLegendSymbolStyle>;

  scaleBarEnabled?: boolean;
  scaleUnits?: ExportScaleUnits;
  creditsPlacement?: DromapCreditsPlacement;
  scaleBarStyle?: ExportScaleBarStyle;
  scaleBarPosition?: ExportMapElementPosition;
  scaleBarMapPosition?: ExportMapElementCustomPosition | null;
  scaleBarSize?: number;
  northArrowEnabled?: boolean;
  northArrowStyle?: ExportNorthArrowStyle;
  northArrowPosition?: ExportMapElementPosition;
  northArrowMapPosition?: ExportMapElementCustomPosition | null;
  northArrowSize?: number;

  hiddenLegendFeatureIds: string[];
  hiddenLegendGroupKeys: string[];
  legendFeatureOrder: string[];
  legendGroupOrder: string[];
  legendSectionOrder: string[];
  markerClusters?: import("@/lib/dromap/marker-clusters").ClusterSettings;
  legendGroupLabels: Record<string, string>;
  legendGroupSections: Record<string, string>;
};

type LoadedTile = {
  image: HTMLImageElement;
  tileX: number;
  tileY: number;
};
type TileCoordinates = Pick<LoadedTile, "tileX" | "tileY">;

type WorkspaceBoundsPoints = {
  southWest: ExportLatLngPoint;
  northEast: ExportLatLngPoint;
};

const TILE_SIZE = 256;
const STANDARD_EXPORT_PIXEL_RATIO = 0.65;
export const LIGHT_PREVIEW_EXPORT_PIXEL_RATIO = 0.45;
export const HIGH_QUALITY_PREVIEW_EXPORT_PIXEL_RATIO = 1;
const HIGH_EXPORT_PIXEL_RATIO = 1.8;
const MAX_EXPORT_PIXEL_RATIO = 4;
const MAX_SATELLITE_EXPORT_PIXEL_RATIO = 8;
const MAX_SATELLITE_EXPORT_SIDE = 12_288;
const MAX_SATELLITE_EXPORT_PIXELS = 72_000_000;
const MAX_SATELLITE_EXPORT_TILES = 1200;
const EXPORT_TILE_DETAIL_RATIO = 1;

export type ExportVisualQuality = "standard" | "high" | "very-high";
export class SatelliteCoverageError extends Error {
  constructor() {
    super("L’IGN n’a pas fourni toutes les images satellite de la zone. Réessaie dans un instant ou ajuste la zone de travail.");
  }
}
export type VisualExportProgress = { percent: number; label: string };
type VisualExportProgressCallback = (progress: VisualExportProgress) => void;
type VisualExportOptions = {
  quality?: ExportVisualQuality;
  showDromapGuestWatermark?: boolean;
  onProgress?: VisualExportProgressCallback;
};

function getExportPixelRatioForQuality(quality: ExportVisualQuality) {
  switch (quality) {
    case "very-high":
      return 4;
    case "high":
      return HIGH_EXPORT_PIXEL_RATIO;
    case "standard":
    default:
      return STANDARD_EXPORT_PIXEL_RATIO;
  }
}

function getEffectiveExportPixelRatio(
  input: DownloadCanvasExportInput,
  quality: ExportVisualQuality = "standard",
) {
  const basemap = getDromapBasemapConfig(
    input.basemapId ?? DEFAULT_DROMAP_BASEMAP_ID,
  );

  if (!supportsDromapHighQualityExport(basemap)) {
    return STANDARD_EXPORT_PIXEL_RATIO;
  }

  return basemap.id === "ign-satellite" && quality === "very-high"
    ? MAX_SATELLITE_EXPORT_PIXEL_RATIO
    : getExportPixelRatioForQuality(quality);
}
const MAX_TILE_ZOOM = 22;
const MAX_TILE_COUNT = 420;
const DEFAULT_TILE_FETCH_CONCURRENCY = 18;
const SATELLITE_TILE_FETCH_CONCURRENCY = 10;
const TILE_FETCH_RETRY_DELAYS_MS = [0, 180, 500] as const;

function getExportBaseFileName() {
  const now = new Date();

  const datePart = now.toISOString().slice(0, 10);
  const timePart = now.toTimeString().slice(0, 8).replaceAll(":", "-");

  return `dromap-export-${datePart}-${timePart}`;
}

function getExportFileName(
  extension:
    "png" | "pdf" | "csv" | "json" | "geojson" | "jpg" | "webp" | "svg",
) {
  return `${getExportBaseFileName()}.${extension}`;
}

function clamp(value: number, min: number, max: number) {
  if (!Number.isFinite(value)) {
    return min;
  }

  return Math.min(Math.max(value, min), max);
}


/**
 * Canvas applique globalAlpha à chaque opération de dessin. Pour un marqueur
 * rempli semi-transparent, dessiner d'abord le remplissage puis le contour
 * cumule donc deux fois l'opacité sur le bord, contrairement au SVG/DOM où
 * l'opacité est appliquée au groupe complet. On compose le marqueur opaque
 * sur un petit canvas intermédiaire puis on applique l'opacité une seule fois.
 */
function drawMarkerSymbolOnCanvasWithGroupOpacity(
  ctx: CanvasRenderingContext2D,
  feature: DroMapFeature,
  centerX: number,
  centerY: number,
  size: number,
  options?: { strokeColor?: string; shadow?: boolean; legendArtwork?: boolean },
) {
  const opacity = clamp(
    Number(feature.properties?.style?.opacity ?? 1),
    0,
    1,
  );

  if (opacity >= 0.999 || typeof document === "undefined") {
    drawMarkerSymbolOnCanvas(ctx, feature, centerX, centerY, size, options);
    return;
  }

  // Les très grands figurés restent possibles sans créer un canvas
  // intermédiaire démesuré. Le chemin normal couvre largement les tailles
  // visibles usuelles tout en évitant une forte pression mémoire.
  const safeSize = Math.max(6, Math.min(4096, size));
  if (safeSize > 1536) {
    drawMarkerSymbolOnCanvas(ctx, feature, centerX, centerY, size, options);
    return;
  }

  const shadowMargin = options?.shadow === false
    ? 4
    : Math.max(12, safeSize * 0.18);
  const mission = !options?.legendArtwork && isNatoMissionSymbol(getFeatureMarkerSymbol(feature).id);
  const { length, radius, spacing } = getNatoMissionDimensions(feature.properties?.style);
  const artSize = mission ? safeSize * (Math.SQRT2 + 2 * (Math.SQRT2 * length + radius + Math.max(0, spacing)) / 24) : safeSize;
  const width = Math.max(1, Math.ceil(artSize + shadowMargin * 2));
  if (mission && width > 2048) {
    drawMarkerSymbolOnCanvas(ctx, feature, centerX, centerY, size, options);
    return;
  }
  const height = width;
  const offscreen = document.createElement("canvas");
  offscreen.width = width;
  offscreen.height = height;
  const offscreenContext = offscreen.getContext("2d");

  if (!offscreenContext) {
    drawMarkerSymbolOnCanvas(ctx, feature, centerX, centerY, size, options);
    return;
  }

  const opaqueFeature = {
    ...feature,
    properties: {
      ...feature.properties,
      style: {
        ...feature.properties?.style,
        opacity: 1,
      },
    },
  } as DroMapFeature;

  drawMarkerSymbolOnCanvas(
    offscreenContext,
    opaqueFeature,
    width / 2,
    height / 2,
    safeSize,
    options,
  );

  ctx.save();
  ctx.globalAlpha = opacity;
  ctx.drawImage(
    offscreen,
    centerX - width / 2,
    centerY - height / 2,
  );
  ctx.restore();
}

function hexToRgb(hexColor: string) {
  const cleaned = hexColor.trim().replace("#", "");

  if (!/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return null;
  }

  return {
    r: Number.parseInt(cleaned.slice(0, 2), 16),
    g: Number.parseInt(cleaned.slice(2, 4), 16),
    b: Number.parseInt(cleaned.slice(4, 6), 16),
  };
}

function getReadableLegendTextColors(backgroundColor: string) {
  const rgb = hexToRgb(backgroundColor);

  if (!rgb) {
    return {
      titleColor: "#0f172a",
      textColor: "#1e293b",
      mutedTextColor: "#64748b",
      borderColor: "#cbd5e1",
    };
  }

  const luminance = (0.2126 * rgb.r + 0.7152 * rgb.g + 0.0722 * rgb.b) / 255;

  if (luminance < 0.45) {
    return {
      titleColor: "#f8fafc",
      textColor: "#e2e8f0",
      mutedTextColor: "#cbd5e1",
      borderColor: "rgba(255, 255, 255, 0.35)",
    };
  }

  return {
    titleColor: "#0f172a",
    textColor: "#1e293b",
    mutedTextColor: "#64748b",
    borderColor: "#cbd5e1",
  };
}

function getLegendSeparatorColor(backgroundColor: string) {
  const rgb = hexToRgb(backgroundColor);

  if (!rgb) {
    return "#94a3b8";
  }

  const luminance = (0.2126 * rgb.r + 0.7152 * rgb.g + 0.0722 * rgb.b) / 255;

  return luminance < 0.45 ? "rgba(255, 255, 255, 0.72)" : "#64748b";
}

function getTileCoverage(points: WorkspaceBoundsPoints, zoom: number) {
  const projectedBounds = getProjectedBounds(points, zoom);
  const maxTileIndex = 2 ** zoom - 1;

  // Les fonds classiques peuvent être affichés sur deux copies du monde
  // côte à côte. On ne borne donc plus X à [0, maxTileIndex] : on garde
  // la position réelle pour le placement, puis on wrappe seulement l'index
  // utilisé dans l'URL de tuile.
  const minTileX = Math.floor(projectedBounds.northWest.x / TILE_SIZE);
  const maxTileX = Math.ceil(projectedBounds.southEast.x / TILE_SIZE) - 1;

  const minTileY = Math.max(
    0,
    Math.floor(projectedBounds.northWest.y / TILE_SIZE),
  );
  const maxTileY = Math.min(
    maxTileIndex,
    Math.ceil(projectedBounds.southEast.y / TILE_SIZE) - 1,
  );

  const tileCount =
    Math.max(0, maxTileX - minTileX + 1) * Math.max(0, maxTileY - minTileY + 1);

  return {
    ...projectedBounds,
    minTileX,
    maxTileX,
    minTileY,
    maxTileY,
    tileCount,
  };
}

function getRasterQualityZoomOffset(
  basemap: DromapBasemapConfig,
  quality: ExportVisualQuality,
) {
  if (getDromapBasemapExportQualityMode(basemap) !== "raster-native-detail") {
    return 0;
  }

  if (quality === "very-high") {
    return 2;
  }

  if (quality === "high") {
    return 1;
  }

  return 0;
}

function getBasemapMaxNativeExportZoom(basemap: DromapBasemapConfig) {
  if (basemap.kind !== "tile") {
    return MAX_TILE_ZOOM;
  }

  return clamp(basemap.maxNativeZoom ?? basemap.maxZoom, 0, MAX_TILE_ZOOM);
}

function findAllowedTileZoom(
  points: WorkspaceBoundsPoints,
  preferredZoom: number,
  maxTileCount = MAX_TILE_COUNT,
) {
  for (let zoom = preferredZoom; zoom >= 0; zoom -= 1) {
    if (getTileCoverage(points, zoom).tileCount <= maxTileCount) {
      return zoom;
    }
  }

  return 0;
}

function chooseBaseTileZoom(
  points: WorkspaceBoundsPoints,
  logicalMapSize: { width: number; height: number },
  workspaceBasemapZoom: number | null,
  maxNativeZoom: number,
) {
  if (
    typeof workspaceBasemapZoom === "number" &&
    Number.isFinite(workspaceBasemapZoom)
  ) {
    return findAllowedTileZoom(
      points,
      clamp(Math.round(workspaceBasemapZoom), 0, maxNativeZoom),
    );
  }

  let bestAllowedZoom: number | null = null;

  for (let zoom = maxNativeZoom; zoom >= 0; zoom -= 1) {
    const coverage = getTileCoverage(points, zoom);

    if (coverage.tileCount > MAX_TILE_COUNT) {
      continue;
    }

    if (bestAllowedZoom === null) {
      bestAllowedZoom = zoom;
    }

    if (
      coverage.width >= logicalMapSize.width * EXPORT_TILE_DETAIL_RATIO &&
      coverage.height >= logicalMapSize.height * EXPORT_TILE_DETAIL_RATIO
    ) {
      return Math.min(zoom, EXPORT_BASEMAP_MAX_NATIVE_ZOOM);
    }
  }

  return Math.min(bestAllowedZoom ?? 0, EXPORT_BASEMAP_MAX_NATIVE_ZOOM);
}

function chooseTileZoom(
  points: WorkspaceBoundsPoints,
  logicalMapSize: { width: number; height: number },
  workspaceBasemapZoom: number | null,
  basemap: DromapBasemapConfig,
  quality: ExportVisualQuality,
) {
  const maxNativeZoom = getBasemapMaxNativeExportZoom(basemap);
  if (basemap.id === "ign-satellite" && quality === "very-high") {
    return findAllowedTileZoom(points, maxNativeZoom, MAX_SATELLITE_EXPORT_TILES);
  }
  const baseZoom = chooseBaseTileZoom(
    points,
    logicalMapSize,
    workspaceBasemapZoom,
    maxNativeZoom,
  );
  const preferredZoom = Math.min(
    maxNativeZoom,
    baseZoom + getRasterQualityZoomOffset(basemap, quality),
  );

  return findAllowedTileZoom(points, preferredZoom);
}

function getFallbackTileBasemap(
  basemap: DromapBasemapConfig,
): DromapBasemapConfig {
  if (basemap.kind === "tile" && basemap.id !== "osm") {
    return getDromapBasemapConfig("osm");
  }

  return getDromapBasemapConfig("carto-light");
}

function getWrappedTileX(zoom: number, x: number) {
  const worldTileCount = 2 ** zoom;

  return ((x % worldTileCount) + worldTileCount) % worldTileCount;
}

function getExportTileUrl(
  basemap: DromapBasemapConfig,
  zoom: number,
  x: number,
  y: number,
) {
  if (basemap.kind !== "tile") {
    return null;
  }

  return basemap.getExportTileUrl(zoom, getWrappedTileX(zoom, x), y);
}

function loadImageFromBlob(blob: Blob) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const objectUrl = URL.createObjectURL(blob);
    const image = new Image();

    image.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(image);
    };

    image.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("Impossible de charger une tuile."));
    };

    image.src = objectUrl;
  });
}

class TileHttpError extends Error {
  constructor(readonly status: number) {
    super(`Tuile non récupérable : ${status}`);
  }
}

async function loadImageFromUrl(url: string, signal?: AbortSignal) {
  const response = await fetch(url, {
    mode: "cors",
    credentials: "omit",
    cache: "force-cache",
    signal,
  });

  if (!response.ok) {
    throw new TileHttpError(response.status);
  }

  const blob = await response.blob();

  return loadImageFromBlob(blob);
}

function waitForTileRetry(delayMs: number) {
  if (delayMs <= 0) {
    return Promise.resolve();
  }

  return new Promise<void>((resolve) => {
    window.setTimeout(resolve, delayMs);
  });
}

async function loadImageFromUrlWithRetry(url: string, satellite = false) {
  let lastError: unknown = new Error("Impossible de charger une tuile.");

  for (const delayMs of TILE_FETCH_RETRY_DELAYS_MS) {
    await waitForTileRetry(delayMs);

    try {
      return await loadImageFromUrl(url, satellite ? AbortSignal.timeout(12_000) : undefined);
    } catch (error) {
      if (satellite && error instanceof TileHttpError &&
          [400, 404, 410].includes(error.status)) throw error;
      lastError = error;
    }
  }

  throw lastError;
}

async function loadTileImage(
  basemap: DromapBasemapConfig,
  zoom: number,
  x: number,
  y: number,
) {
  const tileUrl = getExportTileUrl(basemap, zoom, x, y);

  if (!tileUrl) {
    throw new Error("Ce fond de carte n’utilise pas de tuiles.");
  }

  try {
    return await loadImageFromUrlWithRetry(tileUrl, basemap.id === "ign-satellite");
  } catch (error) {
    // Sur le satellite, ne jamais remplacer ponctuellement une orthophoto par
    // un fond routier. Si une tuile HD reste indisponible après les tentatives,
    // drawTiles laisse apparaître une couche satellite de secours moins détaillée
    // sous la tuile manquante. Cela évite les carrés noirs sans mélanger les fonds.
    if (basemap.id === "ign-satellite") {
      throw error;
    }

    console.warn(
      "Tuile ignorée, tentative avec fond de secours :",
      tileUrl,
      error,
    );

    const fallbackBasemap = getFallbackTileBasemap(basemap);
    const fallbackTileUrl = getExportTileUrl(fallbackBasemap, zoom, x, y);

    if (!fallbackTileUrl) {
      throw error;
    }

    return loadImageFromUrlWithRetry(fallbackTileUrl);
  }
}

function chooseMapLibreDetailZoom(
  points: WorkspaceBoundsPoints,
  logicalMapSize: { width: number; height: number },
  workspaceBasemapZoom: number | null,
) {
  if (
    typeof workspaceBasemapZoom === "number" &&
    Number.isFinite(workspaceBasemapZoom)
  ) {
    return clamp(workspaceBasemapZoom, 0, MAX_TILE_ZOOM);
  }

  return chooseBaseTileZoom(
    points,
    logicalMapSize,
    workspaceBasemapZoom,
    MAX_TILE_ZOOM,
  );
}

async function loadTilesAtZoom(
  points: WorkspaceBoundsPoints,
  basemap: DromapBasemapConfig,
  zoom: number,
  onTile: (tile: LoadedTile, coverage: ReturnType<typeof getTileCoverage>) => void,
  onProgress?: (completed: number, total: number) => void,
  requestedTiles?: TileCoordinates[],
) {
  const coverage = getTileCoverage(points, zoom);
  const missingTiles: TileCoordinates[] = [];

  if (basemap.kind !== "tile") {
    return missingTiles;
  }

  const coordinates = requestedTiles ?? [];
  if (!requestedTiles) {
    for (let tileX = coverage.minTileX; tileX <= coverage.maxTileX; tileX += 1) {
      for (let tileY = coverage.minTileY; tileY <= coverage.maxTileY; tileY += 1) {
        coordinates.push({ tileX, tileY });
      }
    }
  }

  const requestedConcurrency =
    basemap.id === "ign-satellite"
      ? SATELLITE_TILE_FETCH_CONCURRENCY
      : DEFAULT_TILE_FETCH_CONCURRENCY;
  const workerCount = Math.min(requestedConcurrency, coordinates.length);
  let nextCoordinateIndex = 0;
  let completed = 0;

  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (true) {
        const coordinateIndex = nextCoordinateIndex;
        nextCoordinateIndex += 1;

        if (coordinateIndex >= coordinates.length) {
          return;
        }

        const { tileX, tileY } = coordinates[coordinateIndex];

        try {
          const image = await loadTileImage(basemap, zoom, tileX, tileY);
          onTile({ image, tileX, tileY }, coverage);
        } catch (error) {
          missingTiles.push({ tileX, tileY });
          console.warn(
            "Tuile ignorée pendant l’export :",
            { zoom, tileX, tileY },
            error,
          );
        } finally {
          onProgress?.(++completed, coordinates.length);
        }
      }
    }),
  );

  return missingTiles;
}

function drawLoadedTile(
  ctx: CanvasRenderingContext2D,
  mapRect: ExportCanvasRect,
  coverage: ReturnType<typeof getTileCoverage>,
  tile: LoadedTile,
  basemap: DromapBasemapConfig,
) {
  const scaleX = mapRect.width / coverage.width;
  const scaleY = mapRect.height / coverage.height;

  const destX =
    mapRect.x + (tile.tileX * TILE_SIZE - coverage.northWest.x) * scaleX;
  const destY =
    mapRect.y + (tile.tileY * TILE_SIZE - coverage.northWest.y) * scaleY;
  const seamOverlap = basemap.id === "ign-satellite" ? 1 / ctx.getTransform().a : 0;

  ctx.drawImage(
    tile.image,
    destX,
    destY,
    TILE_SIZE * scaleX + seamOverlap,
    TILE_SIZE * scaleY + seamOverlap,
  );
}

async function drawTiles(
  ctx: CanvasRenderingContext2D,
  points: WorkspaceBoundsPoints,
  mapRect: ExportCanvasRect,
  logicalMapSize: { width: number; height: number },
  workspaceBasemapZoom: number | null,
  basemap: DromapBasemapConfig,
  quality: ExportVisualQuality,
  onProgress?: VisualExportProgressCallback,
  requireCompleteBasemap = false,
) {
  const zoom = chooseTileZoom(
    points,
    logicalMapSize,
    workspaceBasemapZoom,
    basemap,
    quality,
  );

  const coverage = getTileCoverage(points, zoom);
  const scaleX = mapRect.width / coverage.width;
  const scaleY = mapRect.height / coverage.height;

  ctx.save();
  ctx.beginPath();
  ctx.rect(mapRect.x, mapRect.y, mapRect.width, mapRect.height);
  ctx.clip();

  ctx.fillStyle = basemap.exportBackground;
  ctx.fillRect(mapRect.x, mapRect.y, mapRect.width, mapRect.height);

  const drawTile = (tile: LoadedTile, tileCoverage: typeof coverage) =>
    drawLoadedTile(ctx, mapRect, tileCoverage, tile, basemap);
  let missingTiles = await loadTilesAtZoom(points, basemap, zoom, drawTile,
    (completed, total) => onProgress?.({
      percent: 10 + Math.floor(65 * completed / total),
      label: "Chargement du fond de carte…",
    }),
  );

  if ((basemap.id === "ign-satellite" || requireCompleteBasemap) && missingTiles.length) {
    for (let fallbackZoom = zoom - 1; fallbackZoom >= 0 && missingTiles.length; fallbackZoom--) {
      const factor = 2 ** (zoom - fallbackZoom);
      const getParent = ({ tileX, tileY }: TileCoordinates) => ({
        tileX: Math.floor(tileX / factor),
        tileY: Math.floor(tileY / factor),
      });
      const tileKey = ({ tileX, tileY }: TileCoordinates) => `${tileX}:${tileY}`;
      const parents = new Map<string, TileCoordinates>();
      ctx.save();
      ctx.beginPath();
      for (const tile of missingTiles) {
        const parent = getParent(tile);
        parents.set(tileKey(parent), parent);
        ctx.rect(
          mapRect.x + (tile.tileX * TILE_SIZE - coverage.northWest.x) * scaleX,
          mapRect.y + (tile.tileY * TILE_SIZE - coverage.northWest.y) * scaleY,
          TILE_SIZE * scaleX,
          TILE_SIZE * scaleY,
        );
      }
      ctx.clip();
      try {
        const missingParents = await loadTilesAtZoom(
          points,
          basemap,
          fallbackZoom,
          drawTile,
          (completed, total) => onProgress?.({
            percent: 75 + Math.floor(8 * (zoom - fallbackZoom - 1 + completed / total) / zoom),
            label: "Complément du fond de carte…",
          }),
          [...parents.values()],
        );
        const missingParentKeys = new Set(missingParents.map(tileKey));
        missingTiles = missingTiles.filter((tile) => missingParentKeys.has(tileKey(getParent(tile))));
      } finally {
        ctx.restore();
      }
    }
  }

  ctx.restore();
  if (basemap.id === "ign-satellite" && missingTiles.length) throw new SatelliteCoverageError();
  if (requireCompleteBasemap && missingTiles.length) throw new Error("Le fond de carte est incomplet.");

  return {
    zoom,
    projectedNorthWest: coverage.northWest,
    scaleX,
    scaleY,
  };
}

async function drawMapLibreBasemap(
  ctx: CanvasRenderingContext2D,
  points: WorkspaceBoundsPoints,
  mapRect: ExportCanvasRect,
  logicalMapSize: { width: number; height: number },
  workspaceBasemapZoom: number | null,
  basemap: DromapBasemapConfig,
  pixelRatio: number,
  quality: ExportVisualQuality,
  showBasemapLabels: boolean,
  stackBasemapSymbols: boolean,
  onProgress?: VisualExportProgressCallback,
  requireCompleteBasemap = false,
) {
  const zoom = chooseMapLibreDetailZoom(
    points,
    logicalMapSize,
    workspaceBasemapZoom,
  );
  const projectedBounds = getProjectedBounds(points, zoom);
  const scaleX = mapRect.width / projectedBounds.width;
  const scaleY = mapRect.height / projectedBounds.height;

  ctx.save();
  ctx.beginPath();
  ctx.rect(mapRect.x, mapRect.y, mapRect.width, mapRect.height);
  ctx.clip();

  ctx.fillStyle = basemap.exportBackground;
  ctx.fillRect(mapRect.x, mapRect.y, mapRect.width, mapRect.height);

  let basemapSymbols: HTMLCanvasElement | null = null;

  if (basemap.kind === "maplibre") {
    try {
      const renderOptions = {
        styleUrl: basemap.styleUrl,
        bounds: points,
        width: mapRect.width * pixelRatio,
        height: mapRect.height * pixelRatio,
        detailLeafletZoom: zoom,
        fitToDrawingBuffer: true,
      };
      const splitSymbols = showBasemapLabels && stackBasemapSymbols;
      const mapCanvas = await renderMapLibreStyleToCanvas({
        ...renderOptions,
        pass: showBasemapLabels && !splitSymbols ? "full" : "base",
      });

      ctx.drawImage(
        mapCanvas,
        mapRect.x,
        mapRect.y,
        mapRect.width,
        mapRect.height,
      );

      if (splitSymbols) {
        basemapSymbols = await renderMapLibreStyleToCanvas({ ...renderOptions, pass: "symbols" });
      }
    } catch (error) {
      ctx.restore();

      if (!showBasemapLabels) {
        throw new Error("Impossible de charger le fond sans écritures.", { cause: error });
      }

      const fallbackBasemap = basemap.fallbackTileBasemapId
        ? getDromapBasemapConfig(basemap.fallbackTileBasemapId)
        : null;
      if (fallbackBasemap?.kind !== "tile") {
        throw new Error(`Impossible de charger le fond « ${basemap.label} » pour le rendu.`, { cause: error });
      }

      console.warn(
        "Fond vectoriel impossible à rendre dans l’export, fallback raster.",
        error,
      );

      return drawTiles(
        ctx,
        points,
        mapRect,
        logicalMapSize,
        workspaceBasemapZoom,
        fallbackBasemap,
        quality,
        onProgress,
        requireCompleteBasemap,
      );
    }
  }

  ctx.restore();

  return {
    zoom,
    projectedNorthWest: projectedBounds.northWest,
    scaleX,
    scaleY,
    basemapSymbols,
  };
}

async function drawBasemap(
  ctx: CanvasRenderingContext2D,
  points: WorkspaceBoundsPoints,
  mapRect: ExportCanvasRect,
  logicalMapSize: { width: number; height: number },
  workspaceBasemapZoom: number | null,
  basemap: DromapBasemapConfig,
  pixelRatio: number,
  quality: ExportVisualQuality,
  showBasemapLabels: boolean,
  stackBasemapSymbols: boolean,
  onProgress?: VisualExportProgressCallback,
  requireCompleteBasemap = false,
): Promise<{
  zoom: number;
  projectedNorthWest: ProjectedPoint;
  scaleX: number;
  scaleY: number;
  basemapSymbols?: HTMLCanvasElement | null;
}> {
  if (basemap.kind === "maplibre") {
    return drawMapLibreBasemap(
      ctx,
      points,
      mapRect,
      logicalMapSize,
      workspaceBasemapZoom,
      basemap,
      pixelRatio,
      quality,
      showBasemapLabels,
      stackBasemapSymbols,
      onProgress,
      requireCompleteBasemap,
    );
  }

  return drawTiles(
    ctx,
    points,
    mapRect,
    logicalMapSize,
    workspaceBasemapZoom,
    basemap,
    quality,
    onProgress,
    requireCompleteBasemap,
  );
}

function drawCreatorAttribution(
  ctx: CanvasRenderingContext2D,
  mapRect: ExportCanvasRect,
  attribution: DownloadCanvasExportInput["creatorAttribution"],
) {
  if (!attribution?.label.trim()) return;

  const label = attribution.label.trim();
  const fontSize = Math.max(10, Math.min(16, Math.round(mapRect.width / 95)));
  const paddingX = Math.max(7, Math.round(fontSize * 0.7));
  const paddingY = Math.max(5, Math.round(fontSize * 0.45));
  const margin = Math.max(8, Math.round(mapRect.width / 180));

  ctx.save();
  ctx.font = `700 ${fontSize}px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  ctx.textBaseline = "middle";
  const textWidth = ctx.measureText(label).width;
  const width = textWidth + paddingX * 2;
  const height = fontSize + paddingY * 2;

  const right = attribution.position === "top-right" || attribution.position === "bottom-right";
  const bottom = attribution.position === "bottom-left" || attribution.position === "bottom-right";
  const hasFreePosition =
    attribution.mapPosition &&
    Number.isFinite(attribution.mapPosition.x) &&
    Number.isFinite(attribution.mapPosition.y);
  const freeX = hasFreePosition
    ? mapRect.x + Math.max(0, Math.min(1, attribution.mapPosition!.x)) * mapRect.width - width / 2
    : null;
  const freeY = hasFreePosition
    ? mapRect.y + Math.max(0, Math.min(1, attribution.mapPosition!.y)) * mapRect.height - height / 2
    : null;
  const x = freeX !== null
    ? Math.max(mapRect.x, Math.min(mapRect.x + mapRect.width - width, freeX))
    : right
      ? mapRect.x + mapRect.width - width - margin
      : mapRect.x + margin;
  // En bas à droite, laisser de la place aux crédits obligatoires du fond lorsque
  // l'ancien placement par coin est encore utilisé. Une position libre choisie
  // dans le rendu final est respectée exactement.
  const bottomOffset = !hasFreePosition && right && bottom ? Math.max(24, fontSize * 2.1) : 0;
  const y = freeY !== null
    ? Math.max(mapRect.y, Math.min(mapRect.y + mapRect.height - height, freeY))
    : bottom
      ? mapRect.y + mapRect.height - height - margin - bottomOffset
      : mapRect.y + margin;

  ctx.fillStyle = "rgba(255, 255, 255, 0.88)";
  ctx.fillRect(x, y, width, height);
  ctx.strokeStyle = "rgba(15, 23, 42, 0.18)";
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, Math.max(0, width - 1), Math.max(0, height - 1));
  ctx.fillStyle = "rgba(15, 23, 42, 0.82)";
  ctx.fillText(label, x + paddingX, y + height / 2);
  ctx.restore();
}

function drawDromapGuestWatermark(
  ctx: CanvasRenderingContext2D,
  mapRect: ExportCanvasRect,
  position: ExportLegendMapPosition | undefined,
  text: GuestWatermarkText | undefined,
) {
  const fontSize = getGuestWatermarkFontSize(mapRect.width);
  const label = getGuestWatermarkLabel(text);

  ctx.save();
  ctx.font = `${GUEST_WATERMARK_FONT_WEIGHT} ${fontSize}px ${GUEST_WATERMARK_FONT_FAMILY}`;
  ctx.direction = "ltr";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = GUEST_WATERMARK_STROKE;
  ctx.fillStyle = GUEST_WATERMARK_FILL;

  const safePosition = position ?? { x: 0.5, y: 0.95 };
  const maxTextWidth = Math.max(1, mapRect.width - 16);
  const textWidth = Math.min(maxTextWidth, ctx.measureText(label).width);
  const horizontalMargin = Math.min(mapRect.width / 2, textWidth / 2 + 8);
  const verticalMargin = Math.min(mapRect.height / 2, fontSize / 2 + 6);
  const x = clamp(
    mapRect.x + clamp(safePosition.x, 0, 1) * mapRect.width,
    mapRect.x + horizontalMargin,
    mapRect.x + mapRect.width - horizontalMargin,
  );
  const y = clamp(
    mapRect.y + clamp(safePosition.y, 0, 1) * mapRect.height,
    mapRect.y + verticalMargin,
    mapRect.y + mapRect.height - verticalMargin,
  );
  ctx.strokeText(label, x, y, maxTextWidth);
  ctx.fillText(label, x, y, maxTextWidth);
  ctx.restore();
}

function clearOutsideMapRect(
  ctx: CanvasRenderingContext2D,
  canvas: { width: number; height: number },
  mapRect: ExportCanvasRect,
) {
  ctx.save();
  ctx.fillStyle = "#ffffff";

  ctx.fillRect(0, 0, canvas.width, mapRect.y);
  ctx.fillRect(0, mapRect.y + mapRect.height, canvas.width, canvas.height);
  ctx.fillRect(0, mapRect.y, mapRect.x, mapRect.height);
  ctx.fillRect(
    mapRect.x + mapRect.width,
    mapRect.y,
    canvas.width - (mapRect.x + mapRect.width),
    mapRect.height,
  );

  ctx.restore();
}

function clamp01(value: number) {
  if (!Number.isFinite(value)) {
    return 0;
  }

  return Math.min(1, Math.max(0, value));
}

function getLegendZoneFillOpacity(feature: DroMapFeature) {
  const visibleFillOpacity = getZoneVisibleFillOpacity(feature);

  if (visibleFillOpacity > 0) {
    return visibleFillOpacity;
  }

  const style = feature.properties?.style ?? {};

  if (
    feature.properties?.type === "zone" &&
    feature.properties?.zoneVariant === "boundary-fill" &&
    style.zoneFillEnabled !== false
  ) {
    return clamp01(Number(style.fillOpacity ?? 0));
  }

  return 0;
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
    fontSize: style?.fontSize ?? 22,
  };
}

function getCanvasLineDash(feature: DroMapFeature, lineWidth: number) {
  const dashStyle = getFeatureDashStyle(feature);

  if (dashStyle === "solid") {
    return [] as number[];
  }

  const baseWeight = Math.max(0.25, Number(feature.properties?.style?.weight ?? lineWidth));
  const visualScale = Math.max(0.05, lineWidth / baseWeight);
  const dashGap = getFeatureDashGap(feature) * visualScale;

  if (dashStyle === "dashed") {
    return [getFeatureDashLength(feature) * visualScale, dashGap];
  }

  return [0.001, dashGap];
}

function getCleanLegendLineWidth(weight: number) {
  return Math.max(3.2, Math.min(weight * 1.35, 7.2));
}

function strokeCanvasLinePaths(ctx: CanvasRenderingContext2D, paths: { x: number; y: number }[][]) {
  ctx.beginPath();
  for (const [first, ...points] of paths) {
    if (!first) continue;
    ctx.moveTo(first.x, first.y);
    for (const point of points) ctx.lineTo(point.x, point.y);
  }
  ctx.stroke();
}

function drawCleanLegendLineStrokeOnCanvas(
  ctx: CanvasRenderingContext2D,
  feature: DroMapFeature,
  startX: number,
  endX: number,
  centerY: number,
  lineWidth: number,
  symbolStyle?: ExportLegendSymbolStyle,
) {
  const dashStyle = symbolStyle?.dashStyle ?? getFeatureDashStyle(feature);

  if (isCurvedLineFeature(feature)) {
    ctx.save();
    ctx.setLineDash(dashStyle === "solid" ? [] : dashStyle === "dotted"
      ? [0.001, symbolStyle?.dotSpacing ?? 10]
      : [symbolStyle?.dashLength ?? 14, symbolStyle?.dashGap ?? Math.max(6, lineWidth * 1.15)]);
    ctx.beginPath();
    getCurvedLegendPoints(startX, endX, centerY).forEach(([x, y], index) => {
      if (index === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (dashStyle === "solid") {
    ctx.beginPath();

    if (isFreehandLineFeature(feature)) {
      const controlOffset = Math.max(5, lineWidth * 1.35);
      const segmentWidth = endX - startX;

      ctx.moveTo(startX, centerY);
      ctx.bezierCurveTo(
        startX + segmentWidth * 0.25,
        centerY - controlOffset,
        startX + segmentWidth * 0.48,
        centerY + controlOffset,
        startX + segmentWidth * 0.66,
        centerY,
      );
      ctx.bezierCurveTo(
        startX + segmentWidth * 0.8,
        centerY - controlOffset,
        startX + segmentWidth * 0.92,
        centerY + controlOffset * 0.65,
        endX,
        centerY,
      );
    } else {
      ctx.moveTo(startX, centerY);
      ctx.lineTo(endX, centerY);
    }

    ctx.stroke();
    return;
  }

  if (dashStyle === "dotted") {
    const dotRadius = Math.max(2.2, Math.min(lineWidth * 0.58, 4));
    const requestedSpacing = Math.max(1, symbolStyle?.dotSpacing ?? 10);
    const dotCount = Math.max(
      2,
      Math.floor((endX - startX) / requestedSpacing) + 1,
    );
    const firstX = startX + dotRadius;
    const lastX = endX - dotRadius;

    for (let index = 0; index < dotCount; index += 1) {
      const progress = dotCount <= 1 ? 0 : index / (dotCount - 1);
      const dotX = firstX + (lastX - firstX) * progress;
      const freehandOffset = isFreehandLineFeature(feature)
        ? Math.sin(index * 1.35) * Math.max(2.2, lineWidth * 0.55)
        : 0;

      ctx.beginPath();
      ctx.arc(dotX, centerY + freehandOffset, dotRadius, 0, Math.PI * 2);
      ctx.fill();
    }

    return;
  }

  const totalWidth = endX - startX;
  const gap = Math.max(
    0,
    symbolStyle?.dashGap ?? Math.max(6, lineWidth * 1.15),
  );
  const requestedLength = Math.max(1, symbolStyle?.dashLength ?? 14);
  const segmentCount = Math.max(
    1,
    Math.floor((totalWidth + gap) / Math.max(1, requestedLength + gap)),
  );
  const segmentLength = Math.min(
    requestedLength,
    Math.max(1, (totalWidth - gap * (segmentCount - 1)) / segmentCount),
  );
  const usedWidth = segmentLength * segmentCount + gap * (segmentCount - 1);
  const firstX = startX + Math.max(0, (totalWidth - usedWidth) / 2);

  for (let index = 0; index < segmentCount; index += 1) {
    const segmentStartX = firstX + index * (segmentLength + gap);
    const segmentEndX = segmentStartX + segmentLength;
    const offset1 = isFreehandLineFeature(feature)
      ? Math.sin(index * 1.2) * Math.max(2, lineWidth * 0.45)
      : 0;
    const offset2 = isFreehandLineFeature(feature)
      ? Math.sin(index * 1.2 + 0.8) * Math.max(2, lineWidth * 0.45)
      : 0;

    ctx.beginPath();
    ctx.moveTo(segmentStartX, centerY + offset1);
    ctx.lineTo(segmentEndX, centerY + offset2);
    ctx.stroke();
  }
}

function geoJsonPositionToLatLng(position: unknown): ExportLatLngPoint | null {
  if (!Array.isArray(position)) {
    return null;
  }

  const lng = position[0];
  const lat = position[1];

  if (typeof lat !== "number" || typeof lng !== "number") {
    return null;
  }

  return { lat, lng };
}

function projectToCanvas(
  point: ExportLatLngPoint,
  mapRect: ExportCanvasRect,
  zoom: number,
  projectedNorthWest: ProjectedPoint,
  scaleX: number,
  scaleY: number,
) {
  const projected = projectLatLng(point.lat, point.lng, zoom);

  return {
    x: mapRect.x + (projected.x - projectedNorthWest.x) * scaleX,
    y: mapRect.y + (projected.y - projectedNorthWest.y) * scaleY,
  };
}

function traceCanvasRingsPath(
  ctx: CanvasRenderingContext2D,
  rings: ProjectedPoint[][],
) {
  ctx.beginPath();

  for (const ring of rings) {
    if (ring.length < 3 || !ring[0]) {
      continue;
    }

    ctx.moveTo(ring[0].x, ring[0].y);

    for (const point of ring.slice(1)) {
      ctx.lineTo(point.x, point.y);
    }

    ctx.closePath();
  }
}

function projectBoundaryPositionToCanvas(
  position: [number, number],
  mapRect: ExportCanvasRect,
  projection: {
    zoom: number;
    projectedNorthWest: ProjectedPoint;
    scaleX: number;
    scaleY: number;
  },
) {
  const [lng, lat] = position;

  return projectToCanvas(
    { lat, lng },
    mapRect,
    projection.zoom,
    projection.projectedNorthWest,
    projection.scaleX,
    projection.scaleY,
  );
}

function shouldSkipLongBoundarySegment(
  previousPoint: ProjectedPoint,
  nextPoint: ProjectedPoint,
  mapRect: ExportCanvasRect,
) {
  return Math.abs(nextPoint.x - previousPoint.x) > mapRect.width * 0.72;
}

function strokeBoundaryRing(
  ctx: CanvasRenderingContext2D,
  ring: [number, number][],
  mapRect: ExportCanvasRect,
  projection: {
    zoom: number;
    projectedNorthWest: ProjectedPoint;
    scaleX: number;
    scaleY: number;
  },
) {
  if (ring.length < 2) {
    return;
  }

  let previousPoint: ProjectedPoint | null = null;
  let hasOpenPath = false;

  for (const position of ring) {
    const point = projectBoundaryPositionToCanvas(
      position,
      mapRect,
      projection,
    );

    if (
      previousPoint &&
      shouldSkipLongBoundarySegment(previousPoint, point, mapRect)
    ) {
      if (hasOpenPath) {
        ctx.stroke();
      }

      ctx.beginPath();
      ctx.moveTo(point.x, point.y);
      hasOpenPath = true;
      previousPoint = point;
      continue;
    }

    if (!hasOpenPath) {
      ctx.beginPath();
      ctx.moveTo(point.x, point.y);
      hasOpenPath = true;
    } else {
      ctx.lineTo(point.x, point.y);
    }

    previousPoint = point;
  }

  if (hasOpenPath) {
    ctx.stroke();
  }
}

async function drawBasemapBoundaryOverlay(
  ctx: CanvasRenderingContext2D,
  basemap: DromapBasemapConfig,
  showCountryNeighborContext: boolean,
  basemapZoneColor: string,
  features: DroMapFeature[],
  mapRect: ExportCanvasRect,
  projection: {
    zoom: number;
    projectedNorthWest: ProjectedPoint;
    scaleX: number;
    scaleY: number;
  },
) {
  const boundaryOverlay = getDromapDisplayedBoundaryOverlay(
    basemap.boundaryOverlay,
    showCountryNeighborContext,
  );

  if (!boundaryOverlay) {
    return;
  }

  ctx.save();
  ctx.beginPath();
  ctx.rect(mapRect.x, mapRect.y, mapRect.width, mapRect.height);
  ctx.clip();

  try {
    const loadedLayers = await Promise.allSettled(
      boundaryOverlay.layers.map(async (layerConfig) => ({
        layerConfig,
        featureCollection: await loadDromapBoundaryFeatureCollection(layerConfig.dataUrl),
      })),
    );
    const layers = loadedLayers.flatMap((result) => {
      if (result.status === "fulfilled") return [result.value];
      console.warn("Frontières non dessinées pendant l’export :", result.reason);
      return [];
    });

    if (basemapZoneColor !== DEFAULT_BASEMAP_ZONE_COLOR && supportsDromapBasemapZoneColor(basemap)) {
      const fillPolygon = (rings: [number, number][][]) => {
        traceCanvasRingsPath(
          ctx,
          rings.map((ring) => ring.map((point) =>
            projectBoundaryPositionToCanvas(point, mapRect, projection),
          )),
        );
        ctx.fill("evenodd");
      };

      ctx.globalAlpha = 1;
      ctx.fillStyle = basemapZoneColor;
      for (const { layerConfig, featureCollection } of layers) {
        if (!isDromapFillableBoundaryLayer(layerConfig)) continue;
        getRenderableBasemapPolygons(featureCollection, layerConfig).forEach(fillPolygon);
      }

      ctx.fillStyle = DEFAULT_BASEMAP_ZONE_COLOR;
      getBasemapZoneColorOverrides(features).forEach(fillPolygon);
    }

    for (const { layerConfig, featureCollection } of layers) {

      ctx.strokeStyle = layerConfig.strokeColor;
      ctx.globalAlpha = layerConfig.strokeOpacity;
      ctx.lineWidth = layerConfig.strokeWeight;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.setLineDash(
        layerConfig.strokeDashArray
          ?.split(/\s+/)
          .map((value) => Number(value))
          .filter((value) => Number.isFinite(value) && value > 0) ?? [],
      );

      const lineStrings = getDromapBoundaryRenderableLineStrings(
        featureCollection,
        layerConfig,
      );

      for (const lineString of lineStrings) {
        strokeBoundaryRing(ctx, lineString, mapRect, projection);
      }
    }
  } catch (error) {
    console.warn("Frontières non dessinées pendant l’export :", error);
  } finally {
    ctx.restore();
  }
}

function projectGeoJsonPositionForCanvas(
  position: unknown,
  mapRect: ExportCanvasRect,
  projection: {
    zoom: number;
    projectedNorthWest: ProjectedPoint;
    scaleX: number;
    scaleY: number;
  },
) {
  const point = geoJsonPositionToLatLng(position);

  if (!point) {
    return null;
  }

  return projectToCanvas(
    point,
    mapRect,
    projection.zoom,
    projection.projectedNorthWest,
    projection.scaleX,
    projection.scaleY,
  );
}

function projectGeoJsonLineForCanvas(
  coordinates: [number, number][],
  mapRect: ExportCanvasRect,
  projection: {
    zoom: number;
    projectedNorthWest: ProjectedPoint;
    scaleX: number;
    scaleY: number;
  },
) {
  return coordinates
    .map((position) =>
      projectGeoJsonPositionForCanvas(position, mapRect, projection),
    )
    .filter((point): point is ProjectedPoint => point !== null);
}

function drawGeoJsonLayerPointOnCanvas(
  ctx: CanvasRenderingContext2D,
  layer: DromapGeoJsonLayer,
  feature: DromapGeoJsonFeature,
  position: [number, number],
  mapRect: ExportCanvasRect,
  projection: {
    zoom: number;
    projectedNorthWest: ProjectedPoint;
    scaleX: number;
    scaleY: number;
  },
  graphicScale: number,
) {
  const point = projectGeoJsonPositionForCanvas(position, mapRect, projection);

  if (!point) {
    return;
  }

  const style = getEffectiveGeoJsonFeatureStyle(layer, feature);
  const layerOpacity = clamp(layer.opacity, 0, 1);
  const radius = Math.max(0.25, (style.markerSize / 2) * graphicScale);
  const pointOpacity = Math.max(
    0,
    Math.min(1, style.strokeOpacity * layerOpacity),
  );

  ctx.beginPath();
  ctx.arc(point.x, point.y, radius, 0, Math.PI * 2);
  ctx.globalAlpha = pointOpacity;
  ctx.fillStyle = style.strokeColor;
  ctx.fill();
}

function drawGeoJsonLayerLineOnCanvas(
  ctx: CanvasRenderingContext2D,
  layer: DromapGeoJsonLayer,
  feature: DromapGeoJsonFeature,
  coordinates: [number, number][],
  mapRect: ExportCanvasRect,
  projection: {
    zoom: number;
    projectedNorthWest: ProjectedPoint;
    scaleX: number;
    scaleY: number;
  },
  graphicScale: number,
) {
  const points = projectGeoJsonLineForCanvas(coordinates, mapRect, projection);

  if (points.length < 2) {
    return;
  }

  const style = getEffectiveGeoJsonFeatureStyle(layer, feature);
  const layerOpacity = clamp(layer.opacity, 0, 1);
  const lineWidth = Math.max(1, style.strokeWeight * graphicScale);

  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);

  for (const point of points.slice(1)) {
    ctx.lineTo(point.x, point.y);
  }

  ctx.globalAlpha = Math.max(
    0,
    Math.min(1, style.strokeOpacity * layerOpacity),
  );
  ctx.strokeStyle = style.strokeColor;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.setLineDash(getGeoJsonCanvasDashArray(style, lineWidth));
  ctx.stroke();
}

function drawGeoJsonLayerPolygonOnCanvas(
  ctx: CanvasRenderingContext2D,
  layer: DromapGeoJsonLayer,
  feature: DromapGeoJsonFeature,
  coordinates: [number, number][][],
  mapRect: ExportCanvasRect,
  projection: {
    zoom: number;
    projectedNorthWest: ProjectedPoint;
    scaleX: number;
    scaleY: number;
  },
  graphicScale: number,
) {
  const rings = coordinates
    .map((ring) => projectGeoJsonLineForCanvas(ring, mapRect, projection))
    .filter((ring) => ring.length >= 3);

  if (rings.length === 0) {
    return;
  }

  const style = getEffectiveGeoJsonFeatureStyle(layer, feature);
  const layerOpacity = clamp(layer.opacity, 0, 1);
  const lineWidth = Math.max(1, style.strokeWeight * graphicScale);
  const fillOpacity = Math.max(
    0,
    Math.min(1, style.fillOpacity * layerOpacity),
  );
  const strokeOpacity = Math.max(
    0,
    Math.min(1, style.strokeOpacity * layerOpacity),
  );

  if (style.zoneFillEnabled && fillOpacity > 0) {
    traceCanvasRingsPath(ctx, rings);
    ctx.globalAlpha = fillOpacity;
    ctx.fillStyle = style.fillColor;
    ctx.fill("evenodd");
  }

  if (style.zoneStrokeEnabled && strokeOpacity > 0) {
    traceCanvasRingsPath(ctx, rings);
    ctx.globalAlpha = strokeOpacity;
    ctx.strokeStyle = style.strokeColor;
    ctx.lineWidth = lineWidth;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.setLineDash(getGeoJsonCanvasDashArray(style, lineWidth));
    ctx.stroke();
  }
}

function drawGeoJsonLayerGeometryOnCanvas(
  ctx: CanvasRenderingContext2D,
  layer: DromapGeoJsonLayer,
  feature: DromapGeoJsonFeature,
  geometry: DromapGeoJsonGeometry,
  mapRect: ExportCanvasRect,
  projection: {
    zoom: number;
    projectedNorthWest: ProjectedPoint;
    scaleX: number;
    scaleY: number;
  },
  graphicScale: number,
  pointScale: number,
) {
  if (geometry.type === "Point") {
    drawGeoJsonLayerPointOnCanvas(
      ctx,
      layer,
      feature,
      geometry.coordinates,
      mapRect,
      projection,
      pointScale,
    );
    return;
  }

  if (geometry.type === "MultiPoint") {
    geometry.coordinates.forEach((position) =>
      drawGeoJsonLayerPointOnCanvas(
        ctx,
        layer,
        feature,
        position,
        mapRect,
        projection,
        pointScale,
      ),
    );
    return;
  }

  if (geometry.type === "LineString") {
    drawGeoJsonLayerLineOnCanvas(
      ctx,
      layer,
      feature,
      geometry.coordinates,
      mapRect,
      projection,
      graphicScale,
    );
    return;
  }

  if (geometry.type === "MultiLineString") {
    geometry.coordinates.forEach((line) =>
      drawGeoJsonLayerLineOnCanvas(
        ctx,
        layer,
        feature,
        line,
        mapRect,
        projection,
        graphicScale,
      ),
    );
    return;
  }

  if (geometry.type === "Polygon") {
    drawGeoJsonLayerPolygonOnCanvas(
      ctx,
      layer,
      feature,
      geometry.coordinates,
      mapRect,
      projection,
      graphicScale,
    );
    return;
  }

  geometry.coordinates.forEach((polygon) =>
    drawGeoJsonLayerPolygonOnCanvas(
      ctx,
      layer,
      feature,
      polygon,
      mapRect,
      projection,
      graphicScale,
    ),
  );
}

function drawGeoJsonLayersOnCanvas(
  ctx: CanvasRenderingContext2D,
  layers: DromapGeoJsonLayer[] | undefined,
  mapRect: ExportCanvasRect,
  projection: {
    zoom: number;
    projectedNorthWest: ProjectedPoint;
    scaleX: number;
    scaleY: number;
  },
  graphicScale: number,
  workspaceBounds: WorkspaceBounds,
  pointScale: number,
) {
  const renderableLayers = getRenderableGeoJsonLayers(layers ?? []);

  if (renderableLayers.length === 0) {
    return;
  }

  ctx.save();
  ctx.beginPath();
  ctx.rect(mapRect.x, mapRect.y, mapRect.width, mapRect.height);
  ctx.clip();

  for (const layer of renderableLayers) {
    const displayData = getGeoJsonLayerLoadedDisplayData(
      layer,
      workspaceBounds,
    );
    for (const feature of displayData.features as DromapGeoJsonFeature[]) {
      drawGeoJsonLayerGeometryOnCanvas(
        ctx,
        layer,
        feature,
        feature.geometry,
        mapRect,
        projection,
        graphicScale,
        pointScale,
      );
    }
  }

  ctx.restore();
}

function drawTextFeature(
  ctx: CanvasRenderingContext2D,
  feature: DroMapFeature,
  x: number,
  y: number,
  graphicScale: number,
) {
  const style = getFeatureStyle(feature);
  const text = getTextFeatureContent(feature);
  const lines = splitTextLines(text, DEFAULT_TEXT_CONTENT);
  const fontSize = getTextFeatureFontSize(feature) * graphicScale;
  const lineHeight = fontSize * TEXT_LINE_HEIGHT_RATIO;
  const horizontalPadding = TEXT_HORIZONTAL_PADDING * graphicScale;
  const verticalPadding = TEXT_VERTICAL_PADDING * graphicScale;
  const rotation = (getTextFeatureRotation(feature) * Math.PI) / 180;
  const hasBackground = getTextBackgroundEnabled(feature);
  const hasBorder = getTextBorderEnabled(feature);
  const hasOutline = getTextOutlineEnabled(feature);
  const outlineWidth = getTextOutlineWidth(feature) * graphicScale;

  ctx.save();
  const fontWeight = getTextFeatureBold(feature) ? 700 : 400;
  const fontStyle = getTextFeatureItalic(feature) ? "italic" : "normal";
  ctx.font = `${fontStyle} ${fontWeight} ${fontSize}px ${getExportCanvasFontFamily()}`;

  const measuredLineWidths = lines.map((line) => {
    if (line.length === 0) {
      return fontSize * 0.5;
    }

    return ctx.measureText(line).width;
  });
  const boxWidth =
    Math.max(56 * graphicScale, ...measuredLineWidths) + horizontalPadding;
  const boxHeight = lines.length * lineHeight + verticalPadding;
  const firstLineY = -boxHeight / 2 + verticalPadding / 2 + lineHeight / 2;

  ctx.translate(x, y);
  ctx.rotate(rotation);

  if (hasBackground) {
    ctx.fillStyle = hexToRgba(
      getTextBackgroundColor(feature),
      getTextBackgroundOpacity(feature),
    );
    ctx.beginPath();
    ctx.roundRect(
      -boxWidth / 2,
      -boxHeight / 2,
      boxWidth,
      boxHeight,
      6 * graphicScale,
    );
    ctx.fill();
  }

  if (hasBorder) {
    ctx.strokeStyle = getTextBorderColor(feature);
    ctx.lineWidth = getTextBorderWidth(feature) * graphicScale;
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.roundRect(
      -boxWidth / 2,
      -boxHeight / 2,
      boxWidth,
      boxHeight,
      6 * graphicScale,
    );
    ctx.stroke();
  }

  ctx.fillStyle = hexToRgba(style.color, clamp(style.opacity, 0, 1));
  const textAlign = getTextFeatureAlignment(feature);
  const textHalfWidth = Math.max(0, ...measuredLineWidths) / 2;
  const lineX = textAlign === "left" ? -textHalfWidth : textAlign === "right" ? textHalfWidth : 0;
  ctx.textAlign = textAlign;
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";

  lines.forEach((line, index) => {
    if (line.length === 0) {
      return;
    }

    const lineY = firstLineY + index * lineHeight;
    if (hasOutline && outlineWidth > 0) {
      ctx.strokeStyle = getTextOutlineColor(feature);
      ctx.lineWidth = outlineWidth;
      ctx.lineJoin = "round";
      ctx.miterLimit = 2;
      ctx.strokeText(line, lineX, lineY);
    }
    ctx.fillText(line, lineX, lineY);
  });

  ctx.restore();
}

function getProjectionVisualZoom(projection: {
  zoom: number;
  scaleX: number;
  scaleY: number;
}) {
  const scaleX = Math.max(0.000001, Math.abs(projection.scaleX));
  const scaleY = Math.max(0.000001, Math.abs(projection.scaleY));
  const uniformScale = Math.sqrt(scaleX * scaleY);

  return projection.zoom + Math.log2(uniformScale);
}

function drawFeature(
  ctx: CanvasRenderingContext2D,
  feature: DroMapFeature,
  mapRect: ExportCanvasRect,
  projection: {
    zoom: number;
    projectedNorthWest: ProjectedPoint;
    scaleX: number;
    scaleY: number;
  },
  graphicScale: number,
) {
  const geometry = feature.geometry as {
    type?: string;
    coordinates?: unknown;
  };

  if (!geometry?.type) {
    return;
  }

  const style = getFeatureStyle(feature);
  const lineWidth = Math.max(0.25, style.weight * graphicScale);

  ctx.save();
  ctx.beginPath();
  ctx.rect(mapRect.x, mapRect.y, mapRect.width, mapRect.height);
  ctx.clip();

  if (geometry.type === "Point") {
    const latLng = geoJsonPositionToLatLng(geometry.coordinates);

    if (!latLng) {
      ctx.restore();
      return;
    }

    const canvasPoint = projectToCanvas(
      latLng,
      mapRect,
      projection.zoom,
      projection.projectedNorthWest,
      projection.scaleX,
      projection.scaleY,
    );

    if (feature.properties?.type === "text") {
      drawTextFeature(ctx, feature, canvasPoint.x, canvasPoint.y, graphicScale);

      ctx.restore();
      return;
    }

    drawMarkerSymbolOnCanvasWithGroupOpacity(
      ctx,
      feature,
      canvasPoint.x,
      canvasPoint.y,
      getMarkerSizeForVisualScale(feature, graphicScale),
    );

    ctx.restore();
    return;
  }

  if (geometry.type === "LineString") {
    if (!Array.isArray(geometry.coordinates)) {
      ctx.restore();
      return;
    }

    const points = geometry.coordinates
      .map((position) => geoJsonPositionToLatLng(position))
      .filter((point): point is ExportLatLngPoint => point !== null)
      .map((point) =>
        projectToCanvas(
          point,
          mapRect,
          projection.zoom,
          projection.projectedNorthWest,
          projection.scaleX,
          projection.scaleY,
        ),
      );

    if (points.length < 2) {
      ctx.restore();
      return;
    }

    ctx.globalAlpha = style.opacity;
    ctx.strokeStyle = style.color;
    ctx.lineWidth = lineWidth;
    ctx.lineCap = featureHasLineArrow(feature)
      ? getLineArrowBodyLineCap(feature)
      : "round";
    ctx.lineJoin = "round";
    const echelon = feature.properties.style?.natoBoundaryEchelon;
    if (echelon && echelon !== "none") {
      ctx.setLineDash([]);
      for (const { paths, weight } of getNatoBoundaryStrokes(points, echelon, lineWidth, graphicScale)) {
        ctx.lineWidth = weight;
        strokeCanvasLinePaths(ctx, paths);
      }
      ctx.restore();
      return;
    }
    ctx.setLineDash(getCanvasLineDash(feature, lineWidth));

    const visibleLinePoints = getLineVisibleCanvasPoints(
      feature,
      points,
      graphicScale,
    );

    ctx.beginPath();
    ctx.moveTo(visibleLinePoints[0].x, visibleLinePoints[0].y);

    for (const point of visibleLinePoints.slice(1)) {
      ctx.lineTo(point.x, point.y);
    }

    ctx.stroke();

    drawLineArrowOnCanvas(
      ctx,
      feature,
      points[points.length - 1],
      points[points.length - 2],
      graphicScale,
      {
        startPoint: points[0],
        nextPoint: points[1],
        points,
      },
    );

    ctx.restore();
    return;
  }

  if (geometry.type === "Polygon") {
    if (!Array.isArray(geometry.coordinates)) {
      ctx.restore();
      return;
    }

    const rings = geometry.coordinates
      .map((ring) => {
        if (!Array.isArray(ring)) {
          return [];
        }

        return ring
          .map((position) => geoJsonPositionToLatLng(position))
          .filter((point): point is ExportLatLngPoint => point !== null)
          .map((point) =>
            projectToCanvas(
              point,
              mapRect,
              projection.zoom,
              projection.projectedNorthWest,
              projection.scaleX,
              projection.scaleY,
            ),
          );
      })
      .filter((ring) => ring.length >= 3);

    if (rings.length === 0) {
      ctx.restore();
      return;
    }

    traceCanvasRingsPath(ctx, rings);

    const fillOpacity = getZoneVisibleFillOpacity(feature);

    if (fillOpacity > 0) {
      ctx.globalAlpha = fillOpacity;
      ctx.fillStyle = style.fillColor;
      ctx.fill("evenodd");
    }

    drawZoneHatchingOnCanvas(ctx, feature, rings, { scale: graphicScale });

    const strokeOpacity = getZoneVisibleStrokeOpacity(feature);

    if (getZoneStrokeEnabled(feature) && strokeOpacity > 0 && lineWidth > 0) {
      traceCanvasRingsPath(ctx, rings);
      ctx.globalAlpha = strokeOpacity;
      ctx.strokeStyle = style.color;
      ctx.lineWidth = lineWidth;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      const alignedOutlineDrawn = shouldUseAlignedZoneOutline(feature)
        ? drawAlignedZoneOutlineOnCanvas(ctx, feature, rings, {
            color: style.color,
            opacity: strokeOpacity,
            lineWidth,
          })
        : false;

      if (!alignedOutlineDrawn) {
        ctx.setLineDash(getCanvasLineDash(feature, lineWidth));
        ctx.stroke();
      }
    }

    ctx.restore();
  }
}

function getFeatureMapLabelCanvasPoint(
  labelAnchor: { lat: number; lng: number },
  mapRect: ExportCanvasRect,
  projection: {
    zoom: number;
    projectedNorthWest: ProjectedPoint;
    scaleX: number;
    scaleY: number;
  },
) {
  return projectToCanvas(
    {
      lat: labelAnchor.lat,
      lng: labelAnchor.lng,
    },
    mapRect,
    projection.zoom,
    projection.projectedNorthWest,
    projection.scaleX,
    projection.scaleY,
  );
}

function createCanvasFeatureMapLabelLayouts(
  ctx: CanvasRenderingContext2D,
  features: DroMapFeature[],
  workspaceBounds: WorkspaceBounds,
  mapRect: ExportCanvasRect,
  projection: {
    zoom: number;
    projectedNorthWest: ProjectedPoint;
    scaleX: number;
    scaleY: number;
  },
  getGraphicScale: (feature: DroMapFeature) => number,
  showAllGeoJsonFeatureLabels: boolean,
  showAllFeatureLabels: boolean,
  featureMapLabelScale: number,
  featureMapLabelRenderScale: number | undefined,
  featureMapLabelEditorOffsets: Record<string, { x: number; y: number }> | undefined,
  featureMapLabelEditorOffsetScale: number,
  projectionVisualZoom: number,
) {
  const requests = features.flatMap((feature) => {
    if (
      !shouldShowFeatureMapLabel(
        feature,
        showAllGeoJsonFeatureLabels,
        showAllFeatureLabels,
      )
    ) {
      return [];
    }

    const label = getFeatureMapLabelText(feature);
    const labelAnchor = getFeatureMapLabelAnchor(feature, workspaceBounds);

    if (!label || !labelAnchor) {
      return [];
    }

    const anchor = getFeatureMapLabelCanvasPoint(labelAnchor, mapRect, projection);
    const graphicScale = getGraphicScale(feature);
    const editorResolvedOffset = featureMapLabelEditorOffsets?.[feature.id];
    const manualOffset = editorResolvedOffset
      ? {
          x: editorResolvedOffset.x * featureMapLabelEditorOffsetScale,
          y: editorResolvedOffset.y * featureMapLabelEditorOffsetScale,
        }
      : getFeatureMapLabelManualOffsetAtZoom(
          feature,
          projectionVisualZoom,
        );
    // Les étiquettes suivent la même échelle textuelle que dans l'éditeur.
    // Elles ne doivent pas hériter du visualReferenceZoom propre au marqueur,
    // sinon leur taille diverge après une modification de la taille du figuré.
    const labelGraphicScale = clamp(
      (featureMapLabelRenderScale ?? featureMapLabelScale) * getFeatureMapLabelScale(feature),
      0.125,
      8,
    );

    return [
      {
        feature,
        text: label,
        anchorX: anchor.x,
        anchorY: anchor.y,
        labelScale: labelGraphicScale,
        markerRadius:
          feature.geometry.type === "Point" &&
          feature.properties.type === "marker"
            ? getMarkerSizeForVisualScale(feature, graphicScale) / 2
            : 0,
        preferredPlacement: labelAnchor.placement,
        ...(manualOffset
          ? {
              manualOffsetX: manualOffset.x,
              manualOffsetY: manualOffset.y,
            }
          : {}),
        maxTextWidth: Math.max(
          24,
          Math.min(
            FEATURE_MAP_LABEL_MAX_WIDTH_PX * labelGraphicScale,
            mapRect.width * 0.34,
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

    const [lng, lat] = feature.geometry.coordinates;
    const anchor = getFeatureMapLabelCanvasPoint({ lat, lng }, mapRect, projection);

    return [
      {
        featureId: feature.id,
        centerX: anchor.x,
        centerY: anchor.y,
        radius: getMarkerSizeForVisualScale(feature, getGraphicScale(feature)) / 2,
      },
    ];
  });

  return createFeatureMapLabelScreenLayouts(
    requests,
    mapRect,
    (text, fontSize) => {
      ctx.save();
      ctx.font = `700 ${fontSize}px ${getExportCanvasFontFamily()}`;
      const width = ctx.measureText(text).width;
      ctx.restore();
      return width;
    },
    markerObstacles,
    mapRect,
  );
}

function drawFeatureMapLabel(
  ctx: CanvasRenderingContext2D,
  layout:
    | (ReturnType<typeof createFeatureMapLabelScreenLayouts> extends Map<
        string,
        infer T
      >
        ? T
        : never)
    | undefined,
  outlineWidth: number,
) {
  if (!layout) {
    return;
  }

  ctx.save();
  ctx.font = `700 ${layout.fontSize}px ${getExportCanvasFontFamily()}`;
  ctx.fillStyle = "#0f172a";
  ctx.strokeStyle = "rgba(255, 255, 255, 0.98)";
  ctx.lineWidth = Math.max(0, outlineWidth);
  ctx.lineJoin = "round";
  ctx.miterLimit = 2;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const lines = layout.lines.length > 0 ? layout.lines : [layout.text];
  const firstLineY =
    layout.centerY - ((lines.length - 1) * layout.lineHeight) / 2;

  lines.forEach((line, index) => {
    const y = firstLineY + index * layout.lineHeight;
    if (outlineWidth > 0) {
      ctx.strokeText(line, layout.centerX, y);
    }
    ctx.fillText(line, layout.centerX, y);
  });
  ctx.restore();
}

function drawMapTitleOnCanvas(
  ctx: CanvasRenderingContext2D,
  mapRect: ExportCanvasRect,
  title: string | undefined,
  position: ExportLegendMapPosition | undefined,
  fontSize: number | undefined,
  color: string | undefined,
) {
  const safeTitle = (title ?? "").trim();
  if (!safeTitle) return;

  const safeFontSize = clamp(fontSize ?? 44, 12, 120);
  const safePosition = position ?? { x: 0.5, y: 0.08 };
  const centerX =
    mapRect.x + clamp(safePosition.x, 0, 1) * mapRect.width;
  const centerY =
    mapRect.y + clamp(safePosition.y, 0, 1) * mapRect.height;
  const maxWidth = Math.max(1, mapRect.width - 16);
  const lineHeight = safeFontSize * 1.12;

  ctx.save();
  ctx.font = `800 ${safeFontSize}px ${getExportCanvasFontFamily()}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  ctx.miterLimit = 2;

  const lines = wrapExportTextLines(safeTitle, maxWidth, safeFontSize, 800);
  const totalHeight = Math.max(lineHeight, lines.length * lineHeight);
  const minCenterY = mapRect.y + totalHeight / 2 + 8;
  const maxCenterY = mapRect.y + mapRect.height - totalHeight / 2 - 8;
  const safeCenterY = clamp(
    centerY,
    Math.min(minCenterY, mapRect.y + mapRect.height / 2),
    Math.max(maxCenterY, mapRect.y + mapRect.height / 2),
  );
  const firstLineY = safeCenterY - ((lines.length - 1) * lineHeight) / 2;
  const outlineWidth = Math.max(2, safeFontSize * 0.1);

  ctx.strokeStyle = "rgba(255, 255, 255, 0.98)";
  ctx.lineWidth = outlineWidth;
  ctx.fillStyle =
    color && /^#[0-9a-fA-F]{6}$/.test(color) ? color : "#0f172a";

  lines.forEach((line, index) => {
    const y = firstLineY + index * lineHeight;
    ctx.strokeText(line, centerX, y, maxWidth);
    ctx.fillText(line, centerX, y, maxWidth);
  });
  ctx.restore();
}

function drawPageTitleOnCanvas(
  ctx: CanvasRenderingContext2D,
  title: NonNullable<ExportLayout["pageTitle"]>,
  color: string | undefined,
) {
  const { rect, lines, fontSize, lineHeight } = title;
  ctx.save();
  ctx.font = `800 ${fontSize}px ${getExportCanvasFontFamily()}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = normalizeExportHexColor(color ?? "", "#0f172a");
  lines.forEach((line, index) => {
    ctx.fillText(
      line,
      rect.x + rect.width / 2,
      rect.y + (index + 0.5) * lineHeight,
      Math.max(1, rect.width - 16),
    );
  });
  ctx.restore();
}

function drawMapBorder(
  ctx: CanvasRenderingContext2D,
  mapRect: ExportCanvasRect,
) {
  ctx.save();
  ctx.strokeStyle = "#94a3b8";
  ctx.lineWidth = 2;
  ctx.strokeRect(mapRect.x, mapRect.y, mapRect.width, mapRect.height);
  ctx.restore();
}

function drawWrappedWarningText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines: number,
) {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let currentLine = "";

  for (const word of words) {
    const nextLine = currentLine ? `${currentLine} ${word}` : word;

    if (
      ctx.measureText(nextLine).width <= maxWidth ||
      currentLine.length === 0
    ) {
      currentLine = nextLine;
      continue;
    }

    lines.push(currentLine);
    currentLine = word;

    if (lines.length >= maxLines) {
      break;
    }
  }

  if (currentLine && lines.length < maxLines) {
    lines.push(currentLine);
  }

  for (let index = 0; index < lines.length; index += 1) {
    ctx.fillText(lines[index], x, y + index * lineHeight);
  }
}

async function drawLegendSymbol(
  ctx: CanvasRenderingContext2D,
  feature: DroMapFeature,
  x: number,
  y: number,
  symbolBoxWidth: number,
  symbolSize: number,
  symbolStyle?: ExportLegendSymbolStyle,
  textColor?: string,
) {
  const type = feature.properties?.type;
  const style = getFeatureStyle(feature);
  const centerX = x + symbolBoxWidth / 2;
  const centerY = y + symbolSize / 2;

  if (type === "text") {
    const textSymbolSize = Math.round(Math.max(34, symbolSize * 0.86));
    const hasBackground = getTextBackgroundEnabled(feature);
    const hasBorder = getTextBorderEnabled(feature);

    ctx.save();
    ctx.translate(centerX, centerY);

    if (hasBackground) {
      ctx.fillStyle = hexToRgba(
        getTextBackgroundColor(feature),
        getTextBackgroundOpacity(feature),
      );
      ctx.beginPath();
      ctx.roundRect(
        -textSymbolSize / 2,
        -textSymbolSize / 2,
        textSymbolSize,
        textSymbolSize,
        5,
      );
      ctx.fill();
    } else {
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.roundRect(
        -textSymbolSize / 2,
        -textSymbolSize / 2,
        textSymbolSize,
        textSymbolSize,
        5,
      );
      ctx.fill();
    }

    ctx.strokeStyle = hasBorder ? getTextBorderColor(feature) : "#cbd5e1";
    ctx.lineWidth = hasBorder
      ? Math.max(1, Math.min(getTextBorderWidth(feature), 4))
      : 1.5;
    ctx.beginPath();
    ctx.roundRect(
      -textSymbolSize / 2,
      -textSymbolSize / 2,
      textSymbolSize,
      textSymbolSize,
      5,
    );
    ctx.stroke();

    ctx.fillStyle = hexToRgba(style.color, style.opacity);
    ctx.font = `700 ${Math.round(textSymbolSize * 0.58)}px ${getExportCanvasFontFamily()}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("T", 0, 1);

    ctx.restore();
    return;
  }

  if (type === "marker") {
    // La barre de densité occupe quatre fois sa hauteur. Le tampon carré
    // des marqueurs rognerait les graduations et appliquerait l’opacité de la carte.
    if (feature.properties.style.clusterBadge?.heat) {
      drawMarkerSymbolOnCanvas(ctx, feature, centerX, centerY, symbolSize, {
        legendArtwork: true,
        strokeColor: textColor,
      });
      return;
    }
    const originalMarkerSize = Math.max(1, getFeatureMarkerSize(feature));
    // Même règle que la preview DOM : le pictogramme de base est agrandi
    // autour de son centre selon la taille individuelle du figuré.
    const markerSize = Math.max(
      1,
      originalMarkerSize * (symbolSize / Math.max(1, originalMarkerSize)),
    );

    drawMarkerSymbolOnCanvasWithGroupOpacity(
      ctx,
      feature,
      centerX,
      centerY,
      markerSize,
      { legendArtwork: true },
    );
    return;
  }

  if (type === "line") {
    const symbolLineWidth = getCleanLegendLineWidth(style.weight);
    const startX = x + Math.max(5, symbolLineWidth * 0.65);
    const endX = x + symbolBoxWidth - Math.max(5, symbolLineWidth * 0.65);
    const hasArrowStart = featureHasArrowStart(feature);
    const hasArrowEnd = featureHasArrowEnd(feature);
    const arrowLength = Math.max(13, Math.min(24, symbolLineWidth * 2.45));
    const arrowHalfHeight = Math.max(
      7,
      Math.min(symbolSize * 0.34, symbolLineWidth * 1.35),
    );
    const startArrowBaseX = startX + arrowLength;
    const endArrowBaseX = endX - arrowLength;
    const lineStartX = hasArrowStart
      ? startArrowBaseX - Math.max(1.8, symbolLineWidth * 0.42)
      : startX + Math.max(1, symbolLineWidth * 0.2);
    const lineEndX = hasArrowEnd
      ? endArrowBaseX + Math.max(1.8, symbolLineWidth * 0.42)
      : endX - Math.max(1, symbolLineWidth * 0.2);

    ctx.save();
    ctx.globalAlpha = style.opacity;
    ctx.strokeStyle = style.color;
    ctx.fillStyle = style.color;
    ctx.lineWidth = symbolLineWidth;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    const echelon = feature.properties.style?.natoBoundaryEchelon;
    if (echelon && echelon !== "none") {
      ctx.setLineDash([]);
      for (const { paths, weight } of getNatoBoundaryStrokes([{ x: startX, y: centerY }, { x: endX, y: centerY }], echelon, symbolLineWidth)) {
        ctx.lineWidth = weight;
        strokeCanvasLinePaths(ctx, paths);
      }
      ctx.restore();
      return;
    }

    drawCleanLegendLineStrokeOnCanvas(
      ctx,
      feature,
      lineStartX,
      lineEndX,
      centerY,
      symbolLineWidth,
      symbolStyle,
    );

    if (hasArrowStart) {
      ctx.beginPath();
      ctx.moveTo(startX, centerY);
      ctx.lineTo(startArrowBaseX, centerY - arrowHalfHeight);
      ctx.lineTo(startArrowBaseX, centerY + arrowHalfHeight);
      ctx.closePath();
      ctx.fill();
    }

    if (hasArrowEnd) {
      ctx.beginPath();
      ctx.moveTo(endX, centerY);
      ctx.lineTo(endArrowBaseX, centerY - arrowHalfHeight);
      ctx.lineTo(endArrowBaseX, centerY + arrowHalfHeight);
      ctx.closePath();
      ctx.fill();
    }

    ctx.restore();
    return;
  }

  // Pour les zones, l’export rasterise désormais le même petit SVG que la
  // preview DOM au lieu de redessiner le figuré avec l’API Canvas. Les deux
  // rendus utilisent ainsi les mêmes règles de remplissage, contour, tirets,
  // hachures et points. Cela évite le liseré clair créé par l’anticrénelage
  // différent du Canvas entre le fond semi-transparent et le contour.
  const previewScale = Math.max(0.01, symbolSize / 48);
  const previewWidth = 50;
  const previewHeight = 34;
  const zoneX = 4;
  const zoneY = 6;
  const zoneWidth = 42;
  const zoneHeight = 22;
  const zoneStrokeWidth = Math.max(
    2.6,
    Math.min(style.weight * 1.05, 5.6),
  );
  const legendFillOpacity = getLegendZoneFillOpacity(feature);
  const hasVisibleLegendZoneStroke =
    getZoneStrokeEnabled(feature) && getZoneVisibleStrokeOpacity(feature) > 0;
  const legendZoneDashStyle = symbolStyle?.dashStyle ?? getFeatureDashStyle(feature);
  const legendZoneDashLength = Math.max(1, symbolStyle?.dashLength ?? 14);
  const legendZoneDashGap = Math.max(1, symbolStyle?.dashGap ?? 7);
  const legendZoneDotGap = Math.max(4, symbolStyle?.dotSpacing ?? 7);
  const legendPatternInset = hasVisibleLegendZoneStroke ? zoneStrokeWidth / 2 : 0;
  const hatchingStyle = getZoneHatchingStyle(feature);
  const hatchSpacing = Math.max(
    6,
    Math.min(getZoneHatchingSpacing(feature), 10),
  );
  const hatchWeight = Math.max(
    1.1,
    Math.min(getZoneHatchingWeight(feature), 2.8),
  );
  const dotsSpacing = Math.max(
    7,
    Math.min(getZoneDotsSpacing(feature), 12),
  );
  const dotRadius = Math.max(
    1.5,
    Math.min(getZoneDotsRadius(feature), 2.8),
  );

  const escapeSvgAttribute = (value: string) =>
    value
      .replace(/&/g, "&amp;")
      .replace(/"/g, "&quot;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");

  const zoneDashArray =
    legendZoneDashStyle === "solid"
      ? ""
      : legendZoneDashStyle === "dotted"
        ? `0.01 ${legendZoneDotGap}`
        : `${legendZoneDashLength} ${legendZoneDashGap}`;

  const hatchElements: string[] = [];
  if (getZoneHatchingEnabled(feature)) {
    for (
      let offset = -zoneHeight;
      offset <= zoneWidth + zoneHeight;
      offset += hatchSpacing
    ) {
      if (hatchingStyle === "horizontal") {
        hatchElements.push(
          `<line x1="${zoneX}" y1="${zoneY + offset}" x2="${zoneX + zoneWidth}" y2="${zoneY + offset}" />`,
        );
      } else if (hatchingStyle === "vertical") {
        hatchElements.push(
          `<line x1="${zoneX + offset}" y1="${zoneY}" x2="${zoneX + offset}" y2="${zoneY + zoneHeight}" />`,
        );
      } else if (hatchingStyle === "diagonal-left") {
        hatchElements.push(
          `<line x1="${zoneX + offset}" y1="${zoneY}" x2="${zoneX + offset + zoneHeight}" y2="${zoneY + zoneHeight}" />`,
        );
      } else {
        hatchElements.push(
          `<line x1="${zoneX + offset}" y1="${zoneY + zoneHeight}" x2="${zoneX + offset + zoneHeight}" y2="${zoneY}" />`,
        );
      }
    }
  }

  const dotElements: string[] = [];
  if (getZoneDotsEnabled(feature)) {
    const startY = zoneY + dotRadius + 2;
    const endY = zoneY + zoneHeight - dotRadius - 2;
    const startX = zoneX + dotRadius + 3;
    const endX = zoneX + zoneWidth - dotRadius - 3;

    for (let yDot = startY; yDot <= endY; yDot += dotsSpacing) {
      const rowIndex = Math.round((yDot - startY) / dotsSpacing);
      const rowOffset = rowIndex % 2 === 0 ? 0 : dotsSpacing / 2;

      for (
        let xDot = startX + rowOffset;
        xDot <= endX;
        xDot += dotsSpacing
      ) {
        dotElements.push(
          `<circle cx="${xDot}" cy="${yDot}" r="${dotRadius}" />`,
        );
      }
    }
  }

  const svgMarkup = `
    <svg xmlns="http://www.w3.org/2000/svg" width="${previewWidth * 4}" height="${previewHeight * 4}" viewBox="0 0 ${previewWidth} ${previewHeight}">
      <defs>
        <clipPath id="dromap-zone-symbol-clip">
          <rect
            x="${zoneX + legendPatternInset}"
            y="${zoneY + legendPatternInset}"
            width="${Math.max(0, zoneWidth - legendPatternInset * 2)}"
            height="${Math.max(0, zoneHeight - legendPatternInset * 2)}"
            rx="${Math.max(0, 2 - legendPatternInset / 2)}"
          />
        </clipPath>
      </defs>
      <rect
        x="${zoneX}"
        y="${zoneY}"
        width="${zoneWidth}"
        height="${zoneHeight}"
        rx="2"
        fill="${legendFillOpacity > 0 ? escapeSvgAttribute(style.fillColor) : "none"}"
        fill-opacity="${legendFillOpacity > 0 ? Math.max(0.16, legendFillOpacity) : 0}"
        stroke="${hasVisibleLegendZoneStroke ? escapeSvgAttribute(style.color) : "none"}"
        stroke-opacity="${hasVisibleLegendZoneStroke ? getZoneVisibleStrokeOpacity(feature) : 0}"
        stroke-width="${hasVisibleLegendZoneStroke ? zoneStrokeWidth : 0}"
        ${hasVisibleLegendZoneStroke && zoneDashArray ? `stroke-dasharray="${zoneDashArray}"` : ""}
        stroke-linecap="round"
        stroke-linejoin="round"
      />
      ${hatchElements.length > 0 ? `<g clip-path="url(#dromap-zone-symbol-clip)" stroke="${escapeSvgAttribute(getZoneHatchingColor(feature))}" stroke-width="${hatchWeight}" stroke-linecap="round" opacity="0.96">${hatchElements.join("")}</g>` : ""}
      ${dotElements.length > 0 ? `<g clip-path="url(#dromap-zone-symbol-clip)" fill="${escapeSvgAttribute(getZoneDotsColor(feature))}" opacity="0.98">${dotElements.join("")}</g>` : ""}
    </svg>
  `;

  const zoneImage = await loadImageFromBlob(
    new Blob([svgMarkup], { type: "image/svg+xml;charset=utf-8" }),
  );

  const targetWidth = previewWidth * previewScale;
  const targetHeight = previewHeight * previewScale;
  ctx.drawImage(
    zoneImage,
    centerX - targetWidth / 2,
    centerY - targetHeight / 2,
    targetWidth,
    targetHeight,
  );
}

async function drawLegend(
  ctx: CanvasRenderingContext2D,
  legendRect: ExportCanvasRect,
  title: string,
  entries: LegendEntry[],
  displayItems: ExportLegendDisplayItem[],
  appearance: ExportLegendAppearance,
  legendPosition: ExportLegendPosition,
) {
  const effectiveColorReference =
    legendPosition === "map" ? "#ffffff" : appearance.backgroundColor;
  const colors = getReadableLegendTextColors(effectiveColorReference);
  const sectionSeparatorColor = getLegendSeparatorColor(
    effectiveColorReference,
  );
  const legendLayout = createExportLegendLayout({
    legendRect,
    displayItems,
    entries,
    legendPosition,
    appearance,
    title,
  });

  ctx.save();

  if (legendPosition !== "map") {
    ctx.fillStyle = appearance.backgroundColor;
    ctx.fillRect(
      legendRect.x,
      legendRect.y,
      legendRect.width,
      legendRect.height,
    );

    ctx.strokeStyle = colors.borderColor;
    ctx.lineWidth = 2;
    ctx.strokeRect(
      legendRect.x,
      legendRect.y,
      legendRect.width,
      legendRect.height,
    );
  } else {
    if (appearance.mapBorderEnabled || appearance.mapBackgroundOpacity > 0) {
      const borderWidth = appearance.mapBorderEnabled ? appearance.mapBorderWidth : 0;
      ctx.save();
      ctx.shadowColor = appearance.mapBorderEnabled ? "rgba(15, 23, 42, 0.12)" : "transparent";
      ctx.shadowBlur = 12;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 2;
      ctx.fillStyle = hexToRgba(appearance.mapBorderColor, appearance.mapBackgroundOpacity);
      ctx.beginPath();
      ctx.roundRect(
        legendRect.x + borderWidth / 2,
        legendRect.y + borderWidth / 2,
        Math.max(1, legendRect.width - borderWidth),
        Math.max(1, legendRect.height - borderWidth),
        appearance.mapBorderRadius,
      );
      if (appearance.mapBackgroundOpacity > 0) ctx.fill();

      ctx.shadowColor = "transparent";
      ctx.strokeStyle = hexToRgba(appearance.mapBorderColor, 0.92);
      if (borderWidth) {
        ctx.lineWidth = borderWidth;
        ctx.stroke();
      }
      ctx.restore();
    }

    ctx.shadowColor = "rgba(255, 255, 255, 0.98)";
    ctx.shadowBlur = 4;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 1;
  }

  if (legendLayout.hasTitle) {
    ctx.fillStyle = colors.titleColor;
    ctx.font = `700 ${legendLayout.titleFontSize}px ${getExportCanvasFontFamily()}`;
    ctx.textBaseline = "alphabetic";

    legendLayout.titleLines.forEach((line, lineIndex) => {
      const lineY =
        legendLayout.titleY + lineIndex * legendLayout.titleLineHeight;

      if (legendPosition === "map") {
        ctx.strokeStyle = "rgba(255, 255, 255, 0.98)";
        ctx.lineWidth = 1.5;
        ctx.lineJoin = "round";
        ctx.miterLimit = 2;
        ctx.strokeText(line, legendLayout.titleX, lineY);
      }

      ctx.fillText(line, legendLayout.titleX, lineY);
    });
  }

  if (entries.length === 0 && displayItems.length === 0) {
    ctx.restore();
    return;
  }

  if (legendLayout.isBottomSectionColumnMode && legendLayout.columnCount > 1) {
    ctx.save();
    ctx.strokeStyle = sectionSeparatorColor;
    ctx.globalAlpha = 0.9;
    ctx.lineWidth = 4;
    ctx.setLineDash([]);

    for (
      let columnIndex = 1;
      columnIndex < legendLayout.columnCount;
      columnIndex += 1
    ) {
      const x =
        legendRect.x +
        legendLayout.padding +
        columnIndex * (legendLayout.columnWidth + legendLayout.columnGap) -
        legendLayout.columnGap / 2;

      ctx.beginPath();
      ctx.moveTo(x, legendLayout.itemsTop);
      ctx.lineTo(x, legendLayout.itemsBottom);
      ctx.stroke();
    }

    ctx.restore();
  }

  for (const item of legendLayout.visibleItems) {
    const displayItem = displayItems[item.featureIndex];

    if (!displayItem) {
      continue;
    }

    if (displayItem.type === "section") {
      ctx.font = `700 ${legendLayout.sectionFontSize}px ${getExportCanvasFontFamily()}`;
      ctx.fillStyle = colors.titleColor;
      ctx.textBaseline = "alphabetic";
      const sectionLines =
        item.textLines ??
        wrapLegendTextLines(
          displayItem.label.toUpperCase(),
          item.width,
          legendLayout.sectionFontSize,
        );
      const sectionLineHeight = Math.round(legendLayout.sectionFontSize * 1.2);

      sectionLines.forEach((line, lineIndex) => {
        const sectionText = line.toUpperCase();
        const sectionY =
          item.y +
          legendLayout.sectionFontSize +
          lineIndex * sectionLineHeight;

        if (legendPosition === "map") {
          ctx.strokeStyle = "rgba(255, 255, 255, 0.98)";
          ctx.lineWidth = 1.5;
          ctx.lineJoin = "round";
          ctx.miterLimit = 2;
          ctx.strokeText(sectionText, item.x, sectionY);
        }

        ctx.fillText(sectionText, item.x, sectionY);
      });

      const sectionTextY =
        item.y +
        legendLayout.sectionFontSize +
        Math.max(0, sectionLines.length - 1) * sectionLineHeight;

      if (!legendLayout.isBottomSectionColumnMode) {
        ctx.strokeStyle = sectionSeparatorColor;
        ctx.globalAlpha = 0.9;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(item.x, sectionTextY + 12);
        ctx.lineTo(item.x + item.width, sectionTextY + 12);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }

      continue;
    }

    const entry = entries[displayItem.entryIndex];

    if (!entry) {
      continue;
    }

    const feature = entry.representativeFeature;
    const itemSymbolSize = item.symbolSize ?? legendLayout.symbolSize;
    const itemSymbolBoxWidth =
      item.symbolBoxWidth ?? legendLayout.symbolBoxWidth;
    const itemSymbolAnchorOffset =
      item.symbolAnchorOffset ?? legendLayout.symbolAnchorOffset;
    const itemLabelOffset = item.labelOffset ?? legendLayout.labelOffset;

    const symbolX = item.x + itemSymbolAnchorOffset - itemSymbolBoxWidth / 2;
    const symbolY = item.y + (item.height - itemSymbolSize) / 2;
    const textX = item.x + itemLabelOffset;
    const textLines =
      item.textLines ??
      wrapLegendTextLines(
        entry.label,
        Math.max(20, item.width - itemLabelOffset),
        legendLayout.itemFontSize,
      );
    const textLineHeight = Math.round(
      legendLayout.itemFontSize * appearance.labelLineHeight,
    );
    const textBlockHeight = textLines.length * textLineHeight;
    const textTop =
      item.y + Math.max(0, Math.round((item.height - textBlockHeight) / 2));
    const textMaxWidth = Math.max(20, item.width - itemLabelOffset);

    await drawLegendSymbol(
      ctx,
      feature,
      symbolX,
      symbolY,
      itemSymbolBoxWidth,
      itemSymbolSize,
      entry.legendSymbolStyle,
      colors.textColor,
    );

    ctx.font = `500 ${legendLayout.itemFontSize}px ${getExportCanvasFontFamily()}`;
    ctx.fillStyle = colors.textColor;
    ctx.textBaseline = "alphabetic";

    textLines.forEach((line, lineIndex) => {
      const baseline =
        textTop + legendLayout.itemFontSize + lineIndex * textLineHeight;
      if (legendPosition === "map") {
        ctx.save();
        ctx.lineJoin = "round";
        ctx.lineWidth = Math.max(2, legendLayout.itemFontSize * 0.16);
        ctx.strokeStyle = "rgba(255,255,255,0.94)";
        ctx.strokeText(line, textX, baseline);
        ctx.restore();
      }
      ctx.fillText(line, textX, baseline, textMaxWidth);
    });
  }

  if (legendLayout.hasOverflow && legendLayout.warningRect) {
    const warningRect = legendLayout.warningRect;
    const warningFontSize = Math.max(
      12,
      Math.round(legendLayout.itemFontSize * 0.72),
    );
    const warningLineHeight = Math.round(warningFontSize * 1.28);

    ctx.fillStyle = "rgba(255, 251, 235, 0.96)";
    ctx.strokeStyle = "#f59e0b";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(
      warningRect.x,
      warningRect.y,
      warningRect.width,
      warningRect.height,
      10,
    );
    ctx.fill();
    ctx.stroke();

    ctx.font = `600 ${warningFontSize}px ${getExportCanvasFontFamily()}`;
    ctx.fillStyle = "#92400e";
    ctx.textBaseline = "alphabetic";

    drawWrappedWarningText(
      ctx,
      `⚠ ${legendLayout.warningText ?? "Légende trop petite."}`,
      warningRect.x + 14,
      warningRect.y + warningFontSize + 10,
      Math.max(20, warningRect.width - 28),
      warningLineHeight,
      Math.max(1, Math.floor((warningRect.height - 18) / warningLineHeight)),
    );
  }

  ctx.restore();
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: "image/png" | "image/jpeg" | "image/webp",
  quality?: number,
) {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error("Impossible de générer l’image."));
          return;
        }

        resolve(blob);
      },
      mimeType,
      quality,
    );
  });
}

function downloadBlob(blob: Blob, fileName: string) {
  const objectUrl = URL.createObjectURL(blob);

  try {
    const link = document.createElement("a");
    link.href = objectUrl;
    link.download = fileName;
    link.click();
  } finally {
    window.setTimeout(() => {
      URL.revokeObjectURL(objectUrl);
    }, 1000);
  }
}

async function downloadCanvasAsPng(canvas: HTMLCanvasElement) {
  const blob = await canvasToBlob(canvas, "image/png");

  downloadBlob(blob, getExportFileName("png"));
}

async function downloadCanvasAsJpeg(canvas: HTMLCanvasElement, maximumDetail = false) {
  const blob = await canvasToBlob(canvas, "image/jpeg", maximumDetail ? 1 : 0.92);

  downloadBlob(blob, getExportFileName("jpg"));
}

async function downloadCanvasAsWebp(canvas: HTMLCanvasElement, maximumDetail = false) {
  const blob = await canvasToBlob(canvas, "image/webp", maximumDetail ? 1 : 0.9);

  downloadBlob(blob, getExportFileName("webp"));
}

function createSvgBlobFromCanvas(canvas: HTMLCanvasElement) {
  const pngDataUrl = canvas.toDataURL("image/png");
  const width = Math.max(1, Math.round(canvas.width));
  const height = Math.max(1, Math.round(canvas.height));
  const svg = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    `<image href="${pngDataUrl}" x="0" y="0" width="${width}" height="${height}" preserveAspectRatio="none"/>`,
    "</svg>",
  ].join("\n");

  return new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
}

function downloadCanvasAsSvg(canvas: HTMLCanvasElement) {
  const blob = createSvgBlobFromCanvas(canvas);

  downloadBlob(blob, getExportFileName("svg"));
}

function asciiToBytes(value: string) {
  const bytes = new Uint8Array(value.length);

  for (let index = 0; index < value.length; index += 1) {
    bytes[index] = value.charCodeAt(index) & 0xff;
  }

  return bytes;
}

function concatBytes(parts: Uint8Array[]) {
  const totalLength = parts.reduce((sum, part) => sum + part.length, 0);
  const output = new Uint8Array(totalLength);
  let offset = 0;

  for (const part of parts) {
    output.set(part, offset);
    offset += part.length;
  }

  return output;
}

function padPdfOffset(offset: number) {
  return offset.toString().padStart(10, "0");
}

async function createPdfBlobFromCanvas(canvas: HTMLCanvasElement, maximumDetail: boolean) {
  const image = await canvasToBlob(canvas, "image/jpeg", maximumDetail ? 1 : 0.95);
  const jpegBytes = new Uint8Array(await image.arrayBuffer());
  const pageWidth = Math.max(1, Math.round(canvas.width));
  const pageHeight = Math.max(1, Math.round(canvas.height));

  const objectBodies: Uint8Array[] = [
    asciiToBytes("<< /Type /Catalog /Pages 2 0 R >>"),
    asciiToBytes("<< /Type /Pages /Kids [3 0 R] /Count 1 >>"),
    asciiToBytes(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`,
    ),
    concatBytes([
      asciiToBytes(
        `<< /Type /XObject /Subtype /Image /Width ${canvas.width} /Height ${canvas.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.length} >>\nstream\n`,
      ),
      jpegBytes,
      asciiToBytes("\nendstream"),
    ]),
    asciiToBytes(
      `<< /Length ${`q ${pageWidth} 0 0 ${pageHeight} 0 0 cm /Im0 Do Q`.length} >>\nstream\nq ${pageWidth} 0 0 ${pageHeight} 0 0 cm /Im0 Do Q\nendstream`,
    ),
  ];

  const parts: Uint8Array[] = [asciiToBytes("%PDF-1.4\n%DroMap\n")];
  const offsets = [0];
  let byteOffset = parts[0].length;

  objectBodies.forEach((body, index) => {
    const objectStart = asciiToBytes(`${index + 1} 0 obj\n`);
    const objectEnd = asciiToBytes("\nendobj\n");

    offsets.push(byteOffset);
    parts.push(objectStart, body, objectEnd);
    byteOffset += objectStart.length + body.length + objectEnd.length;
  });

  const xrefOffset = byteOffset;
  const xrefLines = [
    "xref",
    `0 ${objectBodies.length + 1}`,
    "0000000000 65535 f ",
    ...offsets.slice(1).map((offset) => `${padPdfOffset(offset)} 00000 n `),
    "trailer",
    `<< /Size ${objectBodies.length + 1} /Root 1 0 R >>`,
    "startxref",
    String(xrefOffset),
    "%%EOF",
    "",
  ].join("\n");

  parts.push(asciiToBytes(xrefLines));

  return new Blob([concatBytes(parts)], { type: "application/pdf" });
}

async function downloadCanvasAsPdf(canvas: HTMLCanvasElement, maximumDetail = false) {
  const blob = await createPdfBlobFromCanvas(canvas, maximumDetail);

  downloadBlob(blob, getExportFileName("pdf"));
}

function stringifyCsvValue(value: unknown) {
  if (value === null || value === undefined) {
    return "";
  }

  if (typeof value === "string") {
    return value;
  }

  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }

  return JSON.stringify(value);
}

function escapeCsvValue(value: unknown) {
  const stringValue = stringifyCsvValue(value);

  if (!/[";\n\r]/.test(stringValue)) {
    return stringValue;
  }

  return `"${stringValue.replaceAll('"', '""')}"`;
}

function getFeatureVariant(feature: DroMapFeature) {
  if (feature.properties.type === "line") {
    return feature.properties.lineVariant ?? "straight";
  }

  if (feature.properties.type === "zone") {
    return feature.properties.zoneVariant ?? "polygon";
  }

  return "";
}

function getFeatureSymbolId(feature: DroMapFeature) {
  const symbol = feature.properties.symbol;

  if (!symbol) {
    return "";
  }

  return `${symbol.type}:${symbol.id}`;
}

function getPointCoordinates(feature: DroMapFeature) {
  if (feature.geometry.type !== "Point") {
    return { longitude: "", latitude: "" };
  }

  const [longitude, latitude] = feature.geometry.coordinates;

  return { longitude, latitude };
}

function createFeaturesCsv(features: DroMapFeature[], insets: DromapMapInset[]) {
  const headers = [
    "id",
    "type",
    "label",
    "legend_label",
    "geometry_type",
    "variant",
    "symbol",
    "locked",
    "order",
    "layer_id",
    "longitude",
    "latitude",
    "color",
    "weight",
    "opacity",
    "fill_color",
    "fill_opacity",
    "dash_style",
    "zone_stroke_enabled",
    "zone_fill_enabled",
    "zone_hatching_style",
    "zone_hatching_color",
    "zone_hatching_weight",
    "zone_hatching_spacing",
    "zone_dots_enabled",
    "zone_dots_color",
    "zone_dots_radius",
    "zone_dots_spacing",
    "marker_size",
    "marker_filled",
    "marker_rotation",
    "font_size",
    "text_rotation",
    "arrow_start",
    "arrow_end",
    "coordinates_json",
  ];
  if (insets.length) headers.push("inset_id", "inset_title");

  function featureRow(feature: DroMapFeature, inset?: DromapMapInset) {
    const style = feature.properties.style ?? {};
    const point = getPointCoordinates(feature);

    return [
      feature.id,
      feature.properties.type,
      feature.properties.label,
      feature.properties.legendLabel ?? "",
      feature.geometry.type,
      getFeatureVariant(feature),
      getFeatureSymbolId(feature),
      feature.properties.locked ?? false,
      feature.properties.order ?? "",
      feature.properties.layerId ?? "",
      point.longitude,
      point.latitude,
      style.color ?? "",
      style.weight ?? "",
      style.opacity ?? "",
      style.fillColor ?? "",
      style.fillOpacity ?? "",
      style.dashStyle ?? "",
      style.zoneStrokeEnabled ?? "",
      style.zoneFillEnabled ?? "",
      style.zoneHatchingStyle ?? "",
      style.zoneHatchingColor ?? "",
      style.zoneHatchingWeight ?? "",
      style.zoneHatchingSpacing ?? "",
      style.zoneDotsEnabled ?? "",
      style.zoneDotsColor ?? "",
      style.zoneDotsRadius ?? "",
      style.zoneDotsSpacing ?? "",
      style.markerSize ?? "",
      style.markerFilled ?? "",
      style.markerRotation ?? "",
      style.fontSize ?? "",
      style.textRotation ?? "",
      style.arrowStart ?? "",
      style.arrowEnd ?? "",
      feature.geometry.coordinates,
      ...(insets.length ? [inset?.id ?? "", inset?.title ?? ""] : []),
    ];
  }
  const rows = [
    ...features.map((feature) => featureRow(feature)),
    ...insets.flatMap((inset) => getInsetExportInput(inset).features.map((feature) => featureRow(feature, inset))),
  ];

  return [headers, ...rows]
    .map((row) => row.map(escapeCsvValue).join(";"))
    .join("\n");
}

export function downloadFeaturesAsCsv(features: DroMapFeature[], insets: DromapMapInset[] = []) {
  const csvContent = createFeaturesCsv(features, insets);
  const blob = new Blob([`\ufeff${csvContent}`], {
    type: "text/csv;charset=utf-8",
  });

  downloadBlob(blob, getExportFileName("csv"));
}

function createProjectJson(input: DownloadCanvasExportInput) {
  const basemap = getDromapBasemapConfig(
    input.basemapId ?? DEFAULT_DROMAP_BASEMAP_ID,
  );

  return {
    schema: "dromap.project",
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    application: "DroMap",
    natoMarkerPresets: input.natoMarkerPresets,
    intent:
      "Projet DroMap complet : source de vérité prévue pour un futur import/réouverture modifiable.",
    workspace: {
      bounds: input.workspaceBounds,
      basemapId: input.basemapId ?? DEFAULT_DROMAP_BASEMAP_ID,
      basemapLabel: basemap.label,
      basemapKind: basemap.kind,
      showCountryNeighborContext: input.showCountryNeighborContext !== false,
      basemapZoneColor: normalizeBasemapZoneColor(input.basemapZoneColor),
      showAllFeatureLabels: input.showAllFeatureLabels === true,
      showAllGeoJsonFeatureLabels: input.showAllGeoJsonFeatureLabels === true,
      featureMapLabelScale: input.featureMapLabelScale ?? 1,
      featureMapLabelOutlineWidth: input.featureMapLabelOutlineWidth ?? 1.5,
      basemapZoom: input.workspaceBasemapZoom,
      basemapBaseZoom:
        input.workspaceBasemapBaseZoom ?? input.workspaceBasemapZoom,
    },
    export: {
      markerClusters: input.markerClusters,
      format: input.exportFormat,
      mapInsets: input.mapInsets ?? [],
      insetMargin: input.insetMargin ?? 0,
      mainMapPlacement: input.mainMapPlacement ?? null,
      legendPlacement: input.legendPlacement ?? null,
      showBasemapLabels: input.showBasemapLabels !== false,
      mapTitle: {
        text: input.mapTitle ?? "",
        position: input.mapTitlePosition ?? { x: 0.5, y: 0.08 },
        placement: input.mapTitlePlacement ?? "map",
        pageAlignment: input.mapTitlePageAlignment ?? "composition",
        fontSize: input.mapTitleFontSize ?? 44,
        color: input.mapTitleColor ?? "#0f172a",
      },
      guestWatermarkMapPosition:
        input.guestWatermarkMapPosition ?? { x: 0.5, y: 0.95 },
      guestWatermarkText: normalizeGuestWatermarkText(input.guestWatermarkText),
      legendPosition: input.legendPosition,
      legendMapPosition: input.legendMapPosition ?? { x: 0, y: 0.84 },
      legendMapTitlePosition: input.legendMapTitlePosition ?? { x: 0.5, y: 0 },
      legendAppearance: {
        backgroundColor: input.legendBackgroundColor,
        sideWidth: input.legendSideWidth,
        bottomHeight: input.legendBottomHeight,
        titleFontSize: input.legendTitleFontSize,
        itemFontSize: input.legendItemFontSize,
        sectionTitleFontSize: input.legendSectionTitleFontSize,
        symbolSize: input.legendSymbolSize,
        itemGap: input.legendItemGap,
        labelGap: input.legendLabelGap,
        labelLineHeight: input.legendLabelLineHeight,
        sectionGap: input.legendSectionGap,
        mapBorderEnabled: input.legendMapBorderEnabled,
        mapBackgroundOpacity: input.legendMapBackgroundOpacity,
        mapBorderColor: input.legendMapBorderColor,
        mapBorderWidth: input.legendMapBorderWidth,
        mapBorderRadius: input.legendMapBorderRadius,
        mapPadding: input.legendMapPadding,
      },
      scaleBar: {
        enabled: input.scaleBarEnabled !== false,
        style: input.scaleBarStyle ?? "alternating",
        position: input.scaleBarPosition ?? "bottom-left",
        mapPosition: input.scaleBarMapPosition ?? null,
        size: input.scaleBarSize ?? 1,
      },
      northArrow: {
        enabled: input.northArrowEnabled !== false,
        style: input.northArrowStyle ?? "classic",
        position: input.northArrowPosition ?? "top-right",
        mapPosition: input.northArrowMapPosition ?? null,
        size: input.northArrowSize ?? 1,
      },
    },
    legend: {
      schemaVersion: 1,
      title: input.legendTitle,
      hiddenFeatureIds: input.hiddenLegendFeatureIds,
      hiddenGroupKeys: input.hiddenLegendGroupKeys,
      featureOrder: input.legendFeatureOrder,
      groupOrder: input.legendGroupOrder,
      sectionOrder: input.legendSectionOrder,
      groupLabels: input.legendGroupLabels,
      groupSections: input.legendGroupSections,
      customEntries: input.customLegendEntries,
      symbolOverrides: input.legendSymbolOverrides,
    },
    customMarkers: cloneJsonValue(
      input.customMarkers ??
        useEditorCustomMarkersStore.getState().customMarkers,
    ),
    layers: cloneJsonValue(input.layers ?? []),
    geoJsonLayers: cloneJsonValue(input.geoJsonLayers ?? []),
    features: cloneJsonValue(input.features),
  };
}

function createGeoJsonFeatureProperties(feature: DroMapFeature) {
  const variant = getFeatureVariant(feature);

  return {
    name: feature.properties.label,
    label: feature.properties.label,
    legend_label: feature.properties.legendLabel ?? null,
    dromap_type: feature.properties.type,
    dromap_variant: variant || null,
    dromap_locked: feature.properties.locked ?? false,
    dromap_order: feature.properties.order ?? null,
    dromap_layer_id: feature.properties.layerId ?? null,
    dromap_map_label_visibility:
      feature.properties.mapLabelVisibility ?? "inherit",
    dromap_map_label_scale: feature.properties.mapLabelScale ?? 1,
    dromap_map_label_offset: feature.properties.mapLabelOffset
      ? cloneJsonValue(feature.properties.mapLabelOffset)
      : null,
    style: cloneJsonValue(feature.properties.style ?? {}),
    symbol: feature.properties.symbol
      ? cloneJsonValue(feature.properties.symbol)
      : null,
    dromap: {
      schema: "dromap.geojson-feature",
      schemaVersion: 1,
      id: feature.id,
      featureType: feature.properties.type,
      label: feature.properties.label,
      legendLabel: feature.properties.legendLabel ?? null,
      mapLabelVisibility: feature.properties.mapLabelVisibility ?? "inherit",
      mapLabelScale: feature.properties.mapLabelScale ?? 1,
      mapLabelOffset: feature.properties.mapLabelOffset
        ? cloneJsonValue(feature.properties.mapLabelOffset)
        : null,
      lineVariant: feature.properties.lineVariant ?? null,
      curveHandleIndices: feature.properties.curveHandleIndices ?? null,
      ...(feature.properties.curveInterpolation && { curveInterpolation: feature.properties.curveInterpolation }),
      ...(feature.properties.lineAttachments && { lineAttachments: feature.properties.lineAttachments }),
      ...(feature.properties.lineAttachmentFrame && { lineAttachmentFrame: feature.properties.lineAttachmentFrame }),
      zoneVariant: feature.properties.zoneVariant ?? null,
      zoneShapeKind: feature.properties.zoneShapeKind ?? null,
      locked: feature.properties.locked ?? false,
      order: feature.properties.order ?? null,
      layerId: feature.properties.layerId ?? null,
      style: cloneJsonValue(feature.properties.style ?? {}),
      symbol: feature.properties.symbol
        ? cloneJsonValue(feature.properties.symbol)
        : null,
      source: feature.properties.source
        ? cloneJsonValue(feature.properties.source)
        : null,
      meta: cloneJsonValue(feature.properties.meta ?? { version: 1 }),
    },
  };
}

function getGeoJsonExportFeatures(input: DownloadCanvasExportInput) {
  return [
    ...input.features.map((feature) => ({
      type: "Feature",
      id: feature.id,
      geometry: cloneJsonValue(feature.geometry),
      properties: createGeoJsonFeatureProperties(feature),
    })),
    ...getRenderableGeoJsonLayers(input.geoJsonLayers ?? []).flatMap(
      (layer) =>
        layer.data.features.map((feature, index) => ({
          type: "Feature",
          id: feature.id ?? `${layer.id}-${index + 1}`,
          geometry: cloneJsonValue(feature.geometry),
          properties: {
            ...cloneJsonValue(feature.properties ?? {}),
            dromap_geojson_layer_id: layer.id,
            dromap_geojson_layer_name: layer.name,
            dromap_geojson_layer_style: cloneJsonValue(layer.style),
            dromap: {
              schema: "dromap.geojson-layer-feature",
              schemaVersion: 1,
              layerId: layer.id,
              layerName: layer.name,
              layerStyle: cloneJsonValue(layer.style),
            },
          },
        })),
    ),
  ];
}

function createFeaturesGeoJson(input: DownloadCanvasExportInput) {
  const basemap = getDromapBasemapConfig(input.basemapId ?? DEFAULT_DROMAP_BASEMAP_ID);
  const insets = input.mapInsets ?? [];
  return {
    type: "FeatureCollection",
    name: "DroMap export",
    dromap: {
      schema: "dromap.geojson",
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      intent:
        "GeoJSON standard enrichi DroMap. Prévu pour préparer le futur import manuel, bouton ou IA de routes, frontières, zones et marqueurs.",
      workspace: {
        bounds: input.workspaceBounds,
        basemapId: input.basemapId ?? DEFAULT_DROMAP_BASEMAP_ID,
        basemapLabel: basemap.label,
        basemapKind: basemap.kind,
        showCountryNeighborContext: input.showCountryNeighborContext !== false,
        basemapZoneColor: normalizeBasemapZoneColor(input.basemapZoneColor),
        showAllFeatureLabels: input.showAllFeatureLabels === true,
        showAllGeoJsonFeatureLabels: input.showAllGeoJsonFeatureLabels === true,
        featureMapLabelScale: input.featureMapLabelScale ?? 1,
        featureMapLabelOutlineWidth: input.featureMapLabelOutlineWidth ?? 1.5,
        basemapZoom: input.workspaceBasemapZoom,
      },
      legend: {
        title: input.legendTitle,
        hiddenFeatureIds: input.hiddenLegendFeatureIds,
        hiddenGroupKeys: input.hiddenLegendGroupKeys,
        featureOrder: input.legendFeatureOrder,
        groupOrder: input.legendGroupOrder,
        sectionOrder: input.legendSectionOrder,
        groupLabels: input.legendGroupLabels,
        groupSections: input.legendGroupSections,
      },
      ...(insets.length ? {
        mapInsets: insets.map(({ id, title, x, y, width, map }) => ({
          id, title, x, y, width, bounds: map.workspaceBounds, basemapId: map.basemapId,
        })),
      } : {}),
    },
    features: [
      ...getGeoJsonExportFeatures(input),
      ...insets.flatMap((inset) => getGeoJsonExportFeatures(getInsetExportInput(inset)).map((feature) => ({
        ...feature,
        id: `${inset.id}/${feature.id}`,
        properties: { ...feature.properties, dromap_inset_id: inset.id, dromap_inset_title: inset.title },
      }))),
    ],
  };
}

type ImportedGeoJsonFeatureCollection = {
  features: DroMapFeature[];
  skippedGeometries: number;
  workspaceBounds: WorkspaceBounds | null;
  sourceName: string | null;
  importId: string;
};

type GeoJsonImportOptions = {
  sourceName?: string;
  existingFeatureCount?: number;
};

type GeoJsonImportContext = {
  sourceName: string | null;
  importId: string;
  nextIndex: number;
  skippedGeometries: number;
};

function createGeoJsonImportId() {
  return `geojson-import-${Date.now()}-${
    globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2)
  }`;
}

function createImportedFeatureId() {
  return `geojson-${Date.now()}-${
    globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2)
  }`;
}

function parseNumberLike(value: unknown, fallback: number) {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }

  if (typeof value === "string") {
    const parsed = Number.parseFloat(value);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }

  return fallback;
}

function parseBooleanLike(value: unknown, fallback: boolean) {
  if (typeof value === "boolean") {
    return value;
  }

  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();

    if (["true", "1", "yes", "oui"].includes(normalized)) {
      return true;
    }

    if (["false", "0", "no", "non"].includes(normalized)) {
      return false;
    }
  }

  return fallback;
}

function getFirstStringProperty(
  properties: Record<string, unknown>,
  keys: string[],
): string | null {
  for (const key of keys) {
    const value = getRecordValue(properties, key);

    if (typeof value === "string" && value.trim().length > 0) {
      return value.trim();
    }

    if (typeof value === "number" && Number.isFinite(value)) {
      return String(value);
    }
  }

  return null;
}

function getFirstNumberProperty(
  properties: Record<string, unknown>,
  keys: string[],
  fallback: number,
) {
  for (const key of keys) {
    const value = getRecordValue(properties, key);
    const parsed = parseNumberLike(value, Number.NaN);

    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }

  return fallback;
}

function getDromapGeoJsonProperties(properties: Record<string, unknown>) {
  const dromap = getRecordValue(properties, "dromap");

  return isRecord(dromap) ? dromap : null;
}

function getImportedGeoJsonLabel(
  properties: Record<string, unknown>,
  fallback: string,
) {
  const dromap = getDromapGeoJsonProperties(properties);

  if (dromap) {
    const dromapLabel = getRecordValue(dromap, "label");
    if (typeof dromapLabel === "string" && dromapLabel.trim()) {
      return dromapLabel.trim();
    }
  }

  const directLabel = getFirstStringProperty(properties, [
    "name",
    "NAME",
    "Name",
    "nom",
    "NOM",
    "label",
    "LABEL",
    "title",
    "titre",
    "ref",
    "REF",
  ]);

  if (directLabel) {
    return directLabel;
  }

  const highway = getFirstStringProperty(properties, ["highway"]);
  if (highway) {
    const ref = getFirstStringProperty(properties, ["ref", "REF"]);
    return ref ? `Route ${ref}` : "Route";
  }

  const route = getFirstStringProperty(properties, ["route"]);
  if (route) {
    return route === "road" ? "Route" : route;
  }

  const boundary = getFirstStringProperty(properties, ["boundary"]);
  const adminLevel = getFirstStringProperty(properties, ["admin_level"]);
  if (boundary === "administrative" || adminLevel) {
    return "Frontière";
  }

  return fallback;
}

function getImportedGeoJsonLegendLabel(
  properties: Record<string, unknown>,
): string | undefined {
  const dromap = getDromapGeoJsonProperties(properties);
  const dromapLegendLabel = dromap
    ? getRecordValue(dromap, "legendLabel")
    : null;

  if (typeof dromapLegendLabel === "string" && dromapLegendLabel.trim()) {
    return dromapLegendLabel.trim();
  }

  const legendLabel = getFirstStringProperty(properties, [
    "legend_label",
    "legendLabel",
    "legend",
    "legende",
  ]);

  return legendLabel ?? undefined;
}

function getImportedGeoJsonStyleFromDromap(
  properties: Record<string, unknown>,
): DroMapFeature["properties"]["style"] | null {
  const dromap = getDromapGeoJsonProperties(properties);
  const dromapStyle = dromap ? getRecordValue(dromap, "style") : null;

  if (isRecord(dromapStyle)) {
    return cloneJsonValue(dromapStyle) as DroMapFeature["properties"]["style"];
  }

  const directStyle = getRecordValue(properties, "style");

  if (isRecord(directStyle)) {
    return cloneJsonValue(directStyle) as DroMapFeature["properties"]["style"];
  }

  return null;
}

function getImportedGeoJsonSymbol(
  properties: Record<string, unknown>,
): DroMapFeature["properties"]["symbol"] | undefined {
  const dromap = getDromapGeoJsonProperties(properties);
  const dromapSymbol = dromap ? getRecordValue(dromap, "symbol") : null;

  if (isRecord(dromapSymbol)) {
    const symbol = parseDromapMarkerSymbol(dromapSymbol);
    if (symbol) {
      return symbol;
    }
  }

  const directSymbol = getRecordValue(properties, "symbol");
  if (isRecord(directSymbol)) {
    const symbol = parseDromapMarkerSymbol(directSymbol);
    if (symbol) {
      return symbol;
    }
  }

  return { type: "builtin", id: "circle" };
}

function getImportedColor(
  properties: Record<string, unknown>,
  keys: string[],
  fallback: string,
) {
  return getFirstStringProperty(properties, keys) ?? fallback;
}

function getImportedMarkerStyle(
  properties: Record<string, unknown>,
): DroMapFeature["properties"]["style"] {
  const dromapStyle = getImportedGeoJsonStyleFromDromap(properties);

  if (dromapStyle) {
    return dromapStyle;
  }

  return {
    color: getImportedColor(
      properties,
      ["marker-color", "markerColor", "color", "stroke", "fill"],
      "#111827",
    ),
    weight: getFirstNumberProperty(properties, ["weight", "stroke-width"], 7),
    opacity: clamp(
      getFirstNumberProperty(properties, ["opacity", "marker-opacity"], 1),
      0,
      1,
    ),
    markerSize: clamp(
      getFirstNumberProperty(
        properties,
        ["marker-size", "markerSize", "size"],
        22,
      ),
      MIN_MARKER_SIZE,
      MAX_MARKER_SIZE,
    ),
    markerFilled: parseBooleanLike(
      getRecordValue(properties, "markerFilled"),
      true,
    ),
    markerRotation: clamp(
      getFirstNumberProperty(
        properties,
        ["marker-rotation", "markerRotation", "rotation"],
        0,
      ),
      -180,
      180,
    ),
  };
}

function getImportedLineStyle(
  properties: Record<string, unknown>,
): DroMapFeature["properties"]["style"] {
  const dromapStyle = getImportedGeoJsonStyleFromDromap(properties);

  if (dromapStyle) {
    return dromapStyle;
  }

  const lineDash = getFirstStringProperty(properties, [
    "dashStyle",
    "stroke-dashstyle",
    "strokeDashStyle",
    "stroke-dasharray",
    "strokeDasharray",
  ]);

  return {
    color: getImportedColor(
      properties,
      ["stroke", "strokeColor", "color", "colour"],
      "#2563eb",
    ),
    weight: clamp(
      getFirstNumberProperty(
        properties,
        ["stroke-width", "strokeWidth", "weight"],
        3,
      ),
      1,
      24,
    ),
    opacity: clamp(
      getFirstNumberProperty(
        properties,
        ["stroke-opacity", "strokeOpacity", "opacity"],
        0.9,
      ),
      0,
      1,
    ),
    dashStyle:
      lineDash && lineDash !== "solid" && lineDash !== "0" ? "dashed" : "solid",
    arrowStart: false,
    arrowEnd: false,
  };
}

function getImportedZoneStyle(
  properties: Record<string, unknown>,
): DroMapFeature["properties"]["style"] {
  const dromapStyle = getImportedGeoJsonStyleFromDromap(properties);

  if (dromapStyle) {
    return dromapStyle;
  }

  const strokeColor = getImportedColor(
    properties,
    ["stroke", "strokeColor", "color", "colour"],
    "#2563eb",
  );
  const fillColor = getImportedColor(
    properties,
    ["fill", "fillColor", "fill-color"],
    strokeColor,
  );
  const fillOpacity = clamp(
    getFirstNumberProperty(properties, ["fill-opacity", "fillOpacity"], 0.2),
    0,
    1,
  );

  return {
    color: strokeColor,
    weight: clamp(
      getFirstNumberProperty(
        properties,
        ["stroke-width", "strokeWidth", "weight"],
        2,
      ),
      1,
      24,
    ),
    opacity: clamp(
      getFirstNumberProperty(
        properties,
        ["stroke-opacity", "strokeOpacity", "opacity"],
        0.9,
      ),
      0,
      1,
    ),
    fillColor,
    fillOpacity,
    dashStyle: "solid",
    zoneStrokeEnabled: true,
    zoneFillEnabled: fillOpacity > 0,
    zoneHatchingStyle: "none",
    zoneHatchingColor: "#111827",
    zoneHatchingWeight: 2,
    zoneHatchingSpacing: 14,
    zoneDotsEnabled: false,
    zoneDotsColor: "#111827",
    zoneDotsRadius: 2,
    zoneDotsSpacing: 14,
  };
}

function getImportedTextStyle(
  properties: Record<string, unknown>,
): DroMapFeature["properties"]["style"] {
  const dromapStyle = getImportedGeoJsonStyleFromDromap(properties);

  if (dromapStyle) {
    return dromapStyle;
  }

  return {
    color: getImportedColor(
      properties,
      ["color", "textColor", "stroke"],
      "#111827",
    ),
    opacity: clamp(getFirstNumberProperty(properties, ["opacity"], 1), 0, 1),
    fontSize: clamp(
      getFirstNumberProperty(properties, ["fontSize", "font-size"], 22),
      1,
      96,
    ),
    textBold: false,
    textItalic: false,
    textRotation: 0,
    textBackgroundEnabled: false,
    textBackgroundColor: "#ffffff",
    textBackgroundOpacity: 0.85,
    textBorderEnabled: false,
    textBorderColor: "#111827",
    textBorderWidth: 2,
    textOutlineEnabled: true,
    textOutlineColor: "#ffffff",
    textOutlineWidth: 1.5,
  };
}

function getImportedDromapFeatureType(
  properties: Record<string, unknown>,
  geometryType: DroMapFeature["geometry"]["type"],
): DroMapFeature["properties"]["type"] | null {
  const dromap = getDromapGeoJsonProperties(properties);
  const rawType = dromap ? getRecordValue(dromap, "featureType") : null;

  if (rawType === "text" && geometryType === "Point") {
    return "text";
  }

  if (rawType === "marker" && geometryType === "Point") {
    return "marker";
  }

  if (rawType === "line" && geometryType === "LineString") {
    return "line";
  }

  if (rawType === "zone" && geometryType === "Polygon") {
    return "zone";
  }

  if (geometryType === "Point") {
    return "marker";
  }

  if (geometryType === "LineString") {
    return "line";
  }

  if (geometryType === "Polygon") {
    return "zone";
  }

  return null;
}

function getImportedLineVariant(
  properties: Record<string, unknown>,
): DroMapFeature["properties"]["lineVariant"] {
  const dromap = getDromapGeoJsonProperties(properties);
  const rawVariant = dromap ? getRecordValue(dromap, "lineVariant") : null;

  if (
    rawVariant === "freehand" ||
    rawVariant === "traced" ||
    rawVariant === "curved" ||
    rawVariant === "straight"
  ) {
    return rawVariant;
  }

  return "straight";
}

function getImportedZoneVariant(
  properties: Record<string, unknown>,
): DroMapFeature["properties"]["zoneVariant"] {
  const dromap = getDromapGeoJsonProperties(properties);
  const rawVariant = dromap ? getRecordValue(dromap, "zoneVariant") : null;

  if (
    rawVariant === "freehand" ||
    rawVariant === "shape" ||
    rawVariant === "boundary-fill" ||
    rawVariant === "polygon"
  ) {
    return rawVariant;
  }

  return "polygon";
}

function getImportedZoneShapeKind(
  properties: Record<string, unknown>,
): DroMapFeature["properties"]["zoneShapeKind"] | undefined {
  const dromap = getDromapGeoJsonProperties(properties);
  const rawShapeKind = dromap ? getRecordValue(dromap, "zoneShapeKind") : null;

  if (
    rawShapeKind === "rectangle" ||
    rawShapeKind === "circle" ||
    rawShapeKind === "ellipse"
  ) {
    return rawShapeKind;
  }

  return undefined;
}

function getImportedMapLabelVisibility(
  properties: Record<string, unknown>,
): DroMapFeature["properties"]["mapLabelVisibility"] | undefined {
  const dromap = getDromapGeoJsonProperties(properties);
  const rawVisibility = dromap
    ? getRecordValue(dromap, "mapLabelVisibility")
    : getRecordValue(properties, "dromap_map_label_visibility");

  if (
    rawVisibility === "inherit" ||
    rawVisibility === "show" ||
    rawVisibility === "hide"
  ) {
    return rawVisibility;
  }

  return undefined;
}

function getImportedMapLabelScale(properties: Record<string, unknown>) {
  const dromap = getDromapGeoJsonProperties(properties);
  const value = dromap
    ? getRecordValue(dromap, "mapLabelScale")
    : getRecordValue(properties, "dromap_map_label_scale");
  return typeof value === "number" && Number.isFinite(value)
    ? clamp(value, 0.5, 2.5)
    : undefined;
}


function getImportedMapLabelOffset(
  properties: Record<string, unknown>,
): DroMapFeature["properties"]["mapLabelOffset"] | undefined {
  const dromap = getDromapGeoJsonProperties(properties);
  const rawOffset = dromap
    ? getRecordValue(dromap, "mapLabelOffset")
    : getRecordValue(properties, "dromap_map_label_offset");

  if (!isRecord(rawOffset)) {
    return undefined;
  }

  const x = getRecordValue(rawOffset, "x");
  const y = getRecordValue(rawOffset, "y");
  const referenceZoom = getRecordValue(rawOffset, "referenceZoom");

  if (
    typeof x !== "number" ||
    !Number.isFinite(x) ||
    typeof y !== "number" ||
    !Number.isFinite(y) ||
    typeof referenceZoom !== "number" ||
    !Number.isFinite(referenceZoom)
  ) {
    return undefined;
  }

  return { x, y, referenceZoom };
}

function createImportedFeatureProperties(
  featureType: DroMapFeature["properties"]["type"],
  properties: Record<string, unknown>,
  fallbackLabel: string,
): DroMapFeature["properties"] {
  const label = getImportedGeoJsonLabel(properties, fallbackLabel);
  const legendLabel = getImportedGeoJsonLegendLabel(properties);
  const mapLabelVisibility = getImportedMapLabelVisibility(properties);
  const mapLabelOffset = getImportedMapLabelOffset(properties);
  const mapLabelScale = getImportedMapLabelScale(properties);
  const metadata = getDromapGeoJsonProperties(properties);
  const lineAttachments = readLineAttachments(metadata?.lineAttachments);
  const lineAttachmentFrame = readLineAttachmentFrame(metadata?.lineAttachmentFrame);
  const attachmentProperties = {
    ...(lineAttachments ? { lineAttachments } : {}),
    ...(lineAttachmentFrame ? { lineAttachmentFrame } : {}),
  };

  if (featureType === "marker") {
    return {
      type: "marker",
      ...attachmentProperties,
      style: getImportedMarkerStyle(properties),
      label,
      ...(legendLabel ? { legendLabel } : {}),
      ...(mapLabelVisibility ? { mapLabelVisibility } : {}),
      ...(mapLabelOffset ? { mapLabelOffset } : {}),
      ...(mapLabelScale ? { mapLabelScale } : {}),
      symbol: getImportedGeoJsonSymbol(properties),
      meta: { version: 1 },
    };
  }

  if (featureType === "text") {
    return {
      type: "text",
      ...attachmentProperties,
      style: getImportedTextStyle(properties),
      label,
      ...(legendLabel ? { legendLabel } : {}),
      ...(mapLabelVisibility ? { mapLabelVisibility } : {}),
      ...(mapLabelOffset ? { mapLabelOffset } : {}),
      ...(mapLabelScale ? { mapLabelScale } : {}),
      meta: { version: 1 },
    };
  }

  if (featureType === "line") {
    return {
      type: "line",
      ...attachmentProperties,
      style: getImportedLineStyle(properties),
      label,
      ...(legendLabel ? { legendLabel } : {}),
      ...(mapLabelVisibility ? { mapLabelVisibility } : {}),
      ...(mapLabelOffset ? { mapLabelOffset } : {}),
      ...(mapLabelScale ? { mapLabelScale } : {}),
      lineVariant: getImportedLineVariant(properties),
      curveHandleIndices: readCurveHandleIndices(metadata?.curveHandleIndices),
      ...(metadata?.curveInterpolation === "spline" ? { curveInterpolation: "spline" } : {}),
      meta: { version: 1 },
    };
  }

  const zoneShapeKind = getImportedZoneShapeKind(properties);

  return {
    type: "zone",
    ...attachmentProperties,
    style: getImportedZoneStyle(properties),
    label,
    ...(legendLabel ? { legendLabel } : {}),
    ...(mapLabelVisibility ? { mapLabelVisibility } : {}),
    ...(mapLabelOffset ? { mapLabelOffset } : {}),
    ...(mapLabelScale ? { mapLabelScale } : {}),
    zoneVariant: getImportedZoneVariant(properties),
    ...(zoneShapeKind ? { zoneShapeKind } : {}),
    meta: { version: 1 },
  };
}

function closePolygonRingIfNeeded(ring: [number, number][]) {
  if (ring.length === 0) {
    return ring;
  }

  const first = ring[0];
  const last = ring[ring.length - 1];

  if (first[0] === last[0] && first[1] === last[1]) {
    return ring;
  }

  return [...ring, first];
}

function parseGeoJsonPolygonCoordinates(
  value: unknown,
): [number, number][][] | null {
  if (!Array.isArray(value)) {
    return null;
  }

  const rings = value
    .map((ring) => {
      if (!Array.isArray(ring)) {
        return [];
      }

      const parsedRing = ring
        .map(parseCoordinatePosition)
        .filter((position): position is [number, number] => position !== null);

      return closePolygonRingIfNeeded(parsedRing);
    })
    .filter((ring) => ring.length >= 4);

  return rings.length > 0 ? rings : null;
}

function createImportedDroMapFeature(
  geometry: DroMapFeature["geometry"],
  properties: Record<string, unknown>,
  context: GeoJsonImportContext,
): DroMapFeature | null {
  const featureType = getImportedDromapFeatureType(properties, geometry.type);

  if (!featureType) {
    return null;
  }

  context.nextIndex += 1;

  const fallbackLabel =
    featureType === "marker"
      ? "Point GeoJSON"
      : featureType === "line"
        ? "Ligne GeoJSON"
        : featureType === "zone"
          ? "Zone GeoJSON"
          : "Texte GeoJSON";
  const parsedProperties = createImportedFeatureProperties(
    featureType,
    properties,
    fallbackLabel,
  );

  return {
    type: "Feature",
    id: createImportedFeatureId(),
    geometry,
    properties: {
      ...parsedProperties,
      order: context.nextIndex,
      source: {
        type: "geojson",
        importId: context.importId,
        sourceName: context.sourceName,
        originalProperties: cloneJsonValue(properties) as Record<
          string,
          unknown
        >,
      },
    },
  };
}

function parseGeometryRecordToDromapFeatures(
  geometry: Record<string, unknown>,
  properties: Record<string, unknown>,
  context: GeoJsonImportContext,
): DroMapFeature[] {
  const geometryType = getRecordValue(geometry, "type");
  const coordinates = getRecordValue(geometry, "coordinates");

  if (geometryType === "GeometryCollection") {
    const geometries = getRecordValue(geometry, "geometries");

    if (!Array.isArray(geometries)) {
      context.skippedGeometries += 1;
      return [];
    }

    return geometries.flatMap((item) =>
      isRecord(item)
        ? parseGeometryRecordToDromapFeatures(item, properties, context)
        : [],
    );
  }

  if (geometryType === "Point") {
    const point = parseCoordinatePosition(coordinates);
    const feature = point
      ? createImportedDroMapFeature(
          { type: "Point", coordinates: point },
          properties,
          context,
        )
      : null;

    if (!feature) {
      context.skippedGeometries += 1;
      return [];
    }

    return [feature];
  }

  if (geometryType === "MultiPoint") {
    if (!Array.isArray(coordinates)) {
      context.skippedGeometries += 1;
      return [];
    }

    const features = coordinates
      .map((point) => parseCoordinatePosition(point))
      .filter((point): point is [number, number] => point !== null)
      .map((point) =>
        createImportedDroMapFeature(
          { type: "Point", coordinates: point },
          properties,
          context,
        ),
      )
      .filter((feature): feature is DroMapFeature => feature !== null);

    if (features.length === 0) {
      context.skippedGeometries += 1;
    }

    return features;
  }

  if (geometryType === "LineString") {
    const line = parseLineCoordinates(coordinates);
    const feature = line
      ? createImportedDroMapFeature(
          { type: "LineString", coordinates: line },
          properties,
          context,
        )
      : null;

    if (!feature) {
      context.skippedGeometries += 1;
      return [];
    }

    return [feature];
  }

  if (geometryType === "MultiLineString") {
    if (!Array.isArray(coordinates)) {
      context.skippedGeometries += 1;
      return [];
    }

    const features = coordinates
      .map(parseLineCoordinates)
      .filter((line): line is [number, number][] => line !== null)
      .map((line) =>
        createImportedDroMapFeature(
          { type: "LineString", coordinates: line },
          properties,
          context,
        ),
      )
      .filter((feature): feature is DroMapFeature => feature !== null);

    if (features.length === 0) {
      context.skippedGeometries += 1;
    }

    return features;
  }

  if (geometryType === "Polygon") {
    const polygon = parseGeoJsonPolygonCoordinates(coordinates);
    const feature = polygon
      ? createImportedDroMapFeature(
          { type: "Polygon", coordinates: polygon },
          properties,
          context,
        )
      : null;

    if (!feature) {
      context.skippedGeometries += 1;
      return [];
    }

    return [feature];
  }

  if (geometryType === "MultiPolygon") {
    if (!Array.isArray(coordinates)) {
      context.skippedGeometries += 1;
      return [];
    }

    const features = coordinates
      .map(parseGeoJsonPolygonCoordinates)
      .filter((polygon): polygon is [number, number][][] => polygon !== null)
      .map((polygon) =>
        createImportedDroMapFeature(
          { type: "Polygon", coordinates: polygon },
          properties,
          context,
        ),
      )
      .filter((feature): feature is DroMapFeature => feature !== null);

    if (features.length === 0) {
      context.skippedGeometries += 1;
    }

    return features;
  }

  context.skippedGeometries += 1;
  return [];
}

function parseGeoJsonFeatureRecord(
  value: Record<string, unknown>,
  context: GeoJsonImportContext,
): DroMapFeature[] {
  const type = getRecordValue(value, "type");

  if (type === "Feature") {
    const geometry = getRecordValue(value, "geometry");
    const properties = getRecordValue(value, "properties");

    if (!isRecord(geometry)) {
      context.skippedGeometries += 1;
      return [];
    }

    return parseGeometryRecordToDromapFeatures(
      geometry,
      isRecord(properties) ? properties : {},
      context,
    );
  }

  if (typeof type === "string") {
    return parseGeometryRecordToDromapFeatures(value, {}, context);
  }

  context.skippedGeometries += 1;
  return [];
}

function parseGeoJsonRootWorkspaceBounds(value: Record<string, unknown>) {
  const dromap = getRecordValue(value, "dromap");

  if (!isRecord(dromap)) {
    return null;
  }

  const workspace = getRecordValue(dromap, "workspace");

  if (!isRecord(workspace)) {
    return null;
  }

  return parseWorkspaceBounds(getRecordValue(workspace, "bounds"));
}

export function getWorkspaceBoundsFromDromapFeatures(
  features: DroMapFeature[],
): WorkspaceBounds | null {
  const lngs: number[] = [];
  const lats: number[] = [];

  function collectPosition(position: [number, number]) {
    const parsed = parseCoordinatePosition(position);

    if (!parsed) {
      return;
    }

    lngs.push(parsed[0]);
    lats.push(parsed[1]);
  }

  for (const feature of features) {
    if (feature.geometry.type === "Point") {
      collectPosition(feature.geometry.coordinates);
      continue;
    }

    if (feature.geometry.type === "LineString") {
      feature.geometry.coordinates.forEach(collectPosition);
      continue;
    }

    if (feature.geometry.type === "Polygon") {
      feature.geometry.coordinates.forEach((ring) =>
        ring.forEach(collectPosition),
      );
    }
  }

  if (lngs.length === 0 || lats.length === 0) {
    return null;
  }

  let west = Math.min(...lngs);
  let east = Math.max(...lngs);
  let south = Math.min(...lats);
  let north = Math.max(...lats);

  const lngSpan = east - west;
  const latSpan = north - south;
  const paddingLng = lngSpan > 0 ? Math.max(lngSpan * 0.08, 0.02) : 0.08;
  const paddingLat = latSpan > 0 ? Math.max(latSpan * 0.08, 0.02) : 0.08;

  west = clamp(west - paddingLng, -360, 360);
  east = clamp(east + paddingLng, -360, 360);
  south = clamp(south - paddingLat, -85.05112878, 85.05112878);
  north = clamp(north + paddingLat, -85.05112878, 85.05112878);

  if (east - west < 0.000001 || north - south < 0.000001) {
    return null;
  }

  return {
    southWest: { lat: south, lng: west },
    northEast: { lat: north, lng: east },
  };
}

export function parseGeoJsonToDromapFeatures(
  jsonText: string,
  options: GeoJsonImportOptions = {},
): ImportedGeoJsonFeatureCollection {
  const parsed = JSON.parse(jsonText) as unknown;

  if (!isRecord(parsed)) {
    throw new Error(
      "Import GeoJSON impossible : le fichier doit contenir un objet GeoJSON.",
    );
  }

  const context: GeoJsonImportContext = {
    sourceName: options.sourceName ?? null,
    importId: createGeoJsonImportId(),
    nextIndex: Math.max(0, options.existingFeatureCount ?? 0),
    skippedGeometries: 0,
  };
  const type = getRecordValue(parsed, "type");
  let features: DroMapFeature[] = [];

  if (type === "FeatureCollection") {
    const rawFeatures = getRecordValue(parsed, "features");

    if (!Array.isArray(rawFeatures)) {
      throw new Error(
        "Import GeoJSON impossible : FeatureCollection sans tableau features.",
      );
    }

    features = rawFeatures.flatMap((item) =>
      isRecord(item) ? parseGeoJsonFeatureRecord(item, context) : [],
    );
  } else if (type === "Feature" || typeof type === "string") {
    features = parseGeoJsonFeatureRecord(parsed, context);
  } else {
    throw new Error("Import GeoJSON impossible : type GeoJSON non reconnu.");
  }

  const workspaceBounds =
    parseGeoJsonRootWorkspaceBounds(parsed) ??
    getWorkspaceBoundsFromDromapFeatures(features);

  return {
    features,
    skippedGeometries: context.skippedGeometries,
    workspaceBounds,
    sourceName: context.sourceName,
    importId: context.importId,
  };
}

export function downloadProjectAsJson(input: DownloadCanvasExportInput) {
  const jsonContent = JSON.stringify(createProjectJson(input), null, 2);
  const blob = new Blob([jsonContent], {
    type: "application/json;charset=utf-8",
  });

  downloadBlob(blob, getExportFileName("json"));
}

export function downloadFeaturesAsGeoJson(input: DownloadCanvasExportInput) {
  const geoJsonContent = JSON.stringify(createFeaturesGeoJson(input), null, 2);
  const blob = new Blob([geoJsonContent], {
    type: "application/geo+json;charset=utf-8",
  });

  downloadBlob(blob, getExportFileName("geojson"));
}

function drawMapFurniture(ctx: CanvasRenderingContext2D, input: DownloadCanvasExportInput, rect: ExportCanvasRect, pageRect?: ExportCanvasRect) {
  const scaleBarPosition = input.scaleBarPosition ?? "bottom-left";
  const northArrowPosition = input.northArrowPosition ?? "top-right";
  const scaleBarEnabled = input.scaleBarEnabled !== false;
  const northArrowEnabled = input.northArrowEnabled !== false;
  const scaleBarSize = Math.min(2, Math.max(0.5, input.scaleBarSize ?? 1));
  const northArrowSize = Math.min(2, Math.max(0.5, input.northArrowSize ?? 1));
  const mapElementsSharePosition =
    scaleBarEnabled &&
    northArrowEnabled &&
    !input.scaleBarMapPosition &&
    !input.northArrowMapPosition &&
    scaleBarPosition === northArrowPosition;

  drawExportScaleBarOnCanvas(ctx, {
    enabled: scaleBarEnabled,
    style: input.scaleBarStyle ?? "alternating",
    position: scaleBarPosition,
    mapPosition: input.scaleBarMapPosition ?? null,
    workspaceBounds: input.workspaceBounds,
    mapRect: rect,
    pageRect,
    units: input.scaleUnits,
    size: scaleBarSize,
  });

  drawExportNorthArrowOnCanvas(ctx, {
    enabled: northArrowEnabled,
    style: input.northArrowStyle ?? "classic",
    position: northArrowPosition,
    mapPosition: input.northArrowMapPosition ?? null,
    collisionOffset:
      mapElementsSharePosition ? 56 * Math.max(scaleBarSize, northArrowSize) : 0,
    mapRect: rect,
    pageRect,
    size: northArrowSize,
  });
}

async function drawMapArtwork(
  ctx: CanvasRenderingContext2D,
  input: DownloadCanvasExportInput,
  points: WorkspaceBoundsPoints,
  basemap: DromapBasemapConfig,
  layout: Pick<ExportLayout, "canvasWidth" | "canvasHeight" | "mapRect" | "logicalMapSize" | "mapRenderScale">,
  safePixelRatio: number,
  quality: ExportVisualQuality,
  onProgress?: VisualExportProgressCallback,
  isolatedMarkers = false,
  deferFurniture = false,
) {
  const featuresByDrawOrder = getFeaturesByDrawOrder(input.features);
  const featuresBelowBasemapLabels = featuresByDrawOrder.filter(
    (feature) => feature.properties.belowBasemapLabels === true,
  );
  const foregroundFeatures = featuresByDrawOrder.filter(
    (feature) => feature.properties.belowBasemapLabels !== true,
  );
  const hasVisibleGeoJson = getRenderableGeoJsonLayers(input.geoJsonLayers ?? []).length > 0;
  onProgress?.({ percent: 10, label: "Chargement du fond de carte…" });
  const projection = await drawBasemap(
    ctx,
    points,
    layout.mapRect,
    layout.logicalMapSize,
    input.workspaceBasemapZoom,
    basemap,
    safePixelRatio,
    quality,
    input.showBasemapLabels !== false,
    hasVisibleGeoJson || featuresBelowBasemapLabels.length > 0,
    onProgress,
    input.requireCompleteBasemap,
  );

  onProgress?.({ percent: 86, label: "Composition de la carte et de la légende…" });
  await drawBasemapBoundaryOverlay(
    ctx,
    basemap,
    input.showCountryNeighborContext !== false,
    normalizeBasemapZoneColor(input.basemapZoneColor),
    featuresByDrawOrder,
    layout.mapRect,
    projection,
  );
  const projectionVisualZoom = getProjectionVisualZoom(projection);
  const editorZoom = input.geoJsonPointEditorZoom ?? input.workspaceBasemapBaseZoom ?? input.workspaceBasemapZoom;
  drawGeoJsonLayersOnCanvas(
    ctx,
    input.geoJsonLayers,
    layout.mapRect,
    projection,
    layout.mapRenderScale,
    input.workspaceBounds,
    editorZoom == null ? layout.mapRenderScale : getVisualZoomScale(projectionVisualZoom, editorZoom),
  );

  clearOutsideMapRect(
    ctx,
    {
      width: layout.canvasWidth,
      height: layout.canvasHeight,
    },
    layout.mapRect,
  );

  const fallbackReferenceZoom = input.workspaceBasemapBaseZoom ?? input.workspaceBasemapZoom ?? projectionVisualZoom;

  const drawMapFeature = (feature: DroMapFeature) => {
    const field = feature.properties.style.clusterBadge?.heat;
    if (field) {
      const {canvas, north, south, west, east} = heatImage(field);
      const rect = layout.mapRect;
      const project = (lat: number, lng: number) => projectToCanvas({lat,lng}, rect,
        projection.zoom, projection.projectedNorthWest, projection.scaleX, projection.scaleY);
      const a = project(north, west), b = project(south, east);
      ctx.save();
      ctx.beginPath();
      ctx.rect(rect.x, rect.y, rect.width, rect.height);
      ctx.clip();
      ctx.globalAlpha = feature.properties.style.opacity ?? 1;
      ctx.drawImage(canvas, a.x, a.y, b.x-a.x, b.y-a.y);
      ctx.restore();
      return;
    }
    const graphicScale = getFeatureVisualScaleForStaticRender(feature, projectionVisualZoom, fallbackReferenceZoom);
    drawFeature(
      ctx,
      feature,
      layout.mapRect,
      projection,
      graphicScale,
    );
    for (const branch of getAttachedFeatures(feature)) {
      if (branch.properties.type === "zone" || branch.properties.style.opacity !== 0) {
        drawFeature(ctx, branch, layout.mapRect, projection, graphicScale);
      }
    }
  };

  const restoreMarkers = isolatedMarkers
    ? setTransientCustomMarkers(input.customMarkers ?? [])
    : undefined;
  try {
    featuresBelowBasemapLabels.forEach(drawMapFeature);

    if (projection.basemapSymbols) {
      const { x, y, width, height } = layout.mapRect;
      ctx.drawImage(projection.basemapSymbols, x, y, width, height);
    }

    foregroundFeatures.forEach(drawMapFeature);

    if (!deferFurniture) drawMapFurniture(ctx, input, layout.mapRect);

    if (!isolatedMarkers && input.insetMargin !== 0) drawMapBorder(ctx, layout.mapRect);

    // Les étiquettes reprennent la taille et le décalage résolus dans
    // l'éditeur, puis appliquent uniquement l'écart d'échelle cartographique
    // propre au rendu export. La qualité augmente la définition, jamais les
    // proportions relatives de la carte.
    const hasEditorFeatureMapLabelContext =
      typeof input.featureMapLabelRenderScale === "number" &&
      Number.isFinite(input.featureMapLabelRenderScale) &&
      typeof input.featureMapLabelEditorVisualZoom === "number" &&
      Number.isFinite(input.featureMapLabelEditorVisualZoom);
    const featureMapLabelEditorOffsetScale = hasEditorFeatureMapLabelContext
      ? 2 **
        (projectionVisualZoom -
          (input.featureMapLabelEditorVisualZoom as number))
      : 1;
    const exportFeatureMapLabelRenderScale = hasEditorFeatureMapLabelContext
      ? (input.featureMapLabelRenderScale as number) *
        featureMapLabelEditorOffsetScale
      : layout.mapRenderScale * (input.featureMapLabelScale ?? 1);

    // Les étiquettes sont calculées ensemble afin d'éviter les chevauchements.
    // Si l'éditeur a déjà résolu leur placement, ce décalage devient la source
    // de vérité pour la preview et le fichier final.
    const featureMapLabelLayouts = createCanvasFeatureMapLabelLayouts(
      ctx,
      featuresByDrawOrder,
      points,
      layout.mapRect,
      projection,
      (feature) =>
        getFeatureVisualScaleForStaticRender(
          feature,
          projectionVisualZoom,
          fallbackReferenceZoom,
        ),
      input.showAllGeoJsonFeatureLabels === true,
      input.showAllFeatureLabels === true,
      input.featureMapLabelScale ?? 1,
      exportFeatureMapLabelRenderScale,
      input.featureMapLabelEditorOffsets,
      featureMapLabelEditorOffsetScale,
      projectionVisualZoom,
    );

    for (const feature of featuresByDrawOrder) {
      drawFeatureMapLabel(
        ctx,
        featureMapLabelLayouts.get(feature.id),
        (input.featureMapLabelOutlineWidth ?? 1.5) *
          featureMapLabelEditorOffsetScale,
      );
    }
  } finally {
    restoreMarkers?.();
  }
}

function getInsetExportInput(inset: DromapMapInset): DownloadCanvasExportInput {
  const { map } = inset;
  return {
    ...getDefaultDromapEditorExportSettings(),
    ...map,
    requireCompleteBasemap: true,
    features: getRenderableFeaturesForLayers(map.features, map.layers ?? [], {
      workspaceBounds: map.workspaceBounds,
    }),
    workspaceBasemapZoom: map.workspaceBasemapZoom ?? map.workspaceBasemapBaseZoom ?? null,
    scaleBarEnabled: false,
    northArrowEnabled: false,
  };
}

async function drawInsetArtwork(
  ctx: CanvasRenderingContext2D,
  inset: DromapMapInset,
  rect: ExportCanvasRect,
) {
  const input = getInsetExportInput(inset);
  const points = getWorkspaceBoundsPoints(input.workspaceBounds);
  if (!points) throw new Error("La zone de l’encart est invalide.");
  validateExportGeometry(input);

  const basemap = getDromapBasemapConfig(input.basemapId ?? DEFAULT_DROMAP_BASEMAP_ID);
  const restoreMarkers = setTransientCustomMarkers(input.customMarkers ?? []);
  let preloadImages: Promise<void>;
  try {
    // Les définitions sont résolues avant que le préchargement attende les images.
    preloadImages = preloadCustomMarkerImagesForFeatures(input.features);
  } finally {
    restoreMarkers();
  }
  await Promise.all([
    preloadImages,
    preloadCountryFlagImages(input.features),
    input.features.some(featureNeedsMarkerSymbolCatalog) ? loadMarkerSymbolCatalog() : undefined,
  ]);

  ctx.save();
  try {
    ctx.beginPath();
    ctx.rect(rect.x, rect.y, rect.width, rect.height);
    ctx.clip();
    await drawMapArtwork(ctx, input, points, basemap, {
      mapRect: rect,
      canvasWidth: rect.x + rect.width,
      canvasHeight: rect.y + rect.height,
      logicalMapSize: { width: rect.width, height: rect.height },
      mapRenderScale: 1,
    }, INSET_ARTWORK_PIXEL_RATIO, "standard", undefined, true);


  } finally {
    ctx.restore();
  }
}

const insetArtworkCache = new Map<string, { signature: string; artwork: Promise<HTMLCanvasElement> }>();
const INSET_ARTWORK_PIXEL_RATIO = 2;

function getInsetArtwork(inset: DromapMapInset, size: { width: number; height: number }) {
  const { savedAt, mapView, toolShortcuts, activeLayerId, ...cartography } = inset.map;
  // La vue de navigation et l'heure de sauvegarde ne font pas partie du rendu.
  void savedAt;
  void mapView;
  void toolShortcuts;
  void activeLayerId;
  const signature = JSON.stringify([cartography, size]);
  const cached = insetArtworkCache.get(inset.id);
  if (cached?.signature === signature) return cached.artwork;

  const artwork = renderInsetArtwork(inset, size);
  insetArtworkCache.delete(inset.id);
  insetArtworkCache.set(inset.id, { signature, artwork });
  if (insetArtworkCache.size > 8) {
    const oldest = insetArtworkCache.keys().next().value;
    if (oldest !== undefined) insetArtworkCache.delete(oldest);
  }
  void artwork.catch(() => {
    if (insetArtworkCache.get(inset.id)?.artwork === artwork) insetArtworkCache.delete(inset.id);
  });
  return artwork;
}

async function renderInsetArtwork(inset: DromapMapInset, { width, height }: { width: number; height: number }) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(width * INSET_ARTWORK_PIXEL_RATIO);
  canvas.height = Math.ceil(height * INSET_ARTWORK_PIXEL_RATIO);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Impossible de créer l’aperçu de l’encart.");
  ctx.scale(canvas.width / width, canvas.height / height);
  await drawInsetArtwork(ctx, inset, { x: 0, y: 0, width, height });
  return canvas;
}

export async function createInsetPreview(inset: DromapMapInset, size: { width: number; height: number }) {
  const artwork = getInsetArtwork(inset, size);
  const canvas = await artwork;
  // L’encart en cache sert aussi à l’export final.
  try {
    const url = canvas.toDataURL("image/png");
    if (url === "data:,") throw new Error("L’aperçu de l’encart n’a produit aucune image.");
    return url;
  } catch (error) {
    if (insetArtworkCache.get(inset.id)?.artwork === artwork) insetArtworkCache.delete(inset.id);
    throw error;
  }
}

async function renderCanvasExportToCanvas(
  input: DownloadCanvasExportInput,
  pixelRatio: number,
  quality: ExportVisualQuality = "standard",
  showDromapGuestWatermark = false,
  onProgress?: VisualExportProgressCallback,
) {
  validateExportGeometry(input);
  const points = getWorkspaceBoundsPoints(input.workspaceBounds);

  if (!points) {
    throw new Error("Zone de travail invalide.");
  }

  const basemap = getDromapBasemapConfig(
    input.basemapId ?? DEFAULT_DROMAP_BASEMAP_ID,
  );
  const appearance = normalizeLegendAppearance({
    backgroundColor: input.legendBackgroundColor,
    sideWidth: input.legendSideWidth,
    bottomHeight: input.legendBottomHeight,
    titleFontSize: input.legendTitleFontSize,
    itemFontSize: input.legendItemFontSize,
    sectionTitleFontSize: input.legendSectionTitleFontSize,
    symbolSize: input.legendSymbolSize,
    itemGap: input.legendItemGap,
    labelGap: input.legendLabelGap,
    labelLineHeight: input.legendLabelLineHeight,
    sectionGap: input.legendSectionGap,
    mapBorderEnabled: input.legendMapBorderEnabled,
    mapBackgroundOpacity: input.legendMapBackgroundOpacity,
    mapBorderColor: input.legendMapBorderColor,
    mapBorderWidth: input.legendMapBorderWidth,
    mapBorderRadius: input.legendMapBorderRadius,
    mapPadding: input.legendMapPadding,
  });

  const allLegendFeatures = getVisibleLegendFeatures({
    features: [...input.features, ...getInsetLegendMarkers(input.mapInsets ?? [])],
    hiddenLegendFeatureIds: [],
    legendFeatureOrder: input.legendFeatureOrder,
  });
  const hiddenLegendFeatureIds = new Set(input.hiddenLegendFeatureIds);
  const hiddenLegendGroupKeys = new Set(input.hiddenLegendGroupKeys);
  const visibleLegendEntries = mergeLegendEntriesWithCustomEntries(
    mergeLegendEntriesWithGeoJsonLayers(
      getLegendEntries(allLegendFeatures, {
        t: input.t,
        basemap,
        basemapZoneColor: input.basemapZoneColor,
        legendGroupLabels: input.legendGroupLabels,
        legendGroupSections: input.legendGroupSections,
        legendGroupOrder: input.legendGroupOrder,
      }),
      input.geoJsonLayers ?? [],
      {
        t: input.t,
        legendGroupLabels: input.legendGroupLabels,
        legendGroupSections: input.legendGroupSections,
        legendGroupOrder: input.legendGroupOrder,
        workspaceBounds: input.workspaceBounds,
      },
    ),
    input.customLegendEntries,
    {
      legendGroupLabels: input.legendGroupLabels,
      legendGroupSections: input.legendGroupSections,
      legendGroupOrder: input.legendGroupOrder,
      legendSymbolOverrides: input.legendSymbolOverrides,
    },
  ).filter((entry) => {
    if (hiddenLegendGroupKeys.has(entry.dedupeKey)) {
      return false;
    }

    // Les nuances automatiques de superposition restent indépendantes des
    // zones sources, même si une entrée de zone est masquée.
    if (entry.isAutomaticOverlap) {
      return true;
    }

    return !(
      entry.featureIds.length > 0 &&
      entry.featureIds.every((featureId) =>
        hiddenLegendFeatureIds.has(featureId),
      )
    );
  });
  const legendFeatures = visibleLegendEntries.map(({ representativeFeature }) => representativeFeature);
  const needsMarkerCatalog = input.features.some(featureNeedsMarkerSymbolCatalog) ||
    legendFeatures.some(featureNeedsMarkerSymbolCatalog);
  await Promise.all([
    preloadCustomMarkerImagesForFeatures(input.features),
    preloadCustomMarkerImagesForFeatures(legendFeatures, true),
    preloadCountryFlagImages([...input.features, ...legendFeatures]),
    needsMarkerCatalog ? loadMarkerSymbolCatalog() : undefined,
  ]);

  const visibleLegendDisplayItems = createExportLegendDisplayItems(
    visibleLegendEntries,
    {
      legendSectionOrder: input.legendSectionOrder,
      includeEmptySections: true,
    },
  );

  const safeLegendTitle = getSafeLegendTitle(input.t ? getLegendDisplayTitle(input.legendTitle, input.t) : input.legendTitle);
  const hasVisibleLegendEntries = visibleLegendEntries.length > 0;
  const hasVisibleLegendSections = visibleLegendDisplayItems.some(
    (item) => item.type === "section",
  );
  const hasVisibleLegendTitle = safeLegendTitle.length > 0;
  const hasVisibleLegendBody =
    hasVisibleLegendEntries || hasVisibleLegendSections;
  const hasVisibleLegend = hasVisibleLegendBody || hasVisibleLegendTitle;
  const effectiveLegendPosition = hasVisibleLegend
    ? input.legendPosition
    : "map";
  const shouldDrawLegendPanel = hasVisibleLegend;

  const legendSymbolMetrics = visibleLegendEntries.map((entry) =>
    getExportLegendEntrySymbolMetrics(entry, appearance.symbolSize),
  );
  const legendSymbolVisualHeights = visibleLegendEntries.map((entry, index) =>
    getExportLegendEntrySymbolVisualHeight(
      entry,
      legendSymbolMetrics[index]?.symbolSize ?? appearance.symbolSize,
    ),
  );

  const layout = createExportLayout({
    insetMargin: input.insetMargin,
    mainMapPlacement: input.mapInsets?.some((inset) => inset.visible !== false) ? input.mainMapPlacement : null,
    legendPlacement: input.mapInsets?.some((inset) => inset.visible !== false) ? input.legendPlacement : null,
    workspaceBounds: input.workspaceBounds,
    legendPosition: effectiveLegendPosition,
    legendMapPosition: input.legendMapPosition,
    exportFormat: input.exportFormat,
    legendFeaturesCount: hasVisibleLegendBody
      ? visibleLegendDisplayItems.length
      : 0,
    appearance,
    pageTitle: input.mapTitlePlacement === "page"
      ? {
          text: input.mapTitle ?? "",
          fontSize: input.mapTitleFontSize,
          alignment: input.mapTitlePageAlignment,
        }
      : undefined,
    mapLegendContent: hasVisibleLegend
      ? {
          title: safeLegendTitle,
          entryLabels: visibleLegendEntries.map((entry) => entry.label),
          entrySymbolSizes: legendSymbolMetrics.map(
            (metrics) => metrics.symbolSize,
          ),
          entrySymbolBoxWidths: legendSymbolMetrics.map(
            (metrics) => metrics.symbolBoxWidth,
          ),
          sectionLabels: visibleLegendDisplayItems
            .filter((item) => item.type === "section")
            .map((item) => (item.type === "section" ? item.label : "")),
          items: visibleLegendDisplayItems.map((item) => {
            if (item.type === "section") {
              return { type: "section" as const, label: item.label };
            }

            const metrics = legendSymbolMetrics[item.entryIndex];

            return {
              type: "entry" as const,
              label: visibleLegendEntries[item.entryIndex]?.label ?? input.t?.("Sans nom") ?? "Sans nom",
              symbolSize: metrics?.symbolSize ?? appearance.symbolSize,
              symbolBoxWidth:
                metrics?.symbolBoxWidth ??
                getExportLegendEntrySymbolMetrics(
                  undefined,
                  appearance.symbolSize,
                ).symbolBoxWidth,
              symbolVisualHeight:
                legendSymbolVisualHeights[item.entryIndex] ??
                getExportLegendEntrySymbolVisualHeight(
                  undefined,
                  appearance.symbolSize,
                ),
            };
          }),
        }
      : undefined,
  });

  if (!layout) {
    throw new Error("Mise en page d’export impossible.");
  }

  const visibleInsets = (input.mapInsets ?? []).filter((inset) => inset.visible !== false);
  const credits = getCompositionCredits(
    input.basemapId, input.features, input.geoJsonLayers ?? [], visibleInsets,
    input.creatorAttribution?.required ? input.creatorAttribution.label : undefined,
  );
  const creditsLayout = getCompositionCreditsLayout(layout, credits, input.creditsPlacement, visibleInsets.length > 0);
  const safePixelRatio = basemap.id === "ign-satellite" && quality === "very-high"
    ? Math.max(
        MAX_EXPORT_PIXEL_RATIO,
        Math.min(
          pixelRatio,
          MAX_SATELLITE_EXPORT_SIDE / Math.max(layout.canvasWidth, creditsLayout.height),
          Math.sqrt(MAX_SATELLITE_EXPORT_PIXELS / (layout.canvasWidth * creditsLayout.height)),
        ),
      )
    : clamp(pixelRatio, 0.25, MAX_EXPORT_PIXEL_RATIO);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(layout.canvasWidth * safePixelRatio));
  canvas.height = Math.max(1, Math.round(creditsLayout.height * safePixelRatio));

  const ctx = canvas.getContext("2d");

  if (!ctx) {
    throw new Error("Impossible de créer le contexte canvas.");
  }

  ctx.scale(safePixelRatio, safePixelRatio);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = safePixelRatio >= 2 ? "high" : "medium";

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, layout.canvasWidth, creditsLayout.height);

  const page = { width: layout.canvasWidth, height: layout.canvasHeight, reference: layout.insetReference };
  const pageRect = { x: 0, y: 0, width: page.width, height: page.height };
  const placeFurnitureOnPage = visibleInsets.length > 0 ||
    input.scaleBarMapPosition?.space === "page" || input.northArrowMapPosition?.space === "page";
  await drawMapArtwork(ctx, input, points, basemap, layout, safePixelRatio, quality, onProgress, false, placeFurnitureOnPage);
  for (const inset of visibleInsets) {
    drawInsetDelimitations(ctx, inset, getInsetRect(inset, page), input.workspaceBounds, layout.mapRect);
  }
  for (const [index, inset] of visibleInsets.entries()) {
    onProgress?.({ percent: 89, label: input.t?.("Rendu de l’encart {0}…", index + 1) ?? `Rendu de l’encart ${index + 1}…` });
    const rect = getInsetRect(inset, page);
    const artwork = await getInsetArtwork(inset, { width: rect.width, height: rect.height });
    ctx.drawImage(artwork, rect.x, rect.y, rect.width, rect.height);
    drawInsetScaleBar(ctx, inset, rect, input.scaleUnits);
    drawInsetFrame(ctx, inset, rect, layout.mapRect);
    drawInsetTitle(ctx, inset, rect);
  }

  if (placeFurnitureOnPage) drawMapFurniture(ctx, input, layout.mapRect, pageRect);

  if (layout.pageTitle) {
    drawPageTitleOnCanvas(ctx, layout.pageTitle, input.mapTitleColor);
  } else if (input.mapTitlePlacement !== "page") {
    drawMapTitleOnCanvas(
      ctx,
      layout.mapRect,
      input.mapTitle,
      input.mapTitlePosition,
      input.mapTitleFontSize,
      input.mapTitleColor,
    );
  }

  if (shouldDrawLegendPanel) {
    const legendScale = layout.legendRenderScale ?? 1;
    const { x, y, width, height } = layout.legendRect;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(legendScale, legendScale);
    try {
      await drawLegend(
        ctx,
        { x: 0, y: 0, width: width / legendScale, height: height / legendScale },
        safeLegendTitle,
        visibleLegendEntries,
        visibleLegendDisplayItems,
        appearance,
        input.legendPosition,
      );
    } finally {
      ctx.restore();
    }
  }


  // Le crédit d'une carte publique copiée est la dernière couche visuelle.
  // S'il est obligatoire, son absence n'est jamais proposée par l'interface.
  if (!input.creatorAttribution?.required) drawCreatorAttribution(ctx, layout.mapRect, input.creatorAttribution);
  drawCompositionCredits(ctx, creditsLayout);
  if (showDromapGuestWatermark) {
    drawDromapGuestWatermark(
      ctx,
      visibleInsets.length > 0 ? pageRect : layout.mapRect,
      input.guestWatermarkMapPosition,
      input.guestWatermarkText,
    );
  }

  return canvas;
}

export async function createCanvasExportPreviewDataUrl(
  input: DownloadCanvasExportInput,
  pixelRatio = LIGHT_PREVIEW_EXPORT_PIXEL_RATIO,
  options: { showDromapGuestWatermark?: boolean } = {},
) {
  const canvas = await renderCanvasExportToCanvas(
    input,
    pixelRatio,
    "standard",
    options.showDromapGuestWatermark === true,
  );

  try {
    return canvas.toDataURL("image/png");
  } finally {
    canvas.width = 0;
  }
}

async function downloadVisualExport(
  input: DownloadCanvasExportInput,
  options: VisualExportOptions,
  encodeAndDownload: (canvas: HTMLCanvasElement, maximumDetail: boolean) => void | Promise<void>,
) {
  const quality = options.quality ?? "standard";
  let previousProgress: VisualExportProgress | undefined;
  const reportProgress: VisualExportProgressCallback | undefined = options.onProgress
    ? (progress) => {
        if (previousProgress?.percent === progress.percent &&
            previousProgress.label === progress.label) return;
        previousProgress = progress;
        options.onProgress?.(progress);
      }
    : undefined;
  reportProgress?.({ percent: 4, label: "Préparation de la carte…" });
  const canvas = await renderCanvasExportToCanvas(
    input,
    getEffectiveExportPixelRatio(input, quality),
    quality,
    options.showDromapGuestWatermark === true,
    reportProgress,
  );

  try {
    reportProgress?.({ percent: 94, label: "Création du fichier…" });
    // Laisser la barre s'afficher avant l'encodage.
    if (reportProgress) {
      await new Promise<void>((resolve) => window.setTimeout(resolve, 50));
    }
    await encodeAndDownload(canvas, input.basemapId === "ign-satellite" && quality === "very-high");
    reportProgress?.({ percent: 100, label: "Téléchargement lancé." });
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}

export function downloadCanvasExportAsPng(
  input: DownloadCanvasExportInput,
  options: VisualExportOptions = {},
) {
  return downloadVisualExport(input, options, downloadCanvasAsPng);
}

export function downloadCanvasExportAsJpeg(
  input: DownloadCanvasExportInput,
  options: VisualExportOptions = {},
) {
  return downloadVisualExport(input, options, downloadCanvasAsJpeg);
}

export function downloadCanvasExportAsWebp(
  input: DownloadCanvasExportInput,
  options: VisualExportOptions = {},
) {
  return downloadVisualExport(input, options, downloadCanvasAsWebp);
}

export function downloadCanvasExportAsSvg(
  input: DownloadCanvasExportInput,
  options: VisualExportOptions = {},
) {
  return downloadVisualExport(input, options, downloadCanvasAsSvg);
}

export function downloadCanvasExportAsPdf(
  input: DownloadCanvasExportInput,
  options: VisualExportOptions = {},
) {
  return downloadVisualExport(input, options, downloadCanvasAsPdf);
}
