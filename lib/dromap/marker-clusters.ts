import { getFeatureMapLabelAnchor } from "@/editor/feature-map-labels";
import type { HeatField } from "./cluster-heat";
import type { DroMapFeature } from "./feature";

export const clusterShapes = ["circle", "square", "diamond", "hexagon", "triangle", "heat"] as const;
export type ClusterShape = typeof clusterShapes[number];
export type GeoClusterFilter = {
  layerId: string;
  enabled: boolean;
  includePaths: boolean;
  attribute: string;
  value: string;
};

export const clusterDefaults = {
  geoFilters: [] as GeoClusterFilter[],
  enabled: false, manual: false, radius: 55, groups: 10,
  numbers: true, proportional: true, min: 26, max: 64,
  gradient: true, low: "#99f6e4", high: "#115e59",
  shape: "circle" as ClusterShape, ids: null as string[] | null, middle: "#facc15",
  opacity: 95, outline: "#ffffff", width: 2,
};
export type ClusterSettings = typeof clusterDefaults;

export function includeImportedGeoJson(layerId: string, previous?: ClusterSettings): ClusterSettings {
  const settings = parseClusters(previous);
  return {
    ...settings,
    enabled: true,
    ids: settings.enabled ? settings.ids : [],
    geoFilters: [
      ...settings.geoFilters.filter(filter => filter.layerId !== layerId),
      { layerId, enabled: true, includePaths: true, attribute: "", value: "" },
    ],
  };
}

export function parseClusters(value: unknown): ClusterSettings {
  const result: ClusterSettings = { ...clusterDefaults, geoFilters: [] };
  if (!value || typeof value !== "object") return result;
  const source = value as Record<string, unknown>;
  if (Array.isArray(source.geoFilters)) {
    for (const filter of source.geoFilters) {
      if (!filter || typeof filter.layerId !== "string") continue;
      result.geoFilters.push({
        layerId: filter.layerId,
        enabled: filter.enabled === true,
        includePaths: filter.includePaths === true,
        attribute: typeof filter.attribute === "string" ? filter.attribute : "",
        value: typeof filter.value === "string" ? filter.value : "",
      });
    }
  }
  if (Array.isArray(source.ids)) result.ids = source.ids.filter((id): id is string => typeof id === "string");
  result.shape = clusterShapes.find(shape => shape === source.shape) ?? (source.square ? "square" : "circle");
  const limits = { radius: [10, 200], groups: [1, 200], min: [12, 150], max: [12, 150], opacity: [0, 100], width: [0, 6] };
  for (const key of Object.keys(result) as (keyof ClusterSettings)[]) {
    if (key === "shape" || key === "ids" || key === "geoFilters") continue;
    const v = source[key];
    if (typeof v !== typeof result[key]) continue;
    if (typeof v === "number" && Number.isFinite(v)) {
      const [a, b] = limits[key as keyof typeof limits];
      Object.assign(result, { [key]: Math.max(a, Math.min(b, Math.round(v))) });
    } else if (typeof v === "boolean" || (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v))) {
      Object.assign(result, { [key]: v });
    }
  }
  result.max = Math.max(result.min, result.max);
  return result;
}

export type ClusterPoint = DroMapFeature & { geometry: { type: "Point"; coordinates: [number, number] } };
type Point = ClusterPoint;
function clusterPoint(f: DroMapFeature): Point | null {
  if (f.properties.style?.opacity === 0) return null;
  const anchor = getFeatureMapLabelAnchor(f);
  if (!anchor || !Number.isFinite(anchor.lng) || !Number.isFinite(anchor.lat)) return null;
  return { ...f, geometry: { type: "Point", coordinates: [anchor.lng, anchor.lat] } };
}
const rad = Math.PI / 180;
type Vector = [number, number, number];
function vector(f: Point): Vector {
  const [lng, lat] = f.geometry.coordinates;
  const c = Math.cos(lat * rad);
  return [c * Math.cos(lng * rad), c * Math.sin(lng * rad), Math.sin(lat * rad)];
}
function center(points: Point[]): Vector {
  let x = 0, y = 0, z = 0;
  for (const p of points) {
    const v = vector(p);
    x += v[0]; y += v[1]; z += v[2];
  }
  const length = Math.hypot(x, y, z);
  return length < 1e-10 ? vector(points[0]) : [x / length, y / length, z / length];
}

// Spherical Lloyd iterations. Largest dot product means nearest great-circle direction.
function spherical(points: Point[], k: number) {
  const vectors = points.map(vector);
  const centers = [vectors[0]];
  const nearest = new Float64Array(points.length).fill(-Infinity);
  while (centers.length < k) {
    const [x, y, z] = centers[centers.length - 1];
    let far = 0;
    vectors.forEach(([a, b, c], i) => {
      nearest[i] = Math.max(nearest[i], x * a + y * b + z * c);
      if (nearest[i] < nearest[far]) far = i;
    });
    if (nearest[far] > 1 - 1e-15) break;
    centers.push(vectors[far]);
  }
  const assigned = new Int32Array(points.length).fill(-1);
  let bins: Point[][] = [];
  for (let pass = 0; pass < 20; pass++) {
    bins = centers.map(() => []);
    let changed = false;
    vectors.forEach(([x, y, z], i) => {
      let best = -Infinity, index = 0;
      for (let j = 0; j < centers.length; j++) {
        const v = centers[j], score = x * v[0] + y * v[1] + z * v[2];
        if (score > best) { best = score; index = j; }
      }
      if (assigned[i] !== index) changed = true;
      assigned[i] = index;
      bins[index].push(points[i]);
    });
    if (!changed) break;
    bins.forEach((bin, i) => { if (bin.length) centers[i] = center(bin); });
  }
  return bins.filter(bin => bin.length);
}

// Leaflet EPSG:3857 world pixels. Index fixed seeds, including their wrapped copies.
function proximity(points: Point[], radius: number, zoom: number) {
  const world = 256 * 2 ** zoom;
  type Bin = { x: number; y: number; items: Point[] };
  const cells = new Map<string, Bin[]>(), bins: Bin[] = [];
  for (const p of points) {
    const [lng, lat] = p.geometry.coordinates;
    const x = ((lng + 180) % 360 + 360) % 360 * world / 360;
    const y = world * (.5 - Math.asinh(Math.tan(Math.max(-85.05112878, Math.min(85.05112878, lat)) * rad)) / (2 * Math.PI));
    const col = Math.floor(x / radius), row = Math.floor(y / radius);
    let match: Bin | undefined, distance = radius * radius;
    for (let i = col - 1; i <= col + 1; i++) for (let j = row - 1; j <= row + 1; j++) {
      for (const bin of cells.get(i + "," + j) ?? []) {
        const d = (x - bin.x) ** 2 + (y - bin.y) ** 2;
        if (d <= distance) { match = bin; distance = d; }
      }
    }
    if (match) { match.items.push(p); continue; }
    const items = [p];
    bins.push({ x, y, items });
    for (const offset of [0, -world, world]) {
      const key = Math.floor((x + offset) / radius) + "," + row;
      const bucket = cells.get(key) ?? [];
      bucket.push({ x: x + offset, y, items });
      cells.set(key, bucket);
    }
  }
  return bins.map(b => b.items);
}

export type ClusterBadge = { count: number; numbers: boolean; shape: ClusterShape; heat?: HeatField; objects: boolean; outline: string; width: number; ink: string; bucket: number };
const cache = new WeakMap<DroMapFeature[], { key: string; bins: Point[][]; extra?: Point[] }>();
export function clusterView(features: DroMapFeature[], settings: ClusterSettings | undefined, zoom: number, extra?: Point[]) {
  const members = new Map<string, Point[]>();
  if (!settings?.enabled) return { features, members };
  const s = parseClusters(settings);
  const heat = s.shape === "heat";
  const key = JSON.stringify([s.ids, heat ? "heat" : s.manual ? "k" + s.groups : zoom + "/" + s.radius]);
  let cached = cache.get(features);
  if (cached?.key !== key || cached.extra !== extra) {
    const selected = s.ids && new Set(s.ids);
    const points: Point[] = extra ? extra.slice() : [];
    for (const f of features) {
      if (selected ? !selected.has(f.id) : f.properties.type !== "marker") continue;
      const point = clusterPoint(f);
      if (point) points.push(point);
    }
    if (!points.length) return { features, members };
    cached = { key, extra, bins: heat ? [points] : s.manual ? spherical(points, s.groups) : proximity(points, s.radius, zoom) };
    cache.set(features, cached);
  }
  const bins = cached.bins;
  let min = Infinity, max = 0;
  for (const b of bins) { min = Math.min(min, b.length); max = Math.max(max, b.length); }
  const included = new Set<string>();
  let objects = !!extra?.length;
  for (const bin of bins) for (const point of bin) {
    included.add(point.id);
    if (point.properties.type !== "marker") objects = true;
  }
  const usedIds = new Set(features.map(f => f.id));
  const output = features.filter(f => !included.has(f.id));
  bins.slice().sort((a, b) => a.length - b.length).forEach((bin, i) => {
    const [x, y, z] = center(bin);
    const count = bin.length;
    const t = max === min ? 0 : (count - min) / (max - min);
    const rgb = [1, 3, 5].map(i => {
      const a = parseInt(s.low.slice(i, i + 2), 16), b = parseInt(s.high.slice(i, i + 2), 16);
      return Math.round(a + (b - a) * (s.gradient ? t : 0));
    });
    const color = "#" + rgb.map(v => v.toString(16).padStart(2, "0")).join("");
    const size = s.min + (s.proportional ? Math.sqrt(t) * (s.max - s.min) : 0);
    let id = "dromap:cluster:" + i;
    while (usedIds.has(id)) id += "_";
    members.set(id, bin);
    const lng = Math.atan2(y, x) / rad;
    output.push({
      type: "Feature", id, geometry: {
        type: "Point", coordinates: [
          lng + 360 * Math.round((bin[0].geometry.coordinates[0] - lng) / 360), Math.atan2(z, Math.hypot(x, y)) / rad
        ]
      }, properties: {
        type: "marker", label: String(count), locked: true, mapLabelVisibility: "hide", meta: { version: 1 },
        style: {
          color, markerSize: size, opacity: s.opacity / 100, markerFilled: true, visualReferenceZoom: zoom,
          clusterBadge: {
            count, objects, numbers: !heat && s.numbers, shape: s.shape,
            heat: heat ? {
              points: bin.map(p => p.geometry.coordinates), radius: s.radius, zoom,
              colors: [s.low, s.middle, s.high]
            } : undefined,
            outline: s.outline, width: s.width / size,
            ink: rgb[0] * .299 + rgb[1] * .587 + rgb[2] * .114 > 145 ? "#111827" : "#ffffff", bucket: Math.round(t * 4)
          }
        }
      }
    });
  });
  return { features: output, members };
}
