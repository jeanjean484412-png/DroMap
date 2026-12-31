"use client";

import { groupGeoJsonLayers, groupGeoJsonLayer, geoAttribute } from "./geojson-clusters";
import { getGeoJsonLayerLoadedDisplayData, getRenderableGeoJsonLayers, useEditorGeoJsonLayersStore, type DromapGeoJsonLayer } from "@/stores/editor-geojson-layers";
import type { GeoClusterFilter } from "@/lib/dromap/marker-clusters";
import { ColorPicker } from "./color-picker";
import { getFeatureMapLabelAnchor } from "./feature-map-labels";
import { useEffect, useId, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useLanguage } from "@/components/dromap-product/language-provider";
import { clusterDefaults, clusterView, clusterShapes, type ClusterSettings } from "@/lib/dromap/marker-clusters";
import type { DroMapFeature } from "@/lib/dromap/feature";
import { useDromapProductStore } from "@/stores/dromap-product";
import { useEditorExportStore } from "@/stores/editor-export";
import { useEditorFeaturesStore } from "@/stores/editor-features";
import { isDromapFeatureLoadedInWorkspace } from "@/lib/dromap/workspace-object-loading";
import { useEditorLayersStore, isFeatureLayerVisible, getFeatureLayerOpacity } from "@/stores/editor-layers";
import { useEditorWorkspaceStore } from "@/stores/editor-workspace";
import { useEditorMapViewStore } from "@/stores/editor-map-view";
import { useEditorMapScopeStore } from "@/stores/editor-map-scope";
import { useEditorSelectionStore } from "@/stores/editor-selection";

export function useGroupedGeoJsonLayers(layers: DromapGeoJsonLayer[], ignore = false) {
  const inset = useEditorMapScopeStore(s => s.activeId);
  const settings = useEditorExportStore(s => ignore || inset || !s.markerClusters?.enabled ? undefined : s.markerClusters);
  const bounds = useEditorWorkspaceStore(s => s.workspaceBounds);
  return useMemo(() => groupGeoJsonLayers(layers, settings, bounds), [layers, settings, bounds]);
}

export function useClusterView(features: DroMapFeature[]) {
  const layers = useEditorGeoJsonLayersStore(s => s.geoJsonLayers);
  const geo = useGroupedGeoJsonLayers(layers);
  const inset = useEditorMapScopeStore(s => s.activeId);
  const settings = useEditorExportStore(s => inset ? undefined : s.markerClusters);
  const zoom = useEditorMapViewStore(s => settings?.enabled ? s.currentView?.zoom : undefined);
  return useMemo(() => ({
    ...clusterView(features, settings, zoom ?? 5, geo.points),
    geoJsonLayers: geo.layers,
  }), [features, settings, zoom, geo]);
}

function GeoLayerChoice({ layer, filter, onChange }: {
  layer: DromapGeoJsonLayer;
  filter: GeoClusterFilter;
  onChange: (filter: GeoClusterFilter) => void;
}) {
  const { t } = useLanguage();
  const bounds = useEditorWorkspaceStore(state => state.workspaceBounds);
  const valuesId = useId();
  const features = getGeoJsonLayerLoadedDisplayData(layer, bounds).features;
  const attributes = useMemo(() => {
    if (!filter.enabled) return [];
    const keys = new Set<string>();
    for (const feature of features) {
      for (const [key, value] of Object.entries(feature.properties)) {
        if (geoAttribute(value) !== undefined) keys.add(key);
      }
    }
    return [...keys].sort();
  }, [features, filter.enabled]);
  const values = useMemo(() => {
    const suggestions = new Set<string>();
    if (filter.attribute) for (const feature of features) {
      const value = geoAttribute(feature.properties[filter.attribute]);
      if (value !== undefined) suggestions.add(value);
      if (suggestions.size === 200) break;
    }
    return [...suggestions].sort();
  }, [features, filter.attribute]);
  const total = filter.enabled ? groupGeoJsonLayer(layer, filter, bounds).points.length : 0;
  const count = total === 1 ? t("1 retenu") : t("{0} retenus", total);
  const hasPaths = useMemo(() => features.some(f =>
    f.geometry.type !== "Point" && f.geometry.type !== "MultiPoint"), [features]);
  return <div className="space-y-2 py-2">
    <label className="flex items-center gap-2 font-semibold">
      <input type="checkbox" checked={filter.enabled}
        onChange={event => onChange({ ...filter, enabled: event.target.checked })} />
      <span className="min-w-0 flex-1 truncate" title={layer.name}>{layer.name}</span>
      <span>{filter.enabled ? count : features.length}</span>
    </label>
    {filter.enabled && <>
      {hasPaths && <label className="flex items-center gap-2">
        <input type="checkbox" checked={filter.includePaths}
          onChange={event => onChange({ ...filter, includePaths: event.target.checked })} />
        {t("Inclure les lignes et les zones à leur point d’étiquette")}
      </label>}
      {attributes.length > 0 && <div className="grid grid-cols-2 gap-2">
        <select className="min-w-0 rounded-lg border p-2" aria-label={t("Attribut")}
          value={filter.attribute} onChange={event => onChange({
            ...filter, attribute: event.target.value, value: "",
          })}>
          <option value="">{t("Tous les éléments")}</option>
          {attributes.map(key => <option key={key} value={key}>{key}</option>)}
        </select>
        {filter.attribute && <>
          <input className="min-w-0 rounded-lg border p-2" list={valuesId}
            aria-label={t("Valeur exacte")} placeholder={t("Valeur exacte")} value={filter.value}
            onChange={event => onChange({ ...filter, value: event.target.value })} />
          <datalist id={valuesId}>{values.map(value => <option key={value} value={value} />)}</datalist>
        </>}
      </div>}
    </>}
  </div>;
}

export function MarkerClusterControls({ onOpen }: { onOpen: () => void }) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const projectId = useDromapProductStore(state => state.activeProjectId);
  const suggestionKey = "dromap:grouping-suggestion:" + (projectId ?? "local");
  const [suggestion, setSuggestion] = useState(false);
  const inset = useEditorMapScopeStore(s => s.activeId);
  const features = useEditorFeaturesStore(s => s.features);
  const layers = useEditorLayersStore(s => s.layers);
  const workspaceBounds = useEditorWorkspaceStore(s => s.workspaceBounds);
  const selection = useEditorSelectionStore(state => state.selectedFeatureIds);
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(60);
  const [type, setType] = useState("");
  const visible = useMemo(() => {
    const list: DroMapFeature[] = [];
    if (!inset) for (const f of features) {
      if (f.properties.style?.opacity !== 0 && isFeatureLayerVisible(f, layers) &&
        getFeatureLayerOpacity(f, layers) > 0 && isDromapFeatureLoadedInWorkspace(f, workspaceBounds)) list.push(f);
      if (!open && list.length === 50) break;
    }
    return list;
  }, [features, layers, workspaceBounds, inset, open]);
  const s = useEditorExportStore(state => state.markerClusters ?? clusterDefaults);
  const sourceLayers = useEditorGeoJsonLayersStore(state => state.geoJsonLayers);
  const geoLayers = useMemo(() => getRenderableGeoJsonLayers(sourceLayers)
    .filter(layer => getGeoJsonLayerLoadedDisplayData(layer, workspaceBounds).features.length > 0),
    [sourceLayers, workspaceBounds]);
  const count = visible.length + geoLayers.reduce((sum, layer) =>
    sum + getGeoJsonLayerLoadedDisplayData(layer, workspaceBounds).features.length, 0);
  const eligible = count >= 50 && !open && !s.enabled && !inset;
  useEffect(() => {
    if (!eligible) return;
    try {
      if (sessionStorage.getItem(suggestionKey)) return;
    } catch {
      // Storage may be unavailable in private browsing.
    }
    const timer = window.setTimeout(() => setSuggestion(true), 600);
    return () => window.clearTimeout(timer);
  }, [eligible, suggestionKey]);

  function dismissSuggestion() {
    setSuggestion(false);
    try {
      sessionStorage.setItem(suggestionKey, "seen");
    } catch {
      // The local state still dismisses the prompt.
    }
  }

  function openSettings() {
    dismissSuggestion();
    if (!s.enabled && selection.length >= 2 && s.ids === null) change({ ids: [...selection] });
    onOpen();
    setOpen(true);
  }

  if (inset || (count < 50 && !geoLayers.length && selection.length < 2 && !s.enabled && !open)) return null;
  const title = geoLayers.length || visible.some(f => f.properties.type !== "marker") ? t("Regrouper les objets") : t("Regrouper les marqueurs");
  const labels = { marker: t("Marqueurs"), line: t("Traits"), zone: t("Zones"), text: t("Textes") };
  const shapes = {
    circle: t("Cercle"), square: t("Carré"), diamond: t("Losange"), hexagon: t("Hexagone"),
    triangle: t("Triangle"), heat: t("Carte de chaleur")
  };
  const heat = s.shape === "heat";
  const chosen = new Set(s.ids ?? visible.filter(f => f.properties.type === "marker").map(f => f.id));
  const names = new Map(layers.map(l => [l.id, l.name]));
  const filtered = visible.filter(f => (!type || f.properties.type === type) &&
    [f.properties.label, f.properties.symbol?.id, names.get(f.properties.layerId ?? ""), f.id]
      .join(" ").toLowerCase().includes(query.trim().toLowerCase()));
  function include(items: DroMapFeature[], checked: boolean) {
    for (const f of items) {
      if (checked) chosen.add(f.id);
      else chosen.delete(f.id);
    }
    change({ ids: [...chosen] });
  }
  const action = "rounded-lg border border-slate-200 bg-white px-2 py-1 hover:bg-teal-50 disabled:opacity-40";
  const select = "w-full rounded-lg border border-slate-200 bg-white p-2";
  const palettes = [["#99f6e4", "#2dd4bf", "#115e59"], ["#bfdbfe", "#60a5fa", "#1e40af"],
  ["#fef08a", "#fb923c", "#be123c"], ["#2563eb", "#fde047", "#dc2626"]];

  function change(patch: Partial<ClusterSettings>) {
    if (patch.enabled) useEditorSelectionStore.getState().setSelectedFeatureId(null);
    useEditorExportStore.setState({ markerClusters: { ...s, ...patch } });
  }
  function toggle(key: "enabled" | "numbers" | "gradient" | "proportional", label: string) {
    return <label className="flex items-center gap-2"><input type="checkbox" checked={s[key]} onChange={e => change({ [key]: e.target.checked })} />{label}</label>;
  }
  function range(key: "radius" | "width" | "min" | "max" | "opacity", label: string, min: number, max: number) {
    return <label className="block">{label}<span className="float-right">{s[key]}{key === "opacity" ? "%" : " px"}</span>
      <input className="block w-full" type="range" min={min} max={max} value={s[key]} onChange={e => {
        const v = Number(e.target.value);
        change(key === "min" ? { min: v, max: Math.max(s.max, v) } : { [key]: v });
      }} /></label>;
  }
  function color(key: "low" | "middle" | "high" | "outline", label: string) {
    return <div className="flex flex-col items-center gap-1">{label}
      <ColorPicker value={s[key]} ariaLabel={label} onChange={value => change({ [key]: value })} />
    </div>;
  }
  return <>
    <button type="button" aria-expanded={open} aria-pressed={s.enabled} className={"rounded-xl p-2 text-[10px] font-bold leading-tight " + (s.enabled ? "bg-teal-700 text-white" : "bg-slate-100 hover:bg-teal-50")} onClick={() => open ? setOpen(false) : openSettings()}>{title}</button>
    {eligible && suggestion && createPortal(
      <aside className="fixed left-28 top-20 z-[9400] w-72 max-w-[calc(100vw-2rem)] rounded-2xl border border-teal-200 bg-white p-4 text-sm text-slate-800 shadow-xl max-sm:left-4">
        <p role="status">{t("Souhaitez-vous regrouper les objets proches ?")}</p>
        <div className="mt-3 flex flex-wrap items-center justify-end gap-2 text-xs font-semibold">
          <button type="button" className="rounded-lg px-2 py-2 text-slate-600 hover:bg-slate-100" onClick={dismissSuggestion}>
            {t("Plus tard")}
          </button>
          <button type="button" className="rounded-lg bg-teal-700 px-3 py-2 text-white hover:bg-teal-800" onClick={openSettings}>
            {t("Configurer le regroupement")}
          </button>
        </div>
      </aside>, document.body)}
    {open && createPortal(<section role="dialog" aria-label={title} className="fixed top-20 left-28 z-[9500] max-h-[calc(100dvh-6rem)] w-80 max-w-[calc(100vw-2rem)] space-y-3 overflow-auto rounded-2xl border border-slate-200 bg-white p-4 text-xs text-slate-800 shadow-xl accent-teal-700 max-sm:left-4" onKeyDown={e => {
      if (e.key === "Escape" && !e.currentTarget.querySelector('button[aria-expanded="true"]') &&
        (e.target as Element).closest("[role=dialog]") === e.currentTarget) setOpen(false)
    }}>
      <div className="flex justify-between font-bold">{toggle("enabled", title)}<button type="button" aria-label={t("Fermer")} onClick={() => setOpen(false)}>✕</button></div>
      {visible.length > 0 && <details className="rounded-xl border border-teal-200 bg-teal-50 p-2">
        <summary className="cursor-pointer font-semibold text-teal-900">{t("Objets à regrouper")} · {visible.filter(f => chosen.has(f.id)).length}/{visible.length}</summary>
        <div className="mt-2 flex flex-wrap gap-1">
          <button type="button" className={action} onClick={() => change({ ids: null })}>{t("Tous les marqueurs")}</button>
          <button type="button" className={action} disabled={!selection.length} onClick={() => change({ ids: [...selection] })}>{t("Sélection sur la carte")}</button>
          <button type="button" className={action} onClick={() => change({ ids: [] })}>{t("Tout désélectionner")}</button>
          <select className={select} aria-label={t("Type d’objet")} value={type} onChange={e => { setType(e.target.value); setLimit(60); }}>
            <option value="">{t("Tous les types")}</option>
            {Object.entries(labels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
          <input type="search" className={select} placeholder={t("Nom, symbole ou calque")} value={query} onChange={e => { setQuery(e.target.value); setLimit(60); }} />
          <button type="button" className={action} onClick={() => include(filtered, true)}>{t("Inclure les résultats")}</button>
          <button type="button" className={action} onClick={() => include(filtered, false)}>{t("Exclure les résultats")}</button>
        </div>
        <div className="mt-2 max-h-40 divide-y divide-teal-100 overflow-auto">
          {filtered.slice(0, limit).map(f => {
            const anchor = getFeatureMapLabelAnchor(f);
            const props = f.properties;
            return <label key={f.id} className="flex cursor-pointer items-center gap-2 py-1">
              <input type="checkbox" checked={chosen.has(f.id)} onChange={e => include([f], e.target.checked)} />
              <span className="min-w-0 truncate">{props.label || labels[props.type]} · {props.symbol?.id ?? labels[props.type]}
                <small className="block text-slate-600">{names.get(props.layerId ?? "")} {anchor && anchor.lat.toFixed(4) + ", " + anchor.lng.toFixed(4)}</small>
              </span>
            </label>;
          })}
          {filtered.length > limit && <button type="button" className={action} onClick={() => setLimit(limit + 60)}>{t("Afficher plus")}</button>}
        </div>
      </details>}
      {geoLayers.length > 0 && <details open className="rounded-xl border border-teal-200 bg-teal-50 p-2">
        <summary className="cursor-pointer font-semibold text-teal-900">{t("Calques GeoJSON")}</summary>
        <div className="max-h-56 divide-y divide-teal-100 overflow-auto">
          {geoLayers.map(layer => <GeoLayerChoice key={layer.id} layer={layer}
            filter={s.geoFilters?.find(filter => filter.layerId === layer.id) ?? {
              layerId: layer.id, enabled: false, includePaths: false, attribute: "", value: "",
            }}
            onChange={filter => change({ geoFilters: [
              ...(s.geoFilters ?? []).filter(item => item.layerId !== layer.id), filter,
            ] })} />)}
        </div>
      </details>}
      <label className="block font-semibold">{t("Représentation")}
        <select className={select} value={s.shape} onChange={e => change({ shape: e.target.value as ClusterSettings["shape"] })}>
          {clusterShapes.map(shape => <option key={shape} value={shape}>{shapes[shape]}</option>)}
        </select>
      </label>
      {heat ? range("radius", t("Rayon de diffusion"), 10, 200) : <>
        <select aria-label={t("Méthode de regroupement")} className="w-full rounded-lg border p-2" value={Number(s.manual)} onChange={e => change({ manual: e.target.value === "1" })}>
          <option value="0">{t("Automatique")}</option><option value="1">{t("Manuel")}</option>
        </select>
        {s.manual ? <label className="flex items-center justify-between">{t("Groupes souhaités")}<input type="number" className="w-16 rounded border p-1" min={1} max={200} value={s.groups} onChange={e => change({ groups: Math.max(1, Math.min(200, Math.round(Number(e.target.value)))) })} /></label> : range("radius", t("Rayon"), 10, 200)}
        {toggle("numbers", t("Afficher les effectifs"))}
        {toggle("proportional", t("Taille proportionnelle"))}
        {range("min", s.proportional ? t("Taille minimale") : t("Taille"), 12, 150)}
        {s.proportional && range("max", t("Taille maximale"), s.min, 150)}
        {toggle("gradient", t("Dégradé selon l’effectif"))}
      </>}
      {(heat || s.gradient) && <div className="flex gap-2">{palettes.map(([low, middle, high], i) =>
        <button type="button" key={low} aria-label={t("Palette {0}", i + 1)} className="h-5 flex-1 rounded"
          style={{ background: "linear-gradient(90deg," + [low, ...(heat ? [middle] : []), high].join(",") + ")" }}
          onClick={() => change({ low, middle, high })} />)}</div>}
      <div className="flex justify-around">
        {color("low", heat || s.gradient ? t("Minimum") : t("Couleur"))}
        {heat && color("middle", t("Milieu"))}
        {(heat || s.gradient) && color("high", t("Maximum"))}
        {!heat && color("outline", t("Contour"))}
      </div>
      {range("opacity", t("Opacité"), 0, 100)}
      {!heat && range("width", t("Épaisseur du contour"), 0, 6)}
    </section>, document.body)}
  </>;
}
