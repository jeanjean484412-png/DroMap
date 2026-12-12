import type { ExportNorthArrowStyle, ExportScaleBarStyle } from "@/stores/editor-export";

type ScalePoint = readonly [number, number];

export const SCALE_BAR_ARTWORK: Partial<Record<ExportScaleBarStyle, readonly (readonly ScalePoint[])[]>> = {
  ruler: [
    [[0, 0], [0, 8], [100, 8], [100, 0]],
    [[25, 4], [25, 8]], [[50, 1], [50, 8]], [[75, 4], [75, 8]],
  ],
  double: [
    [[0, 2], [100, 2]], [[0, 6], [100, 6]],
    [[0, 0], [0, 8]], [[50, 0], [50, 8]], [[100, 0], [100, 8]],
  ],
  dotted: [
    [[0, 4], [10, 4]], [[20, 4], [30, 4]], [[40, 4], [60, 4]],
    [[70, 4], [80, 4]], [[90, 4], [100, 4]],
  ],
  stepped: [
    [[0, 6], [25, 6], [25, 2], [50, 2], [50, 6], [75, 6], [75, 2], [100, 2]],
    [[0, 3], [0, 8]], [[100, 0], [100, 5]],
  ],
};

export const NORTH_ARROW_ARTWORK: Partial<Record<ExportNorthArrowStyle, {
  path: string;
  accent?: string;
  filled?: boolean;
}>> = {
  chevron: { path: "M5 38 22 17 39 38 33 44 22 30 11 44Z", filled: true },
  spear: { path: "M22 17 32 41 22 52 12 41Z", accent: "M22 17 22 52 12 41Z" },
  // L’identifiant historique permet de rouvrir les cartes qui utilisaient le fanion.
  pennant: {
    path: "M22 17 35 33 24 30 24 43 30 47 30 54 22 49 14 54 14 47 20 43 20 30 9 33Z",
    accent: "M22 17 35 33 24 30 24 43 22 46 20 43 20 30 9 33Z",
  },
  target: { path: "M40 36a18 18 0 1 1-36 0 18 18 0 1 1 36 0Z", accent: "M22 21 32 43 22 38 12 43Z" },
};
