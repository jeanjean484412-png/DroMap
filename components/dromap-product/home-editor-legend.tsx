import { useMotionValueEvent, useTransform, type MotionValue } from "framer-motion";
import { useId, useMemo, useState } from "react";
import { createCustomLegendEntries } from "@/editor/export-custom-legend";
import { normalizeLegendAppearance } from "@/editor/export-layout";
import { createExportLegendDisplayItems } from "@/editor/export-legend-layout";
import { ExportLegendPreview } from "@/editor/export-preview-scene";
import type { ExportLegendCustomSymbol, ExportLegendSymbolStyle } from "@/stores/editor-export";
import styles from "./home-page.module.css";

const appearance = normalizeLegendAppearance({});
const symbols: [string, ExportLegendCustomSymbol, string, ExportLegendSymbolStyle][] = [
  ["Capitale", "marker", "#dc4141", { size: 38, markerFilled: true }],
  ["Autres villes", "marker", "#dc4141", { size: 25, markerFilled: true }],
  ["Flux vers Paris", "arrow", "#6366f1", { dashStyle: "dashed", arrowEnd: true }],
  ["Toulouse – Marseille", "line", "#111827", { dashStyle: "dotted", weight: 6, dotSpacing: 12 }],
  ["Front maritime", "line", "#111827", { weight: 4 }],
  ["Zone d’étude", "zone", "#111827", { dashStyle: "dashed", fillColor: "#bcb8ac", fillOpacity: 0.9,
    zoneHatchingStyle: "diagonal-right", zoneHatchingColor: "#7c2d12" }],
  ["Espace maritime", "zone", "#cfe2ff", { zoneStrokeEnabled: false, fillOpacity: 1,
    zoneDotsEnabled: true, zoneDotsColor: "#dc2626" }],
  ["Bâtiments repérés", "zone", "#111827", { fillColor: "#c81e1e", fillOpacity: 1 }],
];

const placements = {
  right: { x: 0, y: 0, width: 420, height: 772 },
  bottom: { x: 0, y: 0, width: 1230, height: 362 },
  map: { x: 0, y: 0, width: 366, height: 564 },
  left: { x: 0, y: 0, width: 420, height: 772 },
};

function placementAt(t: number) {
  if (t >= 10.35) return "left";
  if (t >= 8.55) return "map";
  if (t >= 6.7) return "bottom";
  return "right";
}

function ignoreEdit() {}

export default function EditorLegend({ time }: { time: MotionValue<number> }) {
  const id = useId();
  // Only update the editor when a character, section or placement changes.
  const characters = useTransform(time, t => Math.min(20, Math.max(0, Math.floor((t - 2.1) * 13))));
  const stage = useTransform(time, t => [10.35, 8.55, 6.7, 5.45, 5, 4.05].find(start => t >= start) ?? 0);
  const [length, setLength] = useState(() => characters.get());
  const [t, setStage] = useState(() => stage.get());
  useMotionValueEvent(characters, "change", setLength);
  useMotionValueEvent(stage, "change", setStage);
  const sections = Number(t >= 5) + Number(t >= 5.45);
  const position = placementAt(t);
  const entries = useMemo(() => createCustomLegendEntries(symbols.map(([name, symbol, color, symbolStyle], index) => {
    const group = index < 4 ? 1 : 2;
    const section = group === 1 ? "Villes et échanges" : "Espaces et bâti";
    return {
      id: `${id}-${index}`, label: name.slice(0, length) || "\u00a0",
      section: sections >= group ? section : "Général",
      symbol, color, fillColor: symbolStyle.fillColor ?? color, dashStyle: symbolStyle.dashStyle ?? "solid",
      symbolStyle,
    };
  })), [id, length, sections]);
  const items = useMemo(() => createExportLegendDisplayItems(entries), [entries]);

  return (
    <div className={styles.editorLegend} inert>
      <ExportLegendPreview
        title={t >= 4.05 ? "Repères en France" : ""}
        entries={entries} displayItems={items} appearance={appearance}
        rect={placements[position]} legendPosition={position}
        hiddenLegendFeatureIds={[]} suspendEntryDrag
        onTitleChange={ignoreEdit} onRenameSection={ignoreEdit} onEntryLabelChange={ignoreEdit}
        onEntryHide={ignoreEdit} onEntryMove={ignoreEdit} onRemoveSection={ignoreEdit}
      />
    </div>
  );
}
