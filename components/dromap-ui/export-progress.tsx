import { useLanguage } from "@/components/dromap-product/language-provider";
import type { VisualExportProgress } from "@/editor/export-download";

export function ExportProgress({ percent, label }: VisualExportProgress) {
  const { t } = useLanguage();
  return (
    <div className="dromap-window w-full max-w-sm border border-slate-200 bg-white p-5">
      <h3 className="text-sm font-semibold text-slate-950">{t("Export de la carte")}</h3>
      <div className="my-2 flex items-center justify-between gap-3 text-xs text-slate-600">
        <span role="status">{t(label)}</span>
        <span className="shrink-0 tabular-nums" aria-hidden="true">{percent} %</span>
      </div>
      <progress
        className="block h-2 w-full accent-teal-600"
        aria-label={t("Progression de l’export")}
        value={percent}
        max={100}
      />
    </div>
  );
}
