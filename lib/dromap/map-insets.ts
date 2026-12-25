import type { DromapEditorProjectSnapshot } from "./editor-project-persistence";
import type { WorkspaceBounds } from "./workspace-bounds";
import type { ExportMapElementPosition, ExportScaleBarStyle } from "@/stores/editor-export";
import { DEFAULT_EXPORT_MARGIN, getProjectedBounds, getWorkspaceBoundsPoints, projectLatLng, type ExportCanvasRect } from "@/editor/export-layout";

export type DromapInsetMap = Omit<DromapEditorProjectSnapshot, "exportSettings" | "workspaceBounds"> & {
  workspaceBounds: WorkspaceBounds;
};

export type DromapMapInset = {
  id: string;
  title: string;
  // Centre et largeur en fractions de la page. La hauteur suit la projection.
  x: number;
  y: number;
  width: number;
  map: DromapInsetMap;
  visible?: boolean;
  scaleBarEnabled?: boolean;
  scaleBarStyle?: ExportScaleBarStyle;
  scaleBarPosition?: ExportMapElementPosition;
  scaleBarSize?: number;
  scaleBarMapPosition?: { x: number; y: number } | null;
  frame?: boolean;
  frameSide?: "near";
  frameGap?: number;
  frameWidth?: number;
  frameColor?: string;
  frameLength?: number;
  titleSize?: number;
  titleAbove?: boolean;
  boundaryWidth?: number;
  boundaryFill?: number;
  showBoundary?: boolean;
  showConnector?: boolean;
};

function bounded(value: unknown, min: number, max: number, fallback: number) {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.max(min, Math.min(max, value))
    : fallback;
}

export function normalizeInsetMargin(value: unknown) {
  return bounded(value, 0, 0.5, DEFAULT_EXPORT_MARGIN);
}

export type MainMapPlacement = { x: number; y: number; width: number; height?: number; reference?: "base" };

export function normalizeMainMapPlacement(value: unknown): MainMapPlacement | null {
  if (!record(value) || typeof value.x !== "number" || typeof value.y !== "number" ||
      typeof value.width !== "number" || ![value.x, value.y, value.width].every(Number.isFinite)) return null;
  return { x: bounded(value.x, -0.5, 1.5, 0.5), y: bounded(value.y, -0.5, 1.5, 0.5),
    width: bounded(value.width, 0.08, 2, 0.65),
    ...(typeof value.height === "number" && { height: bounded(value.height, 0.05, 1, 0.5) }),
    ...(value.reference === "base" && { reference: "base" as const }) };
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function normalizeInsetMap(value: unknown): DromapInsetMap | null {
  if (!record(value) || value.schemaVersion !== 1 || typeof value.savedAt !== "string" ||
      !Array.isArray(value.features) || !record(value.workspaceBounds)) {
    return null;
  }
  const bounds = getWorkspaceBoundsPoints(value.workspaceBounds as WorkspaceBounds);
  if (!bounds) return null;
  const { southWest, northEast } = bounds;
  if (![southWest.lat, southWest.lng, northEast.lat, northEast.lng].every(Number.isFinite) ||
      southWest.lat >= northEast.lat || southWest.lng >= northEast.lng) return null;
  const projected = getProjectedBounds(bounds, 0);
  if (!Number.isFinite(projected.width) || projected.width <= 0 || projected.height <= 0) return null;
  if (!value.features.every((feature) => record(feature) && typeof feature.id === "string" &&
      record(feature.geometry) && record(feature.properties))) return null;
  if (value.layers != null && !Array.isArray(value.layers)) return null;
  if (value.geoJsonLayers != null && !Array.isArray(value.geoJsonLayers)) return null;
  if (value.customMarkers != null && !Array.isArray(value.customMarkers)) return null;

  const { exportSettings, ...map } = value as DromapEditorProjectSnapshot;
  void exportSettings;
  return { ...map, workspaceBounds: bounds };
}

export function normalizeMapInsets(value: unknown): DromapMapInset[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const insets: DromapMapInset[] = [];
  for (const candidate of value) {
    if (!record(candidate) || typeof candidate.id !== "string" || !candidate.id || seen.has(candidate.id)) continue;
    const map = normalizeInsetMap(candidate.map);
    if (!map) continue;
    seen.add(candidate.id);
    insets.push({
      id: candidate.id,
      title: typeof candidate.title === "string" ? candidate.title.slice(0, 100) : "",
      x: bounded(candidate.x, -0.5, 1.5, 0.8),
      y: bounded(candidate.y, -0.5, 1.5, 0.8),
      width: bounded(candidate.width, 0.08, 0.65, 0.24),
      ...(typeof candidate.visible === "boolean" && { visible: candidate.visible }),
      ...(typeof candidate.scaleBarEnabled === "boolean" && { scaleBarEnabled: candidate.scaleBarEnabled }),
      ...(["bar", "alternating", "line", "boxed", "ruler", "double", "dotted", "stepped"].includes(String(candidate.scaleBarStyle)) &&
        { scaleBarStyle: candidate.scaleBarStyle as ExportScaleBarStyle }),
      ...(["top-left", "top-right", "bottom-left", "bottom-right"].includes(String(candidate.scaleBarPosition)) &&
        { scaleBarPosition: candidate.scaleBarPosition as ExportMapElementPosition }),
      ...(typeof candidate.scaleBarSize === "number" && { scaleBarSize: bounded(candidate.scaleBarSize, 0.5, 2, 1) }),
      ...(candidate.scaleBarMapPosition === null ? { scaleBarMapPosition: null }
        : record(candidate.scaleBarMapPosition) ? { scaleBarMapPosition: {
          x: bounded(candidate.scaleBarMapPosition.x, 0, 1, 0.5),
          y: bounded(candidate.scaleBarMapPosition.y, 0, 1, 0.5),
        } } : {}),
      ...(typeof candidate.frame === "boolean" && { frame: candidate.frame }),
      ...(candidate.frameSide === "near" && { frameSide: "near" as const }),
      ...(typeof candidate.frameGap === "number" && { frameGap: bounded(candidate.frameGap, 0, 80, 0) }),
      ...(typeof candidate.frameWidth === "number" && { frameWidth: bounded(candidate.frameWidth, 1, 24, 2) }),
      ...(typeof candidate.frameColor === "string" && /^#[\da-f]{6}$/i.test(candidate.frameColor) && { frameColor: candidate.frameColor }),
      ...(typeof candidate.frameLength === "number" && { frameLength: bounded(candidate.frameLength, 0.1, 1, 0.75) }),
      ...(typeof candidate.titleSize === "number" && { titleSize: bounded(candidate.titleSize, 10, 100, 24) }),
      ...(candidate.titleAbove === true && { titleAbove: true }),
      ...(typeof candidate.boundaryWidth === "number" && { boundaryWidth: bounded(candidate.boundaryWidth, 1, 24, 2) }),
      ...(typeof candidate.boundaryFill === "number" && { boundaryFill: bounded(candidate.boundaryFill, 0, 1, 0) }),
      ...(typeof candidate.showBoundary === "boolean" && { showBoundary: candidate.showBoundary }),
      ...(typeof candidate.showConnector === "boolean" && { showConnector: candidate.showConnector }),
      map,
    });
  }
  return insets;
}

export function getInsetMapAspectRatio(map: DromapInsetMap) {
  const bounds = getWorkspaceBoundsPoints(map.workspaceBounds);
  if (!bounds) return 1;
  const projected = getProjectedBounds(bounds, 0);
  return projected.width / projected.height;
}

export function getInsetRect(
  inset: DromapMapInset,
  page: InsetComposition,
): ExportCanvasRect {
  const aspect = getInsetMapAspectRatio(inset.map);
  const reference = page.reference ?? { x: 0, y: 0, width: page.width, height: page.height };
  const width = Math.min(reference.width * inset.width, reference.height * 0.85 * aspect);
  const height = width / aspect;
  return {
    x: bounded(reference.x + reference.width * inset.x - width / 2, 0, page.width - width, 0),
    y: bounded(reference.y + reference.height * inset.y - height / 2,
      inset.titleAbove && inset.title.trim() ? Math.min((inset.titleSize ?? 24) + 8, page.height - height) : 0,
      page.height - height, 0),
    width,
    height,
  };
}

export type InsetComposition = { width: number; height: number; reference?: ExportCanvasRect };

export function getInsetPosition(page: InsetComposition, x: number, y: number) {
  const reference = page.reference ?? { x: 0, y: 0, width: page.width, height: page.height };
  return {
    x: (bounded(x, 0, page.width, 0) - reference.x) / reference.width,
    y: (bounded(y, 0, page.height, 0) - reference.y) / reference.height,
  };
}

export function resizeInsetFromCorner(
  rect: ExportCanvasRect,
  page: InsetComposition,
  direction: { x: -1 | 1; y: -1 | 1 },
  delta: { x: number; y: number },
  { maxWidthRatio = 0.65, maxHeightRatio = 0.85 } = {},
) {
  const aspect = rect.width / rect.height;
  const anchorX = direction.x === 1 ? rect.x : rect.x + rect.width;
  const anchorY = direction.y === 1 ? rect.y : rect.y + rect.height;
  const horizontal = direction.x === 1 ? page.width - anchorX : anchorX;
  const vertical = direction.y === 1 ? page.height - anchorY : anchorY;
  const referenceWidth = page.reference?.width ?? page.width;
  const heightLimit = maxHeightRatio === 1 ? page.height : page.reference?.height ?? page.height;
  const maxWidth = Math.min(horizontal, vertical * aspect, referenceWidth * maxWidthRatio, heightLimit * maxHeightRatio * aspect);
  const projectedDelta = (delta.x * direction.x + delta.y * direction.y / aspect) / (1 + 1 / aspect ** 2);
  const width = Math.min(maxWidth, Math.max(Math.min(referenceWidth * 0.08, maxWidth), rect.width + projectedDelta));
  return {
    ...getInsetPosition(page, anchorX + direction.x * width / 2, anchorY + direction.y * width / aspect / 2),
    width: Math.max(0.08, width / referenceWidth),
  };
}

export function getInsetFacingEdge(rect: ExportCanvasRect, mainRect: ExportCanvasRect) {
  const dx = (mainRect.x + mainRect.width / 2 - rect.x - rect.width / 2) / (mainRect.width + rect.width);
  const dy = (mainRect.y + mainRect.height / 2 - rect.y - rect.height / 2) / (mainRect.height + rect.height);
  const outsideX = rect.x >= mainRect.x + mainRect.width || rect.x + rect.width <= mainRect.x;
  const outsideY = rect.y >= mainRect.y + mainRect.height || rect.y + rect.height <= mainRect.y;
  if (outsideX !== outsideY ? outsideX : Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? "right" : "left";
  return dy >= 0 ? "bottom" : "top";
}

export function drawInsetFrame(
  ctx: CanvasRenderingContext2D,
  inset: DromapMapInset,
  rect: ExportCanvasRect,
  mainRect: ExportCanvasRect,
) {
  if (inset.frame === false) return;
  const gap = inset.frameGap ?? 0;
  const stroke = inset.frameWidth ?? 2;
  const offset = gap > 0 ? gap + stroke / 2 : -stroke / 2;
  const x = rect.x - offset;
  const y = rect.y - offset;
  const width = Math.max(0, rect.width + offset * 2);
  const height = Math.max(0, rect.height + offset * 2);
  ctx.save();
  ctx.strokeStyle = inset.frameColor ?? "#94a3b8";
  ctx.lineWidth = stroke;
  if (inset.frameSide === "near") {
    const horizontal = rect.x + rect.width <= mainRect.x ? "right" :
      rect.x >= mainRect.x + mainRect.width ? "left" : null;
    const vertical = rect.y + rect.height <= mainRect.y ? "bottom" :
      rect.y >= mainRect.y + mainRect.height ? "top" : null;
    const perimeter = 2 * (width + height);
    if (!perimeter) { ctx.restore(); return; }
    const edge = getInsetFacingEdge(rect, mainRect);
    const centerX = bounded(mainRect.x + mainRect.width / 2 - x, 0, width, width / 2);
    const centerY = bounded(mainRect.y + mainRect.height / 2 - y, 0, height, height / 2);
    const center = horizontal && vertical
      ? vertical === "top" ? (horizontal === "left" ? 0 : width)
        : (horizontal === "left" ? 2 * width + height : width + height)
      : edge === "top" ? centerX :
        edge === "right" ? width + centerY :
        edge === "bottom" ? 2 * width + height - centerX : perimeter - centerY;

    // 22 % du périmètre, centrés vers la carte et continus aux coins.
    const corners = [0, width, width + height, 2 * width + height, perimeter];
    const pointAt = (distance: number): [number, number] => {
      const along = ((distance % perimeter) + perimeter) % perimeter;
      if (along <= width) return [x + along, y];
      if (along <= width + height) return [x + width, y + along - width];
      if (along <= 2 * width + height) return [x + 2 * width + height - along, y + height];
      return [x, y + perimeter - along];
    };
    const start = center - perimeter * 0.11;
    const end = center + perimeter * 0.11;
    ctx.beginPath();
    ctx.moveTo(...pointAt(start));
    for (const lap of [-1, 0, 1]) {
      for (const corner of corners.slice(0, -1)) {
        const distance = corner + lap * perimeter;
        if (distance > start && distance < end) ctx.lineTo(...pointAt(distance));
      }
    }
    ctx.lineTo(...pointAt(end));
    ctx.stroke();
  } else {
    ctx.strokeRect(x, y, width, height);
  }
  ctx.restore();
}

export function getInsetBoundary(
  bounds: WorkspaceBounds,
  mainBounds: WorkspaceBounds,
  mainRect: ExportCanvasRect,
): ExportCanvasRect | null {
  const area = getWorkspaceBoundsPoints(bounds);
  const main = getWorkspaceBoundsPoints(mainBounds);
  if (!area || !main) return null;
  const { northWest, width, height } = getProjectedBounds(main, 0);
  if (!width || !height) return null;
  const longitudeOffset = 360 * Math.round((
    main.southWest.lng + main.northEast.lng - area.southWest.lng - area.northEast.lng
  ) / 720);
  const topLeft = projectLatLng(area.northEast.lat, area.southWest.lng + longitudeOffset, 0);
  const bottomRight = projectLatLng(area.southWest.lat, area.northEast.lng + longitudeOffset, 0);
  const x = Math.max(0, (topLeft.x - northWest.x) / width);
  const y = Math.max(0, (topLeft.y - northWest.y) / height);
  const right = Math.min(1, (bottomRight.x - northWest.x) / width);
  const bottom = Math.min(1, (bottomRight.y - northWest.y) / height);
  if (right <= x || bottom <= y) return null;
  return {
    x: mainRect.x + mainRect.width * x,
    y: mainRect.y + mainRect.height * y,
    width: mainRect.width * (right - x),
    height: mainRect.height * (bottom - y),
  };
}

export function drawInsetDelimitations(
  ctx: CanvasRenderingContext2D,
  inset: DromapMapInset,
  rect: ExportCanvasRect,
  mainBounds: WorkspaceBounds,
  mainRect: ExportCanvasRect,
) {
  if (!inset.showBoundary && !inset.showConnector) return;
  if (!isInsetWithinMain(inset.map.workspaceBounds, mainBounds)) return;
  const area = getInsetBoundary(inset.map.workspaceBounds, mainBounds, mainRect);
  if (!area) return;

  ctx.save();
  ctx.lineWidth = inset.boundaryWidth ?? 2;
  if (inset.boundaryFill) {
    ctx.fillStyle = `rgba(51, 65, 85, ${inset.boundaryFill})`;
    ctx.fillRect(area.x, area.y, area.width, area.height);
  }
  ctx.strokeStyle = "#334155";
  ctx.setLineDash([3 * ctx.lineWidth, 2 * ctx.lineWidth]);
  if (inset.showBoundary) ctx.strokeRect(area.x, area.y, area.width, area.height);
  if (inset.showConnector) {
    ctx.beginPath();
    ctx.moveTo(area.x + area.width / 2, area.y + area.height / 2);
    ctx.lineTo(rect.x + rect.width / 2, rect.y + rect.height / 2);
    ctx.stroke();
  }
  ctx.restore();
}

export function isInsetWithinMain(bounds: WorkspaceBounds, mainBounds: WorkspaceBounds) {
  const area = getInsetBoundary(bounds, mainBounds, { x: 0, y: 0, width: 1, height: 1 });
  const main = getWorkspaceBoundsPoints(mainBounds);
  const inset = getWorkspaceBoundsPoints(bounds);
  if (!area || !main || !inset) return false;
  const expected = getProjectedBounds(inset, 0);
  const reference = getProjectedBounds(main, 0);
  return Math.abs(area.width - expected.width / reference.width) < 1e-8 &&
    Math.abs(area.height - expected.height / reference.height) < 1e-8;
}

export function drawInsetTitle(ctx: CanvasRenderingContext2D, inset: DromapMapInset, rect: ExportCanvasRect) {
  const title = inset.title.trim();
  if (!title) return;
  const size = inset.titleSize ?? 24;
  const x = rect.x + rect.width / 2;
  const y = inset.titleAbove && rect.y >= size + 8 ? rect.y - size / 2 - 5 : rect.y + size / 2 + 5;
  ctx.save();
  ctx.font = `800 ${size}px system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineWidth = 3;
  ctx.strokeStyle = "#ffffff";
  ctx.fillStyle = "#0f172a";
  const width = Math.max(1, rect.width - 8);
  ctx.strokeText(title, x, y, width);
  ctx.fillText(title, x, y, width);
  ctx.restore();
}
