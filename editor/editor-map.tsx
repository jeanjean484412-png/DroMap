"use client";

import { Fragment, useCallback, useEffect, useMemo } from "react";
import { MapContainer, TileLayer, useMap, useMapEvents } from "react-leaflet";
import type { LatLngExpression } from "leaflet";
import "leaflet/dist/leaflet.css";
import { WorkspaceMaskLayer } from "./workspace-mask-layer";
import { WorkspaceInteractionGuard } from "./workspace-interaction-guard";
import { useEditorBasemapStore } from "@/stores/editor-basemap";
import { useEditorExportStore } from "@/stores/editor-export";
import { useEditorFeaturesStore } from "@/stores/editor-features";
import { useEditorGeoJsonLayersStore } from "@/stores/editor-geojson-layers";
import { useEditorModeStore } from "@/stores/editor-mode";
import { useEditorSelectionStore } from "@/stores/editor-selection";
import { useEditorWorkspaceStore } from "@/stores/editor-workspace";
import { useEditorWorldSnapshotStore } from "@/stores/editor-world-snapshot";
import { useEditorMapViewStore } from "@/stores/editor-map-view";
import { getDromapBasemapConfig } from "@/lib/dromap/basemap";
import { EDIT_MAP_ZOOM_OPTIONS } from "@/lib/dromap/workspace-zoom";
import {
  isFullWorldWorkspaceBounds,
  toLatLngBounds,
} from "@/lib/dromap/workspace-bounds";
import GeomanControls from "./geoman-controls";
import MapViewController from "./map-view-controller";
import { AdaptiveWheelZoomController } from "./adaptive-wheel-zoom-controller";
import { FeatureDuplicationMapBridge } from "./feature-duplication-map-bridge";
import { FeatureVisualScaleBridge } from "./feature-visual-scale-bridge";
import { useEditorMapScopeStore } from "@/stores/editor-map-scope";
import { DroMapAiMapBridge } from "./dromap-ai-map-bridge";
import WorkspaceBoundsLayer from "./workspace-bounds-layer";
import { FeaturesStyleSync } from "./features-style-sync";
import { SelectedFeatureHighlight } from "./selected-feature-highlight";
import { SelectedFeatureMapInteractions } from "./selected-feature-map-interactions";
import { FeatureLayerDeleteCommand } from "./feature-layer-delete-command";
import { FeaturesStoreRenderer } from "./features-store-renderer";
import { TextToolLayer } from "./text-tool-layer";
import { FreehandLineToolLayer } from "./freehand-line-tool-layer";
import { CurvedLineToolLayer, SelectedCurvedLineHandles } from "./curved-line-tool-layer";
import { TraceLineToolLayer } from "./trace-line-tool-layer";
import { FreehandZoneToolLayer } from "./freehand-zone-tool-layer";
import { ZoneFillToolLayer } from "./zone-fill-tool-layer";
import { DrawingToolController } from "./drawing-tool-controller";
import { DrawingToolPreviewLayer } from "./drawing-tool-preview-layer";
import { SelectedTextRotationHandle } from "./selected-text-rotation-handle";
import { SelectedMarkerRotationHandle } from "./selected-marker-rotation-handle";
import { SelectedTextResizeHandle } from "./selected-text-resize-handle";
import { SelectedTextInlineEditor } from "./selected-text-inline-editor";
import { SelectedZoneShapeRotationHandle } from "./selected-zone-shape-rotation-handle";
import { SelectedFeatureGroupFrame } from "./selected-feature-group-frame";
import { BasemapBoundariesLayer } from "./basemap-boundaries-layer";
import { BasemapBoundsMaskLayer } from "./basemap-bounds-mask-layer";
import { EditorGeoJsonLayersRenderer } from "./editor-only/editor-geojson-layers-renderer";
import { MapLibreBasemapLayer } from "./maplibre-basemap-layer";
import { BasemapAttributionControl } from "./basemap-attribution-control";
import { WorldBasemapSnapshotLayer } from "./world-basemap-snapshot-layer";
import { CachedSatelliteTileLayer } from "./cached-satellite-tile-layer";


function SelectedFeatureEditHandles() {
  const selectedFeatureId = useEditorSelectionStore(
    (state) => state.selectedFeatureId,
  );
  const selectedFeatureIds = useEditorSelectionStore(
    (state) => state.selectedFeatureIds,
  );
  const features = useEditorFeaturesStore((state) => state.features);
  const selectedIds = new Set(selectedFeatureIds);
  const selectedFeatures = features.filter((feature) => selectedIds.has(feature.id));
  const groupId = selectedFeatures[0]?.properties.featureGroupId;
  const grouped = selectedFeatures.length > 1 && groupId &&
    selectedFeatures.every((feature) => feature.properties.featureGroupId === groupId);
  const multiSelectionEnabled = useEditorSelectionStore(
    (state) => state.multiSelectionEnabled || state.multiSelectionHeld,
  );
  if (grouped) return <SelectedFeatureGroupFrame features={selectedFeatures} />;
  const effectiveSelectedFeatureIds =
    multiSelectionEnabled && selectedFeatureIds.length > 0
      ? selectedFeatureIds
      : selectedFeatureId
        ? [selectedFeatureId]
        : [];

  return (
    <>
      {effectiveSelectedFeatureIds.filter((id) =>
        !selectedFeatures.find((feature) => feature.id === id)?.properties.featureGroupId,
      ).map((featureId) => (
        <Fragment key={`edit-handles-${featureId}`}>
          <SelectedMarkerRotationHandle featureId={featureId} />
          <SelectedTextRotationHandle featureId={featureId} />
          <SelectedZoneShapeRotationHandle featureId={featureId} />
          <SelectedCurvedLineHandles featureId={featureId} />
        </Fragment>
      ))}
      {selectedFeatureId && !selectedFeatures.find((feature) => feature.id === selectedFeatureId)?.properties.featureGroupId ? (
        <SelectedTextResizeHandle />
      ) : null}
    </>
  );
}

const FRANCE_CENTER: LatLngExpression = [46.603354, 1.888334];
/**
 * Bornes de déplacement pour les fonds classiques.
 * Les fonds à tuiles peuvent afficher deux copies du monde côte à côte,
 * mais DroMap reste borné : on évite une répétition infinie.
 */

function MapViewStateBridge() {
  const map = useMap();
  const currentMode = useEditorModeStore((state) => state.currentMode);
  const workspaceBasemapBaseZoom = useEditorWorkspaceStore(
    (state) => state.workspaceBasemapBaseZoom,
  );

  const updateCurrentView = useCallback(() => {
    const center = map.getCenter();
    const zoom = map.getZoom();

    if (!Number.isFinite(center.lat) || !Number.isFinite(center.lng) || !Number.isFinite(zoom)) {
      return;
    }

    const visibleBounds = map.getBounds();

    useEditorMapViewStore.getState().setCurrentView({
      center: { lat: center.lat, lng: center.lng },
      zoom,
      visibleBounds: {
        southWest: {
          lat: visibleBounds.getSouth(),
          lng: visibleBounds.getWest(),
        },
        northEast: {
          lat: visibleBounds.getNorth(),
          lng: visibleBounds.getEast(),
        },
      },
    });
  }, [map]);

  useMapEvents({
    moveend: updateCurrentView,
    zoomend: updateCurrentView,
  });

  useEffect(() => {
    const frameId = window.requestAnimationFrame(updateCurrentView);
    return () => window.cancelAnimationFrame(frameId);
  }, [updateCurrentView]);

  useEffect(() => {
    if (currentMode !== "edit" || workspaceBasemapBaseZoom === null) return;
    // fitBounds ne déclenche pas moveend si la carte est déjà cadrée sur la zone.
    // La validation doit quand même disposer d'une vue enregistrée.
    const frameId = window.requestAnimationFrame(updateCurrentView);
    return () => window.cancelAnimationFrame(frameId);
  }, [currentMode, workspaceBasemapBaseZoom, updateCurrentView]);

  return null;
}

// A panel opening or an orientation change can resize the map without a window
// resize event. Keep Leaflet's pixel coordinates aligned with its container.
function MapContainerResizeObserver() {
  const map = useMap();

  useEffect(() => {
    let frameId = 0;
    const observer = new ResizeObserver(() => {
      window.cancelAnimationFrame(frameId);
      frameId = window.requestAnimationFrame(() => {
        map.invalidateSize({ pan: false, debounceMoveend: true });
      });
    });
    observer.observe(map.getContainer());
    return () => {
      observer.disconnect();
      window.cancelAnimationFrame(frameId);
    };
  }, [map]);

  return null;
}

function PendingMapViewRestore() {
  const map = useMap();
  const activeMapId = useEditorMapScopeStore((state) => state.activeId);
  const currentMode = useEditorModeStore((state) => state.currentMode);
  const workspaceBounds = useEditorWorkspaceStore((state) => state.workspaceBounds);

  useEffect(() => {
    if (currentMode === "workspace-select") {
      const view = useEditorMapViewStore.getState().consumePendingRestoreView();
      if (view?.visibleBounds) {
        const { southWest, northEast } = view.visibleBounds;
        map.fitBounds([[southWest.lat, southWest.lng], [northEast.lat, northEast.lng]], { padding: [24, 24], animate: false });
      } else if (view) {
        map.setView(view.center, view.zoom, { animate: false });
      }
      return;
    }
    if (currentMode !== "edit" || !workspaceBounds) {
      return;
    }

    let firstFrameId = 0;
    let secondFrameId = 0;
    let timeoutId = 0;

    firstFrameId = window.requestAnimationFrame(() => {
      secondFrameId = window.requestAnimationFrame(() => {
        timeoutId = window.setTimeout(() => {
          const pendingView = useEditorMapViewStore
            .getState()
            .consumePendingRestoreView();

          if (!pendingView) {
            return;
          }

          // La surface peut différer entre la sélection et l'éditeur mobile.
          // On conserve néanmoins le niveau de détail validé.
          // Ne jamais refaire fitBounds ici : fitBounds recalcule le zoom selon
          // la taille courante du conteneur et peut donc modifier le niveau de
          // détail verrouillé. On reprend strictement le centre et le zoom
          // produits par la validation de l'éditeur.
          map.invalidateSize({ pan: false });
          map.setView(
            [pendingView.center.lat, pendingView.center.lng],
            pendingView.zoom,
            { animate: false },
          );

          const restoredCenter = map.getCenter();
          const restoredBounds = map.getBounds();
          useEditorMapViewStore.getState().setCurrentView({
            center: {
              lat: restoredCenter.lat,
              lng: restoredCenter.lng,
            },
            zoom: map.getZoom(),
            visibleBounds: {
              southWest: {
                lat: restoredBounds.getSouth(),
                lng: restoredBounds.getWest(),
              },
              northEast: {
                lat: restoredBounds.getNorth(),
                lng: restoredBounds.getEast(),
              },
            },
          });
        }, 30);
      });
    });

    return () => {
      window.cancelAnimationFrame(firstFrameId);
      window.cancelAnimationFrame(secondFrameId);
      window.clearTimeout(timeoutId);
    };
  }, [activeMapId, currentMode, map, workspaceBounds]);

  return null;
}

function MapPresentationReadyBridge({
  onReady,
}: {
  onReady?: () => void;
}) {
  const map = useMap();

  useEffect(() => {
    if (!onReady) {
      return;
    }

    let completed = false;
    let settleTimerId = 0;
    let hardTimeoutId = 0;
    let firstFrameId = 0;
    let secondFrameId = 0;

    const finish = () => {
      if (completed) return;
      completed = true;
      window.clearTimeout(settleTimerId);
      window.clearTimeout(hardTimeoutId);

      // Une dernière mesure après deux frames garantit que Leaflet a reçu la
      // taille définitive de son conteneur avant que l'interface soit révélée.
      map.invalidateSize({ pan: false });
      firstFrameId = window.requestAnimationFrame(() => {
        secondFrameId = window.requestAnimationFrame(() => {
          onReady();
        });
      });
    };

    const prerequisitesAreSettled = () => {
      const workspaceState = useEditorWorkspaceStore.getState();
      const mapViewState = useEditorMapViewStore.getState();
      const size = map.getSize();

      if (size.x < 200 || size.y < 200) {
        return false;
      }

      // Ne jamais révéler l'ancien cadrage transitoire : attendre que le vrai
      // fitBounds de zone et/ou la restauration de vue aient été consommés.
      if (workspaceState.pendingFitToWorkspace || mapViewState.pendingRestoreView) {
        return false;
      }

      const basemap = getDromapBasemapConfig(
        useEditorBasemapStore.getState().basemapId,
      );
      const mode = useEditorModeStore.getState().currentMode;
      const bounds = workspaceState.workspaceBounds;
      const usesWorldSnapshot =
        mode === "edit" &&
        Boolean(bounds) &&
        isFullWorldWorkspaceBounds(bounds) &&
        basemap.kind !== "solid" &&
        !workspaceState.workspaceNavigationUnlocked;

      if (usesWorldSnapshot) {
        const snapshotStatus = useEditorWorldSnapshotStore.getState().status;
        if (snapshotStatus === "idle" || snapshotStatus === "loading") {
          return false;
        }
      }

      return true;
    };

    const scheduleCheck = () => {
      if (completed) return;
      window.clearTimeout(settleTimerId);
      settleTimerId = window.setTimeout(() => {
        if (!prerequisitesAreSettled()) {
          scheduleCheck();
          return;
        }

        finish();
      }, 140);
    };

    const handleMapMotion = () => scheduleCheck();

    map.whenReady(scheduleCheck);
    map.on("moveend", handleMapMotion);
    map.on("zoomend", handleMapMotion);
    map.on("resize", handleMapMotion);

    // Filet de sécurité : une source de fond lente ne doit jamais bloquer
    // définitivement l'accès à l'éditeur. La carte est alors révélée après
    // invalidation de taille, même si des tuiles continuent de charger.
    hardTimeoutId = window.setTimeout(finish, 1600);

    return () => {
      completed = true;
      window.clearTimeout(settleTimerId);
      window.clearTimeout(hardTimeoutId);
      window.cancelAnimationFrame(firstFrameId);
      window.cancelAnimationFrame(secondFrameId);
      map.off("moveend", handleMapMotion);
      map.off("zoomend", handleMapMotion);
      map.off("resize", handleMapMotion);
    };
  }, [map, onReady]);

  return null;
}

const CLASSIC_DOUBLE_WORLD_PANNABLE_BOUNDS: [
  [number, number],
  [number, number],
] = [
  [-88, -360],
  [88, 360],
];

type EditorMapProps = {
  onPresentationReady?: () => void;
};

export default function EditorMap({ onPresentationReady }: EditorMapProps = {}) {
  const basemapId = useEditorBasemapStore((state) => state.basemapId);
  const showBasemapLabels = useEditorExportStore((state) => state.showBasemapLabels);
  const hasVisibleGeoJson = useEditorGeoJsonLayersStore((state) =>
    state.geoJsonLayers.some((layer) => layer.visible !== false && layer.opacity > 0),
  );
  const hasObjectsBelowBasemapLabels = useEditorFeaturesStore((state) =>
    state.features.some((feature) => feature.properties.belowBasemapLabels === true),
  );
  const stackBasemapSymbols = hasVisibleGeoJson || hasObjectsBelowBasemapLabels;
  const currentMode = useEditorModeStore((state) => state.currentMode);
  const workspaceBasemapZoom = useEditorWorkspaceStore(
    (state) => state.workspaceBasemapZoom,
  );
  const workspaceBounds = useEditorWorkspaceStore(
    (state) => state.workspaceBounds,
  );
  const workspaceNavigationUnlocked = useEditorWorkspaceStore(
    (state) => state.workspaceNavigationUnlocked,
  );
  const basemap = getDromapBasemapConfig(basemapId);
  const mapLibreFallbackBasemap =
    basemap.kind === "maplibre" && basemap.fallbackTileBasemapId
      ? getDromapBasemapConfig(basemap.fallbackTileBasemapId)
      : null;
  const mapLibreFallbackTileUrl =
    mapLibreFallbackBasemap?.kind === "tile"
      ? mapLibreFallbackBasemap.screenTileUrl ?? mapLibreFallbackBasemap.tileUrl
      : undefined;
  const screenTileUrl =
    basemap.kind === "tile" ? (basemap.screenTileUrl ?? basemap.tileUrl) : "";
  const isFullWorldWorkspace =
    currentMode === "edit" && isFullWorldWorkspaceBounds(workspaceBounds);
  const worldSnapshotBasemapId = useEditorWorldSnapshotStore(
    (state) => state.basemapId,
  );
  const worldSnapshotStatus = useEditorWorldSnapshotStore(
    (state) => state.status,
  );
  const shouldUseWorldSnapshot =
    isFullWorldWorkspace &&
    basemap.kind !== "solid" &&
    !workspaceNavigationUnlocked;
  const worldSnapshotFailedForActiveBasemap =
    shouldUseWorldSnapshot &&
    worldSnapshotBasemapId === basemap.id &&
    worldSnapshotStatus === "error";
  const shouldRenderLiveBasemap =
    !shouldUseWorldSnapshot || worldSnapshotFailedForActiveBasemap;
  const useCachedSatellite =
    shouldRenderLiveBasemap && basemap.id === "ign-satellite" &&
    currentMode === "edit" && workspaceBounds !== null;

  /**
   * « Sélectionner le monde » ne crée pas un mode d’affichage distinct : après
   * le cadrage automatique initial, le fond suit exactement le même zoom
   * graphique que pour une zone tracée manuellement.
   */
  const requestedLockedTileNativeZoom =
    currentMode === "edit" &&
    !workspaceNavigationUnlocked &&
    workspaceBasemapZoom !== null
      ? Math.floor(workspaceBasemapZoom)
      : undefined;
  const lockedTileNativeZoom =
    basemap.kind === "tile" && requestedLockedTileNativeZoom !== undefined
      ? Math.max(
          0,
          Math.min(
            requestedLockedTileNativeZoom,
            basemap.maxNativeZoom ?? basemap.maxZoom,
          ),
        )
      : undefined;
  const lockedMapLibreDetailZoom =
    currentMode === "edit" &&
    !workspaceNavigationUnlocked &&
    workspaceBasemapZoom !== null
      ? workspaceBasemapZoom
      : undefined;
  const workspaceLatLngBounds = useMemo(
    () => (workspaceBounds ? toLatLngBounds(workspaceBounds) : null),
    [workspaceBounds],
  );
  /**
   * Le mode « Zoom précis » est volontairement limité à l'affichage de
   * l'éditeur : quand il est actif, TileLayer/MapLibre reprennent leur détail
   * natif au zoom courant et la capture monde figée est remplacée par le fond
   * vivant. Les valeurs workspaceBasemapZoom / workspaceBasemapBaseZoom ne sont
   * pas modifiées : preview et export gardent donc exactement le rendu validé.
   */

  /**
   * Important : on ne borne pas TileLayer à la zone de travail.
   *
   * Leaflet ne charge déjà que les tuiles de la vue courante + keepBuffer.
   * Ajouter `bounds` sur TileLayer ne rend donc pas le fond beaucoup plus léger,
   * mais peut bloquer ou retarder des tuiles pendant les zooms fractionnaires et
   * les petits déplacements autour de la zone validée.
   *
   * Le chargement paresseux des objets/GeoJSON reste géré séparément par
   * workspace-object-loading.ts. Ici, on laisse les fonds classiques respirer
   * pour éviter les trous gris et les chargements tardifs.
   */

  return (
    <>
      <style>{`
        .leaflet-tile.dromap-basemap-tile {
          image-rendering: auto;
          transform: translateZ(0);
          backface-visibility: hidden;
        }

        /*
         * Les orthophotographies IGN sont des tuiles raster JPEG de 256 px.
         * Pendant un zoom fractionnaire ou un sur-zoom, les arrondis de
         * transformation du navigateur peuvent laisser apparaître une ligne
         * d'un pixel entre deux tuiles. On étire uniquement les tuiles
         * satellite d'un pixel vers la droite et le bas afin qu'elles se
         * chevauchent très légèrement, sans changer leur position ni le zoom.
         */
        .leaflet-tile.dromap-satellite-seamless-tile {
          width: 257px !important;
          height: 257px !important;
          max-width: none !important;
          max-height: none !important;
          outline: 1px solid transparent;
          backface-visibility: visible;
        }

        .leaflet-tile-pane,
        .leaflet-tile-container {
          will-change: transform;
        }

        .leaflet-container {
          -webkit-font-smoothing: antialiased;
          text-rendering: geometricPrecision;
        }
      `}</style>

      <MapContainer
        center={FRANCE_CENTER}
        zoom={6}
        {...EDIT_MAP_ZOOM_OPTIONS}
        zoomControl={false}
        scrollWheelZoom={true}
        touchZoom={true}
        maxBounds={CLASSIC_DOUBLE_WORLD_PANNABLE_BOUNDS}
        maxBoundsViscosity={0.85}
        worldCopyJump={false}
        className="dromap-editor-map h-full w-full"
        style={{ background: "#e5e7eb" }}
      >
        {useCachedSatellite && basemap.kind === "tile" ? (
          <CachedSatelliteTileLayer
            url={screenTileUrl}
            attribution={basemap.attribution}
            maxZoom={basemap.maxZoom}
            maxNativeZoom={basemap.maxNativeZoom}
            workspaceBounds={workspaceLatLngBounds}
          />
        ) : shouldRenderLiveBasemap && basemap.kind === "tile" ? (
          <TileLayer
            key={`${basemap.id}-${lockedTileNativeZoom ?? "auto"}-${screenTileUrl}-${isFullWorldWorkspace ? "single-world" : "wrapped"}`}
            attribution={basemap.attribution}
            url={screenTileUrl}
            // Le niveau natif reste verrouillé par maxNativeZoom, mais la couche
            // doit accepter le sur-zoom graphique courant. Sans cela, passer
            // d'un fond blanc très zoomé à un fond raster peut afficher un trou
            // ou forcer Leaflet à réduire le zoom.
            maxZoom={basemap.maxZoom}
            // Ne jamais forcer minNativeZoom sur le niveau verrouillé. Au remontage
            // d'un projet, MapContainer démarre brièvement au zoom initial (6) avant
            // que la vue sauvegardée soit restaurée. Avec minNativeZoom=18/19,
            // Leaflet tente alors de couvrir un viewport de zoom 6 avec des tuiles
            // natives de zoom 18/19, ce qui peut créer une quantité gigantesque de
            // tuiles et épuiser la mémoire. maxNativeZoom suffit à verrouiller le
            // niveau de détail maximal une fois la vue restaurée.
            maxNativeZoom={lockedTileNativeZoom ?? basemap.maxNativeZoom}
            crossOrigin="anonymous"
            detectRetina={false}
            updateWhenZooming
            updateWhenIdle={false}
            keepBuffer={6}
            updateInterval={70}
            noWrap={isFullWorldWorkspace}
            className={
              basemap.id === "ign-satellite"
                ? "dromap-basemap-tile dromap-satellite-seamless-tile"
                : "dromap-basemap-tile"
            }
          />
        ) : null}

        {shouldRenderLiveBasemap && basemap.kind === "maplibre" ? (
          <MapLibreBasemapLayer
            key={`${basemap.id}-${basemap.styleUrl}-${lockedMapLibreDetailZoom ?? "auto"}-${isFullWorldWorkspace ? "single-world" : "wrapped"}-${showBasemapLabels ? "labels" : "no-labels"}`}
            styleUrl={basemap.styleUrl}
            attribution={basemap.attribution}
            lockedNativeZoom={lockedMapLibreDetailZoom}
            animateLeafletZoom
            showTextLabels={showBasemapLabels}
            stackBasemapSymbols={stackBasemapSymbols}
            fallbackTileUrl={mapLibreFallbackTileUrl}
            fallbackTileMaxZoom={
              mapLibreFallbackBasemap?.kind === "tile"
                ? mapLibreFallbackBasemap.maxZoom
                : undefined
            }
            fallbackTileMaxNativeZoom={
              mapLibreFallbackBasemap?.kind === "tile"
                ? mapLibreFallbackBasemap.maxNativeZoom
                : undefined
            }
            renderWorldCopies={!isFullWorldWorkspace}
            singleWorldBounds={
              isFullWorldWorkspace && workspaceLatLngBounds
                ? workspaceLatLngBounds
                : undefined
            }
          />
        ) : null}

        {shouldUseWorldSnapshot ? (
          <WorldBasemapSnapshotLayer
            basemap={basemap}
            showBasemapLabels={showBasemapLabels}
            stackBasemapSymbols={stackBasemapSymbols}
          />
        ) : null}

        <BasemapAttributionControl basemap={basemap} />
        <BasemapBoundsMaskLayer />
        <BasemapBoundariesLayer
          boundaryOverlay={basemap.boundaryOverlay}
          renderBounds={
            currentMode === "edit" && workspaceLatLngBounds
              ? workspaceLatLngBounds
              : undefined
          }
        />

        <AdaptiveWheelZoomController />
        <FeatureDuplicationMapBridge />
        <FeatureVisualScaleBridge />
        <DroMapAiMapBridge />
        <WorkspaceInteractionGuard />
        <GeomanControls />
        <DrawingToolController />
        <DrawingToolPreviewLayer />
        <WorkspaceMaskLayer />
        <WorkspaceBoundsLayer />
        <EditorGeoJsonLayersRenderer />
        <FeaturesStoreRenderer />
        <FeaturesStyleSync />
        <FeatureLayerDeleteCommand />
        <SelectedFeatureMapInteractions />
        <FreehandLineToolLayer />
        <TraceLineToolLayer />
        <CurvedLineToolLayer />
        <FreehandZoneToolLayer />
        <ZoneFillToolLayer />
        <TextToolLayer />
        <SelectedFeatureHighlight />
        <SelectedFeatureEditHandles />
        <SelectedTextInlineEditor />
        <MapViewStateBridge />
        <MapContainerResizeObserver />
        <MapViewController />
        <PendingMapViewRestore />
        <MapPresentationReadyBridge onReady={onPresentationReady} />
      </MapContainer>
    </>
  );
}
