import type { ClusterPoint, ClusterSettings, GeoClusterFilter } from "@/lib/dromap/marker-clusters";
import type { DroMapGeometry } from "@/lib/dromap/feature";
import type { WorkspaceBounds } from "@/lib/dromap/workspace-bounds";
import {
  getGeoJsonLayerLoadedDisplayData,
  type DromapGeoJsonFeature,
  type DromapGeoJsonLayer,
} from "@/stores/editor-geojson-layers";
import { getEffectiveGeoJsonFeatureStyle } from "./geojson-layer-style";
import { getFeatureMapLabelAnchor } from "./feature-map-labels";
import { getGeoJsonFeatureName } from "./geojson-layer-conversion";

export function geoAttribute(value: unknown) {
  return typeof value === "string" || typeof value === "number" || typeof value === "boolean"
    ? String(value) : undefined;
}

function matches(feature: DromapGeoJsonFeature, filter: GeoClusterFilter) {
  const { type } = feature.geometry;
  if (!filter.includePaths && type !== "Point" && type !== "MultiPoint") return false;
  if (!filter.attribute) return true;
  const value = geoAttribute(feature.properties[filter.attribute]);
  return value !== undefined && value === filter.value;
}

type Coordinate = [number, number];

function longestPart<T>(parts: T[], positions: (part: T) => Coordinate[]) {
  let best = parts[0], longest = -1;
  for (const part of parts) {
    const path = positions(part);
    let length = 0;
    for (let i = 1; i < path.length; i++) {
      length += Math.hypot(path[i][0] - path[i-1][0], path[i][1] - path[i-1][1]);
    }
    if (length > longest) {
      best = part;
      longest = length;
    }
  }
  return best;
}

function anchors(feature: DromapGeoJsonFeature, bounds: WorkspaceBounds | null) {
  const geometry = feature.geometry;
  if (geometry.type === "Point") return [geometry.coordinates];
  if (geometry.type === "MultiPoint") return geometry.coordinates;
  const path: DroMapGeometry = geometry.type === "MultiLineString"
    ? { type: "LineString", coordinates: longestPart(geometry.coordinates, line => line) }
    : geometry.type === "MultiPolygon"
      ? { type: "Polygon", coordinates: longestPart(geometry.coordinates, polygon => polygon[0]) }
      : geometry;
  const anchor = getFeatureMapLabelAnchor({
    type: "Feature", id: "", geometry: path,
    properties: { type: path.type === "Polygon" ? "zone" : "line", label: "", style: {}, meta: { version: 1 } },
  }, bounds);
  return anchor ? [[anchor.lng, anchor.lat] as Coordinate] : [];
}

function inWorkspace([lng, lat]: Coordinate, bounds: WorkspaceBounds | null) {
  if (!bounds) return true;
  const { southWest, northEast } = bounds;
  return lat >= southWest.lat && lat <= northEast.lat &&
    [lng, lng + 360, lng - 360].some(x => x >= southWest.lng && x <= northEast.lng);
}

type LayerResult = { layer: DromapGeoJsonLayer; points: ClusterPoint[] };
const cache = new WeakMap<DromapGeoJsonLayer, { key: string; result: LayerResult }>();

export function groupGeoJsonLayer(layer: DromapGeoJsonLayer, filter: GeoClusterFilter, bounds: WorkspaceBounds | null) {
  const key = JSON.stringify([filter, bounds]);
  const cached = cache.get(layer);
  if (cached?.key === key) return cached.result;
  const points: ClusterPoint[] = [];
  const remaining: DromapGeoJsonFeature[] = [];
  const features = getGeoJsonLayerLoadedDisplayData(layer, bounds).features;
  features.forEach((feature, index) => {
    const style = feature.properties.dromap ? getEffectiveGeoJsonFeatureStyle(layer, feature) : layer.style;
    const visible = style.strokeOpacity > 0 ||
      (feature.geometry.type.endsWith("Polygon") && style.fillOpacity > 0);
    if (!visible || !matches(feature, filter)) {
      remaining.push(feature);
      return;
    }
    const positions = anchors(feature, bounds);
    const label = getGeoJsonFeatureName(feature, String(feature.id ?? index + 1));
    let selected = 0;
    positions.forEach((coordinates, part) => {
      if (!inWorkspace(coordinates, bounds)) return;
      selected++;
      points.push({
        type: "Feature", id: "geojson:" + layer.id + ":" + index + ":" + part,
        geometry: { type: "Point", coordinates },
        properties: { type: "marker", style: {}, label: layer.name + " · " + label, meta: { version: 1 } },
      });
    });
    if (!selected) remaining.push(feature);
    else if (selected < positions.length) {
      remaining.push({ ...feature, geometry: {
        type: "MultiPoint", coordinates: positions.filter(point => !inWorkspace(point, bounds)),
      } });
    }
  });
  const result = {
    points,
    layer: points.length ? {
      ...layer, featureCount: remaining.length, data: { ...layer.data, features: remaining },
    } : layer,
  };
  cache.set(layer, { key, result });
  return result;
}

export function groupGeoJsonLayers(layers: DromapGeoJsonLayer[], settings: ClusterSettings | undefined, bounds: WorkspaceBounds | null) {
  if (!settings?.enabled || !settings.geoFilters?.length) return { layers, points: undefined };
  const filters = new Map(settings.geoFilters.filter(f => f.enabled).map(f => [f.layerId, f]));
  if (!filters.size) return { layers, points: undefined };
  const points: ClusterPoint[] = [];
  const displayed = layers.map(layer => {
    const filter = filters.get(layer.id);
    if (!filter || layer.visible === false || layer.opacity <= 0) return layer;
    const result = groupGeoJsonLayer(layer, filter, bounds);
    for (const point of result.points) points.push(point);
    return result.layer;
  });
  return { layers: displayed, points: points.length ? points : undefined };
}
