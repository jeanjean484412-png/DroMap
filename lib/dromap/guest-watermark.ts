export type GuestWatermarkText = {
  prefix: string;
  suffix: string;
};

export const DEFAULT_GUEST_WATERMARK_TEXT: GuestWatermarkText = {
  prefix: "Cartographie réalisée avec",
  suffix: "",
};

export const GUEST_WATERMARK_PART_MAX_LENGTH = 48;
export const GUEST_WATERMARK_FONT_FAMILY = "system-ui, sans-serif";
export const GUEST_WATERMARK_FONT_WEIGHT = 600;
export const GUEST_WATERMARK_FILL = "rgba(15, 23, 42, 0.78)";
export const GUEST_WATERMARK_STROKE = "rgba(255, 255, 255, 0.85)";

export function normalizeGuestWatermarkText(value: unknown): GuestWatermarkText {
  function readPart(part: unknown, fallback: string) {
    if (typeof part !== "string") return fallback;
    return part
      .replace(/\p{Bidi_Control}/gu, "")
      .replace(/\s+/gu, " ")
      .trim()
      .slice(0, GUEST_WATERMARK_PART_MAX_LENGTH)
      .replace(/[\uD800-\uDFFF]/gu, "\uFFFD")
      .trimEnd();
  }

  const parts = value as Partial<GuestWatermarkText> | null | undefined;
  return {
    prefix: readPart(parts?.prefix, DEFAULT_GUEST_WATERMARK_TEXT.prefix),
    suffix: readPart(parts?.suffix, DEFAULT_GUEST_WATERMARK_TEXT.suffix),
  };
}

export function getGuestWatermarkLabel(value?: GuestWatermarkText) {
  const { prefix, suffix } = normalizeGuestWatermarkText(value);
  return [prefix, "DroMap", suffix].filter(Boolean).join(" ");
}

export function getGuestWatermarkFontSize(mapWidth: number) {
  return Math.max(12, Math.min(20, Math.round(mapWidth / 110)));
}
