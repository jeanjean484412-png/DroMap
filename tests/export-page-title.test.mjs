import assert from "node:assert/strict";
import { test } from "node:test";
import { loadSource } from "./security/load-source.mjs";

const { createExportLayout, normalizeLegendAppearance } = loadSource("editor/export-layout.ts");
const workspaceBounds = {
  southWest: { lat: 45, lng: 1 },
  northEast: { lat: 47, lng: 4 },
};

function assertTitleAboveContent(layout) {
  const { rect } = layout.pageTitle;
  assert.ok(rect.y + rect.height < layout.mapRect.y);
  assert.ok(rect.y + rect.height < layout.legendRect.y);
  assert.equal(rect.x + rect.width / 2, layout.canvasWidth / 2);
}

test("en format automatique, le titre ajoute une bande au-dessus de la carte et de la légende", () => {
  for (const legendPosition of ["map", "left", "right", "top", "bottom"]) {
    const options = {
      workspaceBounds, legendPosition, exportFormat: "auto",
      legendFeaturesCount: 3, appearance: normalizeLegendAppearance({}),
    };
    const initial = createExportLayout(options);
    const withTitle = createExportLayout({
      ...options, pageTitle: { text: "Carte des territoires\nÉdition 2026", fontSize: 44 },
    });
    assertTitleAboveContent(withTitle);
    assert.deepEqual(withTitle.pageTitle.lines, ["Carte des territoires", "Édition 2026"]);
    assert.equal(withTitle.mapRect.width, initial.mapRect.width);
    assert.equal(withTitle.mapRect.height, initial.mapRect.height);
    assert.equal(withTitle.canvasHeight - initial.canvasHeight, withTitle.mapRect.y - initial.mapRect.y);
    assert.deepEqual(createExportLayout({ ...options, pageTitle: { text: "  " } }), initial);
  }
});

test("le titre dans le cadre préserve les dimensions des formats fixes", () => {
  for (const exportFormat of ["a4-portrait", "16-9"]) {
    for (const legendPosition of ["map", "left", "right", "top", "bottom"]) {
      const options = {
        workspaceBounds, legendPosition, exportFormat,
        legendFeaturesCount: 30, appearance: normalizeLegendAppearance({}),
      };
      const initial = createExportLayout(options);
      const withTitle = createExportLayout({
        ...options,
        pageTitle: { text: "Un titre réparti sur plusieurs lignes\n".repeat(5), fontSize: 120 },
      });
      assertTitleAboveContent(withTitle);
      assert.equal(withTitle.canvasWidth, initial.canvasWidth);
      assert.equal(withTitle.canvasHeight, initial.canvasHeight);
      assert.ok(withTitle.mapRect.y + withTitle.mapRect.height <= withTitle.canvasHeight);
      assert.ok(withTitle.legendRect.y + withTitle.legendRect.height <= withTitle.canvasHeight);
    }
  }
});

test("le centrage sur la carte seule suit le milieu de la carte avec une légende latérale", () => {
  for (const exportFormat of ["auto", "a4-portrait"]) {
    for (const legendPosition of ["left", "right"]) {
      const options = {
        workspaceBounds, legendPosition, exportFormat,
        legendFeaturesCount: 3, appearance: normalizeLegendAppearance({}),
      };
      const pageTitle = { text: "Carte des territoires", fontSize: 44 };
      const composition = createExportLayout({ ...options, pageTitle });
      const mapOnly = createExportLayout({
        ...options,
        pageTitle: { ...pageTitle, alignment: "map" },
      });
      assertTitleAboveContent(composition);
      assert.notEqual(composition.pageTitle.rect.x + composition.pageTitle.rect.width / 2,
        mapOnly.pageTitle.rect.x + mapOnly.pageTitle.rect.width / 2);
      assert.equal(mapOnly.pageTitle.rect.x + mapOnly.pageTitle.rect.width / 2,
        mapOnly.mapRect.x + mapOnly.mapRect.width / 2);
      assert.equal(mapOnly.pageTitle.fontSize, pageTitle.fontSize);
      assert.deepEqual(mapOnly.mapRect, composition.mapRect);
      assert.deepEqual(mapOnly.legendRect, composition.legendRect);
    }
  }
});

test("le placement du titre est relu dans les sauvegardes et les fichiers projets", () => {
  const { normalizeDromapEditorExportSettings } = loadSource("lib/dromap/editor-project-persistence.ts");
  const { parseDromapProjectJson } = loadSource("editor/project-file-import.ts");
  assert.equal(normalizeDromapEditorExportSettings({ mapTitlePlacement: "page" }).mapTitlePlacement, "page");
  assert.equal(normalizeDromapEditorExportSettings({ mapTitle: "Ancien titre" }).mapTitlePlacement, "map");
  assert.equal(normalizeDromapEditorExportSettings({ mapTitlePageAlignment: "map" }).mapTitlePageAlignment, "map");
  assert.equal(normalizeDromapEditorExportSettings({ mapTitlePlacement: "page" }).mapTitlePageAlignment, "composition");

  const project = {
    schema: "dromap.project",
    workspace: { bounds: workspaceBounds },
    export: { mapTitle: { text: "Carte des territoires", placement: "page", pageAlignment: "map" } },
    legend: {},
  };
  assert.equal(parseDromapProjectJson(JSON.stringify(project)).mapTitlePlacement, "page");
  assert.equal(parseDromapProjectJson(JSON.stringify(project)).mapTitlePageAlignment, "map");
  delete project.export.mapTitle.pageAlignment;
  assert.equal(parseDromapProjectJson(JSON.stringify(project)).mapTitlePageAlignment, "composition");
  delete project.export.mapTitle.placement;
  assert.equal(parseDromapProjectJson(JSON.stringify(project)).mapTitlePlacement, "map");
});
