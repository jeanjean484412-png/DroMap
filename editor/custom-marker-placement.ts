import type { LatLng, Map as LeafletMap } from "leaflet";

import { createMultiCurvedLine } from "@/lib/dromap/curved-line";
import type { DroMapFeature, DroMapFeatureStyle, DroMapGeometry, DroMapLineAttachment } from "@/lib/dromap/feature";
import { findAttachmentAnchor, getAttachmentPath, getFeatureAttachmentPoints, keepRegularContourAttachmentSpacing, keepRegularLineAttachmentSpacing, projectAttachmentPoint } from "@/lib/dromap/line-attachments";
import type {
  DroMapCustomMarkerDefinition,
  DroMapDrawnMarkerElement,
  DroMapDrawnMarkerPathElement,
  DroMapDrawnMarkerPoint as Point,
  DroMapDrawnMarkerShapeElement,
} from "@/stores/editor-custom-markers";
import { getDrawnMarkerFrame, getDrawnMarkerRectangleRadius } from "./custom-marker-rendering";
import { markerArrowHeadHalfWidth, markerArrowHeadLength } from "./custom-marker-line-geometry";
import { buildLocalShapePoints } from "./quick-shape";

export const DEFAULT_EDITABLE_MARKER_SIZE = 200;

type Coordinate = [number, number];
type StrokeElement = Extract<DroMapDrawnMarkerElement, { type: "line" | "arrow" | "path" }>;

function strokeStyle(element: StrokeElement | DroMapDrawnMarkerShapeElement, scale: number): DroMapFeatureStyle {
  return {
    color: element.strokeColor,
    weight: Math.max(0.25, element.strokeWidth * (element.strokeScales ? scale : 1)),
    opacity: element.strokeOpacity ?? 1,
    dashStyle: element.dashStyle,
  };
}

function lineStyle(element: StrokeElement, scale: number): DroMapFeatureStyle {
  const arrowStart = element.arrowStart === true;
  const arrowEnd = element.type === "arrow" || element.arrowEnd === true;
  const weight = Math.max(0.25, element.strokeWidth);
  return {
    ...strokeStyle(element, scale),
    arrowStart,
    arrowEnd,
    ...((arrowStart || arrowEnd) ? {
      drawnArrowHead: {
        lengthToWeight: markerArrowHeadLength(weight) / weight,
        halfWidthToWeight: markerArrowHeadHalfWidth(weight) / weight,
      },
    } : {}),
  };
}

function zoneStyle(element: DroMapDrawnMarkerShapeElement | DroMapDrawnMarkerPathElement, scale: number): DroMapFeatureStyle {
  return {
    ...strokeStyle(element, scale),
    fillColor: element.fillColor,
    fillOpacity: element.fillOpacity ?? 0.25,
    zoneFillEnabled: element.fillEnabled,
    zoneStrokeEnabled: element.strokeEnabled !== false,
    zoneHatchingStyle: element.hatchingStyle,
    zoneHatchingColor: element.hatchingColor,
    zoneHatchingWeight: (element.hatchingWeight ?? 2) * scale,
    zoneHatchingSpacing: (element.hatchingSpacing ?? 14) * scale,
    zoneDotsEnabled: element.dotsEnabled,
    zoneDotsColor: element.dotsColor,
    zoneDotsRadius: (element.dotsRadius ?? 2) * scale,
    zoneDotsSpacing: (element.dotsSpacing ?? 14) * scale,
  };
}

export function getEditableMarkerShapePoints(element: DroMapDrawnMarkerShapeElement): Point[] {
  const { width, height } = element;
  const halfWidth = width / 2;
  const halfHeight = height / 2;
  const radius = getDrawnMarkerRectangleRadius(element);
  let local: Point[];
  if (element.shape === "triangle") {
    local = [{ x: 0, y: -halfHeight }, { x: halfWidth, y: halfHeight }, { x: -halfWidth, y: halfHeight }];
  } else if (element.shape === "star" || element.shape === "diamond") {
    const star = element.shape === "star";
    const count = star ? 10 : 4;
    local = Array.from({ length: count }, (_, index) => {
      const angle = -Math.PI / 2 + index * 2 * Math.PI / count;
      const radiusScale = star && index % 2 !== 0 ? 0.44 : 1;
      return { x: Math.cos(angle) * halfWidth * radiusScale, y: Math.sin(angle) * halfHeight * radiusScale };
    });
  } else {
    const kind = element.shape === "circle" && width !== height ? "ellipse" : element.shape;
    local = buildLocalShapePoints(kind, width, height, radius);
  }
  const radians = element.rotation * Math.PI / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  return local.map(({ x, y }) => ({
    x: element.x + halfWidth + x * cos - y * sin,
    y: element.y + halfHeight + x * sin + y * cos,
  }));
}

function polygon(points: Point[], toCoordinate: (point: Point) => Coordinate): DroMapGeometry {
  const ring = points.map(toCoordinate);
  return { type: "Polygon", coordinates: [[...ring, ring[0]]] };
}

function limitPoints<T>(points: T[], max: number): T[] {
  if (points.length <= max) return points;
  return Array.from({ length: max }, (_, index) =>
    points[Math.round(index * (points.length - 1) / (max - 1))]);
}

function getAttachmentCandidates(feature: DroMapFeature) {
  const { geometry, properties } = feature;
  if (geometry.type === "Point") {
    const center = projectAttachmentPoint(geometry.coordinates);
    return { points: [center], feet: [center] };
  }
  const points = getFeatureAttachmentPoints(feature);
  if (geometry.type === "Polygon") {
    const rim = limitPoints(points.slice(0, -1), 32);
    const feet = rim.flatMap((point, index) => {
      const next = rim[(index + 1) % rim.length];
      return [point, { x: (point.x + next.x) / 2, y: (point.y + next.y) / 2 }];
    });
    return { points, feet };
  }
  const tail = properties.style.arrowEnd ? [points[0]] : properties.style.arrowStart ? [points[points.length - 1]] : null;
  return { points, feet: tail ?? [points[0], points[points.length - 1]] };
}

function applyContourAttachments(features: DroMapFeature[], maxDistance: number) {
  const supports = features.flatMap((feature) => {
    const hasArrows = feature.properties.style.arrowStart || feature.properties.style.arrowEnd;
    if (hasArrows) return [];
    const points = getFeatureAttachmentPoints(feature);
    const path = getAttachmentPath(points);
    return path.length > 0 ? [{ feature, path, pointCount: points.length }] : [];
  });

  const links = features.flatMap((feature) => {
    const { points, feet } = getAttachmentCandidates(feature);
    const isLine = feature.geometry.type === "LineString";
    const isArrow = isLine && (feature.properties.style.arrowStart || feature.properties.style.arrowEnd);
    const childLength = getAttachmentPath(getFeatureAttachmentPoints(feature)).length;
    let best: { support: typeof supports[number]; anchor: NonNullable<ReturnType<typeof findAttachmentAnchor>>; foot: Point } | undefined;
    for (const support of supports) {
      if (support.feature === feature) continue;
      if (!isArrow && support.path.length < 1.15 * childLength) continue;
      for (const foot of feet) {
        const anchor = findAttachmentAnchor(support.path, foot);
        if (anchor && anchor.distance <= maxDistance && (!best || anchor.distance + 1e-12 < best.anchor.distance)) {
          best = { support, anchor, foot };
        }
      }
    }
    return best ? [{ feature, points, ...best }] : [];
  });

  const parents = new Set(links.map(({ support }) => support.feature));
  const consumed = new Set<DroMapFeature>();
  for (const { feature, points, support, anchor, foot } of links) {
    const parent = support.feature;
    if (parents.has(feature) || (parent.properties.lineAttachments?.length ?? 0) >= 100) continue;
    const { tangent, position } = anchor;
    const style = feature.properties.style;
    const parentStyle = parent.properties.style;
    const offsets = limitPoints(points, feature.geometry.type === "Polygon" ? 513 : 512).map(({ x, y }): Coordinate => [
      (x - foot.x) * tangent.x + (y - foot.y) * tangent.y,
      (y - foot.y) * tangent.x - (x - foot.x) * tangent.y,
    ]);
    const type = feature.properties.type;
    const isClosed = parent.geometry.type !== "LineString";
    const angle = (style.markerRotation ?? style.textRotation ?? 0) * Math.PI / 180 - Math.atan2(tangent.y, tangent.x);
    const {
      markerRotation: _markerRotation, textRotation: _textRotation,
      zoneShapeRotation: _shapeRotation, zoneShapeWidth: _shapeWidth, zoneShapeHeight: _shapeHeight,
      zoneShapeCornerRadiusRatio: _shapeCornerRadiusRatio,
      ...decorationStyle
    } = style;
    const attachment: DroMapLineAttachment = {
      position,
      ...(isClosed ? {
        edge: { ...anchor.edge, pointCount: support.pointCount }, referenceLength: support.path.length,
      } : {}),
      offsets,
      style: type === "line" ? {
        ...(style.color !== parentStyle.color ? { color: style.color } : {}),
        ...(style.weight !== parentStyle.weight ? { weight: style.weight } : {}),
        ...(style.opacity !== parentStyle.opacity ? { opacity: style.opacity } : {}),
        dashStyle: style.dashStyle,
        arrowStart: style.arrowStart,
        arrowEnd: style.arrowEnd,
        drawnArrowHead: style.drawnArrowHead,
      } : {},
      ...(type === "zone" || type === "text" || type === "marker" ? {
        decoration: {
          type, label: feature.properties.label,
          ...(feature.properties.symbol?.type === "builtin" ? { symbolId: feature.properties.symbol.id } : {}),
          style: decorationStyle,
          ...(type !== "zone" ? { rotationOffset: Math.atan2(Math.sin(angle), Math.cos(angle)) } : {}),
        },
      } : {}),
    };
    (parent.properties.lineAttachments ??= []).push(attachment);
    consumed.add(feature);
  }
  return features.filter((feature) => !consumed.has(feature));
}

export function createEditableMarkerFeatures(
  definition: DroMapCustomMarkerDefinition,
  map: Pick<LeafletMap, "getZoom" | "latLngToContainerPoint" | "containerPointToLatLng">,
  center: LatLng,
  size: number,
): DroMapFeature[] {
  const elements = definition.elements ?? [];
  const frame = getDrawnMarkerFrame(elements);
  if (!Number.isFinite(frame.size) || !Number.isFinite(size) || size <= 0) return [];
  const scale = size / frame.size;
  const origin = map.latLngToContainerPoint(center);
  const zoom = map.getZoom();
  const worldSize = 256 * 2 ** zoom;
  const attachmentFrame = (width: number, height: number, referenceSize: number) => ({
    width: width * scale / worldSize, height: height * scale / worldSize, referenceSize,
  });
  const toCoordinate = (point: Point): Coordinate => {
    const target = map.containerPointToLatLng([
      origin.x + (point.x - frame.centerX) * scale,
      origin.y + (point.y - frame.centerY) * scale,
    ]);
    return [target.lng, target.lat];
  };
  const placementId = crypto.randomUUID();
  const makeFeature = (geometry: DroMapGeometry, properties: Pick<DroMapFeature["properties"], "type" | "style"> & Partial<DroMapFeature["properties"]>): DroMapFeature => ({
    type: "Feature",
    id: crypto.randomUUID(),
    geometry,
    properties: {
      label: definition.name,
      legendLabel: definition.legendLabel ?? definition.name,
      compositionLegend: { markerId: definition.id, placementId },
      meta: { version: 1 },
      ...properties,
      style: { ...properties.style, visualReferenceZoom: zoom },
    },
  });

  const features = elements.flatMap((element): DroMapFeature[] => {
    let feature: DroMapFeature;
    if (element.type === "text") {
      const coordinates = toCoordinate({ x: element.x + element.width / 2, y: element.y + element.height / 2 });
      feature = makeFeature({ type: "Point", coordinates }, {
        type: "text",
        lineAttachmentFrame: attachmentFrame(element.width, element.height, Math.max(1, element.fontSize * scale)),
        label: element.text,
        style: {
          color: element.color, opacity: element.opacity, fontSize: Math.max(1, element.fontSize * scale),
          textBold: (element.fontWeight ?? 400) >= 600,
          textAlign: element.textAlign,
          textRotation: element.rotation, textReferenceZoom: zoom,
          textBackgroundEnabled: element.backgroundEnabled, textBackgroundColor: element.backgroundColor,
          textBackgroundOpacity: element.backgroundOpacity,
          textBorderEnabled: element.borderEnabled, textBorderColor: element.borderColor,
          textBorderWidth: (element.borderWidth ?? 0) * scale, textOutlineEnabled: false,
        },
      });
    } else if (element.type === "shape") {
      if (element.symbolId) {
        feature = makeFeature({ type: "Point", coordinates: toCoordinate({ x: element.x + element.width / 2, y: element.y + element.height / 2 }) }, {
          type: "marker", symbol: { type: "builtin", id: element.symbolId },
          lineAttachmentFrame: attachmentFrame(element.width, element.height, Math.max(2, Math.max(element.width, element.height) * scale)),
          style: { color: element.fillColor, opacity: element.fillOpacity, markerSize: Math.max(2, Math.max(element.width, element.height) * scale), markerRotation: element.rotation },
        });
      } else {
        const style = zoneStyle(element, scale);
        const quickKind = element.shape === "circle" && element.width !== element.height ? "ellipse" : element.shape;
        const quickShape = quickKind === "rectangle" || quickKind === "circle" || quickKind === "ellipse";
        const cornerRadius = quickKind === "rectangle" ? getDrawnMarkerRectangleRadius(element) : 0;
        feature = makeFeature(polygon(getEditableMarkerShapePoints(element), toCoordinate), {
          type: "zone", zoneVariant: quickShape ? "shape" : "polygon",
          ...(quickShape ? { zoneShapeKind: quickKind } : {}),
          style: {
            ...style, zoneShapeWidth: element.width * scale, zoneShapeHeight: element.height * scale, zoneShapeRotation: element.rotation,
            ...(cornerRadius > 0 ? { zoneShapeCornerRadiusRatio: cornerRadius / Math.min(element.width, element.height) } : {}),
          },
        });
      }
    } else if (element.type === "path" && element.closed) {
      if (element.points.length < 3) return [];
      feature = makeFeature(polygon(element.points, toCoordinate), {
        type: "zone", zoneVariant: element.lineVariant === "freehand" ? "freehand" : "polygon",
        style: { ...zoneStyle(element, scale), freehandSmoothing: element.smoothing },
      });
    } else {
      const points = element.type === "path" ? element.points : [{ x: element.x1, y: element.y1 }, { x: element.x2, y: element.y2 }];
      if (points.length < 2) return [];
      const handles = element.type === "path" && element.lineVariant === "curved"
        ? element.rawPoints ?? [points[0], points[Math.floor(points.length / 2)], points[points.length - 1]]
        : [];
      const curve = handles.length >= 3 ? createMultiCurvedLine(limitPoints(handles, 64).map(toCoordinate), "spline") : null;
      feature = makeFeature({ type: "LineString", coordinates: curve?.coordinates ?? points.map(toCoordinate) }, {
        type: "line",
        lineVariant: curve ? "curved" : element.type === "path" && element.lineVariant === "freehand" ? "freehand" : "straight",
        ...(curve ? { curveHandleIndices: curve.indices, curveInterpolation: "spline" } : {}),
        style: { ...lineStyle(element, scale), ...(element.type === "path" ? { freehandSmoothing: element.smoothing } : {}) },
      });
    }
    return [feature];
  });

  return applyContourAttachments(features, 12 * scale / worldSize)
    .map(keepRegularLineAttachmentSpacing).map(keepRegularContourAttachmentSpacing);
}
