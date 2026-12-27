import assert from "node:assert/strict";
import { test } from "node:test";
import { loadSource } from "./security/load-source.mjs";

test("les légendes automatiques suivent la langue sans modifier les noms ni les clés des groupes", () => {
  const { getLegendEntries, getLegendDisplayTitle } = loadSource("editor/legend-entry.ts");
  const { getLocalization } = loadSource("lib/dromap/i18n/locale.ts");
  const { t } = getLocalization("en");
  const marker = {
    type: "Feature", id: "marker", geometry: { type: "Point", coordinates: [0, 0] },
    properties: { type: "marker", label: "Marqueur", style: {} },
  };
  const boundary = {
    type: "Feature", id: "boundary", geometry: { type: "LineString", coordinates: [[0, 0], [1, 1]] },
    properties: { type: "line", style: { natoBoundaryEchelon: "regiment" } },
  };
  const features = [marker, boundary];
  const fr = getLegendEntries(features);
  const en = getLegendEntries(features, { t });
  assert.deepEqual(fr.map(entry => entry.label), ["Marqueur", "Limite de fuseau — Régiment"]);
  assert.deepEqual(en.map(entry => entry.label), ["Marker", "Boundary — Regiment"]);
  assert.deepEqual(en.map(entry => entry.dedupeKey), fr.map(entry => entry.dedupeKey));
  assert.equal(getLegendDisplayTitle("Légende", t), "Legend");
  assert.equal(getLegendDisplayTitle("Mon atlas", t), "Mon atlas");
  assert.equal(getLegendEntries(features, { t, legendGroupLabels: { [fr[0].dedupeKey]: "Marqueur" } })[0].label, "Marqueur");
  marker.properties.legendLabel = "Marqueur";
  assert.equal(getLegendEntries(features, { t })[0].label, "Marqueur");
});

test("la mention applique le texte personnalisé tout en conservant DroMap", () => {
  const { getGuestWatermarkLabel } = loadSource("lib/dromap/guest-watermark.ts");
  const { useEditorExportStore: store } = loadSource("stores/editor-export.ts");

  assert.equal(getGuestWatermarkLabel(), "Cartographie réalisée avec DroMap");
  store.getState().setGuestWatermarkText({ prefix: "", suffix: "" });
  assert.equal(getGuestWatermarkLabel(store.getState().guestWatermarkText), "DroMap");

  store.getState().setGuestWatermarkText({ prefix: "  Atlas avec", suffix: " · Édition 2026 " });
  store.getState().resetExportLegendConfig();
  assert.equal(getGuestWatermarkLabel(store.getState().guestWatermarkText), "Atlas avec DroMap · Édition 2026");
});

test("un dépôt dans un sous-titre enregistre la section et l'ordre ensemble", () => {
  const { useEditorExportStore: store } = loadSource("stores/editor-export.ts");
  const id = store.getState().addCustomLegendEntry({
    label: "Repère",
    section: "Général",
    symbol: "marker",
    color: "#175131",
    fillColor: "#ffffff",
    dashStyle: "solid",
  });
  const groupKey = `custom:${id}`;
  const snapshots = [];
  const unsubscribe = store.subscribe((state) => snapshots.push(state));
  store.getState().moveLegendGroup(groupKey, "Secteur nord", ["masqué", groupKey]);
  unsubscribe();

  assert.equal(snapshots.length, 1);
  assert.deepEqual(snapshots[0].legendGroupOrder, ["masqué", groupKey]);
  assert.equal(snapshots[0].legendGroupSections[groupKey], "Secteur nord");
  assert.equal(snapshots[0].customLegendEntries[0].section, "Secteur nord");
});

test("l’index des zones conserve les superpositions, leur couleur et leurs réglages", () => {
  const { getLegendEntries } = loadSource("editor/legend-entry.ts");
  const zone = (id, x, y, fillColor) => ({
    type: "Feature",
    id,
    geometry: {
      type: "Polygon",
      coordinates: [[[x, y], [x + 2, y], [x + 2, y + 2], [x, y + 2], [x, y]]],
    },
    properties: {
      type: "zone",
      label: id,
      style: { fillColor, fillOpacity: 0.5, zoneFillEnabled: true },
    },
  });
  const overlapping = [zone("rouge", 0, 0, "#ff0000"), zone("bleu", 1, 0.5, "#0000ff")];
  const distant = Array.from({ length: 10 }, (_, index) =>
    zone(`distante-${index}`, 10 + index * 3, 0, "#00ff00"),
  );
  const expected = getLegendEntries(overlapping).filter((entry) => entry.isAutomaticOverlap);
  assert.equal(expected.length, 1);
  const features = [...distant.slice(0, 5), ...overlapping, ...distant.slice(5)];
  assert.deepEqual(getLegendEntries(features).filter((entry) => entry.isAutomaticOverlap), expected);
  const key = expected[0].dedupeKey;
  const edited = getLegendEntries(features, {
    legendGroupSections: { [key]: "Recouvrements" },
    legendGroupLabels: { [key]: "Couverture commune" },
  }).find((entry) => entry.dedupeKey === key);
  assert.deepEqual(edited, { ...expected[0], section: "Recouvrements", label: "Couverture commune" });
});
