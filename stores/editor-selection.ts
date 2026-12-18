import { create } from "zustand";

import type { WorkspaceBounds } from "@/lib/dromap/workspace-bounds";
import { useEditorFeaturesStore } from "@/stores/editor-features";

type SelectFeatureOptions = {
  focusOnMap?: boolean;
  individual?: boolean;
};

type SelectionRequest = {
  featureId: string;
  requestId: number;
};

type WorkspaceRecenterRequest = {
  requestId: number;
};

type MapBoundsFitRequest = {
  bounds: WorkspaceBounds;
  requestId: number;
  maxZoom?: number;
  animate?: boolean;
};

type MapBoundsFitOptions = {
  maxZoom?: number;
  animate?: boolean;
};

type EditorSelectionState = {
  /** Objet principal : il conserve les poignées d'édition et les actions unitaires. */
  selectedFeatureId: string | null;
  /** Ensemble complet utilisé par la sélection multiple et les modifications groupées. */
  selectedFeatureIds: string[];
  multiSelectionEnabled: boolean;
  multiSelectionHeld: boolean;
  /** Mode ponctuel : glisser un rectangle sur la carte pour sélectionner les objets qui le croisent. */
  areaSelectionEnabled: boolean;
  focusedSelectionRequest: SelectionRequest | null;
  workspaceRecenterRequest: WorkspaceRecenterRequest | null;
  mapBoundsFitRequest: MapBoundsFitRequest | null;
  objectsPanelRequest: SelectionRequest | null;
  selectedFromObjectsPanel: boolean;
  /** Incrémenté à chaque sélection déclenchée depuis la carte / les outils. */
  mapSelectionRequestId: number;
  setSelectedFeatureId: (
    featureId: string | null,
    options?: SelectFeatureOptions,
  ) => void;
  setSelectedFeatureIds: (featureIds: string[]) => void;
  toggleFeatureSelection: (
    featureId: string,
    options?: SelectFeatureOptions,
  ) => void;
  setMultiSelectionEnabled: (enabled: boolean) => void;
  setMultiSelectionHeld: (held: boolean) => void;
  setAreaSelectionEnabled: (enabled: boolean) => void;
  clearSelectedFeatureId: () => void;
  requestMapFitToBounds: (
    bounds: WorkspaceBounds,
    options?: MapBoundsFitOptions,
  ) => void;
  requestOpenFeatureInObjectsPanel: (featureId: string) => void;
};

function uniqueFeatureIds(featureIds: string[]) {
  return Array.from(
    new Set(featureIds.map((featureId) => featureId.trim()).filter(Boolean)),
  );
}

function includeFeatureGroups(featureIds: string[]) {
  const ids = uniqueFeatureIds(featureIds);
  if (!ids.length) return ids;
  const features = useEditorFeaturesStore.getState().features;
  const selectedIds = new Set(ids);
  const groupIds = new Set<string>();
  for (const feature of features) {
    const groupId = feature.properties.featureGroupId;
    if (groupId && selectedIds.has(feature.id)) groupIds.add(groupId);
  }
  if (!groupIds.size) return ids;
  for (const feature of features) {
    const groupId = feature.properties.featureGroupId;
    if (groupId && groupIds.has(groupId)) selectedIds.add(feature.id);
  }
  return [...selectedIds];
}

export const useEditorSelectionStore = create<EditorSelectionState>(
  (set) => ({
    selectedFeatureId: null,
    selectedFeatureIds: [],
    multiSelectionEnabled: false,
    multiSelectionHeld: false,
    areaSelectionEnabled: false,
    focusedSelectionRequest: null,
    workspaceRecenterRequest: null,
    mapBoundsFitRequest: null,
    objectsPanelRequest: null,
    selectedFromObjectsPanel: false,
    mapSelectionRequestId: 0,

    setSelectedFeatureId: (
      featureId: string | null,
      options: SelectFeatureOptions = {},
    ) => {
      set((state) => {
        if (!featureId) {
          return {
            selectedFeatureId: null,
            selectedFeatureIds: [],
            selectedFromObjectsPanel: false,
            focusedSelectionRequest: state.focusedSelectionRequest,
            mapSelectionRequestId: state.mapSelectionRequestId,
          };
        }

        const nextState = {
          selectedFeatureId: featureId,
          selectedFeatureIds: options.individual ? [featureId] : includeFeatureGroups([featureId]),
          selectedFromObjectsPanel: Boolean(options.focusOnMap),
          focusedSelectionRequest: state.focusedSelectionRequest,
          mapSelectionRequestId: options.focusOnMap
            ? state.mapSelectionRequestId
            : state.mapSelectionRequestId + 1,
        };

        if (!options.focusOnMap) {
          return nextState;
        }

        return {
          ...nextState,
          focusedSelectionRequest: {
            featureId,
            requestId: (state.focusedSelectionRequest?.requestId ?? 0) + 1,
          },
        };
      });
    },

    setSelectedFeatureIds: (featureIds) => {
      set((state) => {
        const nextIds = includeFeatureGroups(featureIds);
        const nextPrimary =
          state.selectedFeatureId && nextIds.includes(state.selectedFeatureId)
            ? state.selectedFeatureId
            : nextIds[nextIds.length - 1] ?? null;

        return {
          selectedFeatureIds: nextIds,
          selectedFeatureId: nextPrimary,
          selectedFromObjectsPanel: false,
        };
      });
    },

    toggleFeatureSelection: (
      featureId: string,
      options: SelectFeatureOptions = {},
    ) => {
      set((state) => {
        const isAlreadySelected = state.selectedFeatureIds.includes(featureId);
        const groupIds = new Set(includeFeatureGroups([featureId]));
        const nextIds = isAlreadySelected
          ? state.selectedFeatureIds.filter((id) => !groupIds.has(id))
          : [...new Set([...state.selectedFeatureIds, ...groupIds])];
        const nextPrimary = isAlreadySelected
          ? state.selectedFeatureId && groupIds.has(state.selectedFeatureId)
            ? nextIds[nextIds.length - 1] ?? null
            : state.selectedFeatureId
          : featureId;
        const shouldFocus = !isAlreadySelected && Boolean(options.focusOnMap);

        return {
          selectedFeatureIds: nextIds,
          selectedFeatureId: nextPrimary,
          selectedFromObjectsPanel: shouldFocus,
          focusedSelectionRequest: shouldFocus
            ? {
                featureId,
                requestId:
                  (state.focusedSelectionRequest?.requestId ?? 0) + 1,
              }
            : state.focusedSelectionRequest,
          mapSelectionRequestId: options.focusOnMap
            ? state.mapSelectionRequestId
            : state.mapSelectionRequestId + 1,
        };
      });
    },

    setMultiSelectionEnabled: (enabled) => {
      set((state) => ({
        multiSelectionEnabled: enabled,
        areaSelectionEnabled: enabled ? state.areaSelectionEnabled : false,
      }));
    },

    setMultiSelectionHeld: (held) => set({ multiSelectionHeld: held }),

    setAreaSelectionEnabled: (enabled) => {
      set((state) => ({
        areaSelectionEnabled: enabled,
        // La sélection par zone est une variante de la sélection multiple.
        multiSelectionEnabled: enabled ? true : state.multiSelectionEnabled,
      }));
    },

    clearSelectedFeatureId: () => {
      set((state) => {
        const shouldRecenterWorkspace = Boolean(
          state.selectedFeatureId && state.selectedFromObjectsPanel,
        );

        return {
          selectedFeatureId: null,
          selectedFeatureIds: [],
          selectedFromObjectsPanel: false,
          workspaceRecenterRequest: shouldRecenterWorkspace
            ? {
                requestId:
                  (state.workspaceRecenterRequest?.requestId ?? 0) + 1,
              }
            : state.workspaceRecenterRequest,
        };
      });
    },

    requestMapFitToBounds: (bounds, options = {}) => {
      set((state) => ({
        mapBoundsFitRequest: {
          bounds,
          requestId: (state.mapBoundsFitRequest?.requestId ?? 0) + 1,
          maxZoom: options.maxZoom,
          animate: options.animate,
        },
      }));
    },

    requestOpenFeatureInObjectsPanel: (featureId) => {
      set((state) => ({
        selectedFeatureId: featureId,
        selectedFeatureIds: state.selectedFeatureIds.includes(featureId)
          ? state.selectedFeatureIds
          : includeFeatureGroups([featureId]),
        selectedFromObjectsPanel: false,
        objectsPanelRequest: {
          featureId,
          requestId: (state.objectsPanelRequest?.requestId ?? 0) + 1,
        },
      }));
    },
  }),
);
