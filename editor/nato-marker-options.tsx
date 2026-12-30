import { useLanguage } from "@/components/dromap-product/language-provider";
import { getNatoUnitVariants, type NatoUnitVariant } from "./marker-symbol";
import { DEFAULT_LIBRARY_MARKER_COLOR, DEFAULT_NATO_LABEL, getNatoEchelon, getNatoFillOpacity, MAX_NATO_LABEL_LENGTH, NATO_ECHELONS, NATO_MISSION_AFFILIATIONS, type NatoEchelon, type NatoUnitStyle } from "@/lib/dromap/nato-marker-style";

export function NatoFillOpacity({ value, onChange }: { value?: number; onChange: (opacity: number) => void }) {
  const { t } = useLanguage();
  const percent = Math.round(getNatoFillOpacity(value) * 100);
  return (
    <label className="col-span-2 block rounded-md bg-white px-2 py-2">
      <span className="mb-1 flex justify-between gap-2">
        <span>{t("Opacité du remplissage")}</span>
        <span aria-hidden="true" className="tabular-nums text-slate-500">{percent} %</span>
      </span>
      <input type="range" min={0} max={100} step={1} value={percent}
        aria-valuetext={`${percent} %`} className="w-full"
        onChange={(event) => onChange(event.currentTarget.valueAsNumber / 100)} />
    </label>
  );
}

export function NatoBoundaryEchelon({ value, onChange }: { value: NatoEchelon; onChange: (value: NatoEchelon) => void }) {
  const { t } = useLanguage();
  return (
    <label className="col-span-2 flex items-center justify-between gap-2 rounded-md bg-white px-2 py-2">
      <span>{t("Échelon de la limite")}</span>
      <select className="min-w-0 rounded-md border border-slate-200 bg-white px-2 py-1.5"
        value={getNatoEchelon(value).value} onChange={(event) => onChange(getNatoEchelon(event.currentTarget.value).value)}>
        {NATO_ECHELONS.filter(({ mark }) => mark).map(({ value, mark, label }) => (
          <option key={value} value={value}>{mark} — {t(label)}</option>
        ))}
      </select>
    </label>
  );
}

export function NatoMissionAffiliation({ color, onChange }: { color?: string; onChange: (color: string) => void }) {
  const { t } = useLanguage();
  const currentColor = color?.toLowerCase() ?? DEFAULT_LIBRARY_MARKER_COLOR;
  const affiliation = NATO_MISSION_AFFILIATIONS.find((option) => option.color === currentColor);
  return (
    <label className="col-span-2 flex items-center justify-between gap-2 rounded-md bg-white px-2 py-2">
      <span>{t("Affiliation OTAN")}</span>
      <select
        className="rounded-md border border-slate-200 bg-white px-2 py-1.5"
        value={affiliation?.color ?? ""}
        onChange={(event) => onChange(event.currentTarget.value)}
      >
        {!affiliation && <option value="" disabled>{t("Couleur personnalisée")}</option>}
        {NATO_MISSION_AFFILIATIONS.map((option) => (
          <option key={option.color} value={option.color}>{t(option.label)}</option>
        ))}
      </select>
    </label>
  );
}

export function NatoMarkerOptions({ symbolId, style, onAffiliationChange, onChange }: {
  symbolId?: string;
  style?: NatoUnitStyle;
  onAffiliationChange?: (variant: NatoUnitVariant) => void;
  onChange: (patch: NatoUnitStyle) => void;
}) {
  const { t } = useLanguage();
  const variants = symbolId ? getNatoUnitVariants(symbolId) : [];
  const echelon = getNatoEchelon(style?.natoEchelon).value;
  const preset = style?.natoTaskForce && (echelon === "company" || echelon === "battalion")
    ? echelon === "company" ? "sgtia" : "gtia"
    : echelon;
  return (
    <div className="col-span-2 space-y-2 rounded-lg border border-teal-200 bg-teal-50/60 p-2 text-xs">
      {onAffiliationChange && variants.length > 1 && (
        <label className="block font-semibold">
          {t("Affiliation OTAN")}
          <select
            className="mt-1 block w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 font-normal"
            value={symbolId}
            onChange={(event) => {
              const next = variants.find(({ id }) => id === event.currentTarget.value);
              if (next) onAffiliationChange(next);
            }}
          >
            {variants.map(({ id, label }) => <option key={id} value={id}>{t(label)}</option>)}
          </select>
        </label>
      )}
      <label className="block font-semibold">
        {t("Échelon OTAN")}
        <select
          aria-label={t("Échelon OTAN")}
          className="mt-1 block w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 font-normal"
          value={preset}
          onChange={(event) => {
            const value = event.currentTarget.value;
            if (value === "sgtia" || value === "gtia") {
              onChange({ natoEchelon: value === "sgtia" ? "company" : "battalion", natoTaskForce: true });
            } else {
              onChange({ natoEchelon: getNatoEchelon(value).value, natoTaskForce: false });
            }
          }}
        >
          {NATO_ECHELONS.map(({ value, mark, label }) => (
            <option key={value} value={value}>{mark ? `${mark} — ` : ""}{t(label)}</option>
          ))}
          <optgroup label={t("Groupements tactiques")}>
            <option value="sgtia">{t("| + crochet — SGTIA")}</option>
            <option value="gtia">{t("|| + crochet — GTIA")}</option>
          </optgroup>
        </select>
      </label>
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={style?.natoTaskForce === true} onChange={(event) => onChange({ natoTaskForce: event.target.checked })} />
        {t("Groupement tactique")}
      </label>
      <div className="grid grid-cols-2 gap-2">
        {([
          ["natoDesignation", "T · Désignation"],
          ["natoHigherFormation", "M · Formation supérieure"],
        ] as const).map(([field, label]) => (
          <label key={field} className="block font-semibold">
            {t(label)}
            <input
              type="text"
              maxLength={MAX_NATO_LABEL_LENGTH}
              value={style?.[field] ?? DEFAULT_NATO_LABEL}
              onChange={(event) => onChange({ [field]: event.currentTarget.value })}
              className="mt-1 block w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 font-normal"
            />
          </label>
        ))}
      </div>
    </div>
  );
}
