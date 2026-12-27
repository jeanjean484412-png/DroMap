import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Exécution hors build, avec le CLI Mapshaper 0.8.35 installé sur le PATH.
const france = "https://raw.githubusercontent.com/gregoiredavid/france-geojson/master";
const world = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson";
const sources = [
  ["france-regions-detailed", `${france}/regions.geojson`, 500],
  ["france-departments-detailed", `${france}/departements.geojson`, 500],
  ["natural-earth-countries-110m", `${world}/ne_110m_admin_0_countries.geojson`, 5000],
  ["natural-earth-countries-50m", `${world}/ne_50m_admin_0_countries.geojson`, 5000],
  ["natural-earth-countries-10m", `${world}/ne_10m_admin_0_countries.geojson`, 1000],
];

function sharedBorders(features) {
  const owners = new Map();
  const neighbors = new Set();
  for (const { geometry, properties } of features) {
    const polygons = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
    for (const polygon of polygons) {
      for (const ring of polygon) {
        if (ring.length < 4 || String(ring[0]) !== String(ring.at(-1))) {
          throw new Error("Contour invalide");
        }
        for (let i = 1; i < ring.length; i++) {
          const a = String(ring[i - 1]);
          const b = String(ring[i]);
          if (a === b) continue;
          const edge = a < b ? `${a}|${b}` : `${b}|${a}`;
          const previous = owners.get(edge);
          if (previous !== undefined && previous !== properties.index) {
            neighbors.add([previous, properties.index].sort().join(":"));
          } else {
            owners.set(edge, properties.index);
          }
        }
      }
    }
  }
  return neighbors;
}

function normalizeCoordinates(geometry) {
  const polygons = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
  for (const polygon of polygons) {
    for (const ring of polygon) {
      for (const position of ring) {
        position[1] = Math.max(-85.05112878, Math.min(85.05112878, position[1]));
      }
    }
  }
}

const output = "public/geojson-detail";
await mkdir(output, { recursive: true });
const temp = await mkdtemp(join(tmpdir(), "dromap-boundaries-"));
try {
  for (const [id, url, interval] of sources) {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${url} HTTP ${response.status}`);
    const original = await response.json();
    const input = join(temp, "source.geojson");
    const target = join(temp, "simplified.geojson");
    const entries = {};
    for (const [index, feature] of original.features.entries()) {
      normalizeCoordinates(feature.geometry);
      const { type, coordinates } = feature.geometry;
      const digest = createHash("sha256").update(JSON.stringify([type, coordinates])).digest("hex");
      entries[index] = { digest, levels: [] };
      feature.properties = { index };
    }
    await writeFile(input, JSON.stringify(original));
    const neighbors = sharedBorders(original.features);
    for (const distance of [interval, interval * 4]) {
      // Une seule topologie pour tout le jeu, avant le filtrage par zone.
      const args = [input, "-simplify", "dp", `interval=${distance}`, "keep-shapes",
        "-o", "format=geojson", "force", target];
      execFileSync(process.env.MAPSHAPER_CLI ? process.execPath : "mapshaper",
        process.env.MAPSHAPER_CLI ? [process.env.MAPSHAPER_CLI, ...args] : args,
        { stdio: "inherit" });
      const result = JSON.parse(await readFile(target, "utf8"));
      if (result.features.length !== original.features.length) throw new Error(id);
      for (const { geometry, properties } of result.features) {
        if (!geometry || !["Polygon", "MultiPolygon"].includes(geometry.type)) throw new Error(id);
        normalizeCoordinates(geometry);
        entries[properties.index].levels.push(geometry);
      }
      const retained = sharedBorders(result.features);
      if (retained.size !== neighbors.size || [...neighbors].some((pair) => !retained.has(pair))) {
        throw new Error(`${id} : voisinage modifié à ${distance} m`);
      }
    }
    const geometries = Object.fromEntries(Object.values(entries).map(({ digest, levels }) => [digest, levels]));
    await writeFile(join(output, `${id}.json`), JSON.stringify({ interval, geometries }));
  }
} finally {
  // Répertoire temporaire privé créé par mkdtemp pour cette seule exécution.
  await rm(temp, { recursive: true, force: true });
}
