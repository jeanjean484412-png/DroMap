import type { DroMapFeature } from "@/lib/dromap/feature";

export type DroMapFeatureDrawOrderAction =
  | "bring-forward"
  | "send-backward"
  | "bring-to-front"
  | "send-to-back";

const FEATURE_ORDER_STEP = 1000;

function isZoneFeature(feature: DroMapFeature) {
  return feature.properties.type === "zone";
}

function getFeatureLayerRenderOrder(feature: DroMapFeature) {
  const order = feature.properties.layerRenderOrder;

  return typeof order === "number" && Number.isFinite(order) ? order : 0;
}

function getExplicitFeatureOrder(feature: DroMapFeature) {
  const order = feature.properties.order;

  if (typeof order !== "number" || !Number.isFinite(order)) {
    return null;
  }

  return order;
}

function hasDefaultZoneOrder(feature: DroMapFeature) {
  return isZoneFeature(feature) && getExplicitFeatureOrder(feature) === null;
}

function getOrderedFeaturePosition(feature: DroMapFeature, index = 0) {
  const explicitOrder = getExplicitFeatureOrder(feature);

  if (explicitOrder !== null) {
    return explicitOrder;
  }

  // A new boundary starts behind other movable objects until explicitly reordered.
  return feature.properties.type === "line" && feature.properties.style.natoBoundaryEchelon &&
    feature.properties.style.natoBoundaryEchelon !== "none"
    ? 0
    : (index + 1) * FEATURE_ORDER_STEP;
}

export function getFeatureDrawOrder(feature: DroMapFeature, index = 0) {
  if (hasDefaultZoneOrder(feature)) {
    return index / 1000;
  }

  return getOrderedFeaturePosition(feature, index);
}

export function getFeaturesByDrawOrder(features: DroMapFeature[]) {
  return features
    .map((feature, index) => ({ feature, index }))
    .sort((a, b) => {
      // Clusters are overlays across all source layers, including explicitly raised zones.
      const overlay = Number(!!a.feature.properties.style?.clusterBadge) - Number(!!b.feature.properties.style?.clusterBadge);
      if (overlay) return overlay;
      const layerOrderDiff =
        getFeatureLayerRenderOrder(a.feature) -
        getFeatureLayerRenderOrder(b.feature);

      if (layerOrderDiff !== 0) {
        return layerOrderDiff;
      }

      const aIsZone = hasDefaultZoneOrder(a.feature);
      const bIsZone = hasDefaultZoneOrder(b.feature);

      if (aIsZone && !bIsZone) {
        return -1;
      }

      if (!aIsZone && bIsZone) {
        return 1;
      }

      if (aIsZone && bIsZone) {
        return a.index - b.index;
      }

      const orderDiff =
        getOrderedFeaturePosition(a.feature, a.index) -
        getOrderedFeaturePosition(b.feature, b.index);

      if (orderDiff !== 0) {
        return orderDiff;
      }

      return a.index - b.index;
    })
    .map((item) => item.feature);
}

function setFeatureOrder(feature: DroMapFeature, order: number): DroMapFeature {
  if (feature.properties.order === order) {
    return feature;
  }

  return {
    ...feature,
    properties: {
      ...feature.properties,
      order,
    },
  };
}

function removeFeatureOrder(feature: DroMapFeature): DroMapFeature {
  if (feature.properties.order === undefined) {
    return feature;
  }

  const nextProperties = { ...feature.properties };
  delete nextProperties.order;

  return {
    ...feature,
    properties: nextProperties,
  };
}

function normalizeOrderedFeatures(features: DroMapFeature[]) {
  return getFeaturesByDrawOrder(features)
    .filter((feature) => !hasDefaultZoneOrder(feature))
    .map((feature, index) =>
      setFeatureOrder(feature, (index + 1) * FEATURE_ORDER_STEP),
    );
}

/**
 * Les zones sans ordre explicite gardent leur arrière-plan par défaut.
 */
export function normalizeFeatureDrawOrdersForPersistence(
  features: DroMapFeature[],
) {
  const normalizedFeaturesById = new Map(
    normalizeOrderedFeatures(features).map((feature) => [
      feature.id,
      feature,
    ]),
  );

  return features.map((feature) => normalizedFeaturesById.get(feature.id) ?? feature);
}

export function reorderFeatureDrawOrder(
  features: DroMapFeature[],
  featureId: string,
  action: DroMapFeatureDrawOrderAction,
) {
  const normalizedFeatures = normalizeFeatureDrawOrdersForPersistence(features);
  const selectedFeature = normalizedFeatures.find(
    (feature) => feature.id === featureId,
  );

  if (!selectedFeature) return features;
  const toBack = action === "send-to-back" || action === "send-backward";
  if (toBack && isZoneFeature(selectedFeature)) {
    if (hasDefaultZoneOrder(selectedFeature)) return features;
    return normalizedFeatures.map((feature) =>
      feature.id === featureId ? removeFeatureOrder(feature) : feature,
    );
  }

  const others = normalizeOrderedFeatures(normalizedFeatures)
    .filter((feature) => feature.id !== featureId);
  const reordered = toBack ? [selectedFeature, ...others] : [...others, selectedFeature];
  const ordersById = new Map(
    reordered.map((feature, index) => [
      feature.id,
      setFeatureOrder(feature, (index + 1) * FEATURE_ORDER_STEP),
    ]),
  );

  return normalizedFeatures.map((feature) => ordersById.get(feature.id) ?? feature);
}

export function getFeatureOrderLabel(feature: DroMapFeature, index: number) {
  if (hasDefaultZoneOrder(feature)) {
    return "arrière-plan par défaut";
  }

  return `${Math.round(getFeatureDrawOrder(feature, index))}`;
}
