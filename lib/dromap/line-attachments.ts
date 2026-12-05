import type { DroMapCompositionLegend, DroMapContourAnchor, DroMapFeature, DroMapFeatureStyle, DroMapLineAttachment } from "./feature";

type Point = { x: number; y: number };
type Coordinate = [number, number];

const MAX_RENDERED_ATTACHMENTS = 512;

export function projectAttachmentPoint([lng, lat]: Coordinate): Point {
  const radians = Math.max(-85.05112878, Math.min(85.05112878, lat)) * Math.PI / 180;
  return { x: (lng + 180) / 360, y: (1 - Math.asinh(Math.tan(radians)) / Math.PI) / 2 };
}

function unprojectPoint({ x, y }: Point): Coordinate {
  return [x * 360 - 180, Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180 / Math.PI];
}

export function getAttachmentPath(points: Point[]) {
  let length = 0;
  const spans = points.slice(1).flatMap((point, index) => {
    const start = points[index];
    const dx = point.x - start.x;
    const dy = point.y - start.y;
    const spanLength = Math.hypot(dx, dy);
    if (spanLength === 0) return [];
    const span = { start, x: dx / spanLength, y: dy / spanLength, offset: length, length: spanLength, index };
    length += spanLength;
    return [span];
  });
  return { spans, length };
}

export function findAttachmentAnchor(path: ReturnType<typeof getAttachmentPath>, point: Point) {
  let closest: { position: number; distance: number; origin: Point; tangent: Point; edge: { index: number; fraction: number } } | undefined;
  for (const span of path.spans) {
    const along = (point.x - span.start.x) * span.x + (point.y - span.start.y) * span.y;
    const offset = Math.min(span.length, Math.max(0, along));
    const origin = { x: span.start.x + offset * span.x, y: span.start.y + offset * span.y };
    const distance = Math.hypot(point.x - origin.x, point.y - origin.y);
    if (!closest || distance < closest.distance) {
      closest = { position: (span.offset + offset) / path.length, distance, origin, tangent: span, edge: { index: span.index, fraction: offset / span.length } };
    }
  }
  return closest;
}

export function getAttachmentPointAtDistance(path: ReturnType<typeof getAttachmentPath>, distance: number) {
  const span = path.spans.find(({ offset, length }) => offset + length >= distance);
  if (!span) return;
  const along = Math.max(0, Math.min(span.length, distance - span.offset));
  return {
    point: { x: span.start.x + along * span.x, y: span.start.y + along * span.y },
    tangent: span,
  };
}

export function getFeatureAttachmentPoints(feature: DroMapFeature): Point[] {
  const { geometry } = feature;
  const { lineAttachmentFrame: frame, style, type } = feature.properties;
  if (geometry.type === "Point" && frame) {
    const center = projectAttachmentPoint(geometry.coordinates);
    const size = type === "marker"
      ? (style.markerSize ?? frame.referenceSize) / (style.renderScale || 1)
      : style.fontSize ?? frame.referenceSize;
    const scale = size / frame.referenceSize;
    const angle = (type === "marker" ? style.markerRotation ?? 0 : style.textRotation ?? 0) * Math.PI / 180;
    const cos = Math.cos(angle), sin = Math.sin(angle);
    return [[-1, -1], [1, -1], [1, 1], [-1, 1], [-1, -1]].map(([x, y]) => {
      const dx = x * frame.width * scale / 2, dy = y * frame.height * scale / 2;
      return { x: center.x + dx * cos - dy * sin, y: center.y + dx * sin + dy * cos };
    });
  }
  const coordinates = geometry.type === "LineString" ? geometry.coordinates
    : geometry.type === "Polygon" ? geometry.coordinates[0] ?? [] : [];
  const points = coordinates.map(projectAttachmentPoint);
  if (geometry.type === "Polygon" && points.length > 2) {
    const [first, last] = [points[0], points[points.length - 1]];
    if (first.x !== last.x || first.y !== last.y) points.push(first);
  }
  return points;
}

function isClosedFeature(feature: DroMapFeature) {
  return feature.geometry.type === "Polygon" ||
    (feature.geometry.type === "Point" && !!feature.properties.lineAttachmentFrame);
}

function isRectangleContour(feature: DroMapFeature) {
  return feature.geometry.type === "Polygon" && feature.properties.zoneShapeKind === "rectangle";
}

function getAttachmentEdge(
  attachment: DroMapContourAnchor,
  path: ReturnType<typeof getAttachmentPath>,
  pointCount: number,
  ellipse: boolean,
) {
  const edge = attachment.edge;
  if (!edge) return;
  if (edge.pointCount === pointCount) {
    const span = path.spans.find(({ index }) => index === edge.index);
    if (span) return { span, fraction: edge.fraction };
  }
  if (ellipse) {
    // The sample count changes at different sizes, but its angular phase stays the same.
    const parameter = (edge.index + edge.fraction) / (edge.pointCount - 1) * (pointCount - 1);
    const index = Math.min(pointCount - 2, Math.floor(parameter));
    const span = path.spans.find((item) => item.index === index);
    if (span) return { span, fraction: parameter - index };
  }
}

function getAnchorDistance(anchor: DroMapContourAnchor, path: ReturnType<typeof getAttachmentPath>,
  pointCount: number, ellipse: boolean) {
  const edge = getAttachmentEdge(anchor, path, pointCount, ellipse);
  return edge ? edge.span.offset + edge.fraction * edge.span.length : anchor.position * path.length;
}

function isArrowAttachment(attachment: DroMapLineAttachment) {
  return !attachment.decoration && (attachment.style.arrowStart || attachment.style.arrowEnd);
}

function contourAttachmentsMatch(a: DroMapLineAttachment, b: DroMapLineAttachment, tolerance: number) {
  const isZone = a.decoration?.type === "zone";
  if (!isZone && a.decoration?.symbolId !== "circle") {
    const angle = (b.decoration?.rotationOffset ?? 0) - (a.decoration?.rotationOffset ?? 0);
    if (Math.cos(angle) < Math.cos(0.25)) return false;
  }
  const stride = isZone ? Math.max(1, Math.floor(a.offsets.length / 16)) : 1;
  return a.offsets.every(([x, y], index) => {
    if (index % stride) return true;
    const nearby = ([otherX, otherY]: Coordinate) => Math.hypot(x - otherX, y - otherY) <= tolerance;
    return isZone ? b.offsets.some(nearby) : nearby(b.offsets[index]);
  });
}

/** Recognize equally spaced figures on a whole contour or along a continuous arc. */
export function keepRegularContourAttachmentSpacing(feature: DroMapFeature): DroMapFeature {
  const attachments = feature.properties.lineAttachments;
  if (!isClosedFeature(feature) || !attachments || attachments.length < 3) return feature;
  const { length } = getAttachmentPath(getFeatureAttachmentPoints(feature));
  if (!length) return feature;
  const rectangle = isRectangleContour(feature);

  const groups = new Map<string, DroMapLineAttachment[]>();
  const result: DroMapLineAttachment[] = [];
  let recognizedSeries = false;
  for (const attachment of attachments) {
    if (attachment.distance !== undefined || attachment.repeat || !attachment.referenceLength ||
        (rectangle && !attachment.edge)) {
      result.push(attachment);
      continue;
    }
    const key = JSON.stringify([attachment.style, attachment.decoration?.type, attachment.decoration?.label,
      attachment.decoration?.symbolId, attachment.decoration?.style, attachment.offsets.length,
      rectangle ? attachment.edge?.index : null]);
    const group = groups.get(key);
    if (group) group.push(attachment);
    else groups.set(key, [attachment]);
  }

  for (const group of groups.values()) {
    const sorted = [...group].sort((a, b) => a.position - b.position);
    const gaps = sorted.map((item, index) => {
      const next = sorted[index + 1];
      return next ? next.position - item.position : 1 + sorted[0].position - item.position;
    });
    const largestGap = gaps.indexOf(Math.max(...gaps));
    const first = sorted[(largestGap + 1) % sorted.length];
    const extent = Math.max(...first.offsets.map(([x, y]) => Math.hypot(x, y)));
    const step = (1 - gaps[largestGap]) / (sorted.length - 1);
    const similar = sorted.length >= 3 && step * length >= 1e-12 &&
      sorted.every((attachment) => contourAttachmentsMatch(first, attachment, extent * 0.3));
    if (!similar || gaps.some((gap, index) => index !== largestGap && Math.abs(gap - step) > step * 0.25)) {
      result.push(...group);
      continue;
    }

    const ring = Math.abs(gaps[largestGap] - step) <= step * 0.25;
    recognizedSeries = true;
    if (rectangle || (!ring && isArrowAttachment(first))) {
      // Save each authored anchor so resizing can preserve the ends and the original face.
      const start = (largestGap + 1) % sorted.length;
      const ordered = [...sorted.slice(start), ...sorted.slice(0, start)];
      result.push(...ordered.map((attachment, index) => {
        const next = ordered[index + 1];
        return next ? {
          ...attachment,
          repeat: {
            contour: "arc" as const, step: step * length, endMargin: 0,
            arcEnd: { position: next.position, edge: next.edge },
          },
        } : attachment;
      }));
      continue;
    }
    result.push({
      ...first,
      repeat: {
        contour: ring ? "ring" : "arc",
        step: (ring ? 1 / sorted.length : step) * length,
        endMargin: ring ? 0 : gaps[largestGap] * length,
      },
    });
  }
  return recognizedSeries ? { ...feature, properties: { ...feature.properties, lineAttachments: result } } : feature;
}

/** Recognize an evenly spaced run while leaving independent attachments at their relative positions. */
export function keepRegularLineAttachmentSpacing(feature: DroMapFeature): DroMapFeature {
  const attachments = feature.properties.lineAttachments;
  if (feature.geometry.type !== "LineString" || !attachments || attachments.length < 3 ||
      attachments.some((attachment) => attachment.distance !== undefined || attachment.decoration)) return feature;

  const sorted = [...attachments].sort((a, b) => a.position - b.position);
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  const direction = (attachment: DroMapLineAttachment) => {
    const [x1, y1] = attachment.offsets[0];
    const [x2, y2] = attachment.offsets[attachment.offsets.length - 1];
    return [x2 - x1, y2 - y1] as const;
  };
  const [dx, dy] = direction(first);
  const firstLength = Math.hypot(dx, dy);
  const positionStep = (last.position - first.position) / (sorted.length - 1);
  if (!firstLength || positionStep <= 0) return feature;
  const style = JSON.stringify(first.style);
  const regular = sorted.every((attachment, index) => {
    const [x, y] = direction(attachment);
    const length = Math.hypot(x, y);
    return Math.abs(attachment.position - first.position - index * positionStep) <= positionStep * 0.3 &&
      Math.abs(length - firstLength) <= firstLength * 0.25 &&
      x * dx + y * dy >= length * firstLength * 0.94 &&
      JSON.stringify(attachment.style) === style;
  });
  if (!regular) return feature;

  const { length } = getAttachmentPath(getFeatureAttachmentPoints(feature));
  if (!length || positionStep * length < 1e-12) return feature;
  return {
    ...feature,
    properties: {
      ...feature.properties,
      lineAttachments: sorted.map((attachment, index) => ({
        ...attachment,
        distance: attachment.position * length,
        ...(index === sorted.length - 1 ? {
          repeat: { step: positionStep * length, endMargin: (1 - last.position) * length },
        } : {}),
      })),
    },
  };
}

export function normalizeFeatureAttachments(feature: DroMapFeature): DroMapFeature {
  if (!isClosedFeature(feature)) return keepRegularLineAttachmentSpacing(feature);
  const attachments = feature.properties.lineAttachments;
  if (!attachments?.some((attachment) => !attachment.referenceLength)) return feature;
  const { length } = getAttachmentPath(getFeatureAttachmentPoints(feature));
  if (length <= 1e-12) return feature;
  return keepRegularContourAttachmentSpacing({
    ...feature,
    properties: {
      ...feature.properties,
      lineAttachments: attachments.map((attachment) => attachment.referenceLength
        ? attachment
        : { ...attachment, referenceLength: length }),
    },
  });
}

function getAttachmentPlacements(attachments: DroMapLineAttachment[], pathLength: number) {
  const series = attachments.find((attachment) => attachment.repeat && attachment.distance !== undefined);
  const end = pathLength - (series?.repeat?.endMargin ?? 0);
  // The tolerance avoids losing the last arrow to floating-point rounding at the same endpoint.
  const limit = end + Math.max(1e-13, pathLength * 1e-10);
  const placements = attachments.flatMap((attachment) => {
    if (attachment.repeat?.contour && !attachment.repeat.arcEnd) return [];
    const distance = attachment.distance ?? attachment.position * pathLength;
    return attachment.distance === undefined || distance <= limit ? [{ attachment, distance }] : [];
  });

  if (series?.repeat && series.distance !== undefined && series.repeat.step >= 1e-12) {
    for (let index = 1; placements.length < MAX_RENDERED_ATTACHMENTS; index += 1) {
      const distance = series.distance + index * series.repeat.step;
      if (distance > limit) break;
      placements.push({ attachment: series, distance });
    }
  }
  return placements;
}

function scaleDecorationStyle(style: DroMapFeatureStyle, geometryScale: number, visualScale: number) {
  const scaled = { ...style };
  for (const key of ["weight", "markerSize", "zoneHatchingWeight", "zoneHatchingSpacing", "zoneDotsRadius", "zoneDotsSpacing"] as const) {
    const value = style[key];
    if (value !== undefined) scaled[key] = value * geometryScale * visualScale;
  }
  for (const key of ["fontSize", "textBorderWidth"] as const) {
    const value = style[key];
    if (value !== undefined) scaled[key] = value * geometryScale;
  }
  return scaled;
}

function getLegacyRectanglePlacements(
  attachment: DroMapLineAttachment,
  path: ReturnType<typeof getAttachmentPath>,
  pointCount: number,
  limit: number,
) {
  const { repeat, referenceLength, edge } = attachment;
  const currentEdge = getAttachmentEdge(attachment, path, pointCount, false);
  if (!repeat || !referenceLength || !edge || !currentEdge) return [];

  const arc = Math.max(0, referenceLength - repeat.endMargin) / referenceLength;
  const closedRing = repeat.contour === "ring";
  const intervals = Math.max(1, Math.min(MAX_RENDERED_ATTACHMENTS,
    Math.round(arc * referenceLength / repeat.step)));
  const authoredCount = Math.min(limit, intervals + (closedRing ? 0 : 1));
  // Recover the original proportions from the normalized position and its position on the edge.
  const firstSides = Math.ceil(edge.index / 2) + (edge.index % 2 === 0 ? edge.fraction : 0);
  const secondSides = Math.floor(edge.index / 2) + (edge.index % 2 === 1 ? edge.fraction : 0);
  const coefficient = firstSides - secondSides;
  const inferred = (attachment.position - 0.5 * secondSides) / coefficient;
  const canInfer = Math.abs(coefficient) > 1e-8 && inferred > 0 && inferred < 0.5;
  const resized = Math.abs(path.length - referenceLength) > referenceLength * 1e-6;
  if (pointCount !== 5 || path.spans.length !== 4 || (!canInfer && resized)) {
    // With only a starting edge, favor that edge over guessing an unmarked face.
    const available = currentEdge.span.length * (1 - currentEdge.fraction);
    const length = Math.min(available, arc * path.length);
    const start = currentEdge.span.offset + currentEdge.fraction * currentEdge.span.length;
    return Array.from({ length: authoredCount }, (_, index) =>
      start + index * length / Math.max(1, authoredCount - 1));
  }
  const firstSide = canInfer ? inferred : path.spans[0].length / path.length;
  const secondSide = 0.5 - firstSide;
  const boundaries = [0, firstSide, 0.5, 0.5 + firstSide, 1];
  const authored = Array.from({ length: authoredCount }, (_, index) => {
    if (index === 0) return { index: edge.index, distance: currentEdge.span.offset + currentEdge.fraction * currentEdge.span.length };
    const position = (attachment.position + index * arc / intervals) % 1;
    const indexOnPath = boundaries.findIndex((boundary) => position < boundary) - 1;
    const span = path.spans[indexOnPath];
    const originalSide = indexOnPath % 2 === 0 ? firstSide : secondSide;
    return { index: indexOnPath, distance: span.offset + (position - boundaries[indexOnPath]) / originalSide * span.length };
  });
  const distances = authored.map(({ distance }) => distance);
  for (let index = 1; index < authored.length && distances.length < limit; index += 1) {
    const from = authored[index - 1], to = authored[index];
    if (from.index !== to.index || to.distance <= from.distance) continue;
    const gap = to.distance - from.distance;
    const parts = Math.min(limit - distances.length + 1, Math.max(1, Math.round(gap / repeat.step)));
    for (let part = 1; part < parts; part += 1) distances.push(from.distance + part * gap / parts);
  }
  return distances;
}

/** Rebuild attached figures from the current geometry, including during handle previews. */
export function getAttachedFeatures(feature: DroMapFeature, visualScale = 1): DroMapFeature[] {
  const attachments = feature.properties.lineAttachments;
  if (!attachments?.length) return [];
  const points = getFeatureAttachmentPoints(feature);
  const path = getAttachmentPath(points);
  if (!path.length) return [];
  const closed = isClosedFeature(feature);
  const rectangle = isRectangleContour(feature);
  const ellipse = feature.properties.zoneShapeKind === "ellipse" || feature.properties.zoneShapeKind === "circle";
  let placements = getAttachmentPlacements(attachments, path.length);
  const anchorKey = (anchor: DroMapContourAnchor, attachment: DroMapLineAttachment) =>
    JSON.stringify([anchor.position, anchor.edge, attachment.style, attachment.offsets.length,
      attachment.decoration?.type, attachment.decoration?.label, attachment.decoration?.symbolId, attachment.decoration?.style]);
  const arcs = new Map(attachments.filter((attachment) => attachment.repeat?.arcEnd)
    .map((attachment) => [anchorKey(attachment, attachment), attachment]));
  const interior = new Set([...arcs.values()].map((attachment) =>
    anchorKey(attachment.repeat!.arcEnd!, attachment)));
  for (const attachment of attachments) {
    const repeat = attachment.repeat;
    if (!closed || !repeat?.contour || repeat.step < 1e-12) continue;
    const start = getAnchorDistance(attachment, path, points.length, ellipse);
    const limit = MAX_RENDERED_ATTACHMENTS - placements.length;
    if (limit <= 0) break;
    if (repeat.arcEnd) {
      if (interior.has(anchorKey(attachment, attachment))) continue;
      const edges: DroMapLineAttachment[] = [];
      let total = 0;
      let edge: DroMapLineAttachment | undefined = attachment;
      const seen = new Set<DroMapLineAttachment>();
      while (edge?.repeat?.arcEnd && !seen.has(edge)) {
        const from = getAnchorDistance(edge, path, points.length, ellipse);
        const endAnchor: DroMapContourAnchor = edge.repeat.arcEnd;
        const to = getAnchorDistance(endAnchor, path, points.length, ellipse);
        if (rectangle) {
          const face = getAttachmentEdge(edge, path, points.length, false)?.span;
          if (!face || face !== getAttachmentEdge(endAnchor, path, points.length, false)?.span || to <= from) break;
        }
        const gap = rectangle ? to - from : (to - from + path.length) % path.length;
        if (Math.min(gap, path.length - gap) <= path.length * 1e-10 || total + gap >= path.length) break;
        edges.push(edge);
        seen.add(edge);
        total += gap;
        edge = arcs.get(anchorKey(endAnchor, edge));
      }
      if (!edges.length) continue;
      const desired = Math.max(edges.length, Math.round(total / repeat.step));
      if (desired === edges.length && Math.abs(total / edges.length - repeat.step) < repeat.step * 0.02) continue;
      const replace = new Set(edges.slice(1));
      placements = placements.filter(({ attachment }) => !replace.has(attachment));
      const intervals = Math.min(MAX_RENDERED_ATTACHMENTS - placements.length + 1, desired);
      const { edge: _edge, repeat: _repeat, ...generated } = attachment;
      for (let index = 1; index < intervals; index += 1) {
        placements.push({ attachment: generated, distance: (start + index * total / intervals) % path.length });
      }
      continue;
    }
    if (rectangle) {
      for (const distance of getLegacyRectanglePlacements(attachment, path, points.length, limit)) {
        placements.push({ attachment, distance });
      }
      continue;
    }
    if (repeat.contour === "arc" && isArrowAttachment(attachment) && attachment.referenceLength) {
      // Older files stored the original arc length, without its last edge.
      const originalFraction = Math.max(0, Math.min(1, 1 - repeat.endMargin / attachment.referenceLength));
      const arc = originalFraction * path.length;
      const intervals = Math.min(limit - 1, Math.max(1, Math.round(arc / repeat.step)));
      for (let index = 0; index <= intervals; index += 1) {
        placements.push({ attachment, distance: (start + (intervals ? index * arc / intervals : 0)) % path.length });
      }
      continue;
    }
    const count = Math.min(limit, repeat.contour === "ring"
      ? Math.max(1, Math.round(path.length / repeat.step))
      : Math.max(1, 1 + Math.floor((path.length - repeat.endMargin) / repeat.step + 1e-8)));
    const step = repeat.contour === "ring" ? path.length / count : repeat.step;
    for (let index = 0; index < count; index += 1) {
      placements.push({ attachment, distance: (start + index * step) % path.length });
    }
  }

  return placements.map(({ attachment, distance: offset }, index) => {
    const distance = Math.min(path.length, offset);
    const edge = attachment.repeat?.contour && !attachment.repeat.arcEnd
      ? undefined : getAttachmentEdge(attachment, path, points.length, ellipse);
    const span = edge?.span ?? path.spans.find(({ offset, length }) => offset + length >= distance) ?? path.spans[path.spans.length - 1];
    const localDistance = edge ? span.length * edge.fraction : distance - span.offset;
    const geometryScale = closed && attachment.referenceLength
      ? Math.max(0.01, Math.min(64, path.length / attachment.referenceLength)) : 1;
    const lengthScale = attachment.decoration ? geometryScale : Math.min(1.25, geometryScale);
    const coordinates = attachment.offsets.map(([along, normal]) => unprojectPoint({
      x: span.start.x + (localDistance + along * lengthScale) * span.x - normal * lengthScale * span.y,
      y: span.start.y + (localDistance + along * lengthScale) * span.y + normal * lengthScale * span.x,
    }));
    const decoration = attachment.decoration;
    if (decoration) {
      const style = scaleDecorationStyle(decoration.style, geometryScale, visualScale);
      const angle = Math.atan2(span.y, span.x) * 180 / Math.PI + (decoration.rotationOffset ?? 0) * 180 / Math.PI;
      return {
        type: "Feature",
        id: `${feature.id}-attachment-${index}`,
        geometry: decoration.type === "zone"
          ? { type: "Polygon", coordinates: [coordinates] }
          : { type: "Point", coordinates: coordinates[0] },
        properties: {
          type: decoration.type,
          label: decoration.label,
          compositionLegend: feature.properties.compositionLegend,
          ...(decoration.type === "marker" && decoration.symbolId ? { symbol: { type: "builtin", id: decoration.symbolId } } : {}),
          style: {
            ...style,
            ...(decoration.type === "text" ? { textRotation: angle, textReferenceZoom: feature.properties.style.visualReferenceZoom } : {}),
            ...(decoration.type === "marker" ? { markerRotation: angle } : {}),
          },
          meta: { version: 1 },
        },
      };
    }
    return {
      type: "Feature",
      id: `${feature.id}-attachment-${index}`,
      geometry: { type: "LineString", coordinates },
      properties: {
        type: "line",
        label: feature.properties.label,
        compositionLegend: feature.properties.compositionLegend,
        style: {
          color: feature.properties.style.color,
          opacity: feature.properties.style.opacity,
          ...attachment.style,
          weight: (attachment.style.weight === undefined
            ? feature.properties.style.weight ?? 3
            : attachment.style.weight * visualScale) * Math.min(1, geometryScale),
          renderScale: feature.properties.style.renderScale,
        },
        meta: { version: 1 },
      },
    };
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readDecoration(value: unknown): DroMapLineAttachment["decoration"] {
  if (!isRecord(value) || (value.type !== "zone" && value.type !== "marker" && value.type !== "text") ||
      typeof value.label !== "string" || !isRecord(value.style)) return undefined;
  const raw = value.style;
  const style: DroMapFeatureStyle = {};
  for (const key of ["color", "fillColor", "zoneHatchingColor", "zoneDotsColor", "textBackgroundColor", "textBorderColor"] as const) {
    const color = raw[key];
    if (typeof color === "string" && /^#[\da-f]{3}([\da-f]{3})?$/i.test(color)) style[key] = color;
  }
  for (const key of ["opacity", "fillOpacity", "textBackgroundOpacity"] as const) {
    const opacity = raw[key];
    if (typeof opacity === "number" && Number.isFinite(opacity)) style[key] = Math.max(0, Math.min(1, opacity));
  }
  for (const key of ["weight", "markerSize", "fontSize", "textBorderWidth", "zoneHatchingWeight", "zoneHatchingSpacing", "zoneDotsRadius", "zoneDotsSpacing"] as const) {
    const size = raw[key];
    if (typeof size === "number" && Number.isFinite(size)) style[key] = Math.max(0, Math.min(4096, size));
  }
  for (const key of ["zoneStrokeEnabled", "zoneFillEnabled", "zoneDotsEnabled", "textBackgroundEnabled", "textBorderEnabled", "textBold", "textOutlineEnabled"] as const) {
    const flag = raw[key];
    if (typeof flag === "boolean") style[key] = flag;
  }
  const { dashStyle, textAlign, zoneHatchingStyle } = raw;
  if (dashStyle === "solid" || dashStyle === "dashed" || dashStyle === "dotted") style.dashStyle = dashStyle;
  if (textAlign === "left" || textAlign === "center" || textAlign === "right") style.textAlign = textAlign;
  if (zoneHatchingStyle === "none" || zoneHatchingStyle === "horizontal" || zoneHatchingStyle === "vertical" ||
      zoneHatchingStyle === "diagonal-right" || zoneHatchingStyle === "diagonal-left") style.zoneHatchingStyle = zoneHatchingStyle;
  const { symbolId, rotationOffset } = value;
  return {
    type: value.type,
    label: value.label.slice(0, 1000),
    style,
    ...(typeof symbolId === "string" && /^[\w-]{1,120}$/.test(symbolId)
      ? { symbolId: symbolId as NonNullable<DroMapLineAttachment["decoration"]>["symbolId"] } : {}),
    ...(typeof rotationOffset === "number" && Number.isFinite(rotationOffset) && Math.abs(rotationOffset) <= Math.PI
      ? { rotationOffset } : {}),
  };
}

function readContourAnchor(value: unknown): DroMapContourAnchor | undefined {
  if (!isRecord(value) || typeof value.position !== "number" || !Number.isFinite(value.position) ||
      value.position < 0 || value.position > 1) return undefined;
  const { edge } = value;
  if (isRecord(edge) && typeof edge.index === "number" && Number.isInteger(edge.index) &&
      edge.index >= 0 && typeof edge.pointCount === "number" && Number.isInteger(edge.pointCount) &&
      edge.index + 1 < edge.pointCount && typeof edge.fraction === "number" &&
      edge.fraction >= 0 && edge.fraction <= 1) {
    return { position: value.position, edge: { index: edge.index, fraction: edge.fraction, pointCount: edge.pointCount } };
  }
  return { position: value.position };
}

export function readLineAttachments(value: unknown): DroMapLineAttachment[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const list = value.slice(0, 100).flatMap((item): DroMapLineAttachment[] => {
    if (!isRecord(item) || !Array.isArray(item.offsets) ||
        item.offsets.length > 513 || !isRecord(item.style)) return [];
    const anchor = readContourAnchor(item);
    if (!anchor) return [];
    const decoration = readDecoration(item.decoration);
    if (item.decoration !== undefined && !decoration) return [];
    const minimumPoints = decoration?.type === "zone" ? 4 : decoration ? 1 : 2;
    if (item.offsets.length < minimumPoints) return [];
    const validOffsets = item.offsets.every((point) => Array.isArray(point) && point.length === 2 &&
      point.every((coordinate) => typeof coordinate === "number" && Number.isFinite(coordinate) && Math.abs(coordinate) <= 1));
    if (!validOffsets) return [];
    const { color, weight, opacity, dashStyle, arrowStart, arrowEnd, drawnArrowHead } = item.style;
    const distance = typeof item.distance === "number" && Number.isFinite(item.distance) && item.distance >= 0
      ? item.distance : undefined;
    const arcEnd = isRecord(item.repeat) && item.repeat.contour === "arc" ? readContourAnchor(item.repeat.arcEnd) : undefined;
    const repeat: DroMapLineAttachment["repeat"] = isRecord(item.repeat) && typeof item.repeat.step === "number" && Number.isFinite(item.repeat.step) &&
      item.repeat.step >= 1e-12 && typeof item.repeat.endMargin === "number" && Number.isFinite(item.repeat.endMargin) &&
      item.repeat.endMargin >= 0 ? {
        step: item.repeat.step, endMargin: item.repeat.endMargin,
        ...(item.repeat.contour === "ring" || item.repeat.contour === "arc" ? { contour: item.repeat.contour } : {}),
        ...(arcEnd ? { arcEnd } : {}),
      } : undefined;
    return [{
      ...anchor,
      ...(distance !== undefined ? { distance } : {}),
      ...(repeat && (distance !== undefined || repeat.contour) ? { repeat } : {}),
      ...(typeof item.referenceLength === "number" && Number.isFinite(item.referenceLength) && item.referenceLength > 1e-12
        ? { referenceLength: item.referenceLength } : {}),
      ...(decoration ? { decoration } : {}),
      offsets: item.offsets.map(([x, y]) => [x, y]),
      style: {
        ...(typeof color === "string" && /^#[\da-f]{3}([\da-f]{3})?$/i.test(color) ? { color } : {}),
        ...(typeof weight === "number" && Number.isFinite(weight) ? { weight: Math.min(300, Math.max(0.25, weight)) } : {}),
        ...(typeof opacity === "number" && Number.isFinite(opacity) ? { opacity: Math.min(1, Math.max(0, opacity)) } : {}),
        ...(dashStyle === "solid" || dashStyle === "dashed" || dashStyle === "dotted" ? { dashStyle } : {}),
        arrowStart: arrowStart === true,
        arrowEnd: arrowEnd === true,
        ...(isRecord(drawnArrowHead) && typeof drawnArrowHead.lengthToWeight === "number" &&
          drawnArrowHead.lengthToWeight > 0 && drawnArrowHead.lengthToWeight <= 64 &&
          typeof drawnArrowHead.halfWidthToWeight === "number" && drawnArrowHead.halfWidthToWeight > 0 &&
          drawnArrowHead.halfWidthToWeight <= 48 ? {
            drawnArrowHead: { lengthToWeight: drawnArrowHead.lengthToWeight, halfWidthToWeight: drawnArrowHead.halfWidthToWeight },
          } : {}),
      },
    }];
  });
  return list.length ? list : undefined;
}

export function readLineAttachmentFrame(value: unknown): DroMapFeature["properties"]["lineAttachmentFrame"] {
  if (!isRecord(value)) return undefined;
  const { width, height, referenceSize } = value;
  if (typeof width !== "number" || width <= 0 || !Number.isFinite(width) || typeof height !== "number" ||
      height <= 0 || !Number.isFinite(height) || typeof referenceSize !== "number" ||
      referenceSize <= 0 || !Number.isFinite(referenceSize)) return undefined;
  return { width, height, referenceSize };
}
export function readCompositionLegend(value: unknown): DroMapCompositionLegend | undefined {
  if (!isRecord(value) || typeof value.markerId !== "string" || typeof value.placementId !== "string" ||
      !value.markerId.trim() || !value.placementId.trim() ||
      value.markerId.length > 240 || value.placementId.length > 240) return undefined;
  return { markerId: value.markerId, placementId: value.placementId };
}
