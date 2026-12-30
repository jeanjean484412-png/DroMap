import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { Path, util } from "fabric";

// Pass the extracted npm package entry points for milstandard-e@0.2.14 and milsymbol@3.0.6.
const [standardPath, rendererPath] = process.argv.slice(2);
if (!standardPath || !rendererPath) {
  throw new Error("Usage: node scripts/generate-nato-catalogue.mjs <milstandard.js> <milsymbol.js>");
}
const require = createRequire(import.meta.url);
const { ms2525e: tables } = require(resolve(standardPath));
const milsymbol = require(resolve(rendererPath));
milsymbol.setStandard("APP6");

const families = {
  "01": "Aérien", "02": "Missiles aériens", "05": "Spatial", "06": "Missiles spatiaux",
  "10": "Unités terrestres", "11": "Organisations civiles", "15": "Matériel terrestre",
  "20": "Installations", "25": "Points de contrôle", "27": "Personnel débarqué",
  "30": "Surface maritime", "35": "Sous-marin", "36": "Mines navales", "40": "Activités et événements",
  "50": "Renseignement spatial", "51": "Renseignement aérien", "52": "Renseignement terrestre",
  "53": "Renseignement de surface", "54": "Renseignement sous-marin", "60": "Cyberespace",
};

const round = value => Math.round(value * 1000) / 1000;

function flatten(instructions, transform, output) {
  if (Array.isArray(instructions)) {
    for (const instruction of instructions) flatten(instruction, transform, output);
    return;
  }
  if (!instructions) return;
  if (instructions.type === "translate") {
    flatten(instructions.draw, {
      ...transform,
      x: transform.x + instructions.x * transform.scale,
      y: transform.y + instructions.y * transform.scale,
    }, output);
    return;
  }
  if (instructions.type === "scale") {
    flatten(instructions.draw, { ...transform, scale: transform.scale * instructions.factor }, output);
    return;
  }
  output.push({ instruction: instructions, transform });
}

function normalizeNode({ instruction, transform }, frame) {
  const { scale, x, y } = transform;
  if (instruction.type === "text") {
    const align = ["left", "start"].includes(instruction.textanchor) ? "left"
      : ["right", "end"].includes(instruction.textanchor) ? "right" : undefined;
    return {
      tag: "text", x: round(x + instruction.x * scale), y: round(y + instruction.y * scale),
      size: round(instruction.fontsize * scale), value: instruction.text,
      ...(align && { align }),
    };
  }
  let d = instruction.d;
  if (instruction.type === "circle") {
    const { cx, cy, r } = instruction;
    d = `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
  }
  if (!d) throw new Error(`Unsupported node: ${instruction.type}`);
  const path = util.makePathSimpler(util.parsePath(d));
  const dash = instruction.strokedasharray?.split(",").map(value => round(Number(value) * scale));
  const solid = !frame && instruction.fill &&
    (instruction.type === "circle" || !instruction.stroke || /z\s*$/i.test(d));
  return {
    tag: "path",
    d: util.joinPath(util.transformPath(path, [scale, 0, 0, scale, x, y]), 3),
    ...(solid && { solid: true }),
    ...(dash?.length === 2 && { dash }),
  };
}

function renderNodes(symbol, sidc, family) {
  const svg = symbol.asSVG();
  const [, viewBox] = svg.match(/\bviewBox="([^"]+)"/);
  const [left, top, width, height] = viewBox.split(/\s+/).map(Number);
  const scale = 23 / Math.max(width, height);
  const instructions = [];
  flatten(symbol.drawInstructions, {
    x: 12 - (left + width / 2) * scale,
    y: 12 - (top + height / 2) * scale,
    scale,
  }, instructions);
  const framed = family !== "25" && family !== "36" && instructions[0]?.instruction.fillopacity !== undefined;
  const nodes = instructions.map((item, index) => normalizeNode(item, framed && index === 0));
  if (!nodes.length) throw new Error(`Empty symbol: ${sidc}`);
  if (framed) {
    const bounds = new Path(nodes[0].d, { strokeWidth: 0 }).getBoundingRect();
    const artworkTop = instructions[0].transform.y + top * scale;
    Object.assign(nodes[0], {
      frame: true, frameTop: round(bounds.top), frameBottom: round(bounds.top + bounds.height),
      labelInset: round(bounds.left), amplifierTop: round(Math.min(bounds.top, artworkTop)),
    });
  }
  return { nodes, framed };
}

const entries = [];
const artwork = new Map();
const omittedControls = { notPoint: 0, unsupportedPoint: 0 };
for (const [family, familyLabel] of Object.entries(families)) {
  for (const row of tables[family].mainIcon) {
    if (!/^\d{6}$/.test(row.Code) || /reserved|not used/i.test(row.Remarks ?? "")) continue;
    const hierarchy = [...new Set([row.Entity, row["Entity Type"], row["Entity Subtype"]].map(value => value?.trim()).filter(Boolean))];
    if (hierarchy.includes("{Disused}")) continue;
    if (family === "25" && row["Geometric Rendering"] !== "Point") {
      omittedControls.notPoint++;
      continue;
    }
    const sidc = `1303${family}0000${row.Code}00000000000000`;
    if (artwork.has(sidc)) continue;
    const symbol = new milsymbol.Symbol(sidc, { size: 24 });
    if (!symbol.isValid()) {
      if (family !== "25") throw new Error(`Unsupported base icon: ${sidc}`);
      omittedControls.unsupportedPoint++;
      continue;
    }
    const { nodes, framed } = renderNodes(symbol, sidc, family);
    artwork.set(sidc, nodes);
    if (framed) {
      for (const affiliation of ["6", "4", "1"]) {
        const variant = sidc.slice(0, 3) + affiliation + sidc.slice(4);
        const icon = new milsymbol.Symbol(variant, { size: 24 });
        if (!icon.isValid()) throw new Error(`Unsupported variant: ${variant}`);
        artwork.set(variant, renderNodes(icon, variant, family).nodes);
      }
    }
    const label = hierarchy.at(-1);
    if (!label) throw new Error(`Missing label: ${sidc}`);
    entries.push([sidc, label, familyLabel, hierarchy.slice(0, -1), framed]);
  }
}

const header = "// Generated by scripts/generate-nato-catalogue.mjs from milstandard-e and Milsymbol.\n// MIT license notice in nato-marker-symbols.ts.\n";
writeFileSync(new URL("../editor/nato-catalogue-index.generated.ts", import.meta.url),
  header + "export const NATO_CATALOGUE_INDEX: ReadonlyArray<readonly [string, string, string, string[], boolean]> = [\n" +
    entries.map(row => `  ${JSON.stringify(row)},`).join("\n") + "\n];\n");
writeFileSync(new URL("../editor/nato-catalogue-artwork.generated.ts", import.meta.url),
  header + 'import type { TablerNode } from "./marker-symbol-data";\n\nexport const NATO_CATALOGUE_ARTWORK: Record<string, TablerNode[]> = {\n' +
    [...artwork].map(([sidc, nodes]) => `  "${sidc}": ${JSON.stringify(nodes)},`).join("\n") + "\n};\n");
console.log(`${entries.length} base icons, including ${entries.filter(([sidc]) => sidc.slice(4, 6) === "25").length} control points.`, omittedControls);
