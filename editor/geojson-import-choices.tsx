"use client";

import { useLanguage } from "@/components/dromap-product/language-provider";

type GeoJsonImportChoicesProps = {
  onCancel: () => void;
  onImport: (grouped: boolean) => void;
  onConvert?: () => void;
};

export function GeoJsonImportChoices({ onCancel, onImport, onConvert }: GeoJsonImportChoicesProps) {
  const { t } = useLanguage();
  const option = "rounded-xl border p-3 text-left text-sm font-bold transition";
  return (
    <div className="mt-4 grid gap-2">
      <button type="button" className={option + " border-sky-200 bg-sky-50 hover:bg-sky-100"}
        onClick={() => onImport(false)}>
        {t("Importer en GeoJSON")}
        <span className="mt-1 block text-xs font-normal text-slate-700">
          {t("Afficher les éléments du calque individuellement.")}
        </span>
      </button>
      <button type="button" className={option + " border-teal-300 bg-teal-50 hover:bg-teal-100"}
        onClick={() => onImport(true)}>
        {t("Importer et regrouper les objets")}
        <span className="mt-1 block text-xs font-normal text-slate-700">
          {t("Regrouper les éléments proches de ce calque. Les réglages restent accessibles dans la barre d’outils.")}
        </span>
      </button>
      {onConvert && (
        <button type="button" className={option + " border-slate-200 hover:bg-slate-50"} onClick={onConvert}>
          {t("Transformer en objets DroMap")}
        </button>
      )}
      <button type="button" className="rounded-lg px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100"
        onClick={onCancel}>
        {t("Ne pas importer")}
      </button>
    </div>
  );
}
