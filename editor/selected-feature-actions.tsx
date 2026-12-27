"use client";

import { useLanguage } from "@/components/dromap-product/language-provider";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { DroMapFeature } from "@/lib/dromap/feature";
import {
  getFeatureLockOverride,
  isFeatureGeometryLocked,
} from "@/lib/dromap/feature";
import { useEditorFeaturesStore } from "@/stores/editor-features";
import { useEditorSelectionStore } from "@/stores/editor-selection";
import { useEditorLayerCommandsStore } from "@/stores/editor-layer-commands";
import { useEditorMapLabelsStore } from "@/stores/editor-map-labels";
import { useEditorTextEditStore } from "@/stores/editor-text-edit";
import {
  getLayerForFeature,
  isFeatureEffectivelyLocked,
  isFeatureLayerLocked,
  isFeatureLayerVisible,
  useEditorLayersStore,
} from "@/stores/editor-layers";

import { duplicateSelectedFeature } from "./feature-duplication";
import { FeatureGroupActions, isSingleFeatureGroup } from "./feature-group-actions";
import {
  getNextFeatureMapLabelVisibility,
  shouldShowFeatureMapLabel,
} from "./feature-map-labels";

function getFeatureTypeLabel(feature: DroMapFeature) {
  const type = feature.properties?.type;
  const geometryType = feature.geometry?.type;

  if (type === "text") return "texte";
  if (type === "marker" || geometryType === "Point") return "marqueur";
  if (type === "line" || geometryType === "LineString") return "ligne";
  if (type === "zone" || geometryType === "Polygon") return "zone";

  return "objet";
}

function getFeatureLabel(feature: DroMapFeature) {
  return feature.properties?.label?.trim() || getFeatureTypeLabel(feature);
}

function getLockStatusLabel(options: {
  objectLocked: boolean;
  layerLocked: boolean;
}) {
  if (options.layerLocked && options.objectLocked) {
    return "Calque + objet verrouillés";
  }

  if (options.layerLocked) {
    return "Calque verrouillé";
  }

  return options.objectLocked ? "Objet verrouillé" : "Modifiable";
}


type FloatingActionBarPosition = {
  x: number;
  y: number;
};


const ACTION_BAR_TOP_SAFE_AREA = 92;
const ACTION_BAR_BOTTOM_MARGIN = 18;
const ACTION_BAR_LEFT_SAFE_AREA = 148;
const ACTION_BAR_RIGHT_SAFE_AREA = 410;
const ACTION_BAR_OBJECT_GAP = 18;

function getSafeFeaturePaneSelector(featureId: string) {
  const safeFeatureId = featureId.replace(/[^a-zA-Z0-9_-]/g, "-");
  return `.leaflet-dromap-feature-pane-${safeFeatureId}-pane`;
}

export function getSelectedObjectScreenRect(
  featureIds: string[],
  root: ParentNode = document,
  { includeLabels = true, useRenderedArtwork = false } = {},
) {
  const rects: DOMRect[] = [];

  for (const featureId of featureIds) {
    const pane = root.querySelector(getSafeFeaturePaneSelector(featureId));
    if (!pane) continue;

    pane
      .querySelectorAll<Element>(
        ".leaflet-marker-icon, .leaflet-interactive, .dromap-text-icon",
      )
      .forEach((element) => {
        const artwork = useRenderedArtwork && element.matches(".dromap-marker-icon")
          ? element.firstElementChild ?? element
          : element;
        const rect = artwork.getBoundingClientRect();
        const hasArea = rect.width > 0 && rect.height > 0;
        const isFlatPath = useRenderedArtwork && element.matches("path") && (rect.width > 0 || rect.height > 0);
        if (hasArea || isFlatPath) {
          rects.push(rect);
        }
      });
  }

  if (includeLabels) root
    .querySelectorAll<Element>(".dromap-feature-map-label-icon--draggable")
    .forEach((element) => {
      const rect = element.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) rects.push(rect);
    });

  if (!rects.length) return null;

  const left = Math.min(...rects.map((rect) => rect.left));
  const top = Math.min(...rects.map((rect) => rect.top));
  const right = Math.max(...rects.map((rect) => rect.right));
  const bottom = Math.max(...rects.map((rect) => rect.bottom));

  return { left, top, right, bottom };
}

function rectanglesOverlap(
  first: { left: number; top: number; right: number; bottom: number },
  second: { left: number; top: number; right: number; bottom: number },
  gap = 0,
) {
  return !(
    first.right + gap <= second.left ||
    first.left - gap >= second.right ||
    first.bottom + gap <= second.top ||
    first.top - gap >= second.bottom
  );
}

function getActionBarBounds(
  width: number,
  height: number,
) {
  const viewport = window.visualViewport;
  const viewportWidth = viewport?.width ?? document.documentElement.clientWidth;
  const viewportHeight = viewport?.height ?? document.documentElement.clientHeight;
  const left = viewport?.offsetLeft ?? 0;
  const top = viewport?.offsetTop ?? 0;
  const keepSidePanelsClear =
    viewportWidth >= width + ACTION_BAR_LEFT_SAFE_AREA + ACTION_BAR_RIGHT_SAFE_AREA;
  const minX = left + (keepSidePanelsClear ? ACTION_BAR_LEFT_SAFE_AREA : 8);
  const maxX = left + viewportWidth - width - (keepSidePanelsClear ? ACTION_BAR_RIGHT_SAFE_AREA : 8);
  const maxY = top + viewportHeight - height - ACTION_BAR_BOTTOM_MARGIN;
  const minY = top + (maxY >= top + ACTION_BAR_TOP_SAFE_AREA ? ACTION_BAR_TOP_SAFE_AREA : 8);
  return { minX, maxX: Math.max(minX, maxX), minY, maxY: Math.max(minY, maxY) };
}

function chooseActionBarPosition(
  width: number,
  height: number,
  objectRect: { left: number; top: number; right: number; bottom: number } | null,
) {
  const { minX, maxX, minY, maxY } = getActionBarBounds(width, height);
  const centerX = minX + (maxX - minX) / 2;
  const centerY = minY + (maxY - minY) / 2;
  const candidates: FloatingActionBarPosition[] = [
    { x: centerX, y: maxY },
    { x: centerX, y: minY },
    { x: minX, y: centerY },
    { x: maxX, y: centerY },
    { x: minX, y: maxY },
    { x: maxX, y: maxY },
    { x: minX, y: minY },
    { x: maxX, y: minY },
  ];

  if (!objectRect) return candidates[0];

  const objectCenterX = (objectRect.left + objectRect.right) / 2;
  const objectCenterY = (objectRect.top + objectRect.bottom) / 2;

  const ranked = candidates
    .map((position) => {
      const rect = {
        left: position.x,
        top: position.y,
        right: position.x + width,
        bottom: position.y + height,
      };
      const barCenterX = position.x + width / 2;
      const barCenterY = position.y + height / 2;
      const distance = Math.hypot(
        barCenterX - objectCenterX,
        barCenterY - objectCenterY,
      );
      const overlaps = rectanglesOverlap(rect, objectRect, ACTION_BAR_OBJECT_GAP);
      return { position, distance, overlaps };
    })
    .sort((first, second) => {
      if (first.overlaps !== second.overlaps) return first.overlaps ? 1 : -1;
      return second.distance - first.distance;
    });

  return ranked[0]?.position ?? candidates[0];
}

export function SelectedFeatureActions() {
  const { t } = useLanguage();
  const requestDeleteFeatureLayer = useEditorLayerCommandsStore(
    (state) => state.requestDeleteFeatureLayer,
  );
  const features = useEditorFeaturesStore((state) => state.features);
  const removeFeatureWithHistory = useEditorFeaturesStore(
    (state) => state.removeFeatureWithHistory,
  );
  const reorderFeatureWithHistory = useEditorFeaturesStore(
    (state) => state.reorderFeatureWithHistory,
  );
  const updateFeatureWithHistory = useEditorFeaturesStore(
    (state) => state.updateFeatureWithHistory,
  );
  const selectedFeatureId = useEditorSelectionStore(
    (state) => state.selectedFeatureId,
  );
  const selectedFeatureIds = useEditorSelectionStore(
    (state) => state.selectedFeatureIds,
  );
  const clearSelectedFeatureId = useEditorSelectionStore(
    (state) => state.clearSelectedFeatureId,
  );
  const requestOpenFeatureInObjectsPanel = useEditorSelectionStore(
    (state) => state.requestOpenFeatureInObjectsPanel,
  );
  const showAllGeoJsonFeatureLabels = useEditorMapLabelsStore(
    (state) => state.showAllGeoJsonFeatureLabels,
  );
  const layers = useEditorLayersStore((state) => state.layers);
  const editingTextFeatureId = useEditorTextEditStore(
    (state) => state.editingTextFeatureId,
  );
  const [isDraggingSelectedObject, setIsDraggingSelectedObject] =
    useState(false);
  const [actionBarPosition, setActionBarPosition] =
    useState<FloatingActionBarPosition | null>(null);
  const actionBarPositionRef = useRef<FloatingActionBarPosition | null>(null);
  const actionBarRef = useRef<HTMLDivElement | null>(null);

  const featuresById = useMemo(
    () => new Map(features.map((feature) => [feature.id, feature])),
    [features],
  );
  const selectedFeature = selectedFeatureId
    ? featuresById.get(selectedFeatureId)
    : undefined;
  const selectedFeatures = selectedFeatureIds.flatMap((featureId) => {
    const feature = featuresById.get(featureId);
    return feature ? [feature] : [];
  });
  const effectiveSelectedFeatureIds = useMemo(
    () => selectedFeatureIds.length ? selectedFeatureIds : selectedFeatureId ? [selectedFeatureId] : [],
    [selectedFeatureIds, selectedFeatureId],
  );
  const selectedFeatureIdsSignature = effectiveSelectedFeatureIds.join("|");
  const hasSelectedFeature = Boolean(selectedFeature);

  function commitActionBarPosition(position: FloatingActionBarPosition | null) {
    actionBarPositionRef.current = position;
    setActionBarPosition(position);
  }

  const repositionActionBar = useCallback((force = false) => {
    const bar = actionBarRef.current;
    if (!bar || typeof window === "undefined") return;

    const width = bar.offsetWidth;
    const height = bar.offsetHeight;
    const { minX, maxX, minY, maxY } = getActionBarBounds(width, height);
    const objectRect = getSelectedObjectScreenRect(effectiveSelectedFeatureIds);
    const currentPosition = actionBarPositionRef.current;
    const currentRect = currentPosition
      ? {
          left: currentPosition.x,
          top: currentPosition.y,
          right: currentPosition.x + width,
          bottom: currentPosition.y + height,
        }
      : null;

    if (
      !force &&
      currentPosition &&
      currentPosition.x >= minX && currentPosition.x <= maxX &&
      currentPosition.y >= minY && currentPosition.y <= maxY &&
      (!objectRect ||
        !rectanglesOverlap(
          currentRect!,
          objectRect,
          ACTION_BAR_OBJECT_GAP,
        ))
    ) {
      return;
    }

    const next = chooseActionBarPosition(
      width,
      height,
      objectRect,
    );
    if (
      !currentPosition ||
      Math.abs(currentPosition.x - next.x) > 1 ||
      Math.abs(currentPosition.y - next.y) > 1
    ) {
      commitActionBarPosition(next);
    }
  }, [effectiveSelectedFeatureIds]);

  useEffect(() => {
    if (
      typeof document === "undefined" ||
      !hasSelectedFeature ||
      !effectiveSelectedFeatureIds.length
    ) {
      setIsDraggingSelectedObject(false);
      commitActionBarPosition(null);
      return;
    }

    commitActionBarPosition(null);
    let animationFrameId = 0;
    let placementFrameId = window.requestAnimationFrame(() =>
      repositionActionBar(true),
    );

    const pointerTargetsSelectedObject = (target: EventTarget | null) => {
      if (!(target instanceof Element)) return false;
      if (target.closest("[data-dromap-action-bar='true']")) return false;
      if (target.closest(".dromap-feature-map-label-icon--draggable")) {
        return true;
      }

      return effectiveSelectedFeatureIds.some((featureId) =>
        Boolean(target.closest(getSafeFeaturePaneSelector(featureId))),
      );
    };

    const onPointerDown = (event: PointerEvent) => {
      if (event.button !== 0 || !pointerTargetsSelectedObject(event.target)) {
        return;
      }
      setIsDraggingSelectedObject(true);
    };

    const onFeatureDragStart = (event: Event) => {
      const featureId =
        event instanceof CustomEvent &&
        typeof event.detail?.featureId === "string"
          ? event.detail.featureId
          : null;

      if (!featureId || effectiveSelectedFeatureIds.includes(featureId)) {
        setIsDraggingSelectedObject(true);
      }
    };

    const finishObjectDrag = () => {
      setIsDraggingSelectedObject(false);
      window.cancelAnimationFrame(placementFrameId);
      placementFrameId = window.requestAnimationFrame(() =>
        repositionActionBar(true),
      );
    };

    const monitorPlacement = () => {
      repositionActionBar(false);
      animationFrameId = window.requestAnimationFrame(monitorPlacement);
    };

    document.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("dromap:feature-drag-start", onFeatureDragStart);
    window.addEventListener("dromap:feature-drag-end", finishObjectDrag);
    document.addEventListener("pointerup", finishObjectDrag, true);
    document.addEventListener("pointercancel", finishObjectDrag, true);
    window.addEventListener("blur", finishObjectDrag);
    window.addEventListener("resize", finishObjectDrag);
    animationFrameId = window.requestAnimationFrame(monitorPlacement);

    return () => {
      window.cancelAnimationFrame(animationFrameId);
      window.cancelAnimationFrame(placementFrameId);
      document.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("dromap:feature-drag-start", onFeatureDragStart);
      window.removeEventListener("dromap:feature-drag-end", finishObjectDrag);
      document.removeEventListener("pointerup", finishObjectDrag, true);
      document.removeEventListener("pointercancel", finishObjectDrag, true);
      window.removeEventListener("blur", finishObjectDrag);
      window.removeEventListener("resize", finishObjectDrag);
    };
  }, [hasSelectedFeature, selectedFeature?.id, selectedFeatureIdsSignature, effectiveSelectedFeatureIds, repositionActionBar]);

  const floatingBarStyle = actionBarPosition
    ? { left: actionBarPosition.x, top: actionBarPosition.y }
    : {
        left: "50%",
        bottom: ACTION_BAR_BOTTOM_MARGIN,
        transform: "translateX(-50%)",
      };


  if (!selectedFeatureId || !selectedFeature) {
    return null;
  }
  if (selectedFeature.properties.featureGroupId && selectedFeatures.length === 1) {
    return null;
  }

  // La barre disparaît pendant le déplacement réel de n’importe quel objet
  // (événement Geoman + détection directe du pointeur), puis réapparaît après
  // relâchement à un endroit qui ne recouvre pas l’objet sélectionné.
  if (
    isDraggingSelectedObject ||
    (selectedFeature.properties.type === "text" &&
      editingTextFeatureId === selectedFeature.id)
  ) {
    return null;
  }

  if (!isFeatureLayerVisible(selectedFeature, layers)) {
    return null;
  }

  if (selectedFeatures.length > 1) {
    return (
      <div
        className="pointer-events-none fixed z-[1600]"
        style={floatingBarStyle}
      >
        <div
          ref={actionBarRef}
          data-dromap-action-bar="true"
          className="pointer-events-auto flex max-w-[calc(100vw-2rem)] origin-center scale-[0.9] items-center gap-2 overflow-x-auto rounded-2xl border-2 border-teal-300 bg-white p-2 shadow-[0_16px_45px_rgba(15,23,42,0.32)] ring-1 ring-black/5 xl:max-w-[calc(100vw-36rem)]"
        >
          <div className="rounded-xl border border-teal-200 bg-teal-50 px-3 py-2">
            <div className="text-[9px] font-bold uppercase tracking-[0.14em] text-teal-600">
              {isSingleFeatureGroup(selectedFeatures) ? t("Groupe sélectionné") : t("Sélection multiple")}
            </div>
            <div className="text-xs font-extrabold text-teal-950">
              {selectedFeatures.length} {t("objets sélectionnés")}
            </div>
          </div>
          <button
            type="button"
            onClick={() => requestOpenFeatureInObjectsPanel(selectedFeatureId)}
            className="flex h-10 items-center justify-center whitespace-nowrap rounded-xl border border-teal-700 bg-teal-600 px-4 text-[11px] font-extrabold text-white shadow-sm transition hover:bg-teal-700"
          >
            {t("Modifier ensemble")}
          </button>
          <FeatureGroupActions features={selectedFeatures} layers={layers} />
          <button
            type="button"
            onClick={clearSelectedFeatureId}
            className="flex h-10 items-center justify-center whitespace-nowrap rounded-xl border border-slate-300 bg-white px-3 text-[11px] font-bold text-slate-700 transition hover:bg-slate-50"
          >
            {t("Désélectionner")}
          </button>
        </div>
      </div>
    );
  }

  const selectedId = selectedFeature.id;
  const featureLayer = getLayerForFeature(selectedFeature, layers);
  const layerLocked = isFeatureLayerLocked(selectedFeature, layers);
  const lockOverride = getFeatureLockOverride(selectedFeature);
  const objectLocked =
    selectedFeature.properties?.locked === true || lockOverride === "locked";
  const locked = isFeatureEffectivelyLocked(selectedFeature, layers);
  const geometryLocked = isFeatureGeometryLocked(selectedFeature);
  const lockStatusLabel = getLockStatusLabel({ objectLocked, layerLocked });
  const lockButtonLabel = objectLocked
    ? "Déverrouiller l’objet"
    : "Verrouiller l’objet";
  const mapLabelShown = shouldShowFeatureMapLabel(
    selectedFeature,
    showAllGeoJsonFeatureLabels,
  );

  function toggleLocked() {
    updateFeatureWithHistory(selectedId, (currentFeature) => {
      const currentLockOverride = getFeatureLockOverride(currentFeature);
      const currentObjectLocked =
        currentFeature.properties?.locked === true ||
        currentLockOverride === "locked";
      const nextObjectLocked = !currentObjectLocked;
      const { lockOverride: _lockOverride, ...nextProperties } =
        currentFeature.properties;

      return {
        ...currentFeature,
        properties: {
          ...nextProperties,
          locked: nextObjectLocked,
          ...(nextObjectLocked ? { lockOverride: "locked" as const } : {}),
        },
      };
    });
  }

  function toggleMapLabel() {
    updateFeatureWithHistory(selectedId, (currentFeature) => ({
      ...currentFeature,
      properties: {
        ...currentFeature.properties,
        mapLabelVisibility: getNextFeatureMapLabelVisibility(
          currentFeature,
          showAllGeoJsonFeatureLabels,
        ),
      },
    }));
  }

  function duplicateFeature() {
    if (locked || geometryLocked) return;
    duplicateSelectedFeature();
  }

  function bringToFront() {
    if (locked) return;
    reorderFeatureWithHistory(selectedId, "bring-to-front");
  }

  function sendToBack() {
    if (locked) return;
    reorderFeatureWithHistory(selectedId, "send-to-back");
  }

  function deleteSelectedFeature() {
    if (locked) return;

    requestDeleteFeatureLayer(selectedId);
    removeFeatureWithHistory(selectedId);
    clearSelectedFeatureId();
  }



  return (
    <div
      className="pointer-events-none fixed z-[1600]"
      style={floatingBarStyle}
    >
      <div
        ref={actionBarRef}
        data-dromap-action-bar="true"
        className="pointer-events-auto flex max-w-[calc(100vw-2rem)] origin-center scale-[0.9] flex-nowrap items-center gap-1 overflow-x-auto rounded-2xl border-2 border-slate-300 bg-white p-1.5 shadow-[0_16px_45px_rgba(15,23,42,0.32)] ring-1 ring-black/5 xl:max-w-[calc(100vw-36rem)]"
      >
        <div className="min-w-[8.5rem] max-w-[10rem] shrink rounded-xl border border-blue-200 bg-blue-50 px-2.5 py-1.5">
          <div className="text-[9px] font-bold uppercase tracking-[0.14em] text-blue-600">
            {t("Objet sélectionné")}
          </div>
          <div className="truncate text-xs font-bold text-slate-950">
            {getFeatureLabel(selectedFeature)}
          </div>
          <div className="truncate text-[9px] font-medium text-slate-600">
            {getFeatureTypeLabel(selectedFeature)} · {featureLayer.name} ·{" "}
            {lockStatusLabel}
            {geometryLocked ? t("· géométrie fixe") : ""}
          </div>
        </div>

        <button
          type="button"
          onClick={() => requestOpenFeatureInObjectsPanel(selectedFeatureId)}
          className="flex h-9 shrink-0 items-center justify-center whitespace-nowrap rounded-xl border border-teal-300 bg-teal-50 px-3 text-[11px] font-extrabold text-teal-800 shadow-sm transition hover:bg-teal-100"
        >
          {t("Modifier")}
        </button>

        {selectedFeature.properties.type !== "text" ? (
          <button
            type="button"
            onClick={toggleMapLabel}
            disabled={locked}
            className={[
              "flex h-9 shrink-0 items-center justify-center whitespace-nowrap rounded-xl border px-3 text-[11px] font-bold shadow-sm transition",
              locked
                ? "cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400"
                : mapLabelShown
                  ? "border-emerald-400 bg-emerald-100 text-emerald-900 hover:bg-emerald-200"
                  : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50",
            ].join(" ")}
          >
            {t("Étiquette")} {mapLabelShown ? "visible" : t("masquée")}
          </button>
        ) : null}

          {!locked ? (
          <div className="flex shrink-0 items-center gap-1 rounded-xl border border-slate-200 bg-slate-100 p-1">
            <button
              type="button"
              onClick={sendToBack}
              title={t("Mettre en arrière-plan")}
              className="flex h-8 items-center justify-center whitespace-nowrap rounded-lg border border-slate-300 bg-white px-2 text-[10px] font-bold text-slate-800 shadow-sm transition hover:bg-slate-50"
            >
              {t("Arrière")}
            </button>
            <button
              type="button"
              onClick={bringToFront}
              title={t("Mettre au premier plan")}
              className="flex h-8 items-center justify-center whitespace-nowrap rounded-lg border border-slate-300 bg-white px-2 text-[10px] font-bold text-slate-800 shadow-sm transition hover:bg-slate-50"
            >
              {t("Avant")}
            </button>
          </div>
        ) : selectedFeature.properties?.type === "zone" ? (
          <div className="shrink-0 whitespace-nowrap rounded-xl border border-slate-300 bg-slate-100 px-2 py-2 text-[10px] font-bold text-slate-600">
            {t("Arrière-plan fixe")}
          </div>
        ) : null}

        <button
          type="button"
          onClick={toggleLocked}
          title={lockButtonLabel}
          className={[
            "flex h-9 shrink-0 items-center justify-center whitespace-nowrap rounded-xl border px-2.5 text-[11px] font-bold shadow-sm transition",
            locked
              ? "border-amber-400 bg-amber-100 text-amber-900 hover:bg-amber-200"
              : "border-slate-300 bg-white text-slate-800 hover:bg-slate-50",
          ].join(" ")}
        >
          {objectLocked ? t("Déverrouiller") : t("Verrouiller")}
        </button>

        <button
          type="button"
          onClick={duplicateFeature}
          disabled={locked || geometryLocked}
          title={
            geometryLocked
              ? t("Un bâtiment importé conserve sa forme et sa position réelles.")
              : t("Dupliquer l’objet")
          }
          className={[
            "flex h-9 shrink-0 items-center justify-center whitespace-nowrap rounded-xl border px-3 text-[11px] font-extrabold shadow-sm transition",
            locked || geometryLocked
              ? "cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400"
              : "border-blue-700 bg-blue-600 text-white hover:bg-blue-700",
          ].join(" ")}
        >
          {t("Dupliquer")}
        </button>

        <button
          type="button"
          onClick={deleteSelectedFeature}
          disabled={locked}
          className={[
            "flex h-9 shrink-0 items-center justify-center whitespace-nowrap rounded-xl border px-3 text-[11px] font-extrabold shadow-sm transition",
            locked
              ? "cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400"
              : "border-red-700 bg-red-600 text-white hover:bg-red-700",
          ].join(" ")}
        >
          {t("Supprimer")}
        </button>
      </div>
    </div>
  );
}
