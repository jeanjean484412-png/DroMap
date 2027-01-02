import type { DroMapFeature, DroMapFeatureStyle } from "@/lib/dromap/feature";
import { getFeatureMarkerSize, getFeatureMarkerSizeLimits } from "@/editor/feature-style";
import { MAX_TEXT_FONT_SIZE, MIN_TEXT_FONT_SIZE } from "@/editor/text-rendering";

const MIN_VISUAL_SCALE = 1 / 64;
const MAX_VISUAL_SCALE = 64;

let currentEditorMapZoom: number | null = null;
let editorFeatureVisualScalingEnabled = false;

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function scaleNumber(
  value: unknown,
  fallback: number,
  scale: number,
  min: number,
  max: number,
) {
  const numericValue = Number(value ?? fallback);
  const baseValue = Number.isFinite(numericValue) ? numericValue : fallback;

  return clamp(baseValue * scale, min, max);
}

export function setCurrentEditorMapZoom(zoom: number | null | undefined) {
  currentEditorMapZoom = isFiniteNumber(zoom) ? zoom : null;
}

export function getCurrentEditorMapZoom() {
  return currentEditorMapZoom;
}

export function setEditorFeatureVisualScalingEnabled(enabled: boolean) {
  editorFeatureVisualScalingEnabled = enabled;
}

export function getEditorFeatureVisualScalingEnabled() {
  return editorFeatureVisualScalingEnabled;
}

// Older projects can contain screen sizes saved at the saturated zoom of 40.
// Recover the on-map size once, at the saved workspace zoom, before editing.
export function restoreLegacyFeatureSizes(
  features: DroMapFeature[],
  referenceZoom: number | null | undefined,
) {
  if (!isFiniteNumber(referenceZoom) || referenceZoom >= 40) return features;
  return features.map(feature => {
    const { type, style } = feature.properties;
    if (type !== "marker" && type !== "text") return feature;
    const zoomKey = type === "marker" ? "visualReferenceZoom" : "textReferenceZoom";
    const sizeKey = type === "marker" ? "markerSize" : "fontSize";
    if (style?.[zoomKey] !== 40 || !isFiniteNumber(style[sizeKey])) return feature;
    const scale = getVisualZoomScale(referenceZoom, 40);
    const limits = type === "marker"
      ? getFeatureMarkerSizeLimits(feature)
      : { min: MIN_TEXT_FONT_SIZE, max: MAX_TEXT_FONT_SIZE };
    const size = clamp(style[sizeKey] * scale, limits.min, limits.max);
    const next = { ...style, [zoomKey]: referenceZoom, [sizeKey]: size };
    delete next.renderScale;
    return { ...feature, properties: { ...feature.properties, style: next } };
  });
}

export function getFeatureVisualReferenceZoom(
  feature: DroMapFeature,
  fallbackZoom: number,
) {
  const style = feature.properties?.style ?? {};
  const rawReferenceZoom =
    feature.properties?.type === "text"
      ? style.textReferenceZoom
      : style.visualReferenceZoom;

  if (isFiniteNumber(rawReferenceZoom)) {
    return rawReferenceZoom;
  }

  return isFiniteNumber(fallbackZoom) ? fallbackZoom : 0;
}

export function getVisualZoomScale(
  currentZoom: number,
  referenceZoom: number,
) {
  if (!isFiniteNumber(currentZoom) || !isFiniteNumber(referenceZoom)) {
    return 1;
  }

  return clamp(
    2 ** (currentZoom - referenceZoom),
    MIN_VISUAL_SCALE,
    MAX_VISUAL_SCALE,
  );
}

export function getFeatureVisualScaleForStaticRender(
  feature: DroMapFeature,
  currentZoom: number,
  fallbackReferenceZoom: number,
) {
  // Un rendu statique (par exemple la miniature du dashboard) ne doit pas
  // dépendre du mode courant de l’éditeur. Il relit directement le zoom de
  // référence enregistré sur l’objet afin de conserver exactement la même
  // proportion cartographique que l’éditeur, la preview et l’export.
  if (!isFiniteNumber(currentZoom)) {
    return 1;
  }

  const referenceZoom = getFeatureVisualReferenceZoom(
    feature,
    fallbackReferenceZoom,
  );

  return getVisualZoomScale(currentZoom, referenceZoom);
}

export function getFeatureVisualScale(
  feature: DroMapFeature,
  currentZoom: number,
  fallbackReferenceZoom: number,
) {
  // Avant validation d'une zone de travail, les marqueurs, lignes et zones
  // conservent une taille écran fixe. Le texte reste volontairement
  // géographique et continue donc de suivre le zoom dans tous les modes.
  if (
    feature.properties?.type !== "text" &&
    !editorFeatureVisualScalingEnabled
  ) {
    return 1;
  }

  return getFeatureVisualScaleForStaticRender(feature, currentZoom, fallbackReferenceZoom);
}

export function ensureFeatureVisualReferenceZoom(
  feature: DroMapFeature,
  referenceZoom = currentEditorMapZoom,
): DroMapFeature {
  if (
    feature.properties?.type === "text" ||
    isFiniteNumber(feature.properties?.style?.visualReferenceZoom) ||
    !isFiniteNumber(referenceZoom)
  ) {
    return feature;
  }

  return {
    ...feature,
    properties: {
      ...feature.properties,
      style: {
        ...feature.properties.style,
        visualReferenceZoom: referenceZoom,
      },
    },
  };
}

export function getMarkerSizeForVisualScale(feature: DroMapFeature, scale: number) {
  const effectiveScale = Math.abs(scale - 1) < 0.0001 ? 1 : scale;
  return scaleNumber(getFeatureMarkerSize(feature), 18, effectiveScale, 0.5, 4096);
}

export function scaleFeatureForVisualZoom(
  feature: DroMapFeature,
  currentZoom: number,
  fallbackReferenceZoom: number,
  options: { scaleText?: boolean; useStoredReference?: boolean } = {},
): DroMapFeature {
  const readScale = options.useStoredReference ? getFeatureVisualScaleForStaticRender : getFeatureVisualScale;
  const scale = readScale(feature, currentZoom, fallbackReferenceZoom);

  if (Math.abs(scale - 1) < 0.0001) {
    return {
      ...feature,
      properties: {
        ...feature.properties,
        style: {
          ...feature.properties.style,
          ...(feature.properties.type === "marker" ? { markerSize: getFeatureMarkerSize(feature) } : {}),
          renderScale: 1,
        },
      },
    };
  }

  const type = feature.properties?.type;
  const style = feature.properties?.style ?? {};
  const nextStyle: DroMapFeatureStyle = {
    ...style,
    renderScale: scale,
  };

  if (type === "marker") {
    nextStyle.markerSize = getMarkerSizeForVisualScale(feature, scale);
  } else if (type === "line") {
    nextStyle.weight = scaleNumber(style.weight, 3, scale, 0.25, 512);
    nextStyle.dashLength = scaleNumber(style.dashLength, 12, scale, 0.25, 2048);
    nextStyle.dashGap = scaleNumber(style.dashGap, 8, scale, 0.25, 2048);
  } else if (type === "zone") {
    nextStyle.weight = scaleNumber(style.weight, 2, scale, 0.25, 512);
    nextStyle.dashLength = scaleNumber(style.dashLength, 12, scale, 0.25, 2048);
    nextStyle.dashGap = scaleNumber(style.dashGap, 8, scale, 0.25, 2048);
    nextStyle.zoneHatchingWeight = scaleNumber(
      style.zoneHatchingWeight,
      2,
      scale,
      0.25,
      512,
    );
    nextStyle.zoneHatchingSpacing = scaleNumber(
      style.zoneHatchingSpacing,
      14,
      scale,
      0.5,
      4096,
    );
    nextStyle.zoneDotsRadius = scaleNumber(
      style.zoneDotsRadius,
      2,
      scale,
      0.25,
      1024,
    );
    nextStyle.zoneDotsSpacing = scaleNumber(
      style.zoneDotsSpacing,
      14,
      scale,
      0.5,
      4096,
    );
  } else if (type === "text" && options.scaleText === true) {
    nextStyle.fontSize = scaleNumber(style.fontSize, 22, scale, 1, 4096);
    nextStyle.textBorderWidth = scaleNumber(
      style.textBorderWidth,
      2,
      scale,
      0.25,
      512,
    );
  }

  return {
    ...feature,
    properties: {
      ...feature.properties,
      style: nextStyle,
    },
  };
}
