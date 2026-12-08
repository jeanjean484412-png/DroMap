import type { MarkerDefinition } from "./marker-symbol-data";

// Original artwork drawn for DroMap.
function militaryMarker(id: string, label: string, keywords: string[], ...paths: string[]): MarkerDefinition {
  return {
    id: `military-pictogram-${id}`,
    sourceIcon: id,
    categoryId: "military",
    label,
    keywords: ["militaire", ...keywords],
    nodes: paths.map((d) => ({ tag: "path", d })),
  };
}

export const MILITARY_MARKER_SYMBOLS = [
  militaryMarker("char", "Char de combat · pictogramme", ["tank", "blindé", "chenille"],
    "M5 13h13a3 3 0 0 1 0 6H5a3 3 0 0 1 0-6zM5 13l1-3h10l2 3M8 10V7h6l2 3m-2-2h8",
    "M5.5 16h.1m3.3 0h.1m3.3 0h.1m3.3 0h.1m3.3 0h.1"),
  militaryMarker("fantassin", "Fantassin · pictogramme", ["soldat", "infanterie", "casque"],
    "M8 8V7a4 4 0 0 1 8 0v1H7m2 0v1a3 3 0 0 0 6 0V8M5 21v-3a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4v3H5m4-7 3 3 3-3m-3 3v4"),
  militaryMarker("chasseur", "Avion de chasse · pictogramme", ["avion", "jet", "aviation"],
    "M12 2c1 1 1.5 3 1.5 5v2l7 6v2l-7-2v4l2 2-3.5-.5-3.5.5 2-2v-4l-7 2v-2l7-6V7c0-2 .5-4 1.5-5z"),
  militaryMarker("navire", "Navire de guerre · pictogramme", ["bateau", "frégate", "marine"],
    "M2 15h20l-4 5H6zM6 15v-4h9l3 4m-9-4V8h5v3m-3-3V4m0 1 4 1m3 7 3-2"),
  militaryMarker("helicoptere", "Hélicoptère · pictogramme", ["hélico", "rotor", "aviation"],
    "M5 5h14m-7 0v4M3 13h4l3-4h5a5 5 0 0 1 5 5v1H9l-3-1H3v-4m9 5-1 4m5-4 1 4M8 19h12"),
  militaryMarker("transport", "Camion militaire · pictogramme", ["logistique", "véhicule", "ravitaillement"],
    "M2 16V7h12v9m0-7h4l4 4v3h-2m-6 0h-4m-4 0H2m16-7v4h4",
    "M6 16a2 2 0 1 0 4 0 2 2 0 0 0-4 0m10 0a2 2 0 1 0 4 0 2 2 0 0 0-4 0"),
  militaryMarker("drone", "Drone · pictogramme", ["uav", "reconnaissance", "quadricoptère"],
    "M9 10h6v4H9zM9 11 5 7m10 4 4-4m-10 6-4 4m10-4 4 4M2 7h6m8 0h6M2 17h6m8 0h6"),
  militaryMarker("poste-radio", "Poste radio · pictogramme", ["radio", "transmissions", "communication"],
    "M6 7h12v13H6zM8 7V3m1 8h6m-6 3h6m-6 3h2m4 0h.01"),
];
