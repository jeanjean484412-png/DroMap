"use client";

import { useLanguage } from "@/components/dromap-product/language-provider";
import { ExportInsetControls, ExportInsetFrames, ExportMainMapFrame, InsetMarginControl, updateInset } from "./export-map-insets";
import { drawCompositionCredits, getCompositionCredits, getCompositionCreditsLayout } from "./export-attribution";
import type { DromapMapInset, MainMapPlacement } from "@/lib/dromap/map-insets";

import { isCurvedLineFeature, getCurvedLegendPath } from "@/lib/dromap/curved-line";

import dynamic from "next/dynamic";
import { memo, useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  getGuestWatermarkFontSize,
  getGuestWatermarkLabel,
  GUEST_WATERMARK_FILL,
  GUEST_WATERMARK_FONT_FAMILY,
  GUEST_WATERMARK_FONT_WEIGHT,
  GUEST_WATERMARK_STROKE,
} from "@/lib/dromap/guest-watermark";
import { useViewportPopover } from "./use-viewport-popover";
import { SegmentedRadioGroup } from "./segmented-radio-group";
import type {
  CSSProperties,
  ChangeEvent as ReactChangeEvent,
  KeyboardEvent as ReactKeyboardEvent,
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
} from "react";

import {
  isFreehandLineFeature,
  type DroMapFeature,
} from "@/lib/dromap/feature";
import {
  useEditorExportStore,
  type ExportLegendMapPosition,
  type ExportLegendSymbolStyle,
  type ExportMapElementCustomPosition,
  type ExportMapElementPosition,
  type ExportNorthArrowStyle,
  type ExportScaleBarStyle,
} from "@/stores/editor-export";
import { useEditorFeaturesStore } from "@/stores/editor-features";
import { useEditorWorkspaceStore } from "@/stores/editor-workspace";
import { useEditorBasemapStore } from "@/stores/editor-basemap";
import { BASEMAP_RENDER_RESTRICTION, BasemapLabelsButton } from "./basemap-labels-button";
import {
  getRenderableGeoJsonLayers,
  useEditorGeoJsonLayersStore,
} from "@/stores/editor-geojson-layers";
import { useGroupedGeoJsonLayers } from "./marker-cluster-controls";
import { EXPORT_CAPTURE_ELEMENT_ID } from "./export-download";
import {
  EXPORT_LAYOUT_GAP,
  MAX_LEGEND_BOTTOM_HEIGHT,
  MAX_LEGEND_SIDE_WIDTH,
  MAP_LEGEND_MARGIN,
  MIN_LEGEND_BOTTOM_HEIGHT,
  MIN_LEGEND_SIDE_WIDTH,
  clampExportNumber,
  createExportLayout,
  getExportMapVisualZoom,
  getSafeLegendTitle,
  getOrderedLegendFeatures,
  normalizeExportHexColor,
  normalizeLegendAppearance,
} from "./export-layout";
import type { ExportCanvasRect, ExportLayout, ExportLegendAppearance } from "./export-layout";
import {
  DEFAULT_EXPORT_LEGEND_SECTION,
  MAX_EXPORT_LEGEND_SYMBOL_SIZE,
  createExportLegendDisplayItems,
  createExportLegendLayout,
  getExportLegendEntrySymbolMetrics,
  getExportLegendEntrySymbolVisualHeight,
  isDefaultLegendSection,
  type ExportLegendDisplayItem,
} from "./export-legend-layout";
import { getInsetLegendMarkers, getLegendDisplayTitle, getLegendEntries, type LegendEntry } from "./legend-entry";
import { mergeLegendEntriesWithCustomEntries } from "./export-custom-legend";

import { createExportScaleBarModel, drawInsetScaleBar, getInsetScaleBarPlacement, type ExportScaleUnits } from "./export-scale";
import { NORTH_ARROW_ARTWORK, SCALE_BAR_ARTWORK } from "./export-map-element-artwork";
import { createExportNorthArrowPlacement } from "./export-north-arrow";
import { mergeLegendEntriesWithGeoJsonLayers } from "./geojson-layer-legend";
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
} from "./zone-style";
import { getFeatureDashStyle, getFeatureMarkerSize } from "./feature-style";
import { getDromapBasemapConfig } from "@/lib/dromap/basemap";
import type { WorkspaceBounds } from "@/lib/dromap/workspace-bounds";
import { EXPORT_LEGEND_FONT_FAMILY } from "./export-text-metrics";
import { useDromapProductRuntime } from "@/components/dromap-product/product-runtime";
import { useDromapProductStore } from "@/stores/dromap-product";
import { resolveDromapPreferences } from "@/lib/dromap/preferences";

import { getFeatureMarkerSymbol, getMarkerSymbolHtml, loadMarkerSymbolCatalog, markerSymbolNeedsCatalog } from "./marker-symbol";
import { useMarkerSymbolCatalog } from "./use-marker-symbol-catalog";
import {
  featureHasArrowEnd,
  featureHasArrowStart,
  featureHasLineArrow,
  boundaryPathsToSvg,
  getNatoBoundaryStrokes,
} from "./line-arrow";
import {
  getTextBackgroundColor,
  getTextBackgroundEnabled,
  getTextBackgroundOpacity,
  getTextBorderColor,
  getTextBorderEnabled,
  getTextBorderWidth,
  hexToRgba,
} from "./text-rendering";

const AdvancedLegendEditor = dynamic(async () => {
  const [module] = await Promise.all([import("./advanced-legend-editor"), loadMarkerSymbolCatalog()]);
  return module.AdvancedLegendEditor;
}, { ssr: false });

const ExportLeafletPreview = dynamic(
  () =>
    import("./export-leaflet-preview").then(
      (module) => module.ExportLeafletPreview,
    ),
  {
    ssr: false,
    loading: () => <ExportMapPreviewFallback />,
  },
);

const MIN_PREVIEW_BASEMAP_DETAIL_ZOOM = 0;
const PREVIEW_BASEMAP_DETAIL_STEP = 0.25;
const PREVIEW_BASEMAP_DETAIL_DELTA = 1;

function formatBasemapDetailZoom(value: number | null) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return "auto";
  }

  return Number.isInteger(value)
    ? String(value)
    : value.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
}

function formatBasemapDetailDelta(value: number, base: number) {
  const delta = Math.round((value - base) * 100) / 100;

  if (Math.abs(delta) < 0.01) {
    return "base";
  }

  const formatted = Number.isInteger(delta)
    ? String(Math.abs(delta))
    : Math.abs(delta).toFixed(2).replace(/0+$/, "").replace(/\.$/, "");

  return `${delta > 0 ? "+" : "-"}${formatted}`;
}

const EXPORT_SCALE_BAR_STYLE_OPTIONS: Array<{
  value: ExportScaleBarStyle;
  label: string;
}> = [
  { value: "alternating", label: "Alternée" },
  { value: "bar", label: "Barre pleine" },
  { value: "line", label: "Ligne graduée" },
  { value: "boxed", label: "Contour" },
  { value: "ruler", label: "Règle" },
  { value: "double", label: "Double trait" },
  { value: "dotted", label: "Tirets" },
  { value: "stepped", label: "En escalier" },
];

const EXPORT_NORTH_ARROW_STYLE_OPTIONS: Array<{
  value: ExportNorthArrowStyle;
  label: string;
}> = [
  { value: "classic", label: "Classique" },
  { value: "simple", label: "Simple" },
  { value: "compass", label: "Rose des vents" },
  { value: "needle", label: "Aiguille" },
  { value: "chevron", label: "Chevron" },
  { value: "spear", label: "Pointe bicolore" },
  { value: "pennant", label: "À empennage" },
  { value: "target", label: "Médaillon" },
];

const EXPORT_MAP_ELEMENT_POSITION_OPTIONS: Array<{
  value: ExportMapElementPosition;
  label: string;
}> = [
  { value: "top-left", label: "Haut gauche" },
  { value: "top-right", label: "Haut droite" },
  { value: "bottom-left", label: "Bas gauche" },
  { value: "bottom-right", label: "Bas droite" },
];

const MAP_ELEMENT_MARGIN = 16;

function getMapElementPositionStyle(
  position: ExportMapElementPosition,
  collisionOffset = 0,
): CSSProperties {
  const isRight = position.endsWith("right");
  const isBottom = position.startsWith("bottom");
  const verticalOffset = MAP_ELEMENT_MARGIN + collisionOffset;

  return {
    left: isRight ? undefined : MAP_ELEMENT_MARGIN,
    right: isRight ? MAP_ELEMENT_MARGIN : undefined,
    top: isBottom ? undefined : verticalOffset,
    bottom: isBottom ? verticalOffset : undefined,
  };
}

function getFreeMapElementPositionStyle(
  position: ExportMapElementCustomPosition | null,
): CSSProperties | null {
  if (!position) return null;

  return {
    left: `${position.x * 100}%`,
    top: `${position.y * 100}%`,
    right: undefined,
    bottom: undefined,
    transform: "translate(-50%, -50%)",
  };
}

type MapElementPointerDragState = {
  pointerId: number;
  parentRect: DOMRect;
  halfWidth: number;
  halfHeight: number;
  offsetX: number;
  offsetY: number;
  startClientX: number;
  startClientY: number;
  moved: boolean;
};

function useMapElementPointerDrag(
  onPositionChange?: (position: ExportMapElementCustomPosition) => void,
  usePage = false,
) {
  const dragRef = useRef<MapElementPointerDragState | null>(null);
  const suppressClickRef = useRef(false);

  function onPointerDown(event: ReactPointerEvent<HTMLButtonElement>) {
    if (event.button !== 0) return;
    const element = event.currentTarget;
    const parent = usePage ? element.closest(`#${EXPORT_CAPTURE_ELEMENT_ID}`) : element.parentElement;
    if (!parent) return;

    event.preventDefault();
    event.stopPropagation();
    const rect = element.getBoundingClientRect();
    const parentRect = parent.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    dragRef.current = {
      pointerId: event.pointerId,
      parentRect,
      halfWidth: rect.width / 2,
      halfHeight: rect.height / 2,
      offsetX: event.clientX - centerX,
      offsetY: event.clientY - centerY,
      startClientX: event.clientX,
      startClientY: event.clientY,
      moved: false,
    };
    element.setPointerCapture(event.pointerId);
  }

  function onPointerMove(event: ReactPointerEvent<HTMLButtonElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;

    event.preventDefault();
    event.stopPropagation();
    const distance = Math.hypot(
      event.clientX - drag.startClientX,
      event.clientY - drag.startClientY,
    );
    if (distance > 3) drag.moved = true;

    const parentWidth = Math.max(1, drag.parentRect.width);
    const parentHeight = Math.max(1, drag.parentRect.height);
    const minX = drag.halfWidth / parentWidth;
    const maxX = 1 - minX;
    const minY = drag.halfHeight / parentHeight;
    const maxY = 1 - minY;
    const x = clampExportNumber(
      (event.clientX - drag.offsetX - drag.parentRect.left) / parentWidth,
      Math.min(minX, 0.5),
      Math.max(maxX, 0.5),
    );
    const y = clampExportNumber(
      (event.clientY - drag.offsetY - drag.parentRect.top) / parentHeight,
      Math.min(minY, 0.5),
      Math.max(maxY, 0.5),
    );
    if (typeof onPositionChange === "function") {
      onPositionChange(usePage ? { x, y, space: "page" } : { x, y });
    }
  }

  function finishPointerDrag(event: ReactPointerEvent<HTMLButtonElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    event.preventDefault();
    event.stopPropagation();
    suppressClickRef.current = drag.moved;
    dragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }

  function consumeClickAfterDrag(event: ReactMouseEvent<HTMLButtonElement>) {
    if (!suppressClickRef.current) return false;
    suppressClickRef.current = false;
    event.preventDefault();
    event.stopPropagation();
    return true;
  }

  return {
    onPointerDown,
    onPointerMove,
    onPointerUp: finishPointerDrag,
    onPointerCancel: finishPointerDrag,
    consumeClickAfterDrag,
  };
}

type ResizeStartState = {
  pointerId: number;
  startClientX: number;
  startClientY: number;
  startSideWidth: number;
  startBottomHeight: number;
  scale: number;
};

type LegendOverlayMoveStartState = {
  pointerId: number;
  startClientX: number;
  startClientY: number;
  startLegendX: number;
  startLegendY: number;
  scale: number;
  active: boolean;
  target: HTMLElement;
};

type LegendOverlayMoveRef = {
  current: LegendOverlayMoveStartState | null;
};

type LegendPointerDragState = {
  pointerId: number;
  groupKey: string;
  startClientX: number;
  startClientY: number;
  hasMoved: boolean;
};

type LegendMoveTarget = {
  targetSection: string;
  beforeGroupKey?: string;
  indicator?: { left: number; top: number; width: number };
};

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

function getFeatureColor(feature: DroMapFeature) {
  return feature.properties?.style?.color ?? "#334155";
}

function getFeatureFillColor(feature: DroMapFeature) {
  return feature.properties?.style?.fillColor ?? getFeatureColor(feature);
}

function clamp01(value: number) {
  if (!Number.isFinite(value)) {
    return 0;
  }

  return Math.min(1, Math.max(0, value));
}

function getFeatureOpacity(feature: DroMapFeature) {
  const opacity = feature.properties?.style?.opacity ?? 1;

  return featureHasLineArrow(feature) && opacity <= 0.05 ? 1 : opacity;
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

function getFeatureWeight(feature: DroMapFeature) {
  return feature.properties?.style?.weight ?? 3;
}

function getLegendDashStyle(feature: DroMapFeature) {
  return getFeatureDashStyle(feature);
}

function createEvenSteps(count: number, start: number, end: number) {
  if (count <= 1) return [start];

  const step = (end - start) / (count - 1);

  return Array.from({ length: count }, (_, index) => start + step * index);
}

function getLegendPreviewStrokeWeight(weight: number) {
  return Math.max(3, Math.min(weight * 1.35, 7));
}

function renderLegendPreviewLineStroke({
  feature,
  color,
  lineStartX,
  lineEndX,
  centerY,
  symbolWeight,
  freehandPath,
  symbolStyle,
}: {
  feature: DroMapFeature;
  color: string;
  lineStartX: number;
  lineEndX: number;
  centerY: number;
  symbolWeight: number;
  freehandPath: string;
  symbolStyle?: ExportLegendSymbolStyle;
}) {
  const echelon = feature.properties.style?.natoBoundaryEchelon;
  if (echelon && echelon !== "none") {
    const strokes = getNatoBoundaryStrokes([{ x: lineStartX, y: centerY }, { x: lineEndX, y: centerY }], echelon, symbolWeight);
    return <g fill="none" stroke={color} strokeLinecap="round">
      {strokes.map(({ paths, weight }) => (
        <path key={weight} d={boundaryPathsToSvg(paths)} strokeWidth={weight} />
      ))}
    </g>;
  }
  const dashStyle = symbolStyle?.dashStyle ?? getLegendDashStyle(feature);

  if (isCurvedLineFeature(feature)) {
    const dashArray = dashStyle === "solid" ? undefined : dashStyle === "dotted"
      ? `0.001 ${symbolStyle?.dotSpacing ?? 10}`
      : `${symbolStyle?.dashLength ?? 14} ${symbolStyle?.dashGap ?? Math.max(6, symbolWeight * 1.15)}`;
    return <path d={getCurvedLegendPath(lineStartX, lineEndX, centerY)} fill="none" stroke={color} strokeWidth={symbolWeight} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={dashArray} />;
  }

  if (dashStyle === "solid") {
    return isFreehandLineFeature(feature) ? (
      <path
        d={freehandPath}
        fill="none"
        stroke={color}
        strokeWidth={symbolWeight}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    ) : (
      <line
        x1={lineStartX}
        y1={centerY}
        x2={lineEndX}
        y2={centerY}
        stroke={color}
        strokeWidth={symbolWeight}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    );
  }

  if (dashStyle === "dotted") {
    const dotRadius = Math.max(2.1, Math.min(symbolWeight * 0.58, 3.9));
    const requestedDotSpacing = Math.max(
      dotRadius * 2 + 0.5,
      symbolStyle?.dotSpacing ?? 7,
    );
    const dotCount = Math.max(
      2,
      Math.floor((lineEndX - lineStartX) / requestedDotSpacing) + 1,
    );
    const xValues = createEvenSteps(
      dotCount,
      lineStartX + dotRadius,
      lineEndX - dotRadius,
    );

    return (
      <g fill={color}>
        {xValues.map((dotX, index) => {
          const freehandOffset = isFreehandLineFeature(feature)
            ? Math.sin(index * 1.35) * Math.max(2.2, symbolWeight * 0.55)
            : 0;

          return (
            <circle
              key={`dot-${index}`}
              cx={dotX}
              cy={centerY + freehandOffset}
              r={dotRadius}
            />
          );
        })}
      </g>
    );
  }

  const totalWidth = lineEndX - lineStartX;
  const segmentLength = Math.max(
    1,
    Math.min(symbolStyle?.dashLength ?? 14, totalWidth),
  );
  const gap = Math.max(
    0,
    symbolStyle?.dashGap ?? Math.max(5, symbolWeight * 1.15),
  );
  const segmentCount = Math.max(
    1,
    Math.floor((totalWidth + gap) / Math.max(1, segmentLength + gap)),
  );
  const usedWidth = segmentLength * segmentCount + gap * (segmentCount - 1);
  const firstX = lineStartX + Math.max(0, (totalWidth - usedWidth) / 2);

  return (
    <g
      stroke={color}
      strokeWidth={symbolWeight}
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
    >
      {Array.from({ length: segmentCount }, (_, index) => {
        const x1 = firstX + index * (segmentLength + gap);
        const x2 = x1 + segmentLength;
        const offset1 = isFreehandLineFeature(feature)
          ? Math.sin(index * 1.2) * Math.max(2, symbolWeight * 0.45)
          : 0;
        const offset2 = isFreehandLineFeature(feature)
          ? Math.sin(index * 1.2 + 0.8) * Math.max(2, symbolWeight * 0.45)
          : 0;

        return (
          <line
            key={`dash-${index}`}
            x1={x1}
            y1={centerY + offset1}
            x2={x2}
            y2={centerY + offset2}
          />
        );
      })}
    </g>
  );
}

function rectToStyle(rect: ExportCanvasRect): CSSProperties {
  return {
    left: rect.x,
    top: rect.y,
    width: rect.width,
    height: rect.height,
  };
}

function createAdvancedLegendFocusRect(
  canvasWidth: number,
  canvasHeight: number,
  legendRect: ExportCanvasRect,
  titleRect: ExportCanvasRect | null,
): ExportCanvasRect {
  const horizontalGap = titleRect
    ? Math.max(
        0,
        Math.max(legendRect.x, titleRect.x) -
          Math.min(
            legendRect.x + legendRect.width,
            titleRect.x + titleRect.width,
          ),
      )
    : 0;
  const verticalGap = titleRect
    ? Math.max(
        0,
        Math.max(legendRect.y, titleRect.y) -
          Math.min(
            legendRect.y + legendRect.height,
            titleRect.y + titleRect.height,
          ),
      )
    : 0;
  const includeTitle = Boolean(
    titleRect && horizontalGap <= 140 && verticalGap <= 140,
  );
  const effectiveTitleRect = includeTitle ? titleRect : null;
  const minX = Math.min(legendRect.x, effectiveTitleRect?.x ?? legendRect.x);
  const minY = Math.min(legendRect.y, effectiveTitleRect?.y ?? legendRect.y);
  const maxX = Math.max(
    legendRect.x + legendRect.width,
    effectiveTitleRect
      ? effectiveTitleRect.x + effectiveTitleRect.width
      : legendRect.x + legendRect.width,
  );
  const maxY = Math.max(
    legendRect.y + legendRect.height,
    effectiveTitleRect
      ? effectiveTitleRect.y + effectiveTitleRect.height
      : legendRect.y + legendRect.height,
  );

  // On conserve juste assez de carte autour de la légende pour comprendre le
  // contraste et le placement, sans réduire inutilement la légende complète.
  const horizontalContext = clampExportNumber(
    Math.round((maxX - minX) * 0.18),
    54,
    120,
  );
  const verticalContext = clampExportNumber(
    Math.round((maxY - minY) * 0.18),
    54,
    110,
  );
  const x = Math.max(0, minX - horizontalContext);
  const y = Math.max(0, minY - verticalContext);
  const right = Math.min(canvasWidth, maxX + horizontalContext);
  const bottom = Math.min(canvasHeight, maxY + verticalContext);

  return {
    x,
    y,
    width: Math.max(1, right - x),
    height: Math.max(1, bottom - y),
  };
}

function LegendSymbol({
  feature,
  symbolStyle,
  renderSize,
}: {
  feature: DroMapFeature;
  symbolStyle?: ExportLegendSymbolStyle;
  renderSize?: number;
}) {
  useMarkerSymbolCatalog(markerSymbolNeedsCatalog(getFeatureMarkerSymbol(feature)));
  const type = feature.properties?.type;
  const color = getFeatureColor(feature);
  const opacity = getFeatureOpacity(feature);
  const weight = getFeatureWeight(feature);

  if (type === "text") {
    const hasBackground = getTextBackgroundEnabled(feature);
    const hasBorder = getTextBorderEnabled(feature);

    return (
      <span
        className="inline-flex items-center justify-center rounded font-bold"
        style={{
          width: 34,
          height: 34,
          color: hexToRgba(color, opacity),
          fontSize: 20,
          background: hasBackground
            ? hexToRgba(
                getTextBackgroundColor(feature),
                getTextBackgroundOpacity(feature),
              )
            : "#ffffff",
          border: hasBorder
            ? `${Math.max(1, Math.min(getTextBorderWidth(feature), 3))}px solid ${getTextBorderColor(feature)}`
            : "1px solid #cbd5e1",
        }}
        aria-hidden="true"
      >
        T
      </span>
    );
  }

  if (type === "marker") {
    const displaySize = clampExportNumber(
      Number(renderSize ?? getFeatureMarkerSize(feature)),
      1,
      MAX_EXPORT_LEGEND_SYMBOL_SIZE,
    );

    return (
      <span
        className="inline-flex items-center justify-center leading-none"
        style={{ width: feature.properties.style.clusterBadge?.heat ? displaySize * 4 : displaySize, height: displaySize }}
        dangerouslySetInnerHTML={{
          __html: getMarkerSymbolHtml(feature, { size: displaySize, legendArtwork: true }),
        }}
      />
    );
  }

  if (type === "line") {
    const symbolWeight = getLegendPreviewStrokeWeight(weight);
    const symbolWidth = 64;
    const symbolHeight = 30;
    const centerY = symbolHeight / 2;
    const startX = 3;
    const endX = symbolWidth - 3;
    const hasArrowStart = featureHasArrowStart(feature);
    const hasArrowEnd = featureHasArrowEnd(feature);
    const arrowLength = Math.max(12, Math.min(20, symbolWeight * 2.45));
    const arrowHalfHeight = Math.max(6.5, Math.min(10.5, symbolWeight * 1.35));
    const startArrowBaseX = startX + arrowLength;
    const endArrowBaseX = endX - arrowLength;
    const lineStartX = hasArrowStart
      ? startArrowBaseX - Math.max(1.4, symbolWeight * 0.42)
      : startX + Math.max(1, symbolWeight * 0.2);
    const lineEndX = hasArrowEnd
      ? endArrowBaseX + Math.max(1.4, symbolWeight * 0.42)
      : endX - Math.max(1, symbolWeight * 0.2);
    const freehandControlOffset = Math.max(5, symbolHeight * 0.18);
    const freehandPath = `M ${lineStartX} ${centerY} C ${lineStartX + (lineEndX - lineStartX) * 0.25} ${centerY - freehandControlOffset}, ${lineStartX + (lineEndX - lineStartX) * 0.48} ${centerY + freehandControlOffset}, ${lineStartX + (lineEndX - lineStartX) * 0.66} ${centerY} C ${lineStartX + (lineEndX - lineStartX) * 0.8} ${centerY - freehandControlOffset}, ${lineStartX + (lineEndX - lineStartX) * 0.92} ${centerY + freehandControlOffset * 0.65}, ${lineEndX} ${centerY}`;

    return (
      <svg
        width={symbolWidth}
        height={symbolHeight}
        viewBox={`0 0 ${symbolWidth} ${symbolHeight}`}
        aria-hidden="true"
        focusable="false"
        style={{ display: "block", overflow: "visible", opacity }}
      >
        {renderLegendPreviewLineStroke({
          feature,
          color,
          lineStartX,
          lineEndX,
          centerY,
          symbolWeight,
          freehandPath,
          symbolStyle,
        })}

        {hasArrowStart ? (
          <path
            d={`M ${startX} ${centerY} L ${startArrowBaseX} ${centerY - arrowHalfHeight} L ${startArrowBaseX} ${centerY + arrowHalfHeight} Z`}
            fill={color}
          />
        ) : null}

        {hasArrowEnd ? (
          <path
            d={`M ${endX} ${centerY} L ${endArrowBaseX} ${centerY - arrowHalfHeight} L ${endArrowBaseX} ${centerY + arrowHalfHeight} Z`}
            fill={color}
          />
        ) : null}
      </svg>
    );
  }

  const zoneX = 4;
  const zoneY = 6;
  const zoneWidth = 42;
  const zoneHeight = 22;
  const zoneStrokeWidth = Math.max(2.6, Math.min(weight * 1.05, 5.6));
  const hasVisibleZoneStroke =
    getZoneStrokeEnabled(feature) && getZoneVisibleStrokeOpacity(feature) > 0;
  const legendFillOpacity = getLegendZoneFillOpacity(feature);
  const legendFillColor = getFeatureFillColor(feature);
  const zoneDashStyle = symbolStyle?.dashStyle ?? getLegendDashStyle(feature);
  const zoneDashArray =
    zoneDashStyle === "solid"
      ? undefined
      : zoneDashStyle === "dotted"
        ? `0.01 ${Math.max(4, symbolStyle?.dotSpacing ?? 7)}`
        : `${Math.max(1, symbolStyle?.dashLength ?? 14)} ${Math.max(1, symbolStyle?.dashGap ?? 7)}`;
  const zonePatternInset = hasVisibleZoneStroke ? zoneStrokeWidth / 2 : 0;

  const hatchingStyle = getZoneHatchingStyle(feature);
  const hatchSpacing = Math.max(
    6,
    Math.min(getZoneHatchingSpacing(feature), 10),
  );
  const hatchWeight = Math.max(
    1.1,
    Math.min(getZoneHatchingWeight(feature), 2.8),
  );
  const zoneDotsEnabled = getZoneDotsEnabled(feature);
  const zoneDotsSpacing = Math.max(
    7,
    Math.min(getZoneDotsSpacing(feature), 12),
  );
  const zoneDotsRadius = Math.max(
    1.5,
    Math.min(getZoneDotsRadius(feature), 2.8),
  );
  const hatchLines = [];
  const hatchDots = [];
  const clipId = `dromap-preview-zone-symbol-${feature.id}`;

  if (getZoneHatchingEnabled(feature)) {
    for (
      let offset = -zoneHeight;
      offset <= zoneWidth + zoneHeight;
      offset += hatchSpacing
    ) {
      if (hatchingStyle === "horizontal") {
        hatchLines.push(
          <line
            key={offset}
            x1={zoneX}
            y1={zoneY + offset}
            x2={zoneX + zoneWidth}
            y2={zoneY + offset}
          />,
        );
      } else if (hatchingStyle === "vertical") {
        hatchLines.push(
          <line
            key={offset}
            x1={zoneX + offset}
            y1={zoneY}
            x2={zoneX + offset}
            y2={zoneY + zoneHeight}
          />,
        );
      } else if (hatchingStyle === "diagonal-left") {
        hatchLines.push(
          <line
            key={offset}
            x1={zoneX + offset}
            y1={zoneY}
            x2={zoneX + offset + zoneHeight}
            y2={zoneY + zoneHeight}
          />,
        );
      } else {
        hatchLines.push(
          <line
            key={offset}
            x1={zoneX + offset}
            y1={zoneY + zoneHeight}
            x2={zoneX + offset + zoneHeight}
            y2={zoneY}
          />,
        );
      }
    }
  }

  if (zoneDotsEnabled) {
    const startY = zoneY + zoneDotsRadius + 2;
    const endY = zoneY + zoneHeight - zoneDotsRadius - 2;
    const startX = zoneX + zoneDotsRadius + 3;
    const endX = zoneX + zoneWidth - zoneDotsRadius - 3;

    for (let y = startY; y <= endY; y += zoneDotsSpacing) {
      const rowIndex = Math.round((y - startY) / zoneDotsSpacing);
      const rowOffset = rowIndex % 2 === 0 ? 0 : zoneDotsSpacing / 2;

      for (let x = startX + rowOffset; x <= endX; x += zoneDotsSpacing) {
        hatchDots.push(
          <circle key={`${x}-${y}`} cx={x} cy={y} r={zoneDotsRadius} />,
        );
      }
    }
  }

  return (
    <svg
      width={50}
      height={34}
      viewBox="0 0 50 34"
      aria-hidden="true"
      focusable="false"
      style={{ display: "block", overflow: "visible" }}
    >
      <defs>
        <clipPath id={clipId}>
          <rect
            x={zoneX + zonePatternInset}
            y={zoneY + zonePatternInset}
            width={Math.max(0, zoneWidth - zonePatternInset * 2)}
            height={Math.max(0, zoneHeight - zonePatternInset * 2)}
            rx={Math.max(0, 2 - zonePatternInset / 2)}
          />
        </clipPath>
      </defs>

      <rect
        x={zoneX}
        y={zoneY}
        width={zoneWidth}
        height={zoneHeight}
        rx={2}
        fill={legendFillOpacity > 0 ? legendFillColor : "none"}
        fillOpacity={legendFillOpacity > 0 ? Math.max(0.16, legendFillOpacity) : 0}
        stroke={hasVisibleZoneStroke ? color : "none"}
        strokeOpacity={hasVisibleZoneStroke ? getZoneVisibleStrokeOpacity(feature) : 0}
        strokeWidth={hasVisibleZoneStroke ? zoneStrokeWidth : 0}
        strokeDasharray={hasVisibleZoneStroke ? zoneDashArray : undefined}
        strokeLinecap={zoneDashStyle === "dotted" ? "round" : "round"}
        strokeLinejoin="round"
      />

      {hatchLines.length > 0 ? (
        <g
          clipPath={`url(#${clipId})`}
          stroke={getZoneHatchingColor(feature)}
          strokeWidth={hatchWeight}
          strokeLinecap="round"
          opacity={0.96}
        >
          {hatchLines}
        </g>
      ) : null}

      {hatchDots.length > 0 ? (
        <g
          clipPath={`url(#${clipId})`}
          fill={getZoneDotsColor(feature)}
          opacity={0.98}
        >
          {hatchDots}
        </g>
      ) : null}

    </svg>
  );
}

function LegendRemoveIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M4 4l8 8m0-8-8 8" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function EditableLegendText({
  value,
  displayValue,
  onCommit,
  placeholder,
  className,
  style,
  multiline = false,
  liveCommit = false,
}: {
  value: string;
  displayValue?: string;
  onCommit: (value: string) => void;
  placeholder?: string;
  className?: string;
  style?: CSSProperties;
  multiline?: boolean;
  liveCommit?: boolean;
}) {
  const [draftValue, setDraftValue] = useState(value);
  const [isEditing, setIsEditing] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const editingStartValueRef = useRef(value);
  const cancellingRef = useRef(false);

  useEffect(() => {
    if (!isEditing) {
      setDraftValue(value);
    }
  }, [isEditing, value]);

  useEffect(() => {
    const textarea = textareaRef.current;

    if (!multiline || !textarea) {
      return;
    }

    textarea.style.height = "0px";
    textarea.style.height = `${Math.max(textarea.scrollHeight, 1)}px`;
  }, [displayValue, draftValue, isEditing, multiline, style]);

  function commit() {
    setIsEditing(false);
    if (cancellingRef.current) {
      cancellingRef.current = false;
      return;
    }
    onCommit(draftValue);
  }

  function cancel(target: HTMLInputElement | HTMLTextAreaElement) {
    const initialValue = editingStartValueRef.current;
    setDraftValue(initialValue);
    if (liveCommit) {
      onCommit(initialValue);
    }
    setIsEditing(false);
    cancellingRef.current = true;
    target.blur();
  }

  const sharedProps = {
    // Hors édition, afficher exactement les lignes calculées pour l'export.
    // Le navigateur ne doit pas inventer des coupures supplémentaires.
    value: isEditing ? draftValue : (displayValue ?? draftValue),
    placeholder,
    onFocus: () => {
      editingStartValueRef.current = value;
      setIsEditing(true);
    },
    onChange: (
      event: ReactChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
    ) => {
      const nextValue = event.target.value;
      setDraftValue(nextValue);
      if (liveCommit) {
        onCommit(nextValue);
      }
    },
    onBlur: commit,
    onPointerDown: (
      event: ReactPointerEvent<HTMLInputElement | HTMLTextAreaElement>,
    ) => {
      event.stopPropagation();
    },
    onClick: (
      event: ReactMouseEvent<HTMLInputElement | HTMLTextAreaElement>,
    ) => {
      event.stopPropagation();
    },
    onKeyDown: (
      event: ReactKeyboardEvent<HTMLInputElement | HTMLTextAreaElement>,
    ) => {
      if (event.key === "Escape") {
        cancel(event.currentTarget);
        return;
      }

      if (event.key === "Enter" && !multiline) {
        event.preventDefault();
        event.currentTarget.blur();
      }
    },
    className,
    style: {
      ...style,
      fontFamily: EXPORT_LEGEND_FONT_FAMILY,
      boxSizing: style?.boxSizing ?? ("content-box" as const),
    },
  };

  if (multiline) {
    return <textarea ref={textareaRef} {...sharedProps} rows={1} wrap="off" />;
  }

  return <input {...sharedProps} type="text" />;
}

export function ExportLegendPreview({
  title,
  entries,
  displayItems,
  rect: renderedRect,
  renderScale = 1,
  legendPosition,
  appearance,
  hiddenLegendFeatureIds,
  suspendEntryDrag = false,
  showAlwaysVisibleHideControls = false,
  onContainerPointerDownCapture,
  onContainerPointerMove,
  onContainerPointerUp,
  onTitleChange,
  onTitleRemove,
  onRenameSection,
  onEntryLabelChange,
  onEntryHide,
  onEntryMove,
  onRemoveSection,
}: {
  title: string;
  entries: LegendEntry[];
  displayItems: ExportLegendDisplayItem[];
  rect: ExportCanvasRect;
  renderScale?: number;
  legendPosition: "left" | "right" | "top" | "bottom" | "map";
  appearance: ExportLegendAppearance;
  hiddenLegendFeatureIds: string[];
  suspendEntryDrag?: boolean;
  showAlwaysVisibleHideControls?: boolean;
  onContainerPointerDownCapture?: (
    event: ReactPointerEvent<HTMLElement>,
  ) => void;
  onContainerPointerMove?: (event: ReactPointerEvent<HTMLElement>) => void;
  onContainerPointerUp?: (event: ReactPointerEvent<HTMLElement>) => void;
  onTitleChange: (title: string) => void;
  onTitleRemove?: () => void;
  onRenameSection: (currentSection: string, nextSection: string) => void;
  onEntryLabelChange: (groupKey: string, label: string) => void;
  onEntryHide: (entry: LegendEntry) => void;
  onEntryMove: (input: {
    groupKey: string;
    targetSection: string;
    beforeGroupKey?: string;
  }) => void;
  onRemoveSection: (section: string) => void;
}) {
  const { t } = useLanguage();
  const rect = useMemo(() => ({
    ...renderedRect,
    width: renderedRect.width / renderScale,
    height: renderedRect.height / renderScale,
  }), [renderedRect, renderScale]);
  const backgroundColor = appearance.backgroundColor;
  const titleFontSize = appearance.titleFontSize;
  const itemFontSize = appearance.itemFontSize;
  const asideRef = useRef<HTMLElement | null>(null);
  const dragStateRef = useRef<LegendPointerDragState | null>(null);
  const dragGhostRef = useRef<HTMLDivElement>(null);
  const dropIndicatorRef = useRef<HTMLDivElement>(null);
  const [draggedEntryKey, setDraggedEntryKey] = useState<string | null>(null);
  const [isContainerHovered, setIsContainerHovered] = useState(false);
  const [hoveredEntryKey, setHoveredEntryKey] = useState<string | null>(null);
  const effectiveColorReference =
    legendPosition === "map" ? "#ffffff" : backgroundColor;
  const colors = getReadableLegendTextColors(effectiveColorReference);
  const separatorColor = getLegendSeparatorColor(effectiveColorReference);
  const legendLayout = useMemo(
    () => createExportLegendLayout({
      legendRect: rect,
      displayItems,
      entries,
      legendPosition,
      appearance: {
        ...appearance,
        sideWidth: rect.width,
        bottomHeight: rect.height,
      },
      title,
    }),
    [rect, displayItems, entries, legendPosition, appearance, title],
  );
  const safeTitle = getSafeLegendTitle(title);
  const draggedEntry = draggedEntryKey
    ? (entries.find((entry) => entry.dedupeKey === draggedEntryKey) ??
      null)
    : null;

  function getLocalPoint(clientX: number, clientY: number) {
    const element = asideRef.current;

    if (!element) {
      return null;
    }

    const bounds = element.getBoundingClientRect();
    const scaleX = bounds.width > 0 ? bounds.width / rect.width : 1;
    const scaleY = bounds.height > 0 ? bounds.height / rect.height : 1;

    return {
      x: (clientX - bounds.left) / scaleX,
      y: (clientY - bounds.top) / scaleY,
    };
  }

  function getNextEntryKeyAfterVisibleItem(
    visibleItemIndex: number,
    targetSection: string,
  ) {
    const draggedGroupKey = dragStateRef.current?.groupKey ?? null;

    for (
      let nextIndex = visibleItemIndex + 1;
      nextIndex < legendLayout.visibleItems.length;
      nextIndex += 1
    ) {
      const nextLayoutItem = legendLayout.visibleItems[nextIndex];
      const nextDisplayItem = displayItems[nextLayoutItem.featureIndex];

      if (!nextDisplayItem || nextDisplayItem.type !== "entry") {
        continue;
      }

      const nextEntry = entries[nextDisplayItem.entryIndex];

      if (!nextEntry) {
        continue;
      }

      if (
        nextEntry.section === targetSection &&
        nextEntry.dedupeKey !== draggedGroupKey
      ) {
        return nextEntry.dedupeKey;
      }
    }

    return undefined;
  }

  function getBottomColumnMoveTarget(localPoint: { x: number; y: number }) {
    if (!legendLayout.isBottomSectionColumnMode) {
      return null;
    }

    const columns = new Map<
      number,
      { section: string; left: number; right: number }
    >();

    for (const item of legendLayout.visibleItems) {
      const displayItem = displayItems[item.featureIndex];

      if (!displayItem) {
        continue;
      }

      const section =
        displayItem.type === "section"
          ? displayItem.section
          : entries[displayItem.entryIndex]?.section;

      if (!section) {
        continue;
      }

      const currentColumn = columns.get(item.columnIndex);
      const left = item.x - rect.x - legendLayout.columnGap / 2;
      const right = item.x - rect.x + item.width + legendLayout.columnGap / 2;

      columns.set(item.columnIndex, {
        section,
        left: currentColumn ? Math.min(currentColumn.left, left) : left,
        right: currentColumn ? Math.max(currentColumn.right, right) : right,
      });
    }

    for (const column of columns.values()) {
      if (
        localPoint.x >= column.left &&
        localPoint.x <= column.right &&
        localPoint.y >= legendLayout.itemsTop - rect.y &&
        localPoint.y <= legendLayout.itemsBottom - rect.y
      ) {
        return { targetSection: column.section };
      }
    }

    return null;
  }

  function getMoveTarget(localPoint: { x: number; y: number }): LegendMoveTarget | null {
    for (const [
      visibleItemIndex,
      item,
    ] of legendLayout.visibleItems.entries()) {
      const displayItem = displayItems[item.featureIndex];

      if (!displayItem) {
        continue;
      }

      const itemLeft = item.x - rect.x;
      const itemTop = item.y - rect.y;
      const itemRight = itemLeft + item.width;
      const itemBottom = itemTop + item.height;
      const isInsideItem =
        localPoint.x >= itemLeft - 4 &&
        localPoint.x <= itemRight + 4 &&
        localPoint.y >= itemTop - 4 &&
        localPoint.y <= itemBottom + 4;

      if (!isInsideItem) {
        continue;
      }

      if (displayItem.type === "section") {
        return {
          targetSection: displayItem.section,
          indicator: { left: itemLeft, top: itemBottom, width: item.width },
        };
      }

      const entry = entries[displayItem.entryIndex];

      if (!entry) {
        continue;
      }

      const shouldPlaceAfter = localPoint.y > itemTop + item.height / 2;

      if (shouldPlaceAfter) {
        return {
          targetSection: entry.section,
          beforeGroupKey: getNextEntryKeyAfterVisibleItem(
            visibleItemIndex,
            entry.section,
          ),
          indicator: { left: itemLeft, top: itemBottom, width: item.width },
        };
      }

      return {
        targetSection: entry.section,
        beforeGroupKey: entry.dedupeKey,
        indicator: { left: itemLeft, top: itemTop, width: item.width },
      };
    }

    const isInsideLegend =
      localPoint.x >= 0 &&
      localPoint.x <= rect.width &&
      localPoint.y >= 0 &&
      localPoint.y <= rect.height;

    if (!isInsideLegend) {
      return null;
    }

    const bottomColumnTarget = getBottomColumnMoveTarget(localPoint);

    if (bottomColumnTarget) {
      return bottomColumnTarget;
    }

    return { targetSection: DEFAULT_EXPORT_LEGEND_SECTION };
  }

  function stopPointerDrag(pointerId?: number) {
    const currentDragState = dragStateRef.current;

    if (
      typeof pointerId === "number" &&
      currentDragState &&
      currentDragState.pointerId !== pointerId
    ) {
      return;
    }

    if (currentDragState) {
      try {
        asideRef.current?.releasePointerCapture(currentDragState.pointerId);
      } catch {
        // La capture peut déjà être libérée si le navigateur a annulé le pointeur.
      }
    }

    dragStateRef.current = null;
    setDraggedEntryKey(null);
  }

  function updatePointerDrag(
    pointerId: number,
    clientX: number,
    clientY: number,
  ): LegendMoveTarget | null {
    const currentDragState = dragStateRef.current;

    if (!currentDragState || currentDragState.pointerId !== pointerId) {
      return null;
    }

    const localPoint = getLocalPoint(clientX, clientY);

    if (!localPoint) {
      return null;
    }

    const distance = Math.hypot(
      clientX - currentDragState.startClientX,
      clientY - currentDragState.startClientY,
    );
    if (!currentDragState.hasMoved && distance < 5) return null;
    currentDragState.hasMoved = true;

    const target = getMoveTarget(localPoint);
    const ghost = dragGhostRef.current;
    if (ghost) {
      const x = Math.min(Math.max(localPoint.x + 12, 8), rect.width - 20);
      const y = Math.min(Math.max(localPoint.y + 12, 8), rect.height - 20);
      ghost.style.transform = `translate(${x}px, ${y}px) translateY(-50%)`;
      ghost.style.visibility = "visible";
    }
    const indicator = dropIndicatorRef.current;
    if (indicator) {
      const position = target?.beforeGroupKey === currentDragState.groupKey ? undefined : target?.indicator;
      indicator.style.visibility = position ? "visible" : "hidden";
      if (position) {
        indicator.style.transform = `translate(${position.left}px, ${position.top}px)`;
        indicator.style.width = `${position.width}px`;
      }
    }
    return target;
  }

  function handleEntryPointerDown(
    event: ReactPointerEvent<HTMLElement>,
    entry: LegendEntry,
  ) {
    if (suspendEntryDrag || event.button !== 0) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();

    const nextDragState: LegendPointerDragState = {
      pointerId: event.pointerId,
      groupKey: entry.dedupeKey,
      startClientX: event.clientX,
      startClientY: event.clientY,
      hasMoved: false,
    };

    dragStateRef.current = nextDragState;
    setDraggedEntryKey(entry.dedupeKey);

    try {
      asideRef.current?.setPointerCapture(event.pointerId);
    } catch {
      // Certains navigateurs peuvent refuser la capture si le pointeur a déjà changé d'état.
    }
  }

  const onWindowPointerDrag = useEffectEvent(updatePointerDrag);
  const onWindowPointerDrop = useEffectEvent((event: PointerEvent) => {
    const currentDragState = dragStateRef.current;
    if (!currentDragState || currentDragState.pointerId !== event.pointerId) return;

    const target = updatePointerDrag(event.pointerId, event.clientX, event.clientY);
    stopPointerDrag(event.pointerId);
    if (target && target.beforeGroupKey !== currentDragState.groupKey) {
      onEntryMove({
        groupKey: currentDragState.groupKey,
        targetSection: target.targetSection,
        beforeGroupKey: target.beforeGroupKey,
      });
    }
  });

  useEffect(() => {
    if (!draggedEntryKey) {
      return;
    }
    let frame: number | null = null;
    let latestMove: PointerEvent;

    function handleWindowPointerMove(event: PointerEvent) {
      if (dragStateRef.current?.pointerId !== event.pointerId) {
        return;
      }

      event.preventDefault();
      latestMove = event;
      if (frame === null) {
        frame = window.requestAnimationFrame(() => {
          frame = null;
          onWindowPointerDrag(latestMove.pointerId, latestMove.clientX, latestMove.clientY);
        });
      }
    }

    function handleWindowPointerUp(event: PointerEvent) {
      onWindowPointerDrop(event);
    }

    function handleWindowPointerCancel(event: PointerEvent) {
      stopPointerDrag(event.pointerId);
    }

    function handleWindowBlur() {
      stopPointerDrag();
    }

    window.addEventListener("pointermove", handleWindowPointerMove, {
      passive: false,
    });
    window.addEventListener("pointerup", handleWindowPointerUp);
    window.addEventListener("pointercancel", handleWindowPointerCancel);
    window.addEventListener("blur", handleWindowBlur);

    return () => {
      window.removeEventListener("pointermove", handleWindowPointerMove);
      window.removeEventListener("pointerup", handleWindowPointerUp);
      window.removeEventListener("pointercancel", handleWindowPointerCancel);
      window.removeEventListener("blur", handleWindowBlur);
      if (frame !== null) window.cancelAnimationFrame(frame);
    };
  }, [draggedEntryKey]);

  useEffect(() => {
    if (suspendEntryDrag) {
      stopPointerDrag();
    }
  }, [suspendEntryDrag]);

  return (
    <aside
      ref={asideRef}
      className="absolute z-[1000] overflow-visible"
      onDragStart={(event) => event.preventDefault()}
      onPointerDownCapture={onContainerPointerDownCapture}
      onPointerMove={onContainerPointerMove}
      onPointerUp={onContainerPointerUp}
      onPointerCancel={onContainerPointerUp}
      onPointerEnter={() => setIsContainerHovered(true)}
      onPointerLeave={() => {
        setIsContainerHovered(false);
        setHoveredEntryKey(null);
      }}
      style={{
        ...rectToStyle(rect),
        transform: renderScale === 1 ? undefined : `scale(${renderScale})`,
        transformOrigin: "top left",
        cursor: legendPosition === "map" ? "grab" : undefined,
        touchAction: legendPosition === "map" ? "none" : undefined,
        backgroundColor:
          legendPosition === "map"
            ? hexToRgba(appearance.mapBorderColor, appearance.mapBackgroundOpacity)
            : backgroundColor,
        borderStyle: "solid",
        borderWidth:
          legendPosition === "map"
            ? appearance.mapBorderEnabled
              ? appearance.mapBorderWidth
              : 0
            : 1,
        borderColor:
          legendPosition === "map"
            ? appearance.mapBorderEnabled
              ? appearance.mapBorderColor
              : "transparent"
            : colors.borderColor,
        borderRadius:
          legendPosition === "map"
            ? appearance.mapBorderRadius
            : 0,
        boxShadow:
          legendPosition === "map" && appearance.mapBorderEnabled
            ? "0 2px 12px rgba(15, 23, 42, 0.12)"
            : undefined,
        textShadow:
          legendPosition === "map"
            ? "0 0 3px rgba(255, 255, 255, 0.98), 0 1px 2px rgba(255, 255, 255, 0.98)"
            : undefined,
        fontFamily: EXPORT_LEGEND_FONT_FAMILY,
      }}
    >
      {legendPosition === "map" ? (
        <div
          data-legend-overlay-drag-surface="true"
          className="absolute -inset-7 z-0 rounded-2xl"
          aria-hidden="true"
        />
      ) : null}
      {legendPosition === "map" &&
      isContainerHovered &&
      !hoveredEntryKey &&
      !draggedEntryKey ? (
        <div
          className="pointer-events-none absolute -inset-7 z-20 rounded-2xl border-2 border-dashed border-teal-500 bg-teal-50/10 shadow-[0_0_0_3px_rgba(255,255,255,0.7)]"
          aria-hidden="true"
        />
      ) : null}
      <div className="absolute inset-0 z-10 overflow-visible">
        {legendLayout.isBottomSectionColumnMode &&
        legendLayout.columnCount > 1 ? (
          <>
            {Array.from({ length: legendLayout.columnCount - 1 }).map(
              (_, columnIndex) => {
                const x =
                  legendLayout.padding +
                  (columnIndex + 1) *
                    (legendLayout.columnWidth + legendLayout.columnGap) -
                  legendLayout.columnGap / 2;

                return (
                  <span
                    key={`section-column-separator-${columnIndex}`}
                    className="absolute rounded-full shadow-sm"
                    style={{
                      left: x - 2,
                      top: legendLayout.itemsTop - rect.y,
                      width: 4,
                      height: Math.max(
                        0,
                        legendLayout.itemsBottom - legendLayout.itemsTop,
                      ),
                      backgroundColor: separatorColor,
                      opacity: 0.9,
                    }}
                    aria-hidden="true"
                  />
                );
              },
            )}
          </>
        ) : null}

        {legendLayout.hasTitle ? (
          <div
            className="group/legend-title absolute z-[70] overflow-visible"
            style={{
              left: legendLayout.titleX - rect.x,
              top: legendLayout.titleY - rect.y - titleFontSize,
              width: legendLayout.titleMaxWidth,
              minHeight: legendLayout.titleHeight,
            }}
          >
            <EditableLegendText
              value={safeTitle}
              displayValue={legendLayout.titleLines.join("\n")}
              onCommit={(nextTitle) => {
                if (getSafeLegendTitle(nextTitle)) onTitleChange(nextTitle);
              }}
              multiline
              placeholder={t("Titre de légende")}
              className="relative block w-full resize-none overflow-hidden rounded border border-transparent bg-transparent p-0 font-bold outline-none hover:border-slate-300 hover:bg-white/70 focus:border-teal-400 focus:bg-white/90 focus:ring-2 focus:ring-teal-200"
              style={{
                width: "100%",
                minHeight: legendLayout.titleHeight,
                color: colors.titleColor,
                fontSize: titleFontSize,
                lineHeight: `${legendLayout.titleLineHeight}px`,
                whiteSpace: "pre",
                overflowWrap: "normal",
                wordBreak: "normal",
                height: "auto",
                WebkitTextStroke:
                  legendPosition === "map"
                    ? "1.5px rgba(255,255,255,0.98)"
                    : undefined,
                paintOrder: legendPosition === "map" ? "stroke fill" : undefined,
              }}
            />
            {onTitleRemove ? (
              <button
                type="button"
                onPointerDown={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                }}
                onClick={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  onTitleRemove();
                }}
                className="absolute left-full top-1/2 z-[80] ml-2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full border-2 border-rose-300 bg-white text-xl font-bold leading-none text-rose-600 shadow-md transition hover:border-rose-400 hover:bg-rose-50"
                title={t("Supprimer le titre de la légende")}
                aria-label={t("Supprimer le titre de la légende")}
              >
                <LegendRemoveIcon />
              </button>
            ) : null}
          </div>
        ) : null}

        {entries.length === 0 &&
        displayItems.length === 0 &&
        safeTitle.length === 0 ? (
          <div
            className="absolute rounded-lg border border-dashed p-3"
            style={{
              left: legendLayout.titleX - rect.x,
              top: legendLayout.itemsTop - rect.y,
              width: legendLayout.titleMaxWidth,
              borderColor: colors.borderColor,
              color: colors.mutedTextColor,
              fontSize: itemFontSize,
            }}
          >
            {t("Aucun objet visible dans la légende.")}
          </div>
        ) : (
          <ul className="absolute inset-0 m-0 list-none p-0">
            {legendLayout.visibleItems.map((item) => {
              const displayItem = displayItems[item.featureIndex];

              if (!displayItem) {
                return null;
              }

              if (displayItem.type === "section") {
                const isDefaultSection = isDefaultLegendSection(
                  displayItem.section,
                );

                if (isDefaultSection) {
                  return null;
                }

                return (
                  <li
                    key={displayItem.id}
                    data-legend-entry-hitbox="true"
                    draggable={false}
                    onDragStart={(event) => event.preventDefault()}
                    onPointerEnter={() => setHoveredEntryKey(displayItem.id)}
                    onPointerLeave={() =>
                      setHoveredEntryKey((current) =>
                        current === displayItem.id ? null : current,
                      )
                    }
                    className={`group/section absolute min-w-0 rounded-lg border border-transparent px-1 hover:border-teal-200 hover:bg-teal-50/60 ${legendPosition === "map" ? "overflow-visible" : "overflow-hidden"}`}
                    style={{
                      left: item.x - rect.x,
                      top: item.y - rect.y,
                      width: item.width,
                      height: item.height,
                      color: colors.titleColor,
                      fontSize: legendLayout.sectionFontSize,
                      lineHeight: 1.12,
                    }}
                    title={t("Sous-titre : glisse des groupes ici")}
                  >
                    <EditableLegendText
                      value={displayItem.label}
                      displayValue={(item.textLines ?? [displayItem.label]).join(
                        "\n",
                      )}
                      onCommit={(nextValue) => {
                        const trimmedValue = nextValue.trim();
                        if (!trimmedValue || isDefaultLegendSection(trimmedValue)) return;
                        onRenameSection(displayItem.section, trimmedValue);
                      }}
                      placeholder={t("Sous-titre")}
                      multiline
                      className="absolute left-0 top-0 min-w-0 resize-none overflow-hidden whitespace-pre-wrap rounded border border-transparent bg-transparent p-0 pr-8 font-bold uppercase tracking-[0.12em] outline-none hover:border-slate-300 hover:bg-white/70 focus:border-teal-400 focus:bg-white/95 focus:ring-2 focus:ring-teal-200"
                      style={{
                        color: colors.titleColor,
                        fontSize: legendLayout.sectionFontSize,
                        // La croix de suppression est superposée au survol :
                        // elle ne doit jamais voler de largeur au sous-titre.
                        width: Math.max(1, item.width),
                        minHeight: item.height,
                        lineHeight: 1.2,
                        height: item.height,
                        boxSizing: "border-box",
                        whiteSpace: "pre",
                        overflowWrap: "normal",
                        wordBreak: "normal",
                        WebkitTextStroke:
                          legendPosition === "map"
                            ? "1.5px rgba(255,255,255,0.98)"
                            : undefined,
                        paintOrder:
                          legendPosition === "map" ? "stroke fill" : undefined,
                      }}
                    />

                    {!legendLayout.isBottomSectionColumnMode ? (
                      <span
                        className="absolute left-0 right-0 rounded-full shadow-sm"
                        style={{
                          // Le séparateur reste toujours sous le texte. Le
                          // calcul de layout est déjà le même que celui de
                          // l'export ; il ne faut pas le replacer à partir de la
                          // seule première ligne de texte.
                          top: Math.max(0, item.height - 4),
                          height: 4,
                          backgroundColor: separatorColor,
                        }}
                      />
                    ) : null}

                    <button
                      type="button"
                      onClick={(event) => {
                        event.stopPropagation();
                        onRemoveSection(displayItem.section);
                      }}
                      onPointerDown={(event) => event.stopPropagation()}
                      className="absolute right-1 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full border border-rose-200 bg-white/95 text-rose-600 opacity-0 shadow-sm transition hover:bg-rose-50 group-hover/section:opacity-100 focus:opacity-100"
                      title={t("Supprimer ce sous-titre")}
                      aria-label={t("Supprimer ce sous-titre")}
                    >
                      <LegendRemoveIcon />
                    </button>
                  </li>
                );
              }

              const entry = entries[displayItem.entryIndex];

              if (!entry) {
                return null;
              }

              const feature = entry.representativeFeature;
              const isDragged = draggedEntryKey === entry.dedupeKey;
              const itemSymbolSize = item.symbolSize ?? legendLayout.symbolSize;
              const itemSymbolBoxWidth =
                item.symbolBoxWidth ?? legendLayout.symbolBoxWidth;
              const itemSymbolAnchorOffset =
                item.symbolAnchorOffset ?? legendLayout.symbolAnchorOffset;
              const itemLabelOffset =
                item.labelOffset ?? legendLayout.labelOffset;
              const symbolY =
                item.y - rect.y + (item.height - itemSymbolSize) / 2;
              // Dans l’éditeur avancé, la croix de masquage est un contrôle
              // superposé. Elle ne doit jamais réduire la largeur réelle du
              // label, sinon l’aperçu avancé ne serait plus WYSIWYG et un label
              // pourrait passer sur deux lignes uniquement dans cet écran.
              const hideControlReserve = 0;
              const textMaxWidth = Math.max(
                20,
                item.width - itemLabelOffset - hideControlReserve,
              );
              const isHidden =
                entry.featureIds.length > 0 &&
                entry.featureIds.every((featureId) =>
                  hiddenLegendFeatureIds.includes(featureId),
                );

              return (
                <li
                  key={displayItem.id}
                  data-legend-entry-hitbox="true"
                  draggable={false}
                  onDragStart={(event) => event.preventDefault()}
                  onPointerEnter={() => setHoveredEntryKey(entry.dedupeKey)}
                  onPointerLeave={() =>
                    setHoveredEntryKey((current) =>
                      current === entry.dedupeKey ? null : current,
                    )
                  }
                  onPointerDown={(event) =>
                    handleEntryPointerDown(event, entry)
                  }
                  className={`group absolute flex min-w-0 cursor-grab items-center rounded-lg border border-transparent active:cursor-grabbing hover:border-teal-200 hover:bg-teal-50/50 ${
                    legendPosition === "map" || showAlwaysVisibleHideControls
                      ? "overflow-visible"
                      : "overflow-hidden"
                  }`}
                  style={{
                    left: item.x - rect.x,
                    top: item.y - rect.y,
                    width: item.width,
                    height: item.height,
                    color: colors.textColor,
                    fontSize: itemFontSize,
                    lineHeight: 1.12,
                    opacity: isDragged || isHidden ? 0.48 : 1,
                    touchAction: "none",
                    userSelect: "none",
                  }}
                  title={t("Glisser pour changer l’ordre ou déplacer dans un sous-titre")}
                >
                  {legendPosition === "map" ? (
                    <button
                      type="button"
                      data-legend-entry-hitbox="true"
                      aria-label={t("Déplacer {0} dans la légende", entry.label || t("cet élément"))}
                      title={t("Glisser pour réordonner cet élément dans la légende")}
                      onPointerDown={(event) => {
                        event.stopPropagation();
                        handleEntryPointerDown(event, entry);
                      }}
                      onClick={(event) => event.stopPropagation()}
                      className="absolute -left-7 top-1/2 z-30 flex h-7 w-6 -translate-y-1/2 cursor-grab items-center justify-center rounded-lg border border-teal-200 bg-white/95 text-sm font-black text-teal-600 shadow-sm hover:bg-teal-50 active:cursor-grabbing"
                    >
                      <span aria-hidden="true">⋮⋮</span>
                    </button>
                  ) : null}

                  <span
                    className="absolute flex shrink-0 items-center justify-center overflow-visible"
                    style={{
                      left: itemSymbolAnchorOffset - itemSymbolBoxWidth / 2,
                      top: symbolY - (item.y - rect.y),
                      width: itemSymbolBoxWidth,
                      height: itemSymbolSize,
                    }}
                  >
                    {feature.properties.type === "marker" ? (
                      <LegendSymbol
                        feature={feature}
                        symbolStyle={entry.legendSymbolStyle}
                        renderSize={itemSymbolSize}
                      />
                    ) : (
                      <span
                        className="inline-flex items-center justify-center"
                        style={{
                          transform: `scale(${itemSymbolSize / 48})`,
                          transformOrigin: "center",
                        }}
                      >
                        <LegendSymbol
                          feature={feature}
                          symbolStyle={entry.legendSymbolStyle}
                        />
                      </span>
                    )}
                  </span>

                  <span
                    className="absolute min-w-0"
                    style={{
                      left: itemLabelOffset,
                      top: Math.max(
                        0,
                        Math.round(
                          (item.height -
                            Math.max(
                              itemFontSize,
                              (item.textLines?.length ?? 1) *
                                itemFontSize *
                                appearance.labelLineHeight,
                            )) /
                            2,
                        ),
                      ),
                      width: textMaxWidth,
                      minHeight: item.height,
                      height: "auto",
                      overflow: "visible",
                    }}
                  >
                    <EditableLegendText
                      value={entry.label}
                      displayValue={(item.textLines ?? [entry.label]).join("\n")}
                      onCommit={(nextValue) =>
                        onEntryLabelChange(entry.dedupeKey, nextValue)
                      }
                      placeholder={t("Nom")}
                      multiline
                      liveCommit
                      className="block w-full resize-none overflow-hidden whitespace-pre-wrap rounded border border-transparent bg-transparent p-0 font-medium outline-none hover:border-slate-300 hover:bg-white/70 focus:border-teal-400 focus:bg-white/90 focus:ring-2 focus:ring-teal-200"
                      style={{
                        color: colors.textColor,
                        fontSize: itemFontSize,
                        lineHeight: appearance.labelLineHeight,
                        minHeight: item.height,
                        height: "auto",
                        whiteSpace: "pre",
                        overflowWrap: "normal",
                        wordBreak: "normal",
                      }}
                    />
                  </span>

                  <button
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      onEntryHide(entry);
                    }}
                    onPointerDown={(event) => event.stopPropagation()}
                    className={[
                      "absolute top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg border border-rose-200 bg-white/95 p-0 text-rose-600 shadow-md transition hover:bg-rose-50 hover:text-rose-700",
                      showAlwaysVisibleHideControls
                        ? "left-full ml-2 opacity-100"
                        : "right-1 opacity-100",
                    ].join(" ")}
                    title={t("Masquer cet élément dans la légende")}
                    aria-label={t("Masquer cet élément dans la légende")}
                  >
                    <svg
                      width="26"
                      height="26"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M3 6h18" />
                      <path d="M8 6V4h8v2" />
                      <path d="M19 6l-1 14H6L5 6" />
                      <path d="M10 11v5" />
                      <path d="M14 11v5" />
                    </svg>
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        {legendLayout.hasOverflow && legendLayout.warningRect ? (
          <div
            className="absolute rounded-lg border px-3 py-2 font-medium"
            style={{
              left: legendLayout.warningRect.x - rect.x,
              top: legendLayout.warningRect.y - rect.y,
              width: legendLayout.warningRect.width,
              minHeight: legendLayout.warningRect.height,
              borderColor: "#f59e0b",
              backgroundColor: "rgba(255, 251, 235, 0.96)",
              color: "#92400e",
              fontSize: Math.max(12, Math.round(itemFontSize * 0.72)),
              lineHeight: 1.25,
              whiteSpace: "pre-wrap",
              overflowWrap: "anywhere",
              wordBreak: "break-word",
              height: "auto",
            }}
          >
            ⚠ {legendLayout.warningText}
          </div>
        ) : null}
      </div>

      {draggedEntry ? (
        <>
          <div
            ref={dropIndicatorRef}
            className="pointer-events-none invisible absolute left-0 top-0 z-[1450] h-0.5 rounded-full bg-teal-500"
            aria-hidden="true"
          />
          <div
            ref={dragGhostRef}
            className="pointer-events-none invisible absolute left-0 top-0 z-[1500] flex max-w-[260px] items-center gap-2 rounded-xl border border-teal-200 bg-white/95 px-3 py-2 text-sm font-semibold text-slate-800 shadow-lg ring-4 ring-teal-100/60"
            aria-hidden="true"
          >
            <LegendSymbol
              feature={draggedEntry.representativeFeature}
              symbolStyle={draggedEntry.legendSymbolStyle}
            />
            <span className="min-w-0 truncate">
              {draggedEntry.label || t("Sans nom")}
            </span>
          </div>
        </>
      ) : null}
    </aside>
  );
}

function ExportMapPreviewFallback() {
  const { t } = useLanguage();
  return (
    <div className="flex h-full w-full items-center justify-center bg-slate-100 p-4 text-center text-sm text-slate-500">
      {t("Chargement de la carte...")}
    </div>
  );
}

function ScaleBarArtwork({ style, width, size = 1 }: {
  style: ExportScaleBarStyle;
  width: number;
  size?: number;
}) {
  return (
    <svg width={width} height={8 * size} viewBox="0 0 100 8" preserveAspectRatio="none"
      className="block overflow-visible" fill="none" stroke="#0f172a" strokeLinecap="round"
      strokeLinejoin="round" strokeWidth={2 * size} aria-hidden="true">
      {SCALE_BAR_ARTWORK[style]?.map((line, index) => (
        <polyline key={index} points={line.map((point) => point.join(",")).join(" ")}
          vectorEffect="non-scaling-stroke" />
      ))}
    </svg>
  );
}

function ScaleStyleGraphic({
  style,
  width = 76,
}: {
  style: ExportScaleBarStyle;
  width?: number;
}) {
  const isLine = style === "line";
  const isAlternating = style === "alternating" || style === "boxed";

  return (
    <div
      className={[
        "flex h-8 items-center justify-center",
        style === "boxed" ? "rounded border border-slate-700 px-1.5 py-1" : "",
      ].join(" ")}
      style={{ width }}
      aria-hidden="true"
    >
      {SCALE_BAR_ARTWORK[style] ? (
        <ScaleBarArtwork style={style} width={width} />
      ) : isLine ? (
        <div className="relative h-3 w-full">
          <span className="absolute left-0 right-0 top-1/2 h-0.5 -translate-y-1/2 bg-slate-950" />
          <span className="absolute left-0 top-0 h-3 w-0.5 bg-slate-950" />
          <span className="absolute left-1/2 top-0 h-3 w-0.5 -translate-x-1/2 bg-slate-950" />
          <span className="absolute right-0 top-0 h-3 w-0.5 bg-slate-950" />
        </div>
      ) : isAlternating ? (
        <div className="flex h-2 w-full overflow-hidden border border-slate-950">
          {Array.from({ length: 4 }, (_, index) => (
            <span
              key={index}
              className={
                index % 2 === 0 ? "flex-1 bg-slate-950" : "flex-1 bg-white"
              }
            />
          ))}
        </div>
      ) : (
        <div className="h-2 w-full border border-white bg-slate-950 ring-1 ring-slate-950" />
      )}
    </div>
  );
}

function NorthArrowGraphic({
  style,
  width = 44,
  height = 58,
}: {
  style: ExportNorthArrowStyle;
  width?: number;
  height?: number;
}) {
  const artwork = NORTH_ARROW_ARTWORK[style];
  if (artwork) {
    return (
      <svg width={width} height={height} viewBox="0 0 44 58" aria-hidden="true">
        <text x="22" y="13" textAnchor="middle" fontSize="13" fontWeight="800" fill="#0f172a">N</text>
        <path d={artwork.path} fill={artwork.filled ? "#0f172a" : "white"} stroke="#0f172a"
          strokeWidth="1.5" strokeLinejoin="round" />
        {artwork.accent ? <path d={artwork.accent} fill="#0f172a" /> : null}
      </svg>
    );
  }

  if (style === "simple") {
    return (
      <svg
        width={width}
        height={height}
        viewBox="0 0 44 58"
        fill="none"
        aria-hidden="true"
      >
        <text
          x="22"
          y="13"
          textAnchor="middle"
          fontSize="13"
          fontWeight="800"
          fill="#0f172a"
        >
          N
        </text>
        <path
          d="M22 16 L34 46 L25 42 L25 56 L19 56 L19 42 L10 46 Z"
          fill="#0f172a"
          stroke="white"
          strokeWidth="2.5"
          strokeLinejoin="round"
        />
        <path
          d="M22 16 L34 46 L25 42 L25 56 L19 56 L19 42 L10 46 Z"
          stroke="#0f172a"
          strokeWidth="1"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  if (style === "compass") {
    return (
      <svg
        width={width}
        height={height}
        viewBox="0 0 44 58"
        fill="none"
        aria-hidden="true"
      >
        <text
          x="22"
          y="12"
          textAnchor="middle"
          fontSize="12"
          fontWeight="800"
          fill="#0f172a"
        >
          N
        </text>
        <circle
          cx="22"
          cy="36"
          r="13"
          fill="white"
          stroke="#0f172a"
          strokeWidth="1.2"
        />
        <path
          d="M22 17 L27 31 L41 36 L27 41 L22 55 L17 41 L3 36 L17 31 Z"
          fill="white"
          stroke="white"
          strokeWidth="3"
          strokeLinejoin="round"
        />
        <path
          d="M22 17 L27 31 L41 36 L27 41 L22 55 L17 41 L3 36 L17 31 Z"
          fill="white"
          stroke="#0f172a"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
        <path d="M22 17 L27 31 L22 36 L17 31 Z" fill="#0f172a" />
      </svg>
    );
  }

  if (style === "needle") {
    return (
      <svg
        width={width}
        height={height}
        viewBox="0 0 44 58"
        fill="none"
        aria-hidden="true"
      >
        <text
          x="22"
          y="13"
          textAnchor="middle"
          fontSize="13"
          fontWeight="800"
          fill="#0f172a"
        >
          N
        </text>
        <path
          d="M22 16 L28 43 L22 39 L16 43 Z"
          fill="#0f172a"
          stroke="white"
          strokeWidth="2.5"
          strokeLinejoin="round"
        />
        <path
          d="M22 16 L28 43 L22 39 L16 43 Z"
          stroke="#0f172a"
          strokeWidth="1"
          strokeLinejoin="round"
        />
        <path
          d="M22 39 V56"
          stroke="white"
          strokeWidth="4"
          strokeLinecap="round"
        />
        <path
          d="M22 39 V56"
          stroke="#0f172a"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  return (
    <svg
      width={width}
      height={height}
      viewBox="0 0 44 58"
      fill="none"
      aria-hidden="true"
    >
      <text
        x="22"
        y="13"
        textAnchor="middle"
        fontSize="13"
        fontWeight="800"
        fill="#0f172a"
      >
        N
      </text>
      <path
        d="M22 16 L31 42 L22 36 Z"
        fill="#0f172a"
        stroke="white"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      <path
        d="M22 16 L31 42 L22 36 Z"
        fill="#0f172a"
        stroke="#0f172a"
        strokeWidth="1"
        strokeLinejoin="round"
      />
      <path
        d="M22 16 L22 36 L13 42 Z"
        fill="white"
        stroke="#0f172a"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      <path
        d="M22 36 V53"
        stroke="white"
        strokeWidth="4"
        strokeLinecap="round"
      />
      <path
        d="M22 36 V53"
        stroke="#0f172a"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <circle cx="22" cy="53" r="2" fill="#0f172a" />
    </svg>
  );
}

function ExportMapTitlePreview(input: {
  title: string;
  position: ExportMapElementCustomPosition;
  fontSize: number;
  color: string;
  onPositionChange: (position: ExportMapElementCustomPosition) => void;
}) {
  const { t } = useLanguage();
  const drag = useMapElementPointerDrag(input.onPositionChange);
  const safeTitle = input.title.trim();

  if (!safeTitle) return null;

  return (
    <button
      type="button"
      onPointerDown={drag.onPointerDown}
      onPointerMove={drag.onPointerMove}
      onPointerUp={drag.onPointerUp}
      onPointerCancel={drag.onPointerCancel}
      onClick={(event) => {
        drag.consumeClickAfterDrag(event);
      }}
      className="absolute z-[950] cursor-grab touch-none select-none whitespace-pre-wrap break-words border-0 bg-transparent px-2 py-1 text-center font-extrabold leading-[1.12] transition active:cursor-grabbing hover:ring-2 hover:ring-teal-400 focus:outline-none focus:ring-2 focus:ring-teal-500"
      style={{
        ...getFreeMapElementPositionStyle(input.position),
        width: "max-content",
        maxWidth: "calc(100% - 16px)",
        fontSize: input.fontSize,
        color: input.color,
        textShadow:
          "-2px -2px 0 rgba(255,255,255,.98), 2px -2px 0 rgba(255,255,255,.98), -2px 2px 0 rgba(255,255,255,.98), 2px 2px 0 rgba(255,255,255,.98), 0 0 4px rgba(255,255,255,.98)",
      }}
      title={t("Glisser pour déplacer le titre de la carte.")}
      aria-label={t("Déplacer le titre de la carte")}
    >
      {safeTitle}
    </button>
  );
}

function ExportPageTitlePreview({ title, color }: {
  title: NonNullable<ExportLayout["pageTitle"]>;
  color: string;
}) {
  return (
    <div
      className="pointer-events-none absolute z-[950] whitespace-pre px-2 text-center font-extrabold"
      style={{
        ...rectToStyle(title.rect),
        fontSize: title.fontSize,
        lineHeight: `${title.lineHeight}px`,
        color: normalizeExportHexColor(color, "#0f172a"),
      }}
    >
      {title.lines.join("\n")}
    </div>
  );
}

const MAP_TITLE_PLACEMENT_OPTIONS = [
  { value: "map", label: "Sur la carte" },
  { value: "page", label: "Dans le cadre blanc" },
] as const;

const PAGE_TITLE_ALIGNMENT_OPTIONS = [
  { value: "map", label: "Carte seule" },
  { value: "composition", label: "Carte + légende" },
] as const;


function getCreatorCreditFallbackPosition(
  position: "top-left" | "top-right" | "bottom-left" | "bottom-right",
): ExportMapElementCustomPosition {
  if (position === "top-left") return { x: 0.12, y: 0.08 };
  if (position === "top-right") return { x: 0.88, y: 0.08 };
  if (position === "bottom-right") return { x: 0.88, y: 0.9 };
  return { x: 0.12, y: 0.9 };
}

function ExportCreatorCreditPreview(input: {
  name: string;
  position: ExportMapElementCustomPosition;
  mapRect: ExportCanvasRect;
  onPositionChange: (position: ExportMapElementCustomPosition) => void;
}) {
  const { t } = useLanguage();
  const drag = useMapElementPointerDrag(input.onPositionChange);
  const safeName = input.name.trim();

  if (!safeName) return null;

  const fontSize = Math.max(10, Math.min(16, Math.round(input.mapRect.width / 95)));
  const paddingX = Math.max(7, Math.round(fontSize * 0.7));
  const paddingY = Math.max(5, Math.round(fontSize * 0.45));
  const freePositionStyle = getFreeMapElementPositionStyle(input.position) ?? {};

  return (
    <button
      type="button"
      onPointerDown={drag.onPointerDown}
      onPointerMove={drag.onPointerMove}
      onPointerUp={drag.onPointerUp}
      onPointerCancel={drag.onPointerCancel}
      onClick={(event) => {
        drag.consumeClickAfterDrag(event);
      }}
      className="absolute z-[980] cursor-grab touch-none select-none whitespace-nowrap border border-slate-900/20 bg-white/[0.88] font-bold text-slate-900/[0.82] transition active:cursor-grabbing hover:ring-2 hover:ring-teal-400 focus:outline-none focus:ring-2 focus:ring-teal-500"
      style={{
        ...freePositionStyle,
        padding: `${paddingY}px ${paddingX}px`,
        fontSize,
        lineHeight: `${fontSize}px`,
      }}
      title={t("Glisser pour déplacer le nom du créateur sur la carte.")}
      aria-label={t("Déplacer le nom du créateur")}
    >
      {safeName}
    </button>
  );
}

function ExportGuestWatermarkPreview(input: {
  position: ExportMapElementCustomPosition;
  mapRect: ExportCanvasRect;
  onPositionChange: (position: ExportMapElementCustomPosition) => void;
  onEdit?: () => void;
}) {
  const { t } = useLanguage();
  const drag = useMapElementPointerDrag(input.onPositionChange);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const text = useEditorExportStore((state) => state.guestWatermarkText);
  const label = getGuestWatermarkLabel(text);
  const { width, height } = input.mapRect;
  const { x, y } = input.position;
  const fontSize = getGuestWatermarkFontSize(width);

  useLayoutEffect(() => {
    const button = buttonRef.current;
    if (!button) return;

    const fit = Math.min(1, Math.max(1, width - 8) / Math.max(1, button.offsetWidth));
    const insetX = Math.min(width / 2, button.offsetWidth * fit / 2 + 4);
    const insetY = Math.min(height / 2, button.offsetHeight / 2 + 4);
    button.style.left = `${clampExportNumber(x * width, insetX, width - insetX)}px`;
    button.style.top = `${clampExportNumber(y * height, insetY, height - insetY)}px`;
    button.style.transform = `translate(-50%, -50%) scaleX(${fit})`;
  }, [label, width, height, x, y]);

  return (
    <button
      ref={buttonRef}
      type="button"
      onPointerDown={drag.onPointerDown}
      onPointerMove={drag.onPointerMove}
      onPointerUp={drag.onPointerUp}
      onPointerCancel={drag.onPointerCancel}
      onClick={(event) => {
        if (!drag.consumeClickAfterDrag(event)) input.onEdit?.();
      }}
      className="pointer-events-auto absolute w-max cursor-grab touch-none select-none whitespace-nowrap rounded-md border-0 bg-transparent px-1 py-0.5 leading-none active:cursor-grabbing hover:bg-white/45 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-teal-200"
      style={{
        fontSize,
        fontFamily: GUEST_WATERMARK_FONT_FAMILY,
        fontWeight: GUEST_WATERMARK_FONT_WEIGHT,
        color: GUEST_WATERMARK_FILL,
        WebkitTextStroke: `1.5px ${GUEST_WATERMARK_STROKE}`,
        paintOrder: "stroke fill",
      }}
      dir="ltr"
      title={t("Glisser pour déplacer la mention. Cliquer pour modifier son texte.")}
      aria-label={t("Modifier la mention DroMap sur la carte")}
    >
      {label}
    </button>
  );
}

function CompositionCredits({ width, layout, credits }: {
  width: number;
  layout: ReturnType<typeof getCompositionCreditsLayout>;
  credits: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, width, layout.height);
    drawCompositionCredits(ctx, layout);
  }, [width, layout]);
  if (!credits) return null;
  return (
    <canvas ref={ref} width={width} height={layout.height} role="img"
      aria-label={credits} className="pointer-events-none absolute inset-0 z-[1300] h-full w-full" />
  );
}

function getMapElementLocalPosition(
  position: ExportMapElementCustomPosition | null,
  map: ExportCanvasRect,
  page?: { width: number; height: number },
) {
  if (!page || position?.space !== "page") return position;
  return {
    x: (page.width * position.x - map.x) / map.width,
    y: (page.height * position.y - map.y) / map.height,
  };
}

function ExportInsetScaleBarPreview({ inset, width, height, units, anchorRef, settingsOpen, onOpenSettings }: {
  inset: DromapMapInset;
  width: number;
  height: number;
  units: ExportScaleUnits;
  anchorRef?: React.Ref<HTMLButtonElement>;
  settingsOpen: boolean;
  onOpenSettings: () => void;
}) {
  const { t } = useLanguage();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rect = useMemo(() => ({ x: 0, y: 0, width, height }), [width, height]);
  const placement = useMemo(() => getInsetScaleBarPlacement(inset, rect, units), [inset, rect, units]);
  const drag = useMapElementPointerDrag(({ x, y }) => updateInset(inset.id, { scaleBarMapPosition: { x, y } }));
  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx || !placement) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    ctx.scale(2, 2);
    ctx.translate(2 - placement.x, 2 - placement.y);
    drawInsetScaleBar(ctx, inset, rect, units);
    ctx.restore();
  }, [inset, placement, rect, units]);
  if (!placement) return null;

  return (
    <button type="button" ref={anchorRef} aria-expanded={settingsOpen}
      aria-label={t("Ouvrir les réglages de l’échelle de l’encart")}
      title={t("Glisser pour déplacer l’échelle. Cliquer pour ouvrir ses réglages.")}
      className="pointer-events-auto absolute z-[5] cursor-grab touch-none rounded hover:ring-2 hover:ring-teal-400 focus-visible:ring-2 focus-visible:ring-teal-500 active:cursor-grabbing"
      style={{ left: placement.x, top: placement.y, width: placement.boxWidth, height: placement.boxHeight }}
      onPointerDown={drag.onPointerDown}
      onPointerMove={drag.onPointerMove}
      onPointerUp={drag.onPointerUp}
      onPointerCancel={drag.onPointerCancel}
      onClick={(event) => {
        event.stopPropagation();
        if (!drag.consumeClickAfterDrag(event)) onOpenSettings();
      }}>
      <canvas ref={canvasRef} aria-hidden="true"
        width={Math.ceil((placement.boxWidth + 4) * 2)}
        height={Math.ceil((placement.boxHeight + 4) * 2)}
        className="pointer-events-none absolute -left-0.5 -top-0.5 max-w-none"
        style={{ width: placement.boxWidth + 4, height: placement.boxHeight + 4 }} />
    </button>
  );
}

function ExportScaleBarPreview({ settingsAnchorRef, ...input }: {
  enabled: boolean;
  style: ExportScaleBarStyle;
  position: ExportMapElementPosition;
  mapPosition: ExportMapElementCustomPosition | null;
  size: number;
  workspaceBounds: WorkspaceBounds | null;
  mapRect: ExportCanvasRect;
  page?: { width: number; height: number };
  allowPage?: boolean;
  onMapPositionChange: (position: ExportMapElementCustomPosition) => void;
  onOpenSettings: () => void;
  settingsAnchorRef?: React.Ref<HTMLButtonElement>;
  settingsOpen?: boolean;
}) {
  const { t } = useLanguage();
  const accountPreferences = useDromapProductStore((state) => state.accountPreferences);
  const scaleUnits = resolveDromapPreferences(accountPreferences).scaleUnits;
  const drag = useMapElementPointerDrag((position) => {
    if (typeof input.onMapPositionChange === "function") {
      input.onMapPositionChange(position);
      return;
    }
    useEditorExportStore.setState({ scaleBarMapPosition: position });
  }, input.allowPage);
  const model = createExportScaleBarModel({
    workspaceBounds: input.workspaceBounds,
    mapRect: input.mapRect,
    units: scaleUnits,
    size: input.size,
  });

  if (!input.enabled || !model) {
    return null;
  }

  const isBoxed = input.style === "boxed";
  const isLine = input.style === "line";
  const segments = 4;
  const freePositionStyle = getFreeMapElementPositionStyle(getMapElementLocalPosition(input.mapPosition, input.mapRect, input.page));

  return (
    <button
      type="button"
      ref={settingsAnchorRef}
      aria-expanded={input.settingsOpen}
      onPointerDown={drag.onPointerDown}
      onPointerMove={drag.onPointerMove}
      onPointerUp={drag.onPointerUp}
      onPointerCancel={drag.onPointerCancel}
      onClick={(event) => {
        if (drag.consumeClickAfterDrag(event)) return;
        event.stopPropagation();
        input.onOpenSettings();
      }}
      className={[
        "pointer-events-auto absolute z-[900] cursor-grab touch-none select-none px-0 py-0 text-left font-semibold leading-none text-slate-950 transition active:cursor-grabbing hover:ring-2 hover:ring-teal-400 focus:outline-none focus:ring-2 focus:ring-teal-500",
        isBoxed
          ? "rounded border border-slate-900/70 px-1.5 py-1"
          : "border-0 bg-transparent",
      ].join(" ")}
      style={{
        ...(freePositionStyle ?? getMapElementPositionStyle(input.position)),
        minWidth: model.widthPx,
        fontSize: `${12 * input.size}px`,
        filter:
          "drop-shadow(0 1px 0 rgba(255,255,255,0.98)) drop-shadow(0 0 2px rgba(255,255,255,0.95))",
      }}
      title={t("Glisser pour déplacer l’échelle. Cliquer pour ouvrir ses réglages.")}
      aria-label={t("Ouvrir les réglages de l’échelle")}
    >
      <div style={{ marginBottom: 6 * input.size }}>{model.label}</div>
      {SCALE_BAR_ARTWORK[input.style] ? (
        <ScaleBarArtwork style={input.style} width={model.widthPx} size={input.size} />
      ) : isLine ? (
        <div className="relative" style={{ width: model.widthPx, height: 12 * input.size }}>
          <span className="absolute left-0 right-0 top-1/2 -translate-y-1/2 bg-slate-950" style={{ height: 2 * input.size }} />
          <span className="absolute left-0 top-0 bg-slate-950" style={{ height: 12 * input.size, width: 2 * input.size }} />
          <span className="absolute left-1/2 top-0 -translate-x-1/2 bg-slate-950" style={{ height: 12 * input.size, width: 2 * input.size }} />
          <span className="absolute right-0 top-0 bg-slate-950" style={{ height: 12 * input.size, width: 2 * input.size }} />
        </div>
      ) : input.style === "alternating" || input.style === "boxed" ? (
        <div
          className="flex overflow-hidden border border-slate-950"
          style={{ width: model.widthPx, height: 8 * input.size, borderWidth: Math.max(1, input.size) }}
        >
          {Array.from({ length: segments }, (_, index) => (
            <span
              key={index}
              className={index % 2 === 0 ? "bg-slate-950" : "bg-white"}
              style={{ width: model.widthPx / segments }}
            />
          ))}
        </div>
      ) : (
        <div
          className="border border-white bg-slate-950 ring-1 ring-slate-950"
          style={{ width: model.widthPx, height: 8 * input.size }}
        />
      )}
    </button>
  );
}

function ExportNorthArrowPreview({ settingsAnchorRef, ...input }: {
  enabled: boolean;
  style: ExportNorthArrowStyle;
  position: ExportMapElementPosition;
  mapPosition: ExportMapElementCustomPosition | null;
  collisionOffset: number;
  size: number;
  mapRect: ExportCanvasRect;
  page?: { width: number; height: number };
  allowPage?: boolean;
  onMapPositionChange: (position: ExportMapElementCustomPosition) => void;
  onOpenSettings: () => void;
  settingsAnchorRef?: React.Ref<HTMLButtonElement>;
  settingsOpen?: boolean;
}) {
  const { t } = useLanguage();
  const drag = useMapElementPointerDrag((position) => {
    if (typeof input.onMapPositionChange === "function") {
      input.onMapPositionChange(position);
      return;
    }
    useEditorExportStore.setState({ northArrowMapPosition: position });
  }, input.allowPage);
  const placement = createExportNorthArrowPlacement(
    input.mapRect,
    input.position,
    input.collisionOffset,
    input.mapPosition,
    input.size,
  );

  if (!input.enabled || !placement) {
    return null;
  }

  const freePositionStyle = getFreeMapElementPositionStyle(getMapElementLocalPosition(input.mapPosition, input.mapRect, input.page));

  return (
    <button
      type="button"
      ref={settingsAnchorRef}
      aria-expanded={input.settingsOpen}
      onPointerDown={drag.onPointerDown}
      onPointerMove={drag.onPointerMove}
      onPointerUp={drag.onPointerUp}
      onPointerCancel={drag.onPointerCancel}
      onClick={(event) => {
        if (drag.consumeClickAfterDrag(event)) return;
        event.stopPropagation();
        input.onOpenSettings();
      }}
      className="pointer-events-auto absolute z-[900] flex cursor-grab touch-none select-none items-center justify-center border-0 bg-transparent p-0 transition active:cursor-grabbing hover:ring-2 hover:ring-teal-400 focus:outline-none focus:ring-2 focus:ring-teal-500"
      style={{
        ...(freePositionStyle ??
          getMapElementPositionStyle(input.position, input.collisionOffset)),
        width: placement.width,
        height: placement.height,
        filter: "drop-shadow(0 0 2px rgba(255,255,255,0.96))",
      }}
      title={t("Glisser pour déplacer la flèche du nord. Cliquer pour ouvrir ses réglages.")}
      aria-label={t("Ouvrir les réglages de la flèche du nord")}
    >
      <NorthArrowGraphic
        style={input.style}
        width={52 * input.size}
        height={70 * input.size}
      />
    </button>
  );
}

type MapElementMenu = "scale" | "north" | null;

function MapElementControls(input: {
  openMenu: MapElementMenu;
  setOpenMenu: React.Dispatch<React.SetStateAction<MapElementMenu>>;
  scaleAnchorRef: React.RefObject<HTMLButtonElement | null>;
  scaleAnchorPosition?: string;
  northAnchorRef: React.RefObject<HTMLButtonElement | null>;
  scaleBarEnabled: boolean;
  showScaleRestore: boolean;
  scaleInsetTitle?: string;
  scaleBarStyle: ExportScaleBarStyle;
  scaleBarPosition: ExportMapElementPosition;
  scaleBarSize: number;
  northArrowEnabled: boolean;
  northArrowStyle: ExportNorthArrowStyle;
  northArrowPosition: ExportMapElementPosition;
  northArrowSize: number;
  onScaleEnabledChange: (enabled: boolean) => void;
  onScaleStyleChange: (style: ExportScaleBarStyle) => void;
  onScalePositionChange: (position: ExportMapElementPosition) => void;
  onScaleSizeChange: (size: number) => void;
  onNorthEnabledChange: (enabled: boolean) => void;
  onNorthStyleChange: (style: ExportNorthArrowStyle) => void;
  onNorthPositionChange: (position: ExportMapElementPosition) => void;
  onNorthSizeChange: (size: number) => void;
}) {
  const { t } = useLanguage();
  const { openMenu, setOpenMenu } = input;
  const controlsRef = useRef<HTMLDivElement | null>(null);
  const scaleMenuRef = useRef<HTMLDivElement>(null);
  const northMenuRef = useRef<HTMLDivElement>(null);
  const { scaleAnchorRef, northAnchorRef } = input;
  useViewportPopover(openMenu === "scale", scaleAnchorRef, scaleMenuRef, "beside",
    input.scaleAnchorPosition ?? input.scaleBarPosition);
  useViewportPopover(openMenu === "north", northAnchorRef, northMenuRef, "beside", input.northArrowPosition);

  useEffect(() => {
    if (!openMenu) {
      return;
    }

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target;

      if (!(target instanceof Node)) {
        setOpenMenu(null);
        return;
      }

      if (!controlsRef.current?.contains(target) &&
          !scaleAnchorRef.current?.contains(target) && !northAnchorRef.current?.contains(target)) {
        setOpenMenu(null);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpenMenu(null);
      }
    };

    document.addEventListener("pointerdown", handlePointerDown, true);
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("pointerdown", handlePointerDown, true);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [openMenu, setOpenMenu, scaleAnchorRef, northAnchorRef]);

  return (
    <div ref={controlsRef} className="flex items-center gap-1.5">
      <div className="relative">
        {input.showScaleRestore ? <button
          type="button"
          onClick={() => input.onScaleEnabledChange(true)}
          className="flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-left text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <span className="flex h-7 w-9 items-center justify-center rounded bg-white/70">
            <ScaleStyleGraphic style={input.scaleBarStyle} width={28} />
          </span>
          <span>{t("Réafficher l’échelle")}</span>
        </button> : null}

        {openMenu === "scale" ? (
          <div ref={scaleMenuRef} className="dromap-window fixed z-[1900] w-64 overflow-auto overscroll-contain border border-slate-200 bg-white p-3">
            <div className="flex items-center justify-between gap-3">
              <div className="text-xs font-bold text-slate-900">
                {input.scaleInsetTitle ? t("Échelle · {0}", input.scaleInsetTitle) : t("Échelle")}
              </div>
              <button
                type="button"
                onClick={() =>
                  input.onScaleEnabledChange(!input.scaleBarEnabled)
                }
                className={[
                  "rounded-lg px-2.5 py-1.5 text-[11px] font-semibold",
                  input.scaleBarEnabled
                    ? "border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                    : "bg-teal-600 text-white hover:bg-teal-700",
                ].join(" ")}
              >
                {input.scaleBarEnabled ? t("Désactiver") : t("Activer")}
              </button>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2">
              {EXPORT_SCALE_BAR_STYLE_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => input.onScaleStyleChange(option.value)}
                  title={t(option.label)}
                  aria-label={t(option.label)}
                  className={[
                    "flex h-14 items-center justify-center rounded-xl border transition",
                    input.scaleBarStyle === option.value
                      ? "border-teal-500 bg-teal-50 ring-2 ring-teal-100"
                      : "border-slate-200 bg-white hover:bg-slate-50",
                  ].join(" ")}
                >
                  <ScaleStyleGraphic style={option.value} />
                </button>
              ))}
            </div>

            <label className="mt-3 block rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
              <span className="flex items-center justify-between text-xs font-semibold text-slate-700">
                <span>{t("Taille")}</span>
                <span>{Math.round(input.scaleBarSize * 100)} %</span>
              </span>
              <input
                type="range"
                min={50}
                max={200}
                step={5}
                value={Math.round(input.scaleBarSize * 100)}
                onChange={(event) => input.onScaleSizeChange(Number(event.currentTarget.value) / 100)}
                className="mt-2 w-full"
              />
            </label>

            <div className="mt-3 grid grid-cols-2 gap-2">
              {EXPORT_MAP_ELEMENT_POSITION_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => input.onScalePositionChange(option.value)}
                  className={[
                    "rounded-lg border px-2 py-1.5 text-xs font-semibold",
                    input.scaleBarPosition === option.value
                      ? "border-teal-500 bg-teal-50 text-teal-800"
                      : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50",
                  ].join(" ")}
                >
                  {t(option.label)}
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </div>

      <div className="relative">
        {!input.northArrowEnabled ? <button
          type="button"
          onClick={() => input.onNorthEnabledChange(true)}
          className="flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-left text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <span className="flex h-8 w-9 items-center justify-center rounded bg-white/70">
            <NorthArrowGraphic
              style={input.northArrowStyle}
              width={28}
              height={36}
            />
          </span>
          <span>{t("Réafficher le nord")}</span>
        </button> : null}

        {openMenu === "north" ? (
          <div ref={northMenuRef} className="dromap-window fixed z-[1900] w-64 overflow-auto overscroll-contain border border-slate-200 bg-white p-3">
            <div className="flex items-center justify-between gap-3">
              <div className="text-xs font-bold text-slate-900">
                {t("Flèche du nord")}
              </div>
              <button
                type="button"
                onClick={() =>
                  input.onNorthEnabledChange(!input.northArrowEnabled)
                }
                className={[
                  "rounded-lg px-2.5 py-1.5 text-[11px] font-semibold",
                  input.northArrowEnabled
                    ? "border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                    : "bg-teal-600 text-white hover:bg-teal-700",
                ].join(" ")}
              >
                {input.northArrowEnabled ? t("Désactiver") : t("Activer")}
              </button>
            </div>

            <div className="mt-3 grid grid-cols-4 gap-2">
              {EXPORT_NORTH_ARROW_STYLE_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => input.onNorthStyleChange(option.value)}
                  title={t(option.label)}
                  aria-label={t(option.label)}
                  className={[
                    "flex h-16 items-center justify-center rounded-xl border transition",
                    input.northArrowStyle === option.value
                      ? "border-teal-500 bg-teal-50 ring-2 ring-teal-100"
                      : "border-slate-200 bg-white hover:bg-slate-50",
                  ].join(" ")}
                >
                  <NorthArrowGraphic
                    style={option.value}
                    width={38}
                    height={50}
                  />
                </button>
              ))}
            </div>

            <label className="mt-3 block rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
              <span className="flex items-center justify-between text-xs font-semibold text-slate-700">
                <span>{t("Taille")}</span>
                <span>{Math.round(input.northArrowSize * 100)} %</span>
              </span>
              <input
                type="range"
                min={50}
                max={200}
                step={5}
                value={Math.round(input.northArrowSize * 100)}
                onChange={(event) => input.onNorthSizeChange(Number(event.currentTarget.value) / 100)}
                className="mt-2 w-full"
              />
            </label>

            <div className="mt-3 grid grid-cols-2 gap-2">
              {EXPORT_MAP_ELEMENT_POSITION_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => input.onNorthPositionChange(option.value)}
                  className={[
                    "rounded-lg border px-2 py-1.5 text-xs font-semibold",
                    input.northArrowPosition === option.value
                      ? "border-teal-500 bg-teal-50 text-teal-800"
                      : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50",
                  ].join(" ")}
                >
                  {t(option.label)}
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function useElementSize<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);
  const [size, setSize] = useState({ width: 1, height: 1 });

  useEffect(() => {
    const element = ref.current;

    if (!element) {
      return;
    }

    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];

      if (!entry) {
        return;
      }

      setSize({
        width: Math.max(1, entry.contentRect.width),
        height: Math.max(1, entry.contentRect.height),
      });
    });

    observer.observe(element);

    return () => {
      observer.disconnect();
    };
  }, []);

  return { ref, size };
}

type ExportPreviewSceneProps = {
  features: DroMapFeature[];
  previewMapRef: React.RefObject<import("leaflet").Map | null>;
  showDromapGuestWatermark?: boolean;
  onGuestWatermarkClick?: () => void;
};

export const ExportPreviewScene = memo(function ExportPreviewScene({
  features,
  previewMapRef,
  showDromapGuestWatermark = false,
  onGuestWatermarkClick,
}: ExportPreviewSceneProps) {
  const { t } = useLanguage();
  const {
    enabled: productRuntimeEnabled,
    projectId: productProjectId,
    capabilities,
    requestRestriction,
  } = useDromapProductRuntime();
  const sourceAttribution = useDromapProductStore((state) =>
    productProjectId
      ? state.projects.find((project) => project.id === productProjectId)?.sourceAttribution ?? null
      : null,
  );
  const setProjectSourceAttribution = useDromapProductStore(
    (state) => state.setProjectSourceAttribution,
  );
  const creatorCreditMapPosition =
    sourceAttribution?.kind === "public-map"
      ? sourceAttribution.mapPosition ?? getCreatorCreditFallbackPosition(sourceAttribution.position)
      : null;
  const showCreatorCredit =
    sourceAttribution?.kind === "public-map" &&
    Boolean(sourceAttribution.creatorName.trim()) &&
    !(sourceAttribution.allowRemoval && sourceAttribution.hidden);

  const canCustomizeBasemapRender =
    !productRuntimeEnabled || capabilities.canCustomizeBasemapRender;

  const { ref: viewportRef, size: viewportSize } =
    useElementSize<HTMLDivElement>();
  const resizeStartRef = useRef<ResizeStartState | null>(null);
  const legendOverlayMoveStartRef = useRef<LegendOverlayMoveStartState | null>(
    null,
  );
  const [isHiddenListOpen, setIsHiddenListOpen] = useState(false);
  const [openMapElementMenu, setOpenMapElementMenu] = useState<MapElementMenu>(null);
  const scaleMapAnchorRef = useRef<HTMLButtonElement>(null);
  const scaleInsetAnchorRef = useRef<HTMLButtonElement>(null);
  const [scaleInsetId, setScaleInsetId] = useState<string | null>(null);
  const northMapAnchorRef = useRef<HTMLButtonElement>(null);
  const [pendingMapElementDisable, setPendingMapElementDisable] = useState<
    "scale-bar" | "north-arrow" | null
  >(null);
  const [isAdvancedLegendEditorOpen, setIsAdvancedLegendEditorOpen] =
    useState(false);
  const closeAdvancedLegendEditor = useCallback(() => setIsAdvancedLegendEditorOpen(false), []);
  const [isLegendOverlayMoving, setIsLegendOverlayMoving] = useState(false);
  const [isMapTitleMenuOpen, setIsMapTitleMenuOpen] = useState(false);
  const [selectedInsetId, setSelectedInsetId] = useState("");
  const titleTriggerRef = useRef<HTMLButtonElement>(null);
  const titleMenuRef = useRef<HTMLDivElement>(null);
  const hiddenTriggerRef = useRef<HTMLButtonElement>(null);
  const hiddenMenuRef = useRef<HTMLDivElement>(null);
  const advancedLegendEditorRequestId = useEditorExportStore(
    (state) => state.advancedLegendEditorRequestId,
  );
  const lastHandledAdvancedLegendRequestIdRef = useRef(
    advancedLegendEditorRequestId,
  );

  useEffect(() => {
    // Le compteur de demande est persistant dans le store. À la réouverture
    // de « Légende & Rendu final », un ancien compteur > 0 ne doit surtout
    // pas rouvrir automatiquement l'éditeur avancé. On ne réagit qu'à une
    // NOUVELLE demande émise pendant que cette preview est déjà montée.
    if (
      advancedLegendEditorRequestId <=
      lastHandledAdvancedLegendRequestIdRef.current
    ) {
      return;
    }

    lastHandledAdvancedLegendRequestIdRef.current =
      advancedLegendEditorRequestId;
    setIsAdvancedLegendEditorOpen(true);
  }, [advancedLegendEditorRequestId]);

  const legendTitle = getLegendDisplayTitle(useEditorExportStore((state) => state.legendTitle), t);
  const setLegendTitle = useEditorExportStore(
    (state) => state.setLegendTitle,
  );
  const legendPosition = useEditorExportStore(
    (state) => state.legendPosition,
  );
  const legendMapPosition = useEditorExportStore(
    (state) => state.legendMapPosition,
  );
  const setLegendMapPosition = useEditorExportStore(
    (state) => state.setLegendMapPosition,
  );
  const exportFormat = useEditorExportStore((state) => state.exportFormat);
  const mapTitle = useEditorExportStore((state) => state.mapTitle);
  const mapTitlePlacement = useEditorExportStore((state) => state.mapTitlePlacement);
  const setMapTitlePlacement = useEditorExportStore((state) => state.setMapTitlePlacement);
  const mapTitlePageAlignment = useEditorExportStore((state) => state.mapTitlePageAlignment);
  const setMapTitlePageAlignment = useEditorExportStore((state) => state.setMapTitlePageAlignment);
  const pageTitleText = mapTitlePlacement === "page" ? mapTitle : "";
  const setMapTitle = useEditorExportStore((state) => state.setMapTitle);
  const mapTitlePosition = useEditorExportStore(
    (state) => state.mapTitlePosition,
  );
  const setMapTitlePosition = useEditorExportStore(
    (state) => state.setMapTitlePosition,
  );
  const mapTitleFontSize = useEditorExportStore(
    (state) => state.mapTitleFontSize,
  );
  const setMapTitleFontSize = useEditorExportStore(
    (state) => state.setMapTitleFontSize,
  );
  const mapTitleColor = useEditorExportStore(
    (state) => state.mapTitleColor,
  );
  const setMapTitleColor = useEditorExportStore(
    (state) => state.setMapTitleColor,
  );

  const legendBackgroundColor = useEditorExportStore(
    (state) => state.legendBackgroundColor,
  );
  const legendSideWidth = useEditorExportStore(
    (state) => state.legendSideWidth,
  );
  const setLegendSideWidth = useEditorExportStore(
    (state) => state.setLegendSideWidth,
  );
  const legendBottomHeight = useEditorExportStore(
    (state) => state.legendBottomHeight,
  );
  const setLegendBottomHeight = useEditorExportStore(
    (state) => state.setLegendBottomHeight,
  );
  const legendTitleFontSize = useEditorExportStore(
    (state) => state.legendTitleFontSize,
  );
  const legendItemFontSize = useEditorExportStore(
    (state) => state.legendItemFontSize,
  );
  const legendSectionTitleFontSize = useEditorExportStore(
    (state) => state.legendSectionTitleFontSize,
  );
  const legendSymbolSize = useEditorExportStore(
    (state) => state.legendSymbolSize,
  );
  const legendItemGap = useEditorExportStore(
    (state) => state.legendItemGap,
  );
  const legendLabelGap = useEditorExportStore(
    (state) => state.legendLabelGap,
  );
  const legendLabelLineHeight = useEditorExportStore(
    (state) => state.legendLabelLineHeight,
  );
  const legendSectionGap = useEditorExportStore(
    (state) => state.legendSectionGap,
  );
  const legendMapBorderEnabled = useEditorExportStore(
    (state) => state.legendMapBorderEnabled,
  );
  const legendMapBackgroundOpacity = useEditorExportStore((state) => state.legendMapBackgroundOpacity);
  const legendMapBorderColor = useEditorExportStore(
    (state) => state.legendMapBorderColor,
  );
  const legendMapBorderWidth = useEditorExportStore(
    (state) => state.legendMapBorderWidth,
  );
  const legendMapBorderRadius = useEditorExportStore(
    (state) => state.legendMapBorderRadius,
  );
  const legendMapPadding = useEditorExportStore(
    (state) => state.legendMapPadding,
  );
  const customLegendEntries = useEditorExportStore(
    (state) => state.customLegendEntries,
  );
  const legendSymbolOverrides = useEditorExportStore(
    (state) => state.legendSymbolOverrides,
  );
  const hiddenLegendFeatureIds = useEditorExportStore(
    (state) => state.hiddenLegendFeatureIds,
  );
  const hiddenLegendGroupKeys = useEditorExportStore(
    (state) => state.hiddenLegendGroupKeys,
  );
  const legendFeatureOrder = useEditorExportStore(
    (state) => state.legendFeatureOrder,
  );
  const legendGroupLabels = useEditorExportStore(
    (state) => state.legendGroupLabels,
  );
  const legendGroupSections = useEditorExportStore(
    (state) => state.legendGroupSections,
  );
  const legendGroupOrder = useEditorExportStore(
    (state) => state.legendGroupOrder,
  );
  const legendSectionOrder = useEditorExportStore(
    (state) => state.legendSectionOrder,
  );
  const scaleBarEnabled = useEditorExportStore(
    (state) => state.scaleBarEnabled,
  );
  const scaleBarStyle = useEditorExportStore(
    (state) => state.scaleBarStyle,
  );
  const scaleBarPosition = useEditorExportStore(
    (state) => state.scaleBarPosition,
  );
  const scaleBarMapPosition = useEditorExportStore(
    (state) => state.scaleBarMapPosition,
  );
  const scaleBarSize = useEditorExportStore((state) => state.scaleBarSize);
  const setScaleBarEnabled = useEditorExportStore(
    (state) => state.setScaleBarEnabled,
  );
  const setScaleBarStyle = useEditorExportStore(
    (state) => state.setScaleBarStyle,
  );
  const setScaleBarPosition = useEditorExportStore(
    (state) => state.setScaleBarPosition,
  );
  const setScaleBarMapPosition = useEditorExportStore(
    (state) => state.setScaleBarMapPosition,
  );
  const setScaleBarSize = useEditorExportStore((state) => state.setScaleBarSize);
  const northArrowEnabled = useEditorExportStore(
    (state) => state.northArrowEnabled,
  );
  const northArrowStyle = useEditorExportStore(
    (state) => state.northArrowStyle,
  );
  const northArrowPosition = useEditorExportStore(
    (state) => state.northArrowPosition,
  );
  const northArrowMapPosition = useEditorExportStore(
    (state) => state.northArrowMapPosition,
  );
  const northArrowSize = useEditorExportStore((state) => state.northArrowSize);
  const setNorthArrowEnabled = useEditorExportStore(
    (state) => state.setNorthArrowEnabled,
  );
  const setNorthArrowStyle = useEditorExportStore(
    (state) => state.setNorthArrowStyle,
  );
  const setNorthArrowPosition = useEditorExportStore(
    (state) => state.setNorthArrowPosition,
  );
  const setNorthArrowMapPosition = useEditorExportStore(
    (state) => state.setNorthArrowMapPosition,
  );
  const setNorthArrowSize = useEditorExportStore((state) => state.setNorthArrowSize);
  const setLegendGroupLabel = useEditorExportStore(
    (state) => state.setLegendGroupLabel,
  );
  const moveLegendGroup = useEditorExportStore((state) => state.moveLegendGroup);
  const updateCustomLegendEntry = useEditorExportStore(
    (state) => state.updateCustomLegendEntry,
  );
  const toggleLegendFeatureVisibility = useEditorExportStore(
    (state) => state.toggleLegendFeatureVisibility,
  );
  const toggleLegendGroupVisibility = useEditorExportStore(
    (state) => state.toggleLegendGroupVisibility,
  );
  const addLegendSection = useEditorExportStore(
    (state) => state.addLegendSection,
  );
  const renameLegendSection = useEditorExportStore(
    (state) => state.renameLegendSection,
  );
  const removeLegendSection = useEditorExportStore(
    (state) => state.removeLegendSection,
  );

  const workspaceBounds = useEditorWorkspaceStore(
    (state) => state.workspaceBounds,
  );
  const workspaceBasemapZoom = useEditorWorkspaceStore(
    (state) => state.workspaceBasemapZoom,
  );
  const workspaceBasemapBaseZoom = useEditorWorkspaceStore(
    (state) => state.workspaceBasemapBaseZoom,
  );
  const setWorkspaceBasemapZoom = useEditorWorkspaceStore(
    (state) => state.setWorkspaceBasemapZoom,
  );
  const basemapId = useEditorBasemapStore((state) => state.basemapId);
  const basemapZoneColor = useEditorBasemapStore((state) => state.basemapZoneColor);
  const basemap = getDromapBasemapConfig(basemapId);
  const canAdjustBasemapDetail = basemap.kind === "maplibre";
  const rawBasemapDetailZoomValue =
    typeof workspaceBasemapZoom === "number" &&
    Number.isFinite(workspaceBasemapZoom)
      ? workspaceBasemapZoom
      : MIN_PREVIEW_BASEMAP_DETAIL_ZOOM;
  const baseBasemapDetailZoom =
    typeof workspaceBasemapBaseZoom === "number" &&
    Number.isFinite(workspaceBasemapBaseZoom)
      ? workspaceBasemapBaseZoom
      : rawBasemapDetailZoomValue;
  const minPreviewBasemapDetailZoom = Math.max(
    MIN_PREVIEW_BASEMAP_DETAIL_ZOOM,
    baseBasemapDetailZoom - PREVIEW_BASEMAP_DETAIL_DELTA,
  );
  const maxPreviewBasemapDetailZoom = Math.min(
    basemap.kind === "maplibre" ? basemap.maxZoom : 19,
    baseBasemapDetailZoom + PREVIEW_BASEMAP_DETAIL_DELTA,
  );
  const basemapDetailZoomValue = Math.min(
    Math.max(rawBasemapDetailZoomValue, minPreviewBasemapDetailZoom),
    maxPreviewBasemapDetailZoom,
  );
  const sourceGeoJsonLayers = useEditorGeoJsonLayersStore(
    (state) => state.geoJsonLayers,
  );
  const { layers: rawGeoJsonLayers } = useGroupedGeoJsonLayers(sourceGeoJsonLayers);
  const geoJsonLayers = useMemo(
    () => getRenderableGeoJsonLayers(rawGeoJsonLayers),
    [rawGeoJsonLayers],
  );
  const updateFeature = useEditorFeaturesStore(
    (state) => state.updateFeature,
  );

  const appearance = useMemo(
    () =>
      normalizeLegendAppearance({
        backgroundColor: legendBackgroundColor,
        sideWidth: legendSideWidth,
        bottomHeight: legendBottomHeight,
        titleFontSize: legendTitleFontSize,
        itemFontSize: legendItemFontSize,
        sectionTitleFontSize: legendSectionTitleFontSize,
        symbolSize: legendSymbolSize,
        itemGap: legendItemGap,
        labelGap: legendLabelGap,
        labelLineHeight: legendLabelLineHeight,
        sectionGap: legendSectionGap,
        mapBorderEnabled: legendMapBorderEnabled,
        mapBackgroundOpacity: legendMapBackgroundOpacity,
        mapBorderColor: legendMapBorderColor,
        mapBorderWidth: legendMapBorderWidth,
        mapBorderRadius: legendMapBorderRadius,
        mapPadding: legendMapPadding,
      }),
    [
      legendBackgroundColor,
      legendSideWidth,
      legendBottomHeight,
      legendTitleFontSize,
      legendItemFontSize,
      legendSectionTitleFontSize,
      legendSymbolSize,
      legendItemGap,
      legendLabelGap,
      legendLabelLineHeight,
      legendSectionGap,
      legendMapBorderEnabled,
      legendMapBackgroundOpacity,
      legendMapBorderColor,
      legendMapBorderWidth,
      legendMapBorderRadius,
      legendMapPadding,
    ],
  );

  const mapInsets = useEditorExportStore((state) => state.mapInsets);
  const allLegendFeatures = useMemo(() => {
    const compositionFeatures = [...features, ...getInsetLegendMarkers(mapInsets)];
    return legendFeatureOrder.length > 0
      ? getOrderedLegendFeatures(compositionFeatures, legendFeatureOrder)
      : compositionFeatures;
  }, [features, legendFeatureOrder, mapInsets]);

  const mapLegendEntries = useMemo(
    () =>
      mergeLegendEntriesWithGeoJsonLayers(
        getLegendEntries(allLegendFeatures, {
          t,
          basemap,
          basemapZoneColor,
          legendGroupLabels,
          legendGroupSections,
        }),
        geoJsonLayers,
        {
          t,
          legendGroupLabels,
          legendGroupSections,
          workspaceBounds,
        },
      ),
    [
      allLegendFeatures,
      basemap,
      basemapZoneColor,
      geoJsonLayers,
      legendGroupLabels,
      legendGroupSections,
      workspaceBounds,
      t,
    ],
  );

  const allLegendEntries = useMemo(
    () => mergeLegendEntriesWithCustomEntries(mapLegendEntries, customLegendEntries, {
      legendGroupLabels,
      legendGroupSections,
      legendGroupOrder,
      legendSymbolOverrides,
    }),
    [
      mapLegendEntries,
      customLegendEntries,
      legendGroupLabels,
      legendGroupSections,
      legendGroupOrder,
      legendSymbolOverrides,
    ],
  );

  const { hiddenLegendEntries, visibleLegendEntries } = useMemo(() => {
    const hiddenFeatureIds = new Set(hiddenLegendFeatureIds);
    const hiddenGroupKeys = new Set(hiddenLegendGroupKeys);
    const hiddenLegendEntries: LegendEntry[] = [];
    const visibleLegendEntries: LegendEntry[] = [];
    for (const entry of allLegendEntries) {
      // Les masquages par identifiant des anciens projets ne s'appliquent
      // pas aux superpositions automatiques.
      const hidden = hiddenGroupKeys.has(entry.dedupeKey) ||
        (!entry.isAutomaticOverlap && entry.featureIds.length > 0 &&
          entry.featureIds.every((featureId) => hiddenFeatureIds.has(featureId)));
      (hidden ? hiddenLegendEntries : visibleLegendEntries).push(entry);
    }
    return { hiddenLegendEntries, visibleLegendEntries };
  }, [allLegendEntries, hiddenLegendFeatureIds, hiddenLegendGroupKeys]);

  const visibleLegendDisplayItems = useMemo(
    () =>
      createExportLegendDisplayItems(visibleLegendEntries, {
        legendSectionOrder,
        includeEmptySections: true,
      }),
    [visibleLegendEntries, legendSectionOrder],
  );

  const safeLegendTitle = getSafeLegendTitle(legendTitle);
  const hasVisibleLegendEntries = visibleLegendEntries.length > 0;
  const hasVisibleLegendSections = visibleLegendDisplayItems.some(
    (item) => item.type === "section",
  );
  const hasVisibleLegendTitle = safeLegendTitle.length > 0;
  const hasVisibleLegendBody =
    hasVisibleLegendEntries || hasVisibleLegendSections;
  const hasVisibleLegend = hasVisibleLegendBody || hasVisibleLegendTitle;
  const effectiveLegendPosition = hasVisibleLegend ? legendPosition : "map";
  const shouldRenderLegendPanel = hasVisibleLegend;

  const mapLegendContent = useMemo(() => {
    const symbolMetrics = visibleLegendEntries.map((entry) =>
      getExportLegendEntrySymbolMetrics(entry, appearance.symbolSize),
    );
    const symbolVisualHeights = visibleLegendEntries.map((entry, index) =>
      getExportLegendEntrySymbolVisualHeight(
        entry,
        symbolMetrics[index]?.symbolSize ?? appearance.symbolSize,
      ),
    );

    return {
      title: safeLegendTitle,
      entryLabels: visibleLegendEntries.map((entry) => entry.label),
      entrySymbolSizes: symbolMetrics.map((metrics) => metrics.symbolSize),
      entrySymbolBoxWidths: symbolMetrics.map(
        (metrics) => metrics.symbolBoxWidth,
      ),
      sectionLabels: visibleLegendDisplayItems
        .filter(
          (
            item,
          ): item is Extract<ExportLegendDisplayItem, { type: "section" }> =>
            item.type === "section",
        )
        .map((item) => item.label),
      items: visibleLegendDisplayItems.map((item) => {
        if (item.type === "section") {
          return { type: "section" as const, label: item.label };
        }

        const metrics = symbolMetrics[item.entryIndex];

        return {
          type: "entry" as const,
          label: visibleLegendEntries[item.entryIndex]?.label ?? t("Sans nom"),
          symbolSize: metrics?.symbolSize ?? appearance.symbolSize,
          symbolBoxWidth:
            metrics?.symbolBoxWidth ??
            getExportLegendEntrySymbolMetrics(undefined, appearance.symbolSize)
              .symbolBoxWidth,
          symbolVisualHeight:
            symbolVisualHeights[item.entryIndex] ??
            getExportLegendEntrySymbolVisualHeight(
              undefined,
              appearance.symbolSize,
            ),
        };
      }),
    };
  }, [appearance.symbolSize, safeLegendTitle, visibleLegendDisplayItems, visibleLegendEntries, t]);

  const insetMargin = useEditorExportStore((state) => state.insetMargin);
  const scaleInset = openMapElementMenu === "scale" && scaleInsetId
    ? mapInsets.find((inset) => inset.id === scaleInsetId && inset.visible !== false && inset.scaleBarEnabled)
    : undefined;
  const insetScaleUnits = useDromapProductStore((state) => resolveDromapPreferences(state.accountPreferences).scaleUnits);
  const creditsPlacement = useDromapProductStore((state) => resolveDromapPreferences(state.accountPreferences).creditsPlacement);
  const hasVisibleInsets = mapInsets.some((inset) => inset.visible !== false);
  const guestWatermarkMapPosition = useEditorExportStore((state) => state.guestWatermarkMapPosition);
  const setGuestWatermarkMapPosition = useEditorExportStore((state) => state.setGuestWatermarkMapPosition);
  const mainMapPlacement = useEditorExportStore((state) => state.mainMapPlacement);
  const [mainMapDraft, setMainMapDraft] = useState<MainMapPlacement | null>(null);
  const legendPlacement = useEditorExportStore((state) => state.legendPlacement);
  const [legendDraft, setLegendDraft] = useState<MainMapPlacement | null>(null);
  const requiredCreator = sourceAttribution?.kind === "public-map" && !sourceAttribution.allowRemoval
    ? sourceAttribution.creatorName : undefined;
  const credits = useMemo(() => getCompositionCredits(basemapId, features, geoJsonLayers, mapInsets, requiredCreator),
    [basemapId, features, geoJsonLayers, mapInsets, requiredCreator]);
  const layout = useMemo(() => {
    if (!workspaceBounds) {
      return null;
    }

    return createExportLayout({
      insetMargin,
      mainMapPlacement: hasVisibleInsets ? mainMapDraft ?? mainMapPlacement : null,
      legendPlacement: hasVisibleInsets ? legendDraft ?? legendPlacement : null,
      workspaceBounds,
      legendPosition: effectiveLegendPosition,
      legendMapPosition,
      exportFormat,
      legendFeaturesCount: hasVisibleLegendBody
        ? visibleLegendDisplayItems.length
        : 0,
      appearance,
      mapLegendContent: hasVisibleLegend ? mapLegendContent : undefined,
      pageTitle: {
        text: pageTitleText,
        fontSize: mapTitleFontSize,
        alignment: mapTitlePageAlignment,
      },
    });
  }, [
    insetMargin,
    hasVisibleInsets,
    mainMapDraft,
    mainMapPlacement,
    legendPlacement,
    legendDraft,
    workspaceBounds,
    effectiveLegendPosition,
    legendMapPosition,
    exportFormat,
    hasVisibleLegendBody,
    hasVisibleLegend,
    visibleLegendDisplayItems.length,
    appearance,
    mapLegendContent,
    pageTitleText,
    mapTitleFontSize,
    mapTitlePageAlignment,
  ]);

  const mapVisualZoom = useMemo(() => {
    if (!layout || !workspaceBounds) {
      return null;
    }

    return getExportMapVisualZoom(workspaceBounds, layout.mapRect);
  }, [layout, workspaceBounds]);

  const creditsLayout = useMemo(
    () => layout ? getCompositionCreditsLayout(layout, credits, creditsPlacement, hasVisibleInsets) : null,
    [layout, credits, creditsPlacement, hasVisibleInsets],
  );

  const scale = useMemo(() => {
    if (!layout || !creditsLayout) {
      return 1;
    }

    return Math.min(
      1,
      Math.max(1, viewportSize.width - 16) / layout.canvasWidth,
      Math.max(1, viewportSize.height - 16) / creditsLayout.height,
    );
  }, [layout, creditsLayout, viewportSize.height, viewportSize.width]);

  function handleBasemapDetailChange(
    event: ReactChangeEvent<HTMLInputElement>,
  ) {
    const nextZoom = Number(event.currentTarget.value);

    if (!Number.isFinite(nextZoom)) {
      return;
    }

    setWorkspaceBasemapZoom(nextZoom);
  }

  function handleResizePointerDown(
    event: ReactPointerEvent<HTMLButtonElement>,
  ) {
    if (!layout) {
      return;
    }

    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);

    resizeStartRef.current = {
      pointerId: event.pointerId,
      startClientX: event.clientX,
      startClientY: event.clientY,
      startSideWidth: appearance.sideWidth,
      startBottomHeight:
        appearance.bottomHeight === 0
          ? layout.legendRect.height / (layout.legendRenderScale ?? 1)
          : appearance.bottomHeight,
      scale: scale * (layout.legendRenderScale ?? 1),
    };
  }

  function handleResizePointerMove(
    event: ReactPointerEvent<HTMLButtonElement>,
  ) {
    const resizeStart = resizeStartRef.current;

    if (!resizeStart || resizeStart.pointerId !== event.pointerId) {
      return;
    }

    event.preventDefault();

    if (legendPosition === "bottom" || legendPosition === "top") {
      const deltaY =
        (event.clientY - resizeStart.startClientY) / resizeStart.scale;
      const nextHeight = clampExportNumber(
        resizeStart.startBottomHeight + (legendPosition === "top" ? deltaY : -deltaY),
        MIN_LEGEND_BOTTOM_HEIGHT,
        MAX_LEGEND_BOTTOM_HEIGHT,
      );

      setLegendBottomHeight(Math.round(nextHeight));
      return;
    }

    const deltaX =
      (event.clientX - resizeStart.startClientX) / resizeStart.scale;
    const signedDelta = legendPosition === "left" ? -deltaX : deltaX;
    const nextWidth = clampExportNumber(
      resizeStart.startSideWidth + signedDelta,
      MIN_LEGEND_SIDE_WIDTH,
      MAX_LEGEND_SIDE_WIDTH,
    );

    setLegendSideWidth(Math.round(nextWidth));
  }

  function handleResizePointerUp(event: ReactPointerEvent<HTMLButtonElement>) {
    if (resizeStartRef.current?.pointerId === event.pointerId) {
      resizeStartRef.current = null;
    }
  }

  function clearOverlayMove(
    moveRef: LegendOverlayMoveRef,
    setMoving: (moving: boolean) => void,
    pointerId?: number,
  ) {
    const moveStart = moveRef.current;

    if (
      typeof pointerId === "number" &&
      moveStart &&
      moveStart.pointerId !== pointerId
    ) {
      return;
    }

    if (moveStart) {
      try {
        moveStart.target.releasePointerCapture(moveStart.pointerId);
      } catch {
        // La capture peut déjà avoir été libérée par le navigateur.
      }
    }

    moveRef.current = null;
    setMoving(false);
  }

  function shouldIgnoreLegendOverlayMoveTarget(target: EventTarget | null) {
    // Un figuré de légende contient souvent du SVG. SVGElement n'est pas un
    // HTMLElement : avec l'ancien test, cliquer sur le symbole lançait le
    // déplacement de toute la légende au lieu du déplacement de l'entrée.
    if (!(target instanceof Element)) {
      return false;
    }

    return Boolean(
      target.closest(
        '[data-legend-entry-hitbox="true"], button, input, textarea, select, a, [contenteditable="true"]',
      ),
    );
  }

  function beginOverlayMove(
    event: ReactPointerEvent<HTMLElement>,
    moveRef: LegendOverlayMoveRef,
    rect: ExportCanvasRect,
    ignoreLegendElements: boolean,
  ) {
    if (!layout || legendPosition !== "map" || event.button !== 0) {
      return;
    }

    if (
      ignoreLegendElements &&
      shouldIgnoreLegendOverlayMoveTarget(event.target)
    ) {
      return;
    }

    const target = event.currentTarget;
    moveRef.current = {
      pointerId: event.pointerId,
      startClientX: event.clientX,
      startClientY: event.clientY,
      startLegendX: rect.x,
      startLegendY: rect.y,
      scale,
      active: false,
      target,
    };

    try {
      target.setPointerCapture(event.pointerId);
    } catch {
      // La fin du geste reste gérée par pointerup/pointercancel.
    }
  }

  function moveOverlay(
    event: ReactPointerEvent<HTMLElement>,
    moveRef: LegendOverlayMoveRef,
    currentRect: ExportCanvasRect,
    onPositionChange: (position: ExportLegendMapPosition) => void,
    setMoving: (moving: boolean) => void,
    edgeBleed = 0,
  ) {
    const moveStart = moveRef.current;

    if (
      !layout ||
      legendPosition !== "map" ||
      !moveStart ||
      moveStart.pointerId !== event.pointerId
    ) {
      return;
    }

    const rawDistance = Math.hypot(
      event.clientX - moveStart.startClientX,
      event.clientY - moveStart.startClientY,
    );

    if (!moveStart.active && rawDistance < 3) {
      return;
    }

    if (!moveStart.active) {
      moveStart.active = true;
      setMoving(true);

      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
    }

    event.preventDefault();
    event.stopPropagation();

    const deltaX = (event.clientX - moveStart.startClientX) / moveStart.scale;
    const deltaY = (event.clientY - moveStart.startClientY) / moveStart.scale;
    const safeEdgeBleed = Math.max(0, edgeBleed);
    const minX = layout.mapRect.x + MAP_LEGEND_MARGIN - safeEdgeBleed;
    const minY = layout.mapRect.y + MAP_LEGEND_MARGIN - safeEdgeBleed;
    const maxX = Math.max(
      minX,
      layout.mapRect.x +
        layout.mapRect.width -
        currentRect.width -
        MAP_LEGEND_MARGIN +
        safeEdgeBleed,
    );
    const maxY = Math.max(
      minY,
      layout.mapRect.y +
        layout.mapRect.height -
        currentRect.height -
        MAP_LEGEND_MARGIN +
        safeEdgeBleed,
    );
    const nextX = clampExportNumber(
      moveStart.startLegendX + deltaX,
      minX,
      maxX,
    );
    const nextY = clampExportNumber(
      moveStart.startLegendY + deltaY,
      minY,
      maxY,
    );
    const availableX = Math.max(0, maxX - minX);
    const availableY = Math.max(0, maxY - minY);

    onPositionChange({
      x: availableX > 0 ? (nextX - minX) / availableX : 0,
      y: availableY > 0 ? (nextY - minY) / availableY : 0,
    });
  }

  function handleLegendOverlayMovePointerDown(
    event: ReactPointerEvent<HTMLElement>,
  ) {
    if (!layout) return;
    beginOverlayMove(event, legendOverlayMoveStartRef, layout.legendRect, true);
  }

  function handleLegendOverlayMovePointerMove(
    event: ReactPointerEvent<HTMLElement>,
  ) {
    if (!layout) return;
    moveOverlay(
      event,
      legendOverlayMoveStartRef,
      layout.legendRect,
      setLegendMapPosition,
      setIsLegendOverlayMoving,
      appearance.mapBorderEnabled ? 0 : appearance.mapPadding,
    );
  }

  function handleLegendOverlayMovePointerUp(
    event: ReactPointerEvent<HTMLElement>,
  ) {
    clearOverlayMove(
      legendOverlayMoveStartRef,
      setIsLegendOverlayMoving,
      event.pointerId,
    );
  }

  function handleLegendEntryMove(input: {
    groupKey: string;
    targetSection: string;
    beforeGroupKey?: string;
  }) {
    const movedEntry = visibleLegendEntries.find(
      (entry) => entry.dedupeKey === input.groupKey,
    );

    if (!movedEntry) {
      return;
    }

    if (input.beforeGroupKey === input.groupKey) {
      return;
    }

    if (
      !input.beforeGroupKey &&
      movedEntry.section === input.targetSection &&
      visibleLegendEntries[visibleLegendEntries.length - 1]?.dedupeKey ===
        input.groupKey
    ) {
      return;
    }

    // On réordonne la liste complète, y compris les groupes actuellement
    // masqués. Sinon leur clé disparaît de legendGroupOrder et ils perdent
    // leur place lorsqu’ils sont réaffichés.
    const nextEntries = allLegendEntries.filter(
      (entry) => entry.dedupeKey !== input.groupKey,
    );
    const targetIndex = input.beforeGroupKey
      ? nextEntries.findIndex(
          (entry) => entry.dedupeKey === input.beforeGroupKey,
        )
      : -1;

    const insertionIndex = targetIndex === -1 ? nextEntries.length : targetIndex;
    const section = movedEntry.section === input.targetSection ? undefined : input.targetSection;
    if (section === undefined && allLegendEntries[insertionIndex]?.dedupeKey === input.groupKey) return;
    nextEntries.splice(insertionIndex, 0, movedEntry);
    // L’ordre visuel de la légende doit rester totalement indépendant de
    // l’ordre des features sources. Une entrée automatique de superposition
    // réutilise les IDs des zones qui la composent : réordonner ces IDs ici
    // changeait sa couleur calculée, sa clé, son libellé et sa visibilité.
    moveLegendGroup(input.groupKey, section, nextEntries.map((entry) => entry.dedupeKey));
  }

  function handleLegendGroupLabelChange(groupKey: string, label: string) {
    setLegendGroupLabel(groupKey, label);

    if (groupKey.startsWith("custom:")) {
      updateCustomLegendEntry(groupKey.slice("custom:".length), { label });
    }

    const entry = allLegendEntries.find(
      (candidate) => candidate.dedupeKey === groupKey,
    );

    if (!entry) {
      return;
    }

    for (const feature of entry.features) {
      updateFeature(feature.id, {
        ...feature,
        properties: {
          ...feature.properties,
          legendLabel: label,
        },
      });
    }
  }

  function handleLegendEntryHide(entry: LegendEntry) {
    // Chaque entrée est masquée par sa clé de groupe. Ainsi, une zone et la
    // nuance de superposition calculée à partir de cette zone restent deux
    // éléments totalement indépendants dans la légende.
    if (!hiddenLegendGroupKeys.includes(entry.dedupeKey)) {
      toggleLegendGroupVisibility(entry.dedupeKey);
    }
  }

  function handleLegendEntryShow(entry: LegendEntry) {
    if (hiddenLegendGroupKeys.includes(entry.dedupeKey)) {
      toggleLegendGroupVisibility(entry.dedupeKey);
      return;
    }

    // Restauration des anciens projets qui utilisaient encore les IDs de
    // features au lieu d'une clé de groupe dédiée.
    const hiddenFeatureIds = new Set(hiddenLegendFeatureIds);

    for (const featureId of entry.featureIds) {
      if (hiddenFeatureIds.has(featureId)) {
        toggleLegendFeatureVisibility(featureId);
      }
    }
  }

  function requestMapElementDisable(element: "scale-bar" | "north-arrow") {
    setPendingMapElementDisable(element);
  }

  function handleScaleBarEnabledChange(enabled: boolean) {
    if (enabled) {
      setScaleBarEnabled(true);
      return;
    }

    requestMapElementDisable("scale-bar");
  }

  function handleNorthArrowEnabledChange(enabled: boolean) {
    if (enabled) {
      setNorthArrowEnabled(true);
      return;
    }

    requestMapElementDisable("north-arrow");
  }

  function confirmMapElementDisable() {
    setOpenMapElementMenu(null);
    if (pendingMapElementDisable === "scale-bar") {
      setScaleBarEnabled(false);
    } else if (pendingMapElementDisable === "north-arrow") {
      setNorthArrowEnabled(false);
    }

    setPendingMapElementDisable(null);
  }

  const mapElementsSharePosition =
    scaleBarEnabled &&
    northArrowEnabled &&
    !scaleBarMapPosition &&
    !northArrowMapPosition &&
    scaleBarPosition === northArrowPosition;
  const northArrowCollisionOffset =
    mapElementsSharePosition ? 56 * Math.max(scaleBarSize, northArrowSize) : 0;

  const resizeHandleStyle = useMemo<CSSProperties>(() => {
    if (!layout) {
      return {};
    }

    if (legendPosition === "bottom" || legendPosition === "top") {
      return {
        left: layout.legendRect.x,
        top:
          legendPosition === "top"
            ? layout.legendRect.y + layout.legendRect.height + EXPORT_LAYOUT_GAP / 2 - 10
            : layout.legendRect.y - EXPORT_LAYOUT_GAP / 2 - 10,
        width: layout.legendRect.width,
        height: 20,
        cursor: "row-resize",
      };
    }

    const x =
      legendPosition === "right"
        ? layout.legendRect.x - EXPORT_LAYOUT_GAP / 2 - 10
        : layout.legendRect.x +
          layout.legendRect.width +
          EXPORT_LAYOUT_GAP / 2 -
          10;

    return {
      left: x,
      top: layout.mapRect.y,
      width: 20,
      height: layout.mapRect.height,
      cursor: "col-resize",
    };
  }, [layout, legendPosition]);

  const hiddenEntriesCount = hiddenLegendEntries.length;
  const canShowMenus = Boolean(layout && workspaceBounds);
  useViewportPopover(canShowMenus && isMapTitleMenuOpen, titleTriggerRef, titleMenuRef);
  useViewportPopover(canShowMenus && isHiddenListOpen && hiddenEntriesCount > 0, hiddenTriggerRef, hiddenMenuRef);

  if (!layout || !creditsLayout || !workspaceBounds) {
    return (
      <div className="flex h-full min-h-0 items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">
        {t("Aucune zone de travail à prévisualiser.")}
      </div>
    );
  }

  const mapLegendTitleRect = null;
  const watermarkRect = hasVisibleInsets
    ? { x: 0, y: 0, width: layout.canvasWidth, height: layout.canvasHeight }
    : layout.mapRect;

  return (
    <div className="relative flex h-full min-h-0 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white">
      {isAdvancedLegendEditorOpen ? (
        <AdvancedLegendEditor
          entries={allLegendEntries}
          mapVisualZoom={mapVisualZoom}
          fallbackReferenceZoom={workspaceBasemapZoom}
          onClose={closeAdvancedLegendEditor}
          previewScene={{
            width: layout.canvasWidth,
            height: layout.canvasHeight,
            focusRect: createAdvancedLegendFocusRect(
              layout.canvasWidth,
              layout.canvasHeight,
              layout.legendRect,
              mapLegendTitleRect,
            ),
            content: (
              <div
                className="relative overflow-hidden bg-white"
                style={{
                  width: layout.canvasWidth,
                  height: layout.canvasHeight,
                }}
              >
                {layout.pageTitle ? <ExportPageTitlePreview title={layout.pageTitle} color={mapTitleColor} /> : null}
                <div
                  className="absolute overflow-hidden border border-slate-400 bg-slate-100"
                  style={rectToStyle(layout.mapRect)}
                >
                  <div
                    className="absolute inset-0"
                    style={{
                      background:
                        "linear-gradient(135deg, #dbeafe 0%, #f8fafc 42%, #dcfce7 100%)",
                    }}
                  />
                  <div
                    className="absolute inset-0 opacity-25"
                    style={{
                      backgroundImage:
                        "linear-gradient(rgba(15,23,42,0.14) 1px, transparent 1px), linear-gradient(90deg, rgba(15,23,42,0.14) 1px, transparent 1px)",
                      backgroundSize: "64px 64px",
                    }}
                  />
                  <ExportScaleBarPreview
                    enabled={scaleBarEnabled}
                    style={scaleBarStyle}
                    position={scaleBarPosition}
                    mapPosition={scaleBarMapPosition}
                    size={scaleBarSize}
                    workspaceBounds={workspaceBounds}
                    mapRect={layout.mapRect}
                    onMapPositionChange={setScaleBarMapPosition}
                    onOpenSettings={() => undefined}
                  />
                  <ExportNorthArrowPreview
                    enabled={northArrowEnabled}
                    style={northArrowStyle}
                    position={northArrowPosition}
                    mapPosition={northArrowMapPosition}
                    collisionOffset={northArrowCollisionOffset}
                    size={northArrowSize}
                    mapRect={layout.mapRect}
                    onMapPositionChange={setNorthArrowMapPosition}
                    onOpenSettings={() => undefined}
                  />
                  {mapTitlePlacement === "map" ? (
                    <ExportMapTitlePreview
                      title={mapTitle}
                      position={mapTitlePosition}
                      fontSize={mapTitleFontSize}
                      color={mapTitleColor}
                      onPositionChange={setMapTitlePosition}
                    />
                  ) : null}
                  {showCreatorCredit && !requiredCreator && sourceAttribution?.kind === "public-map" && creatorCreditMapPosition ? (
                    <ExportCreatorCreditPreview
                      name={sourceAttribution.creatorName}
                      position={creatorCreditMapPosition}
                      mapRect={layout.mapRect}
                      onPositionChange={(position) => {
                        if (!productProjectId) return;
                        setProjectSourceAttribution(productProjectId, { mapPosition: position });
                      }}
                    />
                  ) : null}
                </div>

                {shouldRenderLegendPanel ? (
                  <ExportLegendPreview
                    title={legendTitle}
                    entries={visibleLegendEntries}
                    displayItems={visibleLegendDisplayItems}
                    rect={layout.legendRect}
                    renderScale={layout.legendRenderScale}
                    legendPosition={legendPosition}
                    appearance={appearance}
                    hiddenLegendFeatureIds={hiddenLegendFeatureIds}
                    showAlwaysVisibleHideControls
                    onTitleChange={setLegendTitle}
                    onTitleRemove={() => setLegendTitle("")}
                    onRenameSection={renameLegendSection}
                    onEntryLabelChange={handleLegendGroupLabelChange}
                    onEntryHide={handleLegendEntryHide}
                    onEntryMove={handleLegendEntryMove}
                    onRemoveSection={removeLegendSection}
                  />
                ) : null}
              </div>
            ),
          }}
        />
      ) : null}

      <div
        className="relative z-[1750] flex shrink-0 flex-wrap items-center gap-x-1.5 gap-y-1.5 border-b border-slate-200 bg-white px-2 py-1.5"
        onClick={(event) => event.stopPropagation()}
      >
        <ExportInsetControls selectedId={selectedInsetId} onSelect={setSelectedInsetId} mainBounds={workspaceBounds} />
        <InsetMarginControl />
        <div className="relative shrink-0">
          <button
            ref={titleTriggerRef}
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              setIsMapTitleMenuOpen((current) => !current);
              if (!mapTitle.trim()) setMapTitle(t("Titre de la carte"));
            }}
            className={[
              "rounded-xl border px-3 py-2 text-xs font-bold transition",
              mapTitle.trim()
                ? "border-teal-300 bg-teal-50 text-teal-800 hover:bg-teal-100"
                : "border-slate-300 bg-white text-slate-800 hover:bg-slate-50",
            ].join(" ")}
            title={t("Ajouter ou modifier un titre directement sur la carte")}
          >
            {t("Titre de la carte")}
          </button>

          {isMapTitleMenuOpen ? (
            <div
              ref={titleMenuRef}
              className="dromap-window fixed z-[4000] w-80 overflow-auto overscroll-contain border border-slate-300 bg-white p-4 text-slate-950"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-sm font-black text-slate-950">{t("Titre de la carte")}</h3>
                <button
                  type="button"
                  onClick={() => setIsMapTitleMenuOpen(false)}
                  className="rounded-lg px-2 py-1 text-xs font-semibold text-slate-500 hover:bg-slate-100"
                >
                  {t("Fermer")}
                </button>
              </div>

              <label htmlFor="export-map-title" className="mt-3 block text-xs font-semibold text-slate-700">
                {t("Texte")}
              </label>
              <textarea
                id="export-map-title"
                value={mapTitle}
                onChange={(event) => setMapTitle(event.currentTarget.value)}
                rows={2}
                maxLength={240}
                className="mt-1 w-full resize-none rounded-xl border border-slate-400 bg-white px-3 py-2 text-sm font-semibold text-slate-950 placeholder:text-slate-400 outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-100"
                placeholder={t("Titre de la carte")}
              />

              <SegmentedRadioGroup
                className="mt-3 text-xs"
                label={t("Emplacement")}
                options={MAP_TITLE_PLACEMENT_OPTIONS.map((option) => ({ ...option, label: t(option.label) }))}
                value={mapTitlePlacement}
                onChange={setMapTitlePlacement}
              />
              {mapTitlePlacement === "page" ? (
                <SegmentedRadioGroup
                  className="mt-2 text-xs"
                  label={t("Centrer par rapport à")}
                  options={PAGE_TITLE_ALIGNMENT_OPTIONS.map((option) => ({ ...option, label: t(option.label) }))}
                  value={mapTitlePageAlignment}
                  onChange={setMapTitlePageAlignment}
                />
              ) : null}

              <div className="mt-3 grid grid-cols-[1fr_92px] gap-3">
                <label className="text-xs font-semibold text-slate-700">
                  {t("Taille")}
                  <input
                    type="range"
                    min={12}
                    max={120}
                    step={1}
                    value={mapTitleFontSize}
                    onChange={(event) => setMapTitleFontSize(Number(event.currentTarget.value))}
                    className="mt-2 w-full accent-teal-600"
                  />
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  {t("Valeur")}
                  <input
                    type="number"
                    min={12}
                    max={120}
                    value={mapTitleFontSize}
                    onChange={(event) => setMapTitleFontSize(Number(event.currentTarget.value))}
                    className="mt-1 w-full rounded-xl border border-slate-400 bg-white px-2 py-2 text-sm font-semibold text-slate-950"
                  />
                </label>
              </div>

              <label htmlFor="export-map-title-color" className="mt-3 block text-xs font-semibold text-slate-700">
                {t("Couleur")}
              </label>
              <div className="mt-1 flex items-center gap-2">
                <input
                  id="export-map-title-color"
                  type="color"
                  value={/^#[0-9a-fA-F]{6}$/.test(mapTitleColor) ? mapTitleColor : "#0f172a"}
                  onChange={(event) => setMapTitleColor(event.currentTarget.value)}
                  className="h-10 w-12 rounded-lg border border-slate-300 bg-white p-1"
                />
                <input
                  value={mapTitleColor}
                  onChange={(event) => setMapTitleColor(event.currentTarget.value)}
                  className="min-w-0 flex-1 rounded-xl border border-slate-400 bg-white px-3 py-2 text-sm font-semibold text-slate-950"
                  aria-label={t("Couleur hexadécimale du titre")}
                />
              </div>

              {mapTitlePlacement === "map" ? (
                <p className="mt-3 text-xs font-medium leading-5 text-slate-700">
                  {t("Glisse le titre directement dans l’aperçu pour le déplacer.")}
                </p>
              ) : null}

              <div className="mt-3 flex justify-between gap-2">
                {mapTitlePlacement === "map" ? (
                  <button
                    type="button"
                    onClick={() => setMapTitlePosition({ x: 0.5, y: 0.08 })}
                    className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    {t("Recentrer en haut")}
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => setMapTitle("")}
                  className="rounded-xl border border-red-200 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50"
                >
                  {t("Supprimer")}
                </button>
              </div>
            </div>
          ) : null}
        </div>


        {safeLegendTitle.length === 0 ? (
          <button
            type="button"
            onClick={() => setLegendTitle("Légende")}
            className="rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
            title={t("Ajouter un titre de légende")}
          >
            {t("+ Titre")}
          </button>
        ) : null}

        <button
          type="button"
          onClick={() => addLegendSection(t("Sous-titre"))}
          className="rounded-xl border border-teal-300 bg-teal-50 px-2.5 py-2 text-xs font-semibold text-teal-700 transition hover:bg-teal-100"
          title={t("Ajouter un sous-titre directement dans la légende")}
        >
          {t("+ Sous-titre")}
        </button>

        {hiddenEntriesCount > 0 ? (
          <div className="relative">
            <button
              ref={hiddenTriggerRef}
              type="button"
              onClick={() => setIsHiddenListOpen((isOpen) => !isOpen)}
              className="rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
              title={t("Réafficher des groupes masqués")}
            >
              {t("Masqués ({0})", hiddenEntriesCount)}
            </button>

            {isHiddenListOpen ? (
              <div
                ref={hiddenMenuRef}
                className="dromap-window fixed z-[1900] w-72 overflow-auto overscroll-contain border border-slate-200 bg-white p-2 text-sm"
                onClick={(event) => event.stopPropagation()}
              >
                <div className="mb-2 px-2 text-xs font-semibold uppercase tracking-wide text-slate-400">
                  {t("Éléments masqués")}
                </div>
                <div className="max-h-64 overflow-y-auto">
                  {hiddenLegendEntries.map((entry) => (
                    <div
                      key={entry.dedupeKey}
                      className="flex items-center justify-between gap-2 rounded-lg px-2 py-2 hover:bg-slate-50"
                    >
                      <span className="min-w-0 truncate font-medium text-slate-700">
                        {entry.label || t("Sans nom")}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          handleLegendEntryShow(entry);
                          setIsHiddenListOpen(false);
                        }}
                        className="shrink-0 rounded-lg border border-teal-200 bg-teal-50 px-3 py-1.5 text-xs font-semibold text-teal-700 hover:bg-teal-100"
                      >
                        {t("Réafficher")}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        ) : null}

        <div className="mx-0.5 h-8 w-px bg-slate-200" />

        <MapElementControls
          openMenu={openMapElementMenu === "scale" && scaleInsetId && !scaleInset ? null : openMapElementMenu}
          setOpenMenu={setOpenMapElementMenu}
          scaleAnchorRef={scaleInset ? scaleInsetAnchorRef : scaleMapAnchorRef}
          scaleAnchorPosition={scaleInset ? [
            scaleInset.id, scaleInset.x, scaleInset.y, scaleInset.width, scaleInset.scaleBarPosition,
            scaleInset.scaleBarMapPosition?.x, scaleInset.scaleBarMapPosition?.y,
          ].join(":") : undefined}
          northAnchorRef={northMapAnchorRef}
          showScaleRestore={!scaleBarEnabled && !scaleInset}
          scaleInsetTitle={scaleInset ? scaleInset.title.trim() || t("Encart") : undefined}
          scaleBarEnabled={scaleInset ? true : scaleBarEnabled}
          scaleBarStyle={scaleInset ? scaleInset.scaleBarStyle ?? "line" : scaleBarStyle}
          scaleBarPosition={scaleInset ? scaleInset.scaleBarPosition ?? "bottom-left" : scaleBarPosition}
          scaleBarSize={scaleInset ? scaleInset.scaleBarSize ?? 1 : scaleBarSize}
          northArrowEnabled={northArrowEnabled}
          northArrowStyle={northArrowStyle}
          northArrowPosition={northArrowPosition}
          northArrowSize={northArrowSize}
          onScaleEnabledChange={scaleInset ? (enabled) => {
            updateInset(scaleInset.id, { scaleBarEnabled: enabled });
            setOpenMapElementMenu(null);
          } : handleScaleBarEnabledChange}
          onScaleStyleChange={scaleInset ? (style) => updateInset(scaleInset.id, { scaleBarStyle: style }) : setScaleBarStyle}
          onScalePositionChange={scaleInset ? (position) => updateInset(scaleInset.id, {
            scaleBarPosition: position, scaleBarMapPosition: null,
          }) : setScaleBarPosition}
          onScaleSizeChange={scaleInset ? (size) => updateInset(scaleInset.id, { scaleBarSize: size }) : setScaleBarSize}
          onNorthEnabledChange={handleNorthArrowEnabledChange}
          onNorthStyleChange={setNorthArrowStyle}
          onNorthPositionChange={setNorthArrowPosition}
          onNorthSizeChange={setNorthArrowSize}
        />

        {basemap.kind === "maplibre" ? <BasemapLabelsButton /> : null}

        {canAdjustBasemapDetail ? (
          <div
            className={[
              "ml-auto flex w-[220px] max-w-[26vw] shrink-0 items-center rounded-xl border px-3 py-1",
              canCustomizeBasemapRender
                ? "border-slate-200 bg-slate-50"
                : "cursor-pointer border-amber-300 bg-amber-50",
            ].join(" ")}
            onClick={(event) => {
              event.stopPropagation();
              if (!canCustomizeBasemapRender) {
                requestRestriction(BASEMAP_RENDER_RESTRICTION);
              }
            }}
          >
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2 text-xs font-semibold text-slate-700">
                <span className="inline-flex items-center gap-1">{!canCustomizeBasemapRender ? <span aria-hidden="true">🔒</span> : null} {t("Détail du fond")}</span>
                <span className="tabular-nums text-slate-500">
                  z{formatBasemapDetailZoom(basemapDetailZoomValue)} ·{" "}
                  {formatBasemapDetailDelta(
                    basemapDetailZoomValue,
                    baseBasemapDetailZoom,
                  )}
                </span>
              </div>
              <input
                type="range"
                min={minPreviewBasemapDetailZoom}
                max={maxPreviewBasemapDetailZoom}
                step={PREVIEW_BASEMAP_DETAIL_STEP}
                value={basemapDetailZoomValue}
                onChange={canCustomizeBasemapRender ? handleBasemapDetailChange : undefined}
                disabled={!canCustomizeBasemapRender}
                className="mt-0.5 w-full accent-teal-600 disabled:cursor-not-allowed disabled:opacity-45"
                title={t("Change la quantité de détails du fond vectoriel sans modifier la zone de travail")}
              />
            </div>
          </div>
        ) : (
          <div className="ml-auto" />
        )}
      </div>

      <div ref={viewportRef} className="relative min-h-0 flex-1 overflow-hidden">
        <div
          className="h-full min-h-0 overflow-auto bg-slate-200 p-2"
        >
          <div
            className="relative mx-auto"
            style={{
              width: layout.canvasWidth * scale,
              height: creditsLayout.height * scale,
              minWidth: layout.canvasWidth * scale,
              minHeight: creditsLayout.height * scale,
            }}
          >
            <div
              id={EXPORT_CAPTURE_ELEMENT_ID}
              className="absolute left-0 top-0 overflow-hidden bg-white shadow-lg ring-1 ring-slate-300"
              style={{
                width: layout.canvasWidth,
                height: creditsLayout.height,
                transform: `scale(${scale})`,
                transformOrigin: "top left",
              }}
            >
              {layout.pageTitle ? <ExportPageTitlePreview title={layout.pageTitle} color={mapTitleColor} /> : null}
              <div
                className={`absolute overflow-hidden bg-slate-100 ${insetMargin > 0 ? "ring-1 ring-inset ring-slate-400" : ""}`}
                style={rectToStyle(layout.mapRect)}
              >
                <ExportLeafletPreview features={features} mapRef={previewMapRef} symbolScale={layout.mapRenderScale} hideAttribution />
                {mapTitlePlacement === "map" ? (
                  <ExportMapTitlePreview
                    title={mapTitle}
                    position={mapTitlePosition}
                    fontSize={mapTitleFontSize}
                    color={mapTitleColor}
                    onPositionChange={setMapTitlePosition}
                  />
                ) : null}
                {showCreatorCredit && !requiredCreator && sourceAttribution?.kind === "public-map" && creatorCreditMapPosition ? (
                  <ExportCreatorCreditPreview
                    name={sourceAttribution.creatorName}
                    position={creatorCreditMapPosition}
                    mapRect={layout.mapRect}
                    onPositionChange={(position) => {
                      if (!productProjectId) return;
                      setProjectSourceAttribution(productProjectId, { mapPosition: position });
                    }}
                  />
                ) : null}

              </div>

              {hasVisibleInsets ? (
                <ExportMainMapFrame rect={layout.mapRect} page={{ width: layout.canvasWidth, height: layout.canvasHeight, reference: layout.insetReference }}
                  scale={scale} onDraft={setMainMapDraft} />
              ) : null}
              <div className="pointer-events-none absolute z-[900]" style={rectToStyle(layout.mapRect)}>
                <ExportScaleBarPreview
                  enabled={scaleBarEnabled}
                  style={scaleBarStyle}
                  position={scaleBarPosition}
                  mapPosition={scaleBarMapPosition}
                  size={scaleBarSize}
                  workspaceBounds={workspaceBounds}
                  mapRect={layout.mapRect}
                  page={{ width: layout.canvasWidth, height: layout.canvasHeight }}
                  allowPage={hasVisibleInsets}
                  onMapPositionChange={setScaleBarMapPosition}
                  settingsAnchorRef={scaleMapAnchorRef}
                  settingsOpen={openMapElementMenu === "scale" && !scaleInsetId}
                  onOpenSettings={() => {
                    setScaleInsetId(null);
                    setOpenMapElementMenu(openMapElementMenu === "scale" && !scaleInsetId ? null : "scale");
                  }}
                />
                <ExportNorthArrowPreview
                  enabled={northArrowEnabled}
                  style={northArrowStyle}
                  position={northArrowPosition}
                  mapPosition={northArrowMapPosition}
                  collisionOffset={northArrowCollisionOffset}
                  size={northArrowSize}
                  mapRect={layout.mapRect}
                  page={{ width: layout.canvasWidth, height: layout.canvasHeight }}
                  allowPage={hasVisibleInsets}
                  onMapPositionChange={setNorthArrowMapPosition}
                  settingsAnchorRef={northMapAnchorRef}
                  settingsOpen={openMapElementMenu === "north"}
                  onOpenSettings={() => setOpenMapElementMenu((current) => current === "north" ? null : "north")}
                />
              </div>

              <CompositionCredits width={layout.canvasWidth} layout={creditsLayout} credits={credits} />
              {showDromapGuestWatermark ? (
                <div className="pointer-events-none absolute z-[1301]" style={rectToStyle(watermarkRect)}>
                  <ExportGuestWatermarkPreview
                    position={guestWatermarkMapPosition}
                    mapRect={watermarkRect}
                    onPositionChange={setGuestWatermarkMapPosition}
                    onEdit={onGuestWatermarkClick}
                  />
                </div>
              ) : null}

              <ExportInsetFrames
                page={{ width: layout.canvasWidth, height: layout.canvasHeight, reference: layout.insetReference }}
                mainBounds={workspaceBounds}
                mainRect={layout.mapRect}
                scale={scale}
                selectedId={selectedInsetId}
                onSelect={setSelectedInsetId}
                renderScaleBar={(inset, rect) => (
                  <ExportInsetScaleBarPreview inset={inset} width={rect.width} height={rect.height} units={insetScaleUnits}
                    anchorRef={scaleInset?.id === inset.id ? scaleInsetAnchorRef : undefined}
                    settingsOpen={scaleInset?.id === inset.id}
                    onOpenSettings={() => {
                      setSelectedInsetId(inset.id);
                      setScaleInsetId(inset.id);
                      setOpenMapElementMenu(scaleInset?.id === inset.id ? null : "scale");
                    }} />
                )}
              />

              {shouldRenderLegendPanel ? (
                <ExportLegendPreview
                  title={legendTitle}
                  entries={visibleLegendEntries}
                  displayItems={visibleLegendDisplayItems}
                  rect={layout.legendRect}
                  renderScale={layout.legendRenderScale}
                  legendPosition={legendPosition}
                  appearance={appearance}
                  hiddenLegendFeatureIds={hiddenLegendFeatureIds}
                  suspendEntryDrag={isLegendOverlayMoving}
                  onContainerPointerDownCapture={
                    legendPosition === "map"
                      ? handleLegendOverlayMovePointerDown
                      : undefined
                  }
                  onContainerPointerMove={
                    legendPosition === "map"
                      ? handleLegendOverlayMovePointerMove
                      : undefined
                  }
                  onContainerPointerUp={
                    legendPosition === "map"
                      ? handleLegendOverlayMovePointerUp
                      : undefined
                  }
                  onTitleChange={setLegendTitle}
                  onTitleRemove={() => setLegendTitle("")}
                  onRenameSection={renameLegendSection}
                  onEntryLabelChange={handleLegendGroupLabelChange}
                  onEntryHide={handleLegendEntryHide}
                  onEntryMove={handleLegendEntryMove}
                  onRemoveSection={removeLegendSection}
                />
              ) : null}

              {hasVisibleInsets && shouldRenderLegendPanel ? (
                <ExportMainMapFrame target="legendPlacement" rect={layout.legendRect}
                  page={{ width: layout.canvasWidth, height: layout.canvasHeight }}
                  scale={scale} onDraft={setLegendDraft} />
              ) : null}
              {hasVisibleLegend && !hasVisibleInsets && legendPosition !== "map" ? (
                <button
                  type="button"
                  onPointerDown={handleResizePointerDown}
                  onPointerMove={handleResizePointerMove}
                  onPointerUp={handleResizePointerUp}
                  onPointerCancel={handleResizePointerUp}
                  className="absolute z-[1200] rounded-full bg-teal-600/80 outline-none ring-4 ring-white/80 transition hover:bg-teal-500"
                  style={resizeHandleStyle}
                  title={t("Tirer pour redimensionner la légende")}
                >
                  <span className="sr-only">{t("Redimensionner la légende")}</span>
                </button>
              ) : null}
            </div>
          </div>
        </div>
      </div>

      {pendingMapElementDisable ? (
        <div
          className="fixed inset-0 z-[5000] flex items-center justify-center bg-slate-950/35 p-4 backdrop-blur-[1px]"
          onClick={() => setPendingMapElementDisable(null)}
          role="presentation"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="map-element-disable-title"
            className="dromap-dialog-surface w-full max-w-sm border border-slate-200 bg-white p-5"
            onClick={(event) => event.stopPropagation()}
          >
            <h3
              id="map-element-disable-title"
              className="text-base font-semibold text-slate-950"
            >
              {pendingMapElementDisable === "scale-bar"
                ? t("Désactiver l’échelle ?")
                : t("Désactiver la flèche du nord ?")}
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              {t("Cet élément ne sera plus visible dans la prévisualisation ni dans les exports. Tu pourras le réactiver à tout moment.")}
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingMapElementDisable(null)}
                className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                {t("Conserver")}
              </button>
              <button
                type="button"
                onClick={confirmMapElementDisable}
                className="rounded-xl border border-rose-600 bg-rose-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-rose-700"
              >
                {t("Désactiver")}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
});
