"use client";

import type { DivIcon, Icon, IconOptions } from "leaflet";
import type {
  DroMapFeature,
  DroMapMarkerBuiltinSymbol,
  DroMapMarkerSymbol,
} from "@/lib/dromap/feature";
import { getFeatureMarkerSize, isGeoJsonPointMarker, MAX_GEOJSON_STROKE_WEIGHT } from "./feature-style";
import { getCustomMarkerById } from "@/stores/editor-custom-markers";
import { DEFAULT_NATO_SYMBOL_STROKE_WIDTH, getNatoAmplifier, getNatoFillOpacity, getNatoMarkerDefaultColor, isNatoLibrarySymbol, isNatoMissionSymbol, MIN_NATO_SYMBOL_STROKE_WIDTH, NATO_AFFILIATIONS, supportsNatoEchelon, type NatoMissionStyle, type NatoUnitStyle } from "@/lib/dromap/nato-marker-style";
import { getNatoMissionGeometry } from "./nato-marker-symbols";
import { getCustomMarkerCanvasImage } from "./custom-marker-rendering";
import { getCachedMarkerHitArea, loadMarkerHitArea, MARKER_HIT_AREA_SIZE } from "./custom-marker-hit-area";
import { sanitizeMarkerSvg } from "@/lib/dromap/safe-marker-svg";

import { BUILTIN_MARKER_METADATA, COMMON_MARKER_NODES, DROMAP_MARKER_SYMBOL_CATEGORIES, FIXED_COLOR_MARKER_IDS, type DroMapMarkerSymbolOption, type TablerNode } from "./marker-symbol-data";
export { DROMAP_MARKER_SYMBOL_CATEGORIES } from "./marker-symbol-data";
export type { DroMapMarkerSymbolCategoryId, DroMapMarkerSymbolOption } from "./marker-symbol-data";

type FeatureWithMarkerSymbol = {
  properties?: {
    style?: NatoUnitStyle & NatoMissionStyle & {
      color?: string;
      opacity?: number;
      clusterBadge?: import("@/lib/dromap/marker-clusters").ClusterBadge;
      markerSize?: number;
      weight?: number;
      markerFilled?: boolean;
      fillOpacity?: number;
      markerRotation?: number;
      renderScale?: number;
      geoJsonPoint?: boolean;
    };
    symbol?: unknown;
    compositionLegend?: unknown;
  };
};

type MarkerSymbolHtmlOptions = {
  size?: number;
  legendArtwork?: boolean;
  interactiveShape?: boolean;
};

type DrawMarkerSymbolOptions = {
  strokeColor?: string;
  shadow?: boolean;
  legendArtwork?: boolean;
};

type LeafletMarkerIcon = DivIcon | Icon<IconOptions>;

type LeafletLike = {
  divIcon: (options: {
    className?: string;
    iconSize?: [number, number];
    iconAnchor?: [number, number];
    html?: string;
  }) => LeafletMarkerIcon;
};

export const DEFAULT_MARKER_SYMBOL: DroMapMarkerSymbol = {
  type: "builtin",
  id: "circle",
};

export function getMarkerSymbolCategoryLabel(categoryId: string) {
  return (
    DROMAP_MARKER_SYMBOL_CATEGORIES.find(
      (category) => category.id === categoryId,
    )?.label ?? "Autres"
  );
}

export function getMarkerSymbolOptionFullLabel(
  option: DroMapMarkerSymbolOption,
) {
  return `${getMarkerSymbolCategoryLabel(option.categoryId)} — ${option.label}`;
}

let catalog: typeof import("./marker-symbol-catalog") | undefined;
let catalogPromise: Promise<typeof import("./marker-symbol-catalog")> | undefined;
const catalogListeners = new Set<() => void>();

export function subscribeMarkerCatalog(listener: () => void) {
  catalogListeners.add(listener);
  return () => { catalogListeners.delete(listener); };
}

export function getLoadedMarkerCatalog() {
  return catalog;
}

export function loadMarkerSymbolCatalog() {
  catalogPromise ??= import("./marker-symbol-catalog").then((loaded) => {
    catalog = loaded;
    for (const listener of catalogListeners) listener();
    return loaded;
  }).catch((error: unknown) => {
    catalogPromise = undefined;
    throw error;
  });
  return catalogPromise;
}

export function getBuiltinMarkerCategoryId(id: string) {
  return BUILTIN_MARKER_METADATA.get(id)?.[1];
}

export function getNatoUnitVariants(id: string) {
  if (!supportsNatoEchelon(id) || !BUILTIN_MARKER_METADATA.has(id)) return [];
  return NATO_AFFILIATIONS.flatMap(({ code, label, color }) => {
    // Seul le quatrième chiffre du SIDC change. Le reste identifie l’unité et ses modificateurs.
    const variantId = id.slice(0, 8) + code + id.slice(9);
    return BUILTIN_MARKER_METADATA.has(variantId) ? [{ id: variantId, label, color }] : [];
  });
}

export type NatoUnitVariant = ReturnType<typeof getNatoUnitVariants>[number];

export function markerSymbolNeedsCatalog(symbol: DroMapMarkerSymbol) {
  return symbol.type === "builtin" && BUILTIN_MARKER_METADATA.has(symbol.id) && !COMMON_MARKER_NODES.has(symbol.id);
}

export function featureNeedsMarkerSymbolCatalog(feature: DroMapFeature) {
  return (feature.properties.type === "marker" && markerSymbolNeedsCatalog(getFeatureMarkerSymbol(feature))) ||
    (feature.properties.lineAttachments?.some(({ decoration }) => decoration?.type === "marker" &&
      !!decoration.symbolId && markerSymbolNeedsCatalog({ type: "builtin", id: decoration.symbolId })) ?? false);
}

function getBuiltinMarkerNodes(id: string) {
  return COMMON_MARKER_NODES.get(id) ?? catalog?.BUILTIN_MARKER_NODES.get(id) ?? COMMON_MARKER_NODES.get("circle");
}

const FILLABLE_MARKER_SYMBOL_IDS = new Set<DroMapMarkerBuiltinSymbol>([
  "circle",
  "square",
  "square-rounded",
  "diamond",
  "triangle",
  "triangle-inverted",
  "star",
  "navigation",
  "hexagon-marker",
  "pentagon-marker",
  "octagon-marker",
]);

export function markerSymbolSupportsStrokeWeight(
  symbolId: DroMapMarkerBuiltinSymbol,
) {
  return !symbolId.startsWith("pinhead-") && markerSymbolSupportsColor(symbolId) && BUILTIN_MARKER_METADATA.has(symbolId);
}

export function markerSymbolSupportsColor(id: string) {
  return !id.startsWith("country-flag-") && !FIXED_COLOR_MARKER_IDS.has(id);
}

function getCountryFlagArtwork(id: string) {
  return id.startsWith("country-flag-") ? catalog?.COUNTRY_FLAG_ARTWORK[id.slice("country-flag-".length)] : undefined;
}

const countryFlagImages = new Map<string, HTMLImageElement>();

export async function preloadCountryFlagImages(features: readonly DroMapFeature[]) {
  const ids = new Set<string>();
  for (const feature of features) {
    const symbol = getFeatureMarkerSymbol(feature);
    if (symbol.type === "builtin" && symbol.id.startsWith("country-flag-")) ids.add(symbol.id);
    for (const { decoration } of feature.properties.lineAttachments ?? []) {
      if (decoration?.type === "marker" && decoration.symbolId?.startsWith("country-flag-")) ids.add(decoration.symbolId);
    }
  }
  if (!ids.size) return;
  await loadMarkerSymbolCatalog();
  await Promise.all([...ids].map(async (id) => {
    const artwork = getCountryFlagArtwork(id);
    if (!artwork) return;
    let img = countryFlagImages.get(id);
    if (!img) {
      img = new Image();
      img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1024" height="1024" viewBox="0 0 24 24">${artwork}</svg>`)}`;
      countryFlagImages.set(id, img);
    }
    try {
      await img.decode();
    } catch (error) {
      countryFlagImages.delete(id);
      throw error;
    }
  }));
}

export function markerSymbolSupportsFill(symbolId: DroMapMarkerBuiltinSymbol) {
  return FILLABLE_MARKER_SYMBOL_IDS.has(symbolId) || supportsNatoEchelon(symbolId);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function clamp(value: number, min: number, max: number) {
  if (!Number.isFinite(value)) {
    return min;
  }

  return Math.min(Math.max(value, min), max);
}

function safeColor(value: unknown, fallback = "#000000") {
  if (typeof value !== "string") {
    return fallback;
  }

  if (/^#[0-9a-fA-F]{6}$/.test(value)) {
    return value;
  }

  return fallback;
}

function safeOpacity(value: unknown) {
  return clamp(Number(value ?? 1), 0, 1);
}

function safeBuiltinSymbolId(value: unknown): DroMapMarkerBuiltinSymbol {
  if (typeof value !== "string") {
    return "circle";
  }

  if (BUILTIN_MARKER_METADATA.has(value as DroMapMarkerBuiltinSymbol)) {
    return value as DroMapMarkerBuiltinSymbol;
  }

  return "circle";
}

export function getFeatureMarkerSymbol(
  feature: FeatureWithMarkerSymbol,
): DroMapMarkerSymbol {
  const rawSymbol = feature.properties?.symbol;

  if (!isRecord(rawSymbol)) {
    return DEFAULT_MARKER_SYMBOL;
  }

  if (rawSymbol.type === "builtin") {
    return {
      type: "builtin",
      id: safeBuiltinSymbolId(rawSymbol.id),
    };
  }

  if (
    rawSymbol.type === "custom-svg" ||
    rawSymbol.type === "custom-image" ||
    rawSymbol.type === "ai-generated" ||
    rawSymbol.type === "drawn"
  ) {
    const id = typeof rawSymbol.id === "string" ? rawSymbol.id : "";

    if (id.trim().length > 0) {
      return {
        type: rawSymbol.type,
        id,
      };
    }
  }

  return DEFAULT_MARKER_SYMBOL;
}

export function isRotatableMarkerFeature(
  feature: FeatureWithMarkerSymbol,
) {
  const symbol = getFeatureMarkerSymbol(feature);
  return symbol.type === "drawn" || symbol.type === "custom-image" ||
    (symbol.type === "builtin" && (isNatoMissionSymbol(symbol.id) || !!feature.properties?.compositionLegend));
}

export function getFeatureMarkerRotation(feature: FeatureWithMarkerSymbol) {
  if (!isRotatableMarkerFeature(feature)) return 0;
  const rawValue = Number(feature.properties?.style?.markerRotation ?? 0);
  if (!Number.isFinite(rawValue)) return 0;
  let rotation = rawValue;
  while (rotation > 180) rotation -= 360;
  while (rotation < -180) rotation += 360;
  return rotation;
}

export function getMarkerSymbolLabel(feature: FeatureWithMarkerSymbol) {
  const symbol = getFeatureMarkerSymbol(feature);

  if (symbol.type !== "builtin") {
    const customMarker = getCustomMarkerById(symbol.id);

    if (customMarker) {
      return customMarker.name;
    }

    if (symbol.type === "custom-svg") return "Symbole importé";
    if (symbol.type === "custom-image") return "Image importée";
    if (symbol.type === "ai-generated") return "Symbole IA";
    if (symbol.type === "drawn") return "Symbole dessiné";

    return "Symbole personnalisé";
  }

  return BUILTIN_MARKER_METADATA.get(symbol.id)?.[0] ?? "Cercle";
}

function getMarkerColor(feature: FeatureWithMarkerSymbol) {
  const symbol = getFeatureMarkerSymbol(feature);
  return safeColor(feature.properties?.style?.color, symbol.type === "builtin" ? getNatoMarkerDefaultColor(symbol.id) : undefined);
}

function getMarkerOpacity(feature: FeatureWithMarkerSymbol) {
  return safeOpacity(feature.properties?.style?.opacity);
}

function getMarkerSymbolSize(
  feature: FeatureWithMarkerSymbol,
  options?: MarkerSymbolHtmlOptions,
) {
  /*
   * Une taille fournie explicitement correspond à une taille de rendu déjà
   * calculée par la carte, la preview ou la légende. Elle ne doit jamais être
   * rabattue sur l'ancien plafond historique de 120 px : le layout réserverait
   * alors la bonne place, mais le SVG resterait visuellement trop petit.
   */
  if (options?.size !== undefined) {
    const explicitSize = Number(options.size);

    return clamp(
      Math.round((Number.isFinite(explicitSize) ? explicitSize : 24) * 100) /
        100,
      0.5,
      4096,
    );
  }

  const rawSize = getFeatureMarkerSize(feature);
  const renderScale = Number(feature.properties?.style?.renderScale);

  if (isGeoJsonPointMarker(feature)) return rawSize;

  if (Number.isFinite(renderScale)) {
    return clamp(Math.round(rawSize * 100) / 100, 0.5, 4096);
  }

  return clamp(Math.round(rawSize), 8, 120);
}

function getMarkerStrokeWeight(feature: FeatureWithMarkerSymbol) {
  const rawValue = Number(feature.properties?.style?.weight);
  const symbol = getFeatureMarkerSymbol(feature);
  const nato = symbol.type === "builtin" && isNatoLibrarySymbol(symbol.id);

  if (!Number.isFinite(rawValue)) {
    return nato ? DEFAULT_NATO_SYMBOL_STROKE_WIDTH : 7;
  }

  const weight = symbol.type === "builtin" && getNatoMarkerDefaultColor(symbol.id)
    ? rawValue
    : Math.round(rawValue);
  return clamp(weight, nato ? MIN_NATO_SYMBOL_STROKE_WIDTH : 3, 13);
}

function getMarkerFilled(feature: FeatureWithMarkerSymbol) {
  const symbol = getFeatureMarkerSymbol(feature);

  if (symbol.type !== "builtin") {
    return false;
  }

  return (
    markerSymbolSupportsFill(symbol.id) &&
    feature.properties?.style?.markerFilled === true
  );
}

function getTablerStrokeWidth(feature: FeatureWithMarkerSymbol) {
  const symbol = getFeatureMarkerSymbol(feature);
  const divisor = getBuiltinMarkerCategoryId(symbol.id) === "nato-missions" ? 7 : 3.5;
  return Number((getMarkerStrokeWeight(feature) / divisor).toFixed(2));
}

function getGeoJsonPointStrokeWidth(feature: FeatureWithMarkerSymbol, size: number) {
  const style = feature.properties?.style;
  const scale = style?.renderScale ?? 1;
  const weight = clamp(style?.weight ?? 2, 1, MAX_GEOJSON_STROKE_WEIGHT);
  return weight * size * scale / getFeatureMarkerSize(feature);
}

function escapeSvgAttribute(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function nodeToSvg(node: TablerNode, color: string) {
  if (node.tag === "path") {
    const dash = node.dash ? ` stroke-dasharray="${node.dash.join(" ")}" stroke-linecap="butt"` : "";
    return `<path d="${escapeSvgAttribute(node.d)}"${node.solid ? ` fill="${escapeSvgAttribute(node.fixedColor ?? color)}" stroke="none"` : dash} />`;
  }

  if (node.tag === "text") {
    const anchor = node.align === "left" ? "start" : node.align === "right" ? "end" : "middle";
    return `<text x="${node.x}" y="${node.y}" font-family="Arial,sans-serif" font-size="${node.size}" font-weight="bold" text-anchor="${anchor}" dominant-baseline="central" fill="${escapeSvgAttribute(color)}" stroke="none">${escapeSvgAttribute(node.value)}</text>`;
  }

  if (node.tag === "line") {
    return `<line x1="${node.x1}" y1="${node.y1}" x2="${node.x2}" y2="${node.y2}" />`;
  }

  if (node.tag === "polyline" || node.tag === "polygon") {
    return `<${node.tag} points="${escapeSvgAttribute(node.points)}" />`;
  }

  if (node.tag === "circle") {
    return `<circle cx="${node.cx}" cy="${node.cy}" r="${node.r}" />`;
  }

  if (node.tag === "rect") {
    const rx = node.rx ?? 0;
    const ry = node.ry ?? rx;
    return `<rect x="${node.x}" y="${node.y}" width="${node.width}" height="${node.height}" rx="${rx}" ry="${ry}" />`;
  }

  if (node.tag === "ellipse") {
    return `<ellipse cx="${node.cx}" cy="${node.cy}" rx="${node.rx}" ry="${node.ry}" />`;
  }

  return "";
}

function wrapFilledMarkerSvgShape(shape: string, color: string) {
  if (!shape) {
    return "";
  }

  return `<g fill="${escapeSvgAttribute(color)}" stroke="none">${shape}</g>`;
}

function getFilledBuiltinSvgShape(
  symbolId: DroMapMarkerBuiltinSymbol,
  color: string,
) {
  if (symbolId === "circle") {
    return wrapFilledMarkerSvgShape(`<circle cx="12" cy="12" r="9" />`, color);
  }

  if (symbolId === "square") {
    return wrapFilledMarkerSvgShape(
      `<rect x="3" y="3" width="18" height="18" rx="2" ry="2" />`,
      color,
    );
  }

  if (symbolId === "square-rounded") {
    return wrapFilledMarkerSvgShape(
      `<path d="M12 3c7.2 0 9 1.8 9 9c0 7.2 -1.8 9 -9 9c-7.2 0 -9 -1.8 -9 -9c0 -7.2 1.8 -9 9 -9" />`,
      color,
    );
  }

  if (symbolId === "diamond") {
    return wrapFilledMarkerSvgShape(
      `<path d="M12 3l9 9l-9 9l-9 -9l9 -9" />`,
      color,
    );
  }

  if (symbolId === "triangle") {
    return wrapFilledMarkerSvgShape(
      `<path d="M10.363 3.591l-8.106 13.534a1.914 1.914 0 0 0 1.636 2.871h16.214a1.914 1.914 0 0 0 1.636 -2.87l-8.106 -13.536a1.914 1.914 0 0 0 -3.274 0" />`,
      color,
    );
  }

  if (symbolId === "triangle-inverted") {
    return wrapFilledMarkerSvgShape(
      `<path d="M10.363 20.405l-8.106 -13.534a1.914 1.914 0 0 1 1.636 -2.871h16.214a1.914 1.914 0 0 1 1.636 2.871l-8.106 13.534a1.914 1.914 0 0 1 -3.274 0" />`,
      color,
    );
  }

  if (symbolId === "star") {
    return wrapFilledMarkerSvgShape(
      `<path d="M12 17.75l-6.172 3.245l1.179 -6.873l-5 -4.867l6.9 -1l3.086 -6.253l3.086 6.253l6.9 1l-5 4.867l1.179 6.873l-6.158 -3.245" />`,
      color,
    );
  }

  if (symbolId === "navigation") {
    return wrapFilledMarkerSvgShape(
      `<path d="M12 2l8 20l-8 -3l-8 3l8 -20" />`,
      color,
    );
  }

  if (symbolId === "hexagon-marker") {
    return wrapFilledMarkerSvgShape(
      `<path d="M19.875 6.27a2.225 2.225 0 0 1 1.125 1.948v7.284c0 .809 -.443 1.555 -1.158 1.948l-6.75 4.27a2.269 2.269 0 0 1 -2.184 0l-6.75 -4.27a2.225 2.225 0 0 1 -1.158 -1.948v-7.285c0 -.809 .443 -1.554 1.158 -1.947l6.75 -3.98a2.33 2.33 0 0 1 2.25 0l6.75 3.98h-.033" />`,
      color,
    );
  }

  if (symbolId === "pentagon-marker") {
    return wrapFilledMarkerSvgShape(
      `<path d="M13.163 2.168l8.021 5.828c.694 .504 .984 1.397 .719 2.212l-3.064 9.43a1.978 1.978 0 0 1 -1.881 1.367h-9.916a1.978 1.978 0 0 1 -1.881 -1.367l-3.064 -9.43a1.978 1.978 0 0 1 .719 -2.212l8.021 -5.828a1.978 1.978 0 0 1 2.326 0" />`,
      color,
    );
  }

  if (symbolId === "octagon-marker") {
    return wrapFilledMarkerSvgShape(
      `<path d="M12.802 2.165l5.575 2.389c.48 .206 .863 .589 1.07 1.07l2.388 5.574c.22 .512 .22 1.092 0 1.604l-2.389 5.575c-.206 .48 -.589 .863 -1.07 1.07l-5.574 2.388c-.512 .22 -1.092 .22 -1.604 0l-5.575 -2.389a2.036 2.036 0 0 1 -1.07 -1.07l-2.388 -5.574a2.036 2.036 0 0 1 0 -1.604l2.389 -5.575c.206 -.48 .589 -.863 1.07 -1.07l5.574 -2.388a2.036 2.036 0 0 1 1.604 0" />`,
      color,
    );
  }

  return "";
}

function getBuiltinSvgShape(
  symbolId: DroMapMarkerBuiltinSymbol,
  filled = false,
  color = "#000000",
  style?: NatoUnitStyle & NatoMissionStyle & { fillOpacity?: number },
  strokeWidth = 1.8,
  legendArtwork = false,
) {
  const flag = getCountryFlagArtwork(symbolId);
  if (flag) return flag;
  const nodes = getNatoMissionGeometry(symbolId, legendArtwork ? undefined : style)?.nodes ?? getBuiltinMarkerNodes(symbolId);

  if (!nodes) {
    return "";
  }

  const outlineShape = `<g fill="none">${nodes.map((node) => nodeToSvg(node, color)).join("")}</g>`;
  const frame = nodes.find((node) => node.tag === "path" && node.frame);
  const filledShape = !filled ? "" : frame?.tag === "path"
    ? `<path d="${escapeSvgAttribute(frame.d)}" fill="${escapeSvgAttribute(color)}" fill-opacity="${getNatoFillOpacity(style?.fillOpacity)}" stroke="none" />`
    : getFilledBuiltinSvgShape(symbolId, color);
  const body = `${filledShape}${outlineShape}`;
  const amplifier = getNatoAmplifier(symbolId, style, frame?.tag === "path" ? frame : undefined, strokeWidth);
  if (!amplifier) return body;
  const marks = amplifier.markPaths.map((node) => nodeToSvg({ tag: "path", ...node }, color)).join("");
  const labels = legendArtwork ? "" : amplifier.labels.map(({ field, value, x, y, size, align }) =>
    `<text data-nato-field="${field}" x="${x}" y="${y}" font-family="Arial,sans-serif" font-size="${size}" font-weight="bold" text-anchor="${align === "left" ? "start" : "end"}" dominant-baseline="central" fill="${escapeSvgAttribute(color)}" stroke="none">${escapeSvgAttribute(value)}</text>`).join("");
  return `<g transform="translate(${amplifier.left} ${amplifier.top}) scale(${amplifier.scale})">${body}</g><g stroke-width="${amplifier.markStrokeWidth}">${marks}</g>${labels}`;
}

/** Same catalog geometry as the map, embedded as vector paths in compositions. */
export function getBuiltinMarkerCompositionSvg(symbolId: string, color: string) {
  const safeColor = /^#[0-9a-f]{6}$/i.test(color) ? color : "#194858";
  const strokeWidth = isNatoLibrarySymbol(symbolId)
    ? Number((DEFAULT_NATO_SYMBOL_STROKE_WIDTH / 3.5).toFixed(2))
    : getBuiltinMarkerCategoryId(symbolId) === "nato-missions" ? 1 : 1.8;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="${safeColor}" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round">${getBuiltinSvgShape(symbolId, false, safeColor, undefined, strokeWidth)}</svg>`;
}

function escapeHtmlAttribute(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function getInlineDrawnMarkerSvg(dataUrl: string, size: number) {
  if (!dataUrl.startsWith("data:image/svg+xml")) return null;

  try {
    const separatorIndex = dataUrl.indexOf(",");
    if (separatorIndex < 0) return null;
    const encoded = dataUrl.slice(separatorIndex + 1);
    const svgMarkup = sanitizeMarkerSvg(decodeURIComponent(encoded));
    if (!svgMarkup) return null;
    const openingMatch = svgMarkup.match(/<svg\b([^>]*)>/i);
    if (!openingMatch) return null;
    const viewBoxMatch = openingMatch[1].match(/viewBox=["']([^"']+)["']/i);
    const viewBox = viewBoxMatch?.[1] ?? "0 0 512 512";
    const body = svgMarkup
      .replace(/^[\s\S]*?<svg\b[^>]*>/i, "")
      .replace(/<\/svg>\s*$/i, "");

    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${escapeHtmlAttribute(viewBox)}" width="${size}" height="${size}" preserveAspectRatio="xMidYMid meet" style="display:block;width:${size}px;height:${size}px;overflow:visible;filter:drop-shadow(0 1px 3px rgba(0,0,0,0.30));pointer-events:none;user-select:none">${body}</svg>`;
  } catch {
    return null;
  }
}

const heatTicks = [0, 25, 50, 75, 100];

function clusterPath(shape: string, radius: number) {
  const edges = shape === "triangle" ? 3 : shape === "diamond" ? 4 : shape === "hexagon" ? 6 : 0;
  if (!edges) return "";
  return Array.from({length: edges}, (_, i) => {
    const angle = 2 * Math.PI * i / edges;
    return (i ? "L" : "M") + radius * Math.sin(angle) + " " + (-radius * Math.cos(angle));
  }).join(" ") + "Z";
}

export function getMarkerSymbolHtml(
  feature: FeatureWithMarkerSymbol,
  options?: MarkerSymbolHtmlOptions,
) {
  const symbol = getFeatureMarkerSymbol(feature);
  const color = getMarkerColor(feature);
  const opacity = getMarkerOpacity(feature);
  const size = getMarkerSymbolSize(feature, options);
  const badge = feature.properties?.style?.clusterBadge;
  if (badge) {
    const count = Number(badge.count);
    const font = Math.min(42, 128 / String(count).length);
    const w = Number(badge.width) * 100;
    if (badge.heat) {
      const stops = badge.heat.colors.map((hex, i) =>
        `<stop offset="${i * 50}%" stop-color="${escapeSvgAttribute(hex)}"/>`).join("");
      const id = "density-" + badge.heat.colors.join("").replace(/[^a-fA-F0-9]/g, "");
      const ticks = heatTicks.map(value => {
        const x = 25 + value * 3.5;
        return `<path d="M${x} 39v9" stroke="currentColor" stroke-width="2"/>
          <text x="${x}" y="82" text-anchor="middle" font-family="Arial,sans-serif" font-size="26" fill="currentColor">${value}%</text>`;
      }).join("");
      return `<svg xmlns="http://www.w3.org/2000/svg" width="${size * 4}" height="${size}" viewBox="0 0 400 100">
        <defs><linearGradient id="${id}">${stops}</linearGradient></defs>
        <rect x="25" y="10" width="350" height="29" fill="url(#${id})"/>
        ${ticks}
      </svg>`;
    }
    const path = clusterPath(badge.shape, 50-w/2);
    const shape = path ? '<path transform="translate(50 50)" d="'+path+'"/>' :
      '<rect x="'+w/2+'" y="'+w/2+'" width="'+(100-w)+'" height="'+(100-w)+'" rx="'+(badge.shape === "square" ? 0 : 50)+'"/>';
    const triangle = badge.shape === "triangle";
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 100 100" opacity="${opacity}"><g fill="${escapeSvgAttribute(color)}" stroke="${escapeSvgAttribute(badge.outline)}" stroke-width="${w}" stroke-linejoin="round">${shape}</g>${badge.numbers ? `<text x="50" y="${triangle ? 58 : 50}" dominant-baseline="central" text-anchor="middle" font-family="Arial,sans-serif" font-weight="bold" font-size="${triangle ? font*.7 : font}" fill="${escapeSvgAttribute(badge.ink)}">${count}</text>` : ""}</svg>`;
  }
  if (isGeoJsonPointMarker(feature)) {
    const filled = getMarkerFilled(feature);
    const fill = filled ? escapeSvgAttribute(color) : "none";
    const stroke = Math.min(size / 2, getGeoJsonPointStrokeWidth(feature, size));
    return `<span aria-hidden="true" style="display:block;width:${size}px;height:${size}px">
      <svg width="${size}" height="${size}" style="display:block;overflow:visible" opacity="${opacity}">
        <circle cx="${size / 2}" cy="${size / 2}" r="${(size - stroke) / 2}" fill="${fill}"
          stroke="${escapeSvgAttribute(color)}" stroke-width="${stroke}"
        />
      </svg>
    </span>`;
  }
  const strokeWidth = getTablerStrokeWidth(feature);
  const filled = getMarkerFilled(feature);
  const rotation = options?.legendArtwork && isNatoMissionSymbol(symbol.id) ? 0 : getFeatureMarkerRotation(feature);

  if (symbol.type !== "builtin") {
    const customMarker = getCustomMarkerById(symbol.id);

    if (customMarker) {
      const legendDataUrl = options?.legendArtwork ? customMarker.legendDataUrl : undefined;
      const dataUrl = legendDataUrl ?? customMarker.dataUrl;
      const inlineSvg =
        customMarker.kind === "drawn"
          ? getInlineDrawnMarkerSvg(dataUrl, size)
          : null;
      const hitAreaSize = MARKER_HIT_AREA_SIZE;
      const hitPath = options?.interactiveShape
        ? getCachedMarkerHitArea(customMarker)?.path ?? `M0 0H${hitAreaSize}V${hitAreaSize}H0Z`
        : "";
      return `
        <span
          aria-hidden="true"
          style="
            position:relative;
            display:flex;
            align-items:center;
            justify-content:center;
            width:${size}px;
            height:${size}px;
            line-height:0;
            opacity:${opacity};
            transform:rotate(${legendDataUrl ? 0 : rotation}deg);
            transform-origin:center center;
          "
        >
          ${
            inlineSvg ??
            `<img
              src="${escapeHtmlAttribute(dataUrl)}"
              alt=""
              draggable="false"
              decoding="async"
              style="display:block;width:${size}px;height:${size}px;object-fit:contain;image-rendering:auto;filter:drop-shadow(0 1px 3px rgba(0,0,0,0.30));pointer-events:none;user-select:none;"
            />`
          }
          ${hitPath ? `<svg viewBox="0 0 ${hitAreaSize} ${hitAreaSize}" style="position:absolute;inset:0;width:100%;height:100%;overflow:visible;pointer-events:none">
            <path class="dromap-custom-marker-hit-target" d="${hitPath}" fill="transparent" stroke="transparent" stroke-width="6" stroke-linejoin="round" vector-effect="non-scaling-stroke" />
          </svg>` : ""}
        </span>
      `;
    }

    return getMarkerSymbolHtml(
      {
        properties: {
          style: feature.properties?.style,
          symbol: DEFAULT_MARKER_SYMBOL,
        },
      },
      options,
    );
  }

  return `
    <span
      aria-hidden="true"
      style="
        display:block;
        width:${size}px;
        height:${size}px;
        line-height:0;
        opacity:${opacity};
        ${rotation ? `transform:rotate(${rotation}deg);` : ""}
      "
    >
      <svg
        viewBox="0 0 24 24"
        width="${size}"
        height="${size}"
        fill="none"
        stroke="${escapeSvgAttribute(color)}"
        stroke-width="${strokeWidth}"
        stroke-linecap="round"
        stroke-linejoin="round"
        style="display:block;overflow:visible;filter:drop-shadow(0 1px 3px rgba(0,0,0,0.30));"
      >
        ${getBuiltinSvgShape(symbol.id, filled, color, feature.properties?.style, strokeWidth, options?.legendArtwork)}
      </svg>
    </span>
  `;
}

export function createMarkerLeafletIcon(
  feature: FeatureWithMarkerSymbol,
  leaflet: LeafletLike,
  options?: { interactiveShape?: boolean },
) {
  const markerSize = getFeatureMarkerSize(feature);
  const symbol = getFeatureMarkerSymbol(feature);
  const customMarker = options?.interactiveShape && symbol.type !== "builtin"
    ? getCustomMarkerById(symbol.id)
    : undefined;
  const icon = leaflet.divIcon({
    className: customMarker ? "dromap-marker-icon dromap-marker-outline-hitbox" : "dromap-marker-icon",
    iconSize: [markerSize, markerSize],
    iconAnchor: [markerSize / 2, markerSize / 2],
    html: getMarkerSymbolHtml(feature, { size: markerSize, interactiveShape: Boolean(customMarker) }),
  });
  if (customMarker && getCachedMarkerHitArea(customMarker) === undefined) {
    const createIcon = icon.createIcon.bind(icon);
    icon.createIcon = (oldIcon) => {
      const element = createIcon(oldIcon);
      const hitTarget = element.querySelector(".dromap-custom-marker-hit-target");
      void loadMarkerHitArea(customMarker).then((area) => {
        if (area) hitTarget?.setAttribute("d", area.path);
      });
      return element;
    };
  }
  return icon;
}

function parsePoints(points: string) {
  return points
    .trim()
    .split(/\s+/)
    .map((pair) => pair.split(",").map(Number))
    .filter(
      (pair): pair is [number, number] =>
        pair.length === 2 &&
        Number.isFinite(pair[0]) &&
        Number.isFinite(pair[1]),
    );
}

function drawNode(ctx: CanvasRenderingContext2D, node: TablerNode) {
  ctx.beginPath();

  if (node.tag === "path") {
    const path = new Path2D(node.d);
    if (node.solid) {
      if (node.fixedColor) ctx.fillStyle = node.fixedColor;
      ctx.fill(path);
    } else if (node.dash) {
      ctx.save();
      ctx.lineCap = "butt";
      ctx.setLineDash(node.dash);
      ctx.stroke(path);
      ctx.restore();
    } else {
      ctx.stroke(path);
    }
    return;
  }

  if (node.tag === "text") {
    ctx.font = `bold ${node.size}px Arial, sans-serif`;
    ctx.textAlign = node.align ?? "center";
    ctx.textBaseline = "middle";
    ctx.fillText(node.value, node.x, node.y);
    return;
  }

  if (node.tag === "line") {
    ctx.moveTo(node.x1, node.y1);
    ctx.lineTo(node.x2, node.y2);
    ctx.stroke();
    return;
  }

  if (node.tag === "polyline" || node.tag === "polygon") {
    const points = parsePoints(node.points);
    if (points.length === 0) return;

    ctx.moveTo(points[0][0], points[0][1]);
    for (const [x, y] of points.slice(1)) {
      ctx.lineTo(x, y);
    }
    if (node.tag === "polygon") {
      ctx.closePath();
    }
    ctx.stroke();
    return;
  }

  if (node.tag === "circle") {
    ctx.arc(node.cx, node.cy, node.r, 0, Math.PI * 2);
    ctx.stroke();
    return;
  }

  if (node.tag === "ellipse") {
    ctx.ellipse(node.cx, node.cy, node.rx, node.ry, 0, 0, Math.PI * 2);
    ctx.stroke();
    return;
  }

  if (node.tag === "rect") {
    const rx = node.rx ?? 0;
    if (rx > 0 && "roundRect" in ctx) {
      ctx.roundRect(node.x, node.y, node.width, node.height, rx);
    } else {
      ctx.rect(node.x, node.y, node.width, node.height);
    }
    ctx.stroke();
  }
}

function createFilledMarkerPath(symbolId: DroMapMarkerBuiltinSymbol) {
  const path = new Path2D();

  if (symbolId === "circle") {
    path.arc(12, 12, 9, 0, Math.PI * 2);
    return path;
  }

  if (symbolId === "square") {
    path.rect(3, 3, 18, 18);
    return path;
  }

  if (symbolId === "square-rounded") {
    return new Path2D(
      "M12 3c7.2 0 9 1.8 9 9c0 7.2 -1.8 9 -9 9c-7.2 0 -9 -1.8 -9 -9c0 -7.2 1.8 -9 9 -9",
    );
  }

  if (symbolId === "diamond") {
    path.moveTo(12, 3);
    path.lineTo(21, 12);
    path.lineTo(12, 21);
    path.lineTo(3, 12);
    path.closePath();
    return path;
  }

  if (symbolId === "triangle") {
    return new Path2D(
      "M10.363 3.591l-8.106 13.534a1.914 1.914 0 0 0 1.636 2.871h16.214a1.914 1.914 0 0 0 1.636 -2.87l-8.106 -13.536a1.914 1.914 0 0 0 -3.274 0",
    );
  }

  if (symbolId === "triangle-inverted") {
    return new Path2D(
      "M10.363 20.405l-8.106 -13.534a1.914 1.914 0 0 1 1.636 -2.871h16.214a1.914 1.914 0 0 1 1.636 2.871l-8.106 13.534a1.914 1.914 0 0 1 -3.274 0",
    );
  }

  if (symbolId === "star") {
    return new Path2D(
      "M12 17.75l-6.172 3.245l1.179 -6.873l-5 -4.867l6.9 -1l3.086 -6.253l3.086 6.253l6.9 1l-5 4.867l1.179 6.873l-6.158 -3.245",
    );
  }

  if (symbolId === "navigation") {
    return new Path2D("M12 2l8 20l-8 -3l-8 3l8 -20");
  }

  if (symbolId === "hexagon-marker") {
    return new Path2D(
      "M19.875 6.27a2.225 2.225 0 0 1 1.125 1.948v7.284c0 .809 -.443 1.555 -1.158 1.948l-6.75 4.27a2.269 2.269 0 0 1 -2.184 0l-6.75 -4.27a2.225 2.225 0 0 1 -1.158 -1.948v-7.285c0 -.809 .443 -1.554 1.158 -1.947l6.75 -3.98a2.33 2.33 0 0 1 2.25 0l6.75 3.98h-.033",
    );
  }

  if (symbolId === "pentagon-marker") {
    return new Path2D(
      "M13.163 2.168l8.021 5.828c.694 .504 .984 1.397 .719 2.212l-3.064 9.43a1.978 1.978 0 0 1 -1.881 1.367h-9.916a1.978 1.978 0 0 1 -1.881 -1.367l-3.064 -9.43a1.978 1.978 0 0 1 .719 -2.212l8.021 -5.828a1.978 1.978 0 0 1 2.326 0",
    );
  }

  if (symbolId === "octagon-marker") {
    return new Path2D(
      "M12.802 2.165l5.575 2.389c.48 .206 .863 .589 1.07 1.07l2.388 5.574c.22 .512 .22 1.092 0 1.604l-2.389 5.575c-.206 .48 -.589 .863 -1.07 1.07l-5.574 2.388c-.512 .22 -1.092 .22 -1.604 0l-5.575 -2.389a2.036 2.036 0 0 1 -1.07 -1.07l-2.388 -5.574a2.036 2.036 0 0 1 0 -1.604l2.389 -5.575c.206 -.48 .589 -.863 1.07 -1.07l5.574 -2.388a2.036 2.036 0 0 1 1.604 0",
    );
  }

  return null;
}

export function drawMarkerSymbolOnCanvas(
  ctx: CanvasRenderingContext2D,
  feature: FeatureWithMarkerSymbol,
  centerX: number,
  centerY: number,
  size: number,
  options?: DrawMarkerSymbolOptions,
) {
  const symbol = getFeatureMarkerSymbol(feature);
  const color = options?.strokeColor ?? getMarkerColor(feature);
  const opacity = getMarkerOpacity(feature);
  const badge = feature.properties?.style?.clusterBadge;
  if (badge) {
    const radius = size * (1 - badge.width) / 2;
    ctx.save();
    if (badge.heat) {
      ctx.translate(centerX - size * 2, centerY - size / 2);
      ctx.scale(size / 100, size / 100);
      const gradient = ctx.createLinearGradient(25, 0, 375, 0);
      badge.heat.colors.forEach((hex, i) => gradient.addColorStop(i / 2, hex));
      ctx.fillStyle = gradient;
      ctx.fillRect(25, 10, 350, 29);
      ctx.fillStyle = options?.strokeColor ?? "#1e293b";
      ctx.font = "26px Arial,sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "alphabetic";
      for (const value of heatTicks) {
        const x = 25 + value * 3.5;
        ctx.fillRect(x - 1, 39, 2, 9);
        ctx.fillText(value + "%", x, 82);
      }
      ctx.restore();
      return;
    }
    ctx.globalAlpha = opacity;
    ctx.translate(centerX,centerY);
    ctx.lineJoin = "round";
    const path = new Path2D(clusterPath(badge.shape, radius));
    if (badge.shape === "square") path.rect(-radius,-radius,2*radius,2*radius);
    if (badge.shape === "circle") path.arc(0,0,radius,0,Math.PI*2);
    ctx.fillStyle = color;
    ctx.fill(path);
    if (badge.width) {
      ctx.setLineDash([]);
      ctx.lineWidth = size * badge.width;
      ctx.strokeStyle = badge.outline;
      ctx.stroke(path);
    }
    if (badge.numbers) {
      const count = String(badge.count);
      ctx.font = "bold " + size * (badge.shape === "triangle" ? .7 : 1) * Math.min(.42, 1.28/count.length) + "px Arial,sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = badge.ink;
      ctx.fillText(count, 0, badge.shape === "triangle" ? size*.08 : 0);
    }
    ctx.restore();
    return;
  }
  if (isGeoJsonPointMarker(feature)) {
    const diameter = clamp(size, 0.5, 4096);
    ctx.save();
    ctx.globalAlpha = opacity;
    ctx.fillStyle = color;
    ctx.strokeStyle = color;
    const filled = getMarkerFilled(feature);
    const stroke = Math.min(diameter / 2, getGeoJsonPointStrokeWidth(feature, diameter));
    ctx.lineWidth = stroke;
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(centerX, centerY, (diameter - stroke) / 2, 0, Math.PI * 2);
    if (filled) ctx.fill();
    ctx.stroke();
    ctx.restore();
    return;
  }
  const strokeWidth = getTablerStrokeWidth(feature);
  const filled = getMarkerFilled(feature);
  const safeSize = clamp(size, 0.5, 4096);
  const scale = safeSize / 24;

  if (symbol.type !== "builtin") {
    const customMarker = getCustomMarkerById(symbol.id);
    const image = customMarker
      ? getCustomMarkerCanvasImage(customMarker, options?.legendArtwork)
      : null;

    if (image?.complete && image.naturalWidth > 0) {
      ctx.save();
      ctx.globalAlpha = opacity;
      ctx.translate(centerX, centerY);
      if (!options?.legendArtwork || !customMarker?.legendDataUrl) {
        ctx.rotate((getFeatureMarkerRotation(feature) * Math.PI) / 180);
      }
      if (options?.shadow !== false) {
        ctx.shadowColor = "rgba(0, 0, 0, 0.30)";
        ctx.shadowBlur = Math.max(2, safeSize * 0.08);
        ctx.shadowOffsetY = Math.max(1, safeSize * 0.035);
      }
      const fit = safeSize / Math.max(image.naturalWidth, image.naturalHeight);
      const width = image.naturalWidth * fit;
      const height = image.naturalHeight * fit;
      ctx.drawImage(image, -width / 2, -height / 2, width, height);
      ctx.restore();
      return;
    }

    drawMarkerSymbolOnCanvas(
      ctx,
      {
        properties: {
          style: feature.properties?.style,
          symbol: DEFAULT_MARKER_SYMBOL,
        },
      },
      centerX,
      centerY,
      safeSize,
      options,
    );
    return;
  }

  const nodes = getNatoMissionGeometry(symbol.id, options?.legendArtwork ? undefined : feature.properties?.style)?.nodes ??
    getBuiltinMarkerNodes(symbol.id);

  if (!nodes) {
    return;
  }

  ctx.save();
  const rotation = options?.legendArtwork && isNatoMissionSymbol(symbol.id) ? 0 : getFeatureMarkerRotation(feature);
  if (rotation) {
    ctx.translate(centerX, centerY);
    ctx.rotate(rotation * Math.PI / 180);
    ctx.translate(-safeSize / 2, -safeSize / 2);
  } else {
    ctx.translate(centerX - safeSize / 2, centerY - safeSize / 2);
  }
  ctx.scale(scale, scale);

  ctx.globalAlpha = opacity;
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = strokeWidth;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  if (options?.shadow !== false) {
    ctx.shadowColor = "rgba(0, 0, 0, 0.30)";
    ctx.shadowBlur = 7 / scale;
    ctx.shadowOffsetY = 3 / scale;
  }

  const flag = countryFlagImages.get(symbol.id);
  if (flag) {
    ctx.drawImage(flag, 0, 0, 24, 24);
    ctx.restore();
    return;
  }

  const frame = nodes.find((node) => node.tag === "path" && node.frame);
  const amplifier = getNatoAmplifier(symbol.id, feature.properties?.style, frame?.tag === "path" ? frame : undefined, strokeWidth);
  if (amplifier) {
    ctx.save();
    ctx.translate(amplifier.left, amplifier.top);
    ctx.scale(amplifier.scale, amplifier.scale);
  }
  if (filled) {
    const filledPath = frame?.tag === "path" ? new Path2D(frame.d) : createFilledMarkerPath(symbol.id);

    if (filledPath) {
      if (frame) ctx.globalAlpha = opacity * getNatoFillOpacity(feature.properties?.style?.fillOpacity);
      ctx.fill(filledPath);
      ctx.globalAlpha = opacity;
    }
  }

  for (const node of nodes) {
    drawNode(ctx, node);
  }

  if (amplifier) {
    ctx.restore();
    ctx.lineWidth = amplifier.markStrokeWidth;
    for (const node of amplifier.markPaths) drawNode(ctx, { tag: "path", ...node });
    for (const { value, x, y, size, align } of options?.legendArtwork ? [] : amplifier.labels) {
      ctx.font = `bold ${size}px Arial, sans-serif`;
      ctx.textAlign = align;
      ctx.textBaseline = "middle";
      ctx.fillText(value, x, y);
    }
  }

  ctx.restore();
}
