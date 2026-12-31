// What the main view draws, following the Dart version's SVG. Positions are in its units (about 10 per base, y down).
// Each function appends items to a Drawing; see canvas.svelte.ts for when they run.

import { fromQuadratic, Polyline, pushCubic, samplePath, type Cubic } from '../geometry/curves.ts';
import { baseCenter, NM_TO_SVG, sizesOf, sliceBarOffset, type HelixPlace, type Point } from '../geometry/layout.ts';
import type { Design, Domain, Extension, Loopout, Modification, Strand, Substrand } from '../state/design.ts';
import { basePairs, dnaByOffset, dnaMismatches, domainNameMismatches } from '../state/pairing.ts';
import { findParts, partKey, partsOf, type Part, type PartOfStrand } from '../state/parts.ts';
import { toPieces } from '../state/pieces.ts';
import { dnaLength, domainsByHelix, majorTicks, offset3p, offset5p, offsetOfDnaIndex } from '../state/queries.ts';
import type { Drawing } from './canvas.svelte.ts';
import type { RGB } from './gpu.ts';
import { BLACK, GOLDENROD, GREEN, HOT_PINK, MAGENTA, MAIN_LAYERS, POINT, RED, rgb, type MainLayer } from './style.ts';
import { spreadText, text, textBox, textOnPath, type TextStyle } from './text.ts';
import type { ViewSettings } from './settings.svelte.ts';
import { reportDrawingError } from './reportDrawingError.ts';

type Places = ReadonlyMap<number, HelixPlace>;
type D = Drawing<MainLayer>;

/** What the drawing functions read. */
export interface MainScene {
  readonly design: Design;
  readonly places: Places;
  readonly settings: ViewSettings;
}

const sigmoid = (x: number): number => 1 / (1 + Math.exp(-x));
const DEGREES = Math.PI / 180;

/** A point of a helix's group, on the page. */
export const toPage = (place: HelixPlace, [x, y]: Point): Point => place.placement.apply(x, y);

// ---- Helices

type HelixLayers = Readonly<Record<'rims' | 'circles' | 'idxs' | 'lines' | 'ticks', MainLayer>>;
const HELIX_LAYERS: HelixLayers = { rims: 'helixCircleRims', circles: 'helixCircles', idxs: 'helixIdxs', lines: 'helixLines', ticks: 'helixMajorTicks' };
const MOVING_HELIX_LAYERS: HelixLayers = {
  rims: 'movingHelixRims', circles: 'movingHelixCircles', idxs: 'movingHelixIdxs', lines: 'movingHelixLines', ticks: 'movingHelixTicks',
};

export function drawHelices(d: D, { design, places, settings }: MainScene, selected: ReadonlySet<number>, layers = HELIX_LAYERS) {
  if (!settings.showHelices) return;
  // The Dart version labels the major ticks of the top helix of each group, and of no other helix when that one is not
  // shown.
  const firsts = new Set([...design.groups.values()].map((g) =>
    settings.invertY ? g.helicesViewOrder.findLast((idx) => design.helices.has(idx)) : g.helicesViewOrder.find((idx) => design.helices.has(idx))));
  for (const place of places.values()) {
    const { helix, group, sizes: { base, helixDistance, helixRadius }, y } = place, height = 2 * base;
    const line = (layer: MainLayer, x1: number, y1: number, x2: number, y2: number) =>
      d.items(layer).push(...toPage(place, [x1, y1]), ...toPage(place, [x2, y2]));
    const left = helix.minOffset * base, right = helix.maxOffset * base;
    for (const dy of [0, height / 2, height]) line(layers.lines, left, y + dy, right, y + dy);
    // they can start before the helix, but are drawn only on it
    const ticks = majorTicks(helix, group.grid).filter((tick) => tick >= helix.minOffset), major = new Set(ticks);
    for (let offset = helix.minOffset; offset <= helix.maxOffset; offset++) {
      line(major.has(offset) ? layers.ticks : layers.lines, offset * base, y, offset * base, y + height);
    }
    const angle = place.placement.angle, first = firsts.has(helix.idx);
    if (settings.displayMajorTickOffsets && (first || !settings.displayMajorTickOffsetsOnlyFirstHelix)) {
      // 3 above the helix, and higher by the rows of text that the Dart version puts in between. It moves them for domain
      // names, though the helix calls that setting show_domain_labels.
      const above = 3 + (settings.showDna ? base : 0) + (settings.showDomainNames ? 1.2 * base : 0);
      const style = { font: 'sans', size: settings.majorTickOffsetFontSize } as const;
      for (const tick of ticks) text(d.items('tickOffsets'), String(tick), ...toPage(place, [(tick + 0.5) * base, y - above]), style, { angle });
    }
    if (settings.displayMajorTickWidths && (first || settings.displayMajorTickWidthsAllHelices)) {
      const below = 3 + (settings.showDna ? base : 0) + (settings.showDomainNames ? base : 0);
      const widths = new Map<number, number>();
      for (let i = 0; i + 1 < ticks.length; i++) widths.set((ticks[i]! + ticks[i + 1]!) / 2, ticks[i + 1]! - ticks[i]!);
      const style = { font: 'sans', size: settings.majorTickWidthFontSize, baseline: 'hanging' } as const;
      // the Dart version adds the helix's x here, which moves them when the smallest offset is not 0
      for (const [mid, width] of widths) {
        text(d.items('tickWidths'), String(width), ...toPage(place, [place.x + mid * base, y + height + below]), style, { angle });
      }
    }
    if (settings.showHelixCircles) {
      const center = toPage(place, [-(2 * base + helixDistance / 2), y + height / 2]), isSelected = selected.has(helix.idx);
      // a red outline of 1 unit, as the Dart version's stroke, half outside the circle
      if (isSelected) d.items(layers.rims).push(...center, 2 * helixRadius + 1, 2 * helixRadius + 1, angle, helixRadius + 0.5);
      const r = isSelected ? helixRadius - 0.5 : helixRadius;
      d.add(layers.circles, isSelected ? HOT_PINK : GOLDENROD, (out) => out.push(...center, 2 * r, 2 * r, angle, r));
      text(d.items(layers.idxs), String(helix.idx), ...center, { font: 'helvetica', size: 32 * 4 / 3, baseline: 'central' }, { angle });
    }
  }
}

// ---- Strands

/** The base width that the Dart version uses for most parts of strands: that of the design, not of the group. */
export const designBase = (design: Design): number => sizesOf(design.geometry).base;

const colorOf = (substrand: Substrand, strand: Strand) => rgb(substrand.color ?? strand.color);

/** The layers that the parts of strands go to, and their color, if not their own. */
interface LineLook {
  readonly lines: MainLayer;
  readonly curves: MainLayer;
  /** The round ends of loopouts, if they are drawn. */
  readonly caps?: MainLayer;
  readonly crossovers: MainLayer;
  /** Those between domains on the same helix in the same direction. */
  readonly sameHelixCrossovers: MainLayer;
  readonly insertions: MainLayer;
  readonly deletions: MainLayer;
  /** By how much its lines are wider than those of other strands. */
  readonly wider?: number;
  readonly color?: RGB | undefined;
}

/** The same for the ends of strands and domains. */
interface EndLook {
  readonly ends5p: MainLayer;
  readonly ends3p: MainLayer;
  /** The layers of their outlines, if they have any. */
  readonly rims5p?: MainLayer;
  readonly rims3p?: MainLayer;
  readonly color?: RGB | undefined;
}
type Look = LineLook & EndLook;

const NORMAL: Look = {
  lines: 'domains', curves: 'loopouts', caps: 'loopoutCaps', crossovers: 'crossovers', sameHelixCrossovers: 'sameHelixCrossovers',
  insertions: 'insertions', deletions: 'deletions', ends5p: 'ends5p', ends3p: 'ends3p',
};

/** Selected parts are pink, or keep their color if `retainColor`, and are wider, as in the Dart version. */
const selectedLook = (retainColor: boolean): Look => ({
  lines: 'selectedLines', curves: 'selectedCurves', caps: 'selectedCaps', crossovers: 'selectedCrossovers',
  sameHelixCrossovers: 'selectedSameHelixCrossovers',
  insertions: 'selectedInsertions', deletions: 'selectedDeletions', ends5p: 'selectedEnds5p', ends3p: 'selectedEnds3p',
  ...(!retainColor && { rims5p: 'selectedEndRims5p', rims3p: 'selectedEndRims3p' }),
  wider: 1, color: retainColor ? undefined : HOT_PINK,
});

/** The blurred copy of parts that glows around them. */
const glowLook = (color?: RGB): LineLook => ({
  lines: 'glowLines', curves: 'glowCurves', crossovers: 'glowCrossovers', sameHelixCrossovers: 'glowSameHelixCrossovers',
  insertions: 'glowCurves', deletions: 'glowCrosses', color,
});

const HOVERED_ENDS: EndLook = { ends5p: 'hoveredEnds5p', ends3p: 'hoveredEnds3p', rims5p: 'hoveredEndRims5p', rims3p: 'hoveredEndRims3p' };

/** What is being moved, over everything else, in `color` if given. Its ends are half transparent, as in the Dart version. */
const movingLook = (color?: RGB): Look => ({
  lines: 'movingLines', curves: 'movingCurves', caps: 'movingCaps', crossovers: 'movingCurves', sameHelixCrossovers: 'movingCurves',
  insertions: 'movingCurves', deletions: 'movingLines', ends5p: 'movingEnds5p', ends3p: 'movingEnds3p', color,
});

/** Which parts of a strand to draw. `i` is the index of a substrand; a crossover is the one after substrand `i`. */
interface Which {
  /** The line of a domain, a loopout, or an extension. */
  readonly substrand: (i: number) => boolean;
  readonly crossover: (i: number) => boolean;
  readonly insertion: (i: number, offset: number) => boolean;
  readonly deletion: (i: number, offset: number) => boolean;
}

const ALL: Which = { substrand: () => true, crossover: () => true, insertion: () => true, deletion: () => true };

export function drawStrands(d: D, scene: MainScene, strands: readonly Strand[]) {
  for (const strand of strands) {
    try {
      drawStrand(d, scene, strand, NORMAL, ALL);
      if (!strand.circular) drawEnds(d, scene, strand, visibleEnds(strand), NORMAL);
    } catch (error) { reportDrawingError(error, 'Could not draw a strand:', strand); }
  }
}

function drawStrand(d: D, scene: MainScene, strand: Strand, look: LineLook, which: Which) {
  const { design, places } = scene, base = designBase(design), ss = strand.substrands, last = ss.length - 1;
  if (ss.length === 0) return;
  ss.forEach((substrand, i) => {
    const color = look.color ?? colorOf(substrand, strand);
    if (substrand.type === 'domain') {
      const place = places.get(substrand.helix);
      if (!place) return;
      if (which.substrand(i)) {
        const [start, end] = domainLine(place, base, substrand, i === last && !strand.circular);
        d.add(look.lines, color, (out) => out.push(...start, ...end));
      }
      for (const { offset } of substrand.insertions) {
        if (which.insertion(i, offset)) drawInsertion(d, scene, place, substrand, offset, look, look.color ?? rgb(strand.color));
      }
      for (const offset of substrand.deletions) if (which.deletion(i, offset)) drawDeletion(d, place, substrand, offset, look);
    } else if (!which.substrand(i)) {
      return;
    } else if (substrand.type === 'loopout') {
      const curve = loopoutCurve(scene, ss[i - 1] as Domain, ss[i + 1] as Domain, substrand.numBases);
      if (!curve) return;
      d.add(look.curves, color, (out) => pushCubic(out, curve));
      // round ends, as the Dart version's stroke-linecap
      const w = scene.settings.strokeWidth + (look.wider ?? 0), { caps } = look;
      if (caps) for (const [x, y] of [curve[0], curve[3]]) d.add(caps, color, (out) => out.push(x, y, w, w, 0, w / 2));
    } else {
      const ends = extensionEnds(scene, strand, i);
      if (ends) d.add(look.lines, color, (out) => out.push(...ends.attached, ...ends.free));
    }
  });
  for (const [prev, next, i] of crossovers(strand)) {
    if (!which.crossover(i)) continue;
    const curve = crossoverCurve(scene, prev, next);
    const layer = prev.helix === next.helix && prev.forward === next.forward ? look.sameHelixCrossovers : look.crossovers;
    if (curve) d.add(layer, look.color ?? rgb(strand.color), (out) => pushCubic(out, curve));
  }
}

/** The line of a domain, on the page, from its 5' base to its 3' base. */
export function domainLine(place: HelixPlace, base: number, domain: Domain, hasEnd3p: boolean): [Point, Point] {
  const start = baseCenter(place.y, base, offset5p(domain), domain.forward);
  const end = baseCenter(place.y, base, offset3p(domain), domain.forward);
  // so that the round end of the line doesn't stick out of the 3' end's triangle
  const shrunk: Point = hasEnd3p ? [end[0] - (domain.forward ? base / 2 : -base / 2), end[1]] : end;
  return [toPage(place, start), toPage(place, shrunk)];
}

/**
 * Pairs of domains joined by a crossover, including the one that closes a circular strand, with the index of the first
 * domain of each.
 */
export function crossovers(strand: Strand): [Domain, Domain, number][] {
  const ss = strand.substrands, pairs: [Domain, Domain, number][] = [];
  for (let i = 0; i + 1 < ss.length; i++) {
    const a = ss[i]!, b = ss[i + 1]!;
    if (a.type === 'domain' && b.type === 'domain') pairs.push([a, b, i]);
  }
  const first = ss[0], last = ss.at(-1);
  if (strand.circular && first?.type === 'domain' && last?.type === 'domain') pairs.push([last, first, ss.length - 1]);
  return pairs;
}

/** On the page. Undefined if a helix is not shown. */
export function crossoverCurve({ design, places }: MainScene, prev: Domain, next: Domain): Cubic | undefined {
  const a = places.get(prev.helix), b = places.get(next.helix);
  if (!a || !b) return undefined;
  if (a.group === b.group) {
    const base = designBase(design), { helixDistance } = sizesOf(design.geometry);
    const start = baseCenter(a.y, base, offset3p(prev), prev.forward), end = baseCenter(b.y, base, offset5p(next), next.forward);
    const distance = Math.abs((a.y - b.y) / helixDistance), fromBelow = a.y > b.y;
    const vx = end[0] - start[0], vy = end[1] - start[1];
    let [nx, ny] = [vy, -vx];
    if (prev.forward !== fromBelow) [nx, ny] = [-vy, vx];
    const length = Math.hypot(nx, ny) || 1, bulge = distance * 0.5 * base / 2;
    const control: Point = [(start[0] + end[0]) / 2 + nx / length * bulge, (start[1] + end[1]) / 2 + ny / length * bulge];
    return fromQuadratic(toPage(a, start), toPage(a, control), toPage(a, end));
  } else {
    const start = toPage(a, baseCenter(a.y, a.sizes.base, offset3p(prev), prev.forward));
    const end = toPage(b, baseCenter(b.y, b.sizes.base, offset5p(next), next.forward));
    const vx = end[0] - start[0], vy = end[1] - start[1];
    return fromQuadratic(start, [start[0] + vx / 2 - vy / 10, start[1] + vy / 2 + vx / 10], end);
  }
}

/** The curve of a loopout, on the page, from the 3' end of `prev` to the 5' end of `next`. Undefined if a helix is not shown. */
export function loopoutCurve({ design, places, settings }: MainScene, prev: Domain, next: Domain, n: number): Cubic | undefined {
  const a = places.get(prev.helix), b = places.get(next.helix);
  if (!a || !b) return undefined;
  if (a.group !== b.group) {
    const base = designBase(design);
    const p = toPage(a, baseCenter(a.y, base, offset3p(prev), prev.forward)), q = toPage(b, baseCenter(b.y, base, offset5p(next), next.forward));
    const w = 2 * sigmoid(n) * base, h = 10 * sigmoid(n - 3) * base;
    const turn = ([x, y]: Point, [ox, oy]: Point, angle: number): Point =>
      [ox + (x - ox) * Math.cos(angle) - (y - oy) * Math.sin(angle), oy + (x - ox) * Math.sin(angle) + (y - oy) * Math.cos(angle)];
    return [p, turn([p[0] + w, p[1] + h], p, a.placement.angle), turn([q[0] + w, q[1] - h], q, b.placement.angle), q];
  }
  const pBase = a.sizes.base, nBase = b.sizes.base;
  const p = baseCenter(a.y, pBase, offset3p(prev), prev.forward), q = baseCenter(b.y, nBase, offset5p(next), next.forward);
  const sameHelix = prev.helix === next.helix;
  if (sameHelix && prev.forward === next.forward) {
    const leftIsPrev = offset3p(prev) < offset5p(next), [left, right] = leftIsPrev ? [p, q] : [q, p];
    const h = 3 * sigmoid(n - 1) * pBase, length = settings.showDomainNames ? n : n - 5;
    const w = 2 * Math.cbrt(right[0] - left[0]) * sigmoid(length) * pBase, y = left[1] + (prev.forward ? -h : h);
    let c1: Point = [left[0] - w, y], c2: Point = [right[0] + w, y];
    if (!leftIsPrev) [c1, c2] = [c2, c1];
    return [toPage(a, p), toPage(a, c1), toPage(a, c2), toPage(a, q)];
  }
  const topIsPrev = !(a.y > b.y || (sameHelix && !prev.forward)), top = topIsPrev ? prev : next;
  const topOffset = topIsPrev ? offset3p(prev) : offset5p(next);
  const [w, h] = sameHelix
    ? [1.5 * sigmoid(n - 1) * pBase, (settings.showDomainNames ? 10 * sigmoid(n) : 10 * sigmoid(n - 5)) * pBase]
    : [2 * sigmoid(n) * pBase, 10 * sigmoid(n - 3) * pBase];
  const dx = topOffset === top.end - 1 ? w : -w;
  const c1: Point = [p[0] + dx, p[1] + (topIsPrev ? -h : h)], c2: Point = [q[0] + dx, q[1] + (topIsPrev ? h : -h)];
  return [toPage(a, p), toPage(a, c1), toPage(a, c2), toPage(a, q)];
}

/**
 * Where an extension joins its domain, and its free end, on the page and in its group's coordinates. `base` is the base
 * width used for the joint. Undefined if its helix is not shown.
 */
export function extensionEnds({ design, places }: MainScene, strand: Strand, i: number, base = designBase(design)) {
  const extension = strand.substrands[i] as Extension, is5p = i === 0;
  const adjacent = strand.substrands[is5p ? 1 : i - 1] as Domain, place = places.get(adjacent.helix);
  if (!place) return undefined;
  const attached = baseCenter(place.y, base, is5p ? offset5p(adjacent) : offset3p(adjacent), adjacent.forward);
  const angle = extension.displayAngle * DEGREES, length = extension.displayLength * NM_TO_SVG;
  let dx = length * Math.cos(angle), dy = length * Math.sin(angle);
  if (adjacent.forward) dy = -dy;
  if (adjacent.forward === is5p) dx = -dx;
  const free: Point = [attached[0] + dx, attached[1] + dy];
  return {
    place, is5p, extension, adjacent, attachedLocal: attached, freeLocal: free,
    attached: toPage(place, attached), free: toPage(place, free),
  };
}

export const END_SIZE = 9.5;
const END_CORNER = 1.5, TRIANGLE = 5.2;

/** An end of a strand or a domain: the 5' or 3' end of substrand `i`, which is the free end if it is an extension. */
export interface EndAt { readonly i: number; readonly is5p: boolean }

/** The ends that the Dart version shows, those of the strand; the ends of its other domains are only shown when selected. */
const visibleEnds = (strand: Strand): EndAt[] => [{ i: 0, is5p: true }, { i: strand.substrands.length - 1, is5p: false }];

/**
 * Where an end is drawn: its middle in its group's coordinates, how much it is turned there (for the free end of an
 * extension), and for a 3' end the corners of its triangle on the page. Undefined if its helix is not shown.
 */
export function endShape(scene: MainScene, strand: Strand, { i, is5p }: EndAt) {
  const { design, places } = scene, base = designBase(design), substrand = strand.substrands[i];
  let end: { place: HelixPlace; at: Point; forward: boolean; rotation: number } | undefined;
  if (substrand?.type === 'domain') {
    const place = places.get(substrand.helix);
    if (place) end = { place, at: baseCenter(place.y, base, is5p ? offset5p(substrand) : offset3p(substrand), substrand.forward), forward: substrand.forward, rotation: 0 };
  } else if (substrand?.type === 'extension') {
    const e = extensionEnds(scene, strand, i);
    if (e) {
      // turns the shape so that it points along the extension
      let x = Math.cos(substrand.displayAngle * DEGREES);
      const y = -Math.sin(substrand.displayAngle * DEGREES);
      if (!e.adjacent.forward) x = -x;
      if (e.adjacent.forward === is5p) x = -x;
      end = { place: e.place, at: e.freeLocal, forward: e.adjacent.forward, rotation: Math.atan2(y, x) };
    }
  }
  if (!end) return undefined;
  const { place, at: [x, y], forward, rotation } = end, s = TRIANGLE, sign = forward ? 1 : -1;
  const corners: Point[] = [[x + sign * s, y], [x - sign * 0.95 * s, y + s], [x - sign * 0.95 * s, y - s]];
  // SVG turns it about the middle of its bounding box
  const cx = x + sign * 0.025 * s, cos = Math.cos(rotation), sin = Math.sin(rotation);
  const triangle = corners.map(([px, py]): Point => toPage(place, [cx + (px - cx) * cos - (py - y) * sin, y + (px - cx) * sin + (py - y) * cos]));
  return { ...end, substrand: substrand!, triangle };
}

/** The square of a 5' end, the triangle of a 3' end. */
function drawEnds(d: D, scene: MainScene, strand: Strand, ends: readonly EndAt[], look: EndLook) {
  for (const end of ends) {
    const shape = endShape(scene, strand, end);
    if (!shape) continue;
    const { place, at, rotation, substrand, triangle } = shape, color = look.color ?? colorOf(substrand, strand);
    // a stroke of 1pt, half inside and half outside the shape
    const { rims5p, rims3p } = look, rim = rims5p && rims3p ? POINT / 2 : 0;
    const angle = place.placement.angle + rotation;
    if (end.is5p) {
      const box = (layer: MainLayer, c: RGB, grow: number) => d.add(layer, c, (out) =>
        out.push(...toPage(place, at), END_SIZE + 2 * grow, END_SIZE + 2 * grow, angle, Math.max(0, END_CORNER + grow)));
      if (rims5p) box(rims5p, RED, rim);
      box(look.ends5p, color, -rim);
      continue;
    }
    if (rims3p) d.add(rims3p, RED, (out) => { for (const p of grown(triangle, rim)) out.push(...p); });
    d.add(look.ends3p, color, (out) => { for (const p of grown(triangle, -rim)) out.push(...p); });
  }
}

/** A triangle with each side moved out by `by`, or in if it is negative. */
function grown(corners: readonly Point[], by: number): Point[] {
  if (by === 0) return [...corners];
  const [a, b, c] = corners as [Point, Point, Point];
  const la = Math.hypot(b[0] - c[0], b[1] - c[1]), lb = Math.hypot(a[0] - c[0], a[1] - c[1]), lc = Math.hypot(a[0] - b[0], a[1] - b[1]);
  const perimeter = la + lb + lc;
  // the incenter, and the radius of the incircle
  const ix = (la * a[0] + lb * b[0] + lc * c[0]) / perimeter, iy = (la * a[1] + lb * b[1] + lc * c[1]) / perimeter;
  const area = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2, r = 2 * area / perimeter;
  const k = (r + by) / r;
  return corners.map(([x, y]): Point => [ix + (x - ix) * k, iy + (y - iy) * k]);
}

/** The two halves of the loop, on the page. */
export function insertionLoop(place: HelixPlace, domain: Domain, offset: number, rightSideUp: boolean): [Cubic, Cubic] {
  const base = place.sizes.base, [x0, y0] = baseCenter(place.y, base, offset, domain.forward);
  let dx1 = base, dx2 = 0.5 * base, dy = 2 * base;
  if (rightSideUp && !domain.forward) { dx1 = -dx1; dx2 = -dx2; }
  if (domain.forward) { dy = -dy; dx1 = -dx1; dx2 = -dx2; }
  const p = (x: number, y: number) => toPage(place, [x, y]);
  return [
    [p(x0, y0), p(x0 + dx1, y0 + dy), p(x0 + dx2, y0 + dy), p(x0, y0 + dy)],
    [p(x0, y0 + dy), p(x0 - dx2, y0 + dy), p(x0 - dx1, y0 + dy), p(x0, y0)],
  ];
}

function drawInsertion(d: D, { settings }: MainScene, place: HelixPlace, domain: Domain, offset: number, look: LineLook, color: RGB) {
  const loop = insertionLoop(place, domain, offset, settings.displayReverseDnaRightSideUp);
  d.add(look.insertions, color, (out) => { for (const half of loop) pushCubic(out, half); });
  if (look !== NORMAL) return; // the number is drawn once, above the selected loop
  const length = domain.insertions.find((i) => i.offset === offset)!.length;
  const path = new Polyline(samplePath(loop));
  textOnPath(d.items('insertionLengths'), String(length), path, { font: 'sansBold', size: 8, baseline: 'hanging' }, 0.2 * place.sizes.base);
}

function drawDeletion(d: D, place: HelixPlace, domain: Domain, offset: number, look: LineLook) {
  const base = place.sizes.base, [x, y] = baseCenter(place.y, base, offset, domain.forward), r = 0.4 * base;
  d.add(look.deletions, look.color ?? RED, (out) => out.push(...toPage(place, [x - r, y - r]), ...toPage(place, [x + r, y + r]), ...toPage(place, [x - r, y + r]), ...toPage(place, [x + r, y - r])));
}

// ---- DNA

/** Letter spacing of DNA at an insertion of `n` bases, or at a hairpin loopout of n bases, in Chrome. */
const tightSpacing = (n: number): number => [0, 0, -0.1, -0.1, -0.1, -0.15, -0.18][n] ?? 0;

export function drawDna(d: D, scene: MainScene, strands: readonly Strand[]) {
  if (!scene.settings.showDna) return;
  for (const strand of strands) {
    if (strand.substrands.some((ss) => ss.dnaSequence === undefined)) continue;
    try { drawStrandDna(d, scene, strand); } catch (error) { reportDrawingError(error, 'Could not draw the DNA of a strand:', strand); }
  }
}

const DNA = { font: 'mono', size: 12, baseline: 'ideographic' } as const;

function drawStrandDna(d: D, scene: MainScene, strand: Strand) {
  const { design, places, settings } = scene, out = d.items('dna'), rightSideUp = settings.displayReverseDnaRightSideUp;
  strand.substrands.forEach((substrand, i) => {
    if (substrand.type === 'domain') {
      const place = places.get(substrand.helix);
      if (place) drawDomainDna(out, design, place, substrand, rightSideUp);
    } else if (substrand.type === 'loopout') {
      const prev = strand.substrands[i - 1] as Domain, next = strand.substrands[i + 1] as Domain, place = places.get(prev.helix);
      const curve = loopoutCurve(scene, prev, next, substrand.numBases);
      if (!curve || !place) return;
      const seq = substrand.dnaSequence!, hairpin = prev.helix === next.helix && prev.forward !== next.forward && Math.abs(offset3p(prev) - offset5p(next)) < 3;
      const style = hairpin
        ? { ...DNA, size: Math.max(6, 12 - Math.max(0, seq.length - 6)), letterSpacing: tightSpacing(seq.length) }
        : DNA;
      textOnPath(out, seq, new Polyline(samplePath([curve], 65)), style, 0.1 * place.sizes.base);
    } else {
      const e = extensionEnds(scene, strand, i);
      if (!e) return;
      const [from, to] = e.is5p ? [e.free, e.attached] : [e.attached, e.free];
      textOnPath(out, (substrand as Extension).dnaSequence!, new Polyline([...from, ...to]), DNA, 0.1 * e.place.sizes.base);
    }
  });
}

/** One letter per base, spread over the domain as SVG's textLength does, and the letters of insertions on their loops. */
function drawDomainDna(out: number[], design: Design, place: HelixPlace, domain: Domain, rightSideUp: boolean) {
  const groupBase = place.sizes.base, bases = dnaByOffset(domain);
  let letters = bases.map(({ letters }) => letters.length === 1 ? letters : ' ').join('');
  const reverse = !domain.forward && rightSideUp;
  if (reverse) letters = [...letters].reverse().join('');
  const pos = baseCenter(place.y, designBase(design), offset5p(domain), domain.forward);
  const n = domain.end - domain.start, length = groupBase * (n - 0.342), xAdjust = -groupBase * 0.32;
  // all letters of the monospaced font are equally wide
  const charWidth = 0.55 * DNA.size, step = n > 1 ? (length - charWidth) / (n - 1) : 0;
  const upsideDown = !domain.forward && !rightSideUp;
  const x = reverse ? pos[0] - xAdjust - length : pos[0] + xAdjust;
  const y = reverse ? pos[1] + groupBase + 0.75 * groupBase : pos[1] - 0.25 * groupBase;
  let first: Point = [x + charWidth / 2, y];
  // the Dart version turns the text of a reverse domain by 180 degrees about its 5' base
  if (upsideDown) first = [2 * pos[0] - first[0], 2 * pos[1] - first[1]];
  spreadText(out, letters, ...toPage(place, first), step, DNA, place.placement.angle + (upsideDown ? Math.PI : 0));
  for (const { offset, letters: inserted } of bases) {
    if (inserted.length < 2) continue;
    const n = inserted.length - 1, s = reverse ? [...inserted].reverse().join('') : inserted;
    const path = new Polyline(samplePath(insertionLoop(place, domain, offset, rightSideUp)));
    const style = { ...DNA, size: Math.max(6, 12 - (n - 1)), letterSpacing: tightSpacing(n), baseline: reverse ? 'hanging' : 'ideographic' } as const;
    textOnPath(out, s, path, style, 0.1 * groupBase);
  }
}

// ---- Modifications

export function drawModifications(d: D, scene: MainScene, strands: readonly Strand[]) {
  if (!scene.settings.showModifications) return;
  for (const strand of strands) {
    try { drawStrandModifications(d, scene, strand); } catch (error) { reportDrawingError(error, 'Could not draw modifications:', strand); }
  }
}

/** A modification as drawn: where its base is, in its group's coordinates, and which part of the strand it is. */
export interface ModificationAt {
  readonly kind: 'modification5p' | 'modification3p' | 'modificationInt';
  /** Only for internal ones: the index of the base in the strand. */
  readonly baseIdx?: number;
  readonly modification: Modification;
  readonly place: HelixPlace;
  readonly at: Point;
  readonly forward: boolean;
}

/** The modifications of a strand that are drawn, on shown helices. */
export function modificationsOf(scene: MainScene, strand: Strand): ModificationAt[] {
  const { places } = scene, ss = strand.substrands, result: ModificationAt[] = [];
  const add = (kind: ModificationAt['kind'], domain: Domain, offset: number, modification: Modification,
    { extensionIndex, shift = 0, baseIdx }: { extensionIndex?: number; shift?: number; baseIdx?: number } = {}) => {
    const place = places.get(domain.helix);
    if (!place) return;
    const base = place.sizes.base;
    let pos = baseCenter(place.y, base, offset, domain.forward);
    if (extensionIndex !== undefined) {
      // where the extension ends, but measured with the group's geometry, as the Dart version does for modifications
      const e = extensionEnds(scene, strand, extensionIndex, base);
      if (e) pos = e.freeLocal;
    }
    result.push({ kind, ...(baseIdx !== undefined && { baseIdx }), modification, place, at: [pos[0] + shift * base, pos[1]], forward: domain.forward });
  };
  const domains = ss.filter((s): s is Domain => s.type === 'domain'), first = domains[0], last = domains.at(-1);
  if (strand.modification5p && first) {
    add('modification5p', first, offset5p(first), strand.modification5p, ss[0]?.type === 'extension' ? { extensionIndex: 0 } : {});
  }
  if (strand.modification3p && last) {
    add('modification3p', last, offset3p(last), strand.modification3p, ss.at(-1)?.type === 'extension' ? { extensionIndex: ss.length - 1 } : {});
  }
  let start = 0;
  for (const { substrand, modifications } of toPieces(strand)) {
    // the Dart version doesn't draw them on loopouts and extensions
    if (substrand.type === 'domain') {
      for (const [idx, modification] of modifications) {
        // one that is not attached to a base is between this base and the next
        add('modificationInt', substrand, offsetOfDnaIndex(substrand, idx), modification, { shift: modification.allowedBases ? 0 : 0.5, baseIdx: start + idx });
      }
    }
    start += dnaLength(substrand);
  }
  return result;
}

/** Draws all modifications of a strand, or only those that `which` accepts in pink, as the Dart version's selected ones. */
function drawStrandModifications(d: D, scene: MainScene, strand: Strand, which?: (kind: Part['kind'], baseIdx?: number) => boolean) {
  for (const m of modificationsOf(scene, strand)) {
    if (!which || which(m.kind, m.baseIdx)) drawModification(d, m, scene.settings, which !== undefined);
  }
}

/** Where a modification's text is, on the page, with its style, and the zigzag connector to its base if it has one. */
export function modificationText({ place, at: [x, y], forward, modification }: ModificationAt, settings: ViewSettings) {
  const base = place.sizes.base, step = (forward ? -1 : 1) * 0.45 * base, length = modification.connectorLength;
  const connector = settings.showModificationConnectors;
  const zigzag: [Point, Point][] = [];
  if (connector) {
    for (let i = 0; i < length; i++) {
      zigzag.push([toPage(place, [x - (i % 2) * base / 3, y + i * step]), toPage(place, [x - ((i + 1) % 2) * base / 3, y + (i + 1) * step])]);
    }
  }
  const baseline = !connector ? 'middle' : forward ? 'alphabetic' : 'hanging';
  const style = { font: 'sansBold', size: settings.modificationFontSize, baseline } as const;
  return { zigzag, at: toPage(place, [x, connector ? y + step * length : y]), style, angle: place.placement.angle };
}

/**
 * A modification's text, and its connector to the base. A selected one only has its text drawn again, in pink: the
 * Dart version gives it a wide pink outline, which covers the letters.
 */
function drawModification(d: D, m: ModificationAt, settings: ViewSettings, selected: boolean) {
  const { zigzag, at, style, angle } = modificationText(m, settings), str = m.modification.displayText;
  if (!selected) for (const [a, b] of zigzag) d.items('modificationConnectors').push(...a, ...b);
  if (selected) d.add('selectedModificationTexts', HOT_PINK, (out) => text(out, str, ...at, style, { angle }));
  else text(d.items('modificationTexts'), str, ...at, style, { angle });
}

// ---- Warning stars

/** A green star where an insertion or deletion has no partner in the other direction, as the Dart version does. */
/** With `only`, these three draw only the stars at those domains. */
export function drawUnpairedInsertionsDeletions(d: D, { design, places, settings }: MainScene, only?: ReadonlySet<Domain>) {
  if (!settings.showUnpairedInsertionDeletions) return;
  const drawn = new Set<string>();
  for (const [helix, inHelix] of domainsByHelix(design)) {
    const place = places.get(helix);
    if (!place) continue;
    for (const { domain } of inHelix) for (const { domain: other } of inHelix) {
      if (only && !only.has(domain)) continue;
      if (other.forward === domain.forward || other.end <= domain.start || domain.end <= other.start) continue;
      const insertion = (d: Domain, offset: number) => d.insertions.find((i) => i.offset === offset)?.length;
      const offsets = new Set([...domain.deletions, ...other.deletions, ...domain.insertions.map((i) => i.offset), ...other.insertions.map((i) => i.offset)]);
      for (const offset of [...offsets].sort((a, b) => a - b)) {
        if (offset < Math.max(domain.start, other.start) || offset >= Math.min(domain.end, other.end)) continue;
        const deleted = domain.deletions.includes(offset);
        let towardForward: boolean;
        // as the Dart version: an insertion is compared even where the other domain has a deletion
        if (deleted && !other.deletions.includes(offset)) towardForward = domain.forward;
        else if (insertion(domain, offset) !== insertion(other, offset)) towardForward = other.forward;
        else continue;
        const base = place.sizes.base, pos = baseCenter(place.y, base, offset, domain.forward), key = `${helix} ${offset} ${domain.forward}`;
        if (drawn.has(key)) continue;
        drawn.add(key);
        const shift = insertion(domain, offset) !== undefined ? 2 * base * (towardForward ? 1 : -1) : 0;
        star(d, place, [pos[0], pos[1] + shift], domain.forward, base, GREEN);
      }
    }
  }
}

/** How far a star reaches from its middle, in bases. */
const STAR_RADIUS = 0.65;

function star(d: D, place: HelixPlace, [x, y]: Point, forward: boolean, base: number, color: RGB) {
  const inner = 0.4 * base, outer = STAR_RADIUS * base, sign = forward ? 1 : -1, cx = x, cy = y - sign * base;
  const ring: Point[] = [];
  for (let i = 0; i < 12; i++) {
    const a = i * Math.PI / 6, b = a + Math.PI / 12;
    // turned by 180 degrees about the base for a reverse domain
    ring.push([cx + sign * inner * Math.cos(a), cy + sign * inner * Math.sin(a)], [cx + sign * outer * Math.cos(b), cy + sign * outer * Math.sin(b)]);
  }
  d.add('stars', color, (out) => {
    for (let i = 0; i < ring.length; i++) out.push(...toPage(place, [cx, cy]), ...toPage(place, ring[i]!), ...toPage(place, ring[(i + 1) % ring.length]!));
  });
}

/** A red star above each base whose DNA doesn't pair with the base across from it. */
export function drawMismatches(d: D, { design, places, settings }: MainScene, only?: ReadonlySet<Domain>) {
  if (!settings.showMismatches) return;
  const drawn = new Set<string>();
  for (const [domain, offsets] of dnaMismatches(design)) {
    const place = places.get(domain.helix);
    if (!place || (only && !only.has(domain))) continue;
    for (const offset of offsets) {
      // One star for an insertion, even with more than one mismatched base. The Dart version's key is the position in the
      // group, so it also drops the star of a helix in another group at the same height.
      const key = `${domain.helix} ${offset} ${domain.forward}`;
      if (drawn.has(key)) continue;
      drawn.add(key);
      star(d, place, baseCenter(place.y, place.sizes.base, offset, domain.forward), domain.forward, place.sizes.base, RED);
    }
  }
}

/** A magenta star, by a domain whose name doesn't match that of `other`, across from it: its middle and radius, on the page. */
export interface NameStar { readonly domain: Domain; readonly other: Domain; readonly place: HelixPlace; readonly base: Point; readonly middle: Point; readonly r: number }

/** The stars where domain names don't match: on both domains, in the middle of where they overlap. */
export function domainNameStars({ design, places, settings }: MainScene): NameStar[] {
  if (!settings.showDomainNameMismatches) return [];
  const stars: NameStar[] = [];
  for (const [helix, mismatches] of domainNameMismatches(design)) {
    const place = places.get(helix);
    if (!place) continue;
    for (const [f, r] of mismatches) {
      const mid = Math.trunc((Math.max(f.start, r.start) + Math.min(f.end, r.end)) / 2); // as Dart's ~/
      for (const [domain, other] of [[f, r], [r, f]] as const) {
        const size = place.sizes.base, base = baseCenter(place.y, size, mid, domain.forward);
        stars.push({ domain, other, place, base, middle: toPage(place, [base[0], base[1] + (domain.forward ? -size : size)]), r: STAR_RADIUS * size });
      }
    }
  }
  return stars;
}

export function drawDomainNameMismatches(d: D, scene: MainScene, only?: ReadonlySet<Domain>) {
  for (const { domain, place, base } of domainNameStars(scene)) if (!only || only.has(domain)) star(d, place, base, domain.forward, place.sizes.base, MAGENTA);
}

// ---- Base pairs

/** A line across the helix at each base pair, or grey rectangles joining base pairs next to each other. */
/** With `only`, just the pairs it accepts. */
export function drawBasePairs(d: D, { design, places, settings }: MainScene, only?: (helix: number, offset: number) => boolean) {
  if (settings.basePairDisplay === 'none') return;
  for (const [helix, offsets] of basePairs(design, settings.showBasePairsWithMismatches)) {
    const place = places.get(helix);
    if (!place) continue;
    const base = place.sizes.base, angle = place.placement.angle;
    let last: { offset: number; f: Point } | undefined;
    for (const offset of offsets) {
      if (only && !only(helix, offset)) continue;
      const f = baseCenter(place.y, base, offset, true), r = baseCenter(place.y, base, offset, false);
      if (settings.basePairDisplay === 'rectangle' && last && offset - last.offset === 1) {
        // from just left of the base before to just right of this one, as the Dart version
        const left = last.f[0] - 0.5, right = r[0] + 0.3;
        d.items('basePairRects').push(...toPage(place, [(left + right) / 2, (f[1] + r[1]) / 2]), right - left, r[1] - f[1], angle, 0);
      } else {
        d.items('basePairLines').push(...toPage(place, f), ...toPage(place, r));
      }
      last = { offset, f };
    }
  }
}

// ---- Names, labels and lengths

/** The names and labels of strands, domains, loopouts and extensions that the settings show. */
export function drawNames(d: D, scene: MainScene, strands: readonly Strand[]) {
  const { showStrandNames, showStrandLabels, showDomainNames, showDomainLabels } = scene.settings;
  if (!showStrandNames && !showStrandLabels && !showDomainNames && !showDomainLabels) return;
  for (const strand of strands) {
    try { drawStrandNames(d, scene, strand); } catch (error) { reportDrawingError(error, 'Could not draw names:', strand); }
  }
}

/** A text placed as `text` places it. */
export interface PlacedText {
  readonly str: string;
  readonly at: Point;
  readonly style: TextStyle;
  readonly angle: number;
  readonly dy: number;
  /** The domain it is drawn by: for that of a strand, the first one. */
  readonly domain: Domain;
}

/** The names and labels of a strand and its domains, which are drawn by their domains. */
export function domainTexts(scene: MainScene, strand: Strand): PlacedText[] {
  const { design, places, settings: s } = scene, base = designBase(design), result: PlacedText[] = [];
  // rows of other text between the domain and this text, as the Dart version counts them, whether or not there is any
  const rows = (...shown: boolean[]) => shown.filter(Boolean).length;
  /** Above the middle of a forward domain, or below a reverse one. */
  const onDomain = (domain: Domain, str: string, size: number, row: number) => {
    const place = places.get(domain.helix);
    if (!place) return;
    const start = baseCenter(place.y, base, domain.start, domain.forward), end = baseCenter(place.y, base, domain.end - 1, domain.forward);
    const dy = (0.7 + row) * base;
    result.push({
      str, at: toPage(place, [(start[0] + end[0]) / 2, start[1]]),
      style: { font: 'sans', size, baseline: domain.forward ? 'alphabetic' : 'hanging' },
      angle: place.placement.angle, dy: domain.forward ? -dy : dy, domain,
    });
  };
  const first = strand.substrands.find((ss): ss is Domain => ss.type === 'domain');
  if (first && s.showStrandNames && strand.name !== undefined) {
    onDomain(first, strand.name, s.strandNameFontSize, rows(s.showDna, s.showDomainNames, s.showDomainLabels));
  }
  if (first && s.showStrandLabels && strand.label !== undefined) {
    onDomain(first, strand.label, s.strandLabelFontSize, rows(s.showDna, s.showStrandNames, s.showDomainNames, s.showDomainLabels));
  }
  for (const substrand of strand.substrands) {
    if (substrand.type !== 'domain') continue;
    if (s.showDomainNames && substrand.name !== undefined) onDomain(substrand, substrand.name, s.domainNameFontSize, rows(s.showDna));
    if (s.showDomainLabels && substrand.label !== undefined) onDomain(substrand, substrand.label, s.domainNameFontSize, rows(s.showDna, s.showDomainNames));
  }
  return result;
}

function drawStrandNames(d: D, scene: MainScene, strand: Strand) {
  const { design, settings: s } = scene, base = designBase(design);
  for (const { str, at, style, angle, dy } of domainTexts(scene, strand)) text(d.items('names'), str, ...at, style, { angle, dy });
  strand.substrands.forEach((substrand, i) => {
    if (substrand.type === 'domain') return;
    const named: [boolean, string | undefined, number][] = [
      [s.showDomainNames, substrand.name, s.showDna ? 1 : 0],
      [s.showDomainLabels, substrand.label, (s.showDna ? 1 : 0) + (s.showDomainNames ? 1 : 0)],
    ];
    for (const [show, str, row] of named) {
      if (!show || str === undefined) continue;
      const path = pathOf(scene, strand, i);
      // to the left of the path's direction, so above a path going right
      if (path) textOnPath(d.items('pathNames'), str, path, { font: 'sans', size: s.domainNameFontSize, baseline: 'ideographic' }, -0.1 * base - base * row);
    }
  });
}

/** The path of a loopout or extension, from its 5' to its 3' end, as text follows it. Undefined if a helix is not shown. */
function pathOf(scene: MainScene, strand: Strand, i: number): Polyline | undefined {
  const substrand = strand.substrands[i]!;
  if (substrand.type === 'loopout') {
    const curve = loopoutCurve(scene, strand.substrands[i - 1] as Domain, strand.substrands[i + 1] as Domain, substrand.numBases);
    return curve && new Polyline(samplePath([curve], 65));
  }
  const e = extensionEnds(scene, strand, i);
  if (!e) return undefined;
  const [from, to] = e.is5p ? [e.free, e.attached] : [e.attached, e.free];
  return new Polyline([...from, ...to]);
}

/** The number of bases of each loopout and extension, just to the right of its path. */
export function drawLengths(d: D, scene: MainScene, strands: readonly Strand[]) {
  if (!scene.settings.showLoopoutExtensionLengths) return;
  const base = designBase(scene.design);
  for (const strand of strands) {
    strand.substrands.forEach((substrand, i) => {
      if (substrand.type === 'domain') return;
      const path = pathOf(scene, strand, i);
      if (path) textOnPath(d.items('lengths'), String((substrand as Loopout | Extension).numBases), path, { font: 'mono', size: 9, baseline: 'hanging' }, 0.1 * base);
    });
  }
}

// ---- Slice bar

/**
 * Where the slice bar of a group is drawn, in the group's coordinates, and the place of one of its helices for turning
 * it onto the page. Undefined if it is not shown, or no helix of the group is.
 */
export function sliceBarRect({ design, places, settings }: MainScene, groupName: string) {
  if (!settings.showSliceBar) return undefined;
  const offset = sliceBarOffset(design, groupName, settings.sliceBarOffset);
  const shown = [...places.values()].filter((p) => p.helix.group === groupName);
  if (offset === undefined || shown.length === 0) return undefined;
  // the Dart version measures it with the design's geometry
  const { base, helixRadius } = sizesOf(design.geometry);
  const minY = Math.min(...shown.map((p) => p.y)), maxY = Math.max(...shown.map((p) => p.y));
  return { place: shown[0]!, offset, base, left: offset * base, top: minY - helixRadius + base, width: base, height: maxY - minY + 2 * helixRadius };
}

/** A bar across the helices of the group shown in the side view, at the offset whose backbone angles the side view shows. */
export function drawSliceBar(d: D, scene: MainScene, groupName: string) {
  const bar = sliceBarRect(scene, groupName);
  if (!bar) return;
  const { place, offset, left, top, width, height } = bar, angle = place.placement.angle;
  d.items('sliceBar').push(...toPage(place, [left + width / 2, top + height / 2]), width, height, angle, 0);
  const corners: Point[] = [[left, top], [left + width, top], [left + width, top + height], [left, top + height]];
  for (let k = 0; k < 4; k++) d.items('sliceBarEdges').push(...toPage(place, corners[k]!), ...toPage(place, corners[(k + 1) % 4]!));
  text(d.items('sliceBarOffset'), String(offset), ...toPage(place, [left + width / 2, top - 5]), { font: 'sans', size: 12 }, { angle });
}

// ---- Selection

/** The selected strands and parts of strands, drawn again over the others as the Dart version shows them, with a glow. */
export function drawSelection(d: D, scene: MainScene, selection: ReadonlyMap<string, Part>) {
  if (selection.size === 0) return;
  const look = selectedLook(scene.settings.retainStrandColorOnSelection);
  for (const [strand, parts] of findParts(scene.design, selection.values())) {
    try { drawSelectedParts(d, scene, strand, parts, look); } catch (error) { reportDrawingError(error, 'Could not draw a selection:', strand); }
  }
}

/** What is drawn for these parts of a strand. */
interface Drawn extends Which {
  readonly ends: readonly EndAt[];
  readonly modification: (kind: Part['kind'], baseIdx?: number) => boolean;
}

function drawnFor(strand: Strand, parts: readonly PartOfStrand[]): Drawn {
  if (parts.some(({ part }) => part.kind === 'strand')) {
    return { ...ALL, ends: strand.circular ? [] : visibleEnds(strand), modification: () => true };
  }
  const substrands = new Set<number>(), crossovers = new Set<number>(), bases = new Set<string>(), ends: EndAt[] = [];
  const modifications = new Set<string>();
  for (const { part, substrandIdx: i } of parts) {
    switch (part.kind) {
      case 'domain': case 'loopout': case 'extension5p': case 'extension3p': substrands.add(i); break;
      case 'crossover': crossovers.add(i); break;
      case 'insertion': case 'deletion': bases.add(`${part.kind} ${i} ${part.offset}`); break;
      case 'strandEnd5p': case 'domainEnd5p': ends.push({ i, is5p: true }); break;
      case 'strandEnd3p': case 'domainEnd3p': ends.push({ i, is5p: false }); break;
      default: modifications.add(`${part.kind} ${part.baseIdx ?? ''}`);
    }
  }
  return {
    substrand: (i) => substrands.has(i), crossover: (i) => crossovers.has(i),
    insertion: (i, offset) => bases.has(`insertion ${i} ${offset}`), deletion: (i, offset) => bases.has(`deletion ${i} ${offset}`),
    // the Dart version draws no ends of a circular strand, selected or not
    ends: strand.circular ? [] : ends,
    modification: (kind, baseIdx) => modifications.has(`${kind} ${baseIdx ?? ''}`),
  };
}

function drawSelectedParts(d: D, scene: MainScene, strand: Strand, parts: readonly PartOfStrand[], look: Look) {
  const drawn = drawnFor(strand, parts);
  drawGlow(d, scene, strand, drawn, look.color);
  drawStrand(d, scene, strand, look, drawn);
  drawEnds(d, scene, strand, drawn.ends, look);
  if (scene.settings.showModifications && look.color) drawStrandModifications(d, scene, strand, drawn.modification);
}

/** What a click would select: it glows, as in the Dart version, and an end also gets a black outline. */
export function drawHovered(d: D, scene: MainScene, hovered: Part, selection: ReadonlyMap<string, Part> = new Map()) {
  for (const [strand, parts] of findParts(scene.design, [hovered])) {
    const drawn = drawnFor(strand, parts);
    // what is selected stays pink
    const isSelected = selection.has(partKey(hovered)) || selection.has(partKey(partsOf(strand, 'strand')[0]!.part));
    const color = isSelected && !scene.settings.retainStrandColorOnSelection ? HOT_PINK : undefined;
    drawGlow(d, scene, strand, drawn, color);
    if (hovered.kind !== 'strand') drawEnds(d, scene, strand, drawn.ends, { ...HOVERED_ENDS, color });
  }
}

/** A blurred copy of parts of a strand, in `color` or their own, as wide lines along the edges of its shapes. */
function drawGlow(d: D, scene: MainScene, strand: Strand, drawn: Drawn, color?: RGB) {
  drawStrand(d, scene, strand, glowLook(color), drawn);
  const half = MAIN_LAYERS.glowEdges.width / 2;
  const line = (c: RGB, a: Point, b: Point) => d.add('glowEdges', c, (out) => out.push(...a, ...b));
  for (const end of drawn.ends) {
    const shape = endShape(scene, strand, end);
    if (!shape) continue;
    const { place, at: [x, y], rotation, substrand, triangle } = shape, r = END_SIZE / 2 - half;
    const cos = Math.cos(rotation), sin = Math.sin(rotation);
    const corners = end.is5p
      ? ([[-r, -r], [r, -r], [r, r], [-r, r]] as const).map(([u, v]) => toPage(place, [x + u * cos - v * sin, y + u * sin + v * cos]))
      : grown(triangle, -half);
    corners.forEach((corner, k) => line(color ?? colorOf(substrand, strand), corner, corners[(k + 1) % corners.length]!));
  }
  if (!scene.settings.showModifications) return;
  for (const m of modificationsOf(scene, strand)) {
    if (!drawn.modification(m.kind, m.baseIdx)) continue;
    // around the middle of the text
    const { at, style, angle } = modificationText(m, scene.settings), b = textBox(m.modification.displayText, ...at, style, { angle });
    const dx = b.halfWidth * Math.cos(b.angle), dy = b.halfWidth * Math.sin(b.angle);
    line(color ?? BLACK, [b.x - dx, b.y - dy], [b.x + dx, b.y + dy]);
  }
}

// ---- Dragging

/** What a drag would do, drawn over everything else. Strands, or pieces of them, in their new places. */
export interface Preview {
  /** Moved strands: their lines, crossovers, loopouts and extensions, and their ends, in the color of the strand. */
  readonly strands?: readonly Strand[];
  /** Moved domains: lines from their 5' to their 3' base, in their color. */
  readonly domains?: readonly { readonly domain: Domain; readonly strand: Strand }[];
  /** Moved ends of domains, of `strand`, which can be a piece of a strand. */
  readonly ends?: readonly { readonly strand: Strand; readonly end: EndAt }[];
  /** Extensions with moved free ends: faint lines to those ends, and the ends. */
  readonly extensions?: readonly { readonly strand: Strand; readonly i: number }[];
  /** Faint lines on the page, as of a crossover being drawn. */
  readonly lines?: readonly { readonly from: Point; readonly to: Point; readonly color: RGB }[];
  /** Faint curves on the page, as of a crossover that a click would add. */
  readonly curves?: readonly { readonly curve: Cubic; readonly color: RGB }[];
  /** The helices of a moved group, at their new places, without the numbers at their ticks, as in the Dart version. */
  readonly helices?: { readonly places: MainScene['places']; readonly selected: ReadonlySet<number> };
  /** If not, it is gray, as in the Dart version, and dropping it there does nothing. */
  readonly allowed: boolean;
}

const LIGHT_GRAY: RGB = [211, 211, 211];
const NOTHING_BUT_LINES: Which = { substrand: () => true, crossover: () => true, insertion: () => false, deletion: () => false };

export function drawPreview(
  d: D, scene: MainScene, { strands = [], domains = [], ends = [], extensions = [], lines = [], curves = [], helices, allowed }: Preview,
) {
  const base = designBase(scene.design), gray = allowed ? undefined : LIGHT_GRAY;
  for (const strand of strands) {
    // one color for the whole strand, as the Dart version draws it as one path
    const look = movingLook(gray ?? rgb(strand.color));
    drawStrand(d, scene, strand, look, NOTHING_BUT_LINES);
    if (!strand.circular) drawEnds(d, scene, strand, visibleEnds(strand), look);
  }
  for (const { domain, strand } of domains) {
    const place = scene.places.get(domain.helix);
    if (place) d.add('movingLines', gray ?? colorOf(domain, strand), (out) => out.push(...domainLine(place, base, domain, false).flat()));
  }
  for (const { strand, end } of ends) drawEnds(d, scene, strand, [end], movingLook(gray));
  for (const { strand, i } of extensions) {
    const e = extensionEnds(scene, strand, i);
    if (!e) continue;
    d.add('faintLines', rgb(strand.color), (out) => out.push(...e.attached, ...e.free));
    drawEnds(d, scene, strand, [{ i, is5p: i === 0 }], movingLook(gray));
  }
  for (const { from, to, color } of lines) d.add('faintLines', color, (out) => out.push(...from, ...to));
  for (const { curve, color } of curves) d.add('faintCurves', color, (out) => pushCubic(out, curve));
  if (helices) {
    const settings = { ...scene.settings, showHelices: true, displayMajorTickOffsets: false, displayMajorTickWidths: false };
    drawHelices(d, { ...scene, places: helices.places, settings }, helices.selected, MOVING_HELIX_LAYERS);
  }
}
