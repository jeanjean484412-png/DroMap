import { mkdir, writeFile } from "node:fs/promises";
import { DROMAP_BASEMAPS, isDromapFillableBoundaryLayer, supportsDromapBasemapZoneColor } from "../lib/dromap/basemap.ts";
import { getRenderableBasemapPolygons, loadDromapBoundaryFeatureCollection } from "../lib/dromap/basemap-boundaries.ts";

const output = new URL("../public/basemap-thumbnails/", import.meta.url);
const width = 160;
const height = 104;
const padding = 6;

function simplify(points) {
  const simplified = [points[0]];
  for (const point of points.slice(1, -1)) {
    const previous = simplified.at(-1);
    if (Math.hypot(point[0] - previous[0], point[1] - previous[1]) >= 0.9) {
      simplified.push(point);
    }
  }
  return simplified;
}

function createThumbnail(polygons) {
  let west = Infinity;
  let east = -Infinity;
  let south = Infinity;
  let north = -Infinity;
  let shiftedWest = Infinity;
  let shiftedEast = -Infinity;
  const shiftEast = (lng) => lng < 0 ? lng + 360 : lng;
  for (const [exterior] of polygons) {
    for (const [lng, lat] of exterior) {
      west = Math.min(west, lng);
      east = Math.max(east, lng);
      south = Math.min(south, lat);
      north = Math.max(north, lat);
      shiftedWest = Math.min(shiftedWest, shiftEast(lng));
      shiftedEast = Math.max(shiftedEast, shiftEast(lng));
    }
  }
  const crossesDateLine = east - west > 180 && shiftedEast - shiftedWest < 180;
  if (crossesDateLine) {
    west = shiftedWest;
    east = shiftedEast;
  }
  const longitudeScale = Math.cos((south + north) * Math.PI / 360);
  const scale = Math.min(
    (width - 2 * padding) / ((east - west) * longitudeScale),
    (height - 2 * padding) / (north - south),
  );
  const project = ([lng, lat]) => [
    width / 2 + ((crossesDateLine ? shiftEast(lng) : lng) - (west + east) / 2) * longitudeScale * scale,
    height / 2 - (lat - (south + north) / 2) * scale,
  ];

  const paths = polygons.flatMap(([exterior, ...holes]) => {
    const outer = simplify(exterior.map(project));
    if (outer.length < 3) return [];
    const rings = [outer, ...holes.map((ring) => simplify(ring.map(project)))];
    const path = rings.filter((ring) => ring.length >= 3).map((ring) => {
      const coordinates = ring.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`);
      return `M${coordinates.join(" ")}Z`;
    }).join("");
    return [`<path d="${path}"/>`];
  });

  return paths.length > 0
    ? `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><g fill="#fff" fill-rule="evenodd" stroke="#475569" stroke-width=".7" stroke-linejoin="round">${paths.join("")}</g></svg>\n`
    : null;
}

const basemaps = DROMAP_BASEMAPS.filter(supportsDromapBasemapZoneColor);
const layerEntries = basemaps.map((basemap) => [
  basemap.id,
  basemap.boundaryOverlay.layers.find(isDromapFillableBoundaryLayer),
]);

await mkdir(output, { recursive: true });
await Promise.all([...new Set(layerEntries.map(([, layer]) => layer.dataUrl))]
  .map(loadDromapBoundaryFeatureCollection));

const missing = [];
for (const [id, layer] of layerEntries) {
  const collection = await loadDromapBoundaryFeatureCollection(layer.dataUrl);
  const thumbnail = createThumbnail(getRenderableBasemapPolygons(collection, layer));
  if (!thumbnail) {
    missing.push(id);
    continue;
  }
  await writeFile(new URL(`${id}.svg`, output), thumbnail);
}
if (missing.length) throw new Error(`Fonds sans aperçu : ${missing.join(", ")}`);
console.log(`${layerEntries.length} aperçus de fonds blancs générés.`);
