import assert from "node:assert/strict";
import { test } from "node:test";
import { loadSource } from "./security/load-source.mjs";

const { MAIN_MARKER_LIBRARY_SYMBOLS } = loadSource("editor/marker-symbol-catalog.ts");
const { normalizeMarkerSearchText, searchMarkerSymbols } = loadSource("editor/marker-symbol-search.ts");
const { MARKER_LIBRARY_PAGE_SIZE } = loadSource("editor/marker-symbol-data.ts");

function search(query) {
  return searchMarkerSymbols(MAIN_MARKER_LIBRARY_SYMBOLS, normalizeMarkerSearchText(query));
}

test("les pictogrammes en couleur sont recherchables dans les deux langues et gardent leur palette", async () => {
  const { getLocalization } = loadSource("lib/dromap/i18n/locale.ts");
  const markers = loadSource("editor/marker-symbol.ts");
  await markers.loadMarkerSymbolCatalog();
  const { COLOR_MARKER_SYMBOLS: options } = loadSource("editor/color-marker-symbols.ts");
  const { DROMAP_MARKER_SYMBOL_CATEGORIES } = loadSource("editor/marker-symbol-data.ts");
  assert.ok(!DROMAP_MARKER_SYMBOL_CATEGORIES.some(({ id }) => id === "color-markers"));
  for (const { id, label, categoryId } of options) {
    assert.ok(DROMAP_MARKER_SYMBOL_CATEGORIES.some(({ id }) => id === categoryId), id);
    assert.equal(markers.getBuiltinMarkerCategoryId(id), categoryId);
    assert.equal(MAIN_MARKER_LIBRARY_SYMBOLS.find((option) => option.id === id)?.categoryId, categoryId);
    const symbol = { type: "builtin", id };
    const feature = { properties: { type: "marker", symbol, style: { color: "#123456" } } };
    assert.deepEqual(markers.getFeatureMarkerSymbol(feature), symbol);
    assert.equal(markers.getMarkerSymbolLabel(feature), label);
    assert.equal(markers.markerSymbolSupportsColor(id), false);
    assert.equal(markers.markerSymbolSupportsStrokeWeight(id), false);
    assert.equal(markers.markerSymbolSupportsFill(id), false);
    const colors = [...markers.getMarkerSymbolHtml(feature).matchAll(/<path[^>]+fill="(#[\da-f]{6})"/gi)]
      .map((match) => match[1]);
    assert.ok(new Set(colors).size >= 3, id);
    assert.ok(!colors.includes(feature.properties.style.color), id);
    for (const language of ["fr", "en"]) {
      const { t } = getLocalization(language);
      assert.equal(t(label) === label, language === "fr", label);
      const results = searchMarkerSymbols(MAIN_MARKER_LIBRARY_SYMBOLS, normalizeMarkerSearchText(t(label)), t);
      assert.ok(results.some((option) => option.id === id), label);
    }
  }
  assert.equal(markers.markerSymbolSupportsColor("circle"), true);
  assert.equal(markers.markerSymbolSupportsColor("pinhead-cocktail"), true);
});

test("les noms affichés en anglais sont trouvables et la recherche française reste disponible", () => {
  const { getLocalization } = loadSource("lib/dromap/i18n/locale.ts");
  const { t } = getLocalization("en");
  const searchEn = (query) => searchMarkerSymbols(MAIN_MARKER_LIBRARY_SYMBOLS, normalizeMarkerSearchText(query), t);
  assert.equal(searchEn("Road junction")[0].label, "Nœud de route");
  assert.equal(searchEn("Flag South Africa")[0].label, "Drapeau — Afrique du Sud");
  assert.equal(search("Nœud de route")[0].label, "Nœud de route");
});

test("les drapeaux sont disponibles par pays et conservent leurs couleurs", async () => {
  const { getFeatureMarkerSymbol, getBuiltinMarkerCompositionSvg, loadMarkerSymbolCatalog, markerSymbolSupportsColor } =
    loadSource("editor/marker-symbol.ts");
  await loadMarkerSymbolCatalog();
  const flags = MAIN_MARKER_LIBRARY_SYMBOLS.filter(({ categoryId }) => categoryId === "country-flags");
  assert.equal(new Set(flags.map(({ id }) => id)).size, 250);
  assert.equal(markerSymbolSupportsColor("circle"), true);
  for (const [query, code] of [["drapeau france", "fr"], ["royaume uni", "gb"], ["USA", "us"], ["népal", "np"], ["kosovo", "xk"]]) {
    const id = `country-flag-${code}`;
    assert.ok(search(query).slice(0, 12).some((option) => option.id === id), query);
    const symbol = { type: "builtin", id };
    assert.deepEqual(getFeatureMarkerSymbol({ properties: { symbol } }), symbol);
    assert.equal(markerSymbolSupportsColor(id), false);
    const artwork = (color) => getBuiltinMarkerCompositionSvg(id, color).replace(/^<svg[^>]*>/, "");
    assert.equal(artwork("#123456"), artwork("#654321"));
    assert.match(artwork("#123456"), /<svg [^>]+viewBox=/);
    assert.doesNotMatch(artwork("#123456"), /<image\b/);
  }
});

test("les noms affichés, identifiants et mots dans un autre ordre retrouvent le pictogramme", () => {
  for (const [query, expected] of [
    ["l’arrêt bus", "bus-stop"],
    ["Boîte de vitesses automatique", "tabler-automatic-gearbox"],
    ["automatique vitesses boite", "tabler-automatic-gearbox"],
    ["TABLER_AUTOMATIC_GEARBOX", "tabler-automatic-gearbox"],
    ["oeil / cœur", "tabler-eye-heart"],
    ["rond point a droite", "tabler-arrow-roundabout-right"],
  ]) {
    assert.equal(search(query)[0]?.id, expected, query);
  }
});

test("les libellés courants remontent même lorsqu'un autre marqueur correspond déjà", () => {
  const boats = search("bateau");
  assert.equal(boats[0]?.id, "speedboat");
  assert.ok(boats.slice(0, MARKER_LIBRARY_PAGE_SIZE).some(({ id }) => id === "ship"));
  assert.equal(search("gare ferroviaire")[0]?.id, "station");
  assert.equal(search("centrale-nucleaire")[0]?.id, "nuclear");
  assert.equal(search("parc éolien")[0]?.id, "wind");
  assert.ok(search("gare").some(({ id }) => id === "airport-building"));
});

test("une inversion de lettres et un pluriel conservent les entrées attendues", () => {
  assert.equal(search("églsie")[0]?.id, "church");
  assert.equal(search("hôpitaux")[0]?.id, "hospital");
});

test("la recherche dépasse les premières vignettes et peut renvoyer zéro résultat", () => {
  const option = MAIN_MARKER_LIBRARY_SYMBOLS.find(({ id }) => id === "tabler-automatic-gearbox");
  assert.ok(MAIN_MARKER_LIBRARY_SYMBOLS.indexOf(option) >= MARKER_LIBRARY_PAGE_SIZE);
  assert.equal(search(option.label)[0]?.id, option.id);
  assert.ok(search("transports").length > MARKER_LIBRARY_PAGE_SIZE);
  assert.deepEqual(search("qsdfjklwxc"), []);
  assert.deepEqual(search("constructor"), []);
  assert.equal(search(" "), MAIN_MARKER_LIBRARY_SYMBOLS);
});

test("tous les pictogrammes de la bibliothèque principale ont des mots-clés ou des alias", () => {
  for (const { id, keywords, searchAliases } of MAIN_MARKER_LIBRARY_SYMBOLS) {
    assert.ok([...keywords, ...(searchAliases ?? [])].some((term) => term.trim()), id);
  }
});

test("les alias décrivent l’usage du pictogramme sans remplacer son libellé", () => {
  for (const query of ["train", "voyage", "vehicule", "voyage vehicule"]) {
    const station = search(query).slice(0, MARKER_LIBRARY_PAGE_SIZE).find(({ id }) => id === "station");
    assert.equal(station?.label, "Gare", query);
  }
  assert.equal(search("train")[0]?.id, "train");
  assert.equal(search("pompe a essence")[0]?.id, "gas-station");
  assert.equal(search("grand froid")[0]?.id, "snowflake-risk");
  assert.equal(search("lettre f dans un rond")[0]?.id, "circle-letter-f");
  assert.equal(search("boite auto")[0]?.id, "tabler-automatic-gearbox");
  assert.ok(search("goutte d’eau ajouter").some(({ id }) => id === "tabler-droplet-plus"));
});

test("les pictogrammes Pinhead se retrouvent par leurs usages et rendent un tracé vectoriel", async () => {
  const { PINHEAD_MARKER_SYMBOLS } = loadSource("editor/pinhead-marker-symbols.ts");
  const { getFeatureMarkerSymbol, getMarkerSymbolHtml, getMarkerSymbolLabel, loadMarkerSymbolCatalog, markerSymbolSupportsStrokeWeight } =
    loadSource("editor/marker-symbol.ts");
  await loadMarkerSymbolCatalog();

  for (const [query, expected] of [
    ["martini", "pinhead-cocktail"],
    ["mojito", "pinhead-cocktail-with-straw"],
    ["caviste", "pinhead-wine-bottle"],
    ["bouteille de bière", "pinhead-beer-bottles-row"],
    ["gourde", "pinhead-water-bottle"],
    ["wc", "pinhead-womens-and-mens-restroom-symbol"],
    ["eau potable", "pinhead-water-tap-with-drinking-glass"],
    ["manger dehors", "pinhead-picnic-table"],
    ["recycler bouteille", "pinhead-wheelie-bin-and-drink-bottle-and-can"],
  ]) {
    assert.equal(search(query)[0]?.id, expected, query);
  }

  for (const { id, label, nodes } of PINHEAD_MARKER_SYMBOLS) {
    const symbol = { type: "builtin", id };
    const feature = { properties: { symbol, style: { color: "#b91c1c" } } };
    assert.deepEqual(getFeatureMarkerSymbol(feature), symbol);
    assert.equal(getMarkerSymbolLabel(feature), label);
    assert.equal(markerSymbolSupportsStrokeWeight(id), false);
    assert.ok(nodes.every((node) => node.tag === "path" && node.solid));
    assert.ok(getMarkerSymbolHtml(feature).includes(`d="${nodes[0].d}" fill="#b91c1c" stroke="none"`), id);
  }
});
