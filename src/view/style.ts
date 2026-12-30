// The layers of the views, bottom to top, with the colors and widths of the Dart version's CSS. Everything in one layer
// is drawn above everything in the layers before it. The Dart version draws strand by strand instead, so where two
// strands overlap, a part of the earlier one can be on top here, e.g. its crossover over a later strand's line.

import type { RGB, Style } from './gpu.ts';

export const BLACK: RGB = [0, 0, 0];
export const GOLDENROD: RGB = [218, 165, 32];
export const DARK_BLUE: RGB = [0, 0, 139];
export const RED: RGB = [255, 0, 0];
export const GREEN: RGB = [0, 128, 0];
const HELIX_LINES: RGB = [176, 176, 176];

/** The Dart version's default strand stroke width. */
export const STRAND_WIDTH = 5;

export const MAIN_LAYERS = {
  // each helix's circle goes under its lines, as in the Dart version
  helixCircles: { kind: 'boxes', color: GOLDENROD },
  helixIdxs: { kind: 'glyphs', color: DARK_BLUE },
  helixLines: { kind: 'lines', width: 0.5, color: HELIX_LINES },
  helixMajorTicks: { kind: 'lines', width: 3, color: HELIX_LINES },
  tickOffsets: { kind: 'glyphs', color: BLACK },
  tickWidths: { kind: 'glyphs', color: BLACK },
  stars: { kind: 'triangles' },
  domains: { kind: 'lines', width: STRAND_WIDTH, cap: 'round' },
  loopouts: { kind: 'curves', width: STRAND_WIDTH },
  loopoutCaps: { kind: 'boxes' },
  crossovers: { kind: 'curves', width: STRAND_WIDTH, opacity: 0.5 },
  ends5p: { kind: 'boxes' },
  ends3p: { kind: 'triangles' },
  // above the ends, as within each strand in the Dart version
  insertions: { kind: 'curves', width: STRAND_WIDTH },
  insertionLengths: { kind: 'glyphs', color: BLACK },
  deletions: { kind: 'lines', width: 2, cap: 'round', color: RED },
  modificationConnectors: { kind: 'lines', width: 2, cap: 'round', color: BLACK },
  modificationTexts: { kind: 'glyphs', color: BLACK, halo: true },
  dna: { kind: 'glyphs', color: BLACK, halo: true },
} as const satisfies Record<string, Style>;

export const SIDE_LAYERS = {
  circles: { kind: 'boxes', color: GOLDENROD },
  idxs: { kind: 'glyphs', color: DARK_BLUE },
} as const satisfies Record<string, Style>;

export type MainLayer = keyof typeof MAIN_LAYERS;
export type SideLayer = keyof typeof SIDE_LAYERS;

/** '#rrggbb', as colors are in designs. */
export function rgb(color: string): RGB {
  const n = parseInt(color.slice(1, 7), 16);
  return Number.isNaN(n) ? BLACK : [n >> 16 & 255, n >> 8 & 255, n & 255];
}
