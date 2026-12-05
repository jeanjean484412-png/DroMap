import assert from "node:assert/strict";
import { test } from "node:test";
import { loadSource } from "./security/load-source.mjs";

const { createEditableMarkerFeatures, getEditableMarkerShapePoints } = loadSource("editor/custom-marker-placement.ts");
const { createCurvedMarkerPoints } = loadSource("editor/custom-marker-line-geometry.ts");
const { createMultiCurvedLine, getCurvedLineHandles } = loadSource("lib/dromap/curved-line.ts");
const { findAttachmentAnchor, getAttachedFeatures, getAttachmentPath, getFeatureAttachmentPoints, projectAttachmentPoint, readLineAttachments } = loadSource("lib/dromap/line-attachments.ts");
const { getLegendEntries } = loadSource("editor/legend-entry.ts");
const { normalizeCustomMarkerDefinitions } = loadSource("stores/editor-custom-markers.ts");
const { drawLineArrowOnCanvas, getLineVisibleCanvasPoints } = loadSource("editor/line-arrow.ts");
const { findMarkerContourSnap, getEqualGapSnap, getMarkerDimensionSnap, snapMarkerLineAngle, snapMarkerLineIntersection } =
  loadSource("editor/custom-marker-snapping.ts");
const { buildLocalShapePoints, normalizePlacedRoundedRectangle, resizeQuickShapeFeatureFromMapPointer, rotateQuickShapeFeature } =
  loadSource("editor/quick-shape.ts");

const zoom = 8;
const worldSize = 256 * 2 ** zoom;
const map = {
  getZoom: () => zoom,
  latLngToContainerPoint: () => ({ x: 200, y: 200 }),
  containerPointToLatLng: ([x, y]) => ({
    lng: (x - 200) / worldSize * 360 + 3,
    lat: Math.atan(Math.sinh(Math.PI * (1 - 2 * (0.35 + (y - 200) / worldSize)))) * 180 / Math.PI,
  }),
};

const handles = [{ x: 50, y: 200 }, { x: 180, y: 120 }, { x: 310, y: 200 }];
const curve = {
  id: "curve",
  type: "path",
  lineVariant: "curved",
  rawPoints: handles,
  points: createCurvedMarkerPoints(handles),
  closed: false,
  fillEnabled: false,
  fillColor: "#fff",
  strokeColor: "#e63946",
  strokeWidth: 6,
  strokeScales: true,
};
const makeArrow = (id, x, y) => ({
  id, type: "arrow", x1: x, y1: y, x2: x, y2: y - 40,
  strokeColor: "#e63946", strokeWidth: 6, strokeScales: true, arrowEnd: true,
});
const definition = (elements) => ({
  id: "drawn-example", name: "Figure modèle", legendLabel: "Direction des mouvements",
  preserveObjectProperties: true, kind: "drawn", dataUrl: "data:image/svg+xml,test", elements,
});

test("une flèche attachée suit la poignée et garde sa longueur sur la courbe modifiée", () => {
  const [feature] = createEditableMarkerFeatures(definition([curve, makeArrow("arrow", 180, 120)]), map, {}, 200);
  assert.equal(feature.properties.lineVariant, "curved");
  assert.equal(feature.properties.lineAttachments.length, 1);
  assert.equal(feature.properties.curveInterpolation, "spline");
  assert.deepEqual(readLineAttachments(JSON.parse(JSON.stringify(feature.properties.lineAttachments)))[0].offsets,
    feature.properties.lineAttachments[0].offsets);

  const [branch] = getAttachedFeatures(feature);
  const editedHandles = getCurvedLineHandles(feature.geometry.coordinates, feature.properties.curveHandleIndices);
  editedHandles[1] = [editedHandles[1][0], editedHandles[1][1] + 0.1];
  const updated = createMultiCurvedLine(editedHandles, feature.properties.curveInterpolation);
  const [movedBranch] = getAttachedFeatures({ ...feature, geometry: { type: "LineString", coordinates: updated.coordinates } });
  assert.notDeepEqual(branch.geometry.coordinates, movedBranch.geometry.coordinates);
  assert.ok(Math.abs(movedBranch.geometry.coordinates[0][1] - editedHandles[1][1]) < 0.00001);
  const length = (line) => {
    const [a, b] = line.geometry.coordinates.map(projectAttachmentPoint);
    return Math.hypot(a.x - b.x, a.y - b.y);
  };
  assert.ok(Math.abs(length(branch) - length(movedBranch)) < 1e-10);
  assert.equal(movedBranch.properties.style.arrowEnd, true);
});

test("la pose crée des objets natifs et les réunit dans une entrée de légende", () => {
  const marker = definition([
    curve,
    makeArrow("attached", 180, 120),
    makeArrow("standalone", 20, 70),
    { id: "zone", type: "shape", shape: "ellipse", x: 150, y: 275, width: 70, height: 45,
      fillEnabled: true, fillColor: "#abc", strokeColor: "#123", strokeWidth: 2, rotation: 20 },
    { id: "text", type: "text", x: 120, y: 220, width: 100, height: 28, text: "Texte A", fontSize: 24,
      color: "#123", rotation: 15 },
    { id: "symbol", type: "shape", shape: "rectangle", symbolId: "circle", x: 60, y: 270,
      width: 40, height: 40, fillEnabled: true, fillColor: "#222", strokeColor: "#222", strokeWidth: 0, rotation: 10 },
  ]);
  const placed = createEditableMarkerFeatures(marker, map, {}, 200);
  assert.deepEqual(placed.map((feature) => feature.properties.type), ["line", "line", "zone", "text", "marker"]);
  assert.equal(placed[2].properties.zoneShapeKind, "ellipse");
  assert.equal(placed[3].properties.label, "Texte A");
  assert.equal(placed[4].properties.symbol.id, "circle");
  const [entry] = getLegendEntries([...placed, ...createEditableMarkerFeatures(marker, map, {}, 160)]);
  assert.equal(entry.count, 2);
  assert.equal(entry.label, marker.legendLabel);
  assert.deepEqual(entry.representativeFeature.properties.symbol, { id: marker.id, type: "drawn" });
  const [reopened] = normalizeCustomMarkerDefinitions(JSON.parse(JSON.stringify([marker])));
  assert.equal(reopened.legendLabel, marker.legendLabel);
  assert.equal(reopened.preserveObjectProperties, true);
});

test("une série garde son espacement et se complète quand le trait s’allonge", () => {
  const baseline = { id: "baseline", type: "line", x1: 40, y1: 180, x2: 300, y2: 180,
    strokeColor: "#e63946", strokeWidth: 6, strokeScales: true };
  const pattern = [60, 110, 160, 210, 260].map(x => makeArrow(`arrow-${x}`, x, 180));
  const [feature] = createEditableMarkerFeatures(definition([baseline, ...pattern]), map, {}, 200);
  const savedAttachments = readLineAttachments(JSON.parse(JSON.stringify(feature.properties.lineAttachments)));
  const { step } = savedAttachments.at(-1).repeat;
  assert.ok(step > 0);
  assert.equal(getAttachedFeatures(feature).length, 5);
  const changeLength = (amount) => ({
    ...feature,
    properties: { ...feature.properties, lineAttachments: savedAttachments },
    geometry: {
      type: "LineString",
      coordinates: [feature.geometry.coordinates[0],
        [feature.geometry.coordinates[1][0] + amount * 360, feature.geometry.coordinates[1][1]]],
    },
  });
  const extended = getAttachedFeatures(changeLength(step * 2.1));
  assert.equal(extended.length, 7);
  const feet = extended.map(branch => projectAttachmentPoint(branch.geometry.coordinates[0]));
  for (let index = 1; index < feet.length; index += 1) {
    assert.ok(Math.abs(feet[index].x - feet[index - 1].x - step) < 1e-10);
  }
  assert.equal(getAttachedFeatures(changeLength(-2 * step)).length, 3);

  const paint = [];
  const ctx = {
    save() {}, restore() {}, setLineDash() {}, beginPath() {}, closePath() {}, fill() {},
    moveTo: (x, y) => paint.push([x, y]), lineTo: (x, y) => paint.push([x, y]),
  };
  const arrow = extended[0];
  const scale = arrow.properties.style.weight / 6;
  drawLineArrowOnCanvas(ctx, arrow, { x: 0, y: 0 }, { x: 0, y: 22 });
  assert.ok(Math.abs(paint[1][1] - 6 * 3.2 * scale) < 1e-10);
  assert.ok(Math.abs(Math.abs(paint[1][0]) - 6 * 1.8 * scale) < 1e-10);
  const shaft = getLineVisibleCanvasPoints(arrow, [{ x: 0, y: 22 }, { x: 0, y: 0 }]);
  assert.ok(Math.abs(shaft[1].y - (6 * 3.2 + 6 * 0.25) * scale) < 1e-10);
});

test("une flèche accrochée à une zone suit le même côté après redimensionnement", () => {
  const rectangle = { id: "rect", type: "shape", shape: "rectangle", cornerRadius: 0,
    x: 70, y: 130, width: 200, height: 75, rotation: 0,
    fillEnabled: true, fillColor: "#abc", strokeColor: "#123", strokeWidth: 2 };
  const [feature] = createEditableMarkerFeatures(definition([rectangle, makeArrow("zone-arrow", 170, 132)]), map, {}, 200);
  assert.equal(feature.geometry.type, "Polygon");
  assert.equal(feature.properties.lineAttachments[0].edge.index, 0);
  const ring = feature.geometry.coordinates[0];
  const next = {
    ...feature,
    geometry: {
      type: "Polygon",
      coordinates: [ring.map(([lng, lat], index) => [lng + (index === 1 || index === 2 ? 0.3 : 0), lat])],
    },
  };
  const [branch] = getAttachedFeatures(next);
  const edge = next.geometry.coordinates[0];
  assert.ok(Math.abs(branch.geometry.coordinates[0][0] - (edge[0][0] + edge[1][0]) / 2) < 1e-10);
  assert.ok(Math.abs(branch.geometry.coordinates[0][1] - edge[0][1]) < 1e-10);
});

test("le dessin accroche aux contours et propose un angle et un espacement exacts", () => {
  const baseline = { id: "baseline", type: "line", x1: 40, y1: 180, x2: 300, y2: 180 };
  const nearby = findMarkerContourSnap({ x: 101, y: 183 }, [baseline], 4);
  assert.equal(nearby.point.y, 180);
  const arrows = [60, 100].map(x => makeArrow(`a-${x}`, x, 180));
  const next = findMarkerContourSnap({ x: 81, y: 181 }, [baseline, ...arrows], 4, true);
  assert.equal(Math.round(next.point.x), 80);
  assert.deepEqual(next.spacingPoints.map(({ x, y }) => [Math.round(x), y]), [[60, 180], [80, 180], [100, 180]]);
  const beyond = findMarkerContourSnap({ x: 141, y: 181 }, [baseline, ...arrows], 4, true);
  assert.equal(Math.round(beyond.point.x), 140);
  assert.deepEqual(beyond.spacingPoints.map(({ x, y }) => [Math.round(x), y]), [[60, 180], [100, 180], [140, 180]]);
  const end = snapMarkerLineAngle({ x: 0, y: 0 }, { x: -18, y: 24 }, [0], { x: 4, y: 3 });
  assert.ok(Math.abs(end.x * 4 + end.y * 3) < 1e-10);
  const intersection = snapMarkerLineIntersection({ x: 50, y: 150 }, { x: 50, y: 177 }, [baseline], 4);
  assert.deepEqual(intersection, { x: 50, y: 180 });
  const row = [{ start: 0, end: 10 }, { start: 30, end: 40 }];
  const gap = getEqualGapSnap({ start: 17, end: 27 }, row, 4);
  assert.deepEqual(gap, { target: 15, delta: -2 });
  assert.equal(getEqualGapSnap({ start: 63, end: 73 }, row, 4), null);
  assert.equal(getMarkerDimensionSnap(37.5, [20, 40, 41]), 40);
  assert.equal(getMarkerDimensionSnap(30, [20, 40, 41]), undefined);
});

const shape = (kind, width = 160, height = width) => ({
  id: kind, type: "shape", shape: kind, x: 180 - width / 2, y: 180 - height / 2, width, height, rotation: 0, cornerRadius: 0,
  fillEnabled: true, fillColor: "#abc", strokeColor: "#123", strokeWidth: 2,
});
const unproject = ({ x, y }) => [
  x * 360 - 180,
  Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180 / Math.PI,
];
const transformZone = (feature, scale = 1, angle = 0) => {
  const points = getFeatureAttachmentPoints(feature);
  const center = {
    x: (Math.min(...points.map(p => p.x)) + Math.max(...points.map(p => p.x))) / 2,
    y: (Math.min(...points.map(p => p.y)) + Math.max(...points.map(p => p.y))) / 2,
  };
  const rotate = (p) => ({
    x: center.x + scale * ((p.x - center.x) * Math.cos(angle) - (p.y - center.y) * Math.sin(angle)),
    y: center.y + scale * ((p.x - center.x) * Math.sin(angle) + (p.y - center.y) * Math.cos(angle)),
  });
  return { ...feature, geometry: { type: "Polygon", coordinates: [points.map(p => unproject(rotate(p)))] } };
};
const spacing = (feature, branches) => {
  const path = getAttachmentPath(getFeatureAttachmentPoints(feature));
  const offsets = branches.map(branch =>
    findAttachmentAnchor(path, projectAttachmentPoint(branch.geometry.coordinates[0])).position).sort((a, b) => a - b);
  return offsets.map((offset, index) => (index ? offset - offsets[index - 1] : 1 + offset - offsets.at(-1)) * path.length);
};
const lengthOf = (branch) => getAttachmentPath(branch.geometry.coordinates.map(projectAttachmentPoint)).length;

test("les traits perpendiculaires se répètent sur tout le cercle et grandissent avec lui", () => {
  const ticks = Array.from({ length: 8 }, (_, index) => {
    const theta = index * Math.PI / 4;
    return {
      ...makeArrow(`tick-${index}`, 180 + 80 * Math.cos(theta), 180 + 80 * Math.sin(theta)),
      type: "line", arrowEnd: false,
      x2: 180 + 102 * Math.cos(theta), y2: 180 + 102 * Math.sin(theta),
    };
  });
  const placed = createEditableMarkerFeatures(definition([shape("circle"), ...ticks]), map, {}, 200);
  assert.equal(placed.length, 1);
  const [feature] = placed;
  assert.equal(feature.properties.lineAttachments[0].repeat.contour, "ring");
  feature.properties.lineAttachments = readLineAttachments(JSON.parse(JSON.stringify(feature.properties.lineAttachments)));
  const original = getAttachedFeatures(feature);
  assert.equal(original.length, 8);
  const enlarged = transformZone(feature, 1.5, 0.3);
  const branches = getAttachedFeatures(enlarged);
  assert.equal(branches.length, 12);
  assert.ok(branches.every(branch => !branch.properties.style.arrowEnd));
  assert.ok(Math.abs(lengthOf(branches[0]) / lengthOf(original[0]) - 1.25) < 1e-8);
  assert.equal(branches[0].properties.style.weight, original[0].properties.style.weight);
  const gaps = spacing(enlarged, branches);
  assert.ok(Math.max(...gaps) - Math.min(...gaps) < 1e-10);
  assert.equal(getAttachedFeatures(transformZone(feature, 0.5)).length, 4);
});

test("les traits placés sur deux faces d’un carré gardent leur face", () => {
  const ticks = [
    { x: 100, y: 125, x2: 75, y2: 125 },
    { x: 100, y: 105, x2: 75, y2: 105 },
    { x: 115, y: 100, x2: 115, y2: 75 },
  ].map(({ x, y, x2, y2 }, index) => ({ ...makeArrow(`tick-${index}`, x, y), type: "line", arrowEnd: false, x2, y2 }));
  const [square] = createEditableMarkerFeatures(definition([shape("rectangle"), ...ticks]), map, {}, 200);
  const enlarged = transformZone(square, 4);
  const path = getAttachmentPath(getFeatureAttachmentPoints(enlarged));
  const faces = getAttachedFeatures(enlarged).map((branch) =>
    findAttachmentAnchor(path, projectAttachmentPoint(branch.geometry.coordinates[0])).edge.index);
  assert.deepEqual(faces.sort(), [0, 3, 3]);
});

test("un carré étiré ne crée des traits qu’entre les bornes de la face d’origine", () => {
  const ticks = [120, 160, 200].map((x) => ({ ...makeArrow(`tick-${x}`, x, 100), type: "line", arrowEnd: false }));
  const [square] = createEditableMarkerFeatures(definition([shape("rectangle"), ...ticks]), map, {}, 200);
  const saved = readLineAttachments(JSON.parse(JSON.stringify(square.properties.lineAttachments)));
  assert.equal(saved.length, 3);
  assert.equal(saved[0].repeat.arcEnd.edge.index, 0);
  const [first, , last] = saved;

  const resized = { ...square, geometry: { type: "Polygon", coordinates: [getFeatureAttachmentPoints(square).map(({ x, y }) =>
    unproject({ x: 0.508 + (x - 0.508) * 2.45, y }))] } };
  const assertAnchors = (feature, count) => {
    const path = getAttachmentPath(getFeatureAttachmentPoints(feature));
    const anchors = getAttachedFeatures(feature).map((branch) =>
      findAttachmentAnchor(path, projectAttachmentPoint(branch.geometry.coordinates[0])).edge);
    assert.equal(anchors.length, count);
    assert.ok(anchors.every(({ index, fraction }) =>
      index === 0 && fraction >= first.edge.fraction - 1e-8 && fraction <= last.edge.fraction + 1e-8));
    return anchors.map(({ fraction }) => fraction).sort((a, b) => a - b);
  };
  const fractions = assertAnchors({ ...resized, properties: { ...resized.properties, lineAttachments: saved } }, 6);
  const step = (fractions.at(-1) - fractions[0]) / (fractions.length - 1);
  assert.ok(fractions.every((fraction, index) => Math.abs(fraction - fractions[0] - index * step) < 1e-8));

  const legacyPattern = { ...first, repeat: {
    contour: "arc", endMargin: first.referenceLength * (1 - last.position + first.position), step: first.repeat.step,
  } };
  assertAnchors({ ...resized, properties: { ...resized.properties, lineAttachments: [legacyPattern] } }, 5);
});

test("une zone, un symbole et un texte s’ancrent à un polygone et se redimensionnent", () => {
  const host = { ...curve, id: "host", lineVariant: "straight", closed: true,
    points: [{ x: 50, y: 100 }, { x: 310, y: 100 }, { x: 295, y: 260 }, { x: 65, y: 260 }] };
  const smallZone = { ...shape("ellipse", 36, 22), id: "child-zone", x: 110, y: 78,
    hatchingStyle: "diagonal-left", hatchingWeight: 3, fillOpacity: 0.35 };
  const symbol = { ...shape("rectangle", 20), id: "child-symbol", x: 225, y: 90, symbolId: "circle" };
  const label = { id: "caption", type: "text", x: 130, y: 250, width: 60, height: 20,
    text: "Repère", fontSize: 16, color: "#123", rotation: 0 };
  const placed = createEditableMarkerFeatures(definition([host, smallZone, symbol, label]), map, {}, 220);
  assert.equal(placed.length, 1);
  const [feature] = placed;
  const attachments = JSON.parse(JSON.stringify(feature.properties.lineAttachments));
  feature.properties.lineAttachments = readLineAttachments(attachments);
  const children = getAttachedFeatures(feature);
  assert.deepEqual(children.map(child => child.properties.type), ["zone", "marker", "text"]);
  const resized = getAttachedFeatures(transformZone(feature, 2, Math.PI / 3));
  assert.equal(resized[0].properties.style.zoneHatchingStyle, "diagonal-left");
  assert.equal(resized[0].properties.style.fillOpacity, 0.35);
  assert.ok(Math.abs(resized[0].properties.style.zoneHatchingWeight / children[0].properties.style.zoneHatchingWeight - 2) < 1e-8);
  assert.equal(resized[1].properties.symbol.id, "circle");
  assert.ok(Math.abs(resized[1].properties.style.markerSize / children[1].properties.style.markerSize - 2) < 1e-8);
  assert.equal(resized[2].properties.label, "Repère");
  assert.ok(Math.abs(resized[2].properties.style.fontSize / children[2].properties.style.fontSize - 2) < 1e-8);
});

test("une ancre sur une ellipse garde son paramètre lorsque le nombre de sommets change", () => {
  const ellipse = shape("ellipse", 195, 115);
  const contour = getEditableMarkerShapePoints(ellipse);
  const index = 27;
  const foot = contour[index];
  const [feature] = createEditableMarkerFeatures(definition([ellipse, makeArrow("side-arrow", foot.x, foot.y)]), map, {}, 200);
  const { edge } = feature.properties.lineAttachments[0];
  const phase = (edge.index + edge.fraction) / (edge.pointCount - 1);
  const samples = 240;
  const points = Array.from({ length: samples + 1 }, (_, index) => {
    const angle = 2 * Math.PI * index / samples;
    return { x: 0.51 + 0.003 * Math.cos(angle), y: 0.35 + 0.0007 * Math.sin(angle) };
  });
  const [branch] = getAttachedFeatures({
    ...feature, geometry: { type: "Polygon", coordinates: [points.map(unproject)] },
  });
  const anchor = projectAttachmentPoint(branch.geometry.coordinates[0]);
  const sample = phase * samples, lo = Math.floor(sample);
  assert.ok(Math.abs(anchor.x - points[lo].x - (points[lo + 1].x - points[lo].x) * (sample - lo)) < 1e-10);
  assert.ok(Math.abs(anchor.y - points[lo].y - (points[lo + 1].y - points[lo].y) * (sample - lo)) < 1e-10);
});

test("les traits simples s’aimantent à intervalles réguliers sur le côté d’un carré", () => {
  const square = shape("rectangle");
  const ticks = [125, 165].map((x) => ({
    ...makeArrow(`tick-${x}`, x, 100), type: "line", arrowEnd: false,
  }));
  const snap = findMarkerContourSnap({ x: 147, y: 102 }, [square, ...ticks], 6, true);
  assert.ok(snap.spacingPoints);
  assert.ok(Math.abs(snap.point.x - 145) < 1e-10);
  assert.equal(snap.point.y, 100);
  assert.ok(Math.abs(findMarkerContourSnap({ x: 207, y: 102 }, [square, ...ticks], 6, true).point.x - 205) < 1e-10);
  assert.equal(findMarkerContourSnap({ x: 101, y: 103 }, [square, ...ticks], 6, true).spacingPoints, undefined);
});

test("un trait, une flèche et une forme peuvent prolonger la même série dans les deux sens", () => {
  const support = { id: "support", type: "line", x1: 40, y1: 180, x2: 250, y2: 180 };
  const line = { id: "stroke", type: "line", x1: 100, y1: 220, x2: 100, y2: 180 };
  const arrow = makeArrow("arrow", 140, 180);
  const targets = [support, line, arrow];
  for (const [cursor, expected] of [[61, [60, 100, 140]], [181, [100, 140, 180]]]) {
    const snap = findMarkerContourSnap({ x: cursor, y: 182 }, targets, 4, true);
    assert.equal(Math.round(snap.point.x), cursor - 1);
    assert.deepEqual(snap.spacingPoints.map(({ x }) => Math.round(x)), expected);
  }
  const circle = { ...shape("circle", 12), id: "circ", x: 174, y: 180 };
  const following = findMarkerContourSnap({ x: 218, y: 182 }, [...targets, circle], 4, true);
  assert.deepEqual(following.spacingPoints.map(({ x }) => Math.round(x)), [140, 180, 220]);
  const outOfBounds = findMarkerContourSnap({ x: 251, y: 182 }, [...targets, circle], 4, true);
  assert.equal(outOfBounds.spacingPoints, undefined);
});

test("l’aimantation prolonge l’intervalle même à travers un coude du support", () => {
  const support = { id: "bent", type: "path", points: [{ x: 20, y: 100 }, { x: 100, y: 100 }, { x: 100, y: 220 }] };
  const group = [support, makeArrow("first", 45, 100), makeArrow("second", 85, 100)];
  const snap = findMarkerContourSnap({ x: 98, y: 126 }, group, 4, true);
  assert.deepEqual(snap.point, { x: 100, y: 125 });
  assert.deepEqual(snap.spacingPoints, [{ x: 45, y: 100 }, { x: 85, y: 100 }, { x: 100, y: 125 }]);
});

test("des petites zones rondes se répètent autour d’une zone sans exiger une rotation du dessin", () => {
  const ornaments = Array.from({ length: 8 }, (_, index) => {
    const angle = index * Math.PI / 4;
    return { ...shape("circle", 16), id: `ornament-${index}`, fillColor: "#5566ee",
      x: 172 + 88 * Math.cos(angle), y: 172 + 88 * Math.sin(angle) };
  });
  const placed = createEditableMarkerFeatures(definition([shape("circle"), ...ornaments]), map, {}, 200);
  assert.equal(placed.length, 1);
  const [host] = placed;
  assert.equal(host.properties.lineAttachments[0].repeat?.contour, "ring");
  assert.equal(getAttachedFeatures(host).length, 8);
  const children = getAttachedFeatures(transformZone(host, 1.5));
  assert.equal(children.length, 12);
  assert.ok(children.every(child => child.geometry.type === "Polygon" && child.properties.style.fillColor === "#5566ee"));
});

test("les nouvelles flèches restent entre les ancrages d’origine quand un cercle est agrandi", () => {
  const angles = [-Math.PI / 4, 0, Math.PI / 4];
  const arrows = angles.map((angle, index) => ({
    ...makeArrow(`arrow-${index}`, 180 + 80 * Math.cos(angle), 180 + 80 * Math.sin(angle)),
    x2: 180 + 105 * Math.cos(angle), y2: 180 + 105 * Math.sin(angle),
  }));
  const [circle] = createEditableMarkerFeatures(definition([shape("circle"), ...arrows]), map, {}, 200);
  const saved = readLineAttachments(JSON.parse(JSON.stringify(circle.properties.lineAttachments)));
  assert.equal(saved.length, 3);
  assert.equal(saved.filter(attachment => attachment.repeat?.arcEnd).length, 2);
  circle.properties.lineAttachments = saved;

  const enlarged = transformZone(circle, 2.4);
  const enlargedPath = getAttachmentPath(getFeatureAttachmentPoints(enlarged));
  const fraction = (coords) => findAttachmentAnchor(enlargedPath, projectAttachmentPoint(coords)).position;
  const clockwiseFromFirst = (position) => (1 + position - saved[0].position) % 1;
  const originalSpan = clockwiseFromFirst(saved.at(-1).position);
  const rendered = getAttachedFeatures(enlarged);
  assert.equal(rendered.length, 6);
  const distances = rendered.map(branch => clockwiseFromFirst(fraction(branch.geometry.coordinates[0])));
  assert.ok(distances.every(distance => distance <= originalSpan + 1e-8 || distance > 1 - 1e-8));
  assert.ok(distances.some(distance => Math.abs(distance - originalSpan) < 1e-8));
  assert.equal(getAttachedFeatures(transformZone(circle, 0.6)).length, 3);

  const first = saved[0];
  const legacy = { ...enlarged, properties: { ...enlarged.properties, lineAttachments: [{
    ...first, repeat: { contour: "arc", step: first.repeat.step, endMargin: (1 - originalSpan) * first.referenceLength },
  }] } };
  const legacyDistances = getAttachedFeatures(legacy).map(branch =>
    clockwiseFromFirst(fraction(branch.geometry.coordinates[0])));
  assert.ok(legacyDistances.length > 3);
  assert.ok(legacyDistances.every(distance => distance <= originalSpan + 1e-8 || distance > 1 - 1e-8));

  const ellipse = { ...circle, geometry: {
    type: "Polygon", coordinates: [getFeatureAttachmentPoints(circle).map(({ x, y }) =>
      unproject({ x: 0.508 + (x - 0.508) * 2.4, y: 0.35 + (y - 0.35) * 3.2 }))],
  } };
  const stretchedArrows = getAttachedFeatures(ellipse);
  const gaps = spacing(ellipse, stretchedArrows).sort((a, b) => a - b).slice(0, -1);
  assert.ok(stretchedArrows.length > 3);
  assert.ok(Math.max(...gaps) - Math.min(...gaps) < 1e-10);
  assert.ok(stretchedArrows.every(arrow => arrow.properties.style.weight === getAttachedFeatures(circle)[0].properties.style.weight));
});

test("un rectangle arrondi posé garde ses coins et reste une forme après redimensionnement et rotation", () => {
  const shapeDefinition = { ...shape("rectangle", 160, 95), cornerRadius: 19, rotation: 17 };
  const [placed] = createEditableMarkerFeatures(definition([shapeDefinition]), map, {}, 200);
  assert.equal(placed.properties.zoneVariant, "shape");
  assert.equal(placed.properties.zoneShapeKind, "rectangle");
  assert.equal(placed.properties.style.zoneShapeCornerRadiusRatio, 0.2);
  assert.equal(placed.geometry.coordinates[0].length, 29);

  const { zoneShapeCornerRadiusRatio: _radius, ...oldStyle } = placed.properties.style;
  const legacy = { ...placed, properties: {
    ...placed.properties, style: oldStyle, zoneVariant: "polygon", zoneShapeKind: undefined,
  } };
  const recovered = normalizePlacedRoundedRectangle(JSON.parse(JSON.stringify(legacy)));
  assert.equal(recovered.properties.zoneVariant, "shape");
  assert.ok(Math.abs(recovered.properties.style.zoneShapeCornerRadiusRatio - 0.2) < 1e-8);
  const unrelated = { ...legacy, geometry: transformZone(legacy, 1, 0.4).geometry };
  assert.equal(normalizePlacedRoundedRectangle(unrelated), unrelated);

  const { lat, lng } = map.containerPointToLatLng([0, 0]);
  const origin = projectAttachmentPoint([lng, lat]);
  const renderMap = { ...map, latLngToContainerPoint: ([latitude, longitude]) => {
    const point = projectAttachmentPoint([longitude, latitude]);
    return { x: (point.x - origin.x) * worldSize, y: (point.y - origin.y) * worldSize };
  } };
  const resized = resizeQuickShapeFeatureFromMapPointer({
    map: renderMap, feature: recovered, handle: "se", pointerPoint: { x: 370, y: 340 },
  });
  const rotated = rotateQuickShapeFeature({ map: renderMap, feature: resized, rotation: 43 });
  assert.equal(rotated.geometry.coordinates[0].length, 29);
  assert.equal(rotated.properties.style.zoneShapeRotation, 43);
  assert.ok(Math.abs(rotated.properties.style.zoneShapeCornerRadiusRatio - 0.2) < 1e-8);
  assert.ok(resized.properties.style.zoneShapeWidth > placed.properties.style.zoneShapeWidth);
  const { zoneShapeWidth: width, zoneShapeHeight: height } = rotated.properties.style;
  const expected = buildLocalShapePoints("rectangle", width, height, Math.min(width, height) * 0.2);
  const ringInPx = rotated.geometry.coordinates[0].slice(0, -1).map(([lng, lat]) => renderMap.latLngToContainerPoint([lat, lng]));
  assert.ok(Math.abs(Math.hypot(ringInPx[6].x - ringInPx[0].x, ringInPx[6].y - ringInPx[0].y) -
    Math.hypot(expected[6].x - expected[0].x, expected[6].y - expected[0].y)) < 1e-7);
});
