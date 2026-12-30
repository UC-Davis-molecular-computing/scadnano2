// What the main view draws, following the Dart version's SVG. Positions are in its units (about 10 per base, y down).
// Each function appends items to a Drawing; see canvas.svelte.ts for when they run.

import { fromQuadratic, Polyline, pushCubic, samplePath, type Cubic } from '../geometry/curves.ts';
import { baseCenter, NM_TO_SVG, sizesOf, type HelixPlace, type Point, type Sizes } from '../geometry/layout.ts';
import type { Design, Domain, Extension, Modification, Strand, Substrand } from '../state/design.ts';
import { toPieces } from '../state/pieces.ts';
import { domainsByHelix, majorTicks, offset3p, offset5p, offsetOfDnaIndex } from '../state/queries.ts';
import type { Drawing } from './canvas.svelte.ts';
import { GREEN, rgb, STRAND_WIDTH, type MainLayer } from './style.ts';
import { text, textOnPath } from './text.ts';
import type { ViewSettings } from './settings.svelte.ts';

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
const toPage = (place: HelixPlace, [x, y]: Point): Point => place.placement.apply(x, y);

// ---- Helices

export function drawHelices(d: D, { design, places, settings }: MainScene) {
  // The Dart version labels the major ticks of the first helix of each group in its view order, and of no other helix
  // when that one is not shown.
  const firsts = new Set([...design.groups.values()].map((g) => g.helicesViewOrder.find((idx) => design.helices.has(idx))));
  for (const place of places.values()) {
    const { helix, group, sizes: { base, helixDistance, helixRadius }, y } = place, height = 2 * base;
    const line = (layer: MainLayer, x1: number, y1: number, x2: number, y2: number) =>
      d.items(layer).push(...toPage(place, [x1, y1]), ...toPage(place, [x2, y2]));
    const left = helix.minOffset * base, right = helix.maxOffset * base;
    for (const dy of [0, height / 2, height]) line('helixLines', left, y + dy, right, y + dy);
    const ticks = majorTicks(helix, group.grid), major = new Set(ticks);
    for (let offset = helix.minOffset; offset <= helix.maxOffset; offset++) {
      line(major.has(offset) ? 'helixMajorTicks' : 'helixLines', offset * base, y, offset * base, y + height);
    }
    const angle = place.placement.angle;
    if (settings.displayMajorTickOffsets && firsts.has(helix.idx)) {
      // 3 above the helix, and higher by the rows of text that the Dart version puts in between
      const above = 3 + (settings.showDna ? base : 0);
      for (const tick of ticks) {
        text(d.items('tickOffsets'), String(tick), ...toPage(place, [(tick + 0.5) * base, y - above]), { font: 'sans', size: 12 }, { angle });
      }
    }
    if (settings.showHelixCircles) {
      const center = toPage(place, [-(2 * base + helixDistance / 2), y + height / 2]);
      d.items('helixCircles').push(...center, 2 * helixRadius, 2 * helixRadius, angle, helixRadius);
      text(d.items('helixIdxs'), String(helix.idx), ...center, { font: 'helvetica', size: 32 * 4 / 3, baseline: 'central' }, { angle });
    }
  }
}

// ---- Strands

/** The base width that the Dart version uses for most parts of strands: that of the design, not of the group. */
const designBase = (design: Design): number => sizesOf(design.geometry).base;

const colorOf = (substrand: Substrand, strand: Strand) => rgb(substrand.color ?? strand.color);

export function drawStrands(d: D, scene: MainScene, strands: readonly Strand[]) {
  for (const strand of strands) {
    try { drawStrand(d, scene, strand); } catch (error) { console.error('Could not draw a strand:', error, strand); }
  }
}

function drawStrand(d: D, scene: MainScene, strand: Strand) {
  const { design, places } = scene, base = designBase(design), ss = strand.substrands, last = ss.length - 1;
  if (ss.length === 0) return;
  ss.forEach((substrand, i) => {
    if (substrand.type === 'domain') {
      const place = places.get(substrand.helix);
      if (!place) return;
      const start = baseCenter(place.y, base, offset5p(substrand), substrand.forward);
      const end = baseCenter(place.y, base, offset3p(substrand), substrand.forward);
      // so that the round end of the line doesn't stick out of the 3' end's triangle
      const shrunk: Point = i === last ? [end[0] - (substrand.forward ? base / 2 : -base / 2), end[1]] : end;
      d.add('domains', colorOf(substrand, strand), (out) => out.push(...toPage(place, start), ...toPage(place, shrunk)));
      for (const { offset } of substrand.insertions) drawInsertion(d, scene, place, substrand, offset, rgb(strand.color));
      for (const offset of substrand.deletions) drawDeletion(d, place, substrand, offset);
    } else if (substrand.type === 'loopout') {
      const prev = ss[i - 1] as Domain, next = ss[i + 1] as Domain;
      const curve = loopoutCurve(scene, prev, next, substrand.numBases);
      if (!curve) return;
      const color = colorOf(substrand, strand);
      d.add('loopouts', color, (out) => pushCubic(out, curve));
      // round ends, as the Dart version's stroke-linecap
      for (const [x, y] of [curve[0], curve[3]]) d.add('loopoutCaps', color, (out) => out.push(x, y, STRAND_WIDTH, STRAND_WIDTH, 0, STRAND_WIDTH / 2));
    } else {
      const ends = extensionEnds(scene, strand, i);
      if (ends) d.add('domains', colorOf(substrand, strand), (out) => out.push(...ends.attached, ...ends.free));
    }
  });
  for (const [prev, next] of crossovers(strand)) {
    const curve = crossoverCurve(scene, prev, next);
    if (curve) d.add('crossovers', rgb(strand.color), (out) => pushCubic(out, curve));
  }
  if (!strand.circular) drawEnds(d, scene, strand);
}

/** Pairs of domains joined by a crossover, including the one that closes a circular strand. */
function crossovers(strand: Strand): [Domain, Domain][] {
  const ss = strand.substrands, pairs: [Domain, Domain][] = [];
  for (let i = 0; i + 1 < ss.length; i++) {
    const a = ss[i]!, b = ss[i + 1]!;
    if (a.type === 'domain' && b.type === 'domain') pairs.push([a, b]);
  }
  const first = ss[0], last = ss.at(-1);
  if (strand.circular && first?.type === 'domain' && last?.type === 'domain') pairs.push([last, first]);
  return pairs;
}

/** On the page. Undefined if a helix is not shown. */
function crossoverCurve({ design, places }: MainScene, prev: Domain, next: Domain): Cubic | undefined {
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
function loopoutCurve({ design, places, settings }: MainScene, prev: Domain, next: Domain, n: number): Cubic | undefined {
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
function extensionEnds({ design, places }: MainScene, strand: Strand, i: number, base = designBase(design)) {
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

const END_SIZE = 9.5, END_CORNER = 1.5, TRIANGLE = 5.2;

/** The square at the 5' end and the triangle at the 3' end; the ends of a strand's other domains are not visible. */
function drawEnds(d: D, scene: MainScene, strand: Strand) {
  const { design, places } = scene, base = designBase(design), ss = strand.substrands;
  const ends: { place: HelixPlace; at: Point; forward: boolean; is5p: boolean; color: ReturnType<typeof rgb>; rotation: number }[] = [];
  for (const is5p of [true, false]) {
    const i = is5p ? 0 : ss.length - 1, substrand = ss[i]!;
    if (substrand.type === 'domain') {
      const place = places.get(substrand.helix);
      if (place) {
        const at = baseCenter(place.y, base, is5p ? offset5p(substrand) : offset3p(substrand), substrand.forward);
        ends.push({ place, at, forward: substrand.forward, is5p, color: colorOf(substrand, strand), rotation: 0 });
      }
    } else if (substrand.type === 'extension') {
      const e = extensionEnds(scene, strand, i);
      if (!e) continue;
      // turns the shape so that it points along the extension
      let x = Math.cos(substrand.displayAngle * DEGREES);
      const y = -Math.sin(substrand.displayAngle * DEGREES);
      if (!e.adjacent.forward) x = -x;
      if (e.adjacent.forward === is5p) x = -x;
      ends.push({ place: e.place, at: e.freeLocal, forward: e.adjacent.forward, is5p, color: colorOf(substrand, strand), rotation: Math.atan2(y, x) });
    }
  }
  for (const { place, at, forward, is5p, color, rotation } of ends) {
    const angle = place.placement.angle + rotation;
    if (is5p) {
      d.add('ends5p', color, (out) => out.push(...toPage(place, at), END_SIZE, END_SIZE, angle, END_CORNER));
      continue;
    }
    const s = TRIANGLE, sign = forward ? 1 : -1, [x, y] = at;
    const corners: Point[] = [[x + sign * s, y], [x - sign * 0.95 * s, y + s], [x - sign * 0.95 * s, y - s]];
    // SVG turns it about the middle of its bounding box
    const cx = x + sign * 0.025 * s, cos = Math.cos(rotation), sin = Math.sin(rotation);
    d.add('ends3p', color, (out) => {
      for (const [px, py] of corners) out.push(...toPage(place, [cx + (px - cx) * cos - (py - y) * sin, y + (px - cx) * sin + (py - y) * cos]));
    });
  }
}

/** The two halves of the loop, on the page. */
function insertionLoop(place: HelixPlace, domain: Domain, offset: number, rightSideUp: boolean): [Cubic, Cubic] {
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

function drawInsertion(d: D, { settings }: MainScene, place: HelixPlace, domain: Domain, offset: number, color: ReturnType<typeof rgb>) {
  const loop = insertionLoop(place, domain, offset, settings.displayReverseDnaRightSideUp);
  d.add('insertions', color, (out) => { for (const half of loop) pushCubic(out, half); });
  const length = domain.insertions.find((i) => i.offset === offset)!.length;
  const path = new Polyline(samplePath(loop));
  textOnPath(d.items('insertionLengths'), String(length), path, { font: 'sansBold', size: 8, baseline: 'hanging' }, 0.2 * place.sizes.base);
}

function drawDeletion(d: D, place: HelixPlace, domain: Domain, offset: number) {
  const base = place.sizes.base, [x, y] = baseCenter(place.y, base, offset, domain.forward), r = 0.4 * base;
  d.items('deletions').push(...toPage(place, [x - r, y - r]), ...toPage(place, [x + r, y + r]), ...toPage(place, [x - r, y + r]), ...toPage(place, [x + r, y - r]));
}

// ---- DNA

/** The DNA of each offset of a domain, from its 5' end: none at a deletion, more than one letter at an insertion. */
function dnaByOffset(domain: Domain): { offset: number; letters: string }[] {
  const extra = new Map(domain.insertions.map((i) => [i.offset, i.length])), gone = new Set(domain.deletions), seq = domain.dnaSequence ?? '';
  const result: { offset: number; letters: string }[] = [];
  let at = 0;
  for (let k = 0; k < domain.end - domain.start; k++) {
    const offset = domain.forward ? domain.start + k : domain.end - 1 - k;
    const count = gone.has(offset) ? 0 : 1 + (extra.get(offset) ?? 0);
    result.push({ offset, letters: seq.slice(at, at += count) });
  }
  return result;
}

/** Letter spacing of DNA at an insertion of `n` bases, or at a hairpin loopout of n bases, in Chrome. */
const tightSpacing = (n: number): number => [0, 0, -0.1, -0.1, -0.1, -0.15, -0.18][n] ?? 0;

export function drawDna(d: D, scene: MainScene, strands: readonly Strand[]) {
  if (!scene.settings.showDna) return;
  for (const strand of strands) {
    if (strand.substrands.some((ss) => ss.dnaSequence === undefined)) continue;
    try { drawStrandDna(d, scene, strand); } catch (error) { console.error('Could not draw the DNA of a strand:', error, strand); }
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
  for (let k = 0; k < letters.length; k++) {
    if (letters[k] === ' ') continue;
    let p: Point = [x + k * step + charWidth / 2, y];
    // the Dart version turns the text of a reverse domain by 180 degrees about its 5' base
    if (upsideDown) p = [2 * pos[0] - p[0], 2 * pos[1] - p[1]];
    text(out, letters[k]!, ...toPage(place, p), DNA, { angle: place.placement.angle + (upsideDown ? Math.PI : 0) });
  }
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
    try { drawStrandModifications(d, scene, strand); } catch (error) { console.error('Could not draw modifications:', error, strand); }
  }
}

function drawStrandModifications(d: D, scene: MainScene, strand: Strand) {
  const { places, settings } = scene, ss = strand.substrands;
  const at = (domain: Domain, offset: number, modification: Modification, extensionIndex?: number, shift = 0) => {
    const place = places.get(domain.helix);
    if (!place) return;
    const base = place.sizes.base;
    let pos = baseCenter(place.y, base, offset, domain.forward);
    if (extensionIndex !== undefined) {
      // where the extension ends, but measured with the group's geometry, as the Dart version does for modifications
      const e = extensionEnds(scene, strand, extensionIndex, base);
      if (e) pos = e.freeLocal;
    }
    drawModification(d, place, [pos[0] + shift * base, pos[1]], domain.forward, modification, settings);
  };
  const domains = ss.filter((s): s is Domain => s.type === 'domain'), first = domains[0], last = domains.at(-1);
  if (strand.modification5p && first) at(first, offset5p(first), strand.modification5p, ss[0]?.type === 'extension' ? 0 : undefined);
  if (strand.modification3p && last) at(last, offset3p(last), strand.modification3p, ss.at(-1)?.type === 'extension' ? ss.length - 1 : undefined);
  for (const { substrand, modifications } of toPieces(strand)) {
    if (substrand.type !== 'domain') continue; // the Dart version doesn't draw them on loopouts and extensions
    for (const [idx, modification] of modifications) {
      // one that is not attached to a base is between this base and the next
      at(substrand, offsetOfDnaIndex(substrand, idx), modification, undefined, modification.allowedBases ? 0 : 0.5);
    }
  }
}

function drawModification(d: D, place: HelixPlace, [x, y]: Point, forward: boolean, modification: Modification, settings: ViewSettings) {
  const base = place.sizes.base, step = (forward ? -1 : 1) * 0.45 * base, length = modification.connectorLength;
  const connector = settings.showModificationConnectors;
  if (connector) {
    for (let i = 0; i < length; i++) {
      const a = toPage(place, [x - (i % 2) * base / 3, y + i * step]), b = toPage(place, [x - ((i + 1) % 2) * base / 3, y + (i + 1) * step]);
      d.items('modificationConnectors').push(...a, ...b);
    }
  }
  const baseline = !connector ? 'middle' : forward ? 'alphabetic' : 'hanging';
  text(d.items('modificationTexts'), modification.displayText, ...toPage(place, [x, connector ? y + step * length : y]),
    { font: 'sansBold', size: settings.modificationFontSize, baseline }, { angle: place.placement.angle });
}

// ---- Warning stars

/** A green star where an insertion or deletion has no partner in the other direction, as the Dart version does. */
export function drawUnpairedInsertionsDeletions(d: D, { design, places, settings }: MainScene) {
  if (!settings.showUnpairedInsertionDeletions) return;
  const drawn = new Set<string>();
  for (const [helix, inHelix] of domainsByHelix(design)) {
    const place = places.get(helix);
    if (!place) continue;
    for (const { domain } of inHelix) for (const { domain: other } of inHelix) {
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
        const base = place.sizes.base, pos = baseCenter(place.y, base, offset, domain.forward), key = `${pos};${domain.forward}`;
        if (drawn.has(key)) continue;
        drawn.add(key);
        const shift = insertion(domain, offset) !== undefined ? 2 * base * (towardForward ? 1 : -1) : 0;
        star(d, place, [pos[0], pos[1] + shift], domain.forward, base);
      }
    }
  }
}

function star(d: D, place: HelixPlace, [x, y]: Point, forward: boolean, base: number) {
  const inner = 0.4 * base, outer = 0.65 * base, sign = forward ? 1 : -1, cx = x, cy = y - sign * base;
  const ring: Point[] = [];
  for (let i = 0; i < 12; i++) {
    const a = i * Math.PI / 6, b = a + Math.PI / 12;
    // turned by 180 degrees about the base for a reverse domain
    ring.push([cx + sign * inner * Math.cos(a), cy + sign * inner * Math.sin(a)], [cx + sign * outer * Math.cos(b), cy + sign * outer * Math.sin(b)]);
  }
  d.add('stars', GREEN, (out) => {
    for (let i = 0; i < ring.length; i++) out.push(...toPage(place, [cx, cy]), ...toPage(place, ring[i]!), ...toPage(place, ring[(i + 1) % ring.length]!));
  });
}

export type { Sizes };
