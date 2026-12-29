"use client";

import { useLanguage } from "@/components/dromap-product/language-provider";
import { useEffect, useId, useMemo, useRef, useState } from "react";

import { useDromapProductRuntime } from "@/components/dromap-product/product-runtime";
import { useEditorBasemapStore } from "@/stores/editor-basemap";
import { useEditorExportStore } from "@/stores/editor-export";
import { useEditorWorkspaceStore } from "@/stores/editor-workspace";
import { BASEMAP_RENDER_RESTRICTION } from "./basemap-labels-button";
import { ColorPicker } from "./color-picker";
import { MapDockButton } from "./map-dock-button";
import {
  bringFloatingPanelToFront,
  getInitialFloatingPanelZIndex,
} from "./floating-panel-z-index";

import {
  DROMAP_BASEMAP_MENU_SECTIONS,
  DEFAULT_BASEMAP_ZONE_COLOR,
  dromapBasemapHasCountryNeighborContext,
  getDromapBasemapConfig,
  isDromapBasemapId,
  supportsDromapBasemapZoneColor,
  type DromapBasemapConfig,
  type DromapBasemapId,
  type DromapBasemapMenuItem,
  type DromapBasemapMenuSection,
} from "@/lib/dromap/basemap";

type BasemapChoice = {
  basemapId: DromapBasemapId;
  label: string;
  description: string;
  showLabels?: boolean;
  path?: string;
};

type BasemapSearchResult = BasemapChoice & {
  searchText: string;
};

type BasemapMenuPath = {
  sectionId: string;
  groupIds: string[];
};

function normalizeSearchText(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function getBasemapMenuItemKey(item: DromapBasemapMenuItem, index: number) {
  if (item.type === "basemap") {
    return `basemap-${item.basemapId}-${index}`;
  }

  return `group-${item.id}-${index}`;
}

function getBasemapChoices(
  item: Extract<DromapBasemapMenuItem, { type: "basemap" }>,
): BasemapChoice[] {
  if (!isDromapBasemapId(item.basemapId)) return [];

  const basemap = getDromapBasemapConfig(item.basemapId);
  const choice = {
    basemapId: item.basemapId,
    label: item.label ?? basemap.label,
    description: item.description ?? basemap.description,
  };

  if (basemap.kind !== "maplibre") return [choice];

  return [
    { ...choice, showLabels: true },
    {
      ...choice,
      label: `${choice.label} sans écritures`,
      description: "Masque les noms et pictogrammes du fond.",
      showLabels: false,
    },
  ];
}

function collectBasemapSearchResults(
  items: DromapBasemapMenuItem[],
  path: string[] = [],
): BasemapSearchResult[] {
  const results: BasemapSearchResult[] = [];

  for (const item of items) {
    if (item.type === "group") {
      results.push(
        ...collectBasemapSearchResults(item.items, [...path, item.label]),
      );
      continue;
    }

    const pathLabel = path.join(" › ");
    for (const choice of getBasemapChoices(item)) {
      const basemap = getDromapBasemapConfig(choice.basemapId);
      results.push({
        ...choice,
        path: pathLabel,
        searchText: normalizeSearchText(
          `${pathLabel} ${choice.label} ${choice.description} ${basemap.label} ${basemap.description}`,
        ),
      });
    }
  }

  return results;
}

function collectDefaultOpenGroupIds(items: DromapBasemapMenuItem[]): string[] {
  const groupIds: string[] = [];

  for (const item of items) {
    if (item.type !== "group") {
      continue;
    }

    if (item.defaultOpen) {
      groupIds.push(item.id);
    }

    groupIds.push(...collectDefaultOpenGroupIds(item.items));
  }

  return groupIds;
}

function findBasemapPathInItems(
  items: DromapBasemapMenuItem[],
  basemapId: DromapBasemapId,
  groupIds: string[] = [],
): string[] | null {
  for (const item of items) {
    if (item.type === "basemap") {
      if (item.basemapId === basemapId) {
        return groupIds;
      }

      continue;
    }

    const foundPath = findBasemapPathInItems(item.items, basemapId, [
      ...groupIds,
      item.id,
    ]);

    if (foundPath) {
      return foundPath;
    }
  }

  return null;
}

function findBasemapPath(basemapId: DromapBasemapId): BasemapMenuPath | null {
  for (const section of DROMAP_BASEMAP_MENU_SECTIONS) {
    const groupIds = findBasemapPathInItems(section.items, basemapId);

    if (groupIds) {
      return {
        sectionId: section.id,
        groupIds,
      };
    }
  }

  return null;
}

function getInitialOpenGroupIds(section: DromapBasemapMenuSection) {
  return new Set(collectDefaultOpenGroupIds(section.items));
}

const WORLD_SOLID_BASEMAP_IDS = new Set<DromapBasemapId>([
  "blank-white",
  "white-borders",
  "white-borders-basic",
]);

function isWorldSolidBasemap(basemapId: DromapBasemapId) {
  return WORLD_SOLID_BASEMAP_IDS.has(basemapId);
}

function isWhiteBasemap(basemapId: DromapBasemapId) {
  return getDromapBasemapConfig(basemapId).kind === "solid";
}

function shouldAutoWorkspaceForWhiteBasemap(basemapId: DromapBasemapId) {
  const basemap = getDromapBasemapConfig(basemapId);

  return (
    basemap.kind === "solid" &&
    Boolean(basemap.boundaryOverlay) &&
    !isWorldSolidBasemap(basemapId)
  );
}

const BASEMAP_PREVIEW_IMAGES: Partial<Record<DromapBasemapId, string>> = {
  "openfreemap-liberty": "/basemap-nantes-classic.webp",
  "openfreemap-positron": "/basemap-nantes-light.webp",
  "ign-plan": "/basemap-nantes-ign.webp",
  "ign-plan-raster": "/basemap-nantes-ign.webp",
  "ign-satellite": "/basemap-nantes-satellite.webp",
};

export function BasemapThumbnailCredits() {
  const { t } = useLanguage();
  return (
    <p className="mt-3 text-[10px] leading-relaxed text-slate-600 [&_a]:underline [&_a]:underline-offset-2">
      {t("Captures de Nantes · ©")} <a href="https://openfreemap.org/" target="_blank" rel="noreferrer">{t("OpenFreeMap")}</a> · ©{" "}
      <a href="https://www.openmaptiles.org/" target="_blank" rel="noreferrer">{t("OpenMapTiles")}</a> · ©{" "}
      <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">{t("OpenStreetMap")}</a> · ©{" "}
      <a href="https://www.ign.fr/" target="_blank" rel="noreferrer">IGN</a> {t("/ Géoplateforme · Fonds blancs")}{" "}
      <a href="https://www.naturalearthdata.com/" target="_blank" rel="noreferrer">{t("Natural Earth")}</a> et{" "}
      <a href="https://github.com/gregoiredavid/france-geojson" target="_blank" rel="noreferrer">{t("France GeoJSON")}</a>
    </p>
  );
}

function WhiteBasemapVectorPreview({
  source = "/basemap-france-regions-preview.svg",
  zoneColor = DEFAULT_BASEMAP_ZONE_COLOR,
}: {
  source?: string;
  zoneColor?: string;
}) {
  const filterId = useId();

  return (
    <svg
      viewBox="0 0 160 104"
      className="h-full w-full"
      aria-hidden="true"
      preserveAspectRatio="xMidYMid meet"
    >
      <defs>
        <filter id={filterId} colorInterpolationFilters="sRGB">
          <feColorMatrix in="SourceGraphic" type="luminanceToAlpha" />
          <feComponentTransfer result="zoneMask">
            <feFuncA type="linear" slope="2" intercept="-1" />
          </feComponentTransfer>
          <feFlood floodColor={zoneColor} />
          <feComposite in2="zoneMask" operator="in" />
          <feComposite in2="SourceGraphic" operator="over" />
        </filter>
      </defs>
      <rect width="160" height="104" fill="white" />
      <image
        href={source}
        width="160"
        height="104"
        filter={zoneColor === DEFAULT_BASEMAP_ZONE_COLOR ? undefined : `url(#${filterId})`}
      />
    </svg>
  );
}

function WhiteBasemapFranceExample() {
  const { t } = useLanguage();
  return (
    <div className="mb-3 rounded-xl border border-slate-200 bg-slate-50 p-2.5">
      <div className="flex items-center gap-3">
        <span
          className="relative block h-20 w-28 shrink-0 overflow-hidden rounded-lg border border-slate-300 bg-white shadow-inner"
          aria-hidden="true"
        >
          <WhiteBasemapVectorPreview />
          <span className="pointer-events-none absolute inset-0 ring-1 ring-inset ring-white/60" />
        </span>
        <span className="min-w-0">
          <span className="block text-xs font-semibold uppercase tracking-wide text-slate-500">
            {t("Aperçu des fonds blancs")}
          </span>
          <span className="mt-1 block text-sm font-semibold text-slate-900">
            {t("France et ses régions")}
          </span>
          <span className="mt-1 block text-xs leading-snug text-slate-500">
            {t("Le rendu reste blanc et épuré ; seules les frontières affichées changent selon le fond choisi.")}
          </span>
        </span>
      </div>
    </div>
  );
}

function BasemapSolidPreview(input: { basemap: DromapBasemapConfig; zoneColor?: string }) {
  if (supportsDromapBasemapZoneColor(input.basemap)) {
    return (
      <WhiteBasemapVectorPreview
        source={`/basemap-thumbnails/${input.basemap.id}.svg`}
        zoneColor={input.zoneColor}
      />
    );
  }

  const background =
    input.basemap.kind === "solid"
      ? input.basemap.background
      : input.basemap.exportBackground;

  return (
    <svg
      viewBox="0 0 120 76"
      className="h-full w-full"
      aria-hidden="true"
      preserveAspectRatio="xMidYMid slice"
    >
      <rect width="120" height="76" fill={background} />
      <path
        d="M14 60 L34 39 L48 49 L65 23 L82 41 L101 17"
        fill="none"
        stroke="#e2e8f0"
        strokeWidth="1.3"
        strokeDasharray="4 4"
      />
    </svg>
  );
}

export function BasemapPreviewThumbnail(input: {
  basemapId: DromapBasemapId;
  compact?: boolean;
  zoneColor?: string;
  sizeClassName?: string;
}) {
  const basemap = getDromapBasemapConfig(input.basemapId);
  const previewImageUrl = BASEMAP_PREVIEW_IMAGES[input.basemapId];
  const sizeClassName = input.sizeClassName ?? (input.compact ? "h-10 w-16" : "h-16 w-24");
  const zoneColor = supportsDromapBasemapZoneColor(basemap) ? input.zoneColor : undefined;

  return (
    <span
      className={`relative block ${sizeClassName} shrink-0 overflow-hidden rounded-lg border border-slate-300 bg-white shadow-inner`}
      aria-hidden="true"
    >
      {previewImageUrl ? (
        <>
          <BasemapSolidPreview basemap={basemap} />
          <span
            className="absolute inset-0 bg-cover bg-center"
            style={{ backgroundImage: `url(${previewImageUrl})` }}
          />
        </>
      ) : (
        <BasemapSolidPreview basemap={basemap} zoneColor={zoneColor} />
      )}
      <span className="pointer-events-none absolute inset-0 ring-1 ring-inset ring-white/40" />
    </span>
  );
}

type LeafletBoundsLike = {
  getSouth(): number;
  getWest(): number;
  getNorth(): number;
  getEast(): number;
};

const WORKSPACE_MIN_LAT = -85.05112878;
const WORKSPACE_MAX_LAT = 85.05112878;
const WORKSPACE_MIN_LNG = -240;
const WORKSPACE_MAX_LNG = 240;

function clampNumber(value: number, min: number, max: number) {
  if (!Number.isFinite(value)) {
    return 0;
  }

  return Math.min(Math.max(value, min), max);
}

function createWorkspaceBoundsAroundBasemap(bounds: LeafletBoundsLike) {
  const rawSouth = bounds.getSouth();
  const rawWest = bounds.getWest();
  const rawNorth = bounds.getNorth();
  const rawEast = bounds.getEast();
  const south = Math.min(rawSouth, rawNorth);
  const north = Math.max(rawSouth, rawNorth);
  const west = Math.min(rawWest, rawEast);
  const east = Math.max(rawWest, rawEast);
  const latSpan = Math.max(0.000001, north - south);
  const lngSpan = Math.max(0.000001, east - west);

  /**
   * Petite marge visuelle : la zone de travail entoure le pays/continent au
   * lieu de coller exactement aux frontières. Elle reste volontairement
   * modérée pour ne pas recréer de grandes zones vides.
   */
  const latPadding = Math.min(10, Math.max(0.15, latSpan * 0.05));
  const lngPadding = Math.min(10, Math.max(0.15, lngSpan * 0.05));

  return {
    southWest: {
      lat: clampNumber(
        south - latPadding,
        WORKSPACE_MIN_LAT,
        WORKSPACE_MAX_LAT,
      ),
      lng: clampNumber(west - lngPadding, WORKSPACE_MIN_LNG, WORKSPACE_MAX_LNG),
    },
    northEast: {
      lat: clampNumber(
        north + latPadding,
        WORKSPACE_MIN_LAT,
        WORKSPACE_MAX_LAT,
      ),
      lng: clampNumber(east + lngPadding, WORKSPACE_MIN_LNG, WORKSPACE_MAX_LNG),
    },
  };
}

export function BasemapControls() {
  const { t } = useLanguage();
  const { enabled, capabilities, requestRestriction } = useDromapProductRuntime();
  const canCustomizeLabels = !enabled || capabilities.canCustomizeBasemapRender;
  const showBasemapLabels = useEditorExportStore((state) => state.showBasemapLabels);
  const setShowBasemapLabels = useEditorExportStore((state) => state.setShowBasemapLabels);
  const [hasMounted, setHasMounted] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const [activeSectionId, setActiveSectionId] = useState(
    DROMAP_BASEMAP_MENU_SECTIONS[0]?.id ?? "classic",
  );
  const [openGroupIds, setOpenGroupIds] = useState<Set<string>>(
    () =>
      new Set(
        collectDefaultOpenGroupIds(
          DROMAP_BASEMAP_MENU_SECTIONS[0]?.items ?? [],
        ),
      ),
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [hasOpenedMenuOnce, setHasOpenedMenuOnce] = useState(false);
  const [panelZIndex, setPanelZIndex] = useState(
    getInitialFloatingPanelZIndex(),
  );
  const menuScrollRef = useRef<HTMLDivElement | null>(null);
  const menuScrollTopRef = useRef(0);

  const basemapId = useEditorBasemapStore((state) => state.basemapId);
  const setBasemapId = useEditorBasemapStore((state) => state.setBasemapId);
  const basemapZoneColor = useEditorBasemapStore((state) => state.basemapZoneColor);
  const setBasemapZoneColor = useEditorBasemapStore((state) => state.setBasemapZoneColor);
  const showCountryNeighborContext = useEditorBasemapStore(
    (state) => state.showCountryNeighborContext,
  );
  const setShowCountryNeighborContext = useEditorBasemapStore(
    (state) => state.setShowCountryNeighborContext,
  );
  const workspaceBounds = useEditorWorkspaceStore(
    (state) => state.workspaceBounds,
  );

  useEffect(() => {
    setHasMounted(true);
  }, []);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    const animationFrame = window.requestAnimationFrame(() => {
      if (menuScrollRef.current) {
        menuScrollRef.current.scrollTop = menuScrollTopRef.current;
      }
    });

    return () => window.cancelAnimationFrame(animationFrame);
  }, [isOpen]);

  const selectedBasemap = getDromapBasemapConfig(basemapId);
  const hasToggleableLabels = selectedBasemap.kind === "maplibre";
  const activeBasemapLabel = hasToggleableLabels && !showBasemapLabels
    ? `${t(selectedBasemap.label)} ${t("sans écritures")}`
    : t(selectedBasemap.label);
  const selectedBasemapHidesPreview =
    isWhiteBasemap(basemapId) && basemapId !== "blank-white";
  const activeSection =
    DROMAP_BASEMAP_MENU_SECTIONS.find(
      (section) => section.id === activeSectionId,
    ) ?? DROMAP_BASEMAP_MENU_SECTIONS[0];

  const allSearchResults = useMemo(
    () =>
      DROMAP_BASEMAP_MENU_SECTIONS.flatMap((section) =>
        collectBasemapSearchResults(section.items, [section.label]),
      ),
    [],
  );
  const normalizedSearchQuery = normalizeSearchText(searchQuery);
  const searchResults = normalizedSearchQuery
    ? allSearchResults.filter((result) =>
        result.searchText.includes(normalizedSearchQuery),
      )
    : [];

  if (!hasMounted) {
    return null;
  }

  function openBasemapMenu() {
    if (!hasOpenedMenuOnce) {
      const selectedPath = findBasemapPath(basemapId);
      const nextSectionId = selectedPath?.sectionId ?? activeSectionId;
      const nextSection =
        DROMAP_BASEMAP_MENU_SECTIONS.find(
          (section) => section.id === nextSectionId,
        ) ?? DROMAP_BASEMAP_MENU_SECTIONS[0];

      setActiveSectionId(nextSection.id);
      setOpenGroupIds(getInitialOpenGroupIds(nextSection));
      setHasOpenedMenuOnce(true);
    }

    setPanelZIndex(bringFloatingPanelToFront());
    setIsOpen(true);
  }

  function rememberMenuScroll() {
    menuScrollTopRef.current = menuScrollRef.current?.scrollTop ?? 0;
  }

  function resetMenuScroll() {
    menuScrollTopRef.current = 0;
    if (menuScrollRef.current) {
      menuScrollRef.current.scrollTop = 0;
    }
  }

  async function chooseBasemap({ basemapId: nextBasemapId, showLabels }: BasemapChoice) {
    if (showLabels === false && !canCustomizeLabels) {
      requestRestriction(BASEMAP_RENDER_RESTRICTION);
      return;
    }

    rememberMenuScroll();
    if (showLabels !== undefined) {
      setShowBasemapLabels(showLabels);
      if (nextBasemapId === basemapId) {
        setIsOpen(false);
        return;
      }
    }

    const nextBasemap = getDromapBasemapConfig(nextBasemapId);
    const hasExistingWorkspace = workspaceBounds !== null;

    /**
     * Une zone déjà créée appartient au projet, pas au fond de carte.
     *
     * Changer de fond ne doit donc jamais :
     * - remplacer ses coordonnées ;
     * - relancer sa validation ;
     * - demander un fitBounds ;
     * - modifier le centre ou le niveau de zoom actuellement affiché.
     *
     * La création automatique d'une zone autour d'un fond blanc pays,
     * continent ou région reste disponible uniquement lorsqu'aucune zone de
     * travail n'existe encore.
     */
    const shouldAutoWorkspace =
      !hasExistingWorkspace &&
      shouldAutoWorkspaceForWhiteBasemap(nextBasemapId);
    const shouldPreserveCurrentWorkspaceView = hasExistingWorkspace;

    setBasemapId(nextBasemapId, {
      fit: !shouldPreserveCurrentWorkspaceView && !shouldAutoWorkspace,
    });
    setIsOpen(false);

    if (!shouldAutoWorkspace) {
      return;
    }

    try {
      const { getBasemapViewportBounds } =
        await import("./basemap-viewport-bounds");
      const bounds = await getBasemapViewportBounds(nextBasemap);

      if (!bounds.isValid()) {
        return;
      }

      const nextWorkspaceBounds = createWorkspaceBoundsAroundBasemap(bounds);
      const workspaceStore = useEditorWorkspaceStore.getState();

      workspaceStore.setWorkspaceBounds(nextWorkspaceBounds);
      workspaceStore.validateWorkspaceZone();
    } catch (error) {
      console.warn(
        "Impossible de créer automatiquement la zone de travail du fond sélectionné.",
        error,
      );
    }
  }

  function activateSection(section: DromapBasemapMenuSection) {
    resetMenuScroll();
    setActiveSectionId(section.id);
    setSearchQuery("");
    setOpenGroupIds(getInitialOpenGroupIds(section));
  }

  function toggleGroup(groupId: string, open: boolean) {
    setOpenGroupIds((currentGroupIds) => {
      const nextGroupIds = new Set(currentGroupIds);

      if (open) {
        nextGroupIds.add(groupId);
      } else {
        nextGroupIds.delete(groupId);
      }

      return nextGroupIds;
    });
  }

  function renderBasemapButton(choice: BasemapChoice) {
    const { basemapId: nextBasemapId, label, description, path, showLabels } = choice;
    const isSelected =
      nextBasemapId === basemapId &&
      (showLabels === undefined || showLabels === showBasemapLabels);
    const isLocked = showLabels === false && !canCustomizeLabels;
    const showIndividualPreview =
      showLabels !== false &&
      (!isWhiteBasemap(nextBasemapId) || nextBasemapId === "blank-white");

    return (
      <button
        key={`${nextBasemapId}-${label}-${path ?? ""}`}
        type="button"
        onClick={() => chooseBasemap(choice)}
        aria-current={isSelected ? "true" : undefined}
        className={`w-full rounded-xl border px-3 py-2 text-left transition ${
          isSelected
            ? "border-teal-300 bg-teal-50 text-teal-950 shadow-sm"
            : "border-slate-200 bg-white text-slate-800 hover:border-slate-300 hover:bg-slate-50"
        }`}
      >
        <span
          className={`flex ${
            showIndividualPreview ? "items-center gap-3" : "items-start"
          }`}
        >
          {showIndividualPreview ? (
            <BasemapPreviewThumbnail basemapId={nextBasemapId} />
          ) : null}
          <span className="min-w-0 flex-1">
            {path ? (
              <span className="mb-0.5 block truncate text-[10px] font-medium uppercase tracking-wide text-slate-400">
                {path.split(" / ").map(part => t(part)).join(" / ")}
              </span>
            ) : null}
            <span className="block text-sm font-semibold">
              {showLabels === false ? `${t(label.replace(/ sans écritures$/, ""))} ${t("sans écritures")}` : t(label)}
              {isLocked ? (
                <span className="ml-2 text-xs font-medium text-slate-500">
                  <span aria-hidden="true">🔒</span> {t("Plus ou Pro")}
                </span>
              ) : null}
            </span>
            <span className="mt-0.5 block text-xs leading-snug text-slate-500">
              {t(description)}
            </span>
          </span>
        </span>
      </button>
    );
  }

  function renderMenuItem(item: DromapBasemapMenuItem, depth = 0, index = 0) {
    if (item.type === "basemap") {
      return getBasemapChoices(item).map(renderBasemapButton);
    }

    return (
      <details
        key={getBasemapMenuItemKey(item, index)}
        open={openGroupIds.has(item.id)}
        onToggle={(event) => toggleGroup(item.id, event.currentTarget.open)}
        className="rounded-xl border border-slate-200 bg-slate-50/70"
      >
        <summary className="cursor-pointer select-none rounded-xl px-3 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-100">
          {t(item.label)}
          {item.description ? (
            <span className="mt-0.5 block pr-2 text-xs font-normal leading-snug text-slate-500">
              {t(item.description ?? "")}
            </span>
          ) : null}
        </summary>
        <div className="space-y-2 px-2 pb-2">
          {item.items.map((childItem, childIndex) =>
            renderMenuItem(childItem, depth + 1, childIndex),
          )}
        </div>
      </details>
    );
  }

  return (
    <section
      data-dromap-basemap-control="true"
      className="absolute right-4 top-4 flex items-center gap-2 text-sm"
      style={{ zIndex: panelZIndex }}
      onMouseDown={(event) => {
        event.stopPropagation();
        setPanelZIndex(bringFloatingPanelToFront());
      }}
      onFocusCapture={() => setPanelZIndex(bringFloatingPanelToFront())}
      onClick={(event) => event.stopPropagation()}
      onDoubleClick={(event) => event.stopPropagation()}
      onPointerDown={(event) => event.stopPropagation()}
      onTouchStart={(event) => event.stopPropagation()}
      onWheel={(event) => event.stopPropagation()}
    >
      {!isOpen ? (
        <>
          {supportsDromapBasemapZoneColor(selectedBasemap) && (
            <ColorPicker
              value={basemapZoneColor}
              onChange={setBasemapZoneColor}
              label={t("Couleur par défaut des zones")}
              ariaLabel="Couleur par défaut des zones du fond blanc"
            />
          )}
        <MapDockButton
          onClick={openBasemapMenu}
          aria-expanded={isOpen}
          aria-label={t("Fond de carte")}
          aria-description={activeBasemapLabel}
          label={t("Fond de carte")}
          framedDetails
          className="origin-right border-emerald-200 text-emerald-800 motion-safe:transition-[scale] motion-safe:hover:scale-[1.025]"
          icon={
            <span className="grid size-7 place-items-center rounded-lg bg-emerald-600 text-white">
              <svg
                aria-hidden="true"
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="m3 6 5-2 8 2 5-2v14l-5 2-8-2-5 2V6Z" />
                <path d="M8 4v14M16 6v14" />
              </svg>
            </span>
          }
        >
          {activeBasemapLabel}
        </MapDockButton>
        </>
      ) : (
        <div
          ref={menuScrollRef}
          onScroll={rememberMenuScroll}
          className="dromap-window max-h-[calc(100dvh-2rem)] w-[440px] max-w-[calc(100vw-2rem)] overflow-y-auto overscroll-contain border border-slate-200 bg-white/95 p-3 backdrop-blur"
        >
          <div className="mb-3 flex items-start justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              {!selectedBasemapHidesPreview && (!hasToggleableLabels || showBasemapLabels) ? (
                <BasemapPreviewThumbnail basemapId={basemapId} />
              ) : null}
              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  {t("Fond actif")}
                </p>
                <p className="mt-0.5 truncate font-semibold text-slate-950">
                  {activeBasemapLabel}
                </p>
                <p className="mt-1 text-xs leading-snug text-slate-500">
                  {t(selectedBasemap.description)}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                rememberMenuScroll();
                setIsOpen(false);
              }}
              className="shrink-0 rounded-lg border border-slate-200 px-2 py-1 text-xs font-semibold text-slate-600 transition hover:border-slate-300 hover:bg-slate-50"
            >
              {t("Fermer")}
            </button>
          </div>

          {hasToggleableLabels ? (
            <label className="mb-3 flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-left has-[:enabled]:cursor-pointer has-[:enabled]:hover:bg-slate-100">
              <input
                type="checkbox"
                checked={showBasemapLabels}
                disabled={!canCustomizeLabels}
                onChange={(event) => setShowBasemapLabels(event.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 accent-teal-600"
              />
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-slate-900">
                  {t("Afficher les écritures du fond")}
                </span>
                {!canCustomizeLabels ? (
                  <span className="block text-xs text-slate-500">
                    {t("Réglage disponible avec Plus ou Pro.")}
                  </span>
                ) : null}
              </span>
            </label>
          ) : null}

          {supportsDromapBasemapZoneColor(selectedBasemap) && (
            <div className="mb-3 flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5">
              <span className="text-sm font-semibold text-slate-900">{t("Couleur par défaut des zones")}</span>
              <ColorPicker value={basemapZoneColor} onChange={setBasemapZoneColor} ariaLabel="Couleur par défaut des zones du fond blanc" />
            </div>
          )}

          {dromapBasemapHasCountryNeighborContext(selectedBasemap) ? (
            <label className="mb-3 flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-left transition hover:border-slate-300 hover:bg-slate-100">
              <input
                type="checkbox"
                checked={showCountryNeighborContext}
                onChange={(event) =>
                  setShowCountryNeighborContext(event.target.checked)
                }
                className="mt-0.5 h-4 w-4 shrink-0 accent-teal-600"
              />
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-slate-900">
                  {t("Afficher les pays voisins")}
                </span>
                <span className="mt-0.5 block text-xs leading-snug text-slate-500">
                  {t("Montre seulement le début du contour des pays qui touchent directement le pays choisi, sans afficher leurs frontières internes ni leur territoire entier.")}
                </span>
              </span>
            </label>
          ) : null}

          <input
            value={searchQuery}
            onChange={(event) => {
              resetMenuScroll();
              setSearchQuery(event.target.value);
            }}
            placeholder={t("Rechercher un pays ou un fond…")}
            className="mb-3 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-teal-500 focus:ring-2 focus:ring-teal-100"
          />

          {normalizedSearchQuery ? (
            <div className="space-y-2 pr-1">
              {searchResults.length > 0 ? (
                searchResults.slice(0, 80).map(renderBasemapButton)
              ) : (
                <p className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-4 text-center text-xs text-slate-500">
                  {t("Aucun fond trouvé.")}
                </p>
              )}
            </div>
          ) : (
            <>
              <div className="mb-3 flex gap-2 rounded-xl bg-slate-100 p-1">
                {DROMAP_BASEMAP_MENU_SECTIONS.map((section) => {
                  const isActive = section.id === activeSection.id;

                  return (
                    <button
                      key={section.id}
                      type="button"
                      onClick={() => activateSection(section)}
                      className={`flex-1 rounded-lg px-2 py-1.5 text-xs font-semibold transition ${
                        isActive
                          ? "bg-white text-slate-950 shadow-sm"
                          : "text-slate-500 hover:text-slate-800"
                      }`}
                    >
                      {t(section.label)}
                    </button>
                  );
                })}
              </div>

              {activeSection.id === "white-vector" ? (
                <WhiteBasemapFranceExample />
              ) : null}

              <p className="mb-2 text-xs leading-snug text-slate-500">
                {t(activeSection.description ?? "")}
              </p>

              <div className="space-y-2 pr-1">
                {activeSection.items.map((item, index) =>
                  renderMenuItem(item, 0, index),
                )}
              </div>
            </>
          )}
          <BasemapThumbnailCredits />
        </div>
      )}
    </section>
  );
}
