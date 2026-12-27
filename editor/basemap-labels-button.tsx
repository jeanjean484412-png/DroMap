"use client";

import { useLanguage } from "@/components/dromap-product/language-provider";
import { useDromapProductRuntime } from "@/components/dromap-product/product-runtime";
import { useEditorExportStore } from "@/stores/editor-export";

export const BASEMAP_RENDER_RESTRICTION = {
  title: "Réglages avancés du fond — Plus ou Pro",
  description:
    "Masquer les écritures du fond et modifier son niveau de détail sont réservés aux formules Plus et Pro.",
};

export function BasemapLabelsButton() {
  const { t } = useLanguage();
  const { enabled, capabilities, requestRestriction } = useDromapProductRuntime();
  const canCustomize = !enabled || capabilities.canCustomizeBasemapRender;
  const showLabels = useEditorExportStore((state) => state.showBasemapLabels);
  const setShowLabels = useEditorExportStore((state) => state.setShowBasemapLabels);

  return (
    <button
      type="button"
      onClick={(event) => {
        event.stopPropagation();
        if (!canCustomize) {
          requestRestriction(BASEMAP_RENDER_RESTRICTION);
          return;
        }
        setShowLabels(!showLabels);
      }}
      className={[
        "shrink-0 rounded-xl border px-3 py-2 text-xs font-bold transition",
        !canCustomize
          ? "border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100"
          : showLabels
            ? "border-slate-300 bg-white text-slate-800 hover:bg-slate-50"
            : "border-teal-300 bg-teal-50 text-teal-800 hover:bg-teal-100",
      ].join(" ")}
      title={
        showLabels
          ? t("Masquer les noms, rues, arrêts, pictogrammes et autres symboles du fond vectoriel")
          : t("Réafficher les écritures et petits symboles du fond vectoriel")
      }
    >
      {!canCustomize ? (
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden="true">🔒</span> {t("Écritures du fond")}
        </span>
      ) : showLabels ? (
        t("Masquer les écritures du fond")
      ) : (
        t("Réafficher les écritures du fond")
      )}
    </button>
  );
}
