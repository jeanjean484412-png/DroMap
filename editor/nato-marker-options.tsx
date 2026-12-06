import { DEFAULT_NATO_LABEL, getNatoEchelon, MAX_NATO_LABEL_LENGTH, NATO_ECHELONS, type NatoUnitStyle } from "@/lib/dromap/nato-marker-style";

export function NatoMarkerOptions({ style, onChange }: { style?: NatoUnitStyle; onChange: (patch: NatoUnitStyle) => void }) {
  const echelon = getNatoEchelon(style?.natoEchelon).value;
  const preset = style?.natoTaskForce && (echelon === "company" || echelon === "battalion")
    ? echelon === "company" ? "sgtia" : "gtia"
    : echelon;
  return (
    <div className="col-span-2 space-y-2 rounded-lg border border-teal-200 bg-teal-50/60 p-2 text-xs">
      <label className="block font-semibold">
        Échelon OTAN
        <span aria-hidden="true" className="ml-2 font-normal text-slate-500">••• / I / X</span>
        <select
          aria-label="Échelon OTAN"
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
            <option key={value} value={value}>{mark ? `${mark} — ` : ""}{label}</option>
          ))}
          <optgroup label="Groupements tactiques">
            <option value="sgtia">I + crochet — SGTIA</option>
            <option value="gtia">II + crochet — GTIA</option>
          </optgroup>
        </select>
      </label>
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={style?.natoTaskForce === true} onChange={(event) => onChange({ natoTaskForce: event.target.checked })} />
        Groupement tactique
      </label>
      <div className="grid grid-cols-2 gap-2">
        {([
          ["natoDesignation", "T · Désignation"],
          ["natoHigherFormation", "M · Formation supérieure"],
        ] as const).map(([field, label]) => (
          <label key={field} className="block font-semibold">
            {label}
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
