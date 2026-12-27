"use client";

import { useLanguage } from "@/components/dromap-product/language-provider";
import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import {
  drawInsetDelimitations, drawInsetFrame, drawInsetTitle, isInsetWithinMain, getInsetPosition, getInsetRect, resizeInsetFromCorner,
  type DromapMapInset, type InsetComposition, type MainMapPlacement,
} from "@/lib/dromap/map-insets";
import type { WorkspaceBounds } from "@/lib/dromap/workspace-bounds";
import { useEditorExportStore } from "@/stores/editor-export";
import { getProjectedBounds, getWorkspaceBoundsPoints, type ExportCanvasRect } from "./export-layout";
import { InsetArtwork } from "./inset-artwork";
import { ColorPicker } from "./color-picker";

type Selection = { selectedId: string; onSelect: (id: string) => void };
type LayoutPatch = Pick<DromapMapInset, "x" | "y" | "width">;
type PageSize = InsetComposition;

export function updateInset(id: string, patch: Partial<DromapMapInset>) {
  useEditorExportStore.setState((state) => ({
    mapInsets: state.mapInsets.map((inset) => inset.id === id ? { ...inset, ...patch } : inset),
  }));
}

export function ExportInsetControls({ selectedId, onSelect, mainBounds }: Selection & { mainBounds: WorkspaceBounds }) {
  const { t } = useLanguage();
  const insets = useEditorExportStore((state) => state.mapInsets);
  const selected = insets.find((inset) => inset.id === selectedId) ?? insets[0];
  if (!selected) return null;
  const canLink = isInsetWithinMain(selected.map.workspaceBounds, mainBounds);

  return (
    <details className="group relative shrink-0">
      <summary className="cursor-pointer list-none rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-800 hover:bg-slate-50 group-open:border-teal-400">
        {t("Encarts (")}{insets.length})
      </summary>
      <div className="dromap-window absolute left-0 top-full z-[4000] mt-1 grid max-h-[60dvh] w-64 gap-3 overflow-auto border border-slate-300 bg-white p-3 text-xs">
        <label className="grid gap-1 font-semibold">
          {t("Encart")}
          <select value={selected.id} className="w-full rounded-lg border border-slate-300 p-2" onChange={(event) => onSelect(event.currentTarget.value)}>
            {insets.map((inset, index) => (
              <option key={inset.id} value={inset.id}>{inset.title.trim() || t("Encart {0}", index + 1)}</option>
            ))}
          </select>
        </label>
        {selected.frame !== false ? (
          <div className="grid gap-2">
            <label className="flex items-center justify-between gap-2">
              {t("Couleur du cadre")}
              <ColorPicker ariaLabel={t("Couleur du cadre")} value={selected.frameColor ?? "#94a3b8"} onChange={(frameColor) => updateInset(selected.id, { frameColor })} />
            </label>
            <label className="grid gap-1">
              {t("Épaisseur du cadre")}
              <input type="range" min={1} max={24} value={selected.frameWidth ?? 2}
                onChange={(event) => updateInset(selected.id, { frameWidth: event.currentTarget.valueAsNumber })} />
            </label>
            <label className="grid gap-1">
              {t("Distance du cadre")}
              <input type="range" min={0} max={80} value={selected.frameGap ?? 0}
                onChange={(event) => updateInset(selected.id, { frameGap: event.currentTarget.valueAsNumber })} />
            </label>
          </div>
        ) : null}
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={selected.visible !== false}
            onChange={(event) => updateInset(selected.id, { visible: event.currentTarget.checked })} />
          {t("Afficher dans le rendu")}
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={selected.scaleBarEnabled === true}
            onChange={(event) => updateInset(selected.id, { scaleBarEnabled: event.currentTarget.checked })} />
          {t("Afficher l’échelle de l’encart")}
        </label>
        <label className="grid gap-1 font-semibold">
          {t("Titre de l’encart")}
          <input value={selected.title} maxLength={100} className="w-full rounded-lg border border-slate-300 p-2"
            onChange={(event) => updateInset(selected.id, { title: event.currentTarget.value })} />
        </label>
        <InsetRange label={t("Taille du titre de l’encart")} min={10} max={100} value={selected.titleSize ?? 24}
          onChange={(titleSize) => updateInset(selected.id, { titleSize })} />
        <label className="grid gap-1 font-semibold">
          {t("Position du titre")}
          <select value={selected.titleAbove ? "above" : "inside"} onChange={(event) => updateInset(selected.id, { titleAbove: event.currentTarget.value === "above" })}>
            <option value="inside">{t("Dans l’encart")}</option><option value="above">{t("Au-dessus de l’encart")}</option>
          </select>
        </label>
        <label className="grid gap-1 font-semibold">
          {t("Cadre de l’encart")}
          <select value={selected.frame === false ? "none" : selected.frameSide ?? "all"}
            className="w-full rounded-lg border border-slate-300 p-2"
            onChange={(event) => {
              const value = event.currentTarget.value;
              updateInset(selected.id, { frame: value !== "none", frameSide: value === "near" ? "near" : undefined });
            }}>
            <option value="none">{t("Sans cadre")}</option>
            <option value="all">{t("Contour complet")}</option>
            <option value="near">{t("Côté proche de la carte principale")}</option>
          </select>
        </label>
        {canLink ? <>
          <label><input type="checkbox" checked={selected.showBoundary === true}
            onChange={(event) => updateInset(selected.id, { showBoundary: event.currentTarget.checked })} /> {t("Délimiter sur la carte principale")}</label>
          <label><input type="checkbox" checked={selected.showConnector === true}
            onChange={(event) => updateInset(selected.id, { showConnector: event.currentTarget.checked })} /> {t("Relier l’encart à sa zone")}</label>
          {selected.showBoundary || selected.showConnector ? <>
            <InsetRange label={t("Épaisseur des traits")} min={1} max={24} value={selected.boundaryWidth ?? 2}
              onChange={(boundaryWidth) => updateInset(selected.id, { boundaryWidth })} />
            <InsetRange label={t("Opacité du remplissage de la zone")} min={0} max={100} value={Math.round((selected.boundaryFill ?? 0) * 100)}
              onChange={(opacity) => updateInset(selected.id, { boundaryFill: opacity / 100 })} />
          </> : null}
        </> : null}
        <InsetMarginControl />
      </div>
    </details>
  );
}

function InsetRange({ label, min, max, value, onChange }: { label: string; min: number; max: number; value: number; onChange: (value: number) => void }) {
  return <label className="grid gap-1 text-xs font-semibold">{label}
    <input type="range" min={min} max={max} value={value} onChange={(event) => onChange(event.currentTarget.valueAsNumber)} />
  </label>;
}

export function InsetMarginControl() {
  const { t } = useLanguage();
  const margin = useEditorExportStore((state) => state.insetMargin);
  return <InsetRange label={t("Marge autour de la carte ({0} %)", Math.round(margin * 100))} min={0} max={50}
    value={Math.round(margin * 100)} onChange={(value) => useEditorExportStore.setState((state) => {
      const currentScale = 1 + 2 * state.insetMargin;
      const rebase = (placement: MainMapPlacement | null) => placement && !placement.reference ? {
        x: placement.x * currentScale - state.insetMargin,
        y: placement.y * currentScale - state.insetMargin,
        width: placement.width * currentScale,
        reference: "base" as const,
      } : placement;
      return { insetMargin: value / 100, mainMapPlacement: rebase(state.mainMapPlacement) };
    })} />;
}

const corners = [
  { x: -1, y: -1, label: "haut gauche", style: "left-0 top-0 cursor-nwse-resize" },
  { x: 1, y: -1, label: "haut droite", style: "right-0 top-0 cursor-nesw-resize" },
  { x: -1, y: 1, label: "bas gauche", style: "left-0 bottom-0 cursor-nesw-resize" },
  { x: 1, y: 1, label: "bas droite", style: "right-0 bottom-0 cursor-nwse-resize" },
] as const;

const arrowDeltas: Record<string, [number, number]> = {
  ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0],
};
const legendEdges = [
  { x: -1, y: 0, label: "largeur, côté gauche", style: "left-0 top-1/2 cursor-ew-resize" },
  { x: 1, y: 0, label: "largeur, côté droit", style: "right-0 top-1/2 cursor-ew-resize" },
  { x: 0, y: -1, label: "hauteur, côté haut", style: "left-1/2 top-0 cursor-ns-resize" },
  { x: 0, y: 1, label: "hauteur, côté bas", style: "left-1/2 bottom-0 cursor-ns-resize" },
];

function moveInset(rect: ExportCanvasRect, page: PageSize, width: number, x: number, y: number): LayoutPatch {
  return {
    ...getInsetPosition(page, rect.x + rect.width / 2 + x, rect.y + rect.height / 2 + y),
    width,
  };
}

export function ExportMainMapFrame({ rect, page, scale, onDraft, target = "mainMapPlacement" }: {
  rect: ExportCanvasRect;
  page: PageSize;
  scale: number;
  onDraft: (placement: MainMapPlacement | null) => void;
  target?: "mainMapPlacement" | "legendPlacement";
}) {
  const { t } = useLanguage();
  const label = target === "mainMapPlacement" ? t("la carte principale") : t("la légende");
  const reference = target === "mainMapPlacement" ? "base" : undefined;
  const commit = (placement: MainMapPlacement) => useEditorExportStore.setState({ [target]: { ...placement, reference } });
  const savedLegendHeight = useEditorExportStore((state) => state.legendPlacement?.height);
  type Edge = { x: number; y: number };
  const gesture = useRef<{ rect: ExportCanvasRect; x: number; y: number; corner?: typeof corners[number]; edge?: Edge } | null>(null);

  function start(event: PointerEvent<HTMLButtonElement>, direction?: { corner?: typeof corners[number]; edge?: Edge }) {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    gesture.current = { rect, x: event.clientX, y: event.clientY, ...direction };
  }

  function resizeLegendEdge(start: ExportCanvasRect, edge: Edge, x: number, y: number): MainMapPlacement {
    const maxWidth = edge.x < 0 ? start.x + start.width : page.width - start.x;
    const maxHeight = edge.y < 0 ? start.y + start.height : page.height - start.y;
    const width = edge.x ? Math.min(maxWidth, Math.max(page.width * 0.08, start.width + edge.x * x)) : start.width;
    const height = edge.y ? Math.min(maxHeight, Math.max(page.height * 0.05, start.height + edge.y * y)) : start.height;
    return {
      x: (start.x + (edge.x < 0 ? start.width - width : 0) + width / 2) / page.width,
      y: (start.y + (edge.y < 0 ? start.height - height : 0) + height / 2) / page.height,
      width: width / page.width, height: height / page.height,
    };
  }

  function position(event: PointerEvent<HTMLButtonElement>) {
    const start = gesture.current;
    if (!start || !scale) return null;
    const x = (event.clientX - start.x) / scale;
    const y = (event.clientY - start.y) / scale;
    if (!x && !y) return null;
    if (start.edge) return resizeLegendEdge(start.rect, start.edge, x, y);
    if (start.corner && target === "legendPlacement" && savedLegendHeight) {
      return resizeLegendEdge(start.rect, start.corner, x, y);
    }
    const result = start.corner
      ? resizeInsetFromCorner(start.rect, page, start.corner, { x, y }, { maxWidthRatio: 2, maxHeightRatio: 1 })
      : moveInset(start.rect, page, start.rect.width / (page.reference?.width ?? page.width), x, y);
    return !start.corner && target === "legendPlacement" && savedLegendHeight
      ? { ...result, height: savedLegendHeight } : result;
  }

  function cancel() {
    gesture.current = null;
    onDraft(null);
  }

  const handlers = {
    onPointerMove: (event: PointerEvent<HTMLButtonElement>) => {
      if (gesture.current) { const draft = position(event); onDraft(draft ? { ...draft, reference } : null); }
    },
    onPointerUp: (event: PointerEvent<HTMLButtonElement>) => {
      const placement = position(event);
      if (placement) commit(placement);
      cancel();
    },
    onLostPointerCapture: cancel,
  };
  const handleSize = 14 / Math.max(scale, 0.01);
  return (
    <div className="pointer-events-none absolute outline outline-2 outline-teal-500"
      style={{ left: rect.x, top: rect.y, width: rect.width, height: rect.height, zIndex: target === "legendPlacement" ? 1100 : 640 }}>
      <button type="button" aria-label={t("Déplacer {0}", label)}
        className={`pointer-events-auto absolute touch-none cursor-grab active:cursor-grabbing ${target === "legendPlacement" ? "left-1/3 top-0 h-3 w-1/3 rounded bg-teal-600" : "inset-0 w-full"}`}
        onPointerDown={(event) => start(event)} {...handlers}
        onKeyDown={(event) => {
          const delta = arrowDeltas[event.key];
          if (!delta) return;
          event.preventDefault();
          commit({ ...moveInset(rect, page, rect.width / (page.reference?.width ?? page.width), delta[0] * page.width * 0.02, delta[1] * page.height * 0.02),
            ...(target === "legendPlacement" && savedLegendHeight && { height: savedLegendHeight }) });
        }} />
      {corners.map((corner) => (
        <button key={corner.label} type="button" aria-label={t("Redimensionner {0}, coin {1}", label, t(corner.label))}
          className={`pointer-events-auto absolute z-10 touch-none rounded-sm border border-teal-700 bg-white shadow-sm ${corner.style}`}
          style={{ width: handleSize, height: handleSize }}
          onPointerDown={(event) => start(event, { corner })} {...handlers}
          onKeyDown={(event) => {
            const delta = arrowDeltas[event.key];
            if (!delta) return;
            event.preventDefault();
            const x = delta[0] * page.width * 0.02;
            const y = delta[1] * page.height * 0.02;
            commit(target === "legendPlacement" && savedLegendHeight
              ? resizeLegendEdge(rect, corner, x, y)
              : resizeInsetFromCorner(rect, page, corner, { x, y }, { maxWidthRatio: 2, maxHeightRatio: 1 }));
          }} />
      ))}
      {target === "legendPlacement" ? legendEdges.map((edge) => (
        <button key={edge.label} type="button" aria-label={t("Redimensionner la légende en {0}", t(edge.label))}
          className={`pointer-events-auto absolute z-10 touch-none rounded-sm border border-teal-700 bg-teal-50 ${edge.style}`}
          style={{ width: handleSize, height: handleSize }} {...handlers}
          onPointerDown={(event) => start(event, { edge })}
          onKeyDown={(event) => {
            const delta = arrowDeltas[event.key];
            if (!delta) return;
            event.preventDefault();
            commit(resizeLegendEdge(rect, edge, delta[0] * page.width * 0.02, delta[1] * page.height * 0.02));
          }} />
      )) : null}
    </div>
  );
}

function InsetFrame({
  inset, label, page, mainRect, selected, onSelect, onDraft, handleSize, renderScaleBar,
}: {
  inset: DromapMapInset;
  label: string;
  page: PageSize;
  mainRect: ExportCanvasRect;
  selected: boolean;
  onSelect: () => void;
  onDraft: (patch: LayoutPatch | null) => void;
  handleSize: number;
  renderScaleBar: (inset: DromapMapInset, rect: ExportCanvasRect) => ReactNode;
}) {
  const { t } = useLanguage();
  type Gesture = { origin: ExportCanvasRect; clientX: number; clientY: number; corner?: typeof corners[number] };
  const drag = useRef<Gesture | null>(null);
  const rect = getInsetRect(inset, page);
  const frameCanvas = useRef<HTMLCanvasElement>(null);
  const framePadding = Math.max((inset.frameGap ?? 0) + (inset.frameWidth ?? 2), (inset.titleSize ?? 24) + 10);

  useEffect(() => {
    const canvas = frameCanvas.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    ctx.translate(framePadding - rect.x, framePadding - rect.y);
    drawInsetFrame(ctx, inset, rect, mainRect);
    drawInsetTitle(ctx, inset, rect);
    ctx.restore();
  }, [inset, mainRect, rect, framePadding]);

  function start(event: PointerEvent<HTMLButtonElement>, corner?: typeof corners[number]) {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { origin: rect, clientX: event.clientX, clientY: event.clientY, corner };
    onSelect();
  }

  function pointerPatch(event: PointerEvent<HTMLButtonElement>) {
    const gesture = drag.current;
    const element = event.currentTarget.closest("[data-inset-composition]");
    if (!gesture || !element) return null;
    const screen = element.getBoundingClientRect();
    if (!screen.width || !screen.height) return null;
    const x = (event.clientX - gesture.clientX) * page.width / screen.width;
    const y = (event.clientY - gesture.clientY) * page.height / screen.height;
    if (!x && !y) return null;
    return gesture.corner
      ? resizeInsetFromCorner(gesture.origin, page, gesture.corner, { x, y })
      : moveInset(gesture.origin, page, inset.width, x, y);
  }

  function reset() {
    drag.current = null;
    onDraft(null);
  }

  const handlers = {
    onPointerMove: (event: PointerEvent<HTMLButtonElement>) => {
      if (drag.current) onDraft(pointerPatch(event));
    },
    onPointerUp: (event: PointerEvent<HTMLButtonElement>) => {
      const patch = pointerPatch(event);
      if (patch) updateInset(inset.id, patch);
      reset();
    },
    onLostPointerCapture: reset,
  };

  return (
    <div className={`absolute ${selected ? "outline outline-2 outline-teal-500" : ""}`}
      style={{ left: rect.x, top: rect.y, width: rect.width, height: rect.height }}>
      <button type="button" aria-label={t("Déplacer {0}", label)} title={label}
        className="pointer-events-auto absolute inset-0 h-full w-full touch-none cursor-grab overflow-hidden bg-slate-100 active:cursor-grabbing"
        onFocus={onSelect} onPointerDown={(event) => start(event)} {...handlers}
        onKeyDown={(event) => {
          const delta = arrowDeltas[event.key];
          if (!delta) return;
          event.preventDefault();
          updateInset(inset.id, moveInset(rect, page, inset.width, delta[0] * page.width * 0.02, delta[1] * page.height * 0.02));
        }} />
      <InsetArtwork inset={inset} width={rect.width} height={rect.height} />
      {inset.frame !== false || inset.title.trim() ? (
        <canvas aria-hidden="true" ref={frameCanvas} width={Math.ceil(rect.width + 2 * framePadding)} height={Math.ceil(rect.height + 2 * framePadding)}
          className="pointer-events-none absolute"
          style={{ left: -framePadding, top: -framePadding, width: rect.width + 2 * framePadding, height: rect.height + 2 * framePadding }} />
      ) : null}
      {inset.scaleBarEnabled ? renderScaleBar(inset, rect) : null}
      {selected && corners.map((corner) => (
        <button key={corner.label} type="button" aria-label={t("Redimensionner {0}, coin {1}", label, t(corner.label))}
          className={`pointer-events-auto absolute z-10 touch-none rounded-sm border border-teal-700 bg-white shadow-sm focus-visible:outline-2 focus-visible:outline-teal-700 ${corner.style}`}
          style={{ width: handleSize, height: handleSize }}
          onPointerDown={(event) => start(event, corner)} {...handlers}
          onKeyDown={(event) => {
            const delta = arrowDeltas[event.key];
            if (!delta) return;
            event.preventDefault();
            updateInset(inset.id, resizeInsetFromCorner(rect, page, corner, {
              x: delta[0] * page.width * 0.02,
              y: delta[1] * page.height * 0.02,
            }));
          }} />
      ))}
    </div>
  );
}

export function ExportInsetFrames({ page, mainBounds, mainRect, scale, selectedId, onSelect, renderScaleBar }: Selection & {
  page: PageSize;
  mainBounds: WorkspaceBounds;
  mainRect: ExportCanvasRect;
  scale: number;
  renderScaleBar: (inset: DromapMapInset, rect: ExportCanvasRect) => ReactNode;
}) {
  const { t } = useLanguage();
  const insets = useEditorExportStore((state) => state.mapInsets);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [draft, setDraft] = useState<{ id: string; patch: LayoutPatch } | null>(null);

  useEffect(() => {
    const ctx = canvas.current?.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, page.width, page.height);
    // Leaflet ajuste la zone au rectangle sans l’étirer, y compris si la carte a été redimensionnée.
    const bounds = getWorkspaceBoundsPoints(mainBounds);
    if (!bounds) return;
    const projected = getProjectedBounds(bounds, 0);
    if (!projected.width || !projected.height) return;
    const fitScale = Math.min(mainRect.width / projected.width, mainRect.height / projected.height);
    const width = projected.width * fitScale;
    const height = projected.height * fitScale;
    const mapViewport = {
      x: mainRect.x + (mainRect.width - width) / 2,
      y: mainRect.y + (mainRect.height - height) / 2,
      width,
      height,
    };
    for (const original of insets) {
      if (original.visible === false) continue;
      const inset = draft?.id === original.id ? { ...original, ...draft.patch } : original;
      drawInsetDelimitations(ctx, inset, getInsetRect(inset, page), mainBounds, mapViewport);
    }
  }, [insets, draft, page, mainBounds, mainRect]);

  if (!insets.some((inset) => inset.visible !== false)) return null;
  return (
    <div data-inset-composition className="pointer-events-none absolute inset-0 z-[650]">
      <canvas ref={canvas} aria-hidden="true" width={page.width} height={page.height} className="absolute inset-0 h-full w-full" />
      {insets.map((inset, index) => inset.visible === false ? null : (
        <InsetFrame key={inset.id}
          inset={draft?.id === inset.id ? { ...inset, ...draft.patch } : inset}
          page={page} mainRect={mainRect} handleSize={14 / scale}
          label={inset.title.trim() || t("l’encart {0}", index + 1)}
          selected={selectedId === inset.id}
          renderScaleBar={renderScaleBar}
          onSelect={() => onSelect(inset.id)}
          onDraft={(patch) => setDraft(patch ? { id: inset.id, patch } : null)} />
      ))}
    </div>
  );
}
