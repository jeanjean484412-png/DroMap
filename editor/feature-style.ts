export type DroMapDashStyle = "solid" | "dashed" | "dotted";

type FeatureWithStyle = {
  properties?: {
    symbol?: unknown;
    style?: {
      weight?: number;
      dashStyle?: string;
      dashLength?: number;
      dashGap?: number;
      markerSize?: number;
      renderScale?: number;
      geoJsonPoint?: boolean;
    };
  };
};

export const DROMAP_DASH_STYLES: {
  value: DroMapDashStyle;
  label: string;
}[] = [
  { value: "solid", label: "Plein" },
  { value: "dashed", label: "Tirets" },
  { value: "dotted", label: "Pointillés" },
];

export const DEFAULT_MARKER_SIZE = 18;
export const MIN_MARKER_SIZE = 8;
export const MAX_MARKER_SIZE = 800;
export const MIN_CUSTOM_MARKER_SIZE = 2;
export const MAX_GEOJSON_STROKE_WEIGHT = 24;

export type MarkerSizeLimits = {
  min: number;
  max: number;
};

export function getMarkerSizeLimitsForSymbol(
  symbol: unknown,
): MarkerSizeLimits {
  const symbolType =
    symbol && typeof symbol === "object" && "type" in symbol
      ? (symbol as { type?: unknown }).type
      : null;
  const isCustomMarker =
    symbolType === "custom-svg" ||
    symbolType === "custom-image" ||
    symbolType === "ai-generated" ||
    symbolType === "drawn";

  return {
    min: isCustomMarker ? MIN_CUSTOM_MARKER_SIZE : MIN_MARKER_SIZE,
    max: MAX_MARKER_SIZE,
  };
}

export function getFeatureMarkerSizeLimits(
  feature: FeatureWithStyle,
): MarkerSizeLimits {
  if (isGeoJsonPointMarker(feature)) return { min: 4, max: MAX_MARKER_SIZE };
  return getMarkerSizeLimitsForSymbol(feature.properties?.symbol);
}

export function isGeoJsonPointMarker(feature: FeatureWithStyle) {
  const symbol = feature.properties?.symbol;
  return feature.properties?.style?.geoJsonPoint === true &&
    typeof symbol === "object" && symbol !== null && "type" in symbol &&
    symbol.type === "builtin" && "id" in symbol && symbol.id === "circle";
}

export function clampMarkerSizeForSymbol(
  value: number,
  symbol: unknown,
): number {
  const { min, max } = getMarkerSizeLimitsForSymbol(symbol);
  const safeValue = Number.isFinite(value) ? value : DEFAULT_MARKER_SIZE;
  return Math.min(max, Math.max(min, safeValue));
}

export function getFeatureDashStyle(feature: FeatureWithStyle): DroMapDashStyle {
  const rawValue = feature.properties?.style?.dashStyle;

  if (rawValue === "dashed" || rawValue === "dotted" || rawValue === "solid") {
    return rawValue;
  }

  return "solid";
}

export function getCssBorderStyle(feature: FeatureWithStyle) {
  const dashStyle = getFeatureDashStyle(feature);

  if (dashStyle === "dashed") return "dashed";
  if (dashStyle === "dotted") return "dotted";

  return "solid";
}

export const MIN_DASH_LENGTH = 2;
export const MAX_DASH_LENGTH = 48;
export const MIN_DASH_GAP = 2;
export const MAX_DASH_GAP = 48;
export const DEFAULT_DASH_LENGTH = 12;
export const DEFAULT_DASH_GAP = 8;
export const DEFAULT_DOT_GAP = 8;

export function getFeatureDashLength(feature: FeatureWithStyle): number {
  const weight = Number(feature.properties?.style?.weight ?? 2);
  const rawValue = Number(feature.properties?.style?.dashLength);
  const fallback = Math.max(DEFAULT_DASH_LENGTH, weight * 4);

  if (!Number.isFinite(rawValue)) {
    return Math.min(MAX_DASH_LENGTH, Math.max(MIN_DASH_LENGTH, fallback));
  }

  return Math.min(MAX_DASH_LENGTH, Math.max(MIN_DASH_LENGTH, rawValue));
}

export function getFeatureDashGap(feature: FeatureWithStyle): number {
  const weight = Number(feature.properties?.style?.weight ?? 2);
  const rawValue = Number(feature.properties?.style?.dashGap);
  const fallback =
    getFeatureDashStyle(feature) === "dotted"
      ? Math.max(DEFAULT_DOT_GAP, weight * 2.8)
      : Math.max(DEFAULT_DASH_GAP, weight * 2.2);

  if (!Number.isFinite(rawValue)) {
    return Math.min(MAX_DASH_GAP, Math.max(MIN_DASH_GAP, fallback));
  }

  return Math.min(MAX_DASH_GAP, Math.max(MIN_DASH_GAP, rawValue));
}

export function getLeafletDashArray(
  feature: FeatureWithStyle,
): string | undefined {
  const dashStyle = getFeatureDashStyle(feature);

  if (dashStyle === "solid") {
    return undefined;
  }

  if (dashStyle === "dashed") {
    return `${getFeatureDashLength(feature)} ${getFeatureDashGap(feature)}`;
  }

  return `0.001 ${getFeatureDashGap(feature)}`;
}

export function getFeatureMarkerSize(feature: FeatureWithStyle): number {
  const rawValue = Number(feature.properties?.style?.markerSize);
  const renderScale = Number(feature.properties?.style?.renderScale);

  if (!Number.isFinite(rawValue)) {
    return DEFAULT_MARKER_SIZE;
  }

  if (Number.isFinite(renderScale)) {
    return Math.min(4096, Math.max(0.5, rawValue));
  }

  const { min, max } = getFeatureMarkerSizeLimits(feature);
  return Math.min(max, Math.max(min, rawValue));
}
export function getSharedSizeRange(
  reference: number,
  sizes: readonly { size: number; min: number; max: number }[],
) {
  return sizes.reduce((range, { size, min, max }) => ({
    min: Math.max(range.min, min + reference - size),
    max: Math.min(range.max, max + reference - size),
  }), { min: -Infinity, max: Infinity });
}
