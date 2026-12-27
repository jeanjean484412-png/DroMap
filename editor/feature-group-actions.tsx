"use client";

import { useLanguage } from "@/components/dromap-product/language-provider";
import { isBoundaryFillZoneFeature, isFeatureGeometryLocked, type DroMapFeature } from "@/lib/dromap/feature";
import { useEditorFeaturesStore } from "@/stores/editor-features";
import { isFeatureEffectivelyLocked, type DroMapLayer } from "@/stores/editor-layers";

export function isSingleFeatureGroup(features: DroMapFeature[]) {
  const groupId = features[0]?.properties.featureGroupId;
  return Boolean(groupId && features.every((feature) => feature.properties.featureGroupId === groupId));
}

export function FeatureGroupActions({ features, layers }: {
  features: DroMapFeature[];
  layers: DroMapLayer[];
}) {
  const { t } = useLanguage();
  const groupedFeatures = features.filter((feature) => feature.properties.featureGroupId);
  const singleGroup = isSingleFeatureGroup(features);
  const canFuse = features.length > 1 && !singleGroup &&
    features.every((feature) => !isFeatureEffectivelyLocked(feature, layers) &&
      !isFeatureGeometryLocked(feature) && !isBoundaryFillZoneFeature(feature));
  const canUnfuse = groupedFeatures.length > 0 &&
    groupedFeatures.every((feature) => !isFeatureEffectivelyLocked(feature, layers));
  const buttonClass = "h-9 shrink-0 rounded-lg border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-45";

  function fuse() {
    const featureGroupId = crypto.randomUUID();
    useEditorFeaturesStore.getState().updateFeaturesWithHistory(
      features.map((feature) => feature.id),
      (feature) => ({ ...feature, properties: { ...feature.properties, featureGroupId } }),
    );
  }

  function unfuse() {
    useEditorFeaturesStore.getState().updateFeaturesWithHistory(
      groupedFeatures.map((feature) => feature.id),
      (feature) => {
        const { featureGroupId: _featureGroupId, ...properties } = feature.properties;
        return { ...feature, properties };
      },
    );
  }

  return (
    <>
      <button type="button" className={buttonClass} onClick={fuse} disabled={!canFuse}
        title={singleGroup ? t("Les objets sont déjà fusionnés") : canFuse ? t("Former un groupe déplaçable") : t("Sélectionne plusieurs objets déplaçables")}>
        {t("Fusionner")}
      </button>
      <button type="button" className={buttonClass} onClick={unfuse} disabled={!canUnfuse}
        title={groupedFeatures.length === 0 ? t("Sélectionne un groupe pour le défusionner") : canUnfuse ? t("Dissoudre le groupe") : t("Déverrouille le groupe pour le défusionner")}>
        {t("Défusionner")}
      </button>
    </>
  );
}
