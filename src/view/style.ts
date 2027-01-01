// The layers of the views, bottom to top, with the colors and widths of the Dart version's CSS. Everything in one layer
// is drawn above everything in the layers before it. The Dart version draws strand by strand instead, so where two
// strands overlap, a part of the earlier one can be on top here, e.g. its crossover over a later strand's line.
// Which layer the domain lines are in is a setting (View -> Strands): over the crossovers, loopouts and extensions, as
// by default, or under them.

import type { RGB, Style } from './gpu.ts';
import { DEFAULT_VIEW_SETTINGS, type ViewSettings } from './viewSettings.ts';

export const BLACK: RGB = [0, 0, 0];
export const GOLDENROD: RGB = [218, 165, 32];
export const DARK_BLUE: RGB = [0, 0, 139];
export const RED: RGB = [255, 0, 0];
export const GREEN: RGB = [0, 128, 0];
const HELIX_LINES: RGB = [176, 176, 176];

export const HOT_PINK: RGB = [255, 105, 180];
export const MAGENTA: RGB = [255, 0, 255];
const DARK_GOLDENROD: RGB = [131, 97, 3];
const GREY: RGB = [128, 128, 128];
const BASE_PAIR_LINES: RGB = [68, 68, 68];
/** The width of a stroke of 1pt. */
export const POINT = 4 / 3;

/** The blur of the Dart version's shadow filter. */
const GLOW = 2.5;

type StrandSettings = Pick<ViewSettings, 'strokeWidth' | 'crossoverOpacity' | 'crossoverOpacitySameHelix' | 'drawDomainLinesOverCrossovers'>;

/** Moves the layer `moved` just above `last`, keeping every other layer where it is. Both must be there. */
function over<T extends object>(layers: T, moved: keyof T, last: keyof T): T {
  const entries = Object.entries(layers).filter(([name]) => name !== moved);
  entries.splice(entries.findIndex(([name]) => name === last) + 1, 0, [moved as string, layers[moved]]);
  return Object.fromEntries(entries) as T;
}

export const mainLayers = (settings: StrandSettings) => {
  const layers = strandLayers(settings);
  if (!settings.drawDomainLinesOverCrossovers) return layers;
  // the lines of the domains, and those of the selected ones, go above the crossovers, loopouts and extensions
  return over(over(layers, 'domains', 'sameHelixCrossovers'), 'selectedLines', 'selectedSameHelixCrossovers');
};

/** With the domain lines under the crossovers, loopouts and extensions, which they cover where the setting says so. */
const strandLayers = ({ strokeWidth: width, crossoverOpacity: opacity, crossoverOpacitySameHelix: opacitySameHelix }: StrandSettings) => ({
  // each helix's circle goes under its lines, as in the Dart version; a selected one has a red outline
  helixCircleRims: { kind: 'boxes', color: RED },
  helixCircles: { kind: 'boxes' },
  helixIdxs: { kind: 'glyphs', color: DARK_BLUE },
  helixLines: { kind: 'lines', width: 0.5, color: HELIX_LINES },
  helixMajorTicks: { kind: 'lines', width: 3, color: HELIX_LINES },
  tickOffsets: { kind: 'glyphs', color: BLACK },
  tickWidths: { kind: 'glyphs', color: BLACK },
  stars: { kind: 'triangles' },
  basePairRects: { kind: 'boxes', color: GREY },
  basePairLines: { kind: 'lines', width: 3, cap: 'square', color: BASE_PAIR_LINES },
  // Around what is selected, or would be by a click. In the Dart version it is over the strands before it, here under all.
  glowLines: { kind: 'lines', width, glow: GLOW },
  // around the edges of ends, and texts, which are the same size at every stroke width
  glowEdges: { kind: 'lines', width: 5, glow: GLOW },
  glowCrosses: { kind: 'lines', width: 2, glow: GLOW },
  glowCurves: { kind: 'curves', width, glow: GLOW },
  glowCrossovers: { kind: 'curves', width, glow: GLOW, opacity },
  glowSameHelixCrossovers: { kind: 'curves', width, glow: GLOW, opacity: opacitySameHelix },
  domains: { kind: 'lines', width, cap: 'round' },
  extensions: { kind: 'lines', width, cap: 'round' },
  loopouts: { kind: 'curves', width },
  loopoutCaps: { kind: 'boxes' },
  crossovers: { kind: 'curves', width, opacity },
  sameHelixCrossovers: { kind: 'curves', width, opacity: opacitySameHelix },
  ends5p: { kind: 'boxes' },
  ends3p: { kind: 'triangles' },
  // above the ends, as within each strand in the Dart version
  insertions: { kind: 'curves', width },
  deletions: { kind: 'lines', width: 2, cap: 'round', color: RED },
  modificationConnectors: { kind: 'lines', width: 2, cap: 'round', color: BLACK },
  modificationTexts: { kind: 'glyphs', color: BLACK, halo: true },
  // Selected parts are drawn again over the others, one wider. Those of the Dart version are drawn in their place.
  selectedLines: { kind: 'lines', width: width + 1, cap: 'round' },
  selectedExtensions: { kind: 'lines', width: width + 1, cap: 'round' },
  selectedCurves: { kind: 'curves', width: width + 1 },
  selectedCaps: { kind: 'boxes' },
  selectedCrossovers: { kind: 'curves', width: width + 1, opacity },
  selectedSameHelixCrossovers: { kind: 'curves', width: width + 1, opacity: opacitySameHelix },
  selectedEndRims5p: { kind: 'boxes', color: RED },
  selectedEnds5p: { kind: 'boxes' },
  selectedEndRims3p: { kind: 'triangles', color: RED },
  selectedEnds3p: { kind: 'triangles' },
  // an end that a click would select, with a black outline; the only time that ends inside of strands show
  hoveredEndRims5p: { kind: 'boxes', color: BLACK },
  hoveredEnds5p: { kind: 'boxes' },
  hoveredEndRims3p: { kind: 'triangles', color: BLACK },
  hoveredEnds3p: { kind: 'triangles' },
  selectedInsertions: { kind: 'curves', width: width + 1 },
  selectedDeletions: { kind: 'lines', width: width + 1, cap: 'round' },
  selectedModificationTexts: { kind: 'glyphs', halo: true },
  insertionLengths: { kind: 'glyphs', color: BLACK },
  names: { kind: 'glyphs', color: BLACK },
  // the names and labels of loopouts and extensions
  pathNames: { kind: 'glyphs', color: BLACK, halo: true },
  dna: { kind: 'glyphs', color: BLACK, halo: true },
  lengths: { kind: 'glyphs', color: BLACK, halo: true },
  sliceBar: { kind: 'boxes', color: GOLDENROD, opacity: 0.5 },
  sliceBarEdges: { kind: 'lines', width: 0.5, color: DARK_GOLDENROD },
  sliceBarOffset: { kind: 'glyphs', color: DARK_GOLDENROD },
  // the rope of the rope select mode
  rope: { kind: 'triangles', opacity: 0.5 },
  nextRope: { kind: 'triangles', opacity: 0.25 },
  ropeEdges: { kind: 'lines', width: 2, widthOnScreen: true, cap: 'round' },
  // what is being dragged, over everything else, as in the Dart version
  // the helices of a group being moved
  movingHelixRims: { kind: 'boxes', color: RED },
  movingHelixCircles: { kind: 'boxes' },
  movingHelixIdxs: { kind: 'glyphs', color: DARK_BLUE },
  movingHelixLines: { kind: 'lines', width: 0.5, color: HELIX_LINES },
  movingHelixTicks: { kind: 'lines', width: 3, color: HELIX_LINES },
  // faint: the line to the free end of an extension being dragged, or of a crossover being drawn, and a crossover that a
  // click would add
  faintLines: { kind: 'lines', width, opacity: 0.3 },
  faintCurves: { kind: 'curves', width, opacity: 0.3 },
  movingLines: { kind: 'lines', width, cap: 'round' },
  movingCurves: { kind: 'curves', width },
  movingCaps: { kind: 'boxes' },
  movingEnds5p: { kind: 'boxes', opacity: 0.5 },
  movingEnds3p: { kind: 'triangles', opacity: 0.5 },
} as const satisfies Record<string, Style>);

/** With the default settings. */
export const MAIN_LAYERS = mainLayers(DEFAULT_VIEW_SETTINGS);

export const SIDE_LAYERS = {
  // where the pencil would add a helix, under the helices, as in the Dart version
  newHelixRim: { kind: 'boxes', color: GOLDENROD },
  newHelix: { kind: 'boxes', color: [238, 232, 170] },
  rims: { kind: 'boxes', color: RED },
  circles: { kind: 'boxes' },
  // a helix that a click with the pencil would remove
  removable: { kind: 'boxes', color: [211, 211, 211] },
  idxs: { kind: 'glyphs', color: DARK_BLUE },
  gridPositions: { kind: 'glyphs', color: BLACK },
  // the backbone angles at the slice bar
  rotations: { kind: 'lines', width: 3, cap: 'round' },
} as const satisfies Record<string, Style>;

export type MainLayer = keyof typeof MAIN_LAYERS;
export type SideLayer = keyof typeof SIDE_LAYERS;

/** '#rrggbb', as colors are in designs. */
export function rgb(color: string): RGB {
  const n = parseInt(color.slice(1, 7), 16);
  return Number.isNaN(n) ? BLACK : [n >> 16 & 255, n >> 8 & 255, n & 255];
}
