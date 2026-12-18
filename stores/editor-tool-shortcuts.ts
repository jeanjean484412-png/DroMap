import { create } from "zustand";

import type { DroMapMarkerSymbol, DroMapZoneShapeKind } from "@/lib/dromap/feature";
import type { EditorActiveTool } from "@/stores/editor-tool";
import type { useEditorDrawingOptionsStore } from "@/stores/editor-drawing-options";
import {
  getNatoPlacementStyle,
  normalizeNatoMarkerDefaults,
  normalizeNatoMarkerPresets,
  type NatoMarkerDefaults,
  type NatoMarkerPresets,
} from "@/lib/dromap/nato-marker-style";

type DrawingOptions = ReturnType<typeof useEditorDrawingOptionsStore.getState>;
type ShortcutTool = Exclude<EditorActiveTool, "select" | "edit" | "text">;

export type EditorToolShortcut = {
  key: string;
  tool: ShortcutTool;
  label: string;
  lastUsed: number;
  symbol?: DroMapMarkerSymbol;
  shapeKind?: DroMapZoneShapeKind;
  markerStyle?: DrawingOptions["markerStyle"];
  lineStyle?: DrawingOptions["lineStyle"];
  zoneStyle?: DrawingOptions["zoneStyle"];
};

type EditorToolShortcutsState = {
  shortcuts: EditorToolShortcut[];
  natoMarkerPresets: NatoMarkerPresets;
  setShortcuts: (update: (shortcuts: EditorToolShortcut[]) => EditorToolShortcut[]) => void;
  restoreShortcuts: (shortcuts: unknown, natoMarkerPresets?: unknown) => void;
  updateNatoMarkerPreset: (id: string, patch: NatoMarkerDefaults) => void;
  resetNatoMarkerOverride: (id: string) => void;
  restoreNatoMarkerPresets: (value: unknown) => void;
};

const shortcutTools = new Set<ShortcutTool>([
  "marker", "line", "curved-line", "freehand", "trace-line",
  "zone", "freehand-zone", "fill-zone", "shape",
]);

function parseShortcuts(value: unknown): EditorToolShortcut[] {
  if (!Array.isArray(value)) return [];
  const keys = new Set<string>();
  return value.filter((item): item is EditorToolShortcut => {
    if (!item || typeof item !== "object") return false;
    const shortcut = item as Partial<EditorToolShortcut>;
    if (
      typeof shortcut.key !== "string" ||
      typeof shortcut.label !== "string" ||
      shortcut.tool === undefined || !shortcutTools.has(shortcut.tool) ||
      typeof shortcut.lastUsed !== "number" ||
      !Number.isFinite(shortcut.lastUsed) ||
      keys.has(shortcut.key)
    ) return false;
    keys.add(shortcut.key);
    return true;
  }).slice(0, 4);
}

function restoreNatoMarkerPresets(value: unknown, shortcuts: EditorToolShortcut[]): NatoMarkerPresets {
  if (value && typeof value === "object") {
    return normalizeNatoMarkerPresets(value);
  }

  const overrides: NatoMarkerPresets["overrides"] = {};
  for (const { symbol, markerStyle } of shortcuts) {
    if (symbol?.type !== "builtin" || !markerStyle) continue;
    const nativeStyle = getNatoPlacementStyle(symbol.id);
    if (!nativeStyle) continue;
    const savedStyle = normalizeNatoMarkerDefaults(markerStyle);
    const changes = Object.entries(savedStyle).filter(([key, setting]) =>
      nativeStyle[key as keyof NatoMarkerDefaults] !== setting,
    );
    if (changes.length > 0) overrides[symbol.id] = Object.fromEntries(changes);
  }
  return { defaults: {}, overrides };
}

export const useEditorToolShortcutsStore = create<EditorToolShortcutsState>((set) => ({
  shortcuts: [],
  natoMarkerPresets: { defaults: {}, overrides: {} },
  setShortcuts: (update) => set((state) => {
    const shortcuts = update(state.shortcuts);
    return shortcuts === state.shortcuts ? state : { shortcuts };
  }),
  restoreShortcuts: (value, natoMarkerPresets) => {
    const shortcuts = parseShortcuts(value);
    set({ shortcuts, natoMarkerPresets: restoreNatoMarkerPresets(natoMarkerPresets, shortcuts) });
  },
  restoreNatoMarkerPresets: (value) => set({ natoMarkerPresets: normalizeNatoMarkerPresets(value) }),
  updateNatoMarkerPreset: (id, patch) => set(({ natoMarkerPresets }) => {
    const changes = normalizeNatoMarkerDefaults(patch);
    const defaultSymbolId = natoMarkerPresets.defaultSymbolId ?? id;
    const updatesDefaults = defaultSymbolId === id;
    return {
      natoMarkerPresets: {
        defaultSymbolId,
        defaults: updatesDefaults ? { ...natoMarkerPresets.defaults, ...changes } : natoMarkerPresets.defaults,
        overrides: {
          ...natoMarkerPresets.overrides,
          [id]: { ...natoMarkerPresets.overrides[id], ...changes },
        },
      },
    };
  }),
  resetNatoMarkerOverride: (id) => set(({ natoMarkerPresets }) => {
    const overrides = { ...natoMarkerPresets.overrides };
    delete overrides[id];
    return {
      natoMarkerPresets: natoMarkerPresets.defaultSymbolId === id
        ? { defaults: {}, overrides }
        : { ...natoMarkerPresets, overrides },
    };
  }),
}));
