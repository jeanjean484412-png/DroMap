import type { DroMapFeature } from "@/lib/dromap/feature";
import type { DromapGeoJsonLayer } from "@/stores/editor-geojson-layers";
import { DEFAULT_DROMAP_BASEMAP_ID, getDromapBasemapConfig, type DromapBasemapId } from "@/lib/dromap/basemap";
import { attributionHtmlToPlainText, getDromapExportAttributionHtml } from "@/lib/dromap/credits";
import { getRenderableFeaturesForLayers } from "@/stores/editor-layers";
import { getRenderableGeoJsonLayers } from "@/stores/editor-geojson-layers";
import type { DromapMapInset } from "@/lib/dromap/map-insets";

function extractAttributionDate(value: string | null | undefined) {
  const safeValue = value?.trim();

  if (!safeValue) {
    return null;
  }

  const isoDate = safeValue.match(/\b(?:19|20)\d{2}-\d{2}-\d{2}\b/);
  if (isoDate) {
    return isoDate[0];
  }

  const yearMonth = safeValue.match(/\b(?:19|20)\d{2}-\d{2}\b/);
  if (yearMonth) {
    return yearMonth[0];
  }

  const year = safeValue.match(/\b(?:19|20)\d{2}\b/);
  return year?.[0] ?? null;
}

function normalizeDataAttributionPart(
  attribution: string | null | undefined,
  license: string | null | undefined,
  version: string | null | undefined = undefined,
) {
  const safeAttribution = attribution?.trim();
  const safeLicense = license?.trim();

  if (!safeAttribution) {
    return null;
  }

  if (/domaine public|public domain|\bcc0\b/i.test(safeLicense ?? "")) {
    return null;
  }

  if (/etalab|licence ouverte/i.test(safeLicense ?? "")) {
    const date = extractAttributionDate(version);
    return date ? `${safeAttribution} (${date})` : safeAttribution;
  }

  if (/cc\s*-?\s*by/i.test(safeLicense ?? "")) {
    return safeAttribution.toLowerCase().includes("cc by")
      ? safeAttribution
      : `${safeAttribution} (CC BY 4.0)`;
  }

  if (/odbl/i.test(safeLicense ?? "")) {
    return /odbl|openstreetmap\.org\/copyright/i.test(safeAttribution)
      ? safeAttribution
      : `${safeAttribution} (ODbL)`;
  }

  return safeAttribution;
}

function inferFeatureSourceAttribution(
  source: DroMapFeature["properties"]["source"],
) {
  if (!source) {
    return null;
  }

  const explicit = normalizeDataAttributionPart(
    source.sourceAttribution,
    source.sourceLicense,
    source.sourceVersion,
  );

  if (explicit) {
    return explicit;
  }

  const sourceName = source.sourceName?.toLowerCase() ?? "";

  if (sourceName.includes("overture-buildings")) {
    return "© OpenStreetMap contributors, Overture Maps Foundation — openstreetmap.org/copyright";
  }

  if (sourceName.includes("ign-bdtopo") || sourceName.includes("bd topo")) {
    return "Source : IGN · BD TOPO®";
  }

  return null;
}

export function getDromapExportDataAttributionText(
  features: DroMapFeature[],
  geoJsonLayers: DromapGeoJsonLayer[] = [],
) {
  const parts = new Set<string>();

  for (const layer of geoJsonLayers) {
    const part = normalizeDataAttributionPart(
      layer.sourceAttribution,
      layer.sourceLicense,
      layer.sourceVersion,
    );
    if (part) parts.add(part);
  }

  for (const feature of features) {
    const part = inferFeatureSourceAttribution(feature.properties.source);
    if (part) parts.add(part);
  }

  return [...parts].join(" · ");
}

export function getCompositionCredits(
  basemapId: DromapBasemapId | undefined,
  features: DroMapFeature[],
  layers: DromapGeoJsonLayer[],
  insets: DromapMapInset[],
  creator?: string,
) {
  const credits = new Set<string>();
  const addMap = (id: DromapBasemapId | undefined, objects: DroMapFeature[], geographicLayers: DromapGeoJsonLayer[]) => {
    const basemap = getDromapBasemapConfig(id ?? DEFAULT_DROMAP_BASEMAP_ID);
    credits.add(attributionHtmlToPlainText(getDromapExportAttributionHtml(basemap)));
    credits.add(getDromapExportDataAttributionText(objects, geographicLayers));
  };
  addMap(basemapId, features, layers);
  for (const { map, visible } of insets) {
    if (visible === false) continue;
    addMap(map.basemapId, getRenderableFeaturesForLayers(map.features, map.layers ?? [], {
      workspaceBounds: map.workspaceBounds,
    }), getRenderableGeoJsonLayers(map.geoJsonLayers ?? []));
  }
  if (creator?.trim()) credits.add(creator.trim());
  return Array.from(credits).filter(Boolean).join(" · ");
}

export function drawCompositionCredits(
  ctx: CanvasRenderingContext2D,
  page: { width: number; height: number },
  credits: string,
  showDroMap: boolean,
) {
  if (!credits && !showDroMap) return;
  const inset = Math.max(8, Math.round(page.width * 0.006));
  const fontSize = Math.max(10, Math.round(page.width * 0.0045));
  const brandingSize = Math.max(20, Math.round(page.width * 0.011));
  const maxWidth = Math.max(1, page.width * 0.8 - inset);
  const lines: string[] = [];
  ctx.save();
  ctx.font = `500 ${fontSize}px system-ui, sans-serif`;
  let line = "";
  for (const word of credits.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  const x = page.width - inset;
  const y = page.height - inset;
  ctx.textAlign = "right";
  ctx.textBaseline = "bottom";
  ctx.lineJoin = "round";
  ctx.strokeStyle = "rgba(255,255,255,0.96)";
  ctx.fillStyle = "#334155";
  ctx.lineWidth = 3;
  const text = (value: string, bottom: number) => {
    ctx.strokeText(value, x, bottom, maxWidth);
    ctx.fillText(value, x, bottom, maxWidth);
  };
  lines.forEach((value, index) => {
    text(value, y - (showDroMap ? brandingSize + 4 : 0) - (lines.length - 1 - index) * (fontSize + 3));
  });
  if (showDroMap) {
    ctx.font = `800 ${brandingSize}px system-ui, sans-serif`;
    text("Créé avec DroMap", y);
  }
  ctx.restore();
}
