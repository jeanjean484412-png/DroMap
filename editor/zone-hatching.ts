import L from "leaflet";

import type {
  DroMapFeature,
  DroMapZoneHatchingStyle,
} from "@/lib/dromap/feature";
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
} from "./zone-style";

export type Point2D = {
  x: number;
  y: number;
};

export type HatchSegment = [Point2D, Point2D];
export type HatchDot = Point2D;

const SVG_NAMESPACE = "http://www.w3.org/2000/svg";

function createSvgElement<K extends keyof SVGElementTagNameMap>(
  tagName: K,
): SVGElementTagNameMap[K] {
  return document.createElementNS(SVG_NAMESPACE, tagName);
}

function getDirectionForHatching(style: DroMapZoneHatchingStyle): Point2D {
  switch (style) {
    case "horizontal":
      return { x: 1, y: 0 };
    case "vertical":
      return { x: 0, y: 1 };
    case "diagonal-left":
      return { x: 1, y: 1 };
    case "diagonal-right":
      return { x: 1, y: -1 };
    default:
      return { x: 1, y: -1 };
  }
}

function normalizeVector(vector: Point2D): Point2D {
  const length = Math.hypot(vector.x, vector.y);

  if (length <= 0) {
    return { x: 1, y: 0 };
  }

  return {
    x: vector.x / length,
    y: vector.y / length,
  };
}

function dot(first: Point2D, second: Point2D) {
  return first.x * second.x + first.y * second.y;
}

function getPointAtSignedDistanceOnNormal(
  normal: Point2D,
  signedDistance: number,
): Point2D {
  return {
    x: normal.x * signedDistance,
    y: normal.y * signedDistance,
  };
}

function getSignedDistance(point: Point2D, normal: Point2D, offset: number) {
  return dot(point, normal) - offset;
}

function dedupeIntersections(intersections: { t: number; point: Point2D }[]) {
  const sorted = [...intersections].sort((a, b) => a.t - b.t);
  const deduped: { t: number; point: Point2D }[] = [];

  for (const item of sorted) {
    const previous = deduped[deduped.length - 1];

    if (!previous || Math.abs(previous.t - item.t) > 0.75) {
      deduped.push(item);
    }
  }

  return deduped;
}

function getPolygonIntersectionsWithLine(
  ring: Point2D[],
  direction: Point2D,
  normal: Point2D,
  offset: number,
) {
  const intersections: { t: number; point: Point2D }[] = [];

  for (let index = 0; index < ring.length; index += 1) {
    const start = ring[index];
    const end = ring[(index + 1) % ring.length];

    if (!start || !end) {
      continue;
    }

    const startDistance = getSignedDistance(start, normal, offset);
    const endDistance = getSignedDistance(end, normal, offset);

    if (Math.abs(startDistance) < 0.001 && Math.abs(endDistance) < 0.001) {
      intersections.push({ t: dot(start, direction), point: start });
      intersections.push({ t: dot(end, direction), point: end });
      continue;
    }

    if (Math.abs(startDistance) < 0.001) {
      intersections.push({ t: dot(start, direction), point: start });
      continue;
    }

    if (Math.abs(endDistance) < 0.001) {
      intersections.push({ t: dot(end, direction), point: end });
      continue;
    }

    if (startDistance * endDistance > 0) {
      continue;
    }

    const ratio = startDistance / (startDistance - endDistance);

    if (ratio < 0 || ratio > 1) {
      continue;
    }

    const point = {
      x: start.x + (end.x - start.x) * ratio,
      y: start.y + (end.y - start.y) * ratio,
    };

    intersections.push({ t: dot(point, direction), point });
  }

  return dedupeIntersections(intersections);
}

export function createHatchSegmentsForRing(
  ring: Point2D[],
  options: {
    style: DroMapZoneHatchingStyle;
    spacing: number;
    margin?: number;
  },
): HatchSegment[] {
  if (ring.length < 3 || options.style === "none") {
    return [];
  }

  const direction = normalizeVector(getDirectionForHatching(options.style));
  const normal = normalizeVector({ x: -direction.y, y: direction.x });
  const spacing = Math.max(2, options.spacing);
  const margin = Math.max(0, options.margin ?? spacing * 2);
  const signedDistances = ring.map((point) => dot(point, normal));
  const minDistance = Math.min(...signedDistances) - margin;
  const maxDistance = Math.max(...signedDistances) + margin;
  const firstOffset = Math.floor(minDistance / spacing) * spacing;
  const segments: HatchSegment[] = [];

  for (let offset = firstOffset; offset <= maxDistance; offset += spacing) {
    const intersections = getPolygonIntersectionsWithLine(
      ring,
      direction,
      normal,
      offset,
    );

    for (let index = 0; index + 1 < intersections.length; index += 2) {
      const start = intersections[index];
      const end = intersections[index + 1];

      if (!start || !end || Math.abs(end.t - start.t) < 2) {
        continue;
      }

      const lineOrigin = getPointAtSignedDistanceOnNormal(normal, offset);

      segments.push([
        {
          x: lineOrigin.x + direction.x * start.t,
          y: lineOrigin.y + direction.y * start.t,
        },
        {
          x: lineOrigin.x + direction.x * end.t,
          y: lineOrigin.y + direction.y * end.t,
        },
      ]);
    }
  }

  return segments;
}

export function createHatchDotsForRing(
  ring: Point2D[],
  options: {
    spacing: number;
    radius?: number;
    margin?: number;
    origin?: Point2D;
  },
): HatchDot[] {
  if (ring.length < 3) {
    return [];
  }

  const spacing = Math.max(4, options.spacing);
  const radius = Math.max(0, options.radius ?? 0);
  const margin = Math.max(radius, options.margin ?? radius);

  // Les points doivent former une grille globale, pas une grille recalée sur la
  // boîte de chaque zone. Sinon deux zones qui se chevauchent peuvent générer
  // deux trames décalées dans l'intersection, ce qui crée visuellement un
  // surplus de points dans l'éditeur et dans la prévisualisation Leaflet.
  const origin = options.origin ?? { x: 0, y: 0 };
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;

  for (const point of ring) {
    minX = Math.min(minX, point.x);
    minY = Math.min(minY, point.y);
    maxX = Math.max(maxX, point.x);
    maxY = Math.max(maxY, point.y);
  }

  const dots: HatchDot[] = [];
  const firstRowIndex = Math.floor((minY - margin - origin.y) / spacing) - 1;
  const lastRowIndex = Math.ceil((maxY + margin - origin.y) / spacing) + 1;

  for (let rowIndex = firstRowIndex; rowIndex <= lastRowIndex; rowIndex += 1) {
    const y = origin.y + rowIndex * spacing;
    const normalizedRowParity = ((rowIndex % 2) + 2) % 2;
    const rowOffset = normalizedRowParity === 0 ? 0 : spacing / 2;
    const rowOriginX = origin.x + rowOffset;
    const firstColumnIndex =
      Math.floor((minX - margin - rowOriginX) / spacing) - 1;
    const lastColumnIndex =
      Math.ceil((maxX + margin - rowOriginX) / spacing) + 1;

    for (
      let columnIndex = firstColumnIndex;
      columnIndex <= lastColumnIndex;
      columnIndex += 1
    ) {
      dots.push({
        x: rowOriginX + columnIndex * spacing,
        y,
      });
    }
  }

  return dots;
}


export function createZoneHatchingLeafletLayer(
  feature: DroMapFeature,
  map: L.Map,
  leaflet: typeof L,
  paneName?: string,
  options: { referenceZoom?: number } = {},
): L.SVGOverlay | null {
  const hasHatching = getZoneHatchingEnabled(feature);
  const hasDots = getZoneDotsEnabled(feature);
  if (feature.geometry.type !== "Polygon" || (!hasHatching && !hasDots)) {
    return null;
  }

  const zoom = options.referenceZoom ?? map.getZoom();
  const [outerRing, ...innerRings] = feature.geometry.coordinates.map((ring) =>
    ring.filter(([lng, lat]) => Number.isFinite(lng) && Number.isFinite(lat))
      .map(([lng, lat]) => map.project(leaflet.latLng(lat, lng), zoom)),
  );
  if (!outerRing || outerRing.length < 3) return null;

  const bounds = leaflet.bounds(outerRing);
  const { min: origin, max: end } = bounds;
  if (!origin || !end) return null;
  const { x: width, y: height } = bounds.getSize();
  if (width <= 0 || height <= 0) return null;

  const svg = createSvgElement("svg");
  svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
  svg.setAttribute("preserveAspectRatio", "none");
  svg.setAttribute("aria-hidden", "true");
  svg.style.pointerEvents = "none";

  const defs = createSvgElement("defs");
  svg.appendChild(defs);

  const rings = [outerRing, ...innerRings.filter((ring) => ring.length >= 3)];
  const shape = rings.map((ring) =>
    `M${ring.map(({ x, y }) => `${x - origin.x},${y - origin.y}`).join("L")}Z`,
  ).join("");
  const opacity = String(Math.max(0, Math.min(1, feature.properties.style.opacity ?? 1)));

  function addPattern(kind: string, width: number, height: number) {
    const pattern = createSvgElement("pattern");
    const id = `dromap-zone-${kind}-${leaflet.stamp(pattern)}`;
    pattern.setAttribute("id", id);
    pattern.setAttribute("patternUnits", "userSpaceOnUse");
    pattern.setAttribute("width", String(width));
    pattern.setAttribute("height", String(height));
    defs.appendChild(pattern);

    const path = createSvgElement("path");
    path.setAttribute("d", shape);
    path.setAttribute("fill-rule", "evenodd");
    path.setAttribute("fill", `url(#${id})`);
    path.setAttribute("opacity", opacity);
    svg.appendChild(path);
    return pattern;
  }

  // The tile phase is derived from world pixels at a fixed zoom. Reusing the
  // same grid for overlapping zones also keeps their dots aligned.
  const phase = (value: number, period: number) => ((value % period) + period) % period;

  if (hasHatching) {
    const spacing = Math.max(2, getZoneHatchingSpacing(feature));
    const weight = Math.min(spacing, getZoneHatchingWeight(feature));
    const direction = normalizeVector(getDirectionForHatching(getZoneHatchingStyle(feature)));
    const normal = { x: -direction.y, y: direction.x };
    const angle = Math.atan2(direction.y, direction.x) * 180 / Math.PI;
    const offset = -phase(dot(origin, normal) + weight / 2, spacing);

    const pattern = addPattern("hatching", spacing, spacing);
    pattern.setAttribute("patternTransform", `rotate(${angle}) translate(0 ${offset})`);
    const stripe = createSvgElement("rect");
    stripe.setAttribute("width", String(spacing));
    stripe.setAttribute("height", String(weight));
    stripe.setAttribute("fill", getZoneHatchingColor(feature));
    pattern.appendChild(stripe);
  }

  if (hasDots) {
    const spacing = Math.max(4, getZoneDotsSpacing(feature));
    const radius = getZoneDotsRadius(feature);
    const height = spacing * 2;
    const pattern = addPattern("dots", spacing, height);
    pattern.setAttribute("patternTransform", `translate(${-phase(origin.x, spacing)} ${-phase(origin.y, height)})`);
    pattern.setAttribute("fill", getZoneDotsColor(feature));

    const tile = [{ x: 0, y: 0 }, { x: spacing, y: 0 }, { x: spacing, y: height }, { x: 0, y: height }];
    for (const { x, y } of createHatchDotsForRing(tile, { spacing, radius })) {
      if (x + radius <= 0 || x - radius >= spacing || y + radius <= 0 || y - radius >= height) continue;
      const circle = createSvgElement("circle");
      circle.setAttribute("cx", String(x));
      circle.setAttribute("cy", String(y));
      circle.setAttribute("r", String(radius));
      pattern.appendChild(circle);
    }
  }

  return leaflet.svgOverlay(
    svg,
    leaflet.latLngBounds(map.unproject(origin, zoom), map.unproject(end, zoom)),
    { pane: paneName ?? "overlayPane", className: "dromap-zone-pattern-overlay", pmIgnore: true },
  );
}

export function drawZoneHatchingOnCanvas(
  ctx: CanvasRenderingContext2D,
  feature: DroMapFeature,
  rings: Point2D[][],
  options: { scale?: number } = {},
) {
  if (
    (!getZoneHatchingEnabled(feature) && !getZoneDotsEnabled(feature)) ||
    rings.length === 0
  ) {
    return;
  }

  const outerRing = rings[0];

  if (!outerRing || outerRing.length < 3) {
    return;
  }

  const scale = Number.isFinite(options.scale)
    ? Math.max(0.1, options.scale ?? 1)
    : 1;

  ctx.save();
  ctx.beginPath();

  for (const ring of rings) {
    if (ring.length < 3) {
      continue;
    }

    ctx.moveTo(ring[0].x, ring[0].y);

    for (const point of ring.slice(1)) {
      ctx.lineTo(point.x, point.y);
    }

    ctx.closePath();
  }

  ctx.clip("evenodd");
  ctx.globalAlpha = Math.max(0, Math.min(1, feature.properties.style.opacity ?? 1));
  ctx.setLineDash([]);

  if (getZoneHatchingEnabled(feature)) {
    const segments = createHatchSegmentsForRing(outerRing, {
      style: getZoneHatchingStyle(feature),
      spacing: getZoneHatchingSpacing(feature) * scale,
    });

    if (segments.length > 0) {
      ctx.strokeStyle = getZoneHatchingColor(feature);
      ctx.lineWidth = getZoneHatchingWeight(feature) * scale;
      ctx.lineCap = "butt";
      ctx.lineJoin = "miter";

      for (const [start, end] of segments) {
        ctx.beginPath();
        ctx.moveTo(start.x, start.y);
        ctx.lineTo(end.x, end.y);
        ctx.stroke();
      }
    }
  }

  if (getZoneDotsEnabled(feature)) {
    const radius = getZoneDotsRadius(feature) * scale;
    const dots = createHatchDotsForRing(outerRing, {
      spacing: getZoneDotsSpacing(feature) * scale,
      radius,
      margin: radius,
    });

    if (dots.length > 0) {
      ctx.fillStyle = getZoneDotsColor(feature);

      for (const point of dots) {
        ctx.beginPath();
        ctx.arc(point.x, point.y, radius, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  ctx.restore();
}
