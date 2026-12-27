"use client";

import { useLanguage } from "@/components/dromap-product/language-provider";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  parseGeoJsonValueToDromapGeoJsonLayer,
  useEditorGeoJsonLayersStore,
} from "@/stores/editor-geojson-layers";
import { useEditorExportStore } from "@/stores/editor-export";
import { useEditorModeStore } from "@/stores/editor-mode";
import { useEditorFeaturesStore } from "@/stores/editor-features";
import { useEditorLayersStore } from "@/stores/editor-layers";
import { useEditorWorkspaceStore } from "@/stores/editor-workspace";
import {
  bringFloatingPanelToFront,
  getInitialFloatingPanelZIndex,
} from "./floating-panel-z-index";
import { useDromapProductRuntime } from "@/components/dromap-product/product-runtime";
import { DROMAP_OPEN_BUILDINGS_IMPORT_EVENT } from "./import-launcher-events";
import { convertGeoJsonLayerToDromapFeatures } from "./geojson-layer-conversion";
import type { DroMapFeature } from "@/lib/dromap/feature";
import type { BuildingSelectionFeature } from "./building-selection-modal";
import {
  downloadOvertureBuildings,
  enrichBuildingNamesFromOverturePlaces,
} from "./overture-buildings-client";

const BuildingSelectionModal = dynamic(
  () =>
    import("./building-selection-modal").then(
      (module) => module.BuildingSelectionModal,
    ),
  { ssr: false },
);

type BuildingProvider = "ign" | "overture";

type BuildingSourceMetadata = {
  provider: BuildingProvider;
  source: string;
  sourceName: string;
  sourceLabel: string;
  sourceUrl: string;
  license: string;
  attribution: string;
  release?: string;
};

type BuildingImportResponse = {
  type?: "FeatureCollection";
  features?: unknown[];
  metadata?: Partial<BuildingSourceMetadata> & {
    featureCount?: number;
    matchedCount?: number | null;
    bbox?: {
      south: number;
      west: number;
      north: number;
      east: number;
    };
  };
  error?: string;
  code?: string;
};

type ImportStatus =
  | { kind: "idle"; message: string }
  | { kind: "loading"; message: string }
  | { kind: "success"; message: string }
  | { kind: "warning"; message: string }
  | { kind: "error"; message: string };

type NormalizedWorkspaceBounds = {
  south: number;
  west: number;
  north: number;
  east: number;
};

type PendingBuildingsImport = {
  features: BuildingSelectionFeature[];
  featureCount: number;
  buildingsKey: string;
  source: BuildingSourceMetadata;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isBuildingSelectionFeature(
  value: unknown,
): value is BuildingSelectionFeature {
  if (!isRecord(value) || value.type !== "Feature") {
    return false;
  }

  const geometry = value.geometry;

  return (
    isRecord(geometry) &&
    (geometry.type === "Polygon" || geometry.type === "MultiPolygon") &&
    Array.isArray(geometry.coordinates)
  );
}

function getBuildingSelectionFeatureId(
  feature: BuildingSelectionFeature,
  fallbackIndex: number,
) {
  if (typeof feature.id === "string" || typeof feature.id === "number") {
    return String(feature.id);
  }

  const properties = feature.properties;
  if (properties && typeof properties === "object") {
    for (const key of [
      "__dromapBuildingSelectionId",
      "cleabs",
      "id",
      "osm_id",
      "gml_id",
      "fid",
      "label",
      "nom",
    ]) {
      const candidate = properties[key];
      if (typeof candidate === "string" || typeof candidate === "number") {
        return String(candidate);
      }
    }
  }

  return `building-${fallbackIndex + 1}`;
}

function getBuildingGeometrySignature(feature: {
  geometry: { type: string; coordinates: unknown };
}) {
  const roundCoordinate = (value: unknown): unknown => {
    if (typeof value === "number" && Number.isFinite(value)) {
      return Math.round(value * 10_000_000) / 10_000_000;
    }
    if (Array.isArray(value)) {
      return value.map(roundCoordinate);
    }
    return value;
  };

  return JSON.stringify({
    type: feature.geometry.type,
    coordinates: roundCoordinate(feature.geometry.coordinates),
  });
}

function buildingSourceMatchesProvider(
  feature: DroMapFeature,
  provider: BuildingProvider,
) {
  if (feature.properties.type !== "zone" || feature.properties.geometryLocked !== true) {
    return false;
  }

  const source = feature.properties.source;
  if (!source || source.type !== "geojson") {
    return false;
  }

  const sourceText = [source.sourceName, source.sourceLabel]
    .filter((value): value is string => typeof value === "string")
    .join(" ")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

  const looksLikeBuildingSource =
    sourceText.includes("batiment") || sourceText.includes("building");
  if (!looksLikeBuildingSource) {
    return false;
  }

  if (provider === "ign") {
    return (
      sourceText.includes("ign") ||
      sourceText.includes("bd topo") ||
      sourceText.includes("bdtopo")
    );
  }

  return sourceText.includes("overture");
}

function getImportedBuildingSourceCandidates(feature: DroMapFeature) {
  const result = new Set<string>();
  const source = feature.properties.source;
  if (!source || source.type !== "geojson") {
    return result;
  }

  if (
    typeof source.originalFeatureId === "string" ||
    typeof source.originalFeatureId === "number"
  ) {
    result.add(String(source.originalFeatureId));
  }

  const originalProperties = source.originalProperties;
  if (originalProperties && typeof originalProperties === "object") {
    for (const key of [
      "__dromapBuildingSelectionId",
      "cleabs",
      "id",
      "osm_id",
      "gml_id",
      "fid",
      "ref",
    ]) {
      const candidate = originalProperties[key];
      if (typeof candidate === "string" || typeof candidate === "number") {
        result.add(String(candidate));
      }
    }
  }

  return result;
}

type ImportedBuildingSelectionState = {
  selectedIds: string[];
  featureIdsBySelectionId: Map<string, string[]>;
};

function BuildingsIcon({ size = 16 }: { size?: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M4 21V8l8-5 8 5v13" />
      <path d="M9 21v-6h6v6" />
      <path d="M8 10h.01M12 10h.01M16 10h.01" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="18"
      height="18"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="m6 6 12 12M18 6 6 18" />
    </svg>
  );
}

function normalizeWorkspaceBounds(
  workspaceBounds: ReturnType<typeof useEditorWorkspaceStore.getState>["workspaceBounds"],
): NormalizedWorkspaceBounds | null {
  if (!workspaceBounds) {
    return null;
  }

  const southWest =
    workspaceBounds.southWest ??
    workspaceBounds.sw ??
    workspaceBounds._southWest ??
    (typeof workspaceBounds.south === "number" &&
    typeof workspaceBounds.west === "number"
      ? { lat: workspaceBounds.south, lng: workspaceBounds.west }
      : null);
  const northEast =
    workspaceBounds.northEast ??
    workspaceBounds.ne ??
    workspaceBounds._northEast ??
    (typeof workspaceBounds.north === "number" &&
    typeof workspaceBounds.east === "number"
      ? { lat: workspaceBounds.north, lng: workspaceBounds.east }
      : null);

  if (!southWest || !northEast) {
    return null;
  }

  const south = Math.max(-85.05112878, Math.min(southWest.lat, northEast.lat));
  const north = Math.min(85.05112878, Math.max(southWest.lat, northEast.lat));
  const west = Math.max(-180, Math.min(southWest.lng, northEast.lng));
  const east = Math.min(180, Math.max(southWest.lng, northEast.lng));

  if (
    ![south, west, north, east].every(Number.isFinite) ||
    south >= north ||
    west >= east
  ) {
    return null;
  }

  return { south, west, north, east };
}

function createWorkspaceBuildingsKey(bounds: NormalizedWorkspaceBounds) {
  return [bounds.south, bounds.west, bounds.north, bounds.east]
    .map((value) => value.toFixed(6))
    .join(":");
}

const MAX_BUILDINGS_PER_IMPORT = 15_000;

const METROPOLITAN_FRANCE_RING: Array<[number, number]> = [
  [-5.35, 48.75],
  [-4.8, 47.7],
  [-2.2, 46.7],
  [-1.85, 43.3],
  [3.15, 42.25],
  [7.55, 43.5],
  [7.65, 48.35],
  [6.15, 49.55],
  [4.2, 49.95],
  [2.5, 51.15],
  [0.0, 49.55],
  [-1.95, 49.75],
  [-5.35, 48.75],
];

const FRANCE_OVERSEAS_BOUNDS = [
  { west: 8.45, south: 41.25, east: 9.65, north: 43.15 }, // Corse
  { west: -61.85, south: 15.75, east: -60.95, north: 16.65 }, // Guadeloupe
  { west: -61.3, south: 14.3, east: -60.75, north: 14.95 }, // Martinique
  { west: -54.75, south: 2.0, east: -51.4, north: 5.95 }, // Guyane
  { west: 55.15, south: -21.45, east: 55.95, north: -20.8 }, // Réunion
  { west: 44.9, south: -13.05, east: 45.35, north: -12.55 }, // Mayotte
];

function pointInRing(
  longitude: number,
  latitude: number,
  ring: Array<[number, number]>,
) {
  let inside = false;

  for (
    let index = 0, previous = ring.length - 1;
    index < ring.length;
    previous = index++
  ) {
    const [currentLongitude, currentLatitude] = ring[index];
    const [previousLongitude, previousLatitude] = ring[previous];
    const crossesLatitude =
      currentLatitude > latitude !== previousLatitude > latitude;
    const intersectionLongitude =
      ((previousLongitude - currentLongitude) *
        (latitude - currentLatitude)) /
        (previousLatitude - currentLatitude || Number.EPSILON) +
      currentLongitude;

    if (crossesLatitude && longitude < intersectionLongitude) {
      inside = !inside;
    }
  }

  return inside;
}

function isWorkspaceCenteredInFrance(bounds: NormalizedWorkspaceBounds) {
  const longitude = (bounds.west + bounds.east) / 2;
  const latitude = (bounds.south + bounds.north) / 2;

  if (pointInRing(longitude, latitude, METROPOLITAN_FRANCE_RING)) {
    return true;
  }

  return FRANCE_OVERSEAS_BOUNDS.some(
    (territory) =>
      longitude >= territory.west &&
      longitude <= territory.east &&
      latitude >= territory.south &&
      latitude <= territory.north,
  );
}

function getPreferredBuildingProvider(
  bounds: NormalizedWorkspaceBounds,
): BuildingProvider {
  return isWorkspaceCenteredInFrance(bounds) ? "ign" : "overture";
}

function normalizeSourceMetadata(
  metadata: BuildingImportResponse["metadata"],
  provider: BuildingProvider,
): BuildingSourceMetadata {
  if (provider === "ign") {
    return {
      provider,
      source: metadata?.source ?? "IGN BD TOPO®",
      sourceName: metadata?.sourceName ?? "ign-bdtopo-buildings.geojson",
      sourceLabel: metadata?.sourceLabel ?? "IGN BD TOPO® — Bâtiments",
      sourceUrl: metadata?.sourceUrl ?? "https://cartes.gouv.fr/",
      license: metadata?.license ?? "Licence Ouverte / Etalab 2.0",
      attribution: metadata?.attribution ?? "© IGN · BD TOPO®",
      ...(metadata?.release ? { release: metadata.release } : {}),
    };
  }

  return {
    provider,
    source: metadata?.source ?? "Overture Maps Buildings",
    sourceName:
      metadata?.sourceName ??
      `overture-buildings-${metadata?.release ?? "latest"}.geojson`,
    sourceLabel: metadata?.sourceLabel ?? "Overture Maps — Bâtiments",
    sourceUrl:
      metadata?.sourceUrl ??
      "https://docs.overturemaps.org/guides/buildings/",
    license: metadata?.license ?? "ODbL 1.0",
    attribution:
      metadata?.attribution ??
      "© OpenStreetMap contributors · © Overture Maps Foundation",
    ...(metadata?.release ? { release: metadata.release } : {}),
  };
}

function createBuildingsCatalogKey(
  source: BuildingSourceMetadata,
  bounds: NormalizedWorkspaceBounds,
) {
  const sourcePrefix =
    source.provider === "ign"
      ? "ign-bdtopo-buildings"
      : "overture-buildings";

  return `${sourcePrefix}:${createWorkspaceBuildingsKey(bounds)}`;
}

type BuildingServiceError = Error & {
  code?: string;
  status?: number;
};

function createBuildingServiceError(
  message: string,
  options: { code?: string; status?: number } = {},
): BuildingServiceError {
  const error = new Error(message) as BuildingServiceError;
  error.code = options.code;
  error.status = options.status;
  return error;
}

function getWorkspaceDimensions(bounds: NormalizedWorkspaceBounds) {
  const middleLatitude = (bounds.south + bounds.north) / 2;
  const heightKm = Math.abs(bounds.north - bounds.south) * 111.32;
  const widthKm =
    Math.abs(bounds.east - bounds.west) *
    111.32 *
    Math.max(0.05, Math.cos((middleLatitude * Math.PI) / 180));

  return {
    widthKm,
    heightKm,
    areaKm2: widthKm * heightKm,
  };
}

function formatDimension(value: number) {
  if (value < 1) {
    return `${Math.max(1, Math.round(value * 1_000))} m`;
  }

  if (value < 10) {
    return `${value.toFixed(1).replace(".", ",")} km`;
  }

  return `${Math.round(value).toLocaleString("fr-FR")} km`;
}

const TOUR_BUILDINGS_FALLBACK_BOUNDS: NormalizedWorkspaceBounds = {
  south: 48.846,
  west: 2.326,
  north: 48.874,
  east: 2.372,
};

function createTourBuildingFeatures(
  bounds: NormalizedWorkspaceBounds,
): BuildingSelectionFeature[] {
  const width = Math.max(0.002, bounds.east - bounds.west);
  const height = Math.max(0.002, bounds.north - bounds.south);
  const halfWidth = width * 0.028;
  const halfHeight = height * 0.04;
  const centers = [
    [0.32, 0.38],
    [0.48, 0.52],
    [0.64, 0.43],
    [0.58, 0.68],
  ] as const;

  return centers.map(([xRatio, yRatio], index) => {
    const lng = bounds.west + width * xRatio;
    const lat = bounds.south + height * yRatio;
    const id = `tour-building-${index + 1}`;
    return {
      type: "Feature",
      id,
      properties: {
        label: `Bâtiment ${index + 1}`,
        __dromapBuildingSelectionId: id,
      },
      geometry: {
        type: "Polygon",
        coordinates: [[
          [lng - halfWidth, lat - halfHeight],
          [lng + halfWidth, lat - halfHeight],
          [lng + halfWidth, lat + halfHeight],
          [lng - halfWidth, lat + halfHeight],
          [lng - halfWidth, lat - halfHeight],
        ]],
      },
    } satisfies BuildingSelectionFeature;
  });
}

function getStatusClassName(status: ImportStatus) {
  if (status.kind === "error") {
    return "border-red-200 bg-red-50 text-red-800";
  }

  if (status.kind === "warning") {
    return "border-amber-200 bg-amber-50 text-amber-900";
  }

  if (status.kind === "success") {
    return "border-emerald-200 bg-emerald-50 text-emerald-800";
  }

  if (status.kind === "loading") {
    return "border-teal-200 bg-teal-50 text-teal-800";
  }

  return "border-slate-200 bg-slate-50 text-slate-700";
}

type ExportControlsProps = {
  showExportButton?: boolean;
  showImportButton?: boolean;
  showBuildingsButton?: boolean;
  docked?: boolean;
};

export function ExportControls({
  showExportButton = true,
  showImportButton = true,
  showBuildingsButton = true,
  docked = false,
}: ExportControlsProps = {}) {
  const { t } = useLanguage();
  const { enabled: productRuntimeEnabled, capabilities, requestRestriction } = useDromapProductRuntime();
  const [hasMounted, setHasMounted] = useState(false);
  const [isBuildingsPanelOpen, setIsBuildingsPanelOpen] = useState(false);
  const [isBuildingsChoiceOpen, setIsBuildingsChoiceOpen] = useState(false);
  const [isBuildingsSelectionOpen, setIsBuildingsSelectionOpen] = useState(false);
  const [isBuildingsTourDemo, setIsBuildingsTourDemo] = useState(false);
  const [pendingBuildings, setPendingBuildings] =
    useState<PendingBuildingsImport | null>(null);
  const [panelZIndex, setPanelZIndex] = useState(
    getInitialFloatingPanelZIndex(),
  );
  const [status, setStatus] = useState<ImportStatus>({
    kind: "idle",
    message:
      t("DroMap analyse les bâtiments de la zone, puis te laisse importer tout le calque ou seulement certains bâtiments."),
  });
  const abortControllerRef = useRef<AbortController | null>(null);

  const openExportPanel = useEditorExportStore(
    (state) => state.openExportPanel,
  );
  const openImportPanel = useEditorExportStore(
    (state) => state.openImportPanel,
  );
  const isExportPanelOpen = useEditorExportStore(
    (state) => state.isExportPanelOpen,
  );
  const closeExportPanel = useEditorExportStore(
    (state) => state.closeExportPanel,
  );

  const workspaceBounds = useEditorWorkspaceStore(
    (state) => state.workspaceBounds,
  );
  const currentMode = useEditorModeStore((state) => state.currentMode);
  const geoJsonLayers = useEditorGeoJsonLayersStore(
    (state) => state.geoJsonLayers,
  );
  const addGeoJsonLayer = useEditorGeoJsonLayersStore(
    (state) => state.addGeoJsonLayer,
  );
  const dromapFeatures = useEditorFeaturesStore(
    (state) => state.features,
  );
  const replaceFeaturesWithHistory = useEditorFeaturesStore(
    (state) => state.replaceFeaturesWithHistory,
  );
  const createLayer = useEditorLayersStore((state) => state.createLayer);
  const deleteLayer = useEditorLayersStore((state) => state.deleteLayer);

  const normalizedBounds = useMemo(
    () => normalizeWorkspaceBounds(workspaceBounds),
    [workspaceBounds],
  );
  const workspaceDimensions = useMemo(
    () => (normalizedBounds ? getWorkspaceDimensions(normalizedBounds) : null),
    [normalizedBounds],
  );
  const preferredProvider = useMemo(
    () =>
      normalizedBounds ? getPreferredBuildingProvider(normalizedBounds) : null,
    [normalizedBounds],
  );
  const preferredBuildingsKey = useMemo(() => {
    if (!normalizedBounds || !preferredProvider) {
      return null;
    }

    const source = normalizeSourceMetadata(undefined, preferredProvider);
    return createBuildingsCatalogKey(source, normalizedBounds);
  }, [normalizedBounds, preferredProvider]);
  const preferredAlreadyImported = Boolean(
    preferredBuildingsKey &&
      geoJsonLayers.some(
        (layer) => layer.catalogDatasetId === preferredBuildingsKey,
      ),
  );
  const pendingAlreadyImported = Boolean(
    pendingBuildings &&
      geoJsonLayers.some(
        (layer) => layer.catalogDatasetId === pendingBuildings.buildingsKey,
      ),
  );
  const importedBuildingSelection = useMemo<ImportedBuildingSelectionState>(() => {
    if (!pendingBuildings) {
      return {
        selectedIds: [],
        featureIdsBySelectionId: new Map(),
      };
    }

    const pendingIds = new Set(
      pendingBuildings.features.map((feature, index) =>
        getBuildingSelectionFeatureId(feature, index),
      ),
    );
    const pendingIdByGeometry = new Map<string, string>();
    pendingBuildings.features.forEach((feature, index) => {
      pendingIdByGeometry.set(
        getBuildingGeometrySignature(feature),
        getBuildingSelectionFeatureId(feature, index),
      );
    });

    const featureIdsBySelectionId = new Map<string, string[]>();

    for (const feature of dromapFeatures) {
      if (!buildingSourceMatchesProvider(feature, pendingBuildings.source.provider)) {
        continue;
      }

      let selectionId: string | null = null;
      for (const candidate of getImportedBuildingSourceCandidates(feature)) {
        if (pendingIds.has(candidate)) {
          selectionId = candidate;
          break;
        }
      }

      if (!selectionId && feature.geometry.type === "Polygon") {
        selectionId =
          pendingIdByGeometry.get(
            getBuildingGeometrySignature({ geometry: feature.geometry }),
          ) ?? null;
      }

      if (!selectionId) {
        continue;
      }

      featureIdsBySelectionId.set(selectionId, [
        ...(featureIdsBySelectionId.get(selectionId) ?? []),
        feature.id,
      ]);
    }

    return {
      selectedIds: pendingBuildings.features
        .map((feature, index) => getBuildingSelectionFeatureId(feature, index))
        .filter((selectionId) => featureIdsBySelectionId.has(selectionId)),
      featureIdsBySelectionId,
    };
  }, [dromapFeatures, pendingBuildings]);

  const buildingsSelectionBounds =
    normalizedBounds ?? (isBuildingsTourDemo ? TOUR_BUILDINGS_FALLBACK_BOUNDS : null);
  const buildingsSelectionInitialIds =
    isBuildingsTourDemo && pendingBuildings
      ? pendingBuildings.features
          .slice(0, Math.min(2, pendingBuildings.features.length))
          .map((feature, index) => getBuildingSelectionFeatureId(feature, index))
      : importedBuildingSelection.selectedIds;

  const canExport = workspaceBounds !== null && currentMode === "edit";
  const hasImportableWorkspace =
    normalizedBounds !== null && currentMode === "edit";
  const canImportBuildings =
    hasImportableWorkspace && capabilities.canImportBuildings;

  useEffect(() => {
    setHasMounted(true);
  }, []);

  useEffect(() => {
    const getTourPendingBuildings = () => {
      const bounds = normalizedBounds ?? TOUR_BUILDINGS_FALLBACK_BOUNDS;
      const provider = preferredProvider ?? "overture";
      const source = normalizeSourceMetadata(undefined, provider);
      const features = createTourBuildingFeatures(bounds);

      return {
        bounds,
        pending: {
          features,
          featureCount: features.length,
          buildingsKey: `__dromap_tour_buildings__:${createWorkspaceBuildingsKey(bounds)}`,
          source,
        } satisfies PendingBuildingsImport,
      };
    };

    const showTourStage = (stage: "panel" | "choice" | "selection") => {
      abortControllerRef.current?.abort();
      const { pending } = getTourPendingBuildings();
      setIsBuildingsTourDemo(true);
      setPanelZIndex(bringFloatingPanelToFront());

      if (stage === "choice") {
        setPendingBuildings(pending);
        setIsBuildingsPanelOpen(false);
        setIsBuildingsSelectionOpen(false);
        setIsBuildingsChoiceOpen(true);
        setStatus({
          kind: "success",
          message: t("{0} bâtiments trouvés dans la zone. Choisis maintenant le mode d’import.", pending.featureCount.toLocaleString("fr-FR")),
        });
        return;
      }

      if (stage === "selection") {
        setPendingBuildings(pending);
        setIsBuildingsPanelOpen(false);
        setIsBuildingsChoiceOpen(false);
        setIsBuildingsSelectionOpen(true);
        setStatus({
          kind: "success",
          message: t("Choisis les bâtiments utiles puis valide la sélection."),
        });
        return;
      }

      setIsBuildingsChoiceOpen(false);
      setIsBuildingsSelectionOpen(false);
      setPendingBuildings(null);
      setStatus({
        kind: "idle",
        message:
          t("DroMap analyse les bâtiments de la zone, puis te laisse importer tout le calque ou seulement certains bâtiments."),
      });
      setIsBuildingsPanelOpen(true);
    };

    const openTourDemo = () => showTourStage("panel");
    const setTourDemoStage = (event: Event) => {
      const stage = (event as CustomEvent<{ stage?: "panel" | "choice" | "selection" }>).detail?.stage;
      if (stage === "panel" || stage === "choice" || stage === "selection") {
        showTourStage(stage);
      }
    };

    const closeTourDemo = () => {
      setIsBuildingsPanelOpen(false);
      setIsBuildingsChoiceOpen(false);
      setIsBuildingsSelectionOpen(false);
      setPendingBuildings(null);
      setIsBuildingsTourDemo(false);
    };

    window.addEventListener("dromap:tour-open-buildings-import-demo", openTourDemo);
    window.addEventListener(
      "dromap:tour-buildings-import-demo-stage",
      setTourDemoStage,
    );
    window.addEventListener("dromap:tour-close-buildings-import-demo", closeTourDemo);

    return () => {
      window.removeEventListener("dromap:tour-open-buildings-import-demo", openTourDemo);
      window.removeEventListener(
        "dromap:tour-buildings-import-demo-stage",
        setTourDemoStage,
      );
      window.removeEventListener("dromap:tour-close-buildings-import-demo", closeTourDemo);
    };
  }, [t, normalizedBounds, preferredProvider]);

  useEffect(() => {
    if (!canExport && isExportPanelOpen) {
      closeExportPanel();
    }
  }, [canExport, closeExportPanel, isExportPanelOpen]);

  useEffect(() => {
    if (canImportBuildings || isBuildingsTourDemo) {
      return;
    }

    abortControllerRef.current?.abort();
    setIsBuildingsPanelOpen(false);
    setIsBuildingsChoiceOpen(false);
    setIsBuildingsSelectionOpen(false);
    setPendingBuildings(null);
  }, [canImportBuildings, isBuildingsTourDemo]);

  useEffect(() => {
    if (!isBuildingsPanelOpen && !isBuildingsChoiceOpen) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") {
        return;
      }

      abortControllerRef.current?.abort();

      if (isBuildingsChoiceOpen) {
        setIsBuildingsChoiceOpen(false);
        setPendingBuildings(null);
      } else {
        setIsBuildingsPanelOpen(false);
      }
    };

    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isBuildingsChoiceOpen, isBuildingsPanelOpen]);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  const openBuildingsPanel = useCallback(() => {
    if (!hasImportableWorkspace) {
      return;
    }

    if (!capabilities.canImportBuildings) {
      requestRestriction({
        title: t("Import de bâtiments réservé aux utilisateurs connectés"),
        description:
          t("L’import de bâtiments nécessite un compte. La carte actuelle ne sera pas modifiée."),
      });
      return;
    }

    setPanelZIndex(bringFloatingPanelToFront());
    setStatus(
      preferredAlreadyImported
        ? {
            kind: "warning",
            message:
              t("Le calque complet de cette zone est déjà présent. Tu peux néanmoins analyser la zone pour choisir seulement certains bâtiments à ajouter comme objets DroMap."),
          }
        : {
            kind: "idle",
            message:
              t("DroMap télécharge les bâtiments de la zone, puis te propose de tous les garder dans un calque léger ou d’en sélectionner certains."),
          },
    );
    setIsBuildingsPanelOpen(true);
  }, [
    t, capabilities.canImportBuildings,
    hasImportableWorkspace,
    preferredAlreadyImported,
    requestRestriction,
  ]);

  useEffect(() => {
    const handleOpenBuildingsImport = () => {
      openBuildingsPanel();
    };

    window.addEventListener(
      DROMAP_OPEN_BUILDINGS_IMPORT_EVENT,
      handleOpenBuildingsImport,
    );

    return () => {
      window.removeEventListener(
        DROMAP_OPEN_BUILDINGS_IMPORT_EVENT,
        handleOpenBuildingsImport,
      );
    };
  }, [openBuildingsPanel]);

  if (!hasMounted) {
    return null;
  }

  const importBuildings = async () => {
    if (!normalizedBounds || !preferredProvider) {
      return;
    }

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    const fetchIgnBuildings = async () => {
      setStatus({
        kind: "loading",
        message:
          "Source détectée : IGN BD TOPO®. Analyse puis téléchargement des bâtiments français…",
      });

      const searchParams = new URLSearchParams({
        south: String(normalizedBounds.south),
        west: String(normalizedBounds.west),
        north: String(normalizedBounds.north),
        east: String(normalizedBounds.east),
      });
      const response = await fetch(`/api/dromap/buildings?${searchParams}`, {
        method: "GET",
        headers: { Accept: "application/geo+json,application/json" },
        cache: "no-store",
        signal: controller.signal,
      });
      const payload = (await response.json()) as BuildingImportResponse;

      if (!response.ok) {
        throw createBuildingServiceError(
          payload.error ??
            "L’import des bâtiments IGN de cette zone n’a pas pu être effectué.",
          { code: payload.code, status: response.status },
        );
      }

      return payload;
    };

    const fetchOvertureBuildings = async () => {
      const payload = await downloadOvertureBuildings(normalizedBounds, {
        maxFeatures: MAX_BUILDINGS_PER_IMPORT,
        signal: controller.signal,
        onProgress: (message) => {
          setStatus({ kind: "loading", message });
        },
      });

      return payload as BuildingImportResponse;
    };

    try {
      let payload: BuildingImportResponse;
      let actualProvider = preferredProvider;

      if (preferredProvider === "ign") {
        try {
          payload = await fetchIgnBuildings();
        } catch (error) {
          const serviceError = error as BuildingServiceError;
          const canUseWorldwideFallback =
            serviceError.code === "NO_BUILDINGS" ||
            (typeof serviceError.status === "number" &&
              serviceError.status >= 500);

          if (!canUseWorldwideFallback) {
            throw error;
          }

          actualProvider = "overture";
          setStatus({
            kind: "loading",
            message:
              t("La source IGN n’a rien renvoyé ou est indisponible. Recherche de secours dans Overture Maps…"),
          });
          payload = await fetchOvertureBuildings();
        }
      } else {
        payload = await fetchOvertureBuildings();
      }

      let receivedFeatures = Array.isArray(payload.features)
        ? payload.features.filter(isBuildingSelectionFeature)
        : [];

      if (payload.type !== "FeatureCollection" || receivedFeatures.length === 0) {
        throw new Error(
          "Aucun bâtiment exploitable n’a été reçu pour cette zone.",
        );
      }

      const nameEnrichment = await enrichBuildingNamesFromOverturePlaces(
        receivedFeatures,
        normalizedBounds,
        {
          maxPlaces: Math.min(25_000, Math.max(5_000, receivedFeatures.length * 4)),
          signal: controller.signal,
          onProgress: (message) => {
            setStatus({ kind: "loading", message });
          },
        },
      );
      receivedFeatures = nameEnrichment.features;
      const featureCount = receivedFeatures.length;

      const baseSource = normalizeSourceMetadata(payload.metadata, actualProvider);
      const source =
        nameEnrichment.enrichedCount > 0 &&
        !baseSource.attribution.includes("Overture Maps Foundation")
          ? {
              ...baseSource,
              attribution: `${baseSource.attribution} · © Overture Maps Foundation`,
            }
          : baseSource;
      const buildingsKey = createBuildingsCatalogKey(
        source,
        normalizedBounds,
      );

      setPendingBuildings({
        features: receivedFeatures,
        featureCount,
        buildingsKey,
        source,
      });
      setStatus({
        kind: "success",
        message: t("{0} bâtiment{1} trouvé{2} avec {3}.{4} Choisis maintenant le mode d’import.", featureCount.toLocaleString("fr-FR"), featureCount > 1 ? "s" : "", featureCount > 1 ? "s" : "", source.sourceLabel, nameEnrichment.enrichedCount > 0 ? ` ${nameEnrichment.enrichedCount.toLocaleString("fr-FR")} nom${nameEnrichment.enrichedCount > 1 ? "s" : ""} supplémentaire${nameEnrichment.enrichedCount > 1 ? "s" : ""} obtenu${nameEnrichment.enrichedCount > 1 ? "s" : ""} grâce à Overture Maps Places.` : ""),
      });
      setIsBuildingsPanelOpen(false);
      setIsBuildingsChoiceOpen(true);
      setPanelZIndex(bringFloatingPanelToFront());
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        return;
      }

      setStatus({
        kind: "error",
        message:
          error instanceof Error
            ? error.message
            : t("L’import des bâtiments a échoué."),
      });
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
    }
  };

  const createBuildingsGeoJsonLayer = (
    features: BuildingSelectionFeature[],
    options: {
      layerName: string;
      source: BuildingSourceMetadata;
      catalogDatasetId?: string;
    },
  ) => {
    const layer = parseGeoJsonValueToDromapGeoJsonLayer(
      { type: "FeatureCollection", features },
      {
        sourceName: options.source.sourceName,
        layerName: options.layerName,
        existingLayerCount: geoJsonLayers.length,
        // Les angles des empreintes de bâtiments doivent rester exacts.
        precisionMode: "original",
        ...(options.catalogDatasetId
          ? { catalogDatasetId: options.catalogDatasetId }
          : {}),
        sourceLabel: options.source.sourceLabel,
        sourceUrl: options.source.sourceUrl,
        sourceLicense: options.source.license,
        sourceAttribution: options.source.attribution,
        ...(options.source.release ? { sourceVersion: options.source.release } : {}),
      },
    );

    return {
      ...layer,
      locked: true,
      style: {
        ...layer.style,
        strokeColor: "#475569",
        strokeWeight: 1,
        strokeOpacity: 0.9,
        fillColor: "#94a3b8",
        fillOpacity: 0.18,
      },
    };
  };

  const importAllPendingBuildings = () => {
    if (!pendingBuildings || pendingAlreadyImported) {
      return;
    }

    const layer = createBuildingsGeoJsonLayer(pendingBuildings.features, {
      layerName: `Bâtiments de la zone (${pendingBuildings.featureCount.toLocaleString("fr-FR")})`,
      source: pendingBuildings.source,
      catalogDatasetId: pendingBuildings.buildingsKey,
    });

    addGeoJsonLayer(layer);
    setStatus({
      kind: "success",
      message: t("{0} bâtiment{1} ajouté{2} dans un calque GeoJSON léger.", pendingBuildings.featureCount.toLocaleString("fr-FR"), pendingBuildings.featureCount > 1 ? "s" : "", pendingBuildings.featureCount > 1 ? "s" : ""),
    });
    setIsBuildingsChoiceOpen(false);
    setPendingBuildings(null);
  };

  const importSelectedBuildings = (
    selectedBuildings: BuildingSelectionFeature[],
  ) => {
    if (!pendingBuildings) {
      return;
    }

    const pendingEntries = pendingBuildings.features.map((feature, index) => ({
      feature,
      id: getBuildingSelectionFeatureId(feature, index),
      geometrySignature: getBuildingGeometrySignature(feature),
    }));
    const pendingIds = new Set(pendingEntries.map((entry) => entry.id));
    const pendingIdByGeometry = new Map(
      pendingEntries.map((entry) => [entry.geometrySignature, entry.id]),
    );
    const selectedById = new Map<string, BuildingSelectionFeature>();

    selectedBuildings.forEach((feature, index) => {
      const directId = getBuildingSelectionFeatureId(feature, index);
      const selectionId = pendingIds.has(directId)
        ? directId
        : pendingIdByGeometry.get(getBuildingGeometrySignature(feature));

      if (selectionId) {
        selectedById.set(selectionId, feature);
      }
    });

    const selectedIds = new Set(selectedById.keys());
    const existingIds = new Set(importedBuildingSelection.selectedIds);
    const removedSelectionIds = new Set(
      importedBuildingSelection.selectedIds.filter(
        (selectionId) => !selectedIds.has(selectionId),
      ),
    );
    const retainedSelectionIds = new Set(
      importedBuildingSelection.selectedIds.filter((selectionId) =>
        selectedIds.has(selectionId),
      ),
    );
    const newSelectedEntries = pendingEntries
      .filter(
        (entry) => selectedIds.has(entry.id) && !existingIds.has(entry.id),
      )
      .map((entry) => ({
        id: entry.id,
        feature: selectedById.get(entry.id) ?? entry.feature,
      }));

    const removedFeatureIds = new Set<string>();
    removedSelectionIds.forEach((selectionId) => {
      for (const featureId of
        importedBuildingSelection.featureIdsBySelectionId.get(selectionId) ??
        []) {
        removedFeatureIds.add(featureId);
      }
    });

    if (removedFeatureIds.size === 0 && newSelectedEntries.length === 0) {
      setStatus({
        kind: "success",
        message: t("La sélection de bâtiments est inchangée."),
      });
      setIsBuildingsSelectionOpen(false);
      setIsBuildingsChoiceOpen(false);
      setPendingBuildings(null);
      return;
    }

    let nextLayerId: string | null = null;

    try {
      let convertedFeatures: DroMapFeature[] = [];

      if (newSelectedEntries.length > 0) {
        const layerName = `Bâtiments sélectionnés (${selectedIds.size.toLocaleString("fr-FR")})`;
        const featuresToConvert = newSelectedEntries.map(({ id, feature }) => ({
          ...feature,
          id:
            typeof feature.id === "string" || typeof feature.id === "number"
              ? feature.id
              : id,
          properties: {
            ...(feature.properties ?? {}),
            __dromapBuildingSelectionId: id,
            __dromapBuildingProvider: pendingBuildings.source.provider,
          },
        }));
        const temporaryGeoJsonLayer = createBuildingsGeoJsonLayer(
          featuresToConvert,
          { layerName, source: pendingBuildings.source },
        );
        nextLayerId = createLayer(layerName);

        convertedFeatures = convertGeoJsonLayerToDromapFeatures(
          temporaryGeoJsonLayer,
          nextLayerId,
        ).map((feature) => {
          const { lockOverride: _lockOverride, ...properties } =
            feature.properties;

          return {
            ...feature,
            properties: {
              ...properties,
              locked: false,
              geometryLocked: true,
            },
          };
        });

        if (convertedFeatures.length === 0) {
          throw new Error(
            "Aucun nouveau bâtiment sélectionné n’a pu être converti en objet DroMap.",
          );
        }

        useEditorLayersStore.setState((state) => ({
          layers: state.layers.map((layer) =>
            layer.id === nextLayerId
              ? {
                  ...layer,
                  name: layerName,
                  locked: false,
                  sourceGeoJsonLayerId: temporaryGeoJsonLayer.id,
                  sourceGeoJsonLayerName: temporaryGeoJsonLayer.name,
                  sourceGeoJsonSourceName:
                    temporaryGeoJsonLayer.sourceName ?? null,
                  updatedAt: new Date().toISOString(),
                }
              : layer,
          ),
          activeLayerId: nextLayerId ?? state.activeLayerId,
        }));
      }

      const currentFeatures = useEditorFeaturesStore.getState().features;
      const nextFeatures = [
        ...currentFeatures.filter(
          (feature) => !removedFeatureIds.has(feature.id),
        ),
        ...convertedFeatures,
      ];

      replaceFeaturesWithHistory(nextFeatures);

      const parts: string[] = [];
      if (retainedSelectionIds.size > 0) {
        parts.push(
          `${retainedSelectionIds.size.toLocaleString("fr-FR")} conservé${retainedSelectionIds.size > 1 ? "s" : ""}`,
        );
      }
      if (newSelectedEntries.length > 0) {
        parts.push(
          `${newSelectedEntries.length.toLocaleString("fr-FR")} ajouté${newSelectedEntries.length > 1 ? "s" : ""}`,
        );
      }
      if (removedSelectionIds.size > 0) {
        parts.push(
          `${removedSelectionIds.size.toLocaleString("fr-FR")} supprimé${removedSelectionIds.size > 1 ? "s" : ""}`,
        );
      }

      setStatus({
        kind: "success",
        message: t("Sélection mise à jour : {0}.", parts.join(" · ")),
      });
      setIsBuildingsSelectionOpen(false);
      setIsBuildingsChoiceOpen(false);
      setPendingBuildings(null);
    } catch (error) {
      if (nextLayerId) {
        deleteLayer(nextLayerId);
      }
      setIsBuildingsSelectionOpen(false);
      setIsBuildingsChoiceOpen(true);
      setStatus({
        kind: "error",
        message:
          error instanceof Error
            ? error.message
            : t("La mise à jour des bâtiments sélectionnés a échoué."),
      });
    }
  };

  return (
    <>
      {showExportButton || showImportButton || showBuildingsButton ? (
        <section
          className={[
            "z-[1000] flex items-center gap-2 rounded-xl border border-slate-200 bg-white/95 px-2 py-2 text-sm shadow-lg backdrop-blur",
            productRuntimeEnabled && docked
              ? "pointer-events-auto relative"
              : `absolute top-4 ${productRuntimeEnabled ? "left-4" : "left-[8.5rem]"}`,
          ].join(" ")}
        >
        <div className="hidden min-w-0 sm:block">
          <div className="text-xs font-semibold leading-none text-slate-900">
            {showExportButton || showImportButton ? t("Fichiers") : t("Données")}
          </div>
          <div className="mt-0.5 max-w-40 truncate text-[10px] leading-none text-slate-500">
            {showExportButton || showImportButton
              ? canExport
                ? t("Export et bâtiments disponibles")
                : workspaceBounds
                  ? t("Valide la zone pour continuer")
                  : t("Import disponible")
              : t("Importer les bâtiments de la zone")}
          </div>
        </div>

        {showExportButton ? (
          <button
            type="button"
            onClick={openExportPanel}
            disabled={!canExport}
            title={
              canExport
                ? t("Exporter la carte")
                : t("Sélectionne et valide d’abord une zone de travail.")
            }
            className="rounded-lg bg-teal-600 px-3 py-1.5 text-xs font-bold text-white shadow-sm transition hover:bg-teal-500 disabled:cursor-not-allowed disabled:bg-slate-300"
          >
            {t("Exporter")}
          </button>
        ) : null}

        {showImportButton ? (
          <button
            type="button"
            onClick={openImportPanel}
            title={t("Importer un projet DroMap JSON ou un calque GeoJSON")}
            className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-800 shadow-sm transition hover:bg-emerald-100"
          >
            {t("Importer")}
          </button>
        ) : null}

        {showBuildingsButton ? (
          <button
            type="button"
            onClick={openBuildingsPanel}
            disabled={!hasImportableWorkspace}
            title={
              !hasImportableWorkspace
                ? t("Valide d’abord la zone de travail pour importer ses bâtiments.")
                : capabilities.canImportBuildings
                  ? t("Importer les bâtiments de la zone : IGN en France, Overture Maps ailleurs")
                  : t("Importer des bâtiments — compte requis")
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-900 shadow-sm transition hover:bg-amber-100 disabled:cursor-not-allowed disabled:border-slate-200 disabled:bg-slate-100 disabled:text-slate-400"
          >
            <BuildingsIcon />
            {t("Bâtiments")}{capabilities.canImportBuildings ? "" : " 🔒"}
          </button>
        ) : null}
        </section>
      ) : null}

      {isBuildingsPanelOpen ? (
        <div
          className="pointer-events-auto fixed inset-0 flex items-center justify-center bg-slate-950/25 p-4 backdrop-blur-[1px]"
          style={{ zIndex: panelZIndex }}
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              abortControllerRef.current?.abort();
              setIsBuildingsPanelOpen(false);
              setIsBuildingsTourDemo(false);
            }
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="dromap-buildings-title"
            data-dromap-tour="buildings-import-dialog"
            data-dromap-ignore-map-wheel="true"
            className="dromap-dialog-surface w-full max-w-xl border border-slate-200 bg-white"
            onMouseDown={() => {
              setPanelZIndex(bringFloatingPanelToFront());
            }}
          >
            <header className="flex items-start justify-between gap-4 border-b border-slate-200 bg-slate-50 px-5 py-4">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-amber-800">
                  <BuildingsIcon size={20} />
                  <h2
                    id="dromap-buildings-title"
                    className="text-base font-black text-slate-950"
                  >
                    {t("Bâtiments de la zone")}
                  </h2>
                </div>
                <p className="mt-1 text-xs leading-5 text-slate-600">
                  Source choisie automatiquement : IGN BD TOPO® en France,
                  Overture Maps dans le reste du monde. Après l’analyse, tu
                  choisis entre un calque complet léger ou une sélection de
                  bâtiments directement éditables.
                </p>
              </div>

              <button
                type="button"
                onClick={() => {
                  abortControllerRef.current?.abort();
                  setIsBuildingsPanelOpen(false);
                  setIsBuildingsTourDemo(false);
                }}
                className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-100 hover:text-slate-950"
                title={t("Fermer")}
                aria-label={t("Fermer")}
              >
                <CloseIcon />
              </button>
            </header>

            <div className="space-y-4 px-5 py-5">
              <div
                data-dromap-tour="buildings-import-dimensions"
                className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-3"
              >
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                    {t("Largeur")}
                  </div>
                  <div className="mt-1 text-sm font-black text-slate-900">
                    {workspaceDimensions
                      ? formatDimension(workspaceDimensions.widthKm)
                      : "—"}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                    {t("Hauteur")}
                  </div>
                  <div className="mt-1 text-sm font-black text-slate-900">
                    {workspaceDimensions
                      ? formatDimension(workspaceDimensions.heightKm)
                      : "—"}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                    {t("Zone approximative")}
                  </div>
                  <div className="mt-1 text-sm font-black text-slate-900">
                    {workspaceDimensions
                      ? t("{0} km²", workspaceDimensions.areaKm2.toFixed(
                          workspaceDimensions.areaKm2 < 10 ? 1 : 0,
                        ).replace(".", ","))
                      : "—"}
                  </div>
                </div>
              </div>

              <div
                className={`rounded-xl border px-4 py-3 text-sm leading-5 ${getStatusClassName(status)}`}
              >
                <div className="flex items-start gap-2">
                  {status.kind === "loading" ? (
                    <span className="mt-0.5 h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-teal-200 border-t-teal-700" />
                  ) : null}
                  <span>{status.message}</span>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs leading-5 text-slate-600">
                {t("DroMap télécharge les bâtiments qui touchent le rectangle de la zone. L’import mondial lit directement les données GeoParquet d’Overture Maps : le premier chargement peut être un peu plus long. Une zone très vaste ou très dense sera refusée plutôt que de bloquer l’éditeur.")}
              </div>
            </div>

            <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-4">
              <button
                type="button"
                onClick={() => {
                  abortControllerRef.current?.abort();
                  setIsBuildingsPanelOpen(false);
                  setIsBuildingsTourDemo(false);
                }}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-100"
              >
                {t("Fermer")}
              </button>

              <button
                type="button"
                data-dromap-tour="buildings-import-analyze"
                onClick={() => {
                  if (isBuildingsTourDemo) return;
                  void importBuildings();
                }}
                disabled={(!isBuildingsTourDemo && !canImportBuildings) || status.kind === "loading"}
                className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-4 py-2 text-xs font-black text-slate-950 shadow-sm transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600"
              >
                <BuildingsIcon />
                {status.kind === "loading"
                  ? t("Analyse en cours…")
                  : t("Analyser les bâtiments")}
              </button>
            </footer>
          </section>
        </div>
      ) : null}

      {isBuildingsChoiceOpen && pendingBuildings ? (
        <div
          className="pointer-events-auto fixed inset-0 flex items-center justify-center bg-slate-950/35 p-4 backdrop-blur-[2px]"
          style={{ zIndex: panelZIndex }}
          role="presentation"
          onMouseDown={(event) => {
            if (event.target !== event.currentTarget) {
              return;
            }

            setIsBuildingsChoiceOpen(false);
            setPendingBuildings(null);
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="dromap-buildings-choice-title"
            data-dromap-ignore-map-wheel="true"
            className="dromap-dialog-surface w-full max-w-2xl border border-slate-200 bg-white"
            onMouseDown={() => setPanelZIndex(bringFloatingPanelToFront())}
          >
            <header className="flex items-start justify-between gap-4 border-b border-slate-200 bg-slate-50 px-5 py-4">
              <div>
                <div className="flex items-center gap-2 text-amber-800">
                  <BuildingsIcon size={20} />
                  <h2
                    id="dromap-buildings-choice-title"
                    className="text-base font-black text-slate-950"
                  >
                    {t("Quels bâtiments veux-tu ajouter ?")}
                  </h2>
                </div>
                <p className="mt-1 text-xs leading-5 text-slate-600">
                  {pendingBuildings.featureCount.toLocaleString("fr-FR")} {t("bâtiment")}
                  {pendingBuildings.featureCount > 1 ? "s" : ""} {t("trouvé")}
                  {pendingBuildings.featureCount > 1 ? "s" : ""} {t("dans la zone de travail.")}
                </p>
                <p className="mt-1 text-[11px] font-semibold text-teal-700">
                  {t("Source :")} {pendingBuildings.source.sourceLabel}
                  {pendingBuildings.source.release
                    ? t(" · version {0}", pendingBuildings.source.release)
                    : ""}
                </p>
              </div>

              <button
                type="button"
                onClick={() => {
                  setIsBuildingsChoiceOpen(false);
                  setPendingBuildings(null);
                }}
                className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-100 hover:text-slate-950"
                title={t("Fermer")}
                aria-label={t("Fermer")}
              >
                <CloseIcon />
              </button>
            </header>

            <div className="grid gap-4 p-5 md:grid-cols-2">
              <button
                type="button"
                onClick={() => {
                  if (isBuildingsTourDemo) return;
                  importAllPendingBuildings();
                }}
                disabled={!isBuildingsTourDemo && pendingAlreadyImported}
                className="group rounded-2xl border-2 border-slate-200 bg-white p-5 text-left transition hover:border-teal-300 hover:bg-teal-50 disabled:cursor-not-allowed disabled:border-slate-200 disabled:bg-slate-100 disabled:opacity-70"
              >
                <div className="text-sm font-black text-slate-950">
                  {t("Tous les bâtiments")}
                </div>
                <div className="mt-2 text-xs leading-5 text-slate-600">
                  {t("Ajoute l’ensemble dans un seul calque GeoJSON léger. C’est le choix le plus fluide pour afficher et styliser toute la zone.")}
                </div>
                <div className="mt-4 inline-flex rounded-lg bg-teal-600 px-3 py-2 text-xs font-black text-white group-disabled:bg-slate-400">
                  {pendingAlreadyImported
                    ? t("Calque complet déjà présent")
                    : t("Ajouter le calque complet")}
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (isBuildingsTourDemo) return;
                  setIsBuildingsChoiceOpen(false);
                  setIsBuildingsSelectionOpen(true);
                }}
                className="group rounded-2xl border-2 border-amber-300 bg-amber-50 p-5 text-left transition hover:border-amber-500 hover:bg-amber-100"
              >
                <div className="text-sm font-black text-slate-950">
                  {t("Sélectionner certains bâtiments")}
                </div>
                <div className="mt-2 text-xs leading-5 text-slate-700">
                  {t("Ouvre la zone en plein écran. Clique uniquement sur les bâtiments utiles : ils seront ajoutés directement comme objets DroMap, sans importer les milliers d’empreintes inutiles.")}
                </div>
                <div className="mt-4 inline-flex rounded-lg bg-amber-500 px-3 py-2 text-xs font-black text-slate-950 transition group-hover:bg-amber-400">
                  {t("Ouvrir la sélection")}
                </div>
              </button>
            </div>

            {status.kind === "error" ? (
              <div className="mx-5 mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs leading-5 text-red-800">
                {status.message}
              </div>
            ) : null}
          </section>
        </div>
      ) : null}

      {isBuildingsSelectionOpen && pendingBuildings && buildingsSelectionBounds ? (
        <BuildingSelectionModal
          features={pendingBuildings.features}
          bounds={buildingsSelectionBounds}
          initialSelectedIds={buildingsSelectionInitialIds}
          allowEmptyConfirm={
            isBuildingsTourDemo || importedBuildingSelection.selectedIds.length > 0
          }
          introText={
            isBuildingsTourDemo
              ? "Les bâtiments en orange sont sélectionnés. Clique sur une empreinte pour l’ajouter ou la retirer de la sélection."
              : importedBuildingSelection.selectedIds.length > 0
                ? "Les bâtiments déjà importés sont déjà en orange. Désélectionne un bâtiment pour le retirer du projet, puis valide la sélection."
                : undefined
          }
          onCancel={() => {
            if (isBuildingsTourDemo) return;
            setIsBuildingsSelectionOpen(false);
            setIsBuildingsChoiceOpen(true);
            setPanelZIndex(bringFloatingPanelToFront());
          }}
          onConfirm={(features) => {
            if (isBuildingsTourDemo) return;
            importSelectedBuildings(features);
          }}
        />
      ) : null}
    </>
  );
}
