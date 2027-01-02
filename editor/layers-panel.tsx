"use client";

import { useLanguage } from "@/components/dromap-product/language-provider";
import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

import type { DroMapFeature } from "@/lib/dromap/feature";
import { DromapDialog } from "@/components/dromap-ui/dialog";
import { EDIT_GEOJSON_FEATURE_EVENT, type GeoJsonFeatureEditRequest } from "@/stores/editor-layer-commands";
import {
  convertGeoJsonFeatureAtIndex,
  convertGeoJsonLayerToDromapFeatures,
  countDromapFeaturesForGeoJsonLayer,
  getDromapFeatureCountForGeometry,
  GEOJSON_TO_DROMAP_HEAVY_FEATURE_THRESHOLD,
} from "./geojson-layer-conversion";
import { getCurrentEditorMapZoom } from "@/lib/dromap/feature-visual-scale";
import { GeoJsonFeatureSettings, GeoJsonPointSize } from "./geojson-feature-settings";
import { convertDromapLayerToGeoJsonLayer, convertFeaturesToGeoJsonFeatures } from "./dromap-layer-to-geojson-conversion";
import { useEditorExportStore } from "@/stores/editor-export";
import { useEditorFeaturesStore } from "@/stores/editor-features";
import {
  createDromapSavedLayer,
  DEFAULT_DROMAP_LAYER_ID,
  DEFAULT_DROMAP_LAYER_NAME,
  getFeatureLayerId,
  setFeatureLayerId,
  type DroMapLayer,
  type DroMapSavedLayer,
  useEditorLayersStore,
} from "@/stores/editor-layers";
import {
  createDromapSavedGeoJsonLayer,
  getGeoJsonLayerSettings,
  getGeoJsonPrecisionModeLabel,
  remapSavedGeoJsonLayerToMap,
  type DromapGeoJsonFeatureSettingsPatch,
  type DromapGeoJsonLayer,
  type DromapGeoJsonPrecisionMode,
  type DromapSavedGeoJsonLayer,
  useEditorGeoJsonLayersStore,
} from "@/stores/editor-geojson-layers";
import { useEditorSelectionStore } from "@/stores/editor-selection";
import { bringFloatingPanelToFront, getInitialFloatingPanelZIndex } from "./floating-panel-z-index";
import { MapDockButton } from "./map-dock-button";
import { ColorPicker } from "./color-picker";
import { SavedLayersLibraryModal } from "./saved-layers-library-modal";
import { useDromapProductRuntime } from "@/components/dromap-product/product-runtime";

function cloneJsonValue<T>(value: T): T {
  if (typeof structuredClone === "function") {
    return structuredClone(value);
  }

  return JSON.parse(JSON.stringify(value)) as T;
}

function createFeatureId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }

  return `feature-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function formatOpacity(opacity: number) {
  return `${Math.round(Math.max(0, Math.min(1, opacity)) * 100)}%`;
}

const GEOJSON_PRECISION_OPTIONS: Array<{
  value: DromapGeoJsonPrecisionMode;
  label: string;
  description: string;
}> = [
  {
    value: "original",
    label: "Originale",
    description: "Toutes les coordonnées du fichier sont utilisées pour l’affichage.",
  },
  {
    value: "automatic",
    label: "Automatique",
    description: "Adapte le détail des tracés au zoom. Les exports utilisent les coordonnées originales.",
  },
  {
    value: "intermediate",
    label: "Intermédiaire",
    description: "Simplifie les tracés compatibles avec une tolérance modérée.",
  },
  {
    value: "light",
    label: "Légère",
    description: "Simplifie davantage les tracés compatibles pour un affichage plus fluide.",
  },
];

const LEGACY_EDITABLE_GEOJSON_LAYER_SUFFIX = " · objet éditable";

function getLayerFeatureCount(features: DroMapFeature[], layerId: string) {
  return features.filter((feature) => getFeatureLayerId(feature) === layerId).length;
}

function getLayerPreviewLabel(layer: DroMapLayer, features: DroMapFeature[]) {
  const count = getLayerFeatureCount(features, layer.id);
  return `${count} objet${count > 1 ? "s" : ""}`;
}

function isFeatureFromGeoJson(feature: DroMapFeature) {
  return feature.properties.source?.type === "geojson";
}

function canConvertDromapLayerBackToGeoJson(
  layer: DroMapLayer,
  features: DroMapFeature[],
) {
  if (layer.sourceGeoJsonLayerId) {
    return true;
  }

  return features.some(
    (feature) => getFeatureLayerId(feature) === layer.id && isFeatureFromGeoJson(feature),
  );
}

function getLegacyEditableGeoJsonSourceId(layer: DroMapLayer, features: DroMapFeature[]) {
  if (!layer.name.endsWith(LEGACY_EDITABLE_GEOJSON_LAYER_SUFFIX)) return undefined;
  const layerFeatures = features.filter((feature) => getFeatureLayerId(feature) === layer.id);
  const source = layerFeatures[0]?.properties.source;
  return layerFeatures.length === 1 && source?.type === "geojson" ? source.importId : undefined;
}

function createSavedLayerLegendConfig(layerFeatureIds: string[]) {
  const exportState = useEditorExportStore.getState();
  const layerFeatureIdSet = new Set(layerFeatureIds);

  return {
    title: exportState.legendTitle,
    hiddenFeatureIds: exportState.hiddenLegendFeatureIds.filter((featureId) =>
      layerFeatureIdSet.has(featureId),
    ),
    featureOrder: exportState.legendFeatureOrder.filter((featureId) =>
      layerFeatureIdSet.has(featureId),
    ),
    groupOrder: cloneJsonValue(exportState.legendGroupOrder),
    sectionOrder: cloneJsonValue(exportState.legendSectionOrder),
    groupLabels: cloneJsonValue(exportState.legendGroupLabels),
    groupSections: cloneJsonValue(exportState.legendGroupSections),
  };
}

function remapSavedLayerFeatures(savedLayer: DroMapSavedLayer, layerId: string) {
  const idMap = new Map<string, string>();

  const features = savedLayer.features.map((feature) => {
    const nextId = createFeatureId();
    idMap.set(feature.id, nextId);

    const clonedFeature = cloneJsonValue(feature);

    return setFeatureLayerId(
      {
        ...clonedFeature,
        id: nextId,
        properties: {
          ...clonedFeature.properties,
          style: {
            ...clonedFeature.properties.style,
          },
          meta: { version: 1 },
        },
      },
      layerId,
    );
  });

  return { features, idMap };
}

type LayerDialogState =
  | { kind: "create-layer"; initialName: string }
  | { kind: "rename-layer"; layer: DroMapLayer; initialName: string }
  | { kind: "save-layer"; layer: DroMapLayer; initialName: string }
  | { kind: "rename-saved-layer"; savedLayer: DroMapSavedLayer; initialName: string }
  | { kind: "delete-layer"; layer: DroMapLayer; featureCount: number }
  | { kind: "convert-layer-to-geojson"; layer: DroMapLayer; featureCount: number }
  | { kind: "rename-geojson-layer"; layer: DromapGeoJsonLayer; initialName: string }
  | { kind: "save-geojson-layer"; layer: DromapGeoJsonLayer; initialName: string }
  | { kind: "rename-saved-geojson-layer"; savedLayer: DromapSavedGeoJsonLayer; initialName: string }
  | { kind: "delete-geojson-layer"; layer: DromapGeoJsonLayer }
  | { kind: "convert-geojson-layer"; layer: DromapGeoJsonLayer; targetFeatureCount: number; featureId?: string | number }
  | { kind: "delete-saved-layer"; savedLayer: DroMapSavedLayer }
  | { kind: "delete-saved-geojson-layer"; savedLayer: DromapSavedGeoJsonLayer }
  | { kind: "message"; title: string; message: string };

type PendingSliderPatch = {
  timeoutId: number | null;
  commit: () => void;
};

type LayersPanelProps = {
  variant?: "floating" | "embedded";
};

export function LayersPanel({
  variant = "floating",
}: LayersPanelProps = {}) {
  const { t, locale } = useLanguage();
  const embedded = variant === "embedded";
  const { capabilities, requestRestriction } = useDromapProductRuntime();
  const [isOpen, setIsOpen] = useState(embedded);
  const [panelZIndex, setPanelZIndex] = useState(
    getInitialFloatingPanelZIndex(),
  );
  const [dialog, setDialog] = useState<LayerDialogState | null>(null);
  const [geoJsonEditRequest, setGeoJsonEditRequest] = useState<(GeoJsonFeatureEditRequest & { step: "confirm" | "choose" }) | null>(null);
  const [geoJsonFeatureSelection, setGeoJsonFeatureSelection] = useState<GeoJsonFeatureEditRequest | null>(null);
  const [createdLayerNotice, setCreatedLayerNotice] = useState<{ name: string } | null>(null);
  const [focusedGeoJsonLayer, setFocusedGeoJsonLayer] = useState<{ id: string } | null>(null);
  const focusedGeoJsonCardRef = useRef<HTMLElement | null>(null);
  const [dialogZIndex, setDialogZIndex] = useState(getInitialFloatingPanelZIndex());
  const [isSavedLayersLibraryOpen, setIsSavedLayersLibraryOpen] = useState(false);
  const [dialogName, setDialogName] = useState("");
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [sliderDrafts, setSliderDrafts] = useState<Record<string, number>>({});
  const pendingSliderPatchesRef = useRef<Record<string, PendingSliderPatch>>({});

  useLayoutEffect(() => {
    if (dialog) {
      setDialogZIndex(bringFloatingPanelToFront());
    }
  }, [dialog]);

  const features = useEditorFeaturesStore((state) => state.features);
  const replaceFeatures = useEditorFeaturesStore((state) => state.replaceFeatures);

  const layers = useEditorLayersStore((state) => state.layers);
  const activeLayerId = useEditorLayersStore((state) => state.activeLayerId);
  const savedLayers = useEditorLayersStore((state) => state.savedLayers);
  const createLayer = useEditorLayersStore((state) => state.createLayer);
  const renameLayer = useEditorLayersStore((state) => state.renameLayer);
  const deleteLayer = useEditorLayersStore((state) => state.deleteLayer);
  const setActiveLayerId = useEditorLayersStore((state) => state.setActiveLayerId);
  const toggleLayerVisibility = useEditorLayersStore(
    (state) => state.toggleLayerVisibility,
  );
  const setLayerOpacity = useEditorLayersStore((state) => state.setLayerOpacity);
  const toggleLayerLocked = useEditorLayersStore((state) => state.toggleLayerLocked);
  const moveLayer = useEditorLayersStore((state) => state.moveLayer);
  const loadSavedLayersFromStorage = useEditorLayersStore(
    (state) => state.loadSavedLayersFromStorage,
  );
  const saveLayerToLibrary = useEditorLayersStore(
    (state) => state.saveLayerToLibrary,
  );
  const renameSavedLayer = useEditorLayersStore((state) => state.renameSavedLayer);
  const deleteSavedLayer = useEditorLayersStore((state) => state.deleteSavedLayer);

  const geoJsonLayers = useEditorGeoJsonLayersStore((state) => state.geoJsonLayers);
  const renameGeoJsonLayer = useEditorGeoJsonLayersStore(
    (state) => state.renameGeoJsonLayer,
  );
  const removeGeoJsonLayer = useEditorGeoJsonLayersStore(
    (state) => state.removeGeoJsonLayer,
  );
  const toggleGeoJsonLayerVisibility = useEditorGeoJsonLayersStore(
    (state) => state.toggleGeoJsonLayerVisibility,
  );
  const setGeoJsonLayerOpacity = useEditorGeoJsonLayersStore(
    (state) => state.setGeoJsonLayerOpacity,
  );
  const setGeoJsonLayerPrecisionMode = useEditorGeoJsonLayersStore(
    (state) => state.setGeoJsonLayerPrecisionMode,
  );
  const toggleGeoJsonLayerLocked = useEditorGeoJsonLayersStore(
    (state) => state.toggleGeoJsonLayerLocked,
  );
  const moveGeoJsonLayer = useEditorGeoJsonLayersStore(
    (state) => state.moveGeoJsonLayer,
  );
  const updateGeoJsonLayerStyle = useEditorGeoJsonLayersStore(
    (state) => state.updateGeoJsonLayerStyle,
  );
  const addGeoJsonLayer = useEditorGeoJsonLayersStore(
    (state) => state.addGeoJsonLayer,
  );
  const savedGeoJsonLayers = useEditorGeoJsonLayersStore(
    (state) => state.savedGeoJsonLayers,
  );
  const loadSavedGeoJsonLayersFromStorage = useEditorGeoJsonLayersStore(
    (state) => state.loadSavedGeoJsonLayersFromStorage,
  );
  const saveGeoJsonLayerToLibrary = useEditorGeoJsonLayersStore(
    (state) => state.saveGeoJsonLayerToLibrary,
  );
  const renameSavedGeoJsonLayer = useEditorGeoJsonLayersStore(
    (state) => state.renameSavedGeoJsonLayer,
  );
  const deleteSavedGeoJsonLayer = useEditorGeoJsonLayersStore(
    (state) => state.deleteSavedGeoJsonLayer,
  );

  const clearSelectedFeatureId = useEditorSelectionStore(
    (state) => state.clearSelectedFeatureId,
  );

  useEffect(() => {
    if (embedded) {
      setIsOpen(true);
    }
  }, [embedded]);

  useEffect(() => {
    loadSavedLayersFromStorage();
    loadSavedGeoJsonLayersFromStorage();
  }, [loadSavedGeoJsonLayersFromStorage, loadSavedLayersFromStorage]);

  useEffect(() => {
    if (!createdLayerNotice) return;
    const timeout = window.setTimeout(() => setCreatedLayerNotice(null), 5500);
    return () => window.clearTimeout(timeout);
  }, [createdLayerNotice]);

  useEffect(() => {
    const handleObjectEdit = (event: Event) => {
      const request = (event as CustomEvent<GeoJsonFeatureEditRequest>).detail;
      if (request.direct) {
        setGeoJsonEditRequest(null);
        setGeoJsonFeatureSelection(request);
        setIsOpen(false);
        setPanelZIndex(bringFloatingPanelToFront());
        return;
      }
      setGeoJsonEditRequest({ ...request, step: "confirm" });
    };
    window.addEventListener(EDIT_GEOJSON_FEATURE_EVENT, handleObjectEdit);
    return () => window.removeEventListener(EDIT_GEOJSON_FEATURE_EVENT, handleObjectEdit);
  }, []);

  useLayoutEffect(() => {
    if (!isOpen || !focusedGeoJsonLayer) return;
    const card = focusedGeoJsonCardRef.current;
    card?.scrollIntoView({ block: "start", inline: "nearest" });
    card?.focus({ preventScroll: true });
  }, [focusedGeoJsonLayer, isOpen]);

  useEffect(() => {
    if (!capabilities.canSaveLayersToLibrary) {
      setIsSavedLayersLibraryOpen(false);
    }
  }, [capabilities.canSaveLayersToLibrary]);

  const onSavedLayersAccessRequested = useEffectEvent(requestSavedLayersAccess);

  useEffect(() => {
    const handleOpenSavedLayersLibrary = () => {
      if (!capabilities.canSaveLayersToLibrary) {
        onSavedLayersAccessRequested();
        return;
      }
      setPanelZIndex(bringFloatingPanelToFront());
      setIsSavedLayersLibraryOpen(true);
      if (!embedded) setIsOpen(true);
    };
    window.addEventListener("dromap:open-saved-layers-library", handleOpenSavedLayersLibrary);
    return () => window.removeEventListener("dromap:open-saved-layers-library", handleOpenSavedLayersLibrary);
  }, [capabilities.canSaveLayersToLibrary, embedded]);

  useEffect(() => {
    const pendingSliderPatches = pendingSliderPatchesRef.current;
    return () => {
      (Object.values(pendingSliderPatches) as PendingSliderPatch[]).forEach((pending) => {
        if (pending.timeoutId) {
          window.clearTimeout(pending.timeoutId);
        }
        pending.commit();
      });
    };
  }, []);

  const sortedLayers = useMemo(
    () => [...layers].sort((a, b) => b.order - a.order),
    [layers],
  );

  const sortedGeoJsonLayers = useMemo(
    () => [...geoJsonLayers].sort((a, b) => b.order - a.order),
    [geoJsonLayers],
  );

  const appliedSavedLayerIds = useMemo(
    () =>
      new Set(
        layers
          .map((layer) => layer.sourceSavedLayerId)
          .filter((id): id is string => typeof id === "string" && id.length > 0),
      ),
    [layers],
  );

  const appliedSavedGeoJsonLayerIds = useMemo(
    () =>
      new Set(
        geoJsonLayers
          .map((layer) => layer.sourceSavedLayerId)
          .filter((id): id is string => typeof id === "string" && id.length > 0),
      ),
    [geoJsonLayers],
  );

  const activeLayer = layers.find((layer) => layer.id === activeLayerId);
  function displayLayerName(layer: DroMapLayer) {
    return layer.id === DEFAULT_DROMAP_LAYER_ID && layer.name === DEFAULT_DROMAP_LAYER_NAME
      ? t(DEFAULT_DROMAP_LAYER_NAME)
      : layer.name;
  }
  const activeLayerName = activeLayer ? displayLayerName(activeLayer) : t("Dessin direct");

  function getSliderDraftValue(key: string, fallback: number) {
    return sliderDrafts[key] ?? fallback;
  }

  function scheduleSliderCommit(key: string, value: number, commit: (nextValue: number) => void) {
    setSliderDrafts((current) => ({ ...current, [key]: value }));

    const pending = pendingSliderPatchesRef.current[key];
    if (pending?.timeoutId) {
      window.clearTimeout(pending.timeoutId);
    }

    const timeoutId = window.setTimeout(() => {
      commit(value);
      setSliderDrafts((current) => {
        const next = { ...current };
        delete next[key];
        return next;
      });
      delete pendingSliderPatchesRef.current[key];
    }, 90);

    pendingSliderPatchesRef.current[key] = {
      timeoutId,
      commit: () => {
        window.clearTimeout(timeoutId);
        commit(value);
        setSliderDrafts((current) => {
          const next = { ...current };
          delete next[key];
          return next;
        });
        delete pendingSliderPatchesRef.current[key];
      },
    };
  }

  function flushSliderCommit(key: string) {
    pendingSliderPatchesRef.current[key]?.commit();
  }
  const visibleLayerCount = layers.filter((layer) => layer.visible).length;
  const visibleGeoJsonLayerCount = geoJsonLayers.filter((layer) => layer.visible).length;

  function openNameDialog(nextDialog: Extract<LayerDialogState, { initialName: string }>) {
    setDialog(nextDialog);
    setDialogName(nextDialog.initialName);
    setDialogError(null);
  }

  function openMessageDialog(title: string, message: string) {
    setDialog({ kind: "message", title, message });
    setDialogName("");
    setDialogError(null);
  }

  function closeDialog() {
    setDialog(null);
    setDialogName("");
    setDialogError(null);
  }

  function requireDialogName() {
    const name = dialogName.trim();

    if (!name) {
      setDialogError("Le nom ne peut pas être vide.");
      return null;
    }

    return name;
  }

  function handleCreateLayer() {
    openNameDialog({
      kind: "create-layer",
      initialName: `Calque ${layers.length + 1}`,
    });
  }

  function handleRenameLayer(layer: DroMapLayer) {
    openNameDialog({ kind: "rename-layer", layer, initialName: layer.name });
  }

  function handleDeleteLayer(layer: DroMapLayer) {
    setDialog({
      kind: "delete-layer",
      layer,
      featureCount: getLayerFeatureCount(features, layer.id),
    });
    setDialogName("");
    setDialogError(null);
  }

  function handleConvertLayerToGeoJson(layer: DroMapLayer) {
    const layerFeatureCount = getLayerFeatureCount(features, layer.id);

    if (!canConvertDromapLayerBackToGeoJson(layer, features)) {
      openMessageDialog(
        "Conversion impossible",
        "Seuls les calques issus d’un calque GeoJSON peuvent être retransformés en calque GeoJSON léger. Un calque dessiné directement dans DroMap reste un calque DroMap classique.",
      );
      return;
    }

    if (layerFeatureCount === 0) {
      openMessageDialog(
        "Conversion impossible",
        "Ce calque ne contient aucun objet à retransformer en calque GeoJSON léger.",
      );
      return;
    }

    setDialog({
      kind: "convert-layer-to-geojson",
      layer,
      featureCount: layerFeatureCount,
    });
    setDialogName("");
    setDialogError(null);
  }

  function convertEditableLayerToGeoJson(layer: DroMapLayer) {
    const featureStore = useEditorFeaturesStore.getState();
    if (!canConvertDromapLayerBackToGeoJson(layer, featureStore.features)) {
      openMessageDialog(
        "Conversion impossible",
        "Ce calque DroMap n’est pas issu d’un calque GeoJSON. Il ne peut pas être transformé en calque GeoJSON léger.",
      );
      return;
    }

    const layerFeatures = featureStore.features.filter(
      (feature) => getFeatureLayerId(feature) === layer.id,
    );

    if (layerFeatures.length === 0) {
      openMessageDialog(
        "Conversion impossible",
        "Ce calque ne contient plus aucun objet à transformer en calque GeoJSON léger.",
      );
      return;
    }

    const geoJsonStore = useEditorGeoJsonLayersStore.getState();
    const legacySourceId = layer.sourceGeoJsonLayerId ? undefined : getLegacyEditableGeoJsonSourceId(layer, layerFeatures);
    const sourceId = layer.sourceGeoJsonLayerId ?? legacySourceId;
    const sourceLayer = geoJsonStore.geoJsonLayers.find((candidate) => candidate.id === sourceId);
    const sourceSettings = sourceLayer ? getGeoJsonLayerSettings(sourceLayer) : layer.sourceGeoJsonLayerSettings;

    featureStore.commitFeaturesHistory({ includeParticipants: true });
    if (sourceSettings) {
      geoJsonStore.restoreGeoJsonLayerFeatures(sourceSettings, convertFeaturesToGeoJsonFeatures(layerFeatures, layer));
    } else {
      const geoJsonLayer = convertDromapLayerToGeoJsonLayer({
        layer,
        features: layerFeatures,
        existingGeoJsonLayerCount: geoJsonStore.geoJsonLayers.length,
      });
      addGeoJsonLayer(sourceId ? {
        ...geoJsonLayer,
        id: sourceId,
        name: layer.sourceGeoJsonLayerName ?? (legacySourceId
          ? layer.name.slice(0, -LEGACY_EDITABLE_GEOJSON_LAYER_SUFFIX.length)
          : geoJsonLayer.name),
        sourceName: layer.sourceGeoJsonSourceName ?? geoJsonLayer.sourceName,
      } : geoJsonLayer);
    }

    clearSelectedFeatureId();
    useEditorFeaturesStore.setState((state) => ({
      features: state.features.filter((feature) => getFeatureLayerId(feature) !== layer.id),
    }));
    deleteLayer(layer.id);
  }

  function handleRenameGeoJsonLayer(layer: DromapGeoJsonLayer) {
    openNameDialog({
      kind: "rename-geojson-layer",
      layer,
      initialName: layer.name,
    });
  }

  function handleDeleteGeoJsonLayer(layer: DromapGeoJsonLayer) {
    setDialog({ kind: "delete-geojson-layer", layer });
    setDialogName("");
    setDialogError(null);
  }

  function openGeoJsonLayerSettings(layerId: string) {
    setGeoJsonFeatureSelection(null);
    setPanelZIndex(bringFloatingPanelToFront());
    setFocusedGeoJsonLayer({ id: layerId });
    setIsOpen(true);
  }

  function applyGeoJsonFeatureSettings(layerId: string, featureId: string | number, patch: DromapGeoJsonFeatureSettingsPatch) {
    useEditorFeaturesStore.getState().commitFeaturesHistory({ includeParticipants: true });
    useEditorGeoJsonLayersStore.getState().updateGeoJsonFeatureSettings(layerId, featureId, patch);
  }

  function convertGeoJsonLayerToEditableObjects(sourceLayer: DromapGeoJsonLayer, featureId?: string | number) {
    const layer = useEditorGeoJsonLayersStore.getState().geoJsonLayers.find((item) => item.id === sourceLayer.id);
    if (!layer) return;
    const index = featureId === undefined ? -1 : layer.data.features.findIndex((feature) => feature.id === featureId);
    const referenceZoom = getCurrentEditorMapZoom();
    const convertedFeatures = featureId === undefined
      ? convertGeoJsonLayerToDromapFeatures(layer, layer.id, referenceZoom)
      : convertGeoJsonFeatureAtIndex(layer, layer.id, index, referenceZoom);

    if (convertedFeatures.length === 0) {
      openMessageDialog(
        "Conversion impossible",
        "Ce calque GeoJSON ne contient aucun élément compatible à ajouter comme objet DroMap éditable.",
      );
      return;
    }

    const featureStore = useEditorFeaturesStore.getState();
    featureStore.commitFeaturesHistory({ includeParticipants: true });
    const sourceSettings = getGeoJsonLayerSettings(layer);
    const drawingLayers = useEditorLayersStore.getState().layers;
    const existingLayer = drawingLayers.find((candidate) => candidate.sourceGeoJsonLayerId === layer.id);
    const legacyLayer = existingLayer ? undefined : drawingLayers.find((candidate) =>
      !candidate.sourceGeoJsonLayerId && getLegacyEditableGeoJsonSourceId(candidate, featureStore.features) === layer.id,
    );
    const destinationLayer = existingLayer ?? legacyLayer;
    const nextLayerId = destinationLayer?.id ?? createLayer(layer.name, { activate: false, geoJsonSource: sourceSettings });
    if (!destinationLayer) {
      setCreatedLayerNotice({ name: layer.name });
    } else if (legacyLayer || featureId === undefined || layer.data.features.length === 1) {
      useEditorLayersStore.setState((state) => ({
        layers: state.layers.map((candidate) => candidate.id === nextLayerId
          ? {
              ...candidate,
              name: legacyLayer ? layer.name : candidate.name,
              sourceGeoJsonLayerId: layer.id,
              sourceGeoJsonLayerName: layer.name,
              sourceGeoJsonSourceName: layer.sourceName ?? null,
              sourceGeoJsonLayerSettings: sourceSettings,
            }
          : candidate),
      }));
    }

    const editableFeatures = convertedFeatures.map((feature) => {
      const { lockOverride: _lockOverride, ...nextProperties } =
        feature.properties;

      return setFeatureLayerId({
        ...feature,
        properties: {
          ...nextProperties,
          locked: false,
          geometryLocked: false,
        },
      }, nextLayerId);
    });

    featureStore.addFeatures(editableFeatures);
    if (featureId === undefined) {
      removeGeoJsonLayer(layer.id);
      clearSelectedFeatureId();
    } else {
      useEditorGeoJsonLayersStore.getState().removeGeoJsonFeature(layer.id, index);
      const selection = useEditorSelectionStore.getState();
      if (editableFeatures.length === 1) selection.setSelectedFeatureId(editableFeatures[0].id);
      else selection.setSelectedFeatureIds(editableFeatures.map((feature) => feature.id));
    }
  }

  function handleConvertGeoJsonLayer(layer: DromapGeoJsonLayer, featureId?: string | number) {
    const target = featureId === undefined ? undefined : layer.data.features.find((feature) => feature.id === featureId);
    const targetFeatureCount = target ? getDromapFeatureCountForGeometry(target.geometry) : countDromapFeaturesForGeoJsonLayer(layer);

    if (targetFeatureCount >= GEOJSON_TO_DROMAP_HEAVY_FEATURE_THRESHOLD) {
      setDialog({ kind: "convert-geojson-layer", layer, targetFeatureCount, featureId });
      setDialogName("");
      setDialogError(null);
      return;
    }

    convertGeoJsonLayerToEditableObjects(layer, featureId);
  }

  function requestSavedLayersAccess() {
    requestRestriction({
      title: t("Bibliothèque personnelle de calques réservée"),
      description:
        t("Créez un compte pour enregistrer vos calques dans une bibliothèque personnelle et les réutiliser dans plusieurs projets. Le projet actuel sera conservé."),
    });
  }

  function handleSaveLayer(layer: DroMapLayer) {
    if (!capabilities.canSaveLayersToLibrary) {
      requestSavedLayersAccess();
      return;
    }
    const layerFeatures = features.filter(
      (feature) => getFeatureLayerId(feature) === layer.id,
    );

    if (layerFeatures.length === 0) {
      openMessageDialog(
        "Calque vide",
        "Ce calque ne contient aucun objet à enregistrer.",
      );
      return;
    }

    openNameDialog({ kind: "save-layer", layer, initialName: layer.name });
  }
  function handleSaveGeoJsonLayer(layer: DromapGeoJsonLayer) {
    if (!capabilities.canSaveLayersToLibrary) {
      requestSavedLayersAccess();
      return;
    }
    if (layer.data.features.length === 0) {
      openMessageDialog(
        "Calque GeoJSON vide",
        "Ce calque GeoJSON ne contient aucune donnée à enregistrer.",
      );
      return;
    }

    openNameDialog({ kind: "save-geojson-layer", layer, initialName: layer.name });
  }

  function handleApplySavedGeoJsonLayer(savedLayer: DromapSavedGeoJsonLayer) {
    const alreadyAppliedLayer = geoJsonLayers.find(
      (layer) => layer.sourceSavedLayerId === savedLayer.id,
    );

    if (alreadyAppliedLayer) {
      openMessageDialog(
        "Calque GeoJSON déjà ajouté",
        `Le calque GeoJSON “${savedLayer.name}” est déjà présent dans la carte actuelle sous le nom “${alreadyAppliedLayer.name}”. Supprime-le d’abord de la carte si tu veux le réappliquer.`,
      );
      return;
    }

    addGeoJsonLayer(
      remapSavedGeoJsonLayerToMap(savedLayer, geoJsonLayers.length),
    );
  }

  function handleRenameSavedGeoJsonLayer(savedLayer: DromapSavedGeoJsonLayer) {
    openNameDialog({
      kind: "rename-saved-geojson-layer",
      savedLayer,
      initialName: savedLayer.name,
    });
  }

  function handleDeleteSavedGeoJsonLayer(savedLayer: DromapSavedGeoJsonLayer) {
    setDialog({ kind: "delete-saved-geojson-layer", savedLayer });
    setDialogName("");
    setDialogError(null);
  }

  function handleApplySavedLayer(savedLayer: DroMapSavedLayer) {
    const alreadyAppliedLayer = layers.find(
      (layer) => layer.sourceSavedLayerId === savedLayer.id,
    );

    if (alreadyAppliedLayer) {
      openMessageDialog(
        "Calque déjà ajouté",
        `Le calque “${savedLayer.name}” est déjà présent dans la carte actuelle sous le nom “${alreadyAppliedLayer.name}”. Supprime-le d’abord de la carte si tu veux le réappliquer.`,
      );
      return;
    }

    const nextLayerId = createLayer(savedLayer.name);

    useEditorLayersStore.setState((state) => ({
      layers: state.layers.map((layer) =>
        layer.id === nextLayerId
          ? {
              ...layer,
              sourceSavedLayerId: savedLayer.id,
              updatedAt: new Date().toISOString(),
            }
          : layer,
      ),
    }));

    const remapped = remapSavedLayerFeatures(savedLayer, nextLayerId);

    replaceFeatures([...features, ...remapped.features]);

    if (savedLayer.legend) {
      const hiddenFeatureIds = (savedLayer.legend.hiddenFeatureIds ?? [])
        .map((featureId) => remapped.idMap.get(featureId))
        .filter((featureId): featureId is string => typeof featureId === "string");
      const featureOrder = (savedLayer.legend.featureOrder ?? [])
        .map((featureId) => remapped.idMap.get(featureId))
        .filter((featureId): featureId is string => typeof featureId === "string");

      useEditorExportStore.setState((state) => ({
        hiddenLegendFeatureIds: [
          ...state.hiddenLegendFeatureIds,
          ...hiddenFeatureIds,
        ],
        legendFeatureOrder: [...state.legendFeatureOrder, ...featureOrder],
        legendGroupOrder: Array.from(
          new Set([
            ...state.legendGroupOrder,
            ...(savedLayer.legend?.groupOrder ?? []),
          ]),
        ),
        legendSectionOrder: Array.from(
          new Set([
            ...state.legendSectionOrder,
            ...(savedLayer.legend?.sectionOrder ?? []),
          ]),
        ),
        legendGroupLabels: {
          ...state.legendGroupLabels,
          ...(savedLayer.legend?.groupLabels ?? {}),
        },
        legendGroupSections: {
          ...state.legendGroupSections,
          ...(savedLayer.legend?.groupSections ?? {}),
        },
      }));
    }
  }

  function handleRenameSavedLayer(savedLayer: DroMapSavedLayer) {
    openNameDialog({
      kind: "rename-saved-layer",
      savedLayer,
      initialName: savedLayer.name,
    });
  }

  function handleDeleteSavedLayer(savedLayer: DroMapSavedLayer) {
    setDialog({ kind: "delete-saved-layer", savedLayer });
    setDialogName("");
    setDialogError(null);
  }

  function confirmDialog() {
    if (!dialog) {
      return;
    }

    if (dialog.kind === "message") {
      closeDialog();
      return;
    }

    if (dialog.kind === "create-layer") {
      const name = requireDialogName();
      if (!name) {
        return;
      }

      createLayer(name);
      closeDialog();
      return;
    }

    if (dialog.kind === "rename-layer") {
      const name = requireDialogName();
      if (!name) {
        return;
      }

      renameLayer(dialog.layer.id, name);
      closeDialog();
      return;
    }

    if (dialog.kind === "rename-geojson-layer") {
      const name = requireDialogName();
      if (!name) {
        return;
      }

      renameGeoJsonLayer(dialog.layer.id, name);
      closeDialog();
      return;
    }

    if (dialog.kind === "save-layer") {
      if (!capabilities.canSaveLayersToLibrary) {
        closeDialog();
        requestSavedLayersAccess();
        return;
      }

      const name = requireDialogName();
      if (!name) {
        return;
      }

      const layerFeatures = features.filter(
        (feature) => getFeatureLayerId(feature) === dialog.layer.id,
      );

      if (layerFeatures.length === 0) {
        setDialogError("Ce calque ne contient plus aucun objet à enregistrer.");
        return;
      }

      const savedLayer = createDromapSavedLayer({
        name,
        features: layerFeatures,
        legend: createSavedLayerLegendConfig(layerFeatures.map((feature) => feature.id)),
      });

      saveLayerToLibrary(savedLayer);
      closeDialog();
      return;
    }

    if (dialog.kind === "save-geojson-layer") {
      if (!capabilities.canSaveLayersToLibrary) {
        closeDialog();
        requestSavedLayersAccess();
        return;
      }

      const name = requireDialogName();
      if (!name) {
        return;
      }

      const savedLayer = createDromapSavedGeoJsonLayer({
        name,
        layer: dialog.layer,
      });

      saveGeoJsonLayerToLibrary(savedLayer);
      closeDialog();
      return;
    }

    if (dialog.kind === "rename-saved-layer") {
      const name = requireDialogName();
      if (!name) {
        return;
      }

      renameSavedLayer(dialog.savedLayer.id, name);
      closeDialog();
      return;
    }

    if (dialog.kind === "rename-saved-geojson-layer") {
      const name = requireDialogName();
      if (!name) {
        return;
      }

      renameSavedGeoJsonLayer(dialog.savedLayer.id, name);
      closeDialog();
      return;
    }

    if (dialog.kind === "delete-layer") {
      clearSelectedFeatureId();
      replaceFeatures(
        features.filter((feature) => getFeatureLayerId(feature) !== dialog.layer.id),
      );
      deleteLayer(dialog.layer.id);
      closeDialog();
      return;
    }

    if (dialog.kind === "convert-layer-to-geojson") {
      closeDialog();
      convertEditableLayerToGeoJson(dialog.layer);
      return;
    }

    if (dialog.kind === "delete-geojson-layer") {
      removeGeoJsonLayer(dialog.layer.id);
      closeDialog();
      return;
    }

    if (dialog.kind === "convert-geojson-layer") {
      closeDialog();
      convertGeoJsonLayerToEditableObjects(dialog.layer, dialog.featureId);
      return;
    }

    if (dialog.kind === "delete-saved-layer") {
      deleteSavedLayer(dialog.savedLayer.id);
      closeDialog();
      return;
    }

    if (dialog.kind === "delete-saved-geojson-layer") {
      deleteSavedGeoJsonLayer(dialog.savedLayer.id);
      closeDialog();
    }
  }

  function getDialogTitle() {
    if (!dialog) {
      return "";
    }

    switch (dialog.kind) {
      case "create-layer":
        return "Créer un calque";
      case "rename-layer":
        return "Renommer le calque";
      case "save-layer":
        return "Enregistrer le calque";
      case "rename-geojson-layer":
        return "Renommer le calque GeoJSON";
      case "save-geojson-layer":
        return "Enregistrer le calque GeoJSON";
      case "rename-saved-layer":
        return "Renommer le calque enregistré";
      case "rename-saved-geojson-layer":
        return "Renommer le calque GeoJSON enregistré";
      case "delete-layer":
        return "Supprimer le calque de la carte";
      case "convert-layer-to-geojson":
        return "Re-transformer en calque GeoJSON léger";
      case "delete-geojson-layer":
        return "Supprimer le calque GeoJSON";
      case "convert-geojson-layer":
        return "Ajouter comme objets éditables";
      case "delete-saved-layer":
        return "Supprimer le calque enregistré";
      case "delete-saved-geojson-layer":
        return "Supprimer le calque GeoJSON enregistré";
      case "message":
        return dialog.title;
    }
  }

  function getDialogDescription() {
    if (!dialog) {
      return "";
    }

    switch (dialog.kind) {
      case "create-layer":
        return "Les prochains objets seront dessinés sur ce nouveau calque.";
      case "rename-layer":
        return "Ce nom concerne seulement le calque présent dans la carte actuelle.";
      case "save-layer":
        return "Le calque sera ajouté à ta bibliothèque personnelle avec ses objets, styles, étiquettes et réglages de légende.";
      case "rename-geojson-layer":
        return "Ce nom concerne le calque GeoJSON léger importé dans la carte actuelle.";
      case "save-geojson-layer":
        return "Le calque GeoJSON sera ajouté à ta bibliothèque personnelle avec ses données et son style global.";
      case "rename-saved-layer":
        return "Le calque sera renommé dans ta bibliothèque. Les calques déjà appliqués dans une carte ne seront pas modifiés.";
      case "rename-saved-geojson-layer":
        return "Le calque GeoJSON sera renommé dans ta bibliothèque. Les calques déjà appliqués dans une carte ne seront pas modifiés.";
      case "delete-layer": {
        const count = dialog.featureCount;
        return t("{0} objet{1} seront supprimé{1} de cette carte. La bibliothèque de calques enregistrés ne sera pas modifiée.", count, count > 1 ? "s" : "");
      }
      case "convert-layer-to-geojson": {
        const count = dialog.featureCount;
        const objects = count > 1 ? "objets DroMap" : "objet DroMap";
        const sourceName = geoJsonLayers.find((layer) => layer.id === dialog.layer.sourceGeoJsonLayerId)?.name
          ?? dialog.layer.sourceGeoJsonLayerSettings?.name ?? dialog.layer.sourceGeoJsonLayerName;
        return sourceName
          ? t("Retour vers le calque GeoJSON « {0} » pour {1} {2}. Les modifications seront conservées.", sourceName, count.toLocaleString(locale), t(objects))
          : t("Conversion de {0} {1} en GeoJSON. Les modifications seront conservées.", count.toLocaleString(locale), t(objects));
      }
      case "delete-geojson-layer":
        return t("Le calque “{0}” sera retiré de cette carte. Le fichier GeoJSON source ne sera pas modifié.", dialog.layer.name);
      case "convert-geojson-layer":
        return t("{0} sera converti en {1} objets DroMap éditables. Cette conversion risque de ralentir la carte, la légende et les exports.", t(dialog.featureId === undefined ? "Ce calque" : "Cet élément"), dialog.targetFeatureCount.toLocaleString(locale));
      case "delete-saved-layer":
        return "Les cartes déjà créées ne seront pas modifiées.";
      case "delete-saved-geojson-layer":
        return "Les cartes déjà créées ne seront pas modifiées.";
      case "message":
        return dialog.message;
    }
  }

  function renderDialog() {
    if (!dialog) {
      return null;
    }

    const isNameDialog =
      dialog.kind === "create-layer" ||
      dialog.kind === "rename-layer" ||
      dialog.kind === "rename-geojson-layer" ||
      dialog.kind === "save-layer" ||
      dialog.kind === "save-geojson-layer" ||
      dialog.kind === "rename-saved-layer" ||
      dialog.kind === "rename-saved-geojson-layer";
    const isDestructive =
      dialog.kind === "delete-layer" ||
      dialog.kind === "delete-geojson-layer" ||
      dialog.kind === "delete-saved-layer" ||
      dialog.kind === "delete-saved-geojson-layer";
    const isLayerToGeoJsonConversion = dialog.kind === "convert-layer-to-geojson";
    const isHeavyConversion = dialog.kind === "convert-geojson-layer";
    const isMessage = dialog.kind === "message";

    if (typeof document === "undefined") {
      return null;
    }

    return createPortal(
      <div
        className="fixed inset-0 flex items-center justify-center bg-slate-950/25 p-4 backdrop-blur-[1px]"
        style={{ zIndex: dialogZIndex }}
        onMouseDown={() => setDialogZIndex(bringFloatingPanelToFront())}
      >
        <div className="dromap-dialog-surface w-full max-w-sm border border-slate-200 bg-white p-4 text-sm">
          <div className="text-base font-semibold text-slate-950">{t(getDialogTitle())}</div>
          <p className="mt-1 text-xs leading-relaxed text-slate-500">
            {t(getDialogDescription())}
          </p>

          {isNameDialog ? (
            <label className="mt-4 block text-xs font-medium text-slate-700">
              {t("Nom")}
              <input
                autoFocus
                value={dialogName}
                onChange={(event) => {
                  setDialogName(event.target.value);
                  setDialogError(null);
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    confirmDialog();
                  }
                  if (event.key === "Escape") {
                    event.preventDefault();
                    closeDialog();
                  }
                }}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 outline-none transition focus:border-teal-400 focus:ring-2 focus:ring-teal-100"
              />
            </label>
          ) : null}

          {dialogError ? (
            <div className="mt-3 rounded-lg border border-red-100 bg-red-50 px-3 py-2 text-xs text-red-700">
              {dialogError}
            </div>
          ) : null}

          <div className="mt-4 flex justify-end gap-2">
            {!isMessage ? (
              <button
                type="button"
                onClick={closeDialog}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                {t("Annuler")}
              </button>
            ) : null}
            <button
              type="button"
              onClick={confirmDialog}
              className={[
                "rounded-lg px-3 py-2 text-xs font-semibold text-white transition",
                isDestructive
                  ? "bg-red-600 hover:bg-red-500"
                  : isHeavyConversion
                    ? "bg-amber-600 hover:bg-amber-500"
                    : isLayerToGeoJsonConversion
                      ? "bg-sky-600 hover:bg-sky-500"
                      : "bg-slate-950 hover:bg-slate-700",
              ].join(" ")}
            >
              {isMessage
                ? "OK"
                : isDestructive
                  ? t("Supprimer")
                  : isHeavyConversion
                    ? t("Ajouter quand même")
                    : isLayerToGeoJsonConversion
                      ? t("Re-transformer")
                      : t("Valider")}
            </button>
          </div>
        </div>
      </div>,
      document.body,
    );
  }

  const requestedGeoJsonLayer = geoJsonLayers.find((layer) => layer.id === geoJsonEditRequest?.layerId);
  const requestedFeatureId = geoJsonEditRequest?.featureId;
  const requestedGeoJsonFeature = requestedGeoJsonLayer?.data.features.find((feature) => feature.id === requestedFeatureId);
  const chooseGeoJsonAction = geoJsonEditRequest?.step === "choose";
  const geoJsonSettingsDialog = geoJsonEditRequest && requestedGeoJsonLayer && requestedGeoJsonFeature && requestedFeatureId !== undefined ? (
    <DromapDialog
      key={geoJsonEditRequest.step}
      open
      title={chooseGeoJsonAction ? t("Que souhaitez-vous modifier ?") : t("Cet élément fait partie du calque GeoJSON « {0} ».", requestedGeoJsonLayer.name)}
      showCloseButton={false}
      description={chooseGeoJsonAction ? t("Calque « {0} »", requestedGeoJsonLayer.name) : t("Souhaitez-vous le modifier ?")}
      scrollable={chooseGeoJsonAction}
      onClose={() => setGeoJsonEditRequest(null)}
      footer={
        <>
          <button type="button" onClick={() => setGeoJsonEditRequest(null)} className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-100">
            {t("Annuler")}
          </button>
          {!chooseGeoJsonAction ? (
            <button
              type="button"
              autoFocus
              className="rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 motion-safe:transition-transform motion-safe:hover:scale-[1.02]"
              onClick={() => setGeoJsonEditRequest({ ...geoJsonEditRequest, step: "choose" })}
            >
              {t("Modifier")}
            </button>
          ) : null}
        </>
      }
    >
      {chooseGeoJsonAction ? (
        <div className="grid gap-2">
          {[
            {
              label: "Modifier cet élément GeoJSON",
              description: t("Changez son nom ou son apparence dans le calque actuel."),
              run: () => {
                setGeoJsonFeatureSelection({ layerId: requestedGeoJsonLayer.id, featureId: requestedFeatureId });
                setIsOpen(false);
                setPanelZIndex(bringFloatingPanelToFront());
              },
            },
            {
              label: "Modifier tout le calque GeoJSON",
              description: t("Ouvrez les réglages pour changer l’apparence de tous les éléments ensemble."),
              run: () => openGeoJsonLayerSettings(requestedGeoJsonLayer.id),
            },
            {
              label: "Transformer cet élément en objet DroMap",
              description: t("Déplacez cet élément vers un calque DroMap pour le modifier avec les outils de dessin."),
              run: () => {
                setGeoJsonFeatureSelection(null);
                handleConvertGeoJsonLayer(requestedGeoJsonLayer, requestedFeatureId);
              },
            },
            {
              label: "Transformer tout le calque en objets DroMap",
              description: t("Convertissez tous les éléments du calque pour pouvoir les modifier séparément avec les outils de dessin."),
              run: () => {
                setGeoJsonFeatureSelection(null);
                handleConvertGeoJsonLayer(requestedGeoJsonLayer);
              },
            },
          ].map(({ label, description, run }, index) => (
            <button
              key={label}
              type="button"
              autoFocus={index === 0}
              onClick={() => {
                setGeoJsonEditRequest(null);
                run();
              }}
              className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-left hover:bg-teal-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 motion-safe:transition-transform motion-safe:hover:scale-[1.01]"
            >
              <span className="block text-sm font-semibold text-slate-950">{label}</span>
              <span className="mt-1 block text-xs leading-relaxed text-slate-600">{description}</span>
            </button>
          ))}
        </div>
      ) : null}
    </DromapDialog>
  ) : null;

  const editedLayer = geoJsonLayers.find((layer) => layer.id === geoJsonFeatureSelection?.layerId);
  const editedFeatureId = geoJsonFeatureSelection?.featureId;
  const editedFeature = editedLayer?.data.features.find((feature) => feature.id === editedFeatureId);
  const featureSettings = editedLayer && editedFeature && editedFeatureId !== undefined ? (
    <GeoJsonFeatureSettings
      key={`${editedLayer.id}:${editedFeatureId}`}
      layer={editedLayer}
      feature={editedFeature}
      zIndex={panelZIndex}
      onClose={() => setGeoJsonFeatureSelection(null)}
      onApply={(patch) => applyGeoJsonFeatureSettings(editedLayer.id, editedFeatureId, patch)}
      onResizeLayer={size => {
        useEditorFeaturesStore.getState().commitFeaturesHistory({ includeParticipants: true });
        updateGeoJsonLayerStyle(editedLayer.id, { markerSize: size });
      }}
      onOpenLayer={() => openGeoJsonLayerSettings(editedLayer.id)}
      onConvertFeature={() => {
        setGeoJsonFeatureSelection(null);
        handleConvertGeoJsonLayer(editedLayer, editedFeatureId);
      }}
      onConvertLayer={() => {
        setGeoJsonFeatureSelection(null);
        handleConvertGeoJsonLayer(editedLayer);
      }}
    />
  ) : null;

  const layerCreationNotice = !createdLayerNotice ? null : createPortal(
    <div role="status" className="sr-only">
      {t("Nouveau calque créé. Calque DroMap « {0} ».", createdLayerNotice.name)}
    </div>,
    document.body,
  );

  if (!isOpen && !embedded) {
    return (
      <>
        {geoJsonSettingsDialog}
        {featureSettings}
        {renderDialog()}
        {layerCreationNotice}
        <MapDockButton
          data-dromap-layers-trigger="true"
          aria-label={t("Calque")}
          aria-description={activeLayerName}
          aria-expanded={false}
          label={t("Calque")}
          framedDetails
          revealDetails={Boolean(createdLayerNotice)}
          onClick={() => {
            setGeoJsonFeatureSelection(null);
            setFocusedGeoJsonLayer(null);
            setPanelZIndex(bringFloatingPanelToFront());
            setIsOpen(true);
          }}
          className={`absolute right-4 top-[4.25rem] z-[1000] origin-right motion-safe:transition-[scale] ${createdLayerNotice
            ? "border-teal-500 bg-teal-50! text-teal-950 ring-2 ring-teal-200 motion-safe:scale-105"
            : "border-teal-200 text-teal-800 motion-safe:hover:scale-[1.025]"}`}
          icon={
            <span className="grid size-7 place-items-center rounded-lg bg-teal-600 text-white">
              <svg
                aria-hidden="true"
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.9"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="m12 3 8 4.5-8 4.5-8-4.5L12 3Z" />
                <path d="m4 12 8 4.5 8-4.5" />
                <path d="m4 16.5 8 4.5 8-4.5" />
              </svg>
            </span>
          }
        >
          {createdLayerNotice ? t("Nouveau calque créé") : activeLayerName}
        </MapDockButton>
      </>
    );
  }

  return (
    <>
      <aside
        data-dromap-layers-panel={embedded ? "embedded" : "floating"}
        data-dromap-ignore-shortcuts="true"
        data-dromap-tour="inspector-content"
        className={
          embedded
            ? "relative flex h-full min-h-0 w-full flex-col overflow-hidden bg-white text-sm"
            : "dromap-window absolute right-4 top-[4.25rem] flex max-h-[min(72dvh,calc(100%-5.25rem))] w-[25rem] max-w-[calc(100%-2rem)] flex-col overflow-hidden border border-black/10 bg-white/95 text-sm backdrop-blur"
        }
        style={{ zIndex: embedded ? 1 : panelZIndex }}
        onMouseDown={() => setPanelZIndex(bringFloatingPanelToFront())}
        onFocusCapture={() => setPanelZIndex(bringFloatingPanelToFront())}
      >
        <header className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-200 px-4 py-3">
          <div>
            <div className="font-semibold text-slate-950">{t("Calques")}</div>
            <div className="mt-0.5 text-xs text-slate-500">
              {layers.length} calque{layers.length > 1 ? "s" : ""} {t("dessin ·")} {visibleLayerCount} visible{visibleLayerCount > 1 ? "s" : ""}
              {geoJsonLayers.length > 0
                ? ` · ${geoJsonLayers.length} GeoJSON (${visibleGeoJsonLayerCount} visible${visibleGeoJsonLayerCount > 1 ? "s" : ""})`
                : ""}
            </div>
            {createdLayerNotice ? <p className="mt-1 text-xs font-semibold text-teal-700">{t("Nouveau calque créé ·")} {createdLayerNotice.name}</p> : null}
          </div>

          {!embedded ? (
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="rounded-lg px-2 py-1 text-xs text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
            >
              {t("Fermer")}
            </button>
          ) : null}
        </header>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
          <section className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
            <div className="mb-2 flex items-center justify-between gap-2">
              <div>
                <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  {t("Carte actuelle")}
                </div>
                <div className="mt-0.5 text-xs text-slate-500">
                  {t("Les nouveaux objets sont dessinés sur le calque actif.")}
                </div>
              </div>

              <button
                type="button"
                onClick={handleCreateLayer}
                className="rounded-lg bg-slate-950 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-slate-700"
              >
                {t("+ Calque")}
              </button>
            </div>

            {sortedLayers.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50 px-3 py-4 text-center text-xs leading-relaxed text-slate-500">
                {t("Aucun calque dessin dans la carte. Les prochains objets seront dessinés directement sur la carte. Tu peux recréer un calque avec “+ Calque”.")}
              </div>
            ) : null}

            <div className="space-y-2">
              {sortedLayers.map((layer, index) => {
                const isActive = layer.id === activeLayerId;
                const featureCountLabel = getLayerPreviewLabel(layer, features);

                return (
                  <article
                    key={layer.id}
                    className={[
                      "rounded-xl border p-3 transition",
                      isActive
                        ? "border-teal-300 bg-teal-50/70"
                        : "border-slate-200 bg-slate-50/70",
                    ].join(" ")}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setActiveLayerId(layer.id)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <div className="flex items-center gap-2">
                          <span className="truncate font-semibold text-slate-950">
                            {displayLayerName(layer)}
                          </span>
                          {isActive ? (
                            <span className="rounded-full bg-teal-100 px-2 py-0.5 text-[10px] font-semibold text-teal-700">
                              actif
                            </span>
                          ) : null}
                          {layer.sourceSavedLayerId ? (
                            <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                              base
                            </span>
                          ) : null}
                        </div>
                        <div className="mt-0.5 text-xs text-slate-500">
                          {featureCountLabel} {t("· opacité")} {formatOpacity(layer.opacity)}
                          {layer.locked ? t("· verrouillé") : ""}
                          {!layer.visible ? t("· masqué") : ""}
                        </div>
                      </button>

                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => moveLayer(layer.id, "up")}
                          disabled={index === 0}
                          title={t("Monter le calque")}
                          className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:text-slate-300"
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          onClick={() => moveLayer(layer.id, "down")}
                          disabled={index === sortedLayers.length - 1}
                          title={t("Descendre le calque")}
                          className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:text-slate-300"
                        >
                          ↓
                        </button>
                      </div>
                    </div>

                    <div className="mt-3 grid grid-cols-4 gap-1.5">
                      <button
                        type="button"
                        onClick={() => toggleLayerVisibility(layer.id)}
                        className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                      >
                        {layer.visible ? t("Masquer") : t("Afficher")}
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleLayerLocked(layer.id)}
                        className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                      >
                        {layer.locked ? t("Déverr.") : t("Verrou.")}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRenameLayer(layer)}
                        className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                      >
                        {t("Renommer")}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSaveLayer(layer)}
                        className="rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1.5 text-xs font-medium text-emerald-800 hover:bg-emerald-100"
                      >
                        {capabilities.canSaveLayersToLibrary ? t("Enregistrer") : t("🔒 Enregistrer")}
                      </button>
                    </div>

                    {canConvertDromapLayerBackToGeoJson(layer, features) ? (
                      <button
                        type="button"
                        onClick={() => handleConvertLayerToGeoJson(layer)}
                        className="mt-2 w-full rounded-lg border border-sky-200 bg-sky-50 px-2 py-1.5 text-xs font-semibold text-sky-900 hover:bg-sky-100"
                      >
                        {t("Re-transformer en calque GeoJSON léger")}
                      </button>
                    ) : null}

                    <label className="mt-3 block text-xs text-slate-600">
                      {t("Opacité globale :")} {formatOpacity(getSliderDraftValue(`layer-opacity:${layer.id}`, layer.opacity))}
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={Math.round(getSliderDraftValue(`layer-opacity:${layer.id}`, layer.opacity) * 100)}
                        onChange={(event) => {
                          const value = Number(event.target.value) / 100;
                          scheduleSliderCommit(`layer-opacity:${layer.id}`, value, (nextValue) =>
                            setLayerOpacity(layer.id, nextValue),
                          );
                        }}
                        onPointerUp={() => flushSliderCommit(`layer-opacity:${layer.id}`)}
                        onKeyUp={() => flushSliderCommit(`layer-opacity:${layer.id}`)}
                        className="mt-1 w-full"
                      />
                    </label>

                    <button
                      type="button"
                      onClick={() => handleDeleteLayer(layer)}
                      className="mt-2 w-full rounded-lg border border-red-100 bg-white px-2 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50"
                    >
                      {t("Supprimer de la carte")}
                    </button>
                  </article>
                );
              })}
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
            <div className="mb-2">
              <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                {t("Calques GeoJSON légers")}
              </div>
              <div className="mt-0.5 text-xs leading-relaxed text-slate-500">
                {t("Les imports GeoJSON lourds restent groupés en calques légers : ils sont affichables, masquables, stylables et beaucoup moins coûteux que des centaines d’objets DroMap.")}
              </div>
            </div>

            {sortedGeoJsonLayers.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50 px-3 py-4 text-center text-xs text-slate-500">
                {t("Aucun calque GeoJSON importé pour l’instant.")}
              </div>
            ) : (
              <div className="space-y-2">
                {sortedGeoJsonLayers.map((layer, index) => (
                  <article
                    key={layer.id}
                    ref={focusedGeoJsonLayer?.id === layer.id ? focusedGeoJsonCardRef : undefined}
                    tabIndex={focusedGeoJsonLayer?.id === layer.id ? -1 : undefined}
                    className="scroll-mt-3 rounded-xl border border-sky-100 bg-sky-50/70 p-3 focus:outline-2 focus:outline-offset-[-2px] focus:outline-teal-600"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="truncate font-semibold text-slate-950">
                            {layer.catalogDatasetId && layer.name === layer.sourceName ? t(layer.name) : layer.name}
                          </span>
                          <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-semibold text-sky-700">
                            {t("GeoJSON")}
                          </span>
                        </div>
                        <div className="mt-0.5 text-xs text-slate-500">
                          {t("{0} entité{1} · {2} coordonnée{3}",
                            layer.featureCount, layer.featureCount > 1 ? "s" : "",
                            layer.coordinateCount.toLocaleString(), layer.coordinateCount > 1 ? "s" : "")} {t("· précision")} {t(getGeoJsonPrecisionModeLabel(layer.precisionMode))} {t("· opacité")} {formatOpacity(layer.opacity)}
                          {layer.locked ? t("· verrouillé") : ""}
                          {!layer.visible ? t("· masqué") : ""}
                        </div>
                        {layer.sourceLabel || layer.sourceLicense ? (
                          <div className="mt-1 text-[11px] leading-relaxed text-sky-800">
                            {layer.sourceLabel ? (
                              <>
                                {t("Source :")} {layer.sourceUrl ? (
                                  <a
                                    href={layer.sourceUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="font-semibold underline decoration-sky-300 underline-offset-2 hover:text-sky-950"
                                  >
                                    {layer.sourceLabel}
                                  </a>
                                ) : (
                                  <span className="font-semibold">
                                    {layer.sourceLabel}
                                  </span>
                                )}
                              </>
                            ) : null}
                            {layer.sourceLabel && layer.sourceLicense ? " · " : ""}
                            {layer.sourceLicense ? t(layer.sourceLicense) : null}
                            {layer.sourceVersion ? ` · ${t(layer.sourceVersion)}` : ""}
                          </div>
                        ) : null}
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => moveGeoJsonLayer(layer.id, "up")}
                          disabled={index === 0}
                          title={t("Monter le calque GeoJSON")}
                          className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:text-slate-300"
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          onClick={() => moveGeoJsonLayer(layer.id, "down")}
                          disabled={index === sortedGeoJsonLayers.length - 1}
                          title={t("Descendre le calque GeoJSON")}
                          className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:text-slate-300"
                        >
                          ↓
                        </button>
                      </div>
                    </div>

                    <div className="mt-3 grid grid-cols-4 gap-1.5">
                      <button
                        type="button"
                        onClick={() => toggleGeoJsonLayerVisibility(layer.id)}
                        className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                      >
                        {layer.visible ? t("Masquer") : t("Afficher")}
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleGeoJsonLayerLocked(layer.id)}
                        className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                      >
                        {layer.locked ? t("Déverr.") : t("Verrou.")}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRenameGeoJsonLayer(layer)}
                        className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                      >
                        {t("Renommer")}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSaveGeoJsonLayer(layer)}
                        className="rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1.5 text-xs font-medium text-emerald-800 hover:bg-emerald-100"
                      >
                        {capabilities.canSaveLayersToLibrary ? t("Enreg.") : t("🔒 Enreg.")}
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleConvertGeoJsonLayer(layer)}
                      className="mt-2 flex w-full flex-col items-center justify-center rounded-lg border border-amber-200 bg-amber-50 px-2 py-2 text-center text-xs font-semibold leading-tight text-amber-900 hover:bg-amber-100"
                    >
                      <span>{t("Transformer en objets DroMap")}</span>
                      <span className="mt-0.5 text-[10px] font-medium text-amber-700">
                        {t("éditables individuellement")}
                      </span>
                    </button>

                    <label className="mt-3 block text-xs font-medium text-slate-700">
                      {t("Précision du rendu")}
                      <select
                        value={layer.precisionMode}
                        onChange={(event) =>
                          setGeoJsonLayerPrecisionMode(
                            layer.id,
                            event.target.value as DromapGeoJsonPrecisionMode,
                          )
                        }
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5"
                      >
                        {GEOJSON_PRECISION_OPTIONS.map((option) => (
                          <option key={option.value} value={option.value}>
                            {t(option.label)}
                          </option>
                        ))}
                      </select>
                      <span className="mt-1 block text-[11px] leading-relaxed text-slate-500">
                        {t(
                          GEOJSON_PRECISION_OPTIONS.find(
                            (option) => option.value === layer.precisionMode,
                          )?.description ?? "",
                        )}
                      </span>
                    </label>

                    <label className="mt-3 block text-xs text-slate-600">
                      {t("Opacité globale :")} {formatOpacity(getSliderDraftValue(`geojson-opacity:${layer.id}`, layer.opacity))}
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={Math.round(getSliderDraftValue(`geojson-opacity:${layer.id}`, layer.opacity) * 100)}
                        onChange={(event) => {
                          const value = Number(event.target.value) / 100;
                          scheduleSliderCommit(`geojson-opacity:${layer.id}`, value, (nextValue) =>
                            setGeoJsonLayerOpacity(layer.id, nextValue),
                          );
                        }}
                        onPointerUp={() => flushSliderCommit(`geojson-opacity:${layer.id}`)}
                        onKeyUp={() => flushSliderCommit(`geojson-opacity:${layer.id}`)}
                        className="mt-1 w-full"
                      />
                    </label>

                    <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                      <div className="space-y-1 text-slate-700">
                        <span className="block">{t("Trait / points")}</span>
                        <ColorPicker
                          value={layer.style.strokeColor}
                          onChange={(strokeColor) =>
                            updateGeoJsonLayerStyle(layer.id, { strokeColor })
                          }
                          ariaLabel="Couleur du trait et des points GeoJSON"
                          className="w-full"
                        />
                      </div>
                      <div className="space-y-1 text-slate-700">
                        <span className="block">{t("Fond zones")}</span>
                        <ColorPicker
                          value={layer.style.fillColor}
                          onChange={(fillColor) =>
                            updateGeoJsonLayerStyle(layer.id, { fillColor })
                          }
                          ariaLabel="Couleur du fond des zones GeoJSON"
                          className="w-full"
                        />
                      </div>
                      <label className="space-y-1 text-slate-700">
                        <span>{t("Épaisseur")}</span>
                        <input
                          type="number"
                          min={1}
                          max={24}
                          value={layer.style.strokeWeight}
                          onChange={(event) =>
                            updateGeoJsonLayerStyle(layer.id, {
                              strokeWeight: Math.max(1, Math.min(24, Number(event.target.value) || 1)),
                            })
                          }
                          className="w-full rounded border border-slate-300 bg-white px-2 py-1.5"
                        />
                      </label>
                      <GeoJsonPointSize
                        size={getSliderDraftValue(`geojson-size:${layer.id}`, layer.style.markerSize)}
                        onChange={size => setSliderDrafts(current => ({ ...current, [`geojson-size:${layer.id}`]: size }))}
                        onCommit={size => {
                          setSliderDrafts(current => {
                            const next = { ...current };
                            delete next[`geojson-size:${layer.id}`];
                            return next;
                          });
                          useEditorFeaturesStore.getState().commitFeaturesHistory({ includeParticipants: true });
                          updateGeoJsonLayerStyle(layer.id, { markerSize: size });
                        }}
                      />
                      <label className="space-y-1 text-slate-700">
                        <span>{t("Opacité trait :")} {Math.round(getSliderDraftValue(`geojson-stroke-opacity:${layer.id}`, layer.style.strokeOpacity) * 100)}%</span>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={Math.round(getSliderDraftValue(`geojson-stroke-opacity:${layer.id}`, layer.style.strokeOpacity) * 100)}
                          onChange={(event) => {
                            const value = Number(event.target.value) / 100;
                            scheduleSliderCommit(`geojson-stroke-opacity:${layer.id}`, value, (nextValue) =>
                              updateGeoJsonLayerStyle(layer.id, { strokeOpacity: nextValue }),
                            );
                          }}
                          onPointerUp={() => flushSliderCommit(`geojson-stroke-opacity:${layer.id}`)}
                          onKeyUp={() => flushSliderCommit(`geojson-stroke-opacity:${layer.id}`)}
                          className="w-full"
                        />
                      </label>
                      <label className="space-y-1 text-slate-700">
                        <span>{t("Opacité fond :")} {Math.round(getSliderDraftValue(`geojson-fill-opacity:${layer.id}`, layer.style.fillOpacity) * 100)}%</span>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={Math.round(getSliderDraftValue(`geojson-fill-opacity:${layer.id}`, layer.style.fillOpacity) * 100)}
                          onChange={(event) => {
                            const value = Number(event.target.value) / 100;
                            scheduleSliderCommit(`geojson-fill-opacity:${layer.id}`, value, (nextValue) =>
                              updateGeoJsonLayerStyle(layer.id, { fillOpacity: nextValue }),
                            );
                          }}
                          onPointerUp={() => flushSliderCommit(`geojson-fill-opacity:${layer.id}`)}
                          onKeyUp={() => flushSliderCommit(`geojson-fill-opacity:${layer.id}`)}
                          className="w-full"
                        />
                      </label>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleDeleteGeoJsonLayer(layer)}
                      className="mt-2 w-full rounded-lg border border-red-100 bg-white px-2 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50"
                    >
                      {t("Supprimer de la carte")}
                    </button>
                  </article>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-teal-200 bg-teal-50 p-3 shadow-sm">
            <button
              type="button"
              onClick={() => {
                if (!capabilities.canSaveLayersToLibrary) {
                  requestSavedLayersAccess();
                  return;
                }

                setPanelZIndex(bringFloatingPanelToFront());
                setIsSavedLayersLibraryOpen(true);
              }}
              className="group flex w-full items-center justify-between gap-3 rounded-xl border border-teal-200 bg-white px-3 py-3 text-left shadow-sm transition hover:border-teal-400 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-teal-100"
            >
              <span className="flex min-w-0 items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-600 text-white shadow-sm transition group-hover:bg-teal-500">
                  <svg
                    aria-hidden="true"
                    width="21"
                    height="21"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.9"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="m12 3 8 4.5-8 4.5-8-4.5L12 3Z" />
                    <path d="m4 12 8 4.5 8-4.5" />
                    <path d="m4 16.5 8 4.5 8-4.5" />
                  </svg>
                </span>
                <span className="min-w-0">
                  <span className="block font-black text-slate-950">
                    {capabilities.canSaveLayersToLibrary
                      ? t("Mes calques enregistrés")
                      : t("🔒 Mes calques enregistrés")}
                  </span>
                  <span className="mt-0.5 block text-xs leading-snug text-slate-500">
                    {savedLayers.length + savedGeoJsonLayers.length === 0
                      ? t("Aucun calque enregistré pour l’instant.")
                      : t("{0} calque{1} avec prévisualisation", savedLayers.length + savedGeoJsonLayers.length, savedLayers.length + savedGeoJsonLayers.length > 1 ? "s" : "")}
                  </span>
                </span>
              </span>
              <span className="shrink-0 rounded-lg bg-teal-50 px-2.5 py-1.5 text-xs font-black text-teal-700 transition group-hover:bg-teal-100">
                {capabilities.canSaveLayersToLibrary ? t("Ouvrir →") : t("Compte requis")}
              </span>
            </button>
          </section>

        </div>
      </aside>

      <SavedLayersLibraryModal
        isOpen={isSavedLayersLibraryOpen}
        zIndex={panelZIndex + 5}
        savedLayers={savedLayers}
        savedGeoJsonLayers={savedGeoJsonLayers}
        appliedSavedLayerIds={appliedSavedLayerIds}
        appliedSavedGeoJsonLayerIds={appliedSavedGeoJsonLayerIds}
        onClose={() => setIsSavedLayersLibraryOpen(false)}
        onApplySavedLayer={handleApplySavedLayer}
        onRenameSavedLayer={handleRenameSavedLayer}
        onDeleteSavedLayer={handleDeleteSavedLayer}
        onApplySavedGeoJsonLayer={handleApplySavedGeoJsonLayer}
        onRenameSavedGeoJsonLayer={handleRenameSavedGeoJsonLayer}
        onDeleteSavedGeoJsonLayer={handleDeleteSavedGeoJsonLayer}
      />

      {renderDialog()}
      {geoJsonSettingsDialog}
      {featureSettings}
      {layerCreationNotice}
    </>
  );
}
