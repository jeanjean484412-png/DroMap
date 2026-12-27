"use client";

import { useLanguage } from "@/components/dromap-product/language-provider";
import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState, type ReactNode, Fragment, type CSSProperties } from "react";
import type L from "leaflet";
import {
  activateDromapEditorMap, deleteDromapEditorInset, registerValidatedInset, type DromapEditorProjectSnapshot,
} from "@/lib/dromap/editor-project-persistence";
import type { DromapMapView } from "@/lib/dromap/map-view";
import { getRenderableFeaturesForLayers } from "@/stores/editor-layers";
import { useEditorExportStore } from "@/stores/editor-export";
import { useEditorMapScopeStore } from "@/stores/editor-map-scope";
import { useEditorModeStore } from "@/stores/editor-mode";
import { useEditorWorkspaceStore } from "@/stores/editor-workspace";
import { MapDockButton } from "./map-dock-button";

const NavigableMap = dynamic(() => import("./export-leaflet-preview").then((module) => module.ExportLeafletPreview), { ssr: false });

type MapId = string | null;
const MAX_VISIBLE_INSETS = 6;
const buttonClass = "rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50";

function PaneSeparator({ axis, index, weights, onChange }: {
  axis: "x" | "y"; index: number; weights: number[]; onChange: (weights: number[]) => void;
}) {
  const { t } = useLanguage();
  const pointer = useRef<{ start: number; length: number; weights: number[] } | null>(null);
  const coordinate = (event: { clientX: number; clientY: number }) => axis === "x" ? event.clientX : event.clientY;
  function adjust(source: number[], units: number) {
    const next = [...source];
    const total = source[index] + source[index + 1];
    const first = Math.max(total * 0.15, Math.min(total * 0.85, source[index] + units));
    next[index] = first;
    next[index + 1] = total - first;
    onChange(next);
  }
  return <button type="button" aria-label={axis === "x" ? t("Redimensionner les vues des cartes") : t("Redimensionner les rangées de cartes")}
    className={`relative z-[950] shrink-0 touch-none bg-slate-300 hover:bg-teal-500 focus-visible:bg-teal-500 ${axis === "x" ? "w-2 cursor-col-resize" : "h-2 cursor-row-resize"}`}
    onPointerDown={(event) => {
      if (event.button !== 0) return;
      const box = event.currentTarget.parentElement?.getBoundingClientRect();
      if (!box) return;
      pointer.current = { start: coordinate(event), length: axis === "x" ? box.width : box.height, weights };
      event.currentTarget.setPointerCapture(event.pointerId);
    }}
    onPointerMove={(event) => {
      const current = pointer.current;
      if (current && current.length > 0) adjust(current.weights,
        (coordinate(event) - current.start) / current.length * current.weights.reduce((sum, weight) => sum + weight, 0));
    }}
    onLostPointerCapture={() => { pointer.current = null; }}
    onKeyDown={(event) => {
      const keys = axis === "x" ? ["ArrowLeft", "ArrowRight"] : ["ArrowUp", "ArrowDown"];
      if (!keys.includes(event.key)) return;
      event.preventDefault();
      adjust(weights, event.key === keys[0] ? -0.07 : 0.07);
    }} />;
}

function SecondaryMap({
  snapshot, view, onMove,
}: {
  snapshot: DromapEditorProjectSnapshot;
  view: DromapMapView | null;
  onMove: (view: DromapMapView) => void;
}) {
  const mapRef = useRef<L.Map>(null);
  const features = useMemo(() => getRenderableFeaturesForLayers(snapshot.features, snapshot.layers ?? [], {
    workspaceBounds: snapshot.workspaceBounds,
  }), [snapshot]);
  return <NavigableMap features={features} mapRef={mapRef} source={snapshot} navigation={{ view, onMove }} />;
}

export function InsetEditingWorkspace({
  renderEditor,
}: {
  renderEditor: (dock: ReactNode, renderMaps: (activeMap: ReactNode) => ReactNode) => ReactNode;
}) {
  const { t } = useLanguage();
  const insets = useEditorExportStore((state) => state.mapInsets);
  const { activeId, primary } = useEditorMapScopeStore();
  const zoneLocked = useEditorWorkspaceStore((state) => state.workspaceZoneEditLocked);
  const detailZoom = useEditorWorkspaceStore((state) => state.workspaceBasemapBaseZoom);
  const mode = useEditorModeStore((state) => state.currentMode);
  const [open, setOpen] = useState(false);
  const [multiple, setMultiple] = useState(false);
  const [sizes, setSizes] = useState<Record<string, number[]>>({});
  const [chosenIds, setChosenIds] = useState<MapId[]>([null]);
  const passiveViews = useRef(new Map<MapId, DromapMapView>());
  const cards: { id: MapId; label: string; snapshot: DromapEditorProjectSnapshot | null }[] = [
    { id: null, label: t("Carte principale"), snapshot: primary },
    ...insets.map((inset, index) => ({ id: inset.id, label: inset.title.trim() || t("Encart {0}", index + 1), snapshot: inset.map })),
  ];
  if (!cards.some((card) => card.id === activeId)) {
    cards.push({ id: activeId, label: t("Nouvel encart"), snapshot: null });
  }
  const visibleInsets = cards.filter((card) => card.id !== null && (card.id === activeId || (multiple && chosenIds.includes(card.id))));
  const allowed = new Set(visibleInsets.map((card) => card.id).sort((a, b) => Number(b === activeId) - Number(a === activeId)).slice(0, MAX_VISIBLE_INSETS));
  const visible = cards.filter((card) => card.id === null ? activeId === null || (multiple && chosenIds.includes(null)) : allowed.has(card.id));
  const rowLengths = visible.length < 4 ? [visible.length] : visible.length === 4 ? [2, 2] :
    visible.length === 5 ? [3, 2] : visible.length === 6 ? [3, 3] : [3, 2, 2];
  const rows = rowLengths.map((length, index) => {
    const offset = rowLengths.slice(0, index).reduce((sum, size) => sum + size, 0);
    return visible.slice(offset, offset + length);
  });
  const weights = (key: string, count: number) => sizes[key] ?? Array.from({ length: count }, () => 1);
  const resize = (key: string, values: number[]) => setSizes((state) => ({ ...state, [key]: values }));
  const rowKey = `rows-${visible.length}`;
  const rowWeights = weights(rowKey, rows.length);

  useEffect(() => {
    if (activeId && mode === "edit" && detailZoom !== null) registerValidatedInset();
  }, [activeId, mode, detailZoom]);

  useEffect(() => useEditorExportStore.subscribe((state, previous) => {
    if (state.isExportPanelOpen && !previous.isExportPanelOpen) activateDromapEditorMap(null);
  }), []);

  function activate(id: MapId, create = false) {
    if (id === activeId) return;
    if (multiple) setChosenIds((ids) => [...new Set([...ids, activeId, id])]);
    activateDromapEditorMap(id, create, passiveViews.current.get(id));
    passiveViews.current.delete(id);
  }

  function showMultiple(show: boolean) {
    setMultiple(show);
    if (!show) return;
    setChosenIds((ids) => {
      const shown = new Set([...ids, activeId]);
      if (shown.size === 1 && insets[0]) shown.add(insets[0].id);
      return [...shown];
    });
  }

  function setCardVisible(id: MapId, checked: boolean) {
    if (checked) {
      setChosenIds((ids) => [...new Set([...ids, activeId, id])]);
      return;
    }
    const next = visible.filter((card) => card.id !== id);
    if (next.length === 0) return;
    setChosenIds(next.map((card) => card.id));
    if (id === activeId) activateDromapEditorMap(next[0].id, false, passiveViews.current.get(next[0].id));
  }

  const dock = (
    <div className="pointer-events-none absolute right-4 top-[7.5rem] z-[1001]">
      <MapDockButton
        label={t("Encart")} aria-label={t("Encart")} aria-expanded={open} framedDetails
        onClick={() => setOpen(!open)}
        icon={<span className="grid size-7 place-items-center rounded-lg bg-teal-600 text-white">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" className="size-5">
            <rect x="3" y="4" width="18" height="16" rx="2" />
            <rect x="11" y="10" width="7" height="7" rx="1" />
          </svg>
        </span>}>
        {insets.length ? t("{0} carte{1}", insets.length, insets.length > 1 ? "s" : "") : t("Ajouter une carte")}
      </MapDockButton>
      {open ? (
        <div className="pointer-events-auto absolute right-0 mt-1 grid max-h-[50dvh] w-60 gap-2 overflow-auto rounded-xl border border-slate-300 bg-white p-2 text-xs shadow-lg">
          <button type="button" className={buttonClass} disabled={zoneLocked} onClick={() => {
            activate(crypto.randomUUID(), true);
            setOpen(false);
          }}>{t("Ajouter un encart")}</button>
          <label className="grid gap-1 font-semibold">
            {t("Carte à éditer")}
            <select className={buttonClass} value={activeId ?? ""} onChange={(event) => {
              activate(event.currentTarget.value || null);
              setOpen(false);
            }}>
              {cards.map(({ id, label }) => <option key={id ?? ""} value={id ?? ""}>{label}</option>)}
            </select>
          </label>
          <label className="flex items-center gap-2 px-1 text-slate-700">
            <input type="checkbox" checked={multiple} onChange={(event) => showMultiple(event.currentTarget.checked)} />
            {t("Afficher plusieurs cartes")}
          </label>
          {multiple ? (
            <fieldset className="grid gap-2 rounded-lg border border-slate-200 p-2">
              <legend className="px-1 font-semibold">{t("Cartes affichées · 6 encarts max.")}</legend>
              {cards.map(({ id, label }) => {
                const checked = visible.some((card) => card.id === id);
                return (
                  <label key={id ?? ""} className="flex items-center gap-2">
                    <input type="checkbox" checked={checked} disabled={(checked && visible.length === 1) || (!checked && id !== null && allowed.size >= MAX_VISIBLE_INSETS)}
                      onChange={(event) => setCardVisible(id, event.currentTarget.checked)} />
                    {label}
                  </label>
                );
              })}
            </fieldset>
          ) : null}
          {insets.length ? (
            <details className="rounded-lg border border-slate-200 p-2">
              <summary className="cursor-pointer font-semibold">{t("Supprimer un encart")}</summary>
              {insets.map((inset, index) => (
                <button key={inset.id} type="button" className="mt-1 block w-full rounded px-2 py-1 text-left text-red-700 hover:bg-red-50"
                  onClick={() => {
                    const name = inset.title.trim() || `Encart ${index + 1}`;
                    if (!window.confirm(t("Supprimer définitivement « {0} » de ce projet ?", name))) return;
                    deleteDromapEditorInset(inset.id);
                    setChosenIds((ids) => ids.filter((id) => id !== inset.id));
                    passiveViews.current.delete(inset.id);
                  }}>{t("Supprimer")} {inset.title.trim() || t("Encart {0}", index + 1)}</button>
              ))}
            </details>
          ) : null}
        </div>
      ) : null}
    </div>
  );

  return renderEditor(dock, (activeMap) => (
    <div data-map-grid className={`flex h-full min-h-0 min-w-0 flex-col ${visible.length > 1 ? "md:pr-[var(--dromap-inspector-width,0px)]" : ""}`}>
      {rows.map((row, rowIndex) => {
        const colKey = `columns-${visible.length}-${rowIndex}`;
        const colWeights = weights(colKey, row.length);
        return <Fragment key={rowIndex}>
          <div className="flex min-h-0 min-w-0" style={{ flex: rowWeights[rowIndex] }}>
            {row.map(({ id, label, snapshot }, column) => <Fragment key={id ?? "primary"}>
              <section aria-label={label} data-active-map={id === activeId}
                className="relative isolate min-h-0 min-w-0 overflow-hidden"
                style={{ flex: colWeights[column], ...(visible.length > 1 && { "--dromap-inspector-width": "0px" }) } as CSSProperties}>
                {id === activeId ? activeMap : snapshot ? (
                  <SecondaryMap snapshot={snapshot}
                    view={snapshot.mapView ?? null}
                    onMove={(view) => passiveViews.current.set(id, view)} />
                ) : null}
                {visible.length > 1 && id === activeId ? (
                  <div aria-hidden className="pointer-events-none absolute inset-0 z-[790] ring-4 ring-inset ring-teal-600" />
                ) : null}
                {visible.length > 1 || id !== null ? (
                  <button type="button" aria-pressed={id === activeId}
                    aria-label={t("Éditer {0}", label)}
                    className={`absolute bottom-8 left-1/2 -translate-x-1/2 z-[800] shadow-md ring-2 ring-white/80 max-w-[90%] truncate rounded-lg border px-3 py-1.5 text-xs font-bold ${id === activeId ? "border-teal-700 bg-teal-700 text-white" : "border-slate-300 bg-white text-slate-800"}`}
                    onClick={() => activate(id)}>
                    {id === activeId ? t("Carte active") : t("Cliquer pour éditer")} · {label}
                  </button>
                ) : null}
              </section>
              {column < row.length - 1 ? <PaneSeparator axis="x" index={column} weights={colWeights} onChange={(value) => resize(colKey, value)} /> : null}
            </Fragment>)}
          </div>
          {rowIndex < rows.length - 1 ? <PaneSeparator axis="y" index={rowIndex} weights={rowWeights} onChange={(value) => resize(rowKey, value)} /> : null}
        </Fragment>;
      })}
    </div>
  ));
}
