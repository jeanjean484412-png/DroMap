import { getDromapRuntimeFontFamily } from "@/lib/dromap/font-family";
import type { DromapMapInset } from "@/lib/dromap/map-insets";
import type { WorkspaceBounds } from "@/lib/dromap/workspace-bounds";
import type {
  ExportMapElementCustomPosition,
  ExportMapElementPosition,
  ExportScaleBarStyle,
} from "@/stores/editor-export";
import type { ExportCanvasRect } from "./export-layout";
import { SCALE_BAR_ARTWORK } from "./export-map-element-artwork";
import { measureExportTextWidth } from "./export-text-metrics";

export type ExportScaleUnits = "metric" | "imperial";

export type ExportScaleBarModel = {
  widthPx: number;
  label: string;
  segments: number;
};

const EARTH_METERS_PER_DEGREE = 111_320;
const MIN_SCALE_BAR_WIDTH = 72;
const MAX_SCALE_BAR_WIDTH = 180;
const TARGET_SCALE_BAR_RATIO = 0.18;

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

function normalizeLngSpanDegrees(west: number, east: number) {
  const rawSpan = Math.abs(east - west);

  if (!Number.isFinite(rawSpan)) {
    return 0;
  }

  if (rawSpan <= 360) {
    return rawSpan;
  }

  return 360;
}

function getNiceDistanceMeters(distanceMeters: number) {
  if (!Number.isFinite(distanceMeters) || distanceMeters <= 0) {
    return 0;
  }

  const exponent = Math.floor(Math.log10(distanceMeters));
  const magnitude = 10 ** exponent;
  const normalized = distanceMeters / magnitude;
  const niceMultiplier = normalized >= 5 ? 5 : normalized >= 2 ? 2 : 1;

  return niceMultiplier * magnitude;
}

function formatMetricDistanceLabel(distanceMeters: number) {
  if (distanceMeters >= 1000) {
    const kilometers = distanceMeters / 1000;

    if (kilometers >= 100 || Number.isInteger(kilometers)) {
      return `${Math.round(kilometers)} km`;
    }

    return `${Number(kilometers.toFixed(1))} km`;
  }

  return `${Math.round(distanceMeters)} m`;
}

function getImperialNiceDistance(distanceMeters: number) {
  const feet = distanceMeters * 3.280839895;
  if (feet >= 5280) {
    const miles = feet / 5280;
    const niceMiles = getNiceDistanceMeters(miles);
    return {
      meters: niceMiles * 1609.344,
      label: niceMiles >= 100 || Number.isInteger(niceMiles)
        ? `${Math.round(niceMiles)} mi`
        : `${Number(niceMiles.toFixed(1))} mi`,
    };
  }

  const niceFeet = getNiceDistanceMeters(feet);
  return {
    meters: niceFeet / 3.280839895,
    label: `${Math.round(niceFeet)} ft`,
  };
}

export function createExportScaleBarModel(input: {
  workspaceBounds: WorkspaceBounds | null;
  mapRect: Pick<ExportCanvasRect, "width" | "height">;
  units?: ExportScaleUnits;
  size?: number;
  compact?: boolean;
}): ExportScaleBarModel | null {
  const { workspaceBounds, mapRect } = input;

  const { compact = false } = input;
  if (!workspaceBounds || mapRect.width <= 0 || mapRect.height <= 0 ||
      (!compact && (mapRect.width < 160 || mapRect.height < 120))) {
    return null;
  }

  const south = workspaceBounds.southWest.lat;
  const north = workspaceBounds.northEast.lat;
  const west = workspaceBounds.southWest.lng;
  const east = workspaceBounds.northEast.lng;

  const centerLat = clamp((south + north) / 2, -85, 85);
  const lngSpan = normalizeLngSpanDegrees(west, east);
  const cosine = Math.max(0.03, Math.cos((centerLat * Math.PI) / 180));
  const mapWidthMeters = lngSpan * EARTH_METERS_PER_DEGREE * cosine;

  if (!Number.isFinite(mapWidthMeters) || mapWidthMeters <= 0) {
    return null;
  }

  const metersPerPixel = mapWidthMeters / mapRect.width;
  const size = clamp(Number(input.size ?? 1), 0.5, 2);
  const targetWidth = compact
    ? Math.min(mapRect.width * Math.min(0.55, 0.32 * size), MAX_SCALE_BAR_WIDTH * size)
    : clamp(
        mapRect.width * TARGET_SCALE_BAR_RATIO * size,
        MIN_SCALE_BAR_WIDTH * size,
        MAX_SCALE_BAR_WIDTH * size,
      );
  const targetDistanceMeters = metersPerPixel * targetWidth;
  const resolvedDistance = input.units === "imperial"
    ? getImperialNiceDistance(targetDistanceMeters)
    : (() => {
        const meters = getNiceDistanceMeters(targetDistanceMeters);
        return { meters, label: formatMetricDistanceLabel(meters) };
      })();
  const widthPx = resolvedDistance.meters / metersPerPixel;

  if (!Number.isFinite(widthPx) || widthPx < (compact ? 1 : 32)) {
    return null;
  }

  return {
    widthPx: compact ? widthPx : Math.round(widthPx),
    label: resolvedDistance.label,
    segments: 4,
  };
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
) {
  const safeRadius = Math.min(radius, width / 2, height / 2);

  ctx.beginPath();
  ctx.moveTo(x + safeRadius, y);
  ctx.lineTo(x + width - safeRadius, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + safeRadius);
  ctx.lineTo(x + width, y + height - safeRadius);
  ctx.quadraticCurveTo(
    x + width,
    y + height,
    x + width - safeRadius,
    y + height,
  );
  ctx.lineTo(x + safeRadius, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - safeRadius);
  ctx.lineTo(x, y + safeRadius);
  ctx.quadraticCurveTo(x, y, x + safeRadius, y);
  ctx.closePath();
}

type ScaleBarRenderInput = {
    enabled: boolean;
    style: ExportScaleBarStyle;
    position: ExportMapElementPosition;
    mapPosition?: ExportMapElementCustomPosition | null;
    workspaceBounds: WorkspaceBounds | null;
    mapRect: ExportCanvasRect;
    pageRect?: ExportCanvasRect;
    units?: ExportScaleUnits;
    size?: number;
    compact?: boolean;
};

function getScaleBarPlacement(input: ScaleBarRenderInput) {
  if (!input.enabled) {
    return;
  }

  const model = createExportScaleBarModel({
    workspaceBounds: input.workspaceBounds,
    mapRect: input.mapRect,
    units: input.units,
    size: input.size,
    compact: input.compact,
  });

  if (!model) {
    return;
  }

  const size = input.compact
    ? Math.min(clamp(Number(input.size ?? 1), 0.5, 2), input.mapRect.width / 60, input.mapRect.height / 50)
    : clamp(Number(input.size ?? 1), 0.5, 2);
  const margin = input.compact ? 6 * size : 16;
  const paddingX = input.style === "boxed" ? 7 * size : 0;
  const paddingY = input.style === "boxed" ? 5 * size : 0;
  const barHeight = 8 * size;
  const labelHeight = 16 * size;
  const contentWidth = input.compact
    ? Math.max(model.widthPx, Math.min(
        input.mapRect.width - 2 * (margin + paddingX),
        measureExportTextWidth(model.label, 12 * size, 600) + 2 * size,
      ))
    : model.widthPx;
  const boxWidth = contentWidth + paddingX * 2;
  const boxHeight = labelHeight + barHeight + paddingY * 2 + 4 * size;
  const isRight = input.position.endsWith("right");
  const isBottom = input.position.startsWith("bottom");
  const fallbackX = isRight
    ? input.mapRect.x + input.mapRect.width - margin - boxWidth
    : input.mapRect.x + margin;
  const fallbackY = isBottom
    ? input.mapRect.y + input.mapRect.height - margin - boxHeight
    : input.mapRect.y + margin;
  const customPosition = input.mapPosition;
  const placementRect = customPosition?.space === "page" && input.pageRect ? input.pageRect : input.mapRect;
  const customMargin = placementRect === input.pageRect ? 0 : margin;
  const minX = placementRect.x + customMargin;
  const maxX = Math.max(
    minX,
    placementRect.x + placementRect.width - customMargin - boxWidth,
  );
  const minY = placementRect.y + customMargin;
  const maxY = Math.max(
    minY,
    placementRect.y + placementRect.height - customMargin - boxHeight,
  );
  const x = customPosition
    ? clamp(
        placementRect.x + customPosition.x * placementRect.width - boxWidth / 2,
        minX,
        maxX,
      )
    : fallbackX;
  const y = customPosition
    ? clamp(
        placementRect.y + customPosition.y * placementRect.height - boxHeight / 2,
        minY,
        maxY,
      )
    : fallbackY;
  return { model, size, paddingX, paddingY, labelHeight, barHeight, boxWidth, boxHeight, x, y };
}

export function drawExportScaleBarOnCanvas(ctx: CanvasRenderingContext2D, input: ScaleBarRenderInput) {
  const placement = getScaleBarPlacement(input);
  if (!placement) return;
  const { model, size, paddingX, paddingY, labelHeight, barHeight, boxWidth, boxHeight, x, y } = placement;
  const barX = x + paddingX;
  const barY = y + paddingY + labelHeight + 3 * size;
  const labelMaxWidth = input.compact ? boxWidth - 2 * paddingX : undefined;

  ctx.save();
  ctx.font = `600 ${12 * size}px ${getDromapRuntimeFontFamily()}`;
  ctx.textBaseline = "top";
  ctx.lineJoin = "round";
  ctx.lineCap = "butt";

  if (input.style === "boxed") {
    drawRoundedRect(ctx, x, y, boxWidth, boxHeight, 5 * size);
    ctx.strokeStyle = "rgba(15, 23, 42, 0.72)";
    ctx.lineWidth = Math.max(1, size);
    ctx.stroke();
  }

  ctx.strokeStyle = "rgba(255,255,255,0.96)";
  ctx.lineWidth = 4 * size;
  ctx.strokeText(model.label, barX, y + paddingY, labelMaxWidth);
  ctx.fillStyle = "#0f172a";
  ctx.fillText(model.label, barX, y + paddingY, labelMaxWidth);

  const artwork = SCALE_BAR_ARTWORK[input.style];
  if (artwork) {
    ctx.beginPath();
    for (const [first, ...rest] of artwork) {
      ctx.moveTo(barX + first[0] * model.widthPx / 100, barY + first[1] * size);
      for (const [x, y] of rest) ctx.lineTo(barX + x * model.widthPx / 100, barY + y * size);
    }
    ctx.lineCap = "round";
    ctx.strokeStyle = "white";
    ctx.lineWidth = 4 * size;
    ctx.stroke();
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 2 * size;
    ctx.stroke();
  } else if (input.style === "line") {
    const tickHeight = 10 * size;
    ctx.strokeStyle = "rgba(255,255,255,0.96)";
    ctx.lineWidth = 5 * size;
    ctx.beginPath();
    ctx.moveTo(barX, barY + barHeight / 2);
    ctx.lineTo(barX + model.widthPx, barY + barHeight / 2);
    ctx.moveTo(barX, barY + barHeight / 2 - tickHeight / 2);
    ctx.lineTo(barX, barY + barHeight / 2 + tickHeight / 2);
    ctx.moveTo(barX + model.widthPx / 2, barY + barHeight / 2 - tickHeight / 2);
    ctx.lineTo(barX + model.widthPx / 2, barY + barHeight / 2 + tickHeight / 2);
    ctx.moveTo(barX + model.widthPx, barY + barHeight / 2 - tickHeight / 2);
    ctx.lineTo(barX + model.widthPx, barY + barHeight / 2 + tickHeight / 2);
    ctx.stroke();
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 2 * size;
    ctx.stroke();
  } else if (input.style === "alternating" || input.style === "boxed") {
    const segments = 4;
    const segmentWidth = model.widthPx / segments;

    for (let index = 0; index < segments; index += 1) {
      ctx.fillStyle = index % 2 === 0 ? "#0f172a" : "#ffffff";
      ctx.fillRect(barX + index * segmentWidth, barY, segmentWidth, barHeight);
    }

    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 1.25 * size;
    ctx.strokeRect(barX, barY, model.widthPx, barHeight);
  } else {
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(barX, barY, model.widthPx, barHeight);
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = Math.max(1, size);
    ctx.strokeRect(barX, barY, model.widthPx, barHeight);
  }

  ctx.restore();
}

function getInsetScaleBarInput(inset: DromapMapInset, rect: ExportCanvasRect, units?: ExportScaleUnits): ScaleBarRenderInput {
  return {
    enabled: inset.scaleBarEnabled === true,
    style: inset.scaleBarStyle ?? "line",
    position: inset.scaleBarPosition ?? "bottom-left",
    mapPosition: inset.scaleBarMapPosition,
    workspaceBounds: inset.map.workspaceBounds,
    mapRect: rect,
    size: inset.scaleBarSize,
    units,
    compact: true,
  };
}

export function getInsetScaleBarPlacement(inset: DromapMapInset, rect: ExportCanvasRect, units?: ExportScaleUnits) {
  return getScaleBarPlacement(getInsetScaleBarInput(inset, rect, units));
}

export function drawInsetScaleBar(
  ctx: CanvasRenderingContext2D,
  inset: DromapMapInset,
  rect: ExportCanvasRect,
  units?: ExportScaleUnits,
) {
  drawExportScaleBarOnCanvas(ctx, getInsetScaleBarInput(inset, rect, units));
}
