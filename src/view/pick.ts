// What is drawn under a point of the main view, and what lies in a box, from the same geometry that drawMain.ts draws.

import { sample, type Cubic } from '../geometry/curves.ts';
import { baseCenter, type HelixPlace, type Point } from '../geometry/layout.ts';
import { polygonContains, polygonContainsLine, polygonMeetsLine } from '../geometry/polygon.ts';
import type { Domain, Strand } from '../state/design.ts';
import { modeOf, partsOf, type Part, type SelectMode } from '../state/parts.ts';
import type { Address } from '../state/queries.ts';
import {
  crossoverCurve, crossovers, domainLine, domainTexts, END_SIZE, endShape, extensionEnds, insertionLoop, loopoutCurve,
  modificationsOf, modificationText, type MainScene,
} from './drawMain.ts';
import type { Box } from './canvas.svelte.ts';
import { textBox } from './text.ts';

/** Something drawn for a strand. */
interface Element {
  /** Its layer: those with a higher one are drawn on top. */
  readonly layer: number;
  /** The kinds of parts it is, of the substrand at `substrandIdx`, or of any for modifications. */
  readonly modes: readonly SelectMode[];
  readonly substrandIdx?: number;
  readonly match?: (part: Part) => boolean;
  /** Kinds of parts it also is for a click or a press, after those of `modes`, but not for a selection box. */
  readonly clickModes?: readonly SelectMode[];
  /** How far a point is from it, 0 inside. */
  readonly distance: (p: Point) => number;
  /** The points along its lines and curves and around its shapes, on the page. A shape ends with its first point again. */
  readonly outline: () => readonly (readonly Point[])[];
  /** For finding the base of its helix under a point, if it is drawn by a domain. */
  readonly domain?: { readonly place: HelixPlace; readonly domain: Domain };
}

const LAYERS = { domain: 0, extension: 0.5, loopout: 1, crossover: 2, domainOverCrossovers: 2.5, end5p: 3, end3p: 4, insertion: 5, deletion: 6, modification: 7, name: 8 };

/** Something under a point: the parts that it is, the most specific first and the strand last. */
export interface Hit {
  readonly strand: Strand;
  readonly parts: readonly Part[];
  /** For the line, an end, or a name of a domain: the domain, and the base under the point, which for a name can be past its ends. */
  readonly domain?: Domain;
  readonly offset?: number;
}

/** How far from the outlines of a strand it can be clicked, at most: the squares behind insertions and deletions. */
const CLICKABLE = 30;

type Known = Map<Strand, { readonly elements: readonly Element[]; readonly bounds: Box }>;
/** The elements of the strands picked from so far, by the places of the helices. Finding them again at each move would be slow. */
const knownByPlaces = new WeakMap<MainScene['places'], { readonly settings: string; readonly known: Known }>();
function knownElements({ places, settings }: MainScene): Known {
  // the settings can change without a new scene
  const now = Object.values(settings).join();
  let entry = knownByPlaces.get(places);
  if (entry?.settings !== now) knownByPlaces.set(places, entry = { settings: now, known: new Map() });
  return entry.known;
}

/**
 * Everything drawn under `p` (on the page), the top first, and then what is within `slop` of it, the nearest first. The
 * slop makes small things easier to hit when zoomed out. It can then reach both rows of a helix, so what is exactly under
 * the point comes before anything near it.
 */
export function pick(scene: MainScene, strands: readonly Strand[], p: Point, slop: number): Hit[] {
  const found: { hit: Hit; distance: number; layer: number; order: number }[] = [];
  const known = knownElements(scene);
  strands.forEach((strand, order) => {
    let entry = known.get(strand);
    if (!entry) {
      const elements = elementsOf(scene, strand);
      known.set(strand, entry = { elements, bounds: boundsOf(elements.flatMap((e) => e.outline().flat())) });
    }
    const { elements, bounds: b } = entry, reach = slop + CLICKABLE;
    if (p[0] < b.left - reach || p[0] > b.right + reach || p[1] < b.top - reach || p[1] > b.bottom + reach) return;
    for (const element of elements) {
      const distance = element.distance(p);
      if (distance > slop) continue;
      const hit: Hit = { strand, parts: partsOfElement(strand, element, true) };
      const d = element.domain;
      found.push({ hit: d ? { ...hit, domain: d.domain, offset: offsetAt(d.place, p) } : hit, distance, layer: element.layer, order });
    }
  });
  found.sort((a, b) => a.distance - b.distance || b.layer - a.layer || b.order - a.order);
  return found.map(({ hit }) => hit);
}

/**
 * The parts that lie in `box` (on the page), as the Dart version's selection box finds them: entirely inside it, or
 * with `intersect`, touching it. A strand lies in it if all that is drawn for it does, with its names and labels. Only
 * parts in `modes`.
 */
export function partsInBox(scene: MainScene, strands: readonly Strand[], box: Box, modes: ReadonlySet<SelectMode>, intersect: boolean): Part[] {
  const result: Part[] = [];
  const inBox = (b: Box): boolean => intersect
    ? !(box.left > b.right || b.left > box.right || box.top > b.bottom || b.top > box.bottom)
    : b.left >= box.left && b.right <= box.right && b.top >= box.top && b.bottom <= box.bottom;
  for (const strand of strands) {
    const elements = elementsOf(scene, strand);
    if (elements.length === 0) continue;
    const boxes = elements.map((e) => boundsOf(e.outline().flat()));
    if (modes.has('strand') && inBox(boxes.reduce(union))) result.push(partsOf(strand, 'strand')[0]!.part);
    elements.forEach((element, i) => {
      if (!element.modes.some((m) => modes.has(m)) || !inBox(boxes[i]!)) return;
      for (const part of partsOfElement(strand, element)) if (part.kind !== 'strand' && modes.has(modeOf(part.kind))) result.push(part);
    });
  }
  return result;
}

/**
 * The parts that lie in a polygon drawn with the rope: the lines and shapes drawn for them are entirely inside it, or with
 * `intersect`, partly. A strand lies in it if all that is drawn for it does, with its names and labels, or with
 * `intersect`, any of that. Only parts in `modes`.
 */
export function partsInRope(
  scene: MainScene, strands: readonly Strand[], corners: readonly Point[], modes: ReadonlySet<SelectMode>, intersect: boolean,
): Part[] {
  const result: Part[] = [];
  const inRope = (element: Element): boolean => intersect
    // or the rope is all inside a shape
    ? element.outline().some((path) => polygonMeetsLine(corners, path) || (isClosed(path) && polygonContains(path, corners[0]!)))
    : element.outline().every((path) => polygonContainsLine(corners, path));
  for (const strand of strands) {
    const elements = elementsOf(scene, strand);
    if (elements.length === 0) continue;
    if (modes.has('strand') && (intersect ? elements.some(inRope) : elements.every(inRope))) result.push(partsOf(strand, 'strand')[0]!.part);
    for (const element of elements) {
      if (!element.modes.some((m) => modes.has(m)) || !inRope(element)) continue;
      for (const part of partsOfElement(strand, element)) if (part.kind !== 'strand' && modes.has(modeOf(part.kind))) result.push(part);
    }
  }
  return result;
}

/** The base of a helix under a point on the page: its offset, rounded down as the Dart version does. */
export function offsetAt(place: HelixPlace, [x, y]: Point): number {
  return Math.floor(place.placement.unapply(x, y)[0] / place.sizes.base);
}

/**
 * The base nearest to a point on the page, on one of `places`, as `find_closest_address` in the Dart version: on the
 * helix nearest to the point, the offset across from it, in the top row (forward) or the bottom row. The offset is kept
 * within the helix, unless `beyondEnds`.
 */
export function closestAddress(places: Iterable<HelixPlace>, p: Point, beyondEnds = false): Address | undefined {
  let best: { place: HelixPlace; x: number; y: number; distance: number } | undefined;
  for (const place of places) {
    const [x, y] = place.placement.unapply(...p), { minOffset, maxOffset } = place.helix, { base } = place.sizes;
    const dx = Math.max(minOffset * base - x, 0, x - maxOffset * base), dy = Math.max(place.y - y, 0, y - (place.y + 2 * base));
    const distance = Math.hypot(dx, dy);
    if (!best || distance < best.distance) best = { place, x, y, distance };
  }
  if (!best) return undefined;
  const { place: { helix, y: top, sizes: { base } }, x, y } = best, offset = Math.floor(x / base);
  return {
    helix: helix.idx, forward: y - top < base,
    offset: beyondEnds ? offset : Math.min(helix.maxOffset - 1, Math.max(helix.minOffset, offset)),
  };
}

/** The base of a helix that a point on the page is on, inside the helix's rectangle; undefined if it is between helices. */
export function addressUnder(places: Iterable<HelixPlace>, p: Point): Address | undefined {
  for (const place of places) {
    const [x, y] = place.placement.unapply(...p), { helix, sizes: { base } } = place;
    if (x >= helix.minOffset * base && x < helix.maxOffset * base && y >= place.y && y < place.y + 2 * base) {
      return { helix: helix.idx, offset: Math.floor(x / base), forward: y - place.y < base };
    }
  }
  return undefined;
}

/** How far a point is from the line of a curve. */
export const curveDistance = (curve: Cubic, p: Point): number => polylineDistance(p, curvePoints([curve]));

const closed = (corners: readonly Point[]): readonly Point[] => [...corners, corners[0]!];
const isClosed = (path: readonly Point[]): boolean => path.length > 2 && path[0] === path.at(-1);

function partsOfElement(strand: Strand, { modes, clickModes = [], substrandIdx, match }: Element, click = false): Part[] {
  const parts = [...modes, ...click ? clickModes : []].flatMap((mode) => partsOf(strand, mode))
    .filter((p) => (substrandIdx === undefined || p.substrandIdx === substrandIdx) && (!match || match(p.part)))
    .map((p) => p.part);
  return [...parts, partsOf(strand, 'strand')[0]!.part];
}

/** What is drawn for a strand on the shown helices, as drawMain.ts draws it. */
function elementsOf(scene: MainScene, strand: Strand): Element[] {
  const { places, settings } = scene, ss = strand.substrands, last = ss.length - 1;
  const elements: Element[] = [];
  if (ss.length === 0) return elements;
  const halfWidth = settings.strokeWidth / 2;
  const stroke = (points: readonly Point[], width = halfWidth) => ({
    distance: (p: Point) => Math.max(0, polylineDistance(p, points) - width),
    outline: () => [points],
  });
  ss.forEach((substrand, i) => {
    if (substrand.type === 'domain') {
      const place = places.get(substrand.helix);
      if (!place) return;
      const layer = settings.drawDomainLinesOverCrossovers ? LAYERS.domainOverCrossovers : LAYERS.domain;
      elements.push({ layer, modes: ['domain'], substrandIdx: i, ...stroke(domainLine(place, substrand, i === last && !strand.circular)), domain: { place, domain: substrand } });
      const { base } = place.sizes;
      for (const { offset } of substrand.insertions) {
        const loop = curvePoints(insertionLoop(place, substrand, offset, settings.displayReverseDnaRightSideUp));
        const [cx, cy] = baseCenter(place.y, base, offset, substrand.forward);
        // the Dart version also catches clicks on a square over the base, and on a box behind the number of bases
        const square = rectangle(place, cx, cy, base, base);
        const behind = rectangle(place, cx, cy + (substrand.forward ? -1.25 : 1.25) * base, base, 1.5 * base);
        elements.push({
          layer: LAYERS.insertion, modes: ['insertion'], substrandIdx: i, match: (part) => part.offset === offset,
          distance: (p) => Math.min(Math.max(0, polylineDistance(p, loop) - halfWidth), polygonDistance(p, square), polygonDistance(p, behind)),
          outline: () => [loop],
        });
      }
      for (const offset of substrand.deletions) {
        const [cx, cy] = baseCenter(place.y, base, offset, substrand.forward), square = rectangle(place, cx, cy, base, base);
        const r = 0.4 * base, cross = rectangle(place, cx, cy, 2 * r, 2 * r);
        elements.push({
          layer: LAYERS.deletion, modes: ['deletion'], substrandIdx: i, match: (part) => part.offset === offset,
          distance: (p) => polygonDistance(p, square), outline: () => [closed(cross)],
        });
      }
    } else if (substrand.type === 'loopout') {
      const curve = loopoutCurve(scene, ss[i - 1] as Domain, ss[i + 1] as Domain, substrand.numBases);
      if (curve) elements.push({ layer: LAYERS.loopout, modes: ['loopout'], substrandIdx: i, ...stroke(curvePoints([curve])) });
    } else {
      const ends = extensionEnds(scene, strand, i);
      if (ends) elements.push({ layer: LAYERS.extension, modes: ['extension'], substrandIdx: i, ...stroke([ends.attached, ends.free]) });
    }
  });
  for (const [prev, next, i] of crossovers(strand)) {
    const curve = crossoverCurve(scene, prev, next);
    if (curve) elements.push({ layer: LAYERS.crossover, modes: ['crossover'], substrandIdx: i, ...stroke(curvePoints([curve])) });
  }
  // The Dart version draws no ends for a circular strand. It draws the ends of each domain, but hides those that are not
  // the strand's until they are selected; they can still be clicked.
  if (!strand.circular) {
    ss.forEach((substrand, i) => {
      if (substrand.type === 'loopout') return;
      for (const is5p of [true, false]) {
        // the end of an extension that is drawn is its free end
        if (substrand.type === 'extension' && is5p !== (i === 0)) continue;
        const shape = endShape(scene, strand, { i, is5p });
        if (!shape) continue;
        const { place, at: [x, y], rotation, triangle } = shape;
        const corners = is5p ? turnedSquare(place, x, y, END_SIZE, rotation) : triangle;
        // The end of a domain covers the end of its line, which is shorter at the 3' end, so a click there in the domain
        // mode is on the domain.
        const onDomain = substrand.type === 'domain' ? { clickModes: ['domain'] as const, domain: { place, domain: substrand } } : {};
        elements.push({
          layer: is5p ? LAYERS.end5p : LAYERS.end3p, modes: is5p ? ['strandEnd5p', 'domainEnd5p'] : ['strandEnd3p', 'domainEnd3p'],
          substrandIdx: i, distance: (p) => polygonDistance(p, corners), outline: () => [closed(corners)], ...onDomain,
        });
      }
    });
  }
  // In the Dart version, the names and labels by domains are part of the strand, but not of its parts. Those of loopouts
  // and extensions can't be clicked.
  for (const t of domainTexts(scene, strand)) {
    const corners = boxCorners(textBox(t.str, ...t.at, t.style, { angle: t.angle, dy: t.dy }));
    elements.push({
      layer: LAYERS.name, modes: [], distance: (p) => polygonDistance(p, corners), outline: () => [closed(corners)],
      domain: { place: places.get(t.domain.helix)!, domain: t.domain },
    });
  }
  if (settings.showModifications) {
    for (const m of modificationsOf(scene, strand)) {
      const { zigzag, at, style, angle } = modificationText(m, settings);
      const corners = boxCorners(textBox(m.modification.displayText, ...at, style, { angle }));
      elements.push({
        layer: LAYERS.modification, modes: ['modification'],
        match: (part) => part.kind === m.kind && part.baseIdx === m.baseIdx,
        distance: (p) => Math.min(polygonDistance(p, corners), ...zigzag.map(([a, c]) => Math.max(0, segmentDistance(p, a, c) - 0.5))),
        outline: () => [closed(corners), ...(zigzag.length > 0 ? [zigzag.flat()] : [])],
      });
    }
  }
  return elements;
}

function boxCorners(b: ReturnType<typeof textBox>): Point[] {
  const cos = Math.cos(b.angle), sin = Math.sin(b.angle), w = b.halfWidth, h = b.halfHeight;
  return [[-w, -h], [w, -h], [w, h], [-w, h]].map(([u, v]): Point => [b.x + u! * cos - v! * sin, b.y + u! * sin + v! * cos]);
}

/** The corners of a rectangle of a group, around (x, y), on the page. */
function rectangle(place: HelixPlace, x: number, y: number, width: number, height: number): Point[] {
  return turnedSquare(place, x, y, width, 0, height);
}

function turnedSquare(place: HelixPlace, x: number, y: number, width: number, rotation: number, height = width): Point[] {
  const cos = Math.cos(rotation), sin = Math.sin(rotation), w = width / 2, h = height / 2;
  return [[-w, -h], [w, -h], [w, h], [-w, h]].map(([u, v]) => place.placement.apply(x + u! * cos - v! * sin, y + u! * sin + v! * cos));
}

function curvePoints(curves: readonly Cubic[]): Point[] {
  const out: number[] = [];
  for (const curve of curves) sample(out, curve, 17);
  const points: Point[] = [];
  for (let k = 0; k + 1 < out.length; k += 2) points.push([out[k]!, out[k + 1]!]);
  return points;
}

function segmentDistance([px, py]: Point, [ax, ay]: Point, [bx, by]: Point): number {
  const dx = bx - ax, dy = by - ay, length2 = dx * dx + dy * dy;
  const t = length2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / length2));
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}

function polylineDistance(p: Point, points: readonly Point[]): number {
  if (points.length === 1) return Math.hypot(p[0] - points[0]![0], p[1] - points[0]![1]);
  let d = Infinity;
  for (let k = 0; k + 1 < points.length; k++) d = Math.min(d, segmentDistance(p, points[k]!, points[k + 1]!));
  return d;
}

/** 0 inside a convex polygon, else the distance to its edge. */
function polygonDistance(p: Point, corners: readonly Point[]): number {
  let inside = true, sign = 0;
  for (let k = 0; k < corners.length; k++) {
    const [ax, ay] = corners[k]!, [bx, by] = corners[(k + 1) % corners.length]!;
    const cross = Math.sign((bx - ax) * (p[1] - ay) - (by - ay) * (p[0] - ax));
    if (cross !== 0) {
      if (sign !== 0 && cross !== sign) inside = false;
      sign = cross;
    }
  }
  // a polygon without area, such as the box of an empty text, has nothing inside
  return inside && sign !== 0 && polygonArea(corners) > 0 ? 0 : polylineDistance(p, [...corners, corners[0]!]);
}

function polygonArea(corners: readonly Point[]): number {
  let twice = 0;
  for (let k = 0; k < corners.length; k++) {
    const [ax, ay] = corners[k]!, [bx, by] = corners[(k + 1) % corners.length]!;
    twice += ax * by - bx * ay;
  }
  return Math.abs(twice) / 2;
}

function boundsOf(points: readonly Point[]): Box {
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (const [x, y] of points) {
    left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y);
  }
  return { left, top, right, bottom };
}

const union = (a: Box, b: Box): Box =>
  ({ left: Math.min(a.left, b.left), top: Math.min(a.top, b.top), right: Math.max(a.right, b.right), bottom: Math.max(a.bottom, b.bottom) });

/** The helix whose circle (when shown) is under `p`, the top one first. */
export function pickHelixCircle(scene: MainScene, p: Point, slop: number): number | undefined {
  if (!scene.settings.showHelices || !scene.settings.showHelixCircles) return undefined;
  let found: number | undefined;
  for (const place of scene.places.values()) {
    const { base, helixDistance, helixRadius } = place.sizes;
    const [x, y] = place.placement.apply(-(2 * base + helixDistance / 2), place.y + base);
    if (Math.hypot(p[0] - x, p[1] - y) <= helixRadius + slop) found = place.helix.idx;
  }
  return found;
}
