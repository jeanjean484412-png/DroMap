export const DEFAULT_LIBRARY_MARKER_COLOR = "#000000";

const NATO_COLORS: Readonly<Record<string, string>> = {
  "1": "#a16207",
  "3": "#2563eb",
  "4": "#15803d",
  "6": "#dc2626",
};

export const NATO_ECHELONS = [
  { value: "none", mark: "", label: "Sans échelon" },
  { value: "team", mark: "Ø", label: "Équipe" },
  { value: "squad", mark: "•", label: "Groupe" },
  { value: "section", mark: "••", label: "Demi-section / escouade" },
  { value: "platoon", mark: "•••", label: "Section / peloton" },
  { value: "company", mark: "I", label: "Compagnie / escadron / batterie" },
  { value: "battalion", mark: "II", label: "Bataillon" },
  { value: "regiment", mark: "III", label: "Régiment" },
  { value: "brigade", mark: "X", label: "Brigade" },
  { value: "division", mark: "XX", label: "Division" },
  { value: "corps", mark: "XXX", label: "Corps d’armée" },
  { value: "army", mark: "XXXX", label: "Armée" },
  { value: "army-group", mark: "XXXXX", label: "Groupe d’armées" },
] as const;

export type NatoEchelon = (typeof NATO_ECHELONS)[number]["value"];
export type NatoUnitStyle = { natoEchelon?: NatoEchelon; natoTaskForce?: boolean; natoDesignation?: string; natoHigherFormation?: string };
export const DEFAULT_NATO_ECHELON: NatoEchelon = "division";
export const DEFAULT_NATO_LABEL = "1";
export const MAX_NATO_LABEL_LENGTH = 16;
export const DEFAULT_NATO_UNIT_STYLE = {
  natoEchelon: DEFAULT_NATO_ECHELON,
  natoTaskForce: false,
  natoDesignation: DEFAULT_NATO_LABEL,
  natoHigherFormation: DEFAULT_NATO_LABEL,
} as const;

export function getNatoMarkerDefaultColor(id: string) {
  return /^nato-\d{30}$/.test(id) ? NATO_COLORS[id[8]] : undefined;
}

export function getLibraryMarkerColor(id: string) {
  return getNatoMarkerDefaultColor(id) ?? DEFAULT_LIBRARY_MARKER_COLOR;
}

export function supportsNatoEchelon(id: string) {
  return getNatoMarkerDefaultColor(id) !== undefined;
}

export function getNatoEchelon(value: unknown) {
  const key = value ?? DEFAULT_NATO_ECHELON;
  return NATO_ECHELONS.find((option) => option.value === key) ?? NATO_ECHELONS[0];
}

export function getNatoLabel(value: unknown) {
  return typeof value === "string" ? value.slice(0, MAX_NATO_LABEL_LENGTH).trim() : DEFAULT_NATO_LABEL;
}

export function getNatoAmplifier(id: string, style: NatoUnitStyle | undefined, frameTop = 3) {
  if (!supportsNatoEchelon(id)) return null;
  const { mark } = getNatoEchelon(style?.natoEchelon);
  const taskForce = style?.natoTaskForce === true;
  const designation = getNatoLabel(style?.natoDesignation);
  const higherFormation = getNatoLabel(style?.natoHigherFormation);
  const hasLabels = !!(designation || higherFormation);
  if (!mark && !taskForce && !hasLabels) return null;
  const hasTopMarks = !!(mark || taskForce);
  const scale = hasLabels ? hasTopMarks ? 0.65 : 0.76 : 0.79;
  const left = (24 - 24 * scale) / 2;
  const top = hasTopMarks ? 5 : 1.1;
  const frameY = frameTop * scale + top;
  const y = taskForce ? frameY - 2.5 : frameY - 2;
  const spacing = mark.startsWith("X") ? 3.2 : 2.4;
  const markPaths = [...mark].map((letter, index) => {
    const x = 12 + (index - (mark.length - 1) / 2) * spacing;
    if (letter === "•") return { d: `M${x - 0.65} ${y}a.65 .65 0 1 0 1.3 0a.65 .65 0 1 0 -1.3 0Z`, solid: true };
    if (letter === "X") return { d: `M${x - 1} ${y - 1.1}l2 2.2m0 -2.2l-2 2.2` };
    if (letter === "Ø") return { d: `M${x - 1.2} ${y}a1.2 1.2 0 1 0 2.4 0a1.2 1.2 0 1 0 -2.4 0M${x - 1.4} ${y + 1.4}l2.8 -2.8` };
    return { d: `M${x} ${y - 1.25}v2.5` };
  });
  if (taskForce) {
    const halfWidth = Math.max(3, (mark.length - 1) * spacing / 2 + 2.1);
    markPaths.push({ d: `M${12 - halfWidth} ${frameY}v-4.1h${2 * halfWidth}v4.1` });
  }
  const labels = [
    { field: "T", value: designation, x: 2, align: "left" as const },
    { field: "M", value: higherFormation, x: 22, align: "right" as const },
  ].filter(({ value }) => value).map((label) => ({
    ...label,
    y: 22,
    size: Math.min(3.5, 10 / (0.72 * label.value.length)),
  }));
  return { left, top, scale, markPaths, labels };
}
