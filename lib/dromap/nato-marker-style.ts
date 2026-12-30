import { MAX_MARKER_SIZE, MIN_MARKER_SIZE } from "@/editor/feature-style";

export const DEFAULT_LIBRARY_MARKER_COLOR = "#000000";

const NATO_COLORS: Readonly<Record<string, string>> = {
  "1": "#a16207",
  "3": "#2563eb",
  "4": "#15803d",
  "6": "#dc2626",
};

export const NATO_AFFILIATIONS = [
  { code: "3", label: "Ami", color: NATO_COLORS["3"] },
  { code: "6", label: "Ennemi (ENI)", color: NATO_COLORS["6"] },
  { code: "4", label: "Neutre", color: NATO_COLORS["4"] },
  { code: "1", label: "Inconnu", color: NATO_COLORS["1"] },
] as const;

export const NATO_MISSION_AFFILIATIONS = [
  ...NATO_AFFILIATIONS,
  { label: "Non renseignée", color: DEFAULT_LIBRARY_MARKER_COLOR },
] as const;

export const NATO_ECHELONS = [
  { value: "none", mark: "", label: "Sans échelon" },
  { value: "team", mark: "•", label: "Équipe" },
  { value: "squad", mark: "••", label: "Groupe" },
  { value: "platoon", mark: "•••", label: "Section / peloton" },
  { value: "company", mark: "|", label: "Compagnie / escadron / batterie" },
  { value: "battalion", mark: "||", label: "Bataillon" },
  { value: "regiment", mark: "|||", label: "Régiment" },
  { value: "brigade", mark: "X", label: "Brigade" },
  { value: "division", mark: "XX", label: "Division" },
  { value: "corps", mark: "XXX", label: "Corps d’armée" },
  { value: "army", mark: "XXXX", label: "Armée" },
  { value: "army-group", mark: "XXXXX", label: "Groupe d’armées" },
] as const;

export type NatoEchelon = (typeof NATO_ECHELONS)[number]["value"] | "section";
export type NatoUnitStyle = { natoEchelon?: NatoEchelon; natoTaskForce?: boolean; natoDesignation?: string; natoHigherFormation?: string };
export type NatoMarkerDefaults = NatoUnitStyle & {
  color?: string;
  markerSize?: number;
  weight?: number;
  opacity?: number;
  markerFilled?: boolean;
  fillOpacity?: number;
};

export type NatoMarkerPresets = {
  defaults: NatoMarkerDefaults;
  defaultSymbolId?: string;
  overrides: Record<string, NatoMarkerDefaults>;
};
export type NatoMissionStyle = { natoMissionLength?: number; natoMissionRadius?: number; natoMissionSpacing?: number };
export type NatoMissionDimension = keyof NatoMissionStyle;

export function clampNatoMissionDimension(dimension: NatoMissionDimension, value: number) {
  const max = dimension === "natoMissionLength" ? 96 : dimension === "natoMissionSpacing" ? 48 : 60;
  const min = dimension === "natoMissionSpacing" ? -1.5 : 0;
  return Number.isFinite(value) ? Math.min(max, Math.max(min, Math.round(value * 2) / 2)) : 0;
}

export function getNatoMissionDimensions(style?: NatoMissionStyle) {
  return {
    length: clampNatoMissionDimension("natoMissionLength", style?.natoMissionLength ?? 0),
    radius: clampNatoMissionDimension("natoMissionRadius", style?.natoMissionRadius ?? 0),
    spacing: clampNatoMissionDimension("natoMissionSpacing", style?.natoMissionSpacing ?? 0),
  };
}
export const DEFAULT_NATO_ECHELON: NatoEchelon = "division";
export const DEFAULT_NATO_BOUNDARY_ECHELON: NatoEchelon = "regiment";
export const DEFAULT_NATO_LABEL = "1";
export const DEFAULT_NATO_SYMBOL_STROKE_WIDTH = 3;
export const MIN_NATO_SYMBOL_STROKE_WIDTH = 0.5;
export const DEFAULT_NATO_FILL_OPACITY = 0.15;
export const MAX_NATO_LABEL_LENGTH = 16;
export const DEFAULT_NATO_UNIT_STYLE = {
  natoEchelon: DEFAULT_NATO_ECHELON,
  natoTaskForce: false,
  natoDesignation: DEFAULT_NATO_LABEL,
  natoHigherFormation: DEFAULT_NATO_LABEL,
} as const;

export function isNatoMissionSymbol(id: string) {
  return /^nato-\d{4}25\d{4}(?:34\d{4}|151205|152100)\d{14}$/.test(id) || id.startsWith("nato-mission-");
}

export function getNatoMarkerDefaultColor(id: string) {
  if (isNatoMissionSymbol(id)) return DEFAULT_LIBRARY_MARKER_COLOR;
  if (!/^nato-\d{30}$/.test(id)) return undefined;
  if (id.slice(9, 11) === "25") return DEFAULT_LIBRARY_MARKER_COLOR;
  return NATO_COLORS[id[8]];
}

export function getLibraryMarkerColor(id: string) {
  return getNatoMarkerDefaultColor(id) ?? DEFAULT_LIBRARY_MARKER_COLOR;
}

export function isNatoLibrarySymbol(id: string) {
  return !isNatoMissionSymbol(id) && getNatoMarkerDefaultColor(id) !== undefined;
}

export function getNatoFillOpacity(value: number | undefined) {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.max(0, Math.min(1, value))
    : DEFAULT_NATO_FILL_OPACITY;
}

export function supportsNatoEchelon(id: string) {
  const set = id.slice(9, 11);
  return !isNatoMissionSymbol(id) && set !== "25" && set !== "36" &&
    !(set === "30" && id.slice(15, 21) === "150000") && getNatoMarkerDefaultColor(id) !== undefined;
}

export function getNatoPlacementStyle(id: string) {
  const color = getNatoMarkerDefaultColor(id);
  if (!color) return undefined;
  const mission = isNatoMissionSymbol(id);
  const framed = supportsNatoEchelon(id);
  return {
    color: mission ? NATO_COLORS["3"] : color,
    markerFilled: framed,
    markerSize: 50,
    weight: mission ? 5 : DEFAULT_NATO_SYMBOL_STROKE_WIDTH,
    opacity: 1,
    ...(framed ? { ...DEFAULT_NATO_UNIT_STYLE, fillOpacity: DEFAULT_NATO_FILL_OPACITY } : {}),
  };
}

export function normalizeNatoMarkerDefaults(value: unknown): NatoMarkerDefaults {
  if (!value || typeof value !== "object") return {};
  const source = value as Record<string, unknown>;
  const result: NatoMarkerDefaults = {};
  const limits = {
    markerSize: [MIN_MARKER_SIZE, MAX_MARKER_SIZE],
    weight: [MIN_NATO_SYMBOL_STROKE_WIDTH, 13],
    opacity: [0.1, 1],
    fillOpacity: [0, 1],
  } as const;
  for (const key of Object.keys(limits) as Array<keyof typeof limits>) {
    const number = source[key];
    if (typeof number === "number" && Number.isFinite(number)) {
      result[key] = Math.min(limits[key][1], Math.max(limits[key][0], number));
    }
  }
  if (typeof source.color === "string" && /^#[\da-f]{6}$/i.test(source.color)) result.color = source.color.toLowerCase();
  for (const key of ["markerFilled", "natoTaskForce"] as const) {
    if (typeof source[key] === "boolean") result[key] = source[key];
  }
  for (const key of ["natoDesignation", "natoHigherFormation"] as const) {
    if (typeof source[key] === "string") result[key] = source[key].slice(0, MAX_NATO_LABEL_LENGTH);
  }
  if (source.natoEchelon === "section" || NATO_ECHELONS.some(({ value }) => value === source.natoEchelon)) {
    result.natoEchelon = getNatoEchelon(source.natoEchelon).value;
  }
  return result;
}

export function normalizeNatoMarkerPresets(value: unknown): NatoMarkerPresets {
  if (!value || typeof value !== "object") return { defaults: {}, overrides: {} };
  const saved = value as Partial<NatoMarkerPresets>;
  const overrides = Object.fromEntries(
    Object.entries(saved.overrides ?? {})
      .filter(([id]) => getNatoPlacementStyle(id))
      .map(([id, style]) => [id, normalizeNatoMarkerDefaults(style)]),
  );
  const defaultSymbolId = typeof saved.defaultSymbolId === "string" && getNatoPlacementStyle(saved.defaultSymbolId)
    ? saved.defaultSymbolId : undefined;
  return { defaults: normalizeNatoMarkerDefaults(saved.defaults), defaultSymbolId, overrides };
}

export function resolveNatoPlacementStyle(
  id: string,
  account: NatoMarkerDefaults,
  project: NatoMarkerPresets,
) {
  const nativeStyle = getNatoPlacementStyle(id);
  if (!nativeStyle) return undefined;
  return {
    ...DEFAULT_NATO_UNIT_STYLE,
    fillOpacity: undefined,
    ...nativeStyle,
    ...account,
    ...project.defaults,
    // Une couleur de compte ou de projet ne doit pas masquer l’affiliation choisie.
    ...(supportsNatoEchelon(id) && { color: nativeStyle.color }),
    ...project.overrides[id],
  };
}

export function getNatoEchelon(value: unknown) {
  // Les projets déjà enregistrés peuvent contenir l’ancienne valeur « section ».
  const key = value === "section" ? "platoon" : value ?? DEFAULT_NATO_ECHELON;
  return NATO_ECHELONS.find((option) => option.value === key) ?? NATO_ECHELONS[0];
}

export function getNatoLabel(value: unknown) {
  return typeof value === "string" ? value.slice(0, MAX_NATO_LABEL_LENGTH).trim() : DEFAULT_NATO_LABEL;
}

export type NatoFrameGeometry = {
  frameTop?: number;
  frameBottom?: number;
  amplifierTop?: number;
  labelInset?: number;
  staff?: { x: number; bottom: number };
};

export function getNatoAmplifier(
  id: string,
  style: NatoUnitStyle | undefined,
  { frameTop = 3, frameBottom = 24 - frameTop, amplifierTop = frameTop, labelInset = 2.5, staff }: NatoFrameGeometry = {},
  strokeWidth = 2,
) {
  if (!supportsNatoEchelon(id)) return null;
  const { mark } = getNatoEchelon(style?.natoEchelon);
  const taskForce = style?.natoTaskForce === true;
  const designation = getNatoLabel(style?.natoDesignation);
  const higherFormation = getNatoLabel(style?.natoHigherFormation);
  const hasLabels = !!(designation || higherFormation);
  if (!mark && !taskForce && !hasLabels) return null;
  const hasTopMarks = !!(mark || taskForce);
  const markStrokeWidth = Math.min(0.9, Math.max(0.25, strokeWidth * 0.8));
  const markStrokeRadius = markStrokeWidth / 2;
  const gap = 0.9;
  const dotRadius = 0.65;
  const markHalfHeight = mark.startsWith("•") ? dotRadius : 1.25 + markStrokeRadius;
  const bracketHeight = 4.5;
  const topSpace = taskForce ? bracketHeight : gap + 2 * markHalfHeight;
  const labelSize = 3.5;
  const preferredScale = 0.76;
  const drawingHeight = (staff?.bottom ?? frameBottom) - amplifierTop + strokeWidth;
  const scale = hasTopMarks ? Math.min(preferredScale, (23 - topSpace) / drawingHeight) : preferredScale;
  const left = (24 - 24 * scale) / 2;
  const frameStrokeRadius = strokeWidth * scale / 2;
  const top = hasTopMarks
    ? Math.max(1.1, 0.5 + topSpace + frameStrokeRadius - amplifierTop * scale)
    : 1.1;
  const topEdge = amplifierTop * scale + top - frameStrokeRadius;
  const bracketBottom = topEdge + markStrokeRadius;
  const y = taskForce ? topEdge - bracketHeight / 2 + markStrokeRadius : topEdge - gap - markHalfHeight;
  const spacing = mark.startsWith("X") ? 3.2 : 2.4;
  const markPaths = [...mark].map((letter, index) => {
    const x = 12 + (index - (mark.length - 1) / 2) * spacing;
    if (letter === "•") return { d: `M${x - dotRadius} ${y}a.65 .65 0 1 0 1.3 0a.65 .65 0 1 0 -1.3 0Z`, solid: true };
    const height = taskForce ? 2 : 2.5;
    if (letter === "X") return { d: `M${x - 1} ${y - height / 2}l2 ${height}m0 -${height}l-2 ${height}` };
    return { d: `M${x} ${y - height / 2}v${height}` };
  });
  if (taskForce) {
    const halfWidth = Math.max(3, (mark.length - 1) * spacing / 2 + 2.1);
    markPaths.push({ d: `M${12 - halfWidth} ${bracketBottom}v-${bracketHeight}h${2 * halfWidth}v${bracketHeight}` });
  }
  const labelGap = frameStrokeRadius + 0.65;
  const labelY = top + frameBottom * scale - labelSize / 2;
  const labels = [
    { field: "T", value: designation, x: left + Math.min(labelInset, staff?.x ?? labelInset) * scale - labelGap, align: "right" as const },
    { field: "M", value: higherFormation, x: 24 - left - labelInset * scale + labelGap, align: "left" as const },
  ].filter(({ value }) => value).map((label) => ({ ...label, y: labelY, size: labelSize }));
  return { left, top, scale, markStrokeWidth, markPaths, labels };
}
