"use client";

import { useLanguage } from "@/components/dromap-product/language-provider";
import type { DroMapMarkerBuiltinSymbol, DroMapMarkerSymbol } from "@/lib/dromap/feature";
import { DEFAULT_NATO_SYMBOL_STROKE_WIDTH, getLibraryMarkerColor, isNatoLibrarySymbol, type NatoUnitStyle } from "@/lib/dromap/nato-marker-style";
import { useEditorCustomMarkersStore } from "@/stores/editor-custom-markers";
import {
  DROMAP_MARKER_SYMBOL_CATEGORIES, getMarkerSymbolHtml, markerSymbolNeedsCatalog,
  markerSymbolSupportsFill, type DroMapMarkerSymbolOption,
} from "./marker-symbol";
import type { DroMapMarkerSymbolCategory } from "./marker-symbol-data";
import { NatoCataloguePicker } from "./nato-catalogue-picker";
import { useMarkerSymbolCatalog } from "./use-marker-symbol-catalog";
import motionStyles from "./tool-button-motion.module.css";

type MarkerSymbolPreviewProps = NatoUnitStyle & {
  symbol: DroMapMarkerSymbol;
  color: string;
  opacity?: number;
  size: number;
  weight?: number;
  markerFilled?: boolean;
  fillOpacity?: number;
  legendArtwork?: boolean;
};

export function MarkerSymbolPreview({
  symbol,
  color,
  opacity = 1,
  size,
  weight,
  markerFilled = false,
  fillOpacity,
  legendArtwork = false,
  natoEchelon,
  natoTaskForce,
  natoDesignation,
  natoHigherFormation,
}: MarkerSymbolPreviewProps) {
  useMarkerSymbolCatalog(markerSymbolNeedsCatalog(symbol));
  useEditorCustomMarkersStore((state) =>
    symbol.type === "builtin" ? undefined : state.customMarkers.find((marker) => marker.id === symbol.id),
  );
  const html = getMarkerSymbolHtml(
    {
      properties: {
        style: {
          color,
          opacity,
          markerSize: size,
          weight,
          markerFilled,
          fillOpacity,
          natoEchelon,
          natoTaskForce,
          natoDesignation,
          natoHigherFormation,
        },
        symbol,
      },
    },
    { size, legendArtwork },
  );

  return (
    <span
      aria-hidden="true"
      className="pointer-events-none inline-flex items-center justify-center leading-none"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

export function groupMarkerSymbols(options: readonly DroMapMarkerSymbolOption[], searching: boolean) {
  type Group = { category: DroMapMarkerSymbolCategory; options: DroMapMarkerSymbolOption[] };
  const groups = new Map<DroMapMarkerSymbolOption["categoryId"], Group>(DROMAP_MARKER_SYMBOL_CATEGORIES.map((category) => [
    category.id, { category, options: [] },
  ]));
  const rankedGroups = new Set<Group>();
  for (const option of options) {
    const group = groups.get(option.categoryId);
    if (group) {
      group.options.push(option);
      rankedGroups.add(group);
    }
  }
  return searching
    ? [...rankedGroups]
    : [...groups.values()].filter((group) => group.options.length > 0);
}

export function getMarkerCategoryElementId(categoryId: string) {
  return `dromap-marker-category-${categoryId}`;
}

export function MarkerThemeList({
  onSelect,
  selectedId,
}: {
  onSelect: (id: DroMapMarkerSymbolCategory["id"]) => void;
  selectedId?: string;
}) {
  const { t, locale } = useLanguage();
  const categories = [...DROMAP_MARKER_SYMBOL_CATEGORIES].sort((a, b) =>
    t(a.label).localeCompare(t(b.label), locale),
  );
  return (
    <ul className="max-h-[40vh] divide-y divide-slate-100 overflow-y-auto overscroll-contain border-t border-slate-100">
      {categories.map(({ id, label }) => (
        <li key={id}>
          <button
            type="button"
            aria-pressed={selectedId === id}
            className="block w-full px-3 py-2 text-left text-xs font-medium text-slate-700 hover:bg-blue-50 focus-visible:bg-blue-50 aria-pressed:bg-blue-50 aria-pressed:text-blue-800"
            onClick={(event) => {
              const details = event.currentTarget.closest("details");
              if (details) {
                details.open = false;
                details.querySelector("summary")?.focus({ preventScroll: true });
              }
              onSelect(id);
            }}
          >
            {t(label)}
          </button>
        </li>
      ))}
    </ul>
  );
}

export function MarkerSymbolLibraryGrid({
  groups, selectedId, onSelect, defaultStrokeWidth,
}: {
  groups: ReturnType<typeof groupMarkerSymbols>;
  selectedId?: string;
  onSelect: (id: DroMapMarkerBuiltinSymbol) => void;
  defaultStrokeWidth: number;
}) {
  const { t } = useLanguage();
  return (
    <>
      {groups.map(({ category, options }) => {
        return (
          <section
            key={category.id}
            id={getMarkerCategoryElementId(category.id)}
            className="scroll-mt-3 space-y-2"
          >
            <h3 className="text-[11px] font-semibold uppercase tracking-wide text-neutral-500">
              {t(category.label)}
            </h3>

            <div className="grid grid-cols-4 gap-2">
              {options.map((option) => {
                const isSelected = selectedId === option.id;

                return (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => onSelect(option.id)}
                    className={[
                      motionStyles.libraryChoice,
                      "flex min-h-[5.25rem] flex-col items-center justify-center gap-1 rounded-xl border px-2 py-2 text-center",
                      isSelected
                        ? "border-blue-500 bg-blue-50 text-blue-700"
                        : "border-neutral-200 bg-white text-neutral-700",
                    ].join(" ")}
                    title={t(option.label)}
                  >
                    <span className={motionStyles.libraryIcon}>
                      <MarkerSymbolPreview
                        symbol={{ type: "builtin", id: option.id }}
                        color={getLibraryMarkerColor(option.id)}
                        opacity={1}
                        size={30}
                        weight={isNatoLibrarySymbol(option.id) ? DEFAULT_NATO_SYMBOL_STROKE_WIDTH : defaultStrokeWidth}
                        markerFilled={markerSymbolSupportsFill(option.id)}
                      />
                    </span>
                    <span className="line-clamp-2 text-[10px] leading-tight">
                      {t(option.label)}
                    </span>
                  </button>
                );
              })}
            </div>
            {category.id === "nato" && (
              <NatoCataloguePicker
                onSelect={onSelect}
                selectedId={selectedId}
              />
            )}
          </section>
        );
      })}
    </>
  );
}
