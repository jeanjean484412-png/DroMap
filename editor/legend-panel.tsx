"use client";

import { isCurvedLineFeature, getCurvedLegendPath } from "@/lib/dromap/curved-line";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import controlStyles from "./settings-controls.module.css";

import {
  getFeatureLockOverride,
  isFeatureGeometryLocked,
  isFeatureLocked,
  isFreehandLineFeature,
  isTracedLineFeature,
  isFreehandZoneFeature,
  isQuickShapeZoneFeature,
  type DroMapFeature,
  type DroMapFeatureMapLabelVisibility,
  type DroMapMarkerSymbol,
  type DroMapZoneHatchingStyle,
  type DroMapZoneShapeKind,
} from "@/lib/dromap/feature";
import {
  DROMAP_DASH_STYLES,
  getFeatureDashGap,
  getFeatureDashLength,
  getFeatureDashStyle,
  MAX_DASH_GAP,
  MAX_DASH_LENGTH,
  MIN_DASH_GAP,
  MIN_DASH_LENGTH,
  getFeatureMarkerSize,
  getFeatureMarkerSizeLimits,
  MAX_CUSTOM_MARKER_SIZE,
  MIN_CUSTOM_MARKER_SIZE,
  type DroMapDashStyle,
} from "./feature-style";
import {
  DROMAP_MARKER_SYMBOL_CATEGORIES,
  markerSymbolNeedsCatalog,
  getBuiltinMarkerCategoryId,
  getFeatureMarkerSymbol,
  getMarkerSymbolHtml,
  getMarkerSymbolLabel,
  markerSymbolSupportsFill,
  markerSymbolSupportsStrokeWeight,
  type DroMapMarkerSymbolCategoryId,
} from "./marker-symbol";
import { MARKER_LIBRARY_PAGE_SIZE } from "./marker-symbol-data";
import { NatoCataloguePicker } from "./nato-catalogue-picker";
import { useMarkerSymbolCatalog } from "./use-marker-symbol-catalog";
import { DEFAULT_NATO_SYMBOL_STROKE_WIDTH, getLibraryMarkerColor, getNatoPlacementStyle, isNatoLibrarySymbol, isNatoMissionSymbol, MIN_NATO_SYMBOL_STROKE_WIDTH, supportsNatoEchelon } from "@/lib/dromap/nato-marker-style";
import { NatoBoundaryEchelon, NatoFillOpacity, NatoMarkerOptions, NatoMissionAffiliation } from "./nato-marker-options";
import { boundaryPathsToSvg, featureHasArrowEnd, featureHasArrowStart, getNatoBoundaryStrokes } from "./line-arrow";
import {
  getTextBackgroundColor,
  getTextBackgroundEnabled,
  getTextBackgroundOpacity,
  getTextBorderColor,
  getTextBorderEnabled,
  getTextBorderWidth,
  getTextFeatureBold,
  getTextFeatureItalic,
  getTextOutlineEnabled,
  getTextOutlineWidth,
  MAX_TEXT_BORDER_WIDTH,
  MIN_TEXT_BORDER_WIDTH,
  MAX_TEXT_OUTLINE_WIDTH,
  MIN_TEXT_OUTLINE_WIDTH,
} from "./text-rendering";
import { getLegendDedupeKey } from "./legend-entry";
import { getDromapBasemapConfig } from "@/lib/dromap/basemap";
import { useEditorBasemapStore } from "@/stores/editor-basemap";
import { useEditorFeaturesStore } from "@/stores/editor-features";
import { useEditorLayerCommandsStore } from "@/stores/editor-layer-commands";
import {
  getRenderableFeaturesForLayers,
  isFeatureEffectivelyLocked,
  isFeatureLayerLocked,
  type DroMapLayer,
  useEditorLayersStore,
} from "@/stores/editor-layers";
import { useEditorExportStore } from "@/stores/editor-export";
import { useEditorSelectionStore } from "@/stores/editor-selection";
import { useEditorToolStore } from "@/stores/editor-tool";
import { useEditorWorkspaceStore } from "@/stores/editor-workspace";
import { useEditorCustomMarkersStore } from "@/stores/editor-custom-markers";
import {
  MAX_FEATURE_MAP_LABEL_SCALE,
  MIN_FEATURE_MAP_LABEL_SCALE,
  MAX_FEATURE_MAP_LABEL_OUTLINE_WIDTH,
  MIN_FEATURE_MAP_LABEL_OUTLINE_WIDTH,
  useEditorMapLabelsStore,
} from "@/stores/editor-map-labels";
import { bringFloatingPanelToFront, getInitialFloatingPanelZIndex } from "./floating-panel-z-index";
import { duplicateSelectedFeature } from "./feature-duplication";
import { ColorPicker } from "./color-picker";
import { CustomMarkerLibrary } from "./custom-marker-library";
import {
  getFeatureMapLabelVisibility,
  getFeatureMapLabelScale,
  shouldShowFeatureMapLabel,
} from "./feature-map-labels";
import {
  DROMAP_ZONE_HATCHING_STYLES,
  MAX_ZONE_DOTS_RADIUS,
  MAX_ZONE_DOTS_SPACING,
  MAX_ZONE_HATCHING_SPACING,
  MAX_ZONE_HATCHING_WEIGHT,
  MIN_ZONE_DOTS_RADIUS,
  MIN_ZONE_DOTS_SPACING,
  MIN_ZONE_HATCHING_SPACING,
  MIN_ZONE_HATCHING_WEIGHT,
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
  getZoneFillEnabled,
  getZoneVisibleFillOpacity,
  getZoneVisibleStrokeOpacity,
} from "./zone-style";
import {
  changeQuickShapeKind,
  DROMAP_QUICK_SHAPES,
  getQuickShapeKind,
  getQuickShapeRotation,
} from "./quick-shape";
import {
  createAlignedZoneOutlineSvgParts,
  shouldUseAlignedZoneOutline,
} from "./zone-outline";

type LegendFeature = DroMapFeature;

const MIN_TEXT_FONT_SIZE = 1;
const MAX_TEXT_FONT_SIZE = 72;
const DEFAULT_TEXT_FONT_SIZE = 22;
const TEXT_FONT_SIZE_OPTIONS = [
  1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 14, 16, 18, 20, 22, 24, 28, 32, 36, 42, 48, 56, 64, 72,
] as const;
const MIN_MARKER_STROKE_WIDTH = 3;
const MAX_MARKER_STROKE_WIDTH = 13;
const DEFAULT_MARKER_STROKE_WIDTH = 7;
const OBJECTS_PANEL_PAGE_SIZE = 40;

function normalizeMarkerLibrarySearch(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("fr")
    .trim();
}

function getMarkerCategoryLabel(categoryId: DroMapMarkerSymbolCategoryId) {
  return (
    DROMAP_MARKER_SYMBOL_CATEGORIES.find(
      (category) => category.id === categoryId,
    )?.label ?? categoryId
  );
}

type MarkerVisualPreviewProps = {
  feature: LegendFeature;
  symbol: DroMapMarkerSymbol;
  size?: number;
  library?: boolean;
};

function MarkerVisualPreview({
  feature,
  symbol,
  size = 32,
  library = false,
}: MarkerVisualPreviewProps) {
  const featureStyle = feature.properties?.style;
  const markerCatalog = useMarkerSymbolCatalog(markerSymbolNeedsCatalog(symbol));
  const html = useMemo(
    () => {
      const style = library && symbol.type === "builtin"
        ? { color: getLibraryMarkerColor(symbol.id), markerFilled: true }
        : featureStyle ?? {};
      return getMarkerSymbolHtml(
        {
          properties: {
            style: {
              ...style,
              markerSize: size,
              markerFilled:
                symbol.type === "builtin" &&
                markerSymbolSupportsFill(symbol.id) &&
                style.markerFilled !== false,
            },
            symbol,
          },
        },
        { size, legendArtwork: symbol.type === "builtin" && isNatoMissionSymbol(symbol.id) },
      );
    },
    [size, featureStyle, symbol, markerCatalog, library],
  );

  return (
    <span
      aria-hidden="true"
      className="pointer-events-none inline-flex shrink-0 items-center justify-center leading-none"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

function getFeatureTypeLabel(feature: LegendFeature) {
  const type = feature.properties?.type;
  const geometryType = feature.geometry?.type;

  if (type === "text") return "Texte";
  if (type === "marker" || geometryType === "Point") return "Marqueur";
  if (type === "line" || geometryType === "LineString") {
    return isCurvedLineFeature(feature) ? "Trait courbe" : isTracedLineFeature(feature) ? "Trait suivi" : "Ligne";
  }
  if (type === "zone" || geometryType === "Polygon") {
    if (isQuickShapeZoneFeature(feature)) return "Forme rapide";
    return isFreehandZoneFeature(feature) ? "Zone libre" : "Zone";
  }

  return "Élément";
}

function getFeatureLockStatusLabel(
  feature: LegendFeature,
  layers: DroMapLayer[],
) {
  const layerLocked = isFeatureLayerLocked(feature, layers);
  const objectLocked = isFeatureLocked(feature);

  if (layerLocked && objectLocked) return " · calque + objet verrouillés";
  if (layerLocked) return " · calque verrouillé";
  if (objectLocked) return " · objet verrouillé";

  return "";
}

function getFeatureLockButtonLabel(feature: LegendFeature) {
  return isFeatureLocked(feature) ? "Déverrouiller" : "Verrouiller";
}

function getDefaultFeatureLabel(feature: LegendFeature, index: number) {
  if (feature.properties?.type === "text") {
    return "Texte";
  }

  return `${getFeatureTypeLabel(feature)} ${index + 1}`;
}

function getFeatureLegendLabelFallback(feature: LegendFeature) {
  const type = feature.properties?.type;

  if (type === "text") return "Texte";
  if (type === "marker") return "Marqueur";
  if (type === "line")
    return isTracedLineFeature(feature)
      ? "Trait suivi"
      : isFreehandLineFeature(feature)
        ? "Ligne libre"
        : "Ligne";
  if (type === "zone") {
    if (isQuickShapeZoneFeature(feature)) return "Forme";
    return isFreehandZoneFeature(feature) ? "Zone libre" : "Zone";
  }

  return "Objet";
}

function getFeatureLegendLabelValue(feature: LegendFeature) {
  return feature.properties?.legendLabel ?? "";
}

function getFeatureColor(feature: LegendFeature) {
  return (
    feature.properties?.style?.color ||
    feature.properties?.style?.fillColor ||
    "#e63946"
  );
}

function getFeatureFillColor(feature: LegendFeature) {
  return (
    feature.properties?.style?.fillColor ||
    feature.properties?.style?.color ||
    "#e63946"
  );
}

function getFeatureOpacity(feature: LegendFeature) {
  if (isZone(feature)) {
    return getZoneVisibleStrokeOpacity(feature);
  }

  return feature.properties?.style?.opacity ?? 1;
}

function getFeatureFillOpacity(feature: LegendFeature) {
  if (isZone(feature)) {
    return getZoneVisibleFillOpacity(feature);
  }

  return feature.properties?.style?.fillOpacity ?? 0.3;
}

function getFeatureWeight(feature: LegendFeature) {
  return feature.properties?.style?.weight ?? 3;
}

function getMarkerStrokeWeight(feature: LegendFeature) {
  const rawValue = Number(feature.properties?.style?.weight);
  const nato = isNatoLibrarySymbol(getFeatureMarkerSymbol(feature).id);

  if (!Number.isFinite(rawValue)) {
    return nato ? DEFAULT_NATO_SYMBOL_STROKE_WIDTH : DEFAULT_MARKER_STROKE_WIDTH;
  }

  return clamp(rawValue, nato ? MIN_NATO_SYMBOL_STROKE_WIDTH : MIN_MARKER_STROKE_WIDTH, MAX_MARKER_STROKE_WIDTH);
}

function markerFeatureSupportsStrokeWeight(feature: LegendFeature) {
  const symbol = getFeatureMarkerSymbol(feature);

  return symbol.type === "builtin" && markerSymbolSupportsStrokeWeight(symbol.id) &&
    (supportsNatoEchelon(symbol.id) || !getMarkerFilled(feature));
}

function markerFeatureSupportsFill(feature: LegendFeature) {
  const symbol = getFeatureMarkerSymbol(feature);

  return symbol.type === "builtin" && markerSymbolSupportsFill(symbol.id);
}

function isImportedMarker(feature: LegendFeature) {
  return isMarker(feature) && getFeatureMarkerSymbol(feature).type === "custom-image";
}

function getMarkerFilled(feature: LegendFeature) {
  return markerFeatureSupportsFill(feature) && feature.properties?.style?.markerFilled === true;
}

function getFeatureFontSize(feature: LegendFeature) {
  const rawValue = Number(feature.properties?.style?.fontSize);

  if (!Number.isFinite(rawValue)) {
    return DEFAULT_TEXT_FONT_SIZE;
  }

  return clamp(rawValue, MIN_TEXT_FONT_SIZE, MAX_TEXT_FONT_SIZE);
}

function getQuickShapeRotationLabel(feature: LegendFeature) {
  return `${getQuickShapeRotation(feature)}°`;
}

function isText(feature: LegendFeature) {
  return feature.properties?.type === "text";
}

function isMarker(feature: LegendFeature) {
  return (
    feature.properties?.type === "marker" ||
    (feature.geometry?.type === "Point" && !isText(feature))
  );
}

function isLine(feature: LegendFeature) {
  return (
    feature.properties?.type === "line" ||
    feature.geometry?.type === "LineString"
  );
}

function isZone(feature: LegendFeature) {
  return (
    feature.properties?.type === "zone" || feature.geometry?.type === "Polygon"
  );
}

function LegendSymbol({ feature }: { feature: LegendFeature }) {
  const color = getFeatureColor(feature);
  const fillColor = getFeatureFillColor(feature);

  if (isText(feature)) {
    return (
      <span
        className="inline-flex h-5 w-5 items-center justify-center rounded border border-slate-300 bg-white text-xs font-bold"
        style={{
          color,
          opacity: getFeatureOpacity(feature),
        }}
        aria-hidden="true"
      >
        T
      </span>
    );
  }

  if (isMarker(feature)) {
    const displaySize = Math.max(
      10,
      Math.min(getFeatureMarkerSize(feature), 22),
    );

    return (
      <span
        className="inline-block leading-none"
        aria-hidden="true"
        dangerouslySetInnerHTML={{
          __html: getMarkerSymbolHtml(feature, { size: displaySize, legendArtwork: isNatoMissionSymbol(getFeatureMarkerSymbol(feature).id) }),
        }}
      />
    );
  }

  if (isLine(feature)) {
    const symbolWeight = Math.max(2, Math.min(getFeatureWeight(feature), 6));
    const hasArrowStart = featureHasArrowStart(feature);
    const hasArrowEnd = featureHasArrowEnd(feature);
    const symbolWidth = 42;
    const symbolHeight = 18;
    const centerY = symbolHeight / 2;
    const startX = 1;
    const endX = symbolWidth - 1;
    const echelon = feature.properties.style?.natoBoundaryEchelon;
    if (echelon && echelon !== "none") {
      const strokes = getNatoBoundaryStrokes([{ x: startX + 1, y: centerY }, { x: endX - 1, y: centerY }], echelon, 2);
      return (
        <svg width={symbolWidth} height={symbolHeight} aria-hidden="true"
          fill="none" stroke={color} strokeLinecap="round" opacity={getFeatureOpacity(feature)}>
          {strokes.map(({ paths, weight }) => (
            <path key={weight} d={boundaryPathsToSvg(paths)} strokeWidth={weight} />
          ))}
        </svg>
      );
    }
    const arrowWidth = Math.max(9, symbolWeight * 2.4);
    const arrowHalfHeight = Math.max(5, symbolWeight * 1.6);
    const startArrowBaseX = startX + arrowWidth;
    const endArrowBaseX = endX - arrowWidth;
    const lineStartX = hasArrowStart
      ? startArrowBaseX - Math.max(1, symbolWeight * 0.4)
      : startX;
    const lineEndX = hasArrowEnd
      ? endArrowBaseX + Math.max(1, symbolWeight * 0.4)
      : endX;
    const dashArray =
      getFeatureDashStyle(feature) === "solid"
        ? undefined
        : getFeatureDashStyle(feature) === "dashed"
          ? `${Math.max(8, symbolWeight * 3)} ${Math.max(5, symbolWeight * 1.7)}`
          : `0.001 ${Math.max(6, symbolWeight * 2.2)}`;
    const freehandControlOffset = Math.max(4, symbolHeight * 0.24);
    const freehandPath = `M ${lineStartX} ${centerY} C ${lineStartX + (lineEndX - lineStartX) * 0.24} ${centerY - freehandControlOffset}, ${lineStartX + (lineEndX - lineStartX) * 0.44} ${centerY + freehandControlOffset}, ${lineStartX + (lineEndX - lineStartX) * 0.62} ${centerY} C ${lineStartX + (lineEndX - lineStartX) * 0.76} ${centerY - freehandControlOffset}, ${lineStartX + (lineEndX - lineStartX) * 0.9} ${centerY + freehandControlOffset}, ${lineEndX} ${centerY}`;

    return (
      <svg
        width={symbolWidth}
        height={symbolHeight}
        viewBox={`0 0 ${symbolWidth} ${symbolHeight}`}
        aria-hidden="true"
        focusable="false"
        style={{
          display: "block",
          overflow: "visible",
          opacity: getFeatureOpacity(feature),
        }}
      >
        {isCurvedLineFeature(feature) || isFreehandLineFeature(feature) ? (
          <path
            d={isCurvedLineFeature(feature) ? getCurvedLegendPath(lineStartX, lineEndX, centerY) : freehandPath}
            fill="none"
            stroke={color}
            strokeWidth={symbolWeight}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray={dashArray}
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
            strokeDasharray={dashArray}
          />
        )}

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

  if (isZone(feature)) {
    const hatchStyle = getZoneHatchingStyle(feature);
    const hatchLines = [];
    const hatchSpacing = Math.max(
      4,
      Math.min(getZoneHatchingSpacing(feature), 10),
    );
    const zoneSymbolStrokeWidth = Math.max(1, Math.min(getFeatureWeight(feature), 4));
    const zoneSymbolDashArray =
      getFeatureDashStyle(feature) === "solid"
        ? undefined
        : getFeatureDashStyle(feature) === "dashed"
          ? "4 3"
          : "1 4";
    const alignedOutlineParts = shouldUseAlignedZoneOutline(feature)
      ? createAlignedZoneOutlineSvgParts(
          feature,
          [
            { x: 2, y: 2 },
            { x: 18, y: 2 },
            { x: 18, y: 18 },
            { x: 2, y: 18 },
          ],
          zoneSymbolStrokeWidth,
        )
      : null;

    if (getZoneHatchingEnabled(feature)) {
      for (let offset = -16; offset <= 32; offset += hatchSpacing) {
        if (hatchStyle === "horizontal") {
          hatchLines.push(
            <line key={offset} x1="0" y1={offset} x2="18" y2={offset} />,
          );
        } else if (hatchStyle === "vertical") {
          hatchLines.push(
            <line key={offset} x1={offset} y1="0" x2={offset} y2="18" />,
          );
        } else if (hatchStyle === "diagonal-left") {
          hatchLines.push(
            <line key={offset} x1={offset} y1="0" x2={offset + 18} y2="18" />,
          );
        } else {
          hatchLines.push(
            <line key={offset} x1={offset} y1="18" x2={offset + 18} y2="0" />,
          );
        }
      }
    }

    return (
      <svg
        width="20"
        height="20"
        viewBox="0 0 20 20"
        aria-hidden="true"
        focusable="false"
        className="block"
      >
        <defs>
          <clipPath id={`dromap-zone-object-symbol-${feature.id}`}>
            <rect x="2" y="2" width="16" height="16" rx="1" />
          </clipPath>
        </defs>
        {getZoneVisibleFillOpacity(feature) > 0 ? (
          <rect
            x="2"
            y="2"
            width="16"
            height="16"
            rx="1"
            fill={fillColor}
            fillOpacity={Math.max(0.12, getZoneVisibleFillOpacity(feature))}
          />
        ) : null}
        {hatchLines.length > 0 ? (
          <g
            clipPath={`url(#dromap-zone-object-symbol-${feature.id})`}
            stroke={getZoneHatchingColor(feature)}
            strokeWidth={Math.max(
              1,
              Math.min(getZoneHatchingWeight(feature), 3),
            )}
            strokeLinecap="butt"
          >
            {hatchLines}
          </g>
        ) : null}
        {getZoneStrokeEnabled(feature) &&
        getZoneVisibleStrokeOpacity(feature) > 0 &&
        alignedOutlineParts ? (
          <g
            stroke={color}
            fill={color}
            opacity={getZoneVisibleStrokeOpacity(feature)}
            strokeWidth={zoneSymbolStrokeWidth}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            {alignedOutlineParts.segments.map(([start, end], index) => (
              <line
                key={`dash-${index}-${start.x}-${start.y}`}
                x1={start.x}
                y1={start.y}
                x2={end.x}
                y2={end.y}
              />
            ))}
            {alignedOutlineParts.dots.map((dot, index) => (
              <circle
                key={`dot-${index}-${dot.x}-${dot.y}`}
                cx={dot.x}
                cy={dot.y}
                r={Math.max(1.2, zoneSymbolStrokeWidth / 2)}
                stroke="none"
              />
            ))}
          </g>
        ) : getZoneStrokeEnabled(feature) &&
          getZoneVisibleStrokeOpacity(feature) > 0 ? (
          <rect
            x="2"
            y="2"
            width="16"
            height="16"
            rx="1"
            fill="none"
            stroke={color}
            strokeOpacity={getZoneVisibleStrokeOpacity(feature)}
            strokeWidth={zoneSymbolStrokeWidth}
            strokeDasharray={zoneSymbolDashArray}
          />
        ) : null}
      </svg>
    );
  }

  return (
    <span
      className="inline-block h-3 w-3 rounded-sm border border-black/20"
      style={{ backgroundColor: color }}
      aria-hidden="true"
    />
  );
}

export type LegendPanelMode = "selected" | "all" | "labels";
export type LegendPanelVariant = "floating" | "embedded";

type LegendPanelProps = {
  variant?: LegendPanelVariant;
  mode?: LegendPanelMode;
};

const MAP_LABEL_VISIBILITY_OPTIONS = [
  { value: "inherit", label: "Selon le réglage global" },
  { value: "show", label: "Toujours afficher" },
  { value: "hide", label: "Toujours masquer" },
] as const;

function MapLabelVisibilityControl({
  value,
  visible,
  onChange,
}: {
  value: DroMapFeatureMapLabelVisibility;
  visible: boolean;
  onChange: (value: DroMapFeatureMapLabelVisibility) => void;
}) {
  const groupId = useId();
  const activeIndex = MAP_LABEL_VISIBILITY_OPTIONS.findIndex((option) => option.value === value);

  return (
    <div className="col-span-2 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-2">
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <span id={groupId} className="font-semibold text-emerald-900">
          Étiquette du nom sur la carte
        </span>
        <span className="text-[10px] font-medium text-emerald-700">
          {visible ? "visible" : "masquée"}
        </span>
      </div>
      <div
        role="radiogroup"
        aria-labelledby={groupId}
        className="relative grid grid-cols-3 rounded-full border border-emerald-200 bg-emerald-100/70 p-0.5"
      >
        <div aria-hidden="true" className="pointer-events-none absolute inset-0.5">
          <div
            className="h-full w-1/3 rounded-full border border-emerald-500 bg-white shadow-sm motion-safe:transition-transform motion-safe:duration-200 motion-safe:ease-out"
            style={{ transform: `translateX(${activeIndex * 100}%)` }}
          />
        </div>
        {MAP_LABEL_VISIBILITY_OPTIONS.map((option) => (
          <label key={option.value} className="relative min-w-0 cursor-pointer">
            <input
              type="radio"
              name={groupId}
              value={option.value}
              checked={value === option.value}
              onChange={() => onChange(option.value)}
              className="peer sr-only"
            />
            <span className="grid min-h-9 place-items-center rounded-full px-1.5 py-1 text-center text-[11px] leading-tight text-emerald-900 peer-checked:font-semibold peer-focus-visible:outline-2 peer-focus-visible:-outline-offset-2 peer-focus-visible:outline-teal-700">
              {option.label}
            </span>
          </label>
        ))}
      </div>
    </div>
  );
}

export function LegendPanel({
  variant = "floating",
  mode,
}: LegendPanelProps = {}) {
  const embedded = variant === "embedded";
  const [isOpen, setIsOpen] = useState(false);
  const [panelZIndex, setPanelZIndex] = useState(
    getInitialFloatingPanelZIndex(),
  );
  const [panelMode, setPanelMode] = useState<LegendPanelMode>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [pageIndex, setPageIndex] = useState(0);
  const [editSameMarkerTypeInLayer, setEditSameMarkerTypeInLayer] =
    useState(false);
  const [editSameLineTypeInLayer, setEditSameLineTypeInLayer] = useState(false);
  const [editSameZoneTypeInLayer, setEditSameZoneTypeInLayer] = useState(false);
  const [editSameTextTypeInLayer, setEditSameTextTypeInLayer] = useState(false);
  const [openMarkerLibraryFeatureId, setOpenMarkerLibraryFeatureId] =
    useState<string | null>(null);
  const [markerLibrarySearch, setMarkerLibrarySearch] = useState("");
  const [visibleMarkerLibraryCount, setVisibleMarkerLibraryCount] = useState(MARKER_LIBRARY_PAGE_SIZE);
  const [markerLibraryCategoryId, setMarkerLibraryCategoryId] =
    useState<DroMapMarkerSymbolCategoryId>("basic");
  const effectivePanelMode = mode ?? panelMode;
  const basemapId = useEditorBasemapStore((state) => state.basemapId);
  const showBasemapLabels = useEditorExportStore((state) => state.showBasemapLabels);
  const canPlaceBelowBasemapLabels =
    showBasemapLabels && getDromapBasemapConfig(basemapId).kind === "maplibre";

  const settingsHistory = useRef<{
    control: Element;
    features: DroMapFeature[];
    past: ReturnType<typeof useEditorFeaturesStore.getState>["past"];
  } | null>(null);
  const rawFeatures = useEditorFeaturesStore((state) => state.features) as LegendFeature[];
  useEditorCustomMarkersStore((state) => state.customMarkers);
  const layers = useEditorLayersStore((state) => state.layers);
  const workspaceBounds = useEditorWorkspaceStore(
    (state) => state.workspaceBounds,
  );
  const features = useMemo(
    () =>
      getRenderableFeaturesForLayers(rawFeatures, layers, {
        applyOpacity: false,
        workspaceBounds,
      }) as LegendFeature[],
    [rawFeatures, layers, workspaceBounds],
  );

  const removeFeatureWithHistory = useEditorFeaturesStore(
    (state) => state.removeFeatureWithHistory,
  );
  const reorderFeatureWithHistory = useEditorFeaturesStore(
    (state) => state.reorderFeatureWithHistory,
  );

  const requestDeleteFeatureLayer = useEditorLayerCommandsStore(
    (state) => state.requestDeleteFeatureLayer,
  );

  const selectedFeatureIds = useEditorSelectionStore(
    (state) => state.selectedFeatureIds,
  );
  const multiSelectionEnabled = useEditorSelectionStore(
    (state) => state.multiSelectionEnabled || state.multiSelectionHeld,
  );
  const areaSelectionEnabled = useEditorSelectionStore(
    (state) => state.areaSelectionEnabled,
  );

  const setSelectedFeatureId = useEditorSelectionStore(
    (state) => state.setSelectedFeatureId,
  );
  const toggleFeatureSelection = useEditorSelectionStore(
    (state) => state.toggleFeatureSelection,
  );
  const setSelectedFeatureIds = useEditorSelectionStore(
    (state) => state.setSelectedFeatureIds,
  );
  const setMultiSelectionEnabled = useEditorSelectionStore(
    (state) => state.setMultiSelectionEnabled,
  );
  const setAreaSelectionEnabled = useEditorSelectionStore(
    (state) => state.setAreaSelectionEnabled,
  );
  const resetActiveTool = useEditorToolStore(
    (state) => state.resetActiveTool,
  );

  const clearSelectedFeatureId = useEditorSelectionStore(
    (state) => state.clearSelectedFeatureId,
  );

  const objectsPanelRequest = useEditorSelectionStore(
    (state) => state.objectsPanelRequest,
  );

  const showAllFeatureLabels = useEditorMapLabelsStore(
    (state) => state.showAllFeatureLabels,
  );
  const setShowAllFeatureLabels = useEditorMapLabelsStore(
    (state) => state.setShowAllFeatureLabels,
  );
  const showAllGeoJsonFeatureLabels = useEditorMapLabelsStore(
    (state) => state.showAllGeoJsonFeatureLabels,
  );
  const setShowAllGeoJsonFeatureLabels = useEditorMapLabelsStore(
    (state) => state.setShowAllGeoJsonFeatureLabels,
  );
  const featureMapLabelScale = useEditorMapLabelsStore(
    (state) => state.featureMapLabelScale,
  );
  const setFeatureMapLabelScale = useEditorMapLabelsStore(
    (state) => state.setFeatureMapLabelScale,
  );
  const featureMapLabelOutlineWidth = useEditorMapLabelsStore(
    (state) => state.featureMapLabelOutlineWidth,
  );
  const setFeatureMapLabelOutlineWidth = useEditorMapLabelsStore(
    (state) => state.setFeatureMapLabelOutlineWidth,
  );

  const featuresById = useMemo(
    () => new Map(features.map((feature) => [feature.id, feature])),
    [features],
  );
  const selectedFeatures = selectedFeatureIds.flatMap((featureId) => {
    const feature = featuresById.get(featureId);
    return feature ? [feature] : [];
  });
  const normalizedMarkerLibrarySearch = normalizeMarkerLibrarySearch(
    markerLibrarySearch,
  );
  const markerCatalog = useMarkerSymbolCatalog(openMarkerLibraryFeatureId !== null || rawFeatures.some((feature) =>
    feature.geometry.type === "Point" && markerSymbolNeedsCatalog(getFeatureMarkerSymbol(feature)),
  ));
  const markerLibraryOptions = useMemo(() => {
    if (!openMarkerLibraryFeatureId || !markerCatalog) return [];
    return markerCatalog.MAIN_MARKER_LIBRARY_SYMBOLS.filter((option) => {
      if (!normalizedMarkerLibrarySearch) {
        return option.categoryId === markerLibraryCategoryId;
      }

      const searchableText = normalizeMarkerLibrarySearch(
        [
          option.label,
          getMarkerCategoryLabel(option.categoryId),
          ...option.keywords,
        ].join(" "),
      );

      return searchableText.includes(normalizedMarkerLibrarySearch);
    });
  }, [markerCatalog, markerLibraryCategoryId, normalizedMarkerLibrarySearch, openMarkerLibraryFeatureId]);
  const normalizedSearchQuery = searchQuery.trim().toLocaleLowerCase("fr");
  const filteredFeatures = useMemo(() => {
    if (!normalizedSearchQuery) {
      return features;
    }

    return features.filter((feature) => {
      const searchableText = [
        feature.properties.label,
        feature.properties.legendLabel,
        getFeatureTypeLabel(feature),
      ]
        .filter(Boolean)
        .join(" ")
        .toLocaleLowerCase("fr");

      return searchableText.includes(normalizedSearchQuery);
    });
  }, [features, normalizedSearchQuery]);
  const pageCount = Math.max(
    1,
    Math.ceil(filteredFeatures.length / OBJECTS_PANEL_PAGE_SIZE),
  );
  const safePageIndex = Math.min(pageIndex, pageCount - 1);
  const paginatedFeatures = filteredFeatures.slice(
    safePageIndex * OBJECTS_PANEL_PAGE_SIZE,
    (safePageIndex + 1) * OBJECTS_PANEL_PAGE_SIZE,
  );
  const displayedFeatures =
    effectivePanelMode === "selected"
      ? selectedFeatures
      : effectivePanelMode === "all"
        ? paginatedFeatures
        : [];

  const modifiableSelectedFeatures = selectedFeatures.filter(
    (feature) => !isFeatureEffectivelyLocked(feature, layers),
  );
  const selectedMarkers = modifiableSelectedFeatures.filter((feature) => isMarker(feature) && !isImportedMarker(feature));
  const selectedMarkerSizeLimits = selectedMarkers.reduce(
    (limits, marker) => {
      const markerLimits = getFeatureMarkerSizeLimits(marker);
      return {
        min: Math.max(limits.min, markerLimits.min),
        max: Math.min(limits.max, markerLimits.max),
      };
    },
    { min: MIN_CUSTOM_MARKER_SIZE, max: MAX_CUSTOM_MARKER_SIZE },
  );
  const selectedLines = modifiableSelectedFeatures.filter(isLine);
  const selectedZones = modifiableSelectedFeatures.filter(isZone);
  const selectedTexts = modifiableSelectedFeatures.filter(isText);
  const selectedColorFeatures = modifiableSelectedFeatures.filter((feature) => !isImportedMarker(feature));
  const selectedNonTextFeatures = modifiableSelectedFeatures.filter(
    (feature) => !isText(feature) && !isImportedMarker(feature),
  );

  function previewSelectedFeatures(
    selected: LegendFeature[],
    updater: (currentFeature: DroMapFeature) => DroMapFeature,
  ) {
    updateSelectedFeatures(selected.map((feature) => feature.id), updater);
  }

  function getMarkerTypeKey(feature: LegendFeature) {
    const symbol = getFeatureMarkerSymbol(feature);
    return `${symbol.type}:${symbol.id}`;
  }

  function getLineTypeKey(feature: LegendFeature) {
    if (feature.properties.style?.natoBoundaryEchelon) return "nato-boundary";
    return feature.properties.lineVariant ?? "straight";
  }

  function getZoneTypeKey(feature: LegendFeature) {
    const variant = feature.properties.zoneVariant ?? "polygon";

    if (variant === "shape") {
      return `${variant}:${feature.properties.zoneShapeKind ?? "rectangle"}`;
    }

    return variant;
  }

  function isSameTypeEditingEnabled(feature: LegendFeature) {
    if (isMarker(feature)) return editSameMarkerTypeInLayer;
    if (isLine(feature)) return editSameLineTypeInLayer;
    if (isZone(feature)) return editSameZoneTypeInLayer;
    if (isText(feature)) return editSameTextTypeInLayer;
    return false;
  }

  function getSameTypeKey(feature: LegendFeature) {
    if (isMarker(feature)) return `marker:${getMarkerTypeKey(feature)}`;
    if (isLine(feature)) return `line:${getLineTypeKey(feature)}`;
    if (isZone(feature)) return `zone:${getZoneTypeKey(feature)}`;
    if (isText(feature)) return "text";
    return feature.properties.type;
  }

  function getScopedFeatureIds(feature: LegendFeature) {
    if (!isSameTypeEditingEnabled(feature)) {
      return [feature.id];
    }

    const typeKey = getSameTypeKey(feature);
    const layerId = feature.properties.layerId ?? null;

    return features
      .filter(
        (candidate) =>
          (candidate.properties.layerId ?? null) === layerId &&
          getSameTypeKey(candidate) === typeKey &&
          !isFeatureEffectivelyLocked(candidate, layers),
      )
      .map((candidate) => candidate.id);
  }

  function renderBasemapLabelsPlacementButton(featureIds: string[]) {
    if (!canPlaceBelowBasemapLabels) return null;

    const isBelowBasemapLabels = (id: string) =>
      featuresById.get(id)?.properties.belowBasemapLabels === true;
    const allBelow = featureIds.length > 0 && featureIds.every(isBelowBasemapLabels);
    const isMixed = !allBelow && featureIds.some(isBelowBasemapLabels);
    const nextPlacement = !allBelow;

    return (
      <button
        type="button"
        aria-pressed={isMixed ? "mixed" : allBelow}
        disabled={featureIds.length === 0}
        onClick={() => useEditorFeaturesStore.getState().updateFeaturesWithHistory(featureIds, (currentFeature) => {
          if ((currentFeature.properties.belowBasemapLabels === true) === nextPlacement) {
            return currentFeature;
          }

          return {
            ...currentFeature,
            properties: {
              ...currentFeature.properties,
              belowBasemapLabels: nextPlacement,
            },
          };
        })}
        className="col-span-2 flex items-center justify-between gap-2 rounded-md border border-slate-200 bg-white px-2 py-2 text-left font-semibold text-slate-700 hover:border-emerald-500 aria-pressed:border-emerald-500 aria-pressed:bg-emerald-50 aria-pressed:text-emerald-900 disabled:cursor-not-allowed"
      >
        Sous les écritures du fond
        <span aria-hidden="true" className="text-[10px]">
          {isMixed ? "Mixte" : allBelow ? "Activé" : "Désactivé"}
        </span>
      </button>
    );
  }

  function getStylePatch(
    beforeFeature: DroMapFeature,
    afterFeature: DroMapFeature,
  ) {
    const beforeStyle = beforeFeature.properties.style ?? {};
    const afterStyle = afterFeature.properties.style ?? {};
    const setValues: Record<string, unknown> = {};
    const removedKeys: string[] = [];
    const keys = new Set([
      ...Object.keys(beforeStyle),
      ...Object.keys(afterStyle),
    ]);

    for (const key of keys) {
      const beforeValue = (beforeStyle as Record<string, unknown>)[key];
      const afterHasKey = Object.prototype.hasOwnProperty.call(afterStyle, key);
      const afterValue = (afterStyle as Record<string, unknown>)[key];

      if (Object.is(beforeValue, afterValue) && afterHasKey) {
        continue;
      }

      if (!afterHasKey) {
        removedKeys.push(key);
      } else {
        setValues[key] = afterValue;
      }
    }

    return { setValues, removedKeys };
  }

  function isStyleOnlyChange(
    beforeFeature: DroMapFeature,
    afterFeature: DroMapFeature,
  ) {
    const { style: _beforeStyle, ...beforeProperties } = beforeFeature.properties;
    const { style: _afterStyle, ...afterProperties } = afterFeature.properties;

    return (
      JSON.stringify(beforeFeature.geometry) === JSON.stringify(afterFeature.geometry) &&
      JSON.stringify(beforeProperties) === JSON.stringify(afterProperties) &&
      JSON.stringify(beforeFeature.properties.style ?? {}) !==
        JSON.stringify(afterFeature.properties.style ?? {})
    );
  }

  function applyStylePatch(
    currentFeature: DroMapFeature,
    patch: ReturnType<typeof getStylePatch>,
  ) {
    const nextStyle = {
      ...(currentFeature.properties.style ?? {}),
      ...patch.setValues,
    } as Record<string, unknown>;

    for (const key of patch.removedKeys) {
      delete nextStyle[key];
    }

    return {
      ...currentFeature,
      properties: {
        ...currentFeature.properties,
        style: nextStyle as DroMapFeature["properties"]["style"],
      },
    };
  }

  function updateSettingsForFeatures(
    featureIds: string[],
    updater: (currentFeature: DroMapFeature) => DroMapFeature,
    legendGroupLabel?: { key: string; label: string },
  ) {
    const store = useEditorFeaturesStore.getState();
    const targets = new Set(featureIds);
    const updates = new Map<string, DroMapFeature>();
    for (const feature of store.features) {
      if (!targets.has(feature.id)) continue;
      const next = updater(feature);
      if (next === feature) continue;
      const { layerRenderOrder: _layerRenderOrder, ...properties } = next.properties;
      updates.set(feature.id, { ...next, properties });
    }
    if (updates.size === 0) return;

    const control = document.activeElement;
    const previous = settingsHistory.current;
    const groupInput = control instanceof HTMLInputElement &&
      (control.type === "text" || control.type === "number" || control.type === "range");
    const sameEdit = groupInput && previous?.control === control &&
      previous.features === store.features && previous.past === store.past;
    if (!sameEdit) store.commitFeaturesHistory({ includeParticipants: Boolean(legendGroupLabel) });
    store.updateFeatures([...updates.keys()], (feature) => updates.get(feature.id) ?? feature);
    if (legendGroupLabel) {
      useEditorExportStore.getState().setLegendGroupLabel(legendGroupLabel.key, legendGroupLabel.label);
    }
    const latest = useEditorFeaturesStore.getState();
    settingsHistory.current = groupInput ? {
      control,
      features: latest.features,
      past: latest.past,
    } : null;
  }

  function updateFeatureSettings(
    featureId: string,
    updater: (currentFeature: DroMapFeature) => DroMapFeature,
  ) {
    const sourceFeature = featuresById.get(featureId);
    if (sourceFeature) {
      const nextSourceFeature = updater(sourceFeature);
      const scopedIds = getScopedFeatureIds(sourceFeature);
      if (scopedIds.length > 1 && isStyleOnlyChange(sourceFeature, nextSourceFeature)) {
        const patch = getStylePatch(sourceFeature, nextSourceFeature);
        updateSettingsForFeatures(scopedIds, (feature) => applyStylePatch(feature, patch));
        return;
      }
    }
    updateSettingsForFeatures([featureId], updater);
  }

  function updateFeatureFromControl(featureId: string, feature: DroMapFeature) {
    updateFeatureSettings(featureId, () => feature);
  }

  function updateSelectedFeatures(
    featureIds: string[],
    updater: (currentFeature: DroMapFeature) => DroMapFeature,
  ) {
    if (featureIds.length === 1) updateFeatureSettings(featureIds[0], updater);
    else updateSettingsForFeatures(featureIds, updater);
  }

  function updateScopedStyle(
    feature: LegendFeature,
    updater: (currentFeature: DroMapFeature) => DroMapFeature,
  ) {
    updateSettingsForFeatures(getScopedFeatureIds(feature), updater);
  }

  function replaceBuiltinMarker(feature: LegendFeature, id: string) {
    const symbol = { type: "builtin", id } as const;
    const natoDefaults = getNatoPlacementStyle(id);
    updateScopedStyle(feature, (currentFeature) => ({
      ...currentFeature,
      properties: {
        ...currentFeature.properties,
        symbol,
        style: {
          ...currentFeature.properties.style,
          ...(getFeatureMarkerSymbol(currentFeature).id !== id ? natoDefaults : {}),
          ...(markerSymbolSupportsFill(id) && { markerFilled: true }),
        },
      },
    }));
  }

  function updateFeatureLabelDuringEdit(
    feature: LegendFeature,
    nextLabel: string,
  ) {
    updateFeatureFromControl(feature.id, {
      ...feature,
      properties: {
        ...feature.properties,
        label: nextLabel,
      },
    });
  }

  function updateLegendLabelForVisualGroup(
    sourceFeature: LegendFeature,
    nextLegendLabel: string,
  ) {
    const sourceGroupKey = getLegendDedupeKey(sourceFeature);
    const groupFeatures = features.filter(
      (candidate) => getLegendDedupeKey(candidate) === sourceGroupKey,
    );

    updateSettingsForFeatures(groupFeatures.map((feature) => feature.id), (feature) => ({
      ...feature,
      properties: { ...feature.properties, legendLabel: nextLegendLabel },
    }), { key: sourceGroupKey, label: nextLegendLabel });
  }

  function updateLegendLabelDuringEdit(
    feature: LegendFeature,
    nextLegendLabel: string,
  ) {
    updateLegendLabelForVisualGroup(feature, nextLegendLabel);
  }

  function toggleFeatureLocked(feature: LegendFeature) {
    useEditorFeaturesStore.getState().updateFeatureWithHistory(feature.id, (currentFeature) => {
      const currentLockOverride = getFeatureLockOverride(currentFeature);
      const currentObjectLocked =
        currentFeature.properties?.locked === true || currentLockOverride === "locked";
      const nextObjectLocked = !currentObjectLocked;
      const { lockOverride: _lockOverride, ...nextProperties } = currentFeature.properties;

      return {
        ...currentFeature,
        properties: {
          ...nextProperties,
          locked: nextObjectLocked,
          ...(nextObjectLocked ? { lockOverride: "locked" as const } : {}),
        },
      };
    });
  }

  function duplicateFeatureFromObjectsPanel(feature: LegendFeature) {
    if (
      isFeatureEffectivelyLocked(feature, layers) ||
      isFeatureGeometryLocked(feature)
    ) {
      return;
    }

    setSelectedFeatureId(feature.id);
    duplicateSelectedFeature();
  }

  function deleteFeatureFromObjectsPanel(feature: LegendFeature) {
    if (isFeatureEffectivelyLocked(feature, layers)) {
      return;
    }

    requestDeleteFeatureLayer(feature.id);
    removeFeatureWithHistory(feature.id);

    if (selectedFeatureIds.includes(feature.id)) {
      setSelectedFeatureIds(
        selectedFeatureIds.filter((featureId) => featureId !== feature.id),
      );
    }
  }

  useEffect(() => {
    if (!objectsPanelRequest) {
      return;
    }

    setPanelZIndex(bringFloatingPanelToFront());
    setPanelMode("selected");
    setIsOpen(true);
  }, [objectsPanelRequest]);

  useEffect(() => {
    if (selectedFeatureIds.length === 0) {
      return;
    }

    // Petit delai pour laisser un double-clic se terminer avant que le panneau
    // n'apparaisse eventuellement sous le pointeur. L'ouverture reste
    // automatique et la fiche legere ne rend qu'un seul objet.
    const timeoutId = window.setTimeout(() => {
      setPanelZIndex(bringFloatingPanelToFront());
      if (!multiSelectionEnabled) {
        setPanelMode("selected");
      }
      setIsOpen(true);
    }, 180);

    return () => window.clearTimeout(timeoutId);
  }, [multiSelectionEnabled, selectedFeatureIds]);

  useEffect(() => {
    if (
      openMarkerLibraryFeatureId &&
      !featuresById.has(openMarkerLibraryFeatureId)
    ) {
      setOpenMarkerLibraryFeatureId(null);
    }
  }, [featuresById, openMarkerLibraryFeatureId]);

  useEffect(() => {
    if (pageIndex > pageCount - 1) {
      setPageIndex(Math.max(0, pageCount - 1));
    }
  }, [pageCount, pageIndex]);

  useEffect(() => {
    setPageIndex(0);
  }, [searchQuery]);

  if (!embedded && !isOpen) {
    return (
      <button
        type="button"
        onClick={() => {
          setPanelZIndex(bringFloatingPanelToFront());
          setPanelMode("all");
          setIsOpen(true);
        }}
        className="absolute bottom-4 right-4 z-[1000] rounded-xl border border-black/10 bg-white/95 px-4 py-2 text-sm font-medium text-slate-800 shadow-lg backdrop-blur transition hover:bg-slate-50"
      >
        Objets
        <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
          {features.length}
        </span>
      </button>
    );
  }

  return (
    <aside
      className={
        embedded
          ? "flex h-full min-h-0 w-full flex-col overflow-hidden bg-white text-sm"
          : "absolute bottom-4 right-4 top-[8.75rem] flex w-96 flex-col overflow-hidden rounded-xl border border-black/10 bg-white/95 text-sm shadow-lg backdrop-blur"
      }
      style={embedded ? undefined : { zIndex: panelZIndex }}
      onPointerDownCapture={() => { settingsHistory.current = null; }}
      onBlurCapture={() => { settingsHistory.current = null; }}
      onMouseDown={(event) => {
        event.stopPropagation();
        if (!embedded) {
          setPanelZIndex(bringFloatingPanelToFront());
        }
      }}
      onClick={(event) => event.stopPropagation()}
      onDoubleClick={(event) => event.stopPropagation()}
      onFocusCapture={() => {
        if (!embedded) {
          setPanelZIndex(bringFloatingPanelToFront());
        }
      }}
    >
      {!embedded ? (
        <>
          <div className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
            <div className="flex items-center gap-2">
              <h2 className="font-semibold text-slate-900">Objets</h2>
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
                {features.length}
              </span>
            </div>

            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="rounded-md px-2 py-1 text-xs text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
            >
              Replier
            </button>
          </div>

          <div className="shrink-0 border-b border-slate-100 px-4 py-3">
            <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => setPanelMode("selected")}
            className={[
              "rounded-lg border px-2 py-2 text-[11px] font-bold transition",
              effectivePanelMode === "selected"
                ? "border-blue-500 bg-blue-600 text-white"
                : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50",
            ].join(" ")}
          >
            Sélection ({selectedFeatures.length})
          </button>
          <button
            type="button"
            onClick={() => setPanelMode("all")}
            className={[
              "rounded-lg border px-2 py-2 text-[11px] font-bold transition",
              effectivePanelMode === "all"
                ? "border-blue-500 bg-blue-600 text-white"
                : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50",
            ].join(" ")}
          >
            Tous les objets
          </button>
          <button
            type="button"
            onClick={() => setPanelMode("labels")}
            className={[
              "rounded-lg border px-2 py-2 text-[11px] font-bold transition",
              effectivePanelMode === "labels"
                ? "border-emerald-500 bg-emerald-600 text-white"
                : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50",
            ].join(" ")}
          >
            Étiquettes
          </button>
            </div>
          </div>
        </>
      ) : null}

      <div className={`${controlStyles.settings} min-h-0 flex-1 overflow-y-auto p-4`}>
        {effectivePanelMode === "labels" ? (
          <section className="space-y-3">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3">
              <h3 className="text-sm font-extrabold text-emerald-950">
                Réglages des étiquettes
              </h3>
            </div>

            <label className="flex items-center justify-between gap-3 rounded-lg border border-teal-200 bg-teal-50 px-3 py-3 text-xs font-semibold text-teal-950">
              <span>Afficher toutes les étiquettes</span>
              <input
                type="checkbox"
                checked={showAllFeatureLabels}
                onChange={(event) =>
                  setShowAllFeatureLabels(event.target.checked)
                }
                className="h-4 w-4 cursor-pointer accent-teal-600"
              />
            </label>

            <label className="flex items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-3 text-xs font-semibold text-emerald-900">
              <span>Afficher toutes les étiquettes GeoJSON</span>
              <input
                type="checkbox"
                checked={showAllGeoJsonFeatureLabels}
                onChange={(event) =>
                  setShowAllGeoJsonFeatureLabels(event.target.checked)
                }
                disabled={showAllFeatureLabels}
                className="h-4 w-4 cursor-pointer accent-emerald-600 disabled:cursor-not-allowed disabled:opacity-50"
              />
            </label>

            <label className="block rounded-lg border border-sky-200 bg-sky-50 px-3 py-3 text-xs text-sky-950">
              <div className="mb-2 flex items-center justify-between gap-3">
                <span className="font-semibold">Taille de toutes les étiquettes</span>
                <span className="tabular-nums font-bold">
                  {Math.round(featureMapLabelScale * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={MIN_FEATURE_MAP_LABEL_SCALE}
                max={MAX_FEATURE_MAP_LABEL_SCALE}
                step="0.05"
                value={featureMapLabelScale}
                onChange={(event) =>
                  setFeatureMapLabelScale(Number(event.target.value))
                }
                className="w-full"
              />
            </label>

            <label className="block rounded-lg border border-slate-200 bg-white px-3 py-3 text-xs text-slate-800">
              <div className="mb-2 flex items-center justify-between gap-3">
                <span className="font-semibold">Contour blanc des étiquettes</span>
                <span className="tabular-nums font-bold">
                  {featureMapLabelOutlineWidth === 0
                    ? "Aucun"
                    : `${featureMapLabelOutlineWidth}px`}
                </span>
              </div>
              <input
                type="range"
                min={MIN_FEATURE_MAP_LABEL_OUTLINE_WIDTH}
                max={MAX_FEATURE_MAP_LABEL_OUTLINE_WIDTH}
                step="0.25"
                value={featureMapLabelOutlineWidth}
                onChange={(event) =>
                  setFeatureMapLabelOutlineWidth(Number(event.target.value))
                }
                className="w-full"
              />
              <div className="mt-1 text-[10px] text-slate-500">
                0 px retire complètement le contour.
              </div>
            </label>
          </section>
        ) : (
          <>
            {effectivePanelMode === "selected" ? (
              <div
                data-dromap-tour="multi-selection-control"
                className="mb-4 rounded-xl border border-slate-200 bg-slate-50 p-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-extrabold text-teal-950">
                      Sélection multiple
                    </div>
                    <div className="mt-0.5 text-[10px] leading-snug text-teal-700">
                      Une fois activée, clique sur les objets à sélectionner.
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setMultiSelectionEnabled(!multiSelectionEnabled)}
                    className={[
                      "shrink-0 rounded-lg border px-3 py-2 text-[11px] font-bold",
                      multiSelectionEnabled
                        ? "border-teal-700 bg-teal-700 text-white"
                        : "border-teal-200 bg-white text-teal-800",
                    ].join(" ")}
                  >
                    {multiSelectionEnabled ? "Terminer" : "Activer"}
                  </button>
                </div>
                <div className="mt-3 border-t border-slate-200 pt-3">
                  <button
                    type="button"
                    onClick={() => {
                      if (!areaSelectionEnabled) {
                        resetActiveTool();
                      }
                      setAreaSelectionEnabled(!areaSelectionEnabled);
                    }}
                    className={[
                      "flex w-full items-center justify-center gap-2 rounded-lg border px-3 py-2 text-[11px] font-bold",
                      areaSelectionEnabled
                        ? "border-teal-700 bg-teal-700 text-white"
                        : "border-teal-200 bg-white text-teal-800",
                    ].join(" ")}
                  >
                    <svg data-inspector-icon="area" viewBox="0 0 20 20" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                      <rect x="3" y="4" width="14" height="12" rx="2" pathLength={1} />
                    </svg>
                    {areaSelectionEnabled ? "Annuler la sélection par zone" : "Sélectionner par zone"}
                  </button>
                  <div className="mt-1 text-[10px] leading-snug text-teal-700">
                    {areaSelectionEnabled
                      ? "Glisse un rectangle sur la carte."
                      : "Trace un rectangle pour sélectionner les objets qu’il contient."}
                  </div>
                </div>
                {selectedFeatures.length > 0 ? (
                  <div className="mt-2 flex items-center justify-between gap-2 border-t border-teal-200 pt-2 text-[10px] font-semibold text-teal-800">
                    <span>{selectedFeatures.length} objet(s) sélectionné(s)</span>
                    <button
                      type="button"
                      onClick={clearSelectedFeatureId}
                      className="rounded-md border border-teal-200 bg-white px-2 py-1 font-bold"
                    >
                      Tout désélectionner
                    </button>
                  </div>
                ) : null}
              </div>
            ) : null}

            {effectivePanelMode === "all" ? (
              <input
                type="search"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder="Rechercher un nom ou un type…"
                className="mb-4 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 outline-none transition focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
              />
            ) : null}

            {displayedFeatures.length === 0 ? (
              <p className="text-xs leading-relaxed text-slate-500">
                {effectivePanelMode === "selected"
                  ? "Clique sur un objet de la carte pour afficher ses réglages."
                  : "Aucun élément pour le moment. Passe en mode édition puis dessine un marqueur, une ligne, une zone ou un texte."}
              </p>
            ) : (
              <>
            {effectivePanelMode === "selected" && selectedFeatures.length > 1 ? (
              <section className="mb-4 rounded-xl border-2 border-teal-300 bg-teal-50 p-3 shadow-sm">
                <div className="mb-3">
                  <div className="text-sm font-extrabold text-teal-950">
                    Modification groupée · {selectedFeatures.length} objets
                  </div>
                  <p className="mt-1 text-[10px] leading-snug text-teal-700">
                    Les réglages ci-dessous s’appliquent en une fois à tous les objets compatibles et non verrouillés de la sélection.
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  {modifiableSelectedFeatures.length > 0 ? renderBasemapLabelsPlacementButton(
                    modifiableSelectedFeatures.map((feature) => feature.id),
                  ) : null}

                  {selectedColorFeatures.length > 0 ? (
                    <div className="flex items-center justify-between gap-2 rounded-lg border border-teal-200 bg-white px-2 py-2">
                      <span className="font-semibold text-slate-700">Couleur</span>
                      <ColorPicker
                        value={getFeatureColor(selectedColorFeatures[0])}
                        onChange={(color) =>
                          previewSelectedFeatures(
                            selectedColorFeatures,
                            (currentFeature) => ({
                              ...currentFeature,
                              properties: {
                                ...currentFeature.properties,
                                style: {
                                  ...(currentFeature.properties.style ?? {}),
                                  color,
                                },
                              },
                            }),
                          )
                        }
                        ariaLabel="Couleur des objets sélectionnés"
                      />
                    </div>
                  ) : null}

                  {selectedZones.length > 0 ? (
                    <div className="flex items-center justify-between gap-2 rounded-lg border border-teal-200 bg-white px-2 py-2">
                      <span className="font-semibold text-slate-700">Fond zones</span>
                      <ColorPicker
                        value={getFeatureFillColor(selectedZones[0])}
                        onChange={(fillColor) =>
                          previewSelectedFeatures(
                            selectedZones,
                            (currentFeature) => ({
                              ...currentFeature,
                              properties: {
                                ...currentFeature.properties,
                                style: {
                                  ...(currentFeature.properties.style ?? {}),
                                  fillColor,
                                  zoneFillEnabled: true,
                                },
                              },
                            }),
                          )
                        }
                        ariaLabel="Couleur de fond des zones sélectionnées"
                      />
                    </div>
                  ) : null}

                  {selectedZones.length > 0 ? (
                    <label className="col-span-2 flex items-center justify-between gap-2 rounded-lg border border-teal-200 bg-white px-2 py-2">
                      <span className="font-semibold text-slate-700">Contour des zones sélectionnées</span>
                      <input
                        type="checkbox"
                        checked={selectedZones.every(getZoneStrokeEnabled)}
                        onChange={(event) => {
                          const zoneStrokeEnabled = event.target.checked;
                          previewSelectedFeatures(
                            selectedZones,
                            (currentFeature) => ({
                              ...currentFeature,
                              properties: {
                                ...currentFeature.properties,
                                style: {
                                  ...(currentFeature.properties.style ?? {}),
                                  zoneStrokeEnabled,
                                },
                              },
                            }),
                          );
                        }}
                        className="h-4 w-4 cursor-pointer accent-teal-600"
                      />
                    </label>
                  ) : null}

                  {selectedZones.length > 0 ? (
                    <label className="col-span-2 rounded-lg border border-teal-200 bg-white px-2 py-2">
                      <div className="mb-1 flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-700">Opacité du fond</span>
                        <span className="tabular-nums text-slate-500">
                          {Math.round(getFeatureFillOpacity(selectedZones[0]) * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min="0"
                        max="1"
                        step="0.05"
                        value={getFeatureFillOpacity(selectedZones[0])}
                        onChange={(event) => {
                          const fillOpacity = Number(event.target.value);
                          previewSelectedFeatures(
                            selectedZones,
                            (currentFeature) => ({
                              ...currentFeature,
                              properties: {
                                ...currentFeature.properties,
                                style: {
                                  ...(currentFeature.properties.style ?? {}),
                                  fillOpacity,
                                },
                              },
                            }),
                          );
                        }}
                        className="w-full"
                      />
                    </label>
                  ) : null}

                  {modifiableSelectedFeatures.length > 0 ? (
                    <label className="col-span-2 rounded-lg border border-teal-200 bg-white px-2 py-2">
                      <div className="mb-1 flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-700">Opacité</span>
                        <span className="tabular-nums text-slate-500">
                          {Math.round(getFeatureOpacity(modifiableSelectedFeatures[0]) * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min="0.05"
                        max="1"
                        step="0.05"
                        value={getFeatureOpacity(modifiableSelectedFeatures[0])}
                        onChange={(event) => {
                          const opacity = Number(event.target.value);
                          previewSelectedFeatures(
                            modifiableSelectedFeatures,
                            (currentFeature) => ({
                              ...currentFeature,
                              properties: {
                                ...currentFeature.properties,
                                style: {
                                  ...(currentFeature.properties.style ?? {}),
                                  opacity,
                                },
                              },
                            }),
                          );
                        }}
                        className="w-full"
                      />
                    </label>
                  ) : null}

                  {selectedMarkers.length > 0 ? (
                    <label className="col-span-2 rounded-lg border border-teal-200 bg-white px-2 py-2">
                      <div className="mb-1 flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-700">Taille des marqueurs</span>
                        <span className="tabular-nums text-slate-500">
                          {getFeatureMarkerSize(selectedMarkers[0])} px
                        </span>
                      </div>
                      <div className="grid grid-cols-[minmax(0,1fr)_4.5rem] items-center gap-2">
                        <input
                          type="range"
                          min={selectedMarkerSizeLimits.min}
                          max={selectedMarkerSizeLimits.max}
                          step="0.5"
                          value={getFeatureMarkerSize(selectedMarkers[0])}
                          onChange={(event) => {
                            const markerSize = Number(event.target.value);
                            previewSelectedFeatures(
                              selectedMarkers,
                              (currentFeature) => ({
                                ...currentFeature,
                                properties: {
                                  ...currentFeature.properties,
                                  style: {
                                    ...(currentFeature.properties.style ?? {}),
                                    markerSize,
                                  },
                                },
                              }),
                            );
                          }}
                          className="w-full"
                          aria-label="Taille des marqueurs sélectionnés"
                        />
                        <input
                          type="number"
                          min={selectedMarkerSizeLimits.min}
                          max={selectedMarkerSizeLimits.max}
                          step="0.5"
                          value={getFeatureMarkerSize(selectedMarkers[0])}
                          onChange={(event) => {
                            const rawSize = Number(event.target.value);
                            if (!Number.isFinite(rawSize)) return;
                            const markerSize = clamp(
                              rawSize,
                              selectedMarkerSizeLimits.min,
                              selectedMarkerSizeLimits.max,
                            );
                            previewSelectedFeatures(
                              selectedMarkers,
                              (currentFeature) => ({
                                ...currentFeature,
                                properties: {
                                  ...currentFeature.properties,
                                  style: {
                                    ...(currentFeature.properties.style ?? {}),
                                    markerSize,
                                  },
                                },
                              }),
                            );
                          }}
                          className="rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs font-semibold tabular-nums text-slate-700 outline-none focus:border-teal-400 focus:ring-2 focus:ring-teal-100"
                          aria-label="Taille exacte des marqueurs sélectionnés"
                        />
                      </div>
                    </label>
                  ) : null}

                  {selectedTexts.length > 0 ? (
                    <div className="col-span-2 rounded-lg border border-teal-200 bg-white px-2 py-2">
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-700">Police des textes</span>
                        <span className="tabular-nums text-slate-500">
                          {getFeatureFontSize(selectedTexts[0])} px
                        </span>
                      </div>
                      <div className="grid grid-cols-[1fr_5.5rem] gap-2">
                        <select
                          value={getFeatureFontSize(selectedTexts[0])}
                          onChange={(event) => {
                            const fontSize = clamp(
                              Number(event.target.value),
                              MIN_TEXT_FONT_SIZE,
                              MAX_TEXT_FONT_SIZE,
                            );
                            previewSelectedFeatures(
                              selectedTexts,
                              (currentFeature) => ({
                                ...currentFeature,
                                properties: {
                                  ...currentFeature.properties,
                                  style: {
                                    ...(currentFeature.properties.style ?? {}),
                                    fontSize,
                                  },
                                },
                              }),
                            );
                          }}
                          className="rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs font-semibold text-slate-700 outline-none focus:border-teal-400 focus:ring-2 focus:ring-teal-100"
                          aria-label="Taille prédéfinie des textes sélectionnés"
                        >
                          {!(TEXT_FONT_SIZE_OPTIONS as readonly number[]).includes(
                            getFeatureFontSize(selectedTexts[0]),
                          ) ? (
                            <option value={getFeatureFontSize(selectedTexts[0])}>
                              {getFeatureFontSize(selectedTexts[0])} px
                            </option>
                          ) : null}
                          {TEXT_FONT_SIZE_OPTIONS.map((size) => (
                            <option key={size} value={size}>{size} px</option>
                          ))}
                        </select>
                        <input
                          type="number"
                          min={MIN_TEXT_FONT_SIZE}
                          max={MAX_TEXT_FONT_SIZE}
                          step="0.5"
                          value={getFeatureFontSize(selectedTexts[0])}
                          onChange={(event) => {
                            const raw = Number(event.target.value);
                            if (!Number.isFinite(raw)) return;
                            const fontSize = clamp(raw, MIN_TEXT_FONT_SIZE, MAX_TEXT_FONT_SIZE);
                            previewSelectedFeatures(
                              selectedTexts,
                              (currentFeature) => ({
                                ...currentFeature,
                                properties: {
                                  ...currentFeature.properties,
                                  style: {
                                    ...(currentFeature.properties.style ?? {}),
                                    fontSize,
                                  },
                                },
                              }),
                            );
                          }}
                          className="rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs font-semibold tabular-nums text-slate-700 outline-none focus:border-teal-400 focus:ring-2 focus:ring-teal-100"
                          aria-label="Taille exacte des textes sélectionnés"
                        />
                      </div>
                      <div className="mt-2 grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            const textBold = !getTextFeatureBold(selectedTexts[0]);
                            previewSelectedFeatures(
                              selectedTexts,
                              (currentFeature) => ({
                                ...currentFeature,
                                properties: {
                                  ...currentFeature.properties,
                                  style: {
                                    ...(currentFeature.properties.style ?? {}),
                                    textBold,
                                  },
                                },
                              }),
                            );
                          }}
                          className={[
                            "rounded-md border px-2 py-1.5 text-xs font-extrabold transition",
                            getTextFeatureBold(selectedTexts[0])
                              ? "border-slate-800 bg-slate-800 text-white"
                              : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50",
                          ].join(" ")}
                        >
                          Gras
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const textItalic = !getTextFeatureItalic(selectedTexts[0]);
                            previewSelectedFeatures(
                              selectedTexts,
                              (currentFeature) => ({
                                ...currentFeature,
                                properties: {
                                  ...currentFeature.properties,
                                  style: {
                                    ...(currentFeature.properties.style ?? {}),
                                    textItalic,
                                  },
                                },
                              }),
                            );
                          }}
                          className={[
                            "rounded-md border px-2 py-1.5 text-xs font-semibold italic transition",
                            getTextFeatureItalic(selectedTexts[0])
                              ? "border-slate-800 bg-slate-800 text-white"
                              : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50",
                          ].join(" ")}
                        >
                          Italique
                        </button>
                      </div>
                    </div>
                  ) : null}

                  {selectedLines.length + selectedZones.length > 0 ? (
                    <label className="col-span-2 rounded-lg border border-teal-200 bg-white px-2 py-2">
                      <div className="mb-1 flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-700">Épaisseur traits et contours</span>
                        <span className="tabular-nums text-slate-500">
                          {getFeatureWeight((selectedLines[0] ?? selectedZones[0]) as LegendFeature)} px
                        </span>
                      </div>
                      <input
                        type="range"
                        min={selectedLines.length > 0 ? "1" : "0.25"}
                        max="18"
                        step={selectedLines.length > 0 ? "0.5" : "0.25"}
                        value={getFeatureWeight((selectedLines[0] ?? selectedZones[0]) as LegendFeature)}
                        onChange={(event) => {
                          const weight = Number(event.target.value);
                          previewSelectedFeatures(
                            [...selectedLines, ...selectedZones],
                            (currentFeature) => ({
                              ...currentFeature,
                              properties: {
                                ...currentFeature.properties,
                                style: {
                                  ...(currentFeature.properties.style ?? {}),
                                  weight,
                                },
                              },
                            }),
                          );
                        }}
                        className="w-full"
                      />
                    </label>
                  ) : null}

                  {selectedNonTextFeatures.length > 0 ? (
                    <div className="col-span-2 grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          previewSelectedFeatures(
                            selectedNonTextFeatures,
                            (currentFeature) => ({
                              ...currentFeature,
                              properties: {
                                ...currentFeature.properties,
                                mapLabelVisibility: "show",
                              },
                            }),
                          )
                        }
                        className="rounded-lg border border-emerald-300 bg-emerald-50 px-2 py-2 text-[11px] font-extrabold text-emerald-800 hover:bg-emerald-100"
                      >
                        Afficher les étiquettes
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          previewSelectedFeatures(
                            selectedNonTextFeatures,
                            (currentFeature) => ({
                              ...currentFeature,
                              properties: {
                                ...currentFeature.properties,
                                mapLabelVisibility: "hide",
                              },
                            }),
                          )
                        }
                        className="rounded-lg border border-slate-300 bg-white px-2 py-2 text-[11px] font-extrabold text-slate-700 hover:bg-slate-50"
                      >
                        Masquer les étiquettes
                      </button>
                    </div>
                  ) : null}
                </div>
              </section>
            ) : null}

            <ul className="space-y-3">
            {displayedFeatures.map((feature, index) => (
              <li
                key={feature.id}
                onClick={(event) => {
                  const target = event.target as HTMLElement;

                  if (target.closest("input, button, select, textarea")) {
                    return;
                  }

                  // Dans la fiche « Sélection », un clic dans la zone blanche
                  // ne doit jamais fermer la fiche ni désélectionner l'objet.
                  if (effectivePanelMode === "selected") {
                    return;
                  }

                  if (multiSelectionEnabled) {
                    toggleFeatureSelection(feature.id, { focusOnMap: true });
                    return;
                  }

                  setSelectedFeatureId(feature.id, { focusOnMap: true });
                }}
                className={[
                  "cursor-pointer rounded-lg border p-3 transition",
                  selectedFeatureIds.includes(feature.id)
                    ? "border-blue-400 bg-blue-50 ring-2 ring-blue-100"
                    : "border-slate-100 bg-slate-50",
                ].join(" ")}
              >
                <div className="mb-3 flex items-start gap-3">
                  <span className="flex w-10 shrink-0 items-center justify-center pt-5">
                    <LegendSymbol feature={feature} />
                  </span>

                  <div className="min-w-0 flex-1">
                    <div className="grid grid-cols-[minmax(0,1fr)_5.75rem] gap-2">
                      <div className="min-w-0 space-y-2">
                        <label className="block">
                          <span className="mb-1 block text-[10px] font-medium uppercase tracking-wide text-slate-400">
                            {isText(feature)
                              ? "Texte affiché sur la carte"
                              : "Nom sur l’étiquette"}
                          </span>

                          {isText(feature) ? (
                            <textarea
                              disabled={isFeatureEffectivelyLocked(feature, layers)}
                              className="min-h-24 w-full resize-y rounded-md border border-slate-200 bg-white px-2 py-2 text-xs font-medium leading-relaxed text-slate-800 outline-none transition disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400 focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
                              value={feature.properties?.label ?? ""}
                              onChange={(event) => {
                                updateFeatureLabelDuringEdit(
                                  feature,
                                  event.target.value,
                                );
                              }}
                              placeholder={"Texte affiché\nsur plusieurs lignes"}
                              rows={3}
                            />
                          ) : (
                            <input
                              disabled={isFeatureEffectivelyLocked(feature, layers)}
                              className="w-full rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-800 outline-none transition disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400 focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
                              value={feature.properties?.label ?? ""}
                              onChange={(event) => {
                                updateFeatureLabelDuringEdit(
                                  feature,
                                  event.target.value,
                                );
                              }}
                              placeholder={getDefaultFeatureLabel(feature, index)}
                            />
                          )}
                        </label>

                        <label className="block">
                          <span className="mb-1 block text-[10px] font-medium uppercase tracking-wide text-slate-400">
                            Nom dans la légende
                          </span>
                          <input
                            disabled={isFeatureEffectivelyLocked(feature, layers)}
                            className="w-full rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700 outline-none transition disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400 focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
                            value={getFeatureLegendLabelValue(feature)}
                            onChange={(event) => {
                              updateLegendLabelDuringEdit(
                                feature,
                                event.target.value,
                              );
                            }}
                            placeholder={getFeatureLegendLabelFallback(feature)}
                          />
                        </label>

                        <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                          <span>
                            {getFeatureTypeLabel(feature)}
                            {getFeatureLockStatusLabel(feature, layers)}
                          </span>
                          <button
                            type="button"
                            onClick={(event) => {
                              event.preventDefault();
                              event.stopPropagation();
                              toggleFeatureLocked(feature);
                            }}
                            className={[
                              "shrink-0 rounded-md border px-2 py-1 text-[10px] font-semibold transition",
                              isFeatureEffectivelyLocked(feature, layers)
                                ? "border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100"
                                : "border-slate-200 bg-white text-slate-600 hover:bg-slate-100",
                            ].join(" ")}
                          >
                            {getFeatureLockButtonLabel(feature)}
                          </button>
                        </div>
                      </div>

                      <div className="flex flex-col gap-2 pt-[1.15rem]">
                        <button
                          type="button"
                          disabled={isFeatureEffectivelyLocked(feature, layers)}
                          onClick={(event) => {
                            event.preventDefault();
                            event.stopPropagation();
                            deleteFeatureFromObjectsPanel(feature);
                          }}
                          className="rounded-md border border-red-300 bg-red-50 px-2 py-2 text-[11px] font-bold text-red-700 transition hover:bg-red-100 disabled:cursor-not-allowed disabled:border-slate-200 disabled:bg-slate-100 disabled:text-slate-400"
                        >
                          Supprimer
                        </button>

                        <button
                          type="button"
                          disabled={
                            isFeatureEffectivelyLocked(feature, layers) ||
                            isFeatureGeometryLocked(feature)
                          }
                          title={
                            isFeatureGeometryLocked(feature)
                              ? "Un bâtiment importé conserve sa forme et sa position réelles."
                              : "Dupliquer l’objet"
                          }
                          onClick={(event) => {
                            event.preventDefault();
                            event.stopPropagation();
                            duplicateFeatureFromObjectsPanel(feature);
                          }}
                          className="rounded-md border border-blue-300 bg-blue-50 px-2 py-2 text-[11px] font-bold text-blue-800 transition hover:bg-blue-100 disabled:cursor-not-allowed disabled:border-slate-200 disabled:bg-slate-100 disabled:text-slate-400"
                        >
                          Dupliquer
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                <fieldset
                  disabled={isFeatureEffectivelyLocked(feature, layers)}
                  className="grid grid-cols-2 gap-3 text-xs disabled:opacity-60"
                >
                  {isLine(feature) && feature.properties.style?.natoBoundaryEchelon && (
                    <NatoBoundaryEchelon value={feature.properties.style.natoBoundaryEchelon}
                      onChange={(natoBoundaryEchelon) => updateScopedStyle(feature, (currentFeature) => ({
                        ...currentFeature,
                        properties: { ...currentFeature.properties, style: { ...currentFeature.properties.style, natoBoundaryEchelon } },
                      }))} />
                  )}
                  {isMarker(feature) && supportsNatoEchelon(getFeatureMarkerSymbol(feature).id) && (
                    <NatoMarkerOptions style={feature.properties.style} onChange={(patch) => updateScopedStyle(feature, (currentFeature) => ({
                      ...currentFeature,
                      properties: { ...currentFeature.properties, style: { ...currentFeature.properties.style, ...patch } },
                    }))} />
                  )}

                  {isMarker(feature) && isNatoMissionSymbol(getFeatureMarkerSymbol(feature).id) && (
                    <NatoMissionAffiliation color={feature.properties.style?.color} onChange={(color) => updateScopedStyle(feature, (currentFeature) => ({
                      ...currentFeature,
                      properties: { ...currentFeature.properties, style: { ...currentFeature.properties.style, color } },
                    }))} />
                  )}

                  {isZone(feature) && isQuickShapeZoneFeature(feature) && (
                    <>
                      <label className="col-span-2 rounded-md bg-white px-2 py-2">
                        <div className="mb-1 text-slate-600">Forme</div>
                        <select
                          className="w-full rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700 outline-none transition focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
                          value={getQuickShapeKind(feature)}
                          onChange={(event) => {
                            const zoneShapeKind = event.target
                              .value as DroMapZoneShapeKind;

                            updateFeatureSettings(
                              feature.id,
                              (currentFeature) =>
                                changeQuickShapeKind(
                                  currentFeature,
                                  zoneShapeKind,
                                ),
                            );
                          }}
                        >
                          {DROMAP_QUICK_SHAPES.map((option) => (
                            <option key={option.value} value={option.value}>
                              {option.label}
                            </option>
                          ))}
                        </select>
                      </label>

                      <div className="col-span-2 rounded-md bg-blue-50 px-2 py-2 text-[11px] leading-snug text-blue-700">
                        {getQuickShapeKind(feature) === "circle"
                          ? "Le cercle se redimensionne avec sa poignée sur le contour. Il n’a pas de rotation."
                          : `Rotation actuelle : ${getQuickShapeRotationLabel(feature)}. Utilise les poignées bleues sur la carte pour modifier la taille ou tourner la forme.`}
                      </div>
                    </>
                  )}
                  {isMarker(feature) || isLine(feature) || isZone(feature) || isText(feature) ? (
                    <label
                      data-dromap-tour="same-type-edit-control"
                      className="col-span-2 flex items-start gap-2 rounded-md border border-teal-200 bg-teal-50 px-2 py-2 text-teal-900"
                    >
                      <input
                        type="checkbox"
                        checked={isSameTypeEditingEnabled(feature)}
                        onChange={(event) => {
                          const checked = event.target.checked;

                          if (isMarker(feature)) {
                            setEditSameMarkerTypeInLayer(checked);
                          } else if (isLine(feature)) {
                            setEditSameLineTypeInLayer(checked);
                          } else if (isZone(feature)) {
                            setEditSameZoneTypeInLayer(checked);
                          } else if (isText(feature)) {
                            setEditSameTextTypeInLayer(checked);
                          }
                        }}
                        className="mt-0.5 h-4 w-4 cursor-pointer accent-teal-600"
                      />
                      <span>
                        <span className="block font-semibold">
                          {isMarker(feature)
                            ? "Modifier tous les marqueurs du même type dans ce calque"
                            : isLine(feature)
                              ? "Modifier tous les traits du même type dans ce calque"
                              : isZone(feature)
                                ? "Modifier toutes les zones du même type dans ce calque"
                                : "Modifier tous les textes du même type dans ce calque"}
                        </span>
                        <span className="mt-0.5 block text-[10px] leading-snug text-teal-700">
                          {getScopedFeatureIds(feature).length} objet(s) modifiable(s) concerné(s).
                          {isLine(feature)
                            ? " Le type distingue trait classique, trait courbe, dessin libre et suivi de trait."
                            : isZone(feature)
                              ? " Le type distingue zone classique, zone libre, remplissage et chaque forme rapide."
                              : isText(feature)
                                ? " Tous les textes de ce calque sont considérés comme le même type."
                                : ""}
                        </span>
                      </span>
                    </label>
                  ) : null}
                  {renderBasemapLabelsPlacementButton(getScopedFeatureIds(feature))}
                  {isZone(feature) && (
                    <div className="col-span-2 grid grid-cols-2 gap-2 rounded-md bg-white px-2 py-2">
                      <label className="flex items-center justify-between gap-2">
                        <span className="text-slate-600">Fond</span>
                        <input
                          type="checkbox"
                          checked={getZoneFillEnabled(feature)}
                          onChange={(event) => {
                            const zoneFillEnabled = event.target.checked;

                            updateFeatureSettings(
                              feature.id,
                              (currentFeature) => ({
                                ...currentFeature,
                                properties: {
                                  ...currentFeature.properties,
                                  style: {
                                    ...(currentFeature.properties?.style ?? {}),
                                    zoneFillEnabled,
                                  },
                                },
                              }),
                            );
                          }}
                          className="h-4 w-4 cursor-pointer rounded border-slate-300"
                        />
                      </label>

                      <label className="flex items-center justify-between gap-2">
                        <span className="text-slate-600">Contour</span>
                        <input
                          type="checkbox"
                          checked={getZoneStrokeEnabled(feature)}
                          onChange={(event) => {
                            const zoneStrokeEnabled = event.target.checked;

                            updateFeatureSettings(
                              feature.id,
                              (currentFeature) => ({
                                ...currentFeature,
                                properties: {
                                  ...currentFeature.properties,
                                  style: {
                                    ...(currentFeature.properties?.style ?? {}),
                                    zoneStrokeEnabled,
                                  },
                                },
                              }),
                            );
                          }}
                          className="h-4 w-4 cursor-pointer rounded border-slate-300"
                        />
                      </label>
                    </div>
                  )}
                  {isZone(feature) && getZoneFillEnabled(feature) && (
                    <div className="flex items-center justify-between gap-2 rounded-md bg-white px-2 py-2">
                      <span className="text-slate-600">Fond</span>
                      <ColorPicker
                        value={getFeatureFillColor(feature)}
                        onChange={(nextFillColor) => {
                          updateSelectedFeatures(
                            [feature.id],
                            (currentFeature) => ({
                              ...currentFeature,
                              properties: {
                                ...currentFeature.properties,
                                style: {
                                  ...(currentFeature.properties?.style ?? {}),
                                  fillColor: nextFillColor,
                                },
                              },
                            }),
                          );
                        }}
                        ariaLabel="Couleur du fond"
                      />
                    </div>
                  )}
                  {!isImportedMarker(feature) && (!isZone(feature) || getZoneStrokeEnabled(feature)) && (
                    <div className="flex items-center justify-between gap-2 rounded-md bg-white px-2 py-2">
                      <span className="text-slate-600">
                        {isZone(feature) ? "Contour" : "Couleur"}
                      </span>
                      <ColorPicker
                        value={getFeatureColor(feature)}
                        onChange={(nextColor) => {
                          updateScopedStyle(
                            feature,
                            (currentFeature) => ({
                              ...currentFeature,
                              properties: {
                                ...currentFeature.properties,
                                style: {
                                  ...(currentFeature.properties?.style ?? {}),
                                  color: nextColor,
                                },
                              },
                            }),
                          );
                        }}
                        ariaLabel={isZone(feature) ? "Couleur du contour" : "Couleur de l’objet"}
                      />
                    </div>
                  )}
                  {isZone(feature) && getZoneFillEnabled(feature) && (
                    <label className="col-span-2 rounded-md bg-white px-2 py-2">
                      <div className="mb-1 flex items-center justify-between gap-2">
                        <span className="text-slate-600">Opacité du fond</span>
                        <span className="tabular-nums text-slate-500">
                          {Math.round(getFeatureFillOpacity(feature) * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min="0"
                        max="1"
                        step="0.05"
                        value={getFeatureFillOpacity(feature)}
                        onChange={(event) => {
                          const nextFillOpacity = Number(event.target.value);

                          updateFeatureFromControl(feature.id, {
                            ...feature,
                            properties: {
                              ...feature.properties,
                              style: {
                                ...(feature.properties?.style ?? {}),
                                fillOpacity: nextFillOpacity,
                              },
                            },
                          });
                        }}
                        className="w-full"
                      />
                    </label>
                  )}
                  {!isLine(feature) && !isZone(feature) && (
                    <label className="col-span-2 rounded-md bg-white px-2 py-2">
                      <div className="mb-1 flex items-center justify-between gap-2">
                        <span className="text-slate-600">
                          {isZone(feature) ? "Opacité du contour" : "Opacité"}
                        </span>
                        <span className="tabular-nums text-slate-500">
                          {Math.round(getFeatureOpacity(feature) * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={isZone(feature) ? "0" : "0.1"}
                        max="1"
                        step="0.05"
                        value={getFeatureOpacity(feature)}
                        onChange={(event) => {
                          const nextOpacity = Number(event.target.value);

                          updateScopedStyle(
                            feature,
                            (currentFeature) => ({
                              ...currentFeature,
                              properties: {
                                ...currentFeature.properties,
                                style: {
                                  ...(currentFeature.properties?.style ?? {}),
                                  opacity: nextOpacity,
                                },
                              },
                            }),
                          );
                        }}
                        className="w-full"
                      />
                    </label>
                  )}
                  {isText(feature) && (
                    <>
                      <div className="col-span-2 rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-950">
                        <div className="mb-2 flex items-center justify-between gap-2">
                          <span className="font-semibold">Police du texte</span>
                          <span className="tabular-nums font-bold">
                            {getFeatureFontSize(feature)} px
                          </span>
                        </div>
                        <div className="grid grid-cols-[1fr_5.5rem] gap-2">
                          <select
                            value={getFeatureFontSize(feature)}
                            onChange={(event) => {
                              const fontSize = clamp(
                                Number(event.target.value),
                                MIN_TEXT_FONT_SIZE,
                                MAX_TEXT_FONT_SIZE,
                              );
                              updateFeatureSettings(
                                feature.id,
                                (currentFeature) => ({
                                  ...currentFeature,
                                  properties: {
                                    ...currentFeature.properties,
                                    style: {
                                      ...(currentFeature.properties.style ?? {}),
                                      fontSize,
                                    },
                                  },
                                }),
                              );
                            }}
                            className="rounded-md border border-blue-200 bg-white px-2 py-1.5 text-xs font-semibold text-slate-700 outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
                            aria-label="Taille prédéfinie du texte"
                          >
                            {!(TEXT_FONT_SIZE_OPTIONS as readonly number[]).includes(
                              getFeatureFontSize(feature),
                            ) ? (
                              <option value={getFeatureFontSize(feature)}>
                                {getFeatureFontSize(feature)} px
                              </option>
                            ) : null}
                            {TEXT_FONT_SIZE_OPTIONS.map((size) => (
                              <option key={size} value={size}>{size} px</option>
                            ))}
                          </select>
                          <input
                            type="number"
                            min={MIN_TEXT_FONT_SIZE}
                            max={MAX_TEXT_FONT_SIZE}
                            step="0.5"
                            value={getFeatureFontSize(feature)}
                            onChange={(event) => {
                              const raw = Number(event.target.value);
                              if (!Number.isFinite(raw)) return;
                              const fontSize = clamp(raw, MIN_TEXT_FONT_SIZE, MAX_TEXT_FONT_SIZE);
                              updateFeatureSettings(
                                feature.id,
                                (currentFeature) => ({
                                  ...currentFeature,
                                  properties: {
                                    ...currentFeature.properties,
                                    style: {
                                      ...(currentFeature.properties.style ?? {}),
                                      fontSize,
                                    },
                                  },
                                }),
                              );
                            }}
                            className="rounded-md border border-blue-200 bg-white px-2 py-1.5 text-xs font-semibold tabular-nums text-slate-700 outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
                            aria-label="Taille exacte du texte"
                          />
                        </div>
                        <div className="mt-2 grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              updateFeatureSettings(
                                feature.id,
                                (currentFeature) => ({
                                  ...currentFeature,
                                  properties: {
                                    ...currentFeature.properties,
                                    style: {
                                      ...(currentFeature.properties.style ?? {}),
                                      textBold: !getTextFeatureBold(currentFeature),
                                    },
                                  },
                                }),
                              )
                            }
                            className={[
                              "rounded-md border px-2 py-1.5 text-xs font-extrabold transition",
                              getTextFeatureBold(feature)
                                ? "border-blue-700 bg-blue-700 text-white"
                                : "border-blue-200 bg-white text-blue-900 hover:bg-blue-100",
                            ].join(" ")}
                          >
                            Gras
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              updateFeatureSettings(
                                feature.id,
                                (currentFeature) => ({
                                  ...currentFeature,
                                  properties: {
                                    ...currentFeature.properties,
                                    style: {
                                      ...(currentFeature.properties.style ?? {}),
                                      textItalic: !getTextFeatureItalic(currentFeature),
                                    },
                                  },
                                }),
                              )
                            }
                            className={[
                              "rounded-md border px-2 py-1.5 text-xs font-semibold italic transition",
                              getTextFeatureItalic(feature)
                                ? "border-blue-700 bg-blue-700 text-white"
                                : "border-blue-200 bg-white text-blue-900 hover:bg-blue-100",
                            ].join(" ")}
                          >
                            Italique
                          </button>
                        </div>
                        <p className="mt-2 text-[10px] leading-snug text-blue-700">
                          Choisis une taille courante ou saisis directement la taille exacte en pixels.
                        </p>
                      </div>

                      <div className="col-span-2 grid grid-cols-2 gap-2 rounded-md bg-white px-2 py-2">
                        <label className="flex items-center justify-between gap-2">
                          <span className="text-slate-600">Fond</span>
                          <input
                            type="checkbox"
                            checked={getTextBackgroundEnabled(feature)}
                            onChange={(event) => {
                              const textBackgroundEnabled =
                                event.target.checked;

                              updateFeatureSettings(
                                feature.id,
                                (currentFeature) => ({
                                  ...currentFeature,
                                  properties: {
                                    ...currentFeature.properties,
                                    style: {
                                      ...(currentFeature.properties?.style ??
                                        {}),
                                      textBackgroundEnabled,
                                    },
                                  },
                                }),
                              );
                            }}
                            className="h-4 w-4 cursor-pointer rounded border-slate-300"
                          />
                        </label>

                        <label className="flex items-center justify-between gap-2">
                          <span className="text-slate-600">Encadré</span>
                          <input
                            type="checkbox"
                            checked={getTextBorderEnabled(feature)}
                            onChange={(event) => {
                              const textBorderEnabled = event.target.checked;

                              updateFeatureSettings(
                                feature.id,
                                (currentFeature) => ({
                                  ...currentFeature,
                                  properties: {
                                    ...currentFeature.properties,
                                    style: {
                                      ...(currentFeature.properties?.style ??
                                        {}),
                                      textBorderEnabled,
                                    },
                                  },
                                }),
                              );
                            }}
                            className="h-4 w-4 cursor-pointer rounded border-slate-300"
                          />
                        </label>

                        <label className="col-span-2 flex items-center justify-between gap-2">
                          <span className="text-slate-600">Contour blanc des lettres</span>
                          <input
                            type="checkbox"
                            checked={getTextOutlineEnabled(feature)}
                            onChange={(event) => {
                              const textOutlineEnabled = event.target.checked;

                              updateFeatureSettings(
                                feature.id,
                                (currentFeature) => ({
                                  ...currentFeature,
                                  properties: {
                                    ...currentFeature.properties,
                                    style: {
                                      ...(currentFeature.properties?.style ?? {}),
                                      textOutlineEnabled,
                                      textOutlineColor: "#ffffff",
                                    },
                                  },
                                }),
                              );
                            }}
                            className="h-4 w-4 cursor-pointer rounded border-slate-300"
                          />
                        </label>
                      </div>

                      {getTextOutlineEnabled(feature) && (
                        <label className="rounded-md bg-white px-2 py-2">
                          <div className="mb-1 flex items-center justify-between gap-2">
                            <span className="text-slate-600">Épaisseur contour blanc</span>
                            <span className="tabular-nums text-slate-500">
                              {getTextOutlineWidth(feature)} px
                            </span>
                          </div>
                          <input
                            type="range"
                            min={MIN_TEXT_OUTLINE_WIDTH}
                            max={MAX_TEXT_OUTLINE_WIDTH}
                            step="0.25"
                            value={getTextOutlineWidth(feature)}
                            onChange={(event) => {
                              const textOutlineWidth = Number(event.target.value);

                              updateFeatureFromControl(feature.id, {
                                ...feature,
                                properties: {
                                  ...feature.properties,
                                  style: {
                                    ...(feature.properties?.style ?? {}),
                                    textOutlineEnabled: true,
                                    textOutlineColor: "#ffffff",
                                    textOutlineWidth,
                                  },
                                },
                              });
                            }}
                            className="w-full"
                          />
                        </label>
                      )}

                      {getTextBackgroundEnabled(feature) && (
                        <>
                          <div className="flex items-center justify-between gap-2 rounded-md bg-white px-2 py-2">
                            <span className="text-slate-600">Couleur fond</span>
                            <ColorPicker
                              value={getTextBackgroundColor(feature)}
                              onChange={(textBackgroundColor) => {
                                updateSelectedFeatures(
                                  [feature.id],
                                  (currentFeature) => ({
                                    ...currentFeature,
                                    properties: {
                                      ...currentFeature.properties,
                                      style: {
                                        ...(currentFeature.properties?.style ?? {}),
                                        textBackgroundColor,
                                      },
                                    },
                                  }),
                                );
                              }}
                              ariaLabel="Couleur du fond du texte"
                            />
                          </div>

                          <label className="rounded-md bg-white px-2 py-2">
                            <div className="mb-1 flex items-center justify-between gap-2">
                              <span className="text-slate-600">
                                Opacité fond
                              </span>
                              <span className="tabular-nums text-slate-500">
                                {Math.round(
                                  getTextBackgroundOpacity(feature) * 100,
                                )}
                                %
                              </span>
                            </div>
                            <input
                              type="range"
                              min="0"
                              max="1"
                              step="0.05"
                              value={getTextBackgroundOpacity(feature)}
                              onChange={(event) => {
                                const textBackgroundOpacity = Number(
                                  event.target.value,
                                );

                                updateFeatureFromControl(feature.id, {
                                  ...feature,
                                  properties: {
                                    ...feature.properties,
                                    style: {
                                      ...(feature.properties?.style ?? {}),
                                      textBackgroundOpacity,
                                    },
                                  },
                                });
                              }}
                              className="w-full"
                            />
                          </label>
                        </>
                      )}

                      {getTextBorderEnabled(feature) && (
                        <>
                          <div className="flex items-center justify-between gap-2 rounded-md bg-white px-2 py-2">
                            <span className="text-slate-600">Couleur cadre</span>
                            <ColorPicker
                              value={getTextBorderColor(feature)}
                              onChange={(textBorderColor) => {
                                updateSelectedFeatures(
                                  [feature.id],
                                  (currentFeature) => ({
                                    ...currentFeature,
                                    properties: {
                                      ...currentFeature.properties,
                                      style: {
                                        ...(currentFeature.properties?.style ?? {}),
                                        textBorderColor,
                                      },
                                    },
                                  }),
                                );
                              }}
                              ariaLabel="Couleur du cadre du texte"
                            />
                          </div>

                          <label className="rounded-md bg-white px-2 py-2">
                            <div className="mb-1 flex items-center justify-between gap-2">
                              <span className="text-slate-600">
                                Épaisseur cadre
                              </span>
                              <span className="tabular-nums text-slate-500">
                                {getTextBorderWidth(feature)} px
                              </span>
                            </div>
                            <input
                              type="range"
                              min={MIN_TEXT_BORDER_WIDTH}
                              max={MAX_TEXT_BORDER_WIDTH}
                              step="0.5"
                              value={getTextBorderWidth(feature)}
                              onChange={(event) => {
                                const textBorderWidth = Number(
                                  event.target.value,
                                );

                                updateFeatureFromControl(feature.id, {
                                  ...feature,
                                  properties: {
                                    ...feature.properties,
                                    style: {
                                      ...(feature.properties?.style ?? {}),
                                      textBorderWidth,
                                    },
                                  },
                                });
                              }}
                              className="w-full"
                            />
                          </label>
                        </>
                      )}
                    </>
                  )}

                  {isMarker(feature) && !isImportedMarker(feature) && (
                    <label className="col-span-2 rounded-md bg-white px-2 py-2">
                      <div className="mb-1 flex items-center justify-between gap-2">
                        <span className="text-slate-600">
                          Taille du marqueur
                        </span>
                        <span className="tabular-nums text-slate-500">
                          {getFeatureMarkerSize(feature)} px
                        </span>
                      </div>
                      <div className="grid grid-cols-[minmax(0,1fr)_4.5rem] items-center gap-2">
                        <input
                          type="range"
                          min={getFeatureMarkerSizeLimits(feature).min}
                          max={getFeatureMarkerSizeLimits(feature).max}
                          step="0.5"
                          value={getFeatureMarkerSize(feature)}
                          onChange={(event) => {
                            const markerSize = Number(event.target.value);

                            updateScopedStyle(
                              feature,
                              (currentFeature) => ({
                                ...currentFeature,
                                properties: {
                                  ...currentFeature.properties,
                                  style: {
                                    ...(currentFeature.properties?.style ?? {}),
                                    markerSize,
                                  },
                                },
                              }),
                            );
                          }}
                          className="w-full"
                          aria-label="Taille du marqueur"
                        />
                        <input
                          type="number"
                          min={getFeatureMarkerSizeLimits(feature).min}
                          max={getFeatureMarkerSizeLimits(feature).max}
                          step="0.5"
                          value={getFeatureMarkerSize(feature)}
                          onChange={(event) => {
                            const rawSize = Number(event.target.value);
                            if (!Number.isFinite(rawSize)) return;
                            const limits = getFeatureMarkerSizeLimits(feature);
                            const markerSize = clamp(
                              rawSize,
                              limits.min,
                              limits.max,
                            );

                            updateFeatureSettings(
                              feature.id,
                              (currentFeature) => ({
                                ...currentFeature,
                                properties: {
                                  ...currentFeature.properties,
                                  style: {
                                    ...(currentFeature.properties?.style ?? {}),
                                    markerSize,
                                  },
                                },
                              }),
                            );
                          }}
                          className="rounded-md border border-blue-200 bg-white px-2 py-1.5 text-xs font-semibold tabular-nums text-slate-700 outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
                          aria-label="Taille exacte du marqueur"
                        />
                      </div>
                    </label>
                  )}

                  {isMarker(feature) && markerFeatureSupportsFill(feature) && (
                    <label className="col-span-2 flex items-center justify-between gap-3 rounded-md bg-white px-2 py-2">
                      <span className="text-slate-600">Remplissage</span>
                      <input
                        type="checkbox"
                        checked={getMarkerFilled(feature)}
                        onChange={(event) => {
                          updateScopedStyle(
                            feature,
                            (currentFeature) => ({
                              ...currentFeature,
                              properties: {
                                ...currentFeature.properties,
                                style: {
                                  ...(currentFeature.properties?.style ?? {}),
                                  markerFilled: event.target.checked,
                                },
                              },
                            }),
                          );
                        }}
                        className="h-4 w-4 cursor-pointer accent-blue-600"
                      />
                    </label>
                  )}

                  {isMarker(feature) && supportsNatoEchelon(getFeatureMarkerSymbol(feature).id) && getMarkerFilled(feature) && (
                    <NatoFillOpacity value={feature.properties.style?.fillOpacity}
                      onChange={(fillOpacity) => updateScopedStyle(feature, (currentFeature) => ({
                        ...currentFeature,
                        properties: { ...currentFeature.properties, style: { ...currentFeature.properties.style, fillOpacity } },
                      }))}
                    />
                  )}

                  {isMarker(feature) &&
                    markerFeatureSupportsStrokeWeight(feature) && (
                    <label className="col-span-2 rounded-md bg-white px-2 py-2">
                      <div className="mb-1 flex items-center justify-between gap-2">
                        <span className="text-slate-600">
                          Épaisseur du trait
                        </span>
                        <span className="tabular-nums text-slate-500">
                          {getMarkerStrokeWeight(feature)} px
                        </span>
                      </div>
                      <input
                        type="range"
                        min={isNatoLibrarySymbol(getFeatureMarkerSymbol(feature).id) ? MIN_NATO_SYMBOL_STROKE_WIDTH : MIN_MARKER_STROKE_WIDTH}
                        max={MAX_MARKER_STROKE_WIDTH}
                        step="0.5"
                        value={getMarkerStrokeWeight(feature)}
                        aria-label="Épaisseur du trait"
                        onChange={(event) => {
                          const weight = Number(event.target.value);

                          updateScopedStyle(
                            feature,
                            (currentFeature) => ({
                              ...currentFeature,
                              properties: {
                                ...currentFeature.properties,
                                style: {
                                  ...(currentFeature.properties?.style ?? {}),
                                  weight,
                                },
                              },
                            }),
                          );
                        }}
                        className="w-full"
                      />
                      <p className="mt-1 text-[10px] leading-snug text-slate-500">
                        S’applique aux pictogrammes dessinés au trait.
                      </p>
                    </label>
                  )}
                  {isZone(feature) && (
                    <label className="col-span-2 flex items-center justify-between gap-3 rounded-md bg-white px-2 py-2">
                      <span className="text-slate-600">Hachures</span>
                      <input
                        type="checkbox"
                        checked={getZoneHatchingEnabled(feature)}
                        onChange={(event) => {
                          const enabled = event.target.checked;

                          updateFeatureSettings(
                            feature.id,
                            (currentFeature) => {
                              const currentStyle = getZoneHatchingStyle(currentFeature);
                              return {
                                ...currentFeature,
                                properties: {
                                  ...currentFeature.properties,
                                  style: {
                                    ...(currentFeature.properties?.style ?? {}),
                                    zoneHatchingStyle: enabled
                                      ? currentStyle === "none"
                                        ? "diagonal-right"
                                        : currentStyle
                                      : "none",
                                  },
                                },
                              };
                            },
                          );
                        }}
                      />
                    </label>
                  )}

                  {isZone(feature) && getZoneHatchingEnabled(feature) && (
                    <label className="col-span-2 rounded-md bg-white px-2 py-2">
                      <div className="mb-1 text-slate-600">Type de hachures</div>
                      <select
                        className="w-full rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700 outline-none transition focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
                        value={getZoneHatchingStyle(feature)}
                        onChange={(event) => {
                          const zoneHatchingStyle = event.target
                            .value as DroMapZoneHatchingStyle;

                          updateFeatureSettings(
                            feature.id,
                            (currentFeature) => ({
                              ...currentFeature,
                              properties: {
                                ...currentFeature.properties,
                                style: {
                                  ...(currentFeature.properties?.style ?? {}),
                                  zoneHatchingStyle,
                                },
                              },
                            }),
                          );
                        }}
                      >
                        {DROMAP_ZONE_HATCHING_STYLES.filter(
                          (option) => option.value !== "none",
                        ).map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}

                  {isZone(feature) && getZoneHatchingEnabled(feature) && (
                    <>
                      <div className="flex items-center justify-between gap-2 rounded-md bg-white px-2 py-2">
                        <span className="text-slate-600">Couleur hachures</span>
                        <ColorPicker
                          value={getZoneHatchingColor(feature)}
                          onChange={(zoneHatchingColor) => {
                            updateSelectedFeatures(
                              [feature.id],
                              (currentFeature) => ({
                                ...currentFeature,
                                properties: {
                                  ...currentFeature.properties,
                                  style: {
                                    ...(currentFeature.properties?.style ?? {}),
                                    zoneHatchingColor,
                                  },
                                },
                              }),
                            );
                          }}
                          ariaLabel="Couleur des hachures"
                        />
                      </div>

                      <label className="col-span-2 rounded-md bg-white px-2 py-2">
                        <div className="mb-1 flex items-center justify-between gap-2">
                          <span className="text-slate-600">
                            Épaisseur hachures
                          </span>
                          <span className="tabular-nums text-slate-500">
                            {getZoneHatchingWeight(feature)} px
                          </span>
                        </div>
                        <input
                          type="range"
                          min={MIN_ZONE_HATCHING_WEIGHT}
                          max={MAX_ZONE_HATCHING_WEIGHT}
                          step="0.5"
                          value={getZoneHatchingWeight(feature)}
                          onChange={(event) => {
                            const zoneHatchingWeight = Number(
                              event.target.value,
                            );

                            updateFeatureFromControl(feature.id, {
                              ...feature,
                              properties: {
                                ...feature.properties,
                                style: {
                                  ...(feature.properties?.style ?? {}),
                                  zoneHatchingWeight,
                                },
                              },
                            });
                          }}
                          className="w-full"
                        />
                      </label>

                      <label className="col-span-2 rounded-md bg-white px-2 py-2">
                        <div className="mb-1 flex items-center justify-between gap-2">
                          <span className="text-slate-600">Resserrement</span>
                          <span className="tabular-nums text-slate-500">
                            {getZoneHatchingSpacing(feature)} px
                          </span>
                        </div>
                        <input
                          type="range"
                          min={MIN_ZONE_HATCHING_SPACING}
                          max={MAX_ZONE_HATCHING_SPACING}
                          step="0.5"
                          value={getZoneHatchingSpacing(feature)}
                          onChange={(event) => {
                            const zoneHatchingSpacing = Number(
                              event.target.value,
                            );

                            updateFeatureFromControl(feature.id, {
                              ...feature,
                              properties: {
                                ...feature.properties,
                                style: {
                                  ...(feature.properties?.style ?? {}),
                                  zoneHatchingSpacing,
                                },
                              },
                            });
                          }}
                          className="w-full"
                        />
                      </label>
                    </>
                  )}
                  {isZone(feature) && (
                    <label className="col-span-2 rounded-md bg-white px-2 py-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-600">Points</span>
                        <input
                          type="checkbox"
                          checked={getZoneDotsEnabled(feature)}
                          onChange={(event) => {
                            const zoneDotsEnabled = event.target.checked;

                            updateFeatureSettings(
                              feature.id,
                              (currentFeature) => ({
                                ...currentFeature,
                                properties: {
                                  ...currentFeature.properties,
                                  style: {
                                    ...(currentFeature.properties?.style ?? {}),
                                    zoneDotsEnabled,
                                  },
                                },
                              }),
                            );
                          }}
                        />
                      </div>
                    </label>
                  )}

                  {isZone(feature) && getZoneDotsEnabled(feature) && (
                    <>
                      <div className="flex items-center justify-between gap-2 rounded-md bg-white px-2 py-2">
                        <span className="text-slate-600">Couleur points</span>
                        <ColorPicker
                          value={getZoneDotsColor(feature)}
                          onChange={(zoneDotsColor) => {
                            updateSelectedFeatures(
                              [feature.id],
                              (currentFeature) => ({
                                ...currentFeature,
                                properties: {
                                  ...currentFeature.properties,
                                  style: {
                                    ...(currentFeature.properties?.style ?? {}),
                                    zoneDotsColor,
                                  },
                                },
                              }),
                            );
                          }}
                          ariaLabel="Couleur des points"
                        />
                      </div>

                      <label className="col-span-2 rounded-md bg-white px-2 py-2">
                        <div className="mb-1 flex items-center justify-between gap-2">
                          <span className="text-slate-600">Rayon points</span>
                          <span className="tabular-nums text-slate-500">
                            {getZoneDotsRadius(feature)} px
                          </span>
                        </div>
                        <input
                          type="range"
                          min={MIN_ZONE_DOTS_RADIUS}
                          max={MAX_ZONE_DOTS_RADIUS}
                          step="0.5"
                          value={getZoneDotsRadius(feature)}
                          onChange={(event) => {
                            const zoneDotsRadius = Number(event.target.value);

                            updateFeatureFromControl(feature.id, {
                              ...feature,
                              properties: {
                                ...feature.properties,
                                style: {
                                  ...(feature.properties?.style ?? {}),
                                  zoneDotsRadius,
                                },
                              },
                            });
                          }}
                          className="w-full"
                        />
                      </label>

                      <label className="col-span-2 rounded-md bg-white px-2 py-2">
                        <div className="mb-1 flex items-center justify-between gap-2">
                          <span className="text-slate-600">Espacement points</span>
                          <span className="tabular-nums text-slate-500">
                            {getZoneDotsSpacing(feature)} px
                          </span>
                        </div>
                        <input
                          type="range"
                          min={MIN_ZONE_DOTS_SPACING}
                          max={MAX_ZONE_DOTS_SPACING}
                          step="0.5"
                          value={getZoneDotsSpacing(feature)}
                          onChange={(event) => {
                            const zoneDotsSpacing = Number(event.target.value);

                            updateFeatureFromControl(feature.id, {
                              ...feature,
                              properties: {
                                ...feature.properties,
                                style: {
                                  ...(feature.properties?.style ?? {}),
                                  zoneDotsSpacing,
                                },
                              },
                            });
                          }}
                          className="w-full"
                        />
                      </label>
                    </>
                  )}
                  {((isLine(feature) && !feature.properties.style?.natoBoundaryEchelon) ||
                    (isZone(feature) && getZoneStrokeEnabled(feature))) && (
                    <label className="col-span-2 rounded-md bg-white px-2 py-2">
                      <div className="mb-1 text-slate-600">Type de trait</div>
                      <select
                        className="w-full rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700 outline-none transition focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
                        value={getFeatureDashStyle(feature)}
                        onChange={(event) => {
                          const dashStyle = event.target
                            .value as DroMapDashStyle;

                          updateFeatureSettings(
                            feature.id,
                            (currentFeature) => ({
                              ...currentFeature,
                              properties: {
                                ...currentFeature.properties,
                                style: {
                                  ...(currentFeature.properties?.style ?? {}),
                                  dashStyle,
                                },
                              },
                            }),
                          );
                        }}
                      >
                        {DROMAP_DASH_STYLES.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  {((isLine(feature) && !feature.properties.style?.natoBoundaryEchelon) ||
                    (isZone(feature) && getZoneStrokeEnabled(feature))) &&
                    getFeatureDashStyle(feature) === "dashed" && (
                      <label className="col-span-2 rounded-md bg-white px-2 py-2">
                        <div className="mb-1 flex items-center justify-between gap-2">
                          <span className="text-slate-600">Longueur des tirets</span>
                          <span className="tabular-nums text-slate-500">
                            {Math.round(getFeatureDashLength(feature))} px
                          </span>
                        </div>
                        <input
                          type="range"
                          min={MIN_DASH_LENGTH}
                          max={MAX_DASH_LENGTH}
                          step="1"
                          value={getFeatureDashLength(feature)}
                          onChange={(event) => {
                            const dashLength = Number(event.target.value);
                            updateFeatureFromControl(feature.id, {
                              ...feature,
                              properties: {
                                ...feature.properties,
                                style: {
                                  ...(feature.properties?.style ?? {}),
                                  dashLength,
                                },
                              },
                            });
                          }}
                          className="w-full"
                        />
                      </label>
                    )}
                  {((isLine(feature) && !feature.properties.style?.natoBoundaryEchelon) ||
                    (isZone(feature) && getZoneStrokeEnabled(feature))) &&
                    (getFeatureDashStyle(feature) === "dashed" ||
                      getFeatureDashStyle(feature) === "dotted") && (
                      <label className="col-span-2 rounded-md bg-white px-2 py-2">
                        <div className="mb-1 flex items-center justify-between gap-2">
                          <span className="text-slate-600">
                            {getFeatureDashStyle(feature) === "dotted"
                              ? "Espacement des pointillés"
                              : "Espacement des tirets"}
                          </span>
                          <span className="tabular-nums text-slate-500">
                            {Math.round(getFeatureDashGap(feature))} px
                          </span>
                        </div>
                        <input
                          type="range"
                          min={MIN_DASH_GAP}
                          max={MAX_DASH_GAP}
                          step="1"
                          value={getFeatureDashGap(feature)}
                          onChange={(event) => {
                            const dashGap = Number(event.target.value);
                            updateFeatureFromControl(feature.id, {
                              ...feature,
                              properties: {
                                ...feature.properties,
                                style: {
                                  ...(feature.properties?.style ?? {}),
                                  dashGap,
                                },
                              },
                            });
                          }}
                          className="w-full"
                        />
                      </label>
                    )}
                  {(isLine(feature) ||
                    (isZone(feature) && getZoneStrokeEnabled(feature))) && (
                    <label className="col-span-2 rounded-md bg-white px-2 py-2">
                      <div className="mb-1 flex items-center justify-between gap-2">
                        <span className="text-slate-600">
                          {isZone(feature) ? "Épaisseur contour" : "Épaisseur"}
                        </span>
                        <span className="tabular-nums text-slate-500">
                          {getFeatureWeight(feature)} px
                        </span>
                      </div>
                      <input
                        type="range"
                        min={isZone(feature) ? "0.25" : "1"}
                        max="12"
                        step={isZone(feature) ? "0.25" : "0.5"}
                        value={getFeatureWeight(feature)}
                        onChange={(event) => {
                          const nextWeight = Number(event.target.value);

                          updateFeatureFromControl(feature.id, {
                            ...feature,
                            properties: {
                              ...feature.properties,
                              style: {
                                ...(feature.properties?.style ?? {}),
                                weight: nextWeight,
                              },
                            },
                          });
                        }}
                        className="w-full"
                      />
                    </label>
                  )}
                  {(isLine(feature) ||
                    (isZone(feature) && getZoneStrokeEnabled(feature))) && (
                    <label className="col-span-2 rounded-md bg-white px-2 py-2">
                      <div className="mb-1 flex items-center justify-between gap-2">
                        <span className="text-slate-600">
                          {isZone(feature) ? "Opacité du contour" : "Opacité"}
                        </span>
                        <span className="tabular-nums text-slate-500">
                          {Math.round(getFeatureOpacity(feature) * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={isZone(feature) ? "0" : "0.1"}
                        max="1"
                        step="0.05"
                        value={getFeatureOpacity(feature)}
                        onChange={(event) => {
                          const nextOpacity = Number(event.target.value);

                          updateScopedStyle(
                            feature,
                            (currentFeature) => ({
                              ...currentFeature,
                              properties: {
                                ...currentFeature.properties,
                                style: {
                                  ...(currentFeature.properties?.style ?? {}),
                                  opacity: nextOpacity,
                                },
                              },
                            }),
                          );
                        }}
                        className="w-full"
                      />
                    </label>
                  )}
                  {isLine(feature) && !feature.properties.style?.natoBoundaryEchelon && (
                    <div className="col-span-2 grid grid-cols-2 gap-2 rounded-md bg-white px-2 py-2">
                      <label className="flex items-center justify-between gap-2">
                        <span className="text-slate-600">Flèche début</span>
                        <input
                          type="checkbox"
                          checked={
                            feature.properties?.style?.arrowStart === true
                          }
                          onChange={(event) => {
                            const arrowStart = event.target.checked;

                            updateFeatureSettings(
                              feature.id,
                              (currentFeature) => ({
                                ...currentFeature,
                                properties: {
                                  ...currentFeature.properties,
                                  style: {
                                    ...(currentFeature.properties?.style ?? {}),
                                    arrowStart,
                                  },
                                },
                              }),
                            );
                          }}
                          className="h-4 w-4 cursor-pointer rounded border-slate-300"
                        />
                      </label>

                      <label className="flex items-center justify-between gap-2">
                        <span className="text-slate-600">Flèche fin</span>
                        <input
                          type="checkbox"
                          checked={feature.properties?.style?.arrowEnd === true}
                          onChange={(event) => {
                            const arrowEnd = event.target.checked;

                            updateFeatureSettings(
                              feature.id,
                              (currentFeature) => ({
                                ...currentFeature,
                                properties: {
                                  ...currentFeature.properties,
                                  style: {
                                    ...(currentFeature.properties?.style ?? {}),
                                    arrowEnd,
                                  },
                                },
                              }),
                            );
                          }}
                          className="h-4 w-4 cursor-pointer rounded border-slate-300"
                        />
                      </label>
                    </div>
                  )}

                  {!isText(feature) && !isImportedMarker(feature) ? (
                    <MapLabelVisibilityControl
                      value={getFeatureMapLabelVisibility(feature)}
                      visible={shouldShowFeatureMapLabel(
                        feature,
                        showAllGeoJsonFeatureLabels,
                        showAllFeatureLabels,
                      )}
                      onChange={(mapLabelVisibility) =>
                        updateFeatureSettings(feature.id, (currentFeature) => ({
                          ...currentFeature,
                          properties: {
                            ...currentFeature.properties,
                            mapLabelVisibility,
                          },
                        }))
                      }
                    />
                  ) : null}

                  {!isText(feature) &&
                  !isImportedMarker(feature) &&
                  shouldShowFeatureMapLabel(feature, showAllGeoJsonFeatureLabels, showAllFeatureLabels) ? (
                    <>
                      <label className="col-span-2 rounded-md border border-sky-200 bg-white px-2 py-2 text-[11px] text-sky-900">
                        <span className="mb-1 flex items-center justify-between gap-2">
                          <span className="font-semibold">Taille de l’étiquette</span>
                          <span>{Math.round(getFeatureMapLabelScale(feature) * 100)} %</span>
                        </span>
                        <input
                          type="range"
                          min={MIN_FEATURE_MAP_LABEL_SCALE}
                          max={MAX_FEATURE_MAP_LABEL_SCALE}
                          step="0.05"
                          value={getFeatureMapLabelScale(feature)}
                          onChange={(event) => {
                            const mapLabelScale = Number(event.currentTarget.value);
                            updateFeatureFromControl(feature.id, {
                              ...feature,
                              properties: { ...feature.properties, mapLabelScale },
                            });
                          }}
                          className="w-full"
                          aria-label="Taille de l’étiquette"
                        />
                      </label>

                      <div className="col-span-2 rounded-md border border-sky-200 bg-sky-50 px-2 py-2 text-[11px] text-sky-900">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold">Placement de l’étiquette</span>
                          <span className="rounded-full border border-sky-200 bg-white px-2 py-0.5 text-[10px] font-bold text-sky-700">
                            {feature.properties.mapLabelOffset
                              ? "Manuel"
                              : "Automatique"}
                          </span>
                        </div>
                        <p className="mt-1 leading-snug text-sky-800">
                          Sélectionne l’objet, puis glisse directement son étiquette sur la carte pour la placer librement.
                        </p>
                        {feature.properties.mapLabelOffset ? (
                          <button
                            type="button"
                            onClick={(event) => {
                              event.preventDefault();
                              event.stopPropagation();
                              updateFeatureSettings(
                                feature.id,
                                (currentFeature) => {
                                  const nextProperties = {
                                    ...currentFeature.properties,
                                  };
                                  delete nextProperties.mapLabelOffset;

                                  return {
                                    ...currentFeature,
                                    properties: nextProperties,
                                  };
                                },
                              );
                            }}
                            className="mt-2 rounded-md border border-sky-300 bg-white px-2 py-1 text-[10px] font-bold text-sky-800 transition hover:bg-sky-100"
                          >
                            Revenir au placement automatique
                          </button>
                        ) : null}
                      </div>
                    </>
                  ) : null}
                  <div className="col-span-2 mt-1 rounded-lg border border-slate-200 bg-slate-50 p-3">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <div>
                        <div className="text-[11px] font-extrabold text-slate-800">
                          Plan de l’objet
                        </div>
                        <div className="mt-0.5 text-[10px] leading-snug text-slate-500">
                          Définit si l’objet doit être affiché devant ou derrière les autres objets.
                        </div>
                      </div>
                      {feature.properties?.type === "zone" ? (
                        <span className="shrink-0 rounded-full border border-slate-200 bg-white px-2 py-1 text-[10px] font-bold text-slate-600">
                          Arrière-plan fixe
                        </span>
                      ) : null}
                    </div>

                    {feature.properties?.type !== "zone" ? (
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          disabled={isFeatureEffectivelyLocked(feature, layers)}
                          onClick={(event) => {
                            event.preventDefault();
                            event.stopPropagation();
                            reorderFeatureWithHistory(feature.id, "send-to-back");
                          }}
                          className="rounded-md border border-slate-300 bg-white px-3 py-2 text-[11px] font-bold text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400"
                        >
                          Mettre à l’arrière-plan
                        </button>
                        <button
                          type="button"
                          disabled={isFeatureEffectivelyLocked(feature, layers)}
                          onClick={(event) => {
                            event.preventDefault();
                            event.stopPropagation();
                            reorderFeatureWithHistory(feature.id, "bring-to-front");
                          }}
                          className="rounded-md border border-slate-300 bg-white px-3 py-2 text-[11px] font-bold text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400"
                        >
                          Mettre au premier plan
                        </button>
                      </div>
                    ) : (
                      <div className="text-[10px] leading-snug text-slate-500">
                        Les zones restent volontairement derrière les autres types d’objets pour préserver le rendu cartographique.
                      </div>
                    )}
                  </div>

                  {isMarker(feature) && !isImportedMarker(feature) && (
                    <div className="col-span-2 rounded-lg bg-white px-2 py-2">
                      <div className="mb-2 text-slate-600">
                        Pictogramme du marqueur
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          const nextFeatureId =
                            openMarkerLibraryFeatureId === feature.id
                              ? null
                              : feature.id;

                          setOpenMarkerLibraryFeatureId(nextFeatureId);
                          setMarkerLibrarySearch("");

                          const currentSymbol = getFeatureMarkerSymbol(feature);
                          setMarkerLibraryCategoryId(
                            currentSymbol.type === "builtin"
                              ? getBuiltinMarkerCategoryId(currentSymbol.id) ?? "basic"
                              : "basic",
                          );
                        }}
                        className={[
                          "flex w-full items-center gap-3 rounded-xl border px-3 py-2 text-left transition",
                          openMarkerLibraryFeatureId === feature.id
                            ? "border-blue-400 bg-blue-50 ring-2 ring-blue-100"
                            : "border-slate-200 bg-white",
                        ].join(" ")}
                        aria-expanded={openMarkerLibraryFeatureId === feature.id}
                      >
                        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-slate-50">
                          <MarkerVisualPreview
                            feature={feature}
                            symbol={getFeatureMarkerSymbol(feature)}
                            size={34}
                          />
                        </span>

                        <span className="min-w-0 flex-1">
                          <strong className="block truncate text-xs text-slate-800">
                            {getMarkerSymbolLabel(feature)}
                          </strong>
                          <span className="mt-0.5 block text-[10px] text-slate-500">
                            Cliquer pour ouvrir la bibliothèque visuelle
                          </span>
                        </span>

                        <span
                          aria-hidden="true"
                          className="shrink-0 text-base font-bold text-blue-600"
                        >
                          {openMarkerLibraryFeatureId === feature.id ? "−" : "+"}
                        </span>
                      </button>

                      {openMarkerLibraryFeatureId === feature.id ? (
                        <div className="mt-3 space-y-3 rounded-xl border border-blue-200 bg-slate-50 p-3">
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <strong className="block text-xs text-slate-900">
                                Bibliothèque de marqueurs
                              </strong>
                              <span className="text-[10px] text-slate-500">
                                Choisis directement le pictogramme en regardant son apparence.
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => setOpenMarkerLibraryFeatureId(null)}
                              className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[10px] font-semibold text-slate-600 transition hover:bg-slate-100"
                            >
                              Fermer
                            </button>
                          </div>

                          <div className="border-t border-slate-200 pt-3 text-[10px] font-black uppercase tracking-wide text-slate-500">
                            Bibliothèque DroMap
                          </div>

                          <input
                            type="search"
                            value={markerLibrarySearch}
                            onChange={(event) => {
                              setMarkerLibrarySearch(event.target.value);
                              setVisibleMarkerLibraryCount(MARKER_LIBRARY_PAGE_SIZE);
                            }}
                            placeholder="Rechercher un symbole…"
                            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
                          />
                          <NatoCataloguePicker
                            selectedId={getFeatureMarkerSymbol(feature).id}
                            onSelect={(id) => replaceBuiltinMarker(feature, id)}
                          />

                          <details className="group rounded-lg border border-slate-200 bg-white">
                            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-3 py-2 text-[10px] font-black uppercase tracking-wide text-slate-600 marker:content-none">
                              <span>Thèmes</span>
                              <span className="flex items-center gap-2">
                                <span className="rounded-full bg-slate-100 px-2 py-0.5 tabular-nums text-slate-500">
                                  {DROMAP_MARKER_SYMBOL_CATEGORIES.length}
                                </span>
                                <svg className="h-3.5 w-3.5 transition-transform group-open:rotate-180" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                                  <path d="m4 6 4 4 4-4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
                                </svg>
                              </span>
                            </summary>
                            <div className="flex flex-wrap gap-1.5 border-t border-slate-100 p-2">
                              {DROMAP_MARKER_SYMBOL_CATEGORIES.map((category) => (
                                <button
                                  key={category.id}
                                  type="button"
                                  onClick={() => {
                                    setMarkerLibraryCategoryId(category.id);
                                    setMarkerLibrarySearch("");
                                    setVisibleMarkerLibraryCount(MARKER_LIBRARY_PAGE_SIZE);
                                  }}
                                  className={[
                                    "rounded-full border px-2 py-1 text-[10px] font-semibold transition",
                                    markerLibraryCategoryId === category.id &&
                                    !normalizedMarkerLibrarySearch
                                      ? "border-blue-500 bg-blue-600 text-white"
                                      : "border-slate-200 bg-white text-slate-600",
                                  ].join(" ")}
                                >
                                  {category.label}
                                </button>
                              ))}
                            </div>
                          </details>

                          <div className="flex items-center justify-between text-[10px] text-slate-500">
                            <span>
                              {markerCatalog
                                ? markerLibraryOptions.length + " résultat" + (markerLibraryOptions.length > 1 ? "s" : "")
                                : "Chargement des symboles…"}
                            </span>
                            <span className="font-medium text-slate-600">
                              {normalizedMarkerLibrarySearch
                                ? "Toutes les catégories"
                                : getMarkerCategoryLabel(
                                    markerLibraryCategoryId,
                                  )}
                            </span>
                          </div>

                          {markerLibraryOptions.length > 0 ? (
                            <div className="max-h-[22rem] overflow-y-auto pr-1">
                              <div className="grid grid-cols-4 gap-2">
                                {markerLibraryOptions.slice(0, visibleMarkerLibraryCount).map((option) => {
                                  const currentSymbol =
                                    getFeatureMarkerSymbol(feature);
                                  const isSelected =
                                    currentSymbol.type === "builtin" &&
                                    currentSymbol.id === option.id;

                                  return (
                                    <button
                                      key={option.id}
                                      type="button"
                                      onClick={() => replaceBuiltinMarker(feature, option.id)}
                                      title={option.label}
                                      aria-pressed={isSelected}
                                      className={[
                                        "flex min-h-[5.25rem] flex-col items-center justify-center gap-1 rounded-xl border px-1.5 py-2 text-center transition",
                                        isSelected
                                          ? "border-blue-500 bg-blue-50 text-blue-700 ring-2 ring-blue-100"
                                          : "border-slate-200 bg-white text-slate-700",
                                      ].join(" ")}
                                    >
                                      <MarkerVisualPreview
                                        feature={feature}
                                        symbol={{ type: "builtin", id: option.id }}
                                        size={30}
                                        library
                                      />
                                      <span className="line-clamp-2 text-[9px] font-medium leading-tight">
                                        {option.label}
                                      </span>
                                    </button>
                                  );
                                })}
                              </div>
                              {visibleMarkerLibraryCount < markerLibraryOptions.length && (
                                <button type="button" className="mt-2 w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs"
                                  onClick={() => setVisibleMarkerLibraryCount((count) => count + MARKER_LIBRARY_PAGE_SIZE)}>
                                  Afficher plus de symboles
                                </button>
                              )}
                            </div>
                          ) : (
                            <div className="rounded-lg border border-dashed border-slate-300 bg-white px-3 py-6 text-center text-xs text-slate-500">
                              Aucun marqueur ne correspond à cette recherche.
                            </div>
                          )}

                          <div className="border-t border-slate-200 pt-3">
                            <CustomMarkerLibrary
                              selectionOnly
                              selectedSymbol={getFeatureMarkerSymbol(feature)}
                              onSelect={(symbol) => {
                                updateScopedStyle(
                                  feature,
                                  (currentFeature) => ({
                                    ...currentFeature,
                                    properties: {
                                      ...currentFeature.properties,
                                      symbol,
                                    },
                                  }),
                                );
                              }}
                            />
                          </div>
                        </div>
                      ) : null}
                    </div>
                  )}
                </fieldset>
              </li>
            ))}
            </ul>

            {effectivePanelMode === "all" && filteredFeatures.length > OBJECTS_PANEL_PAGE_SIZE ? (
              <div className="mt-3 flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2 py-2 text-[11px] text-slate-600">
                <button
                  type="button"
                  disabled={safePageIndex === 0}
                  onClick={() => setPageIndex((current) => Math.max(0, current - 1))}
                  className="rounded-md border border-slate-200 bg-white px-2 py-1 font-bold transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Précédent
                </button>
                <span className="font-semibold tabular-nums">
                  Page {safePageIndex + 1}/{pageCount} · {filteredFeatures.length} objet(s)
                </span>
                <button
                  type="button"
                  disabled={safePageIndex >= pageCount - 1}
                  onClick={() =>
                    setPageIndex((current) => Math.min(pageCount - 1, current + 1))
                  }
                  className="rounded-md border border-slate-200 bg-white px-2 py-1 font-bold transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Suivant
                </button>
              </div>
            ) : null}
              </>
            )}
          </>
        )}
      </div>
    </aside>
  );
}
