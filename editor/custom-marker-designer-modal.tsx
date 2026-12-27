"use client";
/* eslint-disable @next/next/no-img-element -- Local vector data URLs must use the same native SVG renderer as saved markers. */

import { useLanguage } from "@/components/dromap-product/language-provider";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type {
  DroMapCustomMarkerDefinition,
  DroMapDrawnMarkerElement as Element,
  DroMapDrawnMarkerShapeKind,
} from "@/stores/editor-custom-markers";
import {
  CustomMarkerFabricCanvas,
  type DesignerTool,
} from "./custom-marker-fabric-canvas";
import { createDrawnMarkerDataUrl } from "./custom-marker-rendering";
import {
  getBuiltinMarkerCompositionSvg,
} from "./marker-symbol";
import { MARKER_LIBRARY_PAGE_SIZE } from "./marker-symbol-data";
import { normalizeMarkerSearchText, searchMarkerSymbols } from "./marker-symbol-search";
import { useMarkerSymbolCatalog } from "./use-marker-symbol-catalog";
import { NatoCataloguePicker } from "./nato-catalogue-picker";
import { getLibraryMarkerColor } from "@/lib/dromap/nato-marker-style";
import {
  alignMarkerElements,
  markerElementLabel,
  translateMarkerElement,
  type MarkerAlignment,
} from "./custom-marker-composition";
import {
  MarkerProperties,
  ColorField,
  NumberField,
} from "./custom-marker-properties";
import styles from "./custom-marker-designer.module.css";
import { loadMarkerFontCss } from "./custom-marker-font";

type Props = {
  initialMarker?: DroMapCustomMarkerDefinition | null;
  onCancel: () => void;
  onSave: (input: {
    name: string;
    elements: Element[];
    dataUrl: string;
    preserveObjectProperties: boolean;
    legendLabel?: string;
    legendElements?: Element[];
    legendDataUrl?: string;
  }) => void;
};
type Drawing = {
  elements: Element[];
  history: Element[][];
  historyIndex: number;
};

const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value));
const id = () => `marker-element-${crypto.randomUUID()}`;
const DEFAULT_COLOR = "#000000";
const ZONE = {
  strokeEnabled: true,
  color: DEFAULT_COLOR,
  opacity: 1,
  weight: 2,
  dashStyle: "solid" as const,
  fillEnabled: true,
  fillColor: DEFAULT_COLOR,
  fillOpacity: 1,
  hatchingStyle: "none" as const,
  hatchingColor: DEFAULT_COLOR,
  hatchingWeight: 2,
  hatchingSpacing: 14,
  dotsEnabled: false,
  dotsColor: DEFAULT_COLOR,
  dotsRadius: 2,
  dotsSpacing: 14,
  smoothing: 45,
};
const TEXT = {
  color: DEFAULT_COLOR,
  opacity: 1,
  fontSize: 42,
  backgroundEnabled: false,
  backgroundColor: "#ffffff",
  backgroundOpacity: 1,
  borderEnabled: false,
  borderColor: DEFAULT_COLOR,
  borderWidth: 0,
};
const SHAPES: [DroMapDrawnMarkerShapeKind, string, string, number?][] = [
  ["circle", "Cercle", "○"],
  ["ellipse", "Ellipse", "⬭"],
  ["rectangle", "Rectangle", "▭", 0],
  ["rectangle", "Rectangle arrondi", "▢", 18],
  ["triangle", "Triangle", "△"],
];
const ALIGN: [MarkerAlignment, string][] = [
  ["centerX", "Centrer horizontalement"],
  ["centerY", "Centrer verticalement"],
  ["left", "Aligner à gauche"],
  ["right", "Aligner à droite"],
  ["top", "Aligner en haut"],
  ["bottom", "Aligner en bas"],
];
export function CustomMarkerDesignerModal({
  initialMarker,
  onCancel,
  onSave,
}: Props) {
  const { t } = useLanguage();
  const [elements, setElements] = useState<Element[]>(() =>
    clone(initialMarker?.elements ?? []),
  );
  const elementsRef = useRef(elements);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [tool, setTool] = useState<DesignerTool>("select");
  const [drawer, setDrawer] = useState<"shapes" | "symbols" | "zones" | null>(null);
  const [search, setSearch] = useState("");
  const [visibleSymbolCount, setVisibleSymbolCount] = useState(MARKER_LIBRARY_PAGE_SIZE);
  const markerCatalog = useMarkerSymbolCatalog(drawer === "symbols");
  const [name, setName] = useState(initialMarker?.name ?? "");
  const [preserveObjectProperties, setPreserveObjectProperties] = useState(!initialMarker || initialMarker.preserveObjectProperties === true);
  const [legendLabel, setLegendLabel] = useState(initialMarker?.legendLabel ?? "");
  const [editingLegend, setEditingLegend] = useState(false);
  const [legendElements, setLegendElements] = useState(() =>
    initialMarker?.legendElements ? clone(initialMarker.legendElements) : undefined,
  );
  const mapDrawing = useRef<Drawing | null>(null);
  const legendDrawing = useRef<Drawing | null>(null);
  const [error, setError] = useState("");
  const [fontCss, setFontCss] = useState("");
  const [saving, setSaving] = useState(false);
  const [recent, setRecent] = useState([
    DEFAULT_COLOR,
    "#194858",
    "#2bada3",
    "#a7f3d0",
    "#ffffff",
    "#ef4444",
    "#f59e0b",
    "#2563eb",
    "#111827",
  ]);
  const [linePreset, setLinePreset] = useState({
    color: DEFAULT_COLOR,
    opacity: 1,
    weight: 4,
    dashStyle: "solid" as "solid" | "dashed" | "dotted",
    arrowStart: false,
    arrowEnd: false,
    smoothing: 45,
  });
  const history = useRef<Element[][]>([clone(elements)]);
  const index = useRef(0);
  const coalesced = useRef<{ key: string; time: number } | null>(null);
  const [, refreshHistory] = useState(0);
  const clipboard = useRef<Element[]>([]);
  const dialog = useRef<HTMLElement>(null);
  const selected = elements.filter((e) => selectedIds.includes(e.id));
  const current = selected.length === 1 ? selected[0] : null;
  const svgUrl = useMemo(
    () => createDrawnMarkerDataUrl(elements, fontCss),
    [elements, fontCss],
  );
  const hasCustomLegend = Boolean(legendElements) || (editingLegend && index.current > 0);
  const results = useMemo(() => {
    if (drawer !== "symbols" || !markerCatalog) return [];
    return searchMarkerSymbols(markerCatalog.MAIN_MARKER_LIBRARY_SYMBOLS, normalizeMarkerSearchText(search), t);
  }, [drawer, markerCatalog, search, t]);

  function commit(next: Element[], key?: string) {
    if (JSON.stringify(next) === JSON.stringify(elementsRef.current)) return;
    const time = Date.now();
    if (
      key &&
      coalesced.current?.key === key &&
      time - coalesced.current.time < 550 &&
      index.current === history.current.length - 1
    )
      history.current[index.current] = clone(next);
    else {
      history.current = [
        ...history.current.slice(0, index.current + 1),
        clone(next),
      ];
      index.current++;
    }
    coalesced.current = key ? { key, time } : null;
    elementsRef.current = next;
    setElements(next);
    setError("");
    refreshHistory((v) => v + 1);
  }
  function travel(delta: number) {
    const nextIndex = index.current + delta;
    if (nextIndex < 0 || nextIndex >= history.current.length) return;
    index.current = nextIndex;
    coalesced.current = null;
    const next = clone(history.current[nextIndex]);
    elementsRef.current = next;
    setElements(next);
    setSelectedIds((ids) =>
      ids.filter((value) => next.some((e) => e.id === value)),
    );
    refreshHistory((v) => v + 1);
  }
  function loadDrawing(drawing: Drawing | null, fallback: Element[]) {
    const nextElements = drawing?.elements ?? clone(fallback);
    elementsRef.current = nextElements;
    history.current = drawing?.history ?? [nextElements];
    index.current = drawing?.historyIndex ?? 0;
    coalesced.current = null;
    setElements(nextElements);
    setTool("select");
    setDrawer(null);
    setSelectedIds([]);
    setError("");
  }

  function switchDrawing(nextIsLegend: boolean) {
    if (nextIsLegend === editingLegend) return;
    const current = {
      elements: elementsRef.current,
      history: history.current,
      historyIndex: index.current,
    };
    if (editingLegend) {
      legendDrawing.current = hasCustomLegend ? current : null;
      setLegendElements(hasCustomLegend ? current.elements : undefined);
    } else {
      mapDrawing.current = current;
    }

    loadDrawing(
      nextIsLegend ? legendDrawing.current : mapDrawing.current,
      nextIsLegend ? legendElements ?? current.elements : [],
    );
    setEditingLegend(nextIsLegend);
  }

  function reuseMapDrawing() {
    legendDrawing.current = null;
    setLegendElements(undefined);
    loadDrawing(null, mapDrawing.current?.elements ?? []);
  }
  function patch(fn: (e: Element) => Element, key: string) {
    commit(
      elementsRef.current.map((e) => (selectedIds.includes(e.id) ? fn(e) : e)),
      `${selectedIds.join()}:${key}`,
    );
  }
  function add(element: Element) {
    commit([
      ...elementsRef.current,
      element.type === "text" ? element : { ...element, strokeScales: true },
    ]);
    setSelectedIds([element.id]);
    setTool("select");
    setDrawer(null);
  }
  function shape(
    kind: DroMapDrawnMarkerShapeKind,
    radius?: number,
    symbolId?: string,
  ) {
    add({
      id: id(),
      type: "shape",
      shape: kind,
      x: 90,
      y: kind === "ellipse" ? 120 : 90,
      width: 180,
      height: kind === "ellipse" ? 120 : 180,
      rotation: 0,
      fillEnabled: true,
      fillColor: symbolId ? getLibraryMarkerColor(symbolId) : ZONE.fillColor,
      fillOpacity: 1,
      strokeEnabled: !symbolId,
      strokeColor: ZONE.color,
      strokeWidth: symbolId ? 0 : 2,
      strokeOpacity: 1,
      cornerRadius: radius,
      symbolId,
    });
  }
  function remove() {
    commit(elementsRef.current.filter((e) => !selectedIds.includes(e.id)));
    setSelectedIds([]);
  }
  function paste(source = clipboard.current) {
    if (!source.length) return;
    const groups = new Map<string, string>();
    const copies = source.map((e) => {
      if (e.groupId && !groups.has(e.groupId)) groups.set(e.groupId, id());
      return {
        ...translateMarkerElement(clone(e), 12, 12),
        id: id(),
        groupId: e.groupId ? groups.get(e.groupId) : undefined,
      };
    });
    commit([...elementsRef.current, ...copies]);
    setSelectedIds(copies.map((e) => e.id));
    setTool("select");
  }
  function order(direction: "front" | "back" | "up" | "down") {
    let next = [...elementsRef.current];
    if (direction === "front" || direction === "back") {
      const chosen = next.filter((e) => selectedIds.includes(e.id)),
        rest = next.filter((e) => !selectedIds.includes(e.id));
      next =
        direction === "front" ? [...rest, ...chosen] : [...chosen, ...rest];
    } else {
      const units: Element[][] = [];
      for (const e of next) {
        const previous = units.at(-1);
        if (e.groupId && previous?.[0].groupId === e.groupId) previous.push(e);
        else units.push([e]);
      }
      const chosen = (unit: Element[]) =>
        unit.some((e) => selectedIds.includes(e.id));
      if (direction === "up") {
        for (let i = units.length - 2; i >= 0; i--)
          if (chosen(units[i]) && !chosen(units[i + 1]))
            [units[i], units[i + 1]] = [units[i + 1], units[i]];
      } else {
        for (let i = 1; i < units.length; i++)
          if (chosen(units[i]) && !chosen(units[i - 1]))
            [units[i], units[i - 1]] = [units[i - 1], units[i]];
      }
      next = units.flat();
    }
    commit(next);
  }
  function group() {
    const groupId = id();
    const rest = elementsRef.current.filter((e) => !selectedIds.includes(e.id));
    commit([...rest, ...selected.map((e) => ({ ...e, groupId }))]);
  }

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    let active = true;
    void loadMarkerFontCss()
      .then((css) => {
        if (active) setFontCss(css);
      })
      .catch(() => {
        /* Retry and report only if text is saved. */
      });
    dialog.current?.focus();
    return () => {
      active = false;
      previous?.focus();
    };
  }, []);
  useEffect(() => {
    function keydown(event: KeyboardEvent) {
      event.stopPropagation();
      const target = event.target as HTMLElement;
      if (event.key === "Tab") {
        const controls = Array.from(
          dialog.current?.querySelectorAll<HTMLElement>(
            'button:not(:disabled), input, textarea, select, [tabindex="0"]',
          ) ?? [],
        ).filter((e) => e.getClientRects().length);
        if (
          event.shiftKey &&
          (target === controls[0] || target === dialog.current)
        ) {
          event.preventDefault();
          controls.at(-1)?.focus();
        } else if (!event.shiftKey && target === controls.at(-1)) {
          event.preventDefault();
          controls[0]?.focus();
        }
        return;
      }
      if (target.matches("input, textarea, select") || target.isContentEditable)
        return;
      const mod = event.ctrlKey || event.metaKey,
        key = event.key.toLowerCase();
      if (mod && ["z", "y", "c", "v", "d"].includes(key)) {
        event.preventDefault();
        if (key === "z") travel(event.shiftKey ? 1 : -1);
        if (key === "y") travel(1);
        if (key === "c") clipboard.current = clone(selected);
        if (key === "v") paste();
        if (key === "d") paste(selected);
      } else if (key === "delete" || key === "backspace") {
        event.preventDefault();
        remove();
      } else if (key.startsWith("arrow") && selected.length) {
        event.preventDefault();
        const d = event.shiftKey ? 10 : 1;
        patch(
          (e) =>
            translateMarkerElement(
              e,
              key === "arrowleft" ? -d : key === "arrowright" ? d : 0,
              key === "arrowup" ? -d : key === "arrowdown" ? d : 0,
            ),
          "nudge",
        );
      } else if (key === "escape") {
        event.preventDefault();
        setTool("select");
        setDrawer(null);
        setSelectedIds([]);
      }
    }
    const node = dialog.current;
    node?.addEventListener("keydown", keydown);
    return () => node?.removeEventListener("keydown", keydown);
  });
  async function save() {
    const markerElements = editingLegend ? mapDrawing.current?.elements ?? [] : elements;
    const customLegendElements = editingLegend && hasCustomLegend ? elements : legendElements;
    if (!markerElements.length) {
      setError(t("Ajoutez au moins un élément avant d’enregistrer."));
      return;
    }
    if (customLegendElements?.length === 0) {
      setError(t("Ajoutez un élément au symbole de légende ou utilisez le dessin de la carte."));
      return;
    }
    if (!name.trim()) {
      setError(t("Donnez un nom à votre marqueur."));
      dialog.current
        ?.querySelector<HTMLInputElement>('[name="marker-name"]')
        ?.focus();
      return;
    }
    setSaving(true);
    try {
      const css = (markerElements.some((e) => e.type === "text") ||
        customLegendElements?.some((e) => e.type === "text"))
        ? fontCss || (await loadMarkerFontCss())
        : "";
      onSave({
        name: name.trim(),
        elements: markerElements,
        dataUrl: createDrawnMarkerDataUrl(markerElements, css),
        preserveObjectProperties,
        legendLabel: legendLabel.trim() || undefined,
        legendElements: customLegendElements,
        legendDataUrl: customLegendElements ? createDrawnMarkerDataUrl(customLegendElements, css) : undefined,
      });
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : t("Impossible de préparer le marqueur."),
      );
    } finally {
      setSaving(false);
    }
  }
  function choose(next: DesignerTool) {
    setTool(next);
    setDrawer(null);
    setSelectedIds([]);
  }
  const button = (
    label: string,
    icon: string,
    action: () => void,
    active = false,
  ) => (
    <button type="button" title={t(label)} aria-pressed={active} onClick={action}>
      <span aria-hidden="true">{icon}</span>
      {t(label)}
    </button>
  );
  return typeof document === "undefined"
    ? null
    : createPortal(
        <div className={styles.backdrop} data-dromap-tool-settings-panel="true">
          <section
            ref={dialog}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-labelledby="marker-designer-title"
            className={styles.dialog}
          >
            <header className={styles.header}>
              <div>
                <h2 id="marker-designer-title">
                  {initialMarker ? t("Modifier le marqueur") : t("Créer un marqueur")}
                </h2>
              </div>
              <div className={styles.actions}>
                <button
                  type="button"
                  disabled={index.current === 0}
                  onClick={() => travel(-1)}
                  title={t("Annuler — Ctrl+Z")}
                >
                  {t("↶ Annuler")}
                </button>
                <button
                  type="button"
                  disabled={index.current === history.current.length - 1}
                  onClick={() => travel(1)}
                  title={t("Rétablir — Ctrl+Y")}
                >
                  {t("↷ Rétablir")}
                </button>
                <button
                  type="button"
                  onClick={onCancel}
                  aria-label={t("Fermer le créateur")}
                >
                  ×
                </button>
              </div>
            </header>
            <div className={styles.representationBar}>
              <div className={styles.representationSwitch} role="group" aria-label={t("Représentation à modifier")}>
                <button type="button" aria-pressed={!editingLegend} onClick={() => switchDrawing(false)}>
                  {t("Dessin sur la carte")}
                </button>
                <button type="button" aria-pressed={editingLegend} onClick={() => switchDrawing(true)}>
                  {t("Symbole de légende")}
                </button>
              </div>
              <p className={styles.representationHint} role="status">
                {editingLegend
                  ? hasCustomLegend
                    ? t("Ce symbole personnalisé apparaît dans la légende.")
                    : t("La légende reprend le dessin de la carte. Modifiez-le ici pour créer un symbole distinct.")
                  : t("Ce dessin apparaît sur la carte.")}
              </p>
              {editingLegend && hasCustomLegend && (
                <button type="button" onClick={reuseMapDrawing}>{t("Reprendre le dessin de la carte")}</button>
              )}
            </div>
            <div className={styles.workspace}>
              <aside className={styles.tools} aria-label={t("Ajouter au marqueur")}>
                {button(
                  "Sélection",
                  "↖",
                  () => choose("select"),
                  tool === "select" && !drawer,
                )}
                {button(
                  "Symbole",
                  "✣",
                  () => {
                    choose("select");
                    setDrawer(drawer === "symbols" ? null : "symbols");
                  },
                  drawer === "symbols",
                )}
                {button(
                  "Formes",
                  "○",
                  () => {
                    choose("select");
                    setDrawer(drawer === "shapes" ? null : "shapes");
                  },
                  drawer === "shapes",
                )}
                {drawer === "shapes" && (
                  <div className={styles.shapeChoices}>
                    {SHAPES.map(([kind, label, icon, radius]) => (
                      <button
                        key={t(label)}
                        type="button"
                        title={t(label)}
                        onClick={() => shape(kind, radius)}
                      >
                        <span aria-hidden="true">{icon}</span>
                        {t(label)}
                      </button>
                    ))}
                  </div>
                )}
                {button("Ligne", "╱", () => choose("line"), tool === "line")}
                {button(
                  "Trait courbe",
                  "⌒",
                  () => choose("curved-line"),
                  tool === "curved-line",
                )}
                {button("Flèche", "→", () => choose("arrow"), tool === "arrow")}
                {button(
                  "Zones",
                  "⬠",
                  () => {
                    choose("select");
                    setDrawer(drawer === "zones" ? null : "zones");
                  },
                  drawer === "zones" || tool === "polygon" || tool === "freehand-zone" ||
                    tool === "rectangle" || tool === "circle" || tool === "ellipse",
                )}
                {drawer === "zones" && (
                  <div className={styles.shapeChoices}>
                    {button("Zone classique", "⬠", () => choose("polygon"))}
                    {button("Zone libre", "◍", () => choose("freehand-zone"))}
                    {button("Zone rectangulaire", "▭", () => choose("rectangle"))}
                    {button("Zone circulaire", "○", () => choose("circle"))}
                    {button("Zone elliptique", "⬭", () => choose("ellipse"))}
                  </div>
                )}
                {button("Texte", "T", () => {
                  setDrawer(null);
                  add({
                    id: id(),
                    type: "text",
                    x: 80,
                    y: 145,
                    width: 200,
                    height: 70,
                    rotation: 0,
                    text: t("Texte"),
                    fontSize: 42,
                    fontWeight: 700,
                    textAlign: "center",
                    color: TEXT.color,
                    opacity: 1,
                  });
                })}
                {button(
                  "Dessin libre",
                  "〰",
                  () => choose("freehand-line"),
                  tool === "freehand-line",
                )}
              </aside>
              <main className={styles.stage}>
                {drawer === "symbols" && (
                  <section
                    className={styles.symbols}
                    aria-label={t("Bibliothèque de symboles")}
                  >
                    <div className={styles.symbolSearch}>
                      <input
                        autoFocus
                        aria-label={t("Rechercher un symbole")}
                        placeholder={t("Église, gare, croix…")}
                        value={search}
                        onChange={(e) => {
                          setSearch(e.target.value);
                          setVisibleSymbolCount(MARKER_LIBRARY_PAGE_SIZE);
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => setDrawer(null)}
                        aria-label={t("Fermer les symboles")}
                      >
                        ×
                      </button>
                    </div>
                    <NatoCataloguePicker onSelect={(id) => {
                      shape("rectangle", 0, id);
                      setDrawer(null);
                    }} />
                    <div className={styles.symbolGrid}>
                      {results.slice(0, visibleSymbolCount).map((s) => (
                        <button
                          type="button"
                          key={s.id}
                          title={t(s.label)}
                          aria-label={t("Ajouter {0}", t(s.label))}
                          onClick={() => {
                            shape("rectangle", 0, s.id);
                            setDrawer(null);
                          }}
                        >
                          <img
                            src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(getBuiltinMarkerCompositionSvg(s.id, getLibraryMarkerColor(s.id)))}`}
                            alt=""
                          />
                          <span>{t(s.label)}</span>
                        </button>
                      ))}
                      {!markerCatalog ? <p>{t("Chargement des symboles…")}</p> : !results.length && <p>{t("Aucun symbole trouvé.")}</p>}
                      {visibleSymbolCount < results.length && (
                        <button type="button" className="col-span-full"
                          onClick={() => setVisibleSymbolCount((count) => count + MARKER_LIBRARY_PAGE_SIZE)}>
                          {t("Afficher plus de symboles")}
                        </button>
                      )}
                    </div>
                  </section>
                )}
                <div className={styles.canvas}>
                  <CustomMarkerFabricCanvas
                    key={editingLegend ? "legend" : "map"}
                    elements={elements}
                    activeTool={tool}
                    selectedElementIds={selectedIds}
                    linePreset={linePreset}
                    zonePreset={ZONE}
                    textPreset={TEXT}
                    onSelectElements={setSelectedIds}
                    onCommitElements={commit}
                    onSwitchToSelect={() => setTool("select")}
                  />
                  {elements.length === 0 && tool === "select" && (
                    <p className={styles.empty}>
                      {t("Ajoutez une forme, un symbole, du texte ou dessinez directement.")}
                    </p>
                  )}
                </div>
                <p className={styles.hint}>
                  {tool === "polygon"
                    ? t("Cliquez pour ajouter un sommet. Double-cliquez ou cliquez sur le premier point pour terminer. Échap pour annuler.")
                    : tool === "line" || tool === "curved-line" || tool === "arrow"
                      ? tool === "curved-line"
                        ? t("Cliquez au départ, puis à l’arrivée. Déplacez ensuite la poignée centrale ; double-cliquez sur le trait pour en ajouter une.")
                        : t("Cliquez au départ, puis à l’arrivée. Les directions parallèles et à 90° s’aimantent. Échap pour annuler.")
                      : tool === "freehand-zone"
                        ? t("Dessinez le contour en glissant. Relâchez pour fermer la zone.")
                        : tool === "freehand-line"
                          ? t("Cliquez et glissez pour dessiner. Relâchez pour terminer.")
                          : tool === "rectangle" || tool === "circle" || tool === "ellipse"
                            ? t("Cliquez et glissez pour tracer la forme aux dimensions souhaitées.")
                            : t("Déplacez, redimensionnez et tournez avec les poignées. Fond transparent.")}
                </p>
              </main>
              <aside
                className={styles.properties}
                aria-label={t("Réglages du marqueur")}
              >
                {editingLegend ? (
                  <div className={styles.section}>
                    <label className={`${styles.field} ${styles.legendLabel}`}>
                      {t("Libellé de légende")}
                      <input value={legendLabel} onChange={(event) => setLegendLabel(event.target.value)} placeholder={name.trim() || t("Nom du marqueur")} maxLength={100} />
                    </label>
                    <div className={styles.legendPreview}>
                      <img src={svgUrl} width={44} height={44} alt="" />
                      <span>{legendLabel.trim() || name.trim() || t("Nom du marqueur")}</span>
                    </div>
                  </div>
                ) : (
                <label className={styles.editablePlacement}>
                  <input type="checkbox" checked={preserveObjectProperties} onChange={(event) => setPreserveObjectProperties(event.target.checked)} />
                  <span>
                    <strong>{t("Conserver les propriétés de l’objet")}</strong>
                    <small>{t("Accrochez des éléments au bord d’une forme ou à un trait. Sur la carte, ils suivent le contour. Les séries régulières s’ajustent quand vous agrandissez le support.")}</small>
                  </span>
                </label>
                )}
                <h3>
                  {current
                    ? markerElementLabel(current)
                    : selected.length
                      ? t("{0} éléments sélectionnés", selected.length)
                      : t("Votre sélection")}
                </h3>
                {!selected.length && tool === "select" && (
                  <p className={styles.muted}>
                    {t("Cliquez sur un élément du dessin pour le modifier.")}
                  </p>
                )}
                {!selected.length &&
                  ["line", "curved-line", "arrow", "freehand-line"].includes(tool) && (
                    <>
                      <ColorField
                        label={t("Couleur du trait")}
                        value={linePreset.color}
                        recent={recent}
                        onChange={(color) =>
                          setLinePreset((p) => ({ ...p, color }))
                        }
                      />
                      <NumberField
                        label={t("Épaisseur")}
                        value={linePreset.weight}
                        min={1}
                        max={24}
                        onChange={(weight) =>
                          setLinePreset((p) => ({ ...p, weight }))
                        }
                      />
                    </>
                  )}
                {selected.length > 0 && (
                  <>
                    <MarkerProperties
                      selected={selected}
                      recent={recent}
                      rememberColor={(value) =>
                        setRecent((r) =>
                          [value, ...r.filter((c) => c !== value)].slice(0, 8),
                        )
                      }
                      patch={patch}
                    />
                    <div className={styles.section}>
                      <h4>
                        {t("Aligner")}{" "}
                        {selected.length === 1
                          ? t("sur le marqueur")
                          : t("la sélection")}
                      </h4>
                      <div className={styles.smallGrid}>
                        {ALIGN.filter(
                          (_, i) => selected.length > 1 || i < 2,
                        ).map(([direction, label]) => (
                          <button
                            type="button"
                            key={direction}
                            title={t(label)}
                            onClick={() =>
                              commit(
                                alignMarkerElements(
                                  elementsRef.current,
                                  selectedIds,
                                  direction,
                                ),
                              )
                            }
                          >
                            {t(label)}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className={styles.section}>
                      <h4>{t("Superposition")}</h4>
                      <div className={styles.smallGrid}>
                        {(
                          [
                            ["front", "Premier plan"],
                            ["up", "Avancer"],
                            ["down", "Reculer"],
                            ["back", "Arrière-plan"],
                          ] as const
                        ).map(([d, label]) => (
                          <button
                            type="button"
                            key={d}
                            onClick={() => order(d)}
                          >
                            {t(label)}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className={styles.smallGrid}>
                      {selected.length > 1 && (
                        <button type="button" onClick={group}>
                          {t("Grouper")}
                        </button>
                      )}
                      {selected.some((e) => e.groupId) && (
                        <button
                          type="button"
                          onClick={() =>
                            patch(
                              (e) => ({ ...e, groupId: undefined }),
                              "ungroup",
                            )
                          }
                        >
                          {t("Dégrouper")}
                        </button>
                      )}
                      <button type="button" onClick={() => paste(selected)}>
                        {t("Dupliquer")}
                      </button>
                      <button type="button" onClick={remove}>
                        {t("Supprimer")}
                      </button>
                    </div>
                  </>
                )}
                {!!elements.length && (
                  <details className={styles.section}>
                    <summary>{t("Éléments (")}{elements.length})</summary>
                    <div className={styles.elementList}>
                      {elements
                        .filter(
                          (e, i, all) =>
                            !e.groupId ||
                            all.findIndex((x) => x.groupId === e.groupId) === i,
                        )
                        .slice()
                        .reverse()
                        .map((e) => (
                          <button
                            key={e.id}
                            type="button"
                            aria-pressed={selectedIds.includes(e.id)}
                            onClick={() => {
                              setTool("select");
                              setSelectedIds(
                                e.groupId
                                  ? elements
                                      .filter((x) => x.groupId === e.groupId)
                                      .map((x) => x.id)
                                  : [e.id],
                              );
                            }}
                          >
                            {markerElementLabel(e)}
                          </button>
                        ))}
                    </div>
                  </details>
                )}
                {!editingLegend && <div className={styles.preview}>
                  <h4>{t("Aperçu sur la carte")}</h4>
                  <div>
                    {([24, 40, 64] as const).map((size, i) => (
                      <figure key={size}>
                        <img
                          src={svgUrl}
                          width={size}
                          height={size}
                          alt={t("Aperçu {0}", ["petit", "normal", "grand"][i])}
                        />
                        <figcaption>
                          {["Petit", "Normal", "Grand"][i]}
                        </figcaption>
                      </figure>
                    ))}
                  </div>
                </div>}
              </aside>
            </div>
            <footer className={styles.footer}>
              <div>
                <p className={styles.shortcuts}>
                  {t("Maj + clic : sélection multiple · Suppr : supprimer · Ctrl+Z : annuler")}
                </p>
                {error && (
                  <p role="alert" className={styles.error}>
                    {error}
                  </p>
                )}
              </div>
              <label>
                {t("Nom du marqueur")}
                <input
                  name="marker-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={t("Mon marqueur")}
                  maxLength={100}
                />
              </label>
              <button
                type="button"
                className={styles.save}
                disabled={saving}
                onClick={save}
              >
                {saving ? t("Enregistrement…") : t("Enregistrer le marqueur")}
              </button>
            </footer>
          </section>
        </div>,
        document.body,
      );
}
