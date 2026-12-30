import assert from "node:assert/strict";
import { test } from "node:test";
import { JSDOM } from "jsdom";
import createDOMPurify from "dompurify";
import sharp from "sharp";
import { loadSource } from "./security/load-source.mjs";

const mocks = { dompurify: createDOMPurify(new JSDOM("").window) };
test("APP-6E markers are native built-ins with vector artwork and editable fill", () => {
  const { NATO_MARKER_SYMBOLS } = loadSource("editor/nato-marker-symbols.ts");
  const { getFeatureMarkerSymbol, getMarkerSymbolHtml, getBuiltinMarkerCompositionSvg, markerSymbolSupportsFill } =
    loadSource("editor/marker-symbol.ts");
  assert.equal(new Set(NATO_MARKER_SYMBOLS.map(({ id }) => id)).size, NATO_MARKER_SYMBOLS.length);
  for (const { id, nodes } of NATO_MARKER_SYMBOLS) {
    const symbol = { type: "builtin", id };
    const feature = { properties: { type: "marker", symbol, style: { color: "#128060", markerFilled: true } } };
    assert.equal(getFeatureMarkerSymbol(feature).id, id);
    assert.equal(markerSymbolSupportsFill(id), true);
    assert.ok(nodes.some(node => node.frame));
    assert.match(getMarkerSymbolHtml(feature), /fill="#128060" fill-opacity="0\.15"/);
    assert.match(getBuiltinMarkerCompositionSvg(id, "#128060"), /<path d="[Mm]/);
  }
});
test("APP-6E affiliations have defaults and unit amplifiers carry through the legend key", () => {
  const { NATO_MARKER_SYMBOLS } = loadSource("editor/nato-marker-symbols.ts");
  const { getNatoAmplifier } = loadSource("lib/dromap/nato-marker-style.ts");
  const { getMarkerSymbolHtml } = loadSource("editor/marker-symbol.ts");
  const { getLegendDedupeKey } = loadSource("editor/legend-entry.ts");
  const [friend, neutral, hostile] = ["Infanterie", "Infanterie · neutre", "Infanterie · hostile"]
    .map(label => NATO_MARKER_SYMBOLS.find(symbol => symbol.label === label));
  const feature = (id, style = {}) => ({ geometry: { type: "Point" }, properties: { type: "marker", symbol: { type: "builtin", id }, style } });
  for (const [symbol, color] of [[friend, "#2563eb"], [neutral, "#15803d"], [hostile, "#dc2626"]]) {
    assert.ok(getMarkerSymbolHtml(feature(symbol.id)).includes(`stroke="${color}"`));
  }
  assert.equal(getNatoAmplifier(friend.id, { natoEchelon: "platoon" }).markPaths.filter(node => node.solid).length, 3);
  assert.equal(getNatoAmplifier(friend.id, { natoEchelon: "company", natoTaskForce: true }).markPaths.length, 2);
  assert.equal(getNatoAmplifier(friend.id, { natoEchelon: "division" }).markPaths.length, 2);
  assert.ok(NATO_MARKER_SYMBOLS.every(({ id }) => getNatoAmplifier(id, undefined)?.markPaths.length === 2));
  assert.notEqual(getLegendDedupeKey(feature(friend.id)), getLegendDedupeKey(feature(friend.id, { natoEchelon: "none" })));
  assert.equal(getLegendDedupeKey(feature(friend.id)), getLegendDedupeKey(feature(friend.id, { natoEchelon: "division", natoTaskForce: false })));
  assert.deepEqual(getNatoAmplifier(friend.id, undefined).labels.map(({ field, value }) => [field, value]), [["T", "1"], ["M", "1"]]);
  const labeled = feature(friend.id, { natoDesignation: "2e Cie", natoHigherFormation: "42 < RI" });
  assert.match(getMarkerSymbolHtml(labeled), /data-nato-field="T"[^>]+>2e Cie<\/text>/);
  assert.match(getMarkerSymbolHtml(labeled), /data-nato-field="M"[^>]+>42 &lt; RI<\/text>/);
  const legend = getMarkerSymbolHtml(labeled, { legendArtwork: true });
  assert.doesNotMatch(legend, /data-nato-field=/);
  assert.equal(legend, getMarkerSymbolHtml(labeled).replace(/<text data-nato-field=.*?<\/text>/g, ""));
  assert.notEqual(getLegendDedupeKey(labeled), getLegendDedupeKey(feature(friend.id)));
  assert.equal(getNatoAmplifier(friend.id, { natoDesignation: "", natoHigherFormation: "" }).labels.length, 0);
});

test("OTAN echelons follow the requested dot and bar counts", () => {
  const { getNatoEchelon } = loadSource("lib/dromap/nato-marker-style.ts");
  assert.deepEqual(
    ["team", "squad", "section", "platoon", "company", "battalion", "regiment", "brigade"]
      .map(value => getNatoEchelon(value).mark),
    ["•", "••", "•••", "•••", "|", "||", "|||", "X"],
  );
});

test("OTAN echelon glyphs clear the artwork and side labels keep one size", async () => {
  const { NATO_MARKER_SYMBOLS } = loadSource("editor/nato-marker-symbols.ts");
  const { getMarkerSymbolHtml } = loadSource("editor/marker-symbol.ts");
  const { getNatoAmplifier } = loadSource("lib/dromap/nato-marker-style.ts");
  const document = new JSDOM("").window.document;

  for (const { id, nodes } of NATO_MARKER_SYMBOLS) {
    const frame = nodes.find(node => node.frame);
    const amplifier = getNatoAmplifier(id, { natoTaskForce: true }, frame, 3.71);
    const withLongLabels = getNatoAmplifier(id, {
      natoTaskForce: true, natoDesignation: "COMPAGNIE ALPHA", natoHigherFormation: "GROUPE TACTIQUE",
    }, frame, 3.71);
    const [leftLabel, rightLabel] = amplifier.labels;
    assert.equal(leftLabel.align, "right");
    assert.equal(rightLabel.align, "left");
    assert.ok(leftLabel.x < 12 && rightLabel.x > 12);
    assert.deepEqual(amplifier.labels.map(({ size }) => size), [3.5, 3.5]);
    const labelLayout = ({ x, y, size, align }) => [x, y, size, align];
    assert.deepEqual(withLongLabels.labels.map(labelLayout), amplifier.labels.map(labelLayout));
    const frameBottom = amplifier.top + (frame.frameBottom ?? 24 - frame.frameTop) * amplifier.scale;
    assert.ok(leftLabel.y < frameBottom && rightLabel.y === leftLabel.y);
  }

  for (const label of ["Infanterie", "Infanterie · inconnu", "Poste de commandement", "Base militaire"]) {
    const { id } = NATO_MARKER_SYMBOLS.find(symbol => symbol.label === label);
    for (const [natoEchelon, natoTaskForce] of [["team", false], ["company", false], ["division", false], ["company", true]]) {
      document.body.innerHTML = getMarkerSymbolHtml({
        properties: { symbol: { type: "builtin", id }, style: { markerFilled: true, weight: 13, natoEchelon, natoTaskForce } },
      });
      const svg = document.querySelector("svg");
      assert.equal(svg.getAttribute("stroke-width"), "3.71");
      svg.removeAttribute("style");
      svg.setAttribute("width", "144");
      svg.setAttribute("height", "144");
      svg.firstElementChild.setAttribute("stroke", "#ff0000");
      svg.firstElementChild.firstElementChild.setAttribute("fill", "#ff0000");
      const marks = svg.children[1];
      if (natoTaskForce) {
        const bracket = marks.lastElementChild;
        if (label === "Infanterie") {
          const frame = NATO_MARKER_SYMBOLS.find(symbol => symbol.id === id).nodes.find(node => node.frame);
          const layout = getNatoAmplifier(id, { natoEchelon, natoTaskForce }, frame, 3.71);
          const frameEdge = frame.frameTop * layout.scale + layout.top - 3.71 * layout.scale / 2;
          const bracketBase = Number(bracket.getAttribute("d").match(/^M\S+ ([^v]+)v/)[1]);
          assert.ok(Math.abs(bracketBase - layout.markStrokeWidth / 2 - frameEdge) < 1e-8);
        }
        bracket.remove();
      }
      marks.setAttribute("stroke", "#0000ff");
      for (const solidMark of marks.querySelectorAll("[fill]")) solidMark.setAttribute("fill", "#0000ff");
      for (const text of svg.querySelectorAll("[data-nato-field]")) text.remove();

      const { data, info } = await sharp(Buffer.from(svg.outerHTML)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      let firstArtworkRow = info.height;
      let lastMarkRow = -1;
      for (let offset = 0; offset < data.length; offset += 4) {
        if (data[offset + 3] < 32) continue;
        const row = Math.floor(offset / 4 / info.width);
        if (data[offset] > data[offset + 2]) firstArtworkRow = Math.min(firstArtworkRow, row);
        if (data[offset + 2] > data[offset]) lastMarkRow = Math.max(lastMarkRow, row);
      }
      assert.ok(lastMarkRow >= 0 && firstArtworkRow < info.height);
      assert.ok(firstArtworkRow - lastMarkRow >= (natoTaskForce ? 2 : 4), `${label} / ${natoEchelon} / ${natoTaskForce}`);
    }
  }
});

test("OTAN placement starts with the preset and respects unit affiliation", () => {
  const { getNatoPlacementStyle } = loadSource("lib/dromap/nato-marker-style.ts");
  const { NATO_MARKER_SYMBOLS } = loadSource("editor/nato-marker-symbols.ts");
  const unitId = NATO_MARKER_SYMBOLS.find(({ label }) => label === "Infanterie").id;
  const hostileId = NATO_MARKER_SYMBOLS.find(({ label }) => label === "Infanterie · hostile").id;
  assert.deepEqual(getNatoPlacementStyle(unitId), {
    color: "#2563eb", markerFilled: true, markerSize: 50, weight: 3, opacity: 1, fillOpacity: 0.15,
    natoEchelon: "division", natoTaskForce: false, natoDesignation: "1", natoHigherFormation: "1",
  });
  assert.equal(getNatoPlacementStyle(hostileId).color, "#dc2626");
  assert.equal(getNatoPlacementStyle("circle"), undefined);
});

test("OTAN fill opacity is independent of the contour and thinner strokes are local to OTAN", () => {
  const { NATO_MARKER_SYMBOLS, NATO_MISSION_SYMBOLS } = loadSource("editor/nato-marker-symbols.ts");
  const { drawMarkerSymbolOnCanvas, getMarkerSymbolHtml } = loadSource("editor/marker-symbol.ts");
  const { getLegendDedupeKey } = loadSource("editor/legend-entry.ts");
  const { getNatoPlacementStyle } = loadSource("lib/dromap/nato-marker-style.ts");
  const { id } = NATO_MARKER_SYMBOLS.find(({ label }) => label === "Infanterie");
  const feature = (symbolId, style) => ({
    geometry: { type: "Point", coordinates: [0, 0] },
    properties: { type: "marker", symbol: { type: "builtin", id: symbolId }, style },
  });
  const style = { markerFilled: true, weight: 0.5, fillOpacity: 0.4, opacity: 0.5 };
  const nato = feature(id, style);
  assert.match(getMarkerSymbolHtml(nato), /stroke-width="0\.14"/);
  assert.match(getMarkerSymbolHtml(nato, { legendArtwork: true }), /fill-opacity="0\.4"/);
  assert.match(getMarkerSymbolHtml(feature(id, { markerFilled: true })), /stroke-width="0\.86"/);
  assert.match(getMarkerSymbolHtml(feature("circle", style)), /stroke-width="0\.86"/);
  assert.equal(getNatoPlacementStyle(NATO_MISSION_SYMBOLS[0].id).weight, 5);
  assert.notEqual(getLegendDedupeKey(nato), getLegendDedupeKey(feature(id, { ...style, fillOpacity: 0.5 })));

  const previousPath2D = globalThis.Path2D;
  globalThis.Path2D = class {};
  try {
    const fillAlphas = [];
    const strokeAlphas = [];
    const ctx = {
      save() {}, restore() {}, translate() {}, scale() {}, beginPath() {}, fillText() {},
      fill() { fillAlphas.push(this.globalAlpha); },
      stroke() { strokeAlphas.push(this.globalAlpha); },
    };
    drawMarkerSymbolOnCanvas(ctx, nato, 25, 25, 50, { shadow: false });
    assert.deepEqual(fillAlphas, [0.2]);
    assert.ok(strokeAlphas.length > 0 && strokeAlphas.every((alpha) => alpha === 0.5));
  } finally {
    if (previousPath2D) globalThis.Path2D = previousPath2D;
    else delete globalThis.Path2D;
  }
});

test("canvas legend suppresses unit identifiers and retains mission lettering", () => {
  const { NATO_MARKER_SYMBOLS, NATO_MISSION_SYMBOLS } = loadSource("editor/nato-marker-symbols.ts");
  const { drawMarkerSymbolOnCanvas } = loadSource("editor/marker-symbol.ts");
  const previousPath2D = globalThis.Path2D;
  globalThis.Path2D = class {};
  try {
    const text = [];
    const ctx = {
      save() {}, restore() {}, translate() {}, scale() {}, beginPath() {}, stroke() {}, fill() {},
      fillText(value) { text.push(value); },
    };
    const draw = (id, style, legendArtwork) => drawMarkerSymbolOnCanvas(
      ctx, { properties: { symbol: { type: "builtin", id }, style } }, 25, 25, 50, { shadow: false, legendArtwork },
    );
    const unit = NATO_MARKER_SYMBOLS.find(({ label }) => label === "Infanterie");
    const style = { natoDesignation: "15", natoHigherFormation: "42e RI" };
    draw(unit.id, style, true);
    assert.deepEqual(text, []);
    draw(unit.id, style, false);
    assert.deepEqual(text.splice(0), ["15", "42e RI"]);
    draw(NATO_MISSION_SYMBOLS.find(({ label }) => label === "Reconnaître").id, {}, true);
    assert.deepEqual(text, ["RECO"]);
  } finally {
    if (previousPath2D) globalThis.Path2D = previousPath2D;
    else delete globalThis.Path2D;
  }
});

test("OTAN missions are selectable and use affiliation colors on the map and in the legend", () => {
  const { NATO_MISSION_SYMBOLS } = loadSource("editor/nato-marker-symbols.ts");
  const { DROMAP_BUILTIN_MARKER_SYMBOLS } = loadSource("editor/marker-symbol-catalog.ts");
  const { getMarkerSymbolHtml, markerSymbolSupportsFill } = loadSource("editor/marker-symbol.ts");
  const { getNatoAmplifier, getNatoPlacementStyle, NATO_MISSION_AFFILIATIONS } = loadSource("lib/dromap/nato-marker-style.ts");
  const labels = new Set(NATO_MISSION_SYMBOLS.map(({ label }) => label));
  for (const label of ["Éclairer", "Appuyer", "Reconnaître", "S’emparer de", "Tenir", "Surveiller", "Couvrir"]) assert.ok(labels.has(label), label);
  for (const { id, label } of NATO_MISSION_SYMBOLS) {
    assert.equal(DROMAP_BUILTIN_MARKER_SYMBOLS.find(symbol => symbol.id === id)?.categoryId, "nato-missions", label);
    assert.equal(markerSymbolSupportsFill(id), false);
    assert.equal(getNatoAmplifier(id, { natoEchelon: "company", natoTaskForce: true }), null);
    const feature = { properties: { symbol: { type: "builtin", id } } };
    assert.match(getMarkerSymbolHtml(feature), /stroke="#000000"/);
    const defaults = getNatoPlacementStyle(id);
    assert.equal(defaults.color, "#2563eb");
    assert.equal(defaults.markerFilled, false);
    for (const { color } of NATO_MISSION_AFFILIATIONS) {
      feature.properties.style = { ...defaults, color };
      const map = getMarkerSymbolHtml(feature);
      assert.ok(map.includes(`stroke="${color}"`), label);
      assert.match(map, /<path|<circle/);
      assert.equal(getMarkerSymbolHtml(feature, { legendArtwork: true }), map);
    }
  }
  const [destroy, interdict, neutralize, suppress] = NATO_MISSION_SYMBOLS;
  assert.deepEqual(
    [destroy, interdict, neutralize, suppress].map(({ nodes }) => nodes.filter(node => node.dash).length),
    [0, 0, 1, 2],
  );
});

test("mission length and circle radius are independently editable and keep the layout of the legend", () => {
  const { NATO_MISSION_SYMBOLS, getNatoMissionGeometry, getNatoMissionBounds } = loadSource("editor/nato-marker-symbols.ts");
  const { getFeatureMarkerRotation, getMarkerSymbolHtml } = loadSource("editor/marker-symbol.ts");
  const findMission = (label) => NATO_MISSION_SYMBOLS.find((symbol) => symbol.label === label).id;
  const seize = findMission("S’emparer de");
  const original = getNatoMissionGeometry(seize);
  const longer = getNatoMissionGeometry(seize, { natoMissionLength: 24 });
  const wider = getNatoMissionGeometry(seize, { natoMissionRadius: 16 });
  assert.deepEqual(longer.nodes[0], original.nodes[0]);
  assert.equal(longer.handles[1].x - original.handles[1].x, 24);
  assert.equal(wider.nodes[0].r - original.nodes[0].r, 16);
  assert.equal(wider.nodes[0].cx, original.nodes[0].cx);
  assert.equal(wider.handles[0].x - original.handles[0].x, -16);
  const holding = getNatoMissionGeometry(findMission("Tenir"), { natoMissionRadius: 200 });
  assert.deepEqual(holding.nodes.map(({ tag }) => tag), ["path", "path", "path"]);
  assert.match(holding.nodes[0].d, /A66\.3 66\.3 0 1 1 /);
  assert.equal(holding.nodes[1].d.match(/M/g).length, 21);
  const arrowTip = holding.nodes[0].d.split(" 0 1 1 ")[1];
  assert.ok(holding.nodes[2].d.includes(`L${arrowTip} `));
  const largeBounds = getNatoMissionBounds(seize, { natoMissionLength: 24, natoMissionRadius: 18 });
  assert.ok(largeBounds.left < 0 && largeBounds.right > 1 && largeBounds.bottom > 1);

  const recon = findMission("Reconnaître");
  const feature = (style) => ({ properties: { symbol: { type: "builtin", id: recon }, style: { markerSize: 50, ...style } } });
  const modified = feature({ markerRotation: 90, natoMissionLength: 24 });
  assert.equal(getFeatureMarkerRotation(modified), 90);
  assert.match(getMarkerSymbolHtml(modified), /rotate\(90deg\)/);
  assert.match(getMarkerSymbolHtml(modified), /width="50"\s+height="50"/);
  const originalCaption = getNatoMissionGeometry(recon).nodes[2];
  assert.deepEqual(getNatoMissionGeometry(recon, modified.properties.style).nodes[2], { ...originalCaption, x: originalCaption.x + 12 });
  assert.equal(getMarkerSymbolHtml(modified, { legendArtwork: true }), getMarkerSymbolHtml(feature({}), { legendArtwork: true }));
  for (const label of ["Éclairer", "Reconnaître", "Infiltrer"]) {
    const id = findMission(label);
    const before = getNatoMissionGeometry(id);
    const after = getNatoMissionGeometry(id, { natoMissionLength: 36 });
    assert.equal(after.handles[0].y, before.handles[0].y);
    assert.equal(after.handles[0].x - before.handles[0].x, 36);
    assert.match(after.nodes[0].d, /H\d+/);
    assert.equal(after.nodes[0].dash, undefined);
    assert.equal(after.nodes.find((node) => node.tag === "text").x - before.nodes.find((node) => node.tag === "text").x, 18);
  }
  for (const label of ["Couvrir", "Surveiller"]) {
    const id = findMission(label);
    const before = getNatoMissionGeometry(id);
    const after = getNatoMissionGeometry(id, { natoMissionLength: 20 });
    for (const [index, handle] of after.handles.slice(0, 2).entries()) {
      assert.equal(handle.x - before.handles[index].x, 20 * handle.direction);
      assert.equal(handle.y - before.handles[index].y, 20 * handle.slope);
    }
    assert.match(after.nodes[0].d, /^M10 15 -4 1h3L-18 -16M14 15 28 1h-3L42 -16$/);
    const spread = getNatoMissionGeometry(id, { natoMissionLength: 20, natoMissionSpacing: 8 });
    for (const [index, handle] of spread.handles.entries()) {
      assert.equal(handle.x - after.handles[index].x, 8 * handle.direction);
      assert.equal(handle.y, after.handles[index].y);
    }
    assert.match(spread.nodes[0].d, /^M2 15 -12 1h3L-26 -16M22 15 36 1h-3L50 -16$/);
    assert.ok(getNatoMissionBounds(id, { natoMissionLength: 20 }).top < 0);
  }
  assert.equal(getNatoMissionGeometry(findMission("Appuyer"), { natoMissionLength: 20 }).nodes[2].x, 22.25);
  assert.equal(NATO_MISSION_SYMBOLS.some(({ label }) => label === "Flanc-garder"), false);
  assert.ok(getNatoMissionGeometry("nato-mission-flanc-garder"));
});

test("the APP-6E catalogue includes each sourced point icon with native artwork", () => {
  const { NATO_CATALOGUE_INDEX } = loadSource("editor/nato-catalogue-index.generated.ts");
  const { NATO_CATALOGUE_ARTWORK } = loadSource("editor/nato-catalogue-artwork.generated.ts");
  const { DROMAP_BUILTIN_MARKER_SYMBOLS, BUILTIN_MARKER_NODES, EXTENDED_NATO_SYMBOLS, MAIN_MARKER_LIBRARY_SYMBOLS } =
    loadSource("editor/marker-symbol-catalog.ts");
  const { supportsNatoEchelon } = loadSource("lib/dromap/nato-marker-style.ts");
  const catalogue = new Map(DROMAP_BUILTIN_MARKER_SYMBOLS.map((option) => [option.id, option]));
  const mainIds = new Set(MAIN_MARKER_LIBRARY_SYMBOLS.map((option) => option.id));
  assert.ok(MAIN_MARKER_LIBRARY_SYMBOLS.some(({ label }) => label === "Infanterie · hostile"));
  assert.ok(EXTENDED_NATO_SYMBOLS.every(({ id, family, categoryId }) => !mainIds.has(id) && family && categoryId === "nato"));
  assert.equal(EXTENDED_NATO_SYMBOLS.length + mainIds.size, catalogue.size);
  assert.equal(catalogue.size, DROMAP_BUILTIN_MARKER_SYMBOLS.length);
  assert.equal(NATO_CATALOGUE_INDEX.length, 1254);
  assert.equal(NATO_CATALOGUE_INDEX.filter(([sidc]) => sidc.slice(4, 6) === "25").length, 253);
  assert.equal(catalogue.has("nato-mission-flanc-garder"), false);
  for (const [sidc, label, family, , framed] of NATO_CATALOGUE_INDEX) {
    assert.notEqual(label, "{Disused}");
    const id = `nato-${sidc}`;
    const option = catalogue.get(id);
    assert.ok(option, label);
    assert.ok(NATO_CATALOGUE_ARTWORK[sidc].length);
    assert.ok(BUILTIN_MARKER_NODES.get(id).length);
    assert.equal(supportsNatoEchelon(id), framed, `${family} / ${sidc}`);
    if (option.label === label && option.categoryId === "nato") assert.ok(option.keywords.includes(sidc));
  }
});

test("les quatre affiliations du catalogue OTAN conservent leur cadre et leur couleur", () => {
  const { NATO_CATALOGUE_INDEX } = loadSource("editor/nato-catalogue-index.generated.ts");
  const { NATO_CATALOGUE_SYMBOLS, BUILTIN_MARKER_NODES, MAIN_MARKER_LIBRARY_SYMBOLS } = loadSource("editor/marker-symbol-catalog.ts");
  const { NATO_AFFILIATIONS, resolveNatoPlacementStyle } = loadSource("lib/dromap/nato-marker-style.ts");
  const { getLocalization } = loadSource("lib/dromap/i18n/locale.ts");
  const { getFeatureMarkerSymbol } = loadSource("editor/marker-symbol.ts");
  const symbols = new Map(NATO_CATALOGUE_SYMBOLS.map((symbol) => [symbol.sourceIcon, symbol]));
  assert.equal(symbols.size, NATO_CATALOGUE_SYMBOLS.length);
  const priority = ["121100", "121102", "121300", "130300", "120500"];
  const firstUnits = (options) => options.slice(0, priority.length).map(({ sourceIcon }) => sourceIcon.slice(10, 16));
  assert.deepEqual(firstUnits(NATO_CATALOGUE_SYMBOLS), priority);
  for (const { code } of NATO_AFFILIATIONS) {
    assert.deepEqual(firstUnits(NATO_CATALOGUE_SYMBOLS.filter(({ affiliation }) => affiliation === code)), priority);
  }
  assert.deepEqual(firstUnits(MAIN_MARKER_LIBRARY_SYMBOLS.filter(({ categoryId }) => categoryId === "nato")), priority);
  for (const [sidc, , family, , framed] of NATO_CATALOGUE_INDEX) {
    if (!framed) {
      assert.equal(symbols.get(sidc).affiliation, "");
      continue;
    }
    const frames = new Set();
    for (const { code, color } of NATO_AFFILIATIONS) {
      const variant = sidc.slice(0, 3) + code + sidc.slice(4);
      const symbol = symbols.get(variant);
      assert.equal(symbol.affiliation, code);
      assert.equal(symbol.family, family);
      const frame = BUILTIN_MARKER_NODES.get(symbol.id).find((node) => node.frame);
      assert.ok(frame, variant);
      frames.add(frame.d);
      const style = resolveNatoPlacementStyle(symbol.id, { color: "#000000" }, { defaults: {}, overrides: {} });
      assert.equal(style.color, color);
      assert.equal(getFeatureMarkerSymbol({ properties: { symbol: { type: "builtin", id: symbol.id } } }).id, symbol.id);
    }
    assert.equal(frames.size, 4, sidc);
  }
  const labels = ["Toutes les affiliations", ...NATO_AFFILIATIONS.map(({ label }) => label)];
  assert.deepEqual(labels.map((label) => getLocalization("fr").t(label)), labels);
  assert.deepEqual(labels.map((label) => getLocalization("en").t(label)),
    ["All affiliations", "Friendly", "Hostile (ENI)", "Neutral", "Unknown"]);
});

test("OTAN boundaries preserve the editable line and place the selected echelon in a gap", () => {
  const { DEFAULT_NATO_BOUNDARY_ECHELON } = loadSource("lib/dromap/nato-marker-style.ts");
  const { featureHasNatoBoundary, featureHasLineArrow, getNatoBoundaryPaths, getNatoBoundaryStrokes } = loadSource("editor/line-arrow.ts");
  const { applyDrawingPresetToFeature, useEditorDrawingOptionsStore } = loadSource("stores/editor-drawing-options.ts");
  const points = [{ x: 0, y: 0 }, { x: 30, y: 0 }, { x: 30, y: 100 }];
  const line = { properties: { type: "line", style: {} }, geometry: { type: "LineString", coordinates: [[0, 0], [1, 0], [1, 1]] } };
  assert.equal(DEFAULT_NATO_BOUNDARY_ECHELON, "regiment");
  useEditorDrawingOptionsStore.getState().updateLineStyle({ natoBoundaryEchelon: DEFAULT_NATO_BOUNDARY_ECHELON });
  const feature = applyDrawingPresetToFeature(line);
  assert.equal(featureHasNatoBoundary(feature), true);
  assert.equal(featureHasLineArrow(feature), false);
  assert.deepEqual(feature.geometry, line.geometry);
  const [start, end, ...glyphs] = getNatoBoundaryPaths(points, feature.properties.style.natoBoundaryEchelon, 2);
  assert.deepEqual(start[0], points[0]);
  assert.deepEqual(end.at(-1), points.at(-1));
  assert.ok(start.at(-1).y < 35 && end[0].y > 35);
  assert.equal(glyphs.length, 3);
  assert.ok(glyphs.every(([a, b]) => a.y === b.y && a.x !== b.x));
  assert.equal(getNatoBoundaryPaths(points, "squad", 2).length, 4);
  for (const [echelon, count] of [["brigade", 1], ["division", 2], ["corps", 3]]) {
    const [body, mark] = getNatoBoundaryStrokes(points, echelon, 4);
    assert.equal(body.weight, 4);
    assert.equal(mark.weight, 1.8);
    assert.equal(mark.paths.length, count * 2);
  }
  assert.equal(getNatoBoundaryStrokes(points, "regiment", 4).length, 1);
});

test("original military pictograms appear in the Military catalogue and use native paths", () => {
  const { MILITARY_MARKER_SYMBOLS } = loadSource("editor/military-marker-symbols.ts");
  const { DROMAP_BUILTIN_MARKER_SYMBOLS } = loadSource("editor/marker-symbol-catalog.ts");
  const { getBuiltinMarkerCompositionSvg } = loadSource("editor/marker-symbol.ts");
  assert.ok(MILITARY_MARKER_SYMBOLS.length >= 4);
  for (const { id } of MILITARY_MARKER_SYMBOLS) {
    assert.equal(DROMAP_BUILTIN_MARKER_SYMBOLS.find((symbol) => symbol.id === id)?.categoryId, "military");
    assert.match(getBuiltinMarkerCompositionSvg(id, "#000000"), /<path d="M/);
  }
});

const { createDrawnMarkerSvg, createDrawnMarkerDataUrl } = loadSource(
  "editor/custom-marker-rendering.ts",
  mocks,
);
const { normalizeCustomMarkerDefinitions, useEditorCustomMarkersStore } = loadSource(
  "stores/editor-custom-markers.ts",
);

test("a saved project cannot put a removed marker back in the library", () => {
  const store = useEditorCustomMarkersStore.getState();
  const marker = store.addCustomMarker({ id: "removed-marker", name: "Repère", kind: "image",
    dataUrl: "data:image/png;base64,AA==", updatedAt: "2025-01-01T00:00:00.000Z" });
  try {
    store.removeCustomMarker(marker.id);
    store.mergeCustomMarkers([marker]);
    const restored = useEditorCustomMarkersStore.getState().customMarkers.find(({ id }) => id === marker.id);
    assert.equal(restored.hiddenFromLibrary, true);
    assert.equal(restored.dataUrl, marker.dataUrl);
    assert.ok(restored.updatedAt > marker.updatedAt);
  } finally {
    store.replaceCustomMarkers([]);
  }
});
const { alignMarkerElements, translateMarkerElement } = loadSource(
  "editor/custom-marker-composition.ts",
);
const { sanitizeMarkerSvg } = loadSource(
  "lib/dromap/safe-marker-svg.ts",
  mocks,
);
const {
  createCurvedMarkerPoints,
  trimMarkerLineForArrowheads,
  updateMarkerPathHandle,
} = loadSource("editor/custom-marker-line-geometry.ts");
const {
  getFeatureMarkerSize,
  getFeatureMarkerSizeLimits,
} = loadSource("editor/feature-style.ts");
const shape = (id, x = 70, y = 80) => ({
  id,
  type: "shape",
  shape: "circle",
  x,
  y,
  width: 180,
  height: 180,
  rotation: 0,
  fillEnabled: true,
  fillColor: "#ef4444",
  fillOpacity: 1,
  strokeColor: "#194858",
  strokeWidth: 2,
  strokeScales: true,
});
const text = {
  id: "text",
  type: "text",
  x: 90,
  y: 130,
  width: 180,
  height: 70,
  rotation: 0,
  text: "A1",
  fontSize: 42,
  fontWeight: 700,
  textAlign: "center",
  color: "#194858",
  opacity: 1,
};
const marker = (elements) => ({
  id: "saved-id",
  name: "Recette",
  kind: "drawn",
  elements,
  dataUrl: createDrawnMarkerDataUrl(elements),
  createdAt: "2026-09-20",
  updatedAt: "2026-09-20",
});

test("custom legend artwork survives project serialization independently of the map drawing", () => {
  const drawing = marker([shape("map-shape")]);
  const legendElements = [{ ...shape("legend-shape"), fillColor: "#2bada3", groupId: "legend-group" }];
  const legendDataUrl = createDrawnMarkerDataUrl(legendElements);
  const [restored] = normalizeCustomMarkerDefinitions(JSON.parse(JSON.stringify([
    { ...drawing, legendElements, legendDataUrl },
  ])));

  assert.equal(restored.dataUrl, drawing.dataUrl);
  assert.equal(restored.elements[0].id, "map-shape");
  assert.equal(restored.legendDataUrl, legendDataUrl);
  assert.equal(restored.legendElements[0].groupId, "legend-group");
  assert.equal(restored.legendElements[0].fillColor, "#2bada3");
});

test("drawn and imported custom markers use the extended size range", () => {
  const feature = (type, markerSize) => ({
    properties: {
      symbol: { type, id: "marker-id" },
      style: { markerSize },
    },
  });

  assert.deepEqual(getFeatureMarkerSizeLimits(feature("drawn", 18)), {
    min: 2,
    max: 800,
  });
  assert.equal(getFeatureMarkerSize(feature("drawn", 0.5)), 2);
  assert.equal(getFeatureMarkerSize(feature("drawn", 260)), 260);
  assert.equal(getFeatureMarkerSize(feature("custom-image", 999)), 800);
  assert.equal(getFeatureMarkerSize(feature("custom-svg", 300)), 300);

  assert.deepEqual(getFeatureMarkerSizeLimits(feature("builtin", 18)), {
    min: 8,
    max: 800,
  });
  assert.equal(getFeatureMarkerSize(feature("builtin", 2)), 8);
  assert.equal(getFeatureMarkerSize(feature("builtin", 650)), 650);
  assert.equal(getFeatureMarkerSize(feature("builtin", 1200)), 800);
});

test("legacy IDs, SVG and imported images survive normalization unchanged", () => {
  const legacy = marker([
    { ...shape("old"), strokeScales: undefined, cornerRadius: undefined },
  ]);
  const imported = {
    id: "image-id",
    name: "Import",
    kind: "image",
    dataUrl: "data:image/png;base64,AAAA",
  };
  const [saved, image] = normalizeCustomMarkerDefinitions([legacy, imported]);
  assert.equal(saved.id, legacy.id);
  assert.equal(saved.dataUrl, legacy.dataUrl);
  assert.equal(saved.elements[0].id, "old");
  assert.equal(saved.elements[0].cornerRadius, undefined);
  assert.equal(image.dataUrl, imported.dataUrl);
  assert.equal(image.kind, "image");
});

test("group, catalog ID, rounded corners and text properties persist", () => {
  const elements = [
    {
      ...shape("symbol"),
      symbolId: "cross",
      groupId: "group-1",
      cornerRadius: 12,
    },
    { ...text, groupId: "group-1", fontWeight: 400, textAlign: "left" },
  ];
  const saved = normalizeCustomMarkerDefinitions(
    JSON.parse(JSON.stringify([marker(elements)])),
  )[0];
  assert.equal(saved.elements[0].symbolId, "cross");
  assert.equal(saved.elements[0].groupId, "group-1");
  assert.equal(saved.elements[0].cornerRadius, 12);
  assert.equal(saved.elements[0].strokeScales, true);
  assert.equal(saved.elements[1].fontWeight, 400);
  assert.equal(saved.elements[1].textAlign, "left");
});

test("translation preserves geometry beyond the work frame and after reopening", () => {
  const path = {
    id: "path",
    type: "path",
    closed: false,
    points: [
      { x: 0, y: 0 },
      { x: 350, y: 350 },
    ],
    rawPoints: [
      { x: 0, y: 0 },
      { x: 350, y: 350 },
    ],
    strokeColor: "#194858",
    strokeWidth: 4,
  };
  const moved = translateMarkerElement(path, -20, 40);
  const saved = normalizeCustomMarkerDefinitions([marker([moved])])[0]
    .elements[0];
  assert.deepEqual(saved.points, [
    { x: -20, y: 40 },
    { x: 330, y: 390 },
  ]);
  assert.deepEqual(saved.rawPoints, saved.points);
});

test("alignment centers a circle and symbol; a group stays intact", () => {
  const elements = [
    shape("a", 10, 20),
    { ...shape("b", 240, 230), width: 60, height: 60 },
  ];
  const aligned = alignMarkerElements(
    alignMarkerElements(elements, ["a", "b"], "centerX"),
    ["a", "b"],
    "centerY",
  );
  assert.equal(aligned[0].x + 90, aligned[1].x + 30);
  assert.equal(aligned[0].y + 90, aligned[1].y + 30);
  const group = elements.map((e) => ({ ...e, groupId: "g" }));
  const moved = alignMarkerElements(group, ["a", "b"], "centerX");
  assert.equal(moved[1].x - moved[0].x, group[1].x - group[0].x);
  assert.equal((moved[0].x + moved[1].x + 60) / 2, 180);
});

test("new SVG remains vector, transparent, ordered and uses a single viewport", () => {
  const svg = createDrawnMarkerSvg([
    shape("circle"),
    text,
    { ...shape("symbol"), symbolId: "cross", fillColor: "#ffffff" },
  ]);
  assert.equal((svg.match(/<svg\b/g) ?? []).length, 1);
  assert.match(svg, /<path /);
  assert.ok(svg.indexOf("<ellipse") < svg.indexOf("<text"));
  assert.ok(svg.indexOf("<text") < svg.indexOf("<path"));
  assert.doesNotMatch(svg, /<image|<canvas|foreignObject|non-scaling-stroke/);
  assert.match(svg, /translate\(70 80\) scale\(7.5 7.5\)/);
});

test("existing contour scaling is retained while new contours scale with the marker", () => {
  assert.match(
    createDrawnMarkerSvg([{ ...shape("old"), strokeScales: undefined }]),
    /non-scaling-stroke/,
  );
  assert.doesNotMatch(
    createDrawnMarkerSvg([shape("new")]),
    /non-scaling-stroke/,
  );
});

test("curved marker lines keep editable handles and a smooth vector trace", () => {
  const handles = [
    { x: 40, y: 180 },
    { x: 180, y: 80 },
    { x: 320, y: 180 },
  ];
  const points = createCurvedMarkerPoints(handles);
  assert.deepEqual(points[0], handles[0]);
  assert.deepEqual(points.at(-1), handles.at(-1));
  assert.deepEqual(points[24], handles[1]);
  const element = {
    id: "curve",
    type: "path",
    lineVariant: "curved",
    points,
    rawPoints: handles,
    closed: false,
    strokeColor: "#194858",
    strokeWidth: 6,
  };
  const changed = updateMarkerPathHandle(element, 1, { x: 180, y: 260 });
  assert.deepEqual(changed.rawPoints[1], { x: 180, y: 260 });
  assert.deepEqual(changed.points[24], { x: 180, y: 260 });
  const saved = normalizeCustomMarkerDefinitions([marker([changed])])[0]
    .elements[0];
  assert.equal(saved.lineVariant, "curved");
  assert.deepEqual(saved.rawPoints, changed.rawPoints);
});

test("rounded arrow shafts overlap their heads at every stroke width", () => {
  for (const strokeWidth of [1, 4, 12, 40]) {
    const shaft = trimMarkerLineForArrowheads(
      [
        { x: 10, y: 20 },
        { x: 340, y: 20 },
      ],
      strokeWidth,
      false,
      true,
    );
    const base = 340 - Math.max(12, strokeWidth * 3.2);
    assert.ok(shaft.at(-1).x < base && shaft.at(-1).x + strokeWidth / 2 > base);
    const svg = createDrawnMarkerSvg([
      {
        id: `arrow-${strokeWidth}`,
        type: "arrow",
        x1: 10,
        y1: 20,
        x2: 340,
        y2: 20,
        strokeColor: "#194858",
        strokeWidth,
      },
    ]);
    const [, x2] = svg.match(/<line [^>]*x2="([^"]+)"/);
    assert.ok(Number(x2) < base && Number(x2) + strokeWidth / 2 > base);
  }
});

test("multiline text keeps only explicit line breaks, is escaped and not clipped", () => {
  const svg = createDrawnMarkerSvg([
    { ...text, text: "Long label <A&B>\nSecond line", textAlign: "left" },
  ]);
  assert.equal((svg.match(/<text /g) ?? []).length, 2);
  assert.match(svg, /Long label &lt;A&amp;B&gt;/);
  assert.match(svg, /text-anchor="start"/);
  const [, , width] = svg
    .match(/viewBox="([^"]+)"/)[1]
    .split(" ")
    .map(Number);
  assert.ok(width > 300);
});

test("safe inline SVG retains text, geometry and colors without relaxing sanitization", () => {
  const svg = createDrawnMarkerSvg(
    [shape("circle"), text, { ...shape("symbol"), symbolId: "cross" }],
    '@font-face{font-family:Geist;src:url("data:font/woff2;base64,AAAA")}',
  );
  const safe = sanitizeMarkerSvg(svg);
  assert.match(safe, />A1<\/text>/);
  assert.match(safe, /<path /);
  assert.doesNotMatch(safe, /<style|href=/);
});

test("SVG rasterization preserves transparent edges and visible text at export size", async () => {
  const svg = createDrawnMarkerSvg([shape("circle"), text]);
  const { data, info } = await sharp(Buffer.from(svg))
    .resize(120, 120)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  assert.equal(info.channels, 4);
  assert.equal(data[3], 0);
  let darkInterior = 0;
  for (let y = 40; y < 80; y++)
    for (let x = 35; x < 85; x++) {
      const i = (y * 120 + x) * 4;
      if (
        data[i] < 70 &&
        data[i + 1] < 110 &&
        data[i + 2] < 130 &&
        data[i + 3] > 150
      )
        darkInterior++;
    }
  assert.ok(darkInterior > 20, `Text pixels missing: ${darkInterior}`);
});

test("text enlarged with a group keeps its size when reopened", () => {
  const enlarged = { ...text, fontSize: 168, width: 720, height: 280, x: -90, y: -40 };
  const saved = normalizeCustomMarkerDefinitions([marker([enlarged])])[0].elements[0];
  assert.equal(saved.fontSize, 168);
  assert.equal(saved.width, 720);
  assert.equal(saved.x, -90);
});
