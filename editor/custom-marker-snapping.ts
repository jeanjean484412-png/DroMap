import { findAttachmentAnchor, getAttachmentPath, getAttachmentPointAtDistance } from "@/lib/dromap/line-attachments";
import type { DroMapDrawnMarkerElement, DroMapDrawnMarkerPoint as Point } from "@/stores/editor-custom-markers";
import { getEditableMarkerShapePoints } from "./custom-marker-placement";

type Interval = { start: number; end: number };
export const MARKER_SNAP_DISTANCE = 4;

export function getMarkerDimensionSnap(value: number, references: number[], tolerance = MARKER_SNAP_DISTANCE) {
  let closest: number | undefined;
  for (const reference of references) {
    if (reference > 0 && Math.abs(reference - value) <= tolerance &&
        (closest === undefined || Math.abs(reference - value) < Math.abs(closest - value))) closest = reference;
  }
  return closest;
}

export function getMarkerSnapSegments(element: DroMapDrawnMarkerElement): Point[] {
  if (element.type === "path") {
    return element.closed ? [...element.points, ...element.points.slice(0, 1)] : element.points;
  }
  if (element.type === "shape") {
    const points = getEditableMarkerShapePoints(element.symbolId ? { ...element, shape: "rectangle", cornerRadius: 0 } : element);
    return [...points, points[0]];
  }
  if (element.type === "text") {
    const points = getEditableMarkerShapePoints({
      ...element, type: "shape", shape: "rectangle", cornerRadius: 0,
      fillEnabled: false, fillColor: "", strokeColor: "", strokeWidth: 0,
    });
    return [...points, points[0]];
  }
  return [{ x: element.x1, y: element.y1 }, { x: element.x2, y: element.y2 }];
}

export function getMarkerArrowFoot(element: DroMapDrawnMarkerElement): Point | undefined {
  if (element.type === "text" || element.type === "shape") return;
  const isEnd = element.type === "arrow" || element.arrowEnd === true;
  if (!isEnd && !element.arrowStart) return;
  const points = getMarkerSnapSegments(element);
  return isEnd ? points[0] : points[points.length - 1];
}

export function getMarkerAttachmentFeet(element: DroMapDrawnMarkerElement): Point[] {
  const arrowFoot = getMarkerArrowFoot(element);
  if (arrowFoot) return [arrowFoot];
  if (element.type === "text" || (element.type === "shape" && element.symbolId)) {
    return [{ x: element.x + element.width / 2, y: element.y + element.height / 2 }];
  }
  const points = getMarkerSnapSegments(element);
  if (element.type !== "shape" && !(element.type === "path" && element.closed)) {
    return points.length ? [points[0], points[points.length - 1]] : [];
  }
  const rim = points.slice(0, -1);
  const step = Math.max(1, Math.floor(rim.length / 16));
  return rim.flatMap((point, index) => {
    if (index % step) return [];
    const next = rim[(index + 1) % rim.length];
    return [point, { x: (point.x + next.x) / 2, y: (point.y + next.y) / 2 }];
  });
}

export function isMarkerRectangle(element: DroMapDrawnMarkerElement) {
  return element.type === "shape" && element.shape === "rectangle" && !element.symbolId;
}

function orderMarkerContourAnchors(anchors: number[], closedLength: number): number[] {
  const sorted = [...anchors].sort((a, b) => a - b).filter((offset, index, all) => index === 0 || offset - all[index - 1] > 1e-6);
  if (!closedLength || sorted.length < 2) return sorted;
  // The unoccupied part of a closed contour is outside the two extremities.
  let largestGap = closedLength + sorted[0] - sorted[sorted.length - 1];
  let start = 0;
  for (let index = 1; index < sorted.length; index += 1) {
    const gap = sorted[index] - sorted[index - 1];
    if (gap > largestGap) {
      start = index;
      largestGap = gap;
    }
  }
  return [...sorted.slice(start), ...sorted.slice(0, start).map((offset) => offset + closedLength)];
}

/** Project on real segments, not only on endpoints or sampled points. */
export function findMarkerContourSnap(
  point: Point,
  elements: DroMapDrawnMarkerElement[],
  tolerance: number,
  repeatSpacing = false,
) {
  let best: { point: Point; distance: number; tangent: Point; spacingPoints?: [Point, Point, Point] } | undefined;
  let bestSpacing: typeof best;
  const figures = repeatSpacing ? elements.map((element) => ({
    element,
    feet: getMarkerAttachmentFeet(element),
  })) : [];

  for (const element of elements) {
    const segments = getMarkerSnapSegments(element);
    const path = getAttachmentPath(segments);
    const anchor = findAttachmentAnchor(path, point);
    if (!anchor || anchor.distance > tolerance) continue;
    if (!best || anchor.distance < best.distance) {
      best = { point: anchor.origin, tangent: anchor.tangent, distance: anchor.distance };
    }
    if (!repeatSpacing) continue;

    const first = segments[0], last = segments[segments.length - 1];
    const rectangle = isMarkerRectangle(element);
    const closed = !rectangle && first.x === last.x && first.y === last.y;
    const measured = figures.flatMap((figure) => {
      if (figure.element === element) return [];
      let closest: ReturnType<typeof findAttachmentAnchor>;
      for (const foot of figure.feet) {
        const projection = findAttachmentAnchor(path, foot);
        if (projection && (!closest || projection.distance < closest.distance)) closest = projection;
      }
      return closest && closest.distance <= tolerance && (!rectangle || closest.edge.index === anchor.edge.index)
        ? [closest.position * path.length] : [];
    });
    const ordered = orderMarkerContourAnchors(measured, closed ? path.length : 0);
    if (ordered.length < 2) continue;
    const edge = rectangle ? path.spans.find(({ index }) => index === anchor.edge.index) : undefined;
    const firstOffset = ordered[0], lastOffset = ordered[ordered.length - 1];
    const freeArc = closed ? path.length - (lastOffset - firstOffset) : 0;
    const limitStart = closed ? firstOffset - freeArc : edge?.offset ?? 0;
    const limitEnd = closed ? lastOffset + freeArc : edge ? edge.offset + edge.length : path.length;
    const at = (offset: number) => getAttachmentPointAtDistance(path,
      closed ? ((offset % path.length) + path.length) % path.length : offset);

    function consider(targetOffset: number, left: number, right: number) {
      if (targetOffset < limitStart || targetOffset > limitEnd) return;
      const target = at(targetOffset);
      const from = at(left), to = at(right);
      if (!target || !from || !to) return;
      const distance = Math.hypot(target.point.x - point.x, target.point.y - point.y);
      if (distance > tolerance || (bestSpacing && distance >= bestSpacing.distance)) return;
      if (ordered.some((offset) => {
        const existing = at(offset)?.point;
        return existing && Math.hypot(existing.x - point.x, existing.y - point.y) <= distance;
      })) return;
      const spacingPoints: [Point, Point, Point] = targetOffset < left ? [target.point, from.point, to.point] :
        targetOffset > right ? [from.point, to.point, target.point] : [from.point, target.point, to.point];
      bestSpacing = { ...target, distance, spacingPoints };
    }

    for (let index = 1; index < ordered.length; index += 1) {
      const left = ordered[index - 1], right = ordered[index];
      consider((left + right) / 2, left, right);
    }
    const second = ordered[1], penultimate = ordered[ordered.length - 2];
    consider(firstOffset - (second - firstOffset), firstOffset, second);
    consider(lastOffset + (lastOffset - penultimate), penultimate, lastOffset);
  }
  return bestSpacing ?? best;
}

export function snapMarkerLineAngle(start: Point, point: Point, references: number[], tangent?: Point) {
  const length = Math.hypot(point.x - start.x, point.y - start.y);
  if (length < 2) return point;
  const angle = Math.atan2(point.y - start.y, point.x - start.x);
  const nearest = (angles: number[]) => {
    let result: number | undefined;
    let bestDistance = 8 * Math.PI / 180;
    for (const reference of angles) {
      for (const offset of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
        const candidate = reference + offset;
        const distance = Math.abs(Math.atan2(Math.sin(angle - candidate), Math.cos(angle - candidate)));
        if (distance < bestDistance) { result = candidate; bestDistance = distance; }
      }
    }
    return result;
  };
  const locked = (tangent ? nearest([Math.atan2(tangent.y, tangent.x)]) : undefined) ?? nearest(references);
  return locked === undefined ? point : {
    x: start.x + Math.cos(locked) * length,
    y: start.y + Math.sin(locked) * length,
  };
}

export function snapMarkerLineIntersection(start: Point, end: Point, elements: DroMapDrawnMarkerElement[], tolerance: number) {
  const length = Math.hypot(end.x - start.x, end.y - start.y);
  if (length < 2) return end;
  const dx = (end.x - start.x) / length, dy = (end.y - start.y) / length;
  let best = length;
  let closest = tolerance;
  for (const element of elements) {
    const points = getMarkerSnapSegments(element);
    for (let index = 1; index < points.length; index += 1) {
      const a = points[index - 1], b = points[index];
      const sx = b.x - a.x, sy = b.y - a.y;
      const cross = dx * sy - dy * sx;
      if (Math.abs(cross) < 1e-8) continue;
      const ax = a.x - start.x, ay = a.y - start.y;
      const along = (ax * sy - ay * sx) / cross;
      const segment = (ax * dy - ay * dx) / cross;
      if (segment < 0 || segment > 1 || along < 2 || Math.abs(along - length) > closest) continue;
      best = along;
      closest = Math.abs(along - length);
    }
  }
  return best === length ? end : { x: start.x + dx * best, y: start.y + dy * best };
}

export function getEqualGapSnap(interval: Interval, references: Interval[], tolerance: number) {
  const sorted = [...references].sort((a, b) => a.start - b.start);
  const size = interval.end - interval.start;
  let best: { delta: number; target: number } | null = null;
  for (let index = 1; index < sorted.length; index += 1) {
    const left = sorted[index - 1], right = sorted[index];
    const gap = right.start - left.end;
    if (gap < 0) continue;
    if (gap < size) continue;
    const target = left.end + (gap - size) / 2;
    const delta = target - interval.start;
    if (Math.abs(delta) <= tolerance && (!best || Math.abs(delta) < Math.abs(best.delta))) {
      best = { delta, target };
    }
  }
  return best;
}
