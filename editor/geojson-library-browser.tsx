"use client";

import { useLanguage } from "@/components/dromap-product/language-provider";
import { type ChangeEvent, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

import {
  parseGeoJsonTextToDromapGeoJsonLayer,
  type DromapGeoJsonLayer,
  type DromapGeoJsonPrecisionMode,
  useEditorGeoJsonLayersStore,
} from "@/stores/editor-geojson-layers";
import { useEditorSelectionStore } from "@/stores/editor-selection";
import { useEditorExportStore } from "@/stores/editor-export";
import { useEditorWorkspaceStore } from "@/stores/editor-workspace";
import { useDromapProductRuntime } from "@/components/dromap-product/product-runtime";
import { DromapDialog } from "@/components/dromap-ui/dialog";

import {
  DROMAP_GEOJSON_CATALOG,
  DROMAP_GEOJSON_CATALOG_CATEGORIES,
  type DromapGeoJsonCatalogCategory,
  type DromapGeoJsonCatalogEntry,
} from "./geojson-data-catalog";
import { GEOBOUNDARIES_COUNTRIES } from "./geojson-geoboundaries-countries";

type GeoJsonLibraryBrowserProps = {
  precisionMode: DromapGeoJsonPrecisionMode;
  onPrecisionModeChange: (mode: DromapGeoJsonPrecisionMode) => void;
};

type CatalogCategoryFilter = "all" | DromapGeoJsonCatalogCategory;
type TransferProgress = { receivedBytes: number; totalBytes: number | null };
type GeoBoundariesAdmLevel =
  | "ADM0"
  | "ADM1"
  | "ADM2"
  | "ADM3"
  | "ADM4"
  | "ADM5";
type GeoBoundariesGeometryMode = "simplified" | "original";

type HeavyWithoutWorkspacePrompt = {
  datasetId: string;
  kind: "catalog" | "geoboundaries";
  title: string;
};

type GeoBoundariesMetadata = {
  boundaryId: string;
  boundaryName: string;
  boundaryIso: string;
  boundaryType: string;
  boundaryYearRepresented: string;
  boundarySource: string;
  boundaryLicense: string;
  licenseSource: string;
  buildDate: string;
  admUnitCount: number | null;
  meanVertices: number | null;
  gjDownloadUrl: string;
  simplifiedGeometryGeoJson: string;
};

type GeoBoundariesAvailabilityResponse =
  | {
      ok: true;
      availableLevels: GeoBoundariesAdmLevel[];
      metadata: GeoBoundariesMetadata;
      sourceUrl: string;
    }
  | {
      ok: false;
      code: string;
      message: string;
      availableLevels: GeoBoundariesAdmLevel[];
    };

type PendingGeoBoundariesDownload = {
  datasetId: string;
  countryLabel: string;
  geometryMode: GeoBoundariesGeometryMode;
  metadataUrl: string;
  downloadUrl: string;
  metadata: GeoBoundariesMetadata;
};

const downloadSizeFormatter = new Intl.NumberFormat("fr-FR", {
  maximumFractionDigits: 1,
});

function formatReceivedBytes(bytes: number) {
  if (bytes >= 1_000_000) return `${downloadSizeFormatter.format(bytes / 1_000_000)} Mo`;
  if (bytes >= 1_000) return `${downloadSizeFormatter.format(bytes / 1_000)} ko`;
  return `${bytes} octets`;
}

async function readGeoJsonDownload(
  response: Response,
  onProgress: (progress: TransferProgress) => void,
) {
  if (!response.body) return response.text();

  const declaredLength = Number(response.headers.get("content-length"));
  const encoding = response.headers.get("content-encoding");
  // Fetch exposes decoded bytes. A cross-origin server can hide Content-Encoding.
  const hasUncompressedLength = encoding === "identity" ||
    (response.type === "basic" && encoding === null);
  let totalBytes = hasUncompressedLength && Number.isSafeInteger(declaredLength) && declaredLength > 0
    ? declaredLength
    : null;
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const chunks: string[] = [];
  let receivedBytes = 0;
  let lastUpdate = -Infinity;

  onProgress({ receivedBytes, totalBytes });
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      chunks.push(decoder.decode(value, { stream: true }));
      receivedBytes += value.byteLength;
      if (totalBytes !== null && receivedBytes > totalBytes) totalBytes = null;
      const now = performance.now();
      if (now - lastUpdate >= 100) {
        onProgress({ receivedBytes, totalBytes });
        lastUpdate = now;
      }
    }

    chunks.push(decoder.decode());
    return chunks.join("");
  } finally {
    reader.releaseLock();
  }
}

function LockIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className={className}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <path
        d="M7.5 10V7.75a4.5 4.5 0 0 1 9 0V10"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <rect
        x="5"
        y="10"
        width="14"
        height="10"
        rx="2.5"
        stroke="currentColor"
        strokeWidth="2"
      />
      <circle cx="12" cy="15" r="1.25" fill="currentColor" />
    </svg>
  );
}

const CATALOG_PAGE_SIZE = 12;
const GEOBOUNDARIES_SOURCE_URL = "https://www.geoboundaries.org/";
const GEOBOUNDARIES_HEAVY_UNIT_THRESHOLD = 500;
const GEOBOUNDARIES_HEAVY_MEAN_VERTICES_THRESHOLD = 20_000;

const PRECISION_OPTIONS: Array<{
  value: DromapGeoJsonPrecisionMode;
  label: string;
}> = [
  { value: "original", label: "Originale" },
  { value: "automatic", label: "Automatique" },
  { value: "intermediate", label: "Intermédiaire" },
  { value: "light", label: "Légère" },
];

const ADM_LEVEL_OPTIONS: Array<{
  value: GeoBoundariesAdmLevel;
  label: string;
}> = [
  { value: "ADM0", label: "ADM0 — contour du pays" },
  { value: "ADM1", label: "ADM1 — régions, États ou provinces" },
  { value: "ADM2", label: "ADM2 — départements, comtés ou districts" },
  { value: "ADM3", label: "ADM3 — niveau administratif 3" },
  { value: "ADM4", label: "ADM4 — niveau administratif 4" },
  { value: "ADM5", label: "ADM5 — niveau administratif 5" },
];

function normalizeSearchText(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("fr-FR")
    .trim();
}

function catalogEntryMatchesSearch(
  entry: DromapGeoJsonCatalogEntry,
  normalizedQuery: string,
) {
  if (!normalizedQuery) {
    return true;
  }

  const searchableText = normalizeSearchText(
    [
      entry.title,
      entry.description,
      entry.geography,
      entry.sourceLabel,
      entry.sourceLicense,
      ...entry.keywords,
    ].join(" "),
  );

  return normalizedQuery
    .split(/\s+/)
    .filter(Boolean)
    .every((term) => searchableText.includes(term));
}

function getPrecisionLabel(mode: DromapGeoJsonPrecisionMode) {
  return (
    PRECISION_OPTIONS.find((option) => option.value === mode)?.label ??
    "Originale"
  );
}

function formatGeoBoundariesUnitCount(value: number | null) {
  if (value === null) {
    return "nombre d’unités non indiqué";
  }

  return `${Math.round(value).toLocaleString("fr-FR")} unité${value > 1 ? "s" : ""}`;
}

function isGeoBoundariesMetadataHeavy(
  metadata: GeoBoundariesMetadata,
  geometryMode: GeoBoundariesGeometryMode,
) {
  return (
    geometryMode === "original" ||
    (metadata.admUnitCount ?? 0) >= GEOBOUNDARIES_HEAVY_UNIT_THRESHOLD ||
    (metadata.meanVertices ?? 0) >= GEOBOUNDARIES_HEAVY_MEAN_VERTICES_THRESHOLD
  );
}


function getWorkspaceBboxParameter(workspaceBounds: {
  southWest: { lat: number; lng: number };
  northEast: { lat: number; lng: number };
} | null) {
  if (!workspaceBounds) {
    return null;
  }

  return [
    workspaceBounds.southWest.lng,
    workspaceBounds.southWest.lat,
    workspaceBounds.northEast.lng,
    workspaceBounds.northEast.lat,
  ].join(",");
}

function geometryIntersectsWorkspace(
  geometry: unknown,
  workspaceBounds: {
    southWest: { lat: number; lng: number };
    northEast: { lat: number; lng: number };
  },
) {
  if (!geometry || typeof geometry !== "object") {
    return false;
  }

  const coordinates = (geometry as { coordinates?: unknown }).coordinates;
  if (!Array.isArray(coordinates)) {
    return false;
  }

  let west = Number.POSITIVE_INFINITY;
  let east = Number.NEGATIVE_INFINITY;
  let south = Number.POSITIVE_INFINITY;
  let north = Number.NEGATIVE_INFINITY;
  const stack: unknown[] = [coordinates];

  while (stack.length > 0) {
    const current = stack.pop();
    if (!Array.isArray(current)) {
      continue;
    }

    if (
      current.length >= 2 &&
      typeof current[0] === "number" &&
      typeof current[1] === "number" &&
      Number.isFinite(current[0]) &&
      Number.isFinite(current[1])
    ) {
      const lng = current[0];
      const lat = current[1];
      if (lng < west) west = lng;
      if (lng > east) east = lng;
      if (lat < south) south = lat;
      if (lat > north) north = lat;
      continue;
    }

    for (const child of current) {
      if (Array.isArray(child)) {
        stack.push(child);
      }
    }
  }

  if (!Number.isFinite(west) || !Number.isFinite(south)) {
    return false;
  }

  return !(
    east < workspaceBounds.southWest.lng ||
    west > workspaceBounds.northEast.lng ||
    north < workspaceBounds.southWest.lat ||
    south > workspaceBounds.northEast.lat
  );
}

function filterGeoJsonTextToWorkspace(
  text: string,
  workspaceBounds: {
    southWest: { lat: number; lng: number };
    northEast: { lat: number; lng: number };
  } | null,
) {
  if (!workspaceBounds) {
    return { text, keptCount: null };
  }

  const parsed = JSON.parse(text) as {
    type?: unknown;
    features?: unknown;
  };

  if (parsed.type !== "FeatureCollection" || !Array.isArray(parsed.features)) {
    return { text, keptCount: null };
  }

  const features = parsed.features.filter((feature) => {
    if (!feature || typeof feature !== "object") {
      return false;
    }

    return geometryIntersectsWorkspace(
      (feature as { geometry?: unknown }).geometry,
      workspaceBounds,
    );
  });

  return {
    text: JSON.stringify({ ...parsed, features }),
    keptCount: features.length,
  };
}

export function GeoJsonLibraryBrowser({
  precisionMode,
  onPrecisionModeChange,
}: GeoJsonLibraryBrowserProps) {
  const { t, locale } = useLanguage();
  const runtime = useDromapProductRuntime();
  const libraryLocked =
    runtime.enabled && !runtime.capabilities.canUseGeoJsonLibrary;
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] =
    useState<CatalogCategoryFilter>("all");
  const [visibleCatalogCount, setVisibleCatalogCount] =
    useState(CATALOG_PAGE_SIZE);
  const [loadingDatasetId, setLoadingDatasetId] = useState<string | null>(null);
  const [transferProgress, setTransferProgress] = useState<TransferProgress | null>(null);
  const [pendingLayer, setPendingLayer] = useState<DromapGeoJsonLayer | null>(null);
  const [confirmedHeavyDatasetId, setConfirmedHeavyDatasetId] = useState<
    string | null
  >(null);
  const [status, setStatus] = useState<string | null>(null);
  const [geoBoundariesCountryIso3, setGeoBoundariesCountryIso3] =
    useState("FRA");
  const [geoBoundariesAdmLevel, setGeoBoundariesAdmLevel] =
    useState<GeoBoundariesAdmLevel>("ADM1");
  const [geoBoundariesGeometryMode, setGeoBoundariesGeometryMode] =
    useState<GeoBoundariesGeometryMode>("simplified");
  const [verifiedGeoBoundariesLevels, setVerifiedGeoBoundariesLevels] =
    useState<GeoBoundariesAdmLevel[] | null>(null);
  const [pendingGeoBoundariesDownload, setPendingGeoBoundariesDownload] =
    useState<PendingGeoBoundariesDownload | null>(null);
  const [heavyWithoutWorkspacePrompt, setHeavyWithoutWorkspacePrompt] =
    useState<HeavyWithoutWorkspacePrompt | null>(null);
  const allowedHeavyWithoutWorkspaceIdsRef = useRef(new Set<string>());

  const geoJsonLayers = useEditorGeoJsonLayersStore(
    (state) => state.geoJsonLayers,
  );
  const addGeoJsonLayer = useEditorGeoJsonLayersStore(
    (state) => state.addGeoJsonLayer,
  );
  const workspaceBounds = useEditorWorkspaceStore(
    (state) => state.workspaceBounds,
  );
  const modifyWorkspaceZone = useEditorWorkspaceStore(
    (state) => state.modifyWorkspaceZone,
  );
  const closeImportPanel = useEditorExportStore(
    (state) => state.closeImportPanel,
  );
  const clearSelectedFeatureId = useEditorSelectionStore(
    (state) => state.clearSelectedFeatureId,
  );
  const requestMapFitToBounds = useEditorSelectionStore(
    (state) => state.requestMapFitToBounds,
  );

  const appliedDatasetIds = useMemo(
    () =>
      new Set(
        geoJsonLayers
          .map((layer) => layer.catalogDatasetId)
          .filter((datasetId): datasetId is string => Boolean(datasetId)),
      ),
    [geoJsonLayers],
  );

  const filteredEntries = useMemo(() => {
    const normalizedQuery = normalizeSearchText(searchQuery);

    return DROMAP_GEOJSON_CATALOG.filter((entry) => {
      if (categoryFilter !== "all" && entry.category !== categoryFilter) {
        return false;
      }

      return catalogEntryMatchesSearch(entry, normalizedQuery);
    });
  }, [categoryFilter, searchQuery]);

  const visibleEntries = filteredEntries.slice(0, visibleCatalogCount);
  const selectedGeoBoundariesCountry =
    GEOBOUNDARIES_COUNTRIES.find(
      (country) => country.alpha3 === geoBoundariesCountryIso3,
    ) ?? GEOBOUNDARIES_COUNTRIES[0];
  const geoBoundariesDatasetId = `geoboundaries-gbopen-${geoBoundariesCountryIso3}-${geoBoundariesAdmLevel}`;
  const isGeoBoundariesAlreadyApplied = appliedDatasetIds.has(
    geoBoundariesDatasetId,
  );

  useEffect(() => {
    if (!heavyWithoutWorkspacePrompt || typeof document === "undefined") {
      return;
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") {
        return;
      }

      event.preventDefault();
      setHeavyWithoutWorkspacePrompt(null);
      setStatus(t("Téléchargement annulé. Aucun GeoJSON n’a été téléchargé."));
    };

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [t, heavyWithoutWorkspacePrompt]);

  async function fetchTextWithTimeout(
    url: string,
    timeoutMs: number,
    errorContext: string,
  ) {
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(url, {
        cache: "no-store",
        signal: controller.signal,
      });

      if (!response.ok) {
        let remoteMessage = "";

        try {
          const payload = (await response.json()) as {
            message?: unknown;
          };
          remoteMessage =
            typeof payload.message === "string" ? payload.message.trim() : "";
        } catch {
          remoteMessage = "";
        }

        throw new Error(
          remoteMessage ||
            `${errorContext} est momentanément indisponible.`,
        );
      }

      return await readGeoJsonDownload(response, setTransferProgress);
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") {
        throw new Error(
          `Le téléchargement a dépassé ${Math.round(timeoutMs / 1000)} secondes. Vérifie la connexion puis réessaie.`,
        );
      }

      if (error instanceof TypeError) {
        throw new Error(
          `${errorContext} est momentanément inaccessible. La requête réseau a été bloquée ou interrompue.`,
        );
      }

      throw error;
    } finally {
      window.clearTimeout(timeoutId);
      setTransferProgress(null);
    }
  }

  async function fetchJsonWithTimeout<T>(
    url: string,
    timeoutMs: number,
    errorContext: string,
  ) {
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(url, {
        cache: "no-store",
        signal: controller.signal,
        headers: {
          Accept: "application/json",
        },
      });
      const text = await response.text();
      let payload: unknown;

      try {
        payload = JSON.parse(text);
      } catch {
        throw new Error(`${errorContext} a renvoyé une réponse invalide.`);
      }

      if (!response.ok) {
        const remoteMessage =
          payload &&
          typeof payload === "object" &&
          typeof (payload as { message?: unknown }).message === "string"
            ? (payload as { message: string }).message
            : "";

        throw new Error(
          remoteMessage ||
            `${errorContext} est momentanément indisponible.`,
        );
      }

      return payload as T;
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") {
        throw new Error(
          `${errorContext} met trop de temps à répondre. Réessaie dans quelques instants.`,
        );
      }

      if (error instanceof TypeError) {
        throw new Error(
          `${errorContext} est momentanément inaccessible depuis DroMap.`,
        );
      }

      throw error;
    } finally {
      window.clearTimeout(timeoutId);
    }
  }

  async function importRemoteGeoJson(options: {
    datasetId: string;
    title: string;
    downloadUrl: string;
    sourceLabel: string;
    sourceUrl: string;
    sourceLicense: string;
    sourceAttribution: string;
    sourceVersion: string;
  }) {
    setStatus(t("Téléchargement de « {0} »...", options.title));

    const downloadedText = await fetchTextWithTimeout(
      options.downloadUrl,
      180_000,
      "La source GeoJSON",
    );
    setStatus(t("Analyse de « {0} » et préparation du calque…", options.title));
    await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
    const filtered = filterGeoJsonTextToWorkspace(downloadedText, workspaceBounds);

    if (workspaceBounds && filtered.keptCount === 0) {
      throw new Error(
        "Aucune entité de ce jeu ne croise la zone de travail actuelle.",
      );
    }

    const importedLayer = parseGeoJsonTextToDromapGeoJsonLayer(filtered.text, {
      sourceName: options.title,
      layerName: options.title,
      existingLayerCount: geoJsonLayers.length,
      precisionMode,
      catalogDatasetId: options.datasetId,
      sourceLabel: options.sourceLabel,
      sourceUrl: options.sourceUrl,
      sourceLicense: options.sourceLicense,
      sourceAttribution: options.sourceAttribution,
      sourceVersion: options.sourceVersion,
    });

    setPendingLayer(importedLayer);
    setStatus(null);
  }

  function dismissPendingLayer() {
    setPendingLayer(null);
    setStatus(t("Le calque téléchargé n’a pas été ajouté à la carte."));
  }

  function confirmPendingLayer() {
    if (!pendingLayer) return;
    setPendingLayer(null);
    if (useEditorGeoJsonLayersStore.getState().geoJsonLayers.some(
      (layer) => layer.catalogDatasetId === pendingLayer.catalogDatasetId,
    )) {
      setStatus(t("« {0} » est déjà présent sur la carte.", t(pendingLayer.name)));
      return;
    }

    clearSelectedFeatureId();
    addGeoJsonLayer(pendingLayer);

    if (!workspaceBounds && pendingLayer.bounds) {
      requestMapFitToBounds(pendingLayer.bounds);
    }

    setStatus(t("« {0} » a été ajouté à la carte.", t(pendingLayer.name)));
  }

  async function handleAddCatalogDataset(entry: DromapGeoJsonCatalogEntry) {
    if (loadingDatasetId || pendingLayer || appliedDatasetIds.has(entry.id)) {
      return;
    }

    if (entry.heavy && confirmedHeavyDatasetId !== entry.id) {
      setConfirmedHeavyDatasetId(entry.id);
      setStatus(
        t("« {0} » est indiqué comme lourd. Aucun fichier n’a encore été téléchargé. Reclique sur Confirmer le téléchargement pour l’ajouter, de préférence avec la précision Légère.", t(entry.title)),
      );
      return;
    }

    if (
      entry.heavy &&
      !workspaceBounds &&
      !allowedHeavyWithoutWorkspaceIdsRef.current.has(entry.id)
    ) {
      setHeavyWithoutWorkspacePrompt({
        datasetId: entry.id,
        kind: "catalog",
        title: entry.title,
      });
      setStatus(
        t("« {0} » est lourd et aucune zone de travail n’est validée. Tu peux sélectionner une zone pour ne conserver que les entités utiles, ou télécharger quand même l’ensemble.", t(entry.title)),
      );
      return;
    }

    try {
      setLoadingDatasetId(entry.id);
      setPendingGeoBoundariesDownload(null);
      await importRemoteGeoJson({
        datasetId: entry.id,
        title: entry.title,
        downloadUrl: entry.downloadUrl,
        sourceLabel: entry.sourceLabel,
        sourceUrl: entry.sourceUrl,
        sourceLicense: entry.sourceLicense,
        sourceAttribution: entry.sourceAttribution,
        sourceVersion: entry.versionLabel,
      });
      setConfirmedHeavyDatasetId(null);
    } catch (error) {
      console.error(error);
      const message =
        error instanceof Error
          ? error.message
          : "Le jeu de données n’a pas pu être téléchargé.";
      setStatus(t("Import impossible pour « {0} » : {1}", t(entry.title), message));
    } finally {
      setLoadingDatasetId(null);
    }
  }

  async function downloadPreparedGeoBoundaries(
    pending: PendingGeoBoundariesDownload,
  ) {
    const modeLabel =
      pending.geometryMode === "simplified" ? "géométrie simplifiée" : "géométrie originale";
    const metadata = pending.metadata;
    const sourceDetails = [
      metadata.boundaryYearRepresented
        ? `année ${metadata.boundaryYearRepresented}`
        : "",
      metadata.buildDate ? `construction ${metadata.buildDate}` : "",
      formatGeoBoundariesUnitCount(metadata.admUnitCount),
      modeLabel,
    ]
      .filter(Boolean)
      .join(" · ");
    const title = `${pending.countryLabel} — ${metadata.boundaryType}`;

    const sourceLicense =
      metadata.boundaryLicense || "CC BY 4.0 (geoBoundaries gbOpen)";
    const sourceAttribution = ["geoBoundaries", metadata.boundarySource]
      .map((value) => value.trim())
      .filter(Boolean)
      .filter((value, index, values) => values.indexOf(value) === index)
      .join(" · ");

    await importRemoteGeoJson({
      datasetId: pending.datasetId,
      title,
      downloadUrl: pending.downloadUrl,
      sourceLabel: "geoBoundaries gbOpen",
      sourceUrl: pending.metadataUrl,
      sourceLicense,
      sourceAttribution,
      sourceVersion: sourceDetails,
    });
  }

  async function handleAddGeoBoundariesDataset() {
    if (
      loadingDatasetId ||
      pendingLayer ||
      !selectedGeoBoundariesCountry ||
      isGeoBoundariesAlreadyApplied
    ) {
      return;
    }

    if (
      pendingGeoBoundariesDownload?.datasetId === geoBoundariesDatasetId &&
      pendingGeoBoundariesDownload.geometryMode === geoBoundariesGeometryMode
    ) {
      if (
        !workspaceBounds &&
        !allowedHeavyWithoutWorkspaceIdsRef.current.has(geoBoundariesDatasetId)
      ) {
        setHeavyWithoutWorkspacePrompt({
          datasetId: geoBoundariesDatasetId,
          kind: "geoboundaries",
          title: `${t(selectedGeoBoundariesCountry.label)} — ${geoBoundariesAdmLevel}`,
        });
        setStatus(
          t("{0} {1} est lourd et aucune zone de travail n’est validée. Sélectionner une zone permet de ne conserver que les entités utiles.", selectedGeoBoundariesCountry.label, geoBoundariesAdmLevel),
        );
        return;
      }

      try {
        setLoadingDatasetId(geoBoundariesDatasetId);
        await downloadPreparedGeoBoundaries(pendingGeoBoundariesDownload);
        setPendingGeoBoundariesDownload(null);
      } catch (error) {
        console.error(error);
        const message =
          error instanceof Error
            ? error.message
            : "Le jeu geoBoundaries n’a pas pu être téléchargé.";
        setStatus(t("Import geoBoundaries impossible : {0}", message));
      } finally {
        setLoadingDatasetId(null);
      }
      return;
    }

    const metadataUrl = `https://www.geoboundaries.org/api/current/gbOpen/${geoBoundariesCountryIso3}/${geoBoundariesAdmLevel}/`;
    const availabilityUrl =
      `/api/dromap/geojson-library/geoboundaries?` +
      new URLSearchParams({
        action: "metadata",
        iso: geoBoundariesCountryIso3,
        adm: geoBoundariesAdmLevel,
      }).toString();

    try {
      setLoadingDatasetId(geoBoundariesDatasetId);
      setPendingGeoBoundariesDownload(null);
      setStatus(
        t("Vérification de la disponibilité de {0} {1}. Aucun GeoJSON n’est encore téléchargé.", selectedGeoBoundariesCountry.label, geoBoundariesAdmLevel),
      );

      const availability =
        await fetchJsonWithTimeout<GeoBoundariesAvailabilityResponse>(
          availabilityUrl,
          35_000,
          "La source de données",
        );

      setVerifiedGeoBoundariesLevels(availability.availableLevels);

      if (!availability.ok) {
        setStatus(
          t("{0} {1} indisponible. {2} Aucun GeoJSON n’a été téléchargé.", selectedGeoBoundariesCountry.label, geoBoundariesAdmLevel, availability.message),
        );
        return;
      }

      const metadata = availability.metadata;
      const downloadParams = new URLSearchParams({
        action: "download",
        iso: geoBoundariesCountryIso3,
        adm: geoBoundariesAdmLevel,
        geometry: geoBoundariesGeometryMode,
      });
      const workspaceBbox = getWorkspaceBboxParameter(workspaceBounds);
      if (workspaceBbox) {
        downloadParams.set("bbox", workspaceBbox);
      }
      const downloadUrl =
        `/api/dromap/geojson-library/geoboundaries?${downloadParams.toString()}`;

      const pending: PendingGeoBoundariesDownload = {
        datasetId: geoBoundariesDatasetId,
        countryLabel: selectedGeoBoundariesCountry.label,
        geometryMode: geoBoundariesGeometryMode,
        metadataUrl: availability.sourceUrl || metadataUrl,
        downloadUrl,
        metadata,
      };

      if (isGeoBoundariesMetadataHeavy(metadata, geoBoundariesGeometryMode)) {
        setPendingGeoBoundariesDownload(pending);
        setStatus(
          t("{0} {1} est disponible : {2}. Le GeoJSON n’a pas été téléchargé. Confirme le chargement pour continuer.", selectedGeoBoundariesCountry.label, geoBoundariesAdmLevel, formatGeoBoundariesUnitCount(metadata.admUnitCount)),
        );
      } else {
        await downloadPreparedGeoBoundaries(pending);
      }
    } catch (error) {
      console.error(error);
      const message =
        error instanceof SyntaxError
          ? "La source de données a renvoyé une réponse invalide."
          : error instanceof Error
            ? error.message
            : "Le niveau demandé n’a pas pu être vérifié.";
      setStatus(t("Import geoBoundaries impossible : {0}", message));
    } finally {
      setLoadingDatasetId(null);
    }
  }

  if (libraryLocked) {
    return (
      <section className="rounded-2xl border border-teal-200 bg-white p-4 shadow-sm">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-teal-100 text-teal-700">
            <LockIcon className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-semibold text-slate-950">
              {t("Bibliothèque de données GeoJSON")}
            </h3>
            <p className="mt-1 text-sm leading-relaxed text-slate-600">
              {t("La bibliothèque DroMap de jeux GeoJSON prêts à l’emploi est disponible après création d’un compte. L’import d’un fichier GeoJSON depuis ton ordinateur reste disponible séparément.")}
            </p>
            <button
              type="button"
              onClick={() =>
                runtime.requestRestriction({
                  title: t("Bibliothèque GeoJSON réservée aux comptes DroMap"),
                  description:
                    t("Crée un compte gratuit pour accéder à la bibliothèque de données GeoJSON DroMap. Ton projet actuel reste conservé."),
                })
              }
              className="mt-3 inline-flex items-center gap-2 rounded-xl border border-teal-300 bg-teal-600 px-3 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-teal-500"
            >
              <LockIcon className="h-3.5 w-3.5" />
              {t("Créer un compte pour accéder à la bibliothèque")}
            </button>
          </div>
        </div>
      </section>
    );
  }

  const downloadPercent = transferProgress?.totalBytes
    ? Math.min(100, Math.floor(100 * transferProgress.receivedBytes / transferProgress.totalBytes))
    : undefined;

  return (
    <section className="rounded-2xl border border-teal-200 bg-white p-4 shadow-sm">
      {status ? (
        <div className="sticky top-0 z-10 mb-4 rounded-xl border border-teal-200 bg-teal-50 px-3 py-2.5 text-xs leading-relaxed text-teal-950 shadow-sm">
          <p role="status">{status}</p>
          {loadingDatasetId ? (
            <div className="mt-1.5">
              <progress
                className="block h-2 w-full accent-teal-600"
                aria-label={t("Progression du téléchargement GeoJSON")}
                value={downloadPercent}
                max={100}
              />
              {downloadPercent !== undefined ? (
                <p className="mt-1 tabular-nums">{downloadPercent} %</p>
              ) : transferProgress && transferProgress.receivedBytes > 0 ? (
                <p className="mt-1 tabular-nums">{formatReceivedBytes(transferProgress.receivedBytes)} {t("reçus")}</p>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold text-slate-950">
              {t("Bibliothèque de données GeoJSON")}
            </h3>
          </div>
          <p className="mt-1 text-sm leading-relaxed text-slate-600">
            {t("Recherche un jeu prêt à l’emploi ou choisis les limites administratives d’un pays. Les fichiers restent chez leurs fournisseurs jusqu’à ce que tu demandes explicitement leur ajout.")}
          </p>
        </div>

        <label className="shrink-0 text-xs font-semibold text-teal-900">
          {t("Précision d’affichage")}
          <select
            value={precisionMode}
            onChange={(event: ChangeEvent<HTMLSelectElement>) =>
              onPrecisionModeChange(
                event.target.value as DromapGeoJsonPrecisionMode,
              )
            }
            className="mt-1 block w-full min-w-36 rounded-lg border border-teal-200 bg-white px-2 py-2 text-xs font-medium text-slate-900"
          >
            {PRECISION_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {t(option.label)}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs leading-relaxed text-emerald-950">
        <strong>{t("Aucun téléchargement automatique.")}</strong> {t("DroMap embarque seulement le petit catalogue de noms, descriptions et liens. Un fichier GeoJSON est récupéré depuis sa source uniquement après un clic sur Ajouter à la carte.")}
      </div>

      <section className="mt-4 rounded-2xl border border-sky-200 bg-sky-50/70 p-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h4 className="text-sm font-semibold text-slate-950">
              {t("Limites administratives par pays")}
            </h4>
            <p className="mt-1 max-w-3xl text-xs leading-relaxed text-slate-600">
              {t("Accès à la collection ouverte geoBoundaries. Choisis un pays ou territoire et un niveau ADM. DroMap vérifie d’abord les métadonnées, puis télécharge la géométrie seulement après ton action.")}
            </p>
          </div>
          <a
            href={GEOBOUNDARIES_SOURCE_URL}
            target="_blank"
            rel="noreferrer"
            className="text-xs font-semibold text-sky-700 underline decoration-sky-300 underline-offset-2 hover:text-sky-900"
          >
            {t("Source geoBoundaries")}
          </a>
        </div>

        <div className="mt-3 grid gap-2 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,0.8fr)]">
          <label className="text-xs font-semibold text-slate-700">
            {t("Pays ou territoire")}
            <select
              value={geoBoundariesCountryIso3}
              onChange={(event: ChangeEvent<HTMLSelectElement>) => {
                setGeoBoundariesCountryIso3(event.target.value);
                setVerifiedGeoBoundariesLevels(null);
                setPendingGeoBoundariesDownload(null);
              }}
              className="mt-1 block w-full rounded-xl border border-sky-200 bg-white px-3 py-2.5 text-sm font-medium text-slate-900 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-100"
            >
              {GEOBOUNDARIES_COUNTRIES.map((country) => (
                <option key={country.alpha3} value={country.alpha3}>
                  {country.label} — {country.alpha3}
                </option>
              ))}
            </select>
          </label>

          <label className="text-xs font-semibold text-slate-700">
            {t("Niveau administratif")}
            <select
              value={geoBoundariesAdmLevel}
              onChange={(event: ChangeEvent<HTMLSelectElement>) => {
                setGeoBoundariesAdmLevel(
                  event.target.value as GeoBoundariesAdmLevel,
                );
                setPendingGeoBoundariesDownload(null);
              }}
              className="mt-1 block w-full rounded-xl border border-sky-200 bg-white px-3 py-2.5 text-sm font-medium text-slate-900 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-100"
            >
              {ADM_LEVEL_OPTIONS.map((option) => {
                const isVerifiedUnavailable =
                  verifiedGeoBoundariesLevels !== null &&
                  !verifiedGeoBoundariesLevels.includes(option.value);

                return (
                  <option
                    key={option.value}
                    value={option.value}
                    disabled={isVerifiedUnavailable}
                  >
                    {t(option.label)}
                    {isVerifiedUnavailable ? t("— indisponible") : ""}
                  </option>
                );
              })}
            </select>
          </label>

          <label className="text-xs font-semibold text-slate-700">
            {t("Géométrie distante")}
            <select
              value={geoBoundariesGeometryMode}
              onChange={(event: ChangeEvent<HTMLSelectElement>) => {
                setGeoBoundariesGeometryMode(
                  event.target.value as GeoBoundariesGeometryMode,
                );
                setPendingGeoBoundariesDownload(null);
              }}
              className="mt-1 block w-full rounded-xl border border-sky-200 bg-white px-3 py-2.5 text-sm font-medium text-slate-900 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-100"
            >
              <option value="simplified">{t("Simplifiée — conseillée")}</option>
              <option value="original">{t("Originale — potentiellement très lourde")}</option>
            </select>
          </label>
        </div>

        {verifiedGeoBoundariesLevels !== null ? (
          <p className="mt-2 text-[11px] font-medium text-sky-800">
            {t("Niveaux confirmés pour")} {t(selectedGeoBoundariesCountry.label)} :{" "}
            {verifiedGeoBoundariesLevels.length > 0
              ? verifiedGeoBoundariesLevels.join(", ")
              : t("aucun niveau gbOpen disponible")}
          </p>
        ) : null}

        {pendingGeoBoundariesDownload ? (
          <div className="mt-3 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2.5 text-xs leading-relaxed text-amber-950">
            <strong>{t("Confirmation nécessaire :")}</strong>{" "}
            {pendingGeoBoundariesDownload.countryLabel}{" "}
            {pendingGeoBoundariesDownload.metadata.boundaryType} contient {" "}
            {formatGeoBoundariesUnitCount(
              pendingGeoBoundariesDownload.metadata.admUnitCount,
            )}{t(". Le fichier GeoJSON n’a pas encore été téléchargé.")}
          </div>
        ) : null}

        <button
          type="button"
          onClick={() => void handleAddGeoBoundariesDataset()}
          disabled={
            loadingDatasetId !== null || isGeoBoundariesAlreadyApplied
          }
          className="mt-3 w-full rounded-xl bg-sky-700 px-3 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-sky-600 disabled:cursor-not-allowed disabled:bg-slate-300"
        >
          {isGeoBoundariesAlreadyApplied
            ? t("Ce niveau est déjà présent sur la carte")
            : loadingDatasetId === geoBoundariesDatasetId
              ? t("Traitement en cours...")
              : pendingGeoBoundariesDownload?.datasetId ===
                    geoBoundariesDatasetId &&
                  pendingGeoBoundariesDownload.geometryMode ===
                    geoBoundariesGeometryMode
                ? t("Confirmer le téléchargement et ajouter")
                : t("Vérifier la disponibilité puis ajouter")}
        </button>
      </section>

      <div className="mt-5 border-t border-slate-200 pt-4">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h4 className="text-sm font-semibold text-slate-950">
              {t("Catalogue thématique prêt à l’emploi")}
            </h4>
            <p className="mt-1 text-xs text-slate-500">
              {DROMAP_GEOJSON_CATALOG.length} {t("références distantes Natural Earth et France.")}
            </p>
          </div>
          <span className="text-[11px] text-slate-500">
            {t("Les sources et licences sont conservées dans chaque calque.")}
          </span>
        </div>

        <div className="mt-3 grid gap-2 sm:grid-cols-[minmax(0,1fr)_15rem]">
          <label className="relative block">
            <span className="sr-only">{t("Rechercher dans la bibliothèque")}</span>
            <input
              type="search"
              value={searchQuery}
              onChange={(event: ChangeEvent<HTMLInputElement>) => {
                setSearchQuery(event.target.value);
                setVisibleCatalogCount(CATALOG_PAGE_SIZE);
              }}
              placeholder={t("Rechercher : pays, provinces, glaciers, bathymétrie...")}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-950 outline-none transition placeholder:text-slate-400 focus:border-teal-500 focus:ring-2 focus:ring-teal-100"
            />
          </label>

          <label>
            <span className="sr-only">{t("Filtrer par catégorie")}</span>
            <select
              value={categoryFilter}
              onChange={(event: ChangeEvent<HTMLSelectElement>) => {
                setCategoryFilter(event.target.value as CatalogCategoryFilter);
                setVisibleCatalogCount(CATALOG_PAGE_SIZE);
              }}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-medium text-slate-900 outline-none transition focus:border-teal-500 focus:ring-2 focus:ring-teal-100"
            >
              {DROMAP_GEOJSON_CATALOG_CATEGORIES.map((category) => (
                <option key={category.value} value={category.value}>
                  {t(category.label)}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="mt-3 flex items-center justify-between gap-3 text-[11px] text-slate-500">
          <span>
            {filteredEntries.length} jeu{filteredEntries.length > 1 ? "x" : ""} {t("de données correspondant")}
          </span>
          <span>
            {Math.min(visibleEntries.length, filteredEntries.length)} {t("affiché")}{visibleEntries.length > 1 ? "s" : ""}
          </span>
        </div>

        {filteredEntries.length === 0 ? (
          <div className="mt-3 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-6 text-center text-sm text-slate-500">
            {t("Aucun jeu ne correspond à cette recherche.")}
          </div>
        ) : (
          <div className="mt-3 grid gap-3 lg:grid-cols-2">
            {visibleEntries.map((entry) => {
              const isApplied = appliedDatasetIds.has(entry.id);
              const isLoading = loadingDatasetId === entry.id;
              const isAnotherLoading =
                loadingDatasetId !== null && loadingDatasetId !== entry.id;
              const needsHeavyConfirmation =
                Boolean(entry.heavy) && confirmedHeavyDatasetId !== entry.id;

              return (
                <article
                  key={entry.id}
                  className="flex min-h-52 flex-col rounded-xl border border-slate-200 bg-slate-50/80 p-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h5 className="font-semibold leading-snug text-slate-950">
                        {t(entry.title)}
                      </h5>
                      <div className="mt-1 flex flex-wrap gap-1.5 text-[10px] font-semibold">
                        <span className="rounded-full bg-white px-2 py-0.5 text-slate-600 ring-1 ring-slate-200">
                          {t(entry.geography)}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 ring-1 ${
                            entry.heavy
                              ? "bg-amber-50 text-amber-800 ring-amber-200"
                              : "bg-white text-slate-600 ring-slate-200"
                          }`}
                        >
                          {t(entry.sizeLabel)}
                        </span>
                        <span className="rounded-full bg-teal-50 px-2 py-0.5 text-teal-700 ring-1 ring-teal-100">
                          {t("conseillé :")} {t(getPrecisionLabel(entry.recommendedPrecision))}
                        </span>
                      </div>
                    </div>

                    {isApplied ? (
                      <span className="shrink-0 rounded-full bg-emerald-100 px-2 py-1 text-[10px] font-bold text-emerald-700">
                        {t("Déjà ajouté")}
                      </span>
                    ) : null}
                  </div>

                  <p className="mt-3 text-xs leading-relaxed text-slate-600">
                    {t(entry.description)}
                  </p>

                  <div className="mt-3 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-[11px] leading-relaxed text-slate-600">
                    <div>
                      <span className="font-semibold text-slate-800">{t("Source :")}</span>{" "}
                      <a
                        href={entry.sourceUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="font-medium text-teal-700 underline decoration-teal-300 underline-offset-2 hover:text-teal-900"
                      >
                        {entry.sourceLabel}
                      </a>
                    </div>
                    <div>
                      <span className="font-semibold text-slate-800">{t("Licence :")}</span>{" "}
                      {t(entry.sourceLicense)}
                    </div>
                    <div>{t(entry.versionLabel)}</div>
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleAddCatalogDataset(entry)}
                    disabled={isApplied || isLoading || isAnotherLoading}
                    className={`mt-auto w-full rounded-lg px-3 py-2 text-xs font-bold text-white shadow-sm transition disabled:cursor-not-allowed disabled:bg-slate-300 ${
                      entry.heavy && confirmedHeavyDatasetId === entry.id
                        ? "bg-amber-600 hover:bg-amber-500"
                        : "bg-teal-600 hover:bg-teal-500"
                    }`}
                  >
                    {isApplied
                      ? t("Présent sur la carte")
                      : isLoading
                        ? t("Téléchargement...")
                        : entry.heavy && confirmedHeavyDatasetId === entry.id
                          ? t("Confirmer le téléchargement")
                          : needsHeavyConfirmation
                            ? t("Ajouter à la carte")
                            : t("Ajouter à la carte")}
                  </button>
                </article>
              );
            })}
          </div>
        )}

        {visibleEntries.length < filteredEntries.length ? (
          <button
            type="button"
            onClick={() =>
              setVisibleCatalogCount((count) => count + CATALOG_PAGE_SIZE)
            }
            className="mt-3 w-full rounded-xl border border-teal-200 bg-teal-50 px-3 py-2.5 text-xs font-bold text-teal-800 transition hover:bg-teal-100"
          >
            {t("Afficher")} {Math.min(CATALOG_PAGE_SIZE, filteredEntries.length - visibleEntries.length)} jeu{filteredEntries.length - visibleEntries.length > 1 ? "x" : ""} {t("supplémentaire")}{filteredEntries.length - visibleEntries.length > 1 ? "s" : ""}
          </button>
        ) : null}
      </div>

      {heavyWithoutWorkspacePrompt && typeof document !== "undefined"
        ? createPortal(
            <div
              className="fixed inset-0 z-[100000] flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-[1px]"
              role="dialog"
              aria-modal="true"
              aria-labelledby="dromap-heavy-geojson-title"
              onMouseDown={(event) => event.stopPropagation()}
            >
              <section
                className="dromap-dialog-surface w-full max-w-lg border border-amber-300 bg-white"
                onMouseDown={(event) => event.stopPropagation()}
              >
                <header className="border-b border-amber-200 bg-amber-50 px-5 py-4">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-amber-700">
                        {t("Import GeoJSON lourd")}
                      </p>
                      <h3
                        id="dromap-heavy-geojson-title"
                        className="mt-1 text-lg font-semibold text-slate-950"
                      >
                        {t("Sélectionner une zone de travail ?")}
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setHeavyWithoutWorkspacePrompt(null);
                        setStatus(
                          t("Téléchargement annulé. Aucun GeoJSON n’a été téléchargé."),
                        );
                      }}
                      className="rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 text-sm font-bold text-slate-700 hover:bg-amber-100"
                      aria-label={t("Fermer")}
                    >
                      ×
                    </button>
                  </div>
                </header>

                <div className="px-5 py-4 text-sm leading-relaxed text-slate-700">
                  <p>
                    <strong className="text-slate-950">
                      {t(heavyWithoutWorkspacePrompt.title)}
                    </strong>{" "}
                    {t("est un jeu volumineux. Aucune zone de travail n’est actuellement validée.")}
                  </p>
                  <p className="mt-3">
                    {t("En sélectionnant d’abord une zone, DroMap ne conservera que les entités qui la croisent. Cela réduit fortement la mémoire utilisée et améliore la fluidité.")}
                  </p>
                  <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-950">
                    {t("Aucun GeoJSON lourd n’a encore été téléchargé.")}
                  </p>
                </div>

                <footer className="flex flex-col-reverse gap-2 border-t border-slate-200 bg-slate-50 px-5 py-4 sm:flex-row sm:justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      setHeavyWithoutWorkspacePrompt(null);
                      setStatus(
                        t("Téléchargement annulé. Aucun GeoJSON n’a été téléchargé."),
                      );
                    }}
                    className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    {t("Annuler")}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const prompt = heavyWithoutWorkspacePrompt;
                      allowedHeavyWithoutWorkspaceIdsRef.current.add(
                        prompt.datasetId,
                      );
                      setHeavyWithoutWorkspacePrompt(null);
                      window.setTimeout(() => {
                        if (prompt.kind === "geoboundaries") {
                          void handleAddGeoBoundariesDataset();
                        } else {
                          const entry = DROMAP_GEOJSON_CATALOG.find(
                            (candidate) => candidate.id === prompt.datasetId,
                          );
                          if (entry) {
                            void handleAddCatalogDataset(entry);
                          }
                        }
                      }, 0);
                    }}
                    className="rounded-xl border border-amber-400 bg-white px-4 py-2.5 text-sm font-bold text-amber-900 hover:bg-amber-100"
                  >
                    {t("Télécharger quand même")}
                  </button>
                  <button
                    type="button"
                    autoFocus
                    onClick={() => {
                      setHeavyWithoutWorkspacePrompt(null);
                      modifyWorkspaceZone();
                      closeImportPanel();
                    }}
                    className="rounded-xl bg-amber-700 px-4 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-amber-600"
                  >
                    {t("Sélectionner une zone")}
                  </button>
                </footer>
              </section>
            </div>,
            document.body,
          )
        : null}

      {pendingLayer ? (
        <DromapDialog
          open
          title={t("Téléchargement terminé")}
          onClose={dismissPendingLayer}
          footer={(
            <>
              <button
                type="button"
                onClick={dismissPendingLayer}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100"
              >
                {t("Ne pas ajouter")}
              </button>
              <button
                type="button"
                onClick={confirmPendingLayer}
                className="rounded-lg bg-teal-700 px-3 py-2 text-sm font-semibold text-white hover:bg-teal-800"
              >
                {t("Ajouter à la carte")}
              </button>
            </>
          )}
        >
          <p className="break-words text-sm text-slate-700">
            {t("Le calque «")} {t(pendingLayer.name)} {t("» contient")}{" "}
            <strong>{pendingLayer.featureCount.toLocaleString(locale)} {t("élément")}{pendingLayer.featureCount > 1 ? "s" : ""}</strong>
            {workspaceBounds ? t(" retenu{0} dans la zone de travail", pendingLayer.featureCount > 1 ? "s" : "") : ""}.
          </p>
        </DromapDialog>
      ) : null}
    </section>
  );
}
