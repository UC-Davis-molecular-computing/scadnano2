// The pencil in the main view, as in the Dart version: dragging along an empty row of a helix draws a new strand; a
// click on the end of a strand, then on an end of the other kind (5' or 3'), adds a crossover between them; a click on an
// end next to a crossover or loopout, then on the end of a strand, moves the crossover or loopout there; and a click on
// a faint crossover between two ends on helices next to each other adds it. These differ from the Dart version:
// - A new strand stops before the domains on each side of it, and at the ends of the helix. The Dart version checks only
//   the base under the pointer, so it can jump over domains, and keeps the last offset it accepted.
// - Dragging back to the first base makes a strand of one base, which the Dart version drops as nothing. A plain click
//   still draws nothing: the pointer has to move a few pixels for a drag to begin.
// - With "dynamically update helices", the helix is made longer when the strand is dropped, in the same undo step. In the
//   Dart version it grows while dragging, follows the pointer back, and stays after undo.
// - The color of the preview is the next staple color, which the strand gets; the Dart version uses up a color for each
//   press, even one that draws nothing.
// - Ends react to clicks, not to any release of the button over them.
// - Escape, or turning off the pencil, stops drawing a crossover. In the Dart version only Escape does.
// - The line of a crossover being drawn starts at the end on its own helix, also in another helix group.
// - No faint crossover is offered next to an extension or on a circular strand, where the Dart version offers one that
//   then does nothing or opens the circle.
// - A click on an end always starts a crossover there, or ends one, also where a faint crossover starts.
// - Loading a design, undo, or any other change of the design stops drawing a crossover, which the Dart version keeps
//   and then finishes from whatever end is at the same place.
// - In the side view, a new helix goes to the grid position nearest to the pointer. The Dart version rounds to a
//   neighbor for some points of a honeycomb cell.

import type { Cubic } from '../geometry/curves.ts';
import { baseCenter, type Point } from '../geometry/layout.ts';
import type { EditAction } from '../actions.ts';
import { createStrand } from '../state/createDesign.ts';
import { STAPLE_COLORS, type Design, type Domain, type Strand } from '../state/design.ts';
import type { Part, PartKind } from '../state/parts.ts';
import { domainsBetween, domainsOf, end3p, end5p, type Address, type DomainEnd } from '../state/queries.ts';
import type { Drag } from '../view/canvas.svelte.ts';
import { crossoverCurve, toPage, type MainScene, type Preview } from '../view/drawMain.ts';
import { newHelixSpot, sideCircleAt } from '../view/drawSide.ts';
import { curveDistance, pick } from '../view/pick.ts';
import { settings } from '../view/settings.svelte.ts';
import type { RGB } from '../view/gpu.ts';
import { rgb } from '../view/style.ts';
import { dragging, edited, isExtensionEnd } from './drags.svelte.ts';
import { app } from './store.svelte.ts';

/** A crossover being drawn, from `from` to the end clicked next; with `linker`, moving that crossover or loopout there. */
interface Pending {
  /** The design in which it was started; any change stops it. */
  readonly design: Design;
  readonly from: DomainEnd;
  /** Where the line to the pointer starts: `from`, or the end that was clicked if the helix of `from` is not shown. */
  readonly lineFrom: DomainEnd;
  readonly color: RGB;
  readonly linker?: 'crossover' | 'loopout';
}

class Pencil {
  pending: Pending | undefined = $state.raw();
  /** The point on the page under the pointer, while no button is pressed. */
  pointer: Point | undefined = $state.raw();
  /** The last such point, where the line of a crossover being drawn stays when the pointer leaves, as in Dart. */
  lastPointer: Point | undefined = $state.raw();
  /** A few pixels, on the page, for the faint crossovers. */
  slop = 0;
  /** The point under the pointer in the side view, while no button is pressed. */
  side: Point | undefined = $state.raw();
}
export const pencil = new Pencil();

// Turning off the pencil, or any change of the design, stops drawing a crossover.
const unsubscribe = app.subscribe((state) => {
  const { pending } = pencil;
  if (pending && (!state.editModes.has('pencil') || state.design !== pending.design)) pencil.pending = undefined;
});
import.meta.hot?.dispose(unsubscribe);

/** Stops drawing a crossover. */
export function cancelPencil() { pencil.pending = undefined; }

export const END_KINDS: ReadonlySet<PartKind> = new Set(['strandEnd5p', 'strandEnd3p', 'domainEnd5p', 'domainEnd3p']);

const isOn = (): boolean => app.state.editModes.has('pencil');

// ---- Faint crossovers between helices next to each other

/** A crossover that a click would add, between the 5' end of one strand and the 3' end of another, on helices idx ± 1. */
export interface VerticalCrossover {
  /** The end on the helix with the smaller idx, and the other end, as the Dart version joins them. */
  readonly top: DomainEnd;
  readonly bottom: DomainEnd;
  readonly curve: Cubic;
  /** That of the strand with the 5' end, as in the Dart version. */
  readonly color: RGB;
}

const crossoversOfScene = new WeakMap<MainScene, readonly VerticalCrossover[]>();

/**
 * The faint crossovers of the pencil, as the Dart version offers them: from the 5' end of each strand to a 3' end at the
 * same offset, going the other way, on the helix whose idx is one more or one less, in the same group, both shown.
 */
export function verticalCrossovers(scene: MainScene): readonly VerticalCrossover[] {
  const known = crossoversOfScene.get(scene);
  if (known) return known;
  const { design, places } = scene;
  // the ends of strands that are the ends of domains, not of extensions
  const ends3p = new Map<string, Domain>();
  for (const strand of design.strands) {
    const last = strand.substrands.at(-1);
    if (!strand.circular && last?.type === 'domain') ends3p.set(key(end3p(last)), last);
  }
  const found: VerticalCrossover[] = [];
  for (const strand of design.strands) {
    const first = strand.substrands[0];
    if (strand.circular || first?.type !== 'domain') continue;
    const at5p = end5p(first), place5p = places.get(first.helix);
    for (const step of [-1, 1]) {
      const at3p: DomainEnd = { helix: first.helix + step, offset: at5p.offset, forward: !first.forward, is5p: false };
      const other = ends3p.get(key(at3p)), place3p = places.get(at3p.helix);
      if (!other || !place5p || !place3p || place5p.group !== place3p.group) continue;
      const curve = crossoverCurve(scene, other, first);
      if (!curve) continue;
      const [top, bottom] = step === 1 ? [at5p, at3p] : [at3p, at5p];
      found.push({ top, bottom, curve, color: rgb(strand.color) });
    }
  }
  crossoversOfScene.set(scene, found);
  return found;
}

const key = ({ helix, offset, forward }: Address): string => `${helix} ${offset} ${forward}`;

/**
 * The faint crossover under a point on the page, if the pencil offers them now. Not on an end, whether the crossover joins
 * it or only passes over it: a click there starts a crossover, and a click on another end then ends it. In the Dart version
 * the faint crossover covers half of the ends it joins, so that the second click can be on a crossover that the first made.
 */
export function verticalCrossoverAt(scene: MainScene, p: Point, slop: number): VerticalCrossover | undefined {
  if (!isOn() || pencil.pending) return undefined;
  // the nearest one, as wide as the strands, as in the Dart version, where it is drawn on top of them
  let found: VerticalCrossover | undefined, reach = scene.settings.strokeWidth / 2 + slop;
  for (const crossover of verticalCrossovers(scene)) {
    const distance = curveDistance(crossover.curve, p);
    if (distance <= reach) [found, reach] = [crossover, distance];
  }
  const isOnEnd = found && pick(scene, scene.design.strands, p, slop).some(({ parts }) => END_KINDS.has(parts[0]!.kind));
  return isOnEnd ? undefined : found;
}

export function joinByVerticalCrossover({ top, bottom }: VerticalCrossover) {
  app.dispatch({ type: 'joinStrandsByCrossover', firstEnd: top, secondEnd: bottom });
}

// ---- Drawing a crossover from end to end

/** The middle of the base of an end, on the page; undefined if its helix is not shown. */
function centerOf(scene: MainScene, { helix, offset, forward }: DomainEnd): Point | undefined {
  const place = scene.places.get(helix);
  return place && toPage(place, baseCenter(place.y, place.sizes.base, offset, forward));
}

const MOVE_TO_SAME_STRAND = 'Creating a circular strand by moving an existing crossover or loopout is not supported yet. '
  + 'First delete the crossover or loopout, then add a new one.';

/**
 * A click with the pencil on `part`, an end. The end of a strand starts a crossover, or ends one that was started at an
 * end of the other kind. The end of a domain next to a crossover or loopout starts moving it: its other end stays, and
 * this end goes to the end of a strand clicked next. Returns whether the click was on such an end.
 */
export function clickEnd(scene: MainScene, part: Part): boolean {
  const { design } = scene;
  if (!END_KINDS.has(part.kind)) return false;
  // the free end of an extension does nothing, as in the Dart version
  if (isExtensionEnd(design, part)) return true;
  const at = domainsBetween(design, part.helix, part.forward, part.offset, part.offset + 1)[0];
  if (!at) return false;
  const end: DomainEnd = { helix: part.helix, forward: part.forward, offset: part.offset, is5p: part.kind.endsWith('5p') };
  const ss = at.strand.substrands, i = ss.indexOf(at.domain);
  const isStrandEnd = !at.strand.circular && (end.is5p ? i === 0 : i === ss.length - 1);
  const { pending } = pencil;
  if (!pending) {
    if (isStrandEnd) {
      pencil.pending = { design, from: end, lineFrom: end, color: rgb(at.strand.color) };
      return true;
    }
    const linked = linkerAt(at.strand, i, end.is5p);
    if (linked) {
      const { fixedEnd, linker } = linked;
      pencil.pending = { design, from: fixedEnd, lineFrom: scene.places.has(fixedEnd.helix) ? fixedEnd : end, color: rgb(at.strand.color), linker };
    }
    return true;
  }
  // only the end of a strand, of the other kind, ends it
  if (!isStrandEnd || end.is5p === pending.from.is5p) return true;
  pencil.pending = undefined;
  if (!pending.linker) {
    app.dispatch({ type: 'joinStrandsByCrossover', firstEnd: pending.from, secondEnd: end });
    return true;
  }
  const fixed = domainsBetween(design, pending.from.helix, pending.from.forward, pending.from.offset, pending.from.offset + 1)[0];
  if (fixed?.strand === at.strand) {
    alert(MOVE_TO_SAME_STRAND);
    return true;
  }
  app.dispatch({ type: 'moveLinker', fixedEnd: pending.from, to: end, linker: pending.linker });
  return true;
}

/**
 * The crossover or loopout at an end of domain `i` of a linear strand, and the end of the domain at its other side, which
 * stays when it moves. Undefined next to an extension, at the end of the strand, or on a circular strand, whose
 * crossovers and loopouts can't be moved yet, as in the Dart version.
 */
function linkerAt(strand: Strand, i: number, is5p: boolean): { fixedEnd: DomainEnd; linker: 'crossover' | 'loopout' } | undefined {
  if (strand.circular) return undefined;
  const ss = strand.substrands, step = is5p ? -1 : 1, next = ss[i + step];
  const linker = next?.type === 'domain' ? 'crossover' : next?.type === 'loopout' ? 'loopout' : undefined;
  const other = linker === 'crossover' ? next : linker === 'loopout' ? ss[i + 2 * step] : undefined;
  if (!linker || other?.type !== 'domain') return undefined;
  return { fixedEnd: is5p ? end3p(other) : end5p(other), linker };
}

// ---- Drawing a new strand

/**
 * A new strand on the row of `start`, from its base to the base under the pointer, stopping before other domains and at
 * the ends of the helix, unless "dynamically update helices" is on.
 */
export function dragNewStrand(scene: () => MainScene | undefined, start: Address): Drag {
  const s0 = scene()!, design = s0.design, place = s0.places.get(start.helix)!, { helix, sizes: { base } } = place;
  const extend = settings.dynamicallyUpdateHelices;
  const row = design.strands.flatMap(domainsOf).filter((d) => d.helix === helix.idx && d.forward === start.forward);
  const low = Math.max(extend ? -Infinity : helix.minOffset, ...row.filter((d) => d.end <= start.offset).map((d) => d.end));
  const high = Math.min(extend ? Infinity : helix.maxOffset - 1, ...row.filter((d) => d.start > start.offset).map((d) => d.start - 1));
  const color = STAPLE_COLORS[app.state.nextStapleColor]!;
  let current = start.offset, stopped = false, moved = false;
  const span = () => ({ start: Math.min(start.offset, current), end: Math.max(start.offset, current) + 1 });
  return {
    move(p) {
      if (stopped || (stopped = edited(design))) return;
      const offset = Math.min(high, Math.max(low, Math.floor(place.placement.unapply(...p)[0] / base)));
      moved = true;
      if (offset === current && dragging.preview) return;
      current = offset;
      const domain: Domain = { type: 'domain', helix: helix.idx, forward: start.forward, ...span(), deletions: [], insertions: [], unknownFields: {} };
      dragging.preview = { strands: [createStrand({ substrands: [domain], color })], allowed: true };
    },
    drop() {
      dragging.preview = undefined;
      // a drop without a move draws nothing; the canvas sends one only once the pointer has moved a few pixels
      if (stopped || !moved || edited(design)) return;
      const { start: from, end: to } = span();
      const actions: EditAction[] = [];
      if (from < helix.minOffset || to > helix.maxOffset) {
        actions.push({ type: 'setHelixOffsets', helices: [helix.idx], minOffset: Math.min(from, helix.minOffset), maxOffset: Math.max(to, helix.maxOffset) });
      }
      actions.push({ type: 'addStrand', helix: helix.idx, forward: start.forward, start: from, end: to });
      app.dispatch(actions.length === 1 ? actions[0]! : { type: 'batch', description: 'create strand', actions });
    },
    cancel() { dragging.preview = undefined; },
  };
}

// ---- Adding and removing helices in the side view

/** Where the pointer is in the side view, for what the pencil shows there. */
export function hoverSide(at: Point | undefined) {
  // also while the pencil is off, so that it shows at once when it is turned on, as in the Dart version
  pencil.side = at;
}

export const isInCircle = ({ cx, cy, r }: { readonly cx: number; readonly cy: number; readonly r: number }, [x, y]: Point): boolean =>
  Math.hypot(x - cx, y - cy) <= r;

/**
 * A click with the pencil in the side view, showing `groupName`: on a helix, removes it, asking first if it has domains,
 * as the Dart version; elsewhere adds one there, at the free grid position nearest to the point in a group with a grid.
 */
export function clickSide(groupName: string, at: Point) {
  const { design } = app.state;
  if (!design) return;
  // only a click on its circle, as in the Dart version, though the whole grid position shows that it would be removed
  const over = sideCircleAt(design, groupName, at, 0, settings.invertY);
  if (over) {
    const idx = over.helix.idx;
    const hasDomains = design.strands.some((strand) => domainsOf(strand).some((d) => d.helix === idx));
    if (!hasDomains || confirm(`Helix ${idx} has domains on it. If you delete the helix, the domains will be removed. `
      + `Are you sure you wish to remove helix ${idx}?`)) app.dispatch({ type: 'removeHelix', helix: idx });
    return;
  }
  const spot = newHelixSpot(design, groupName, at, settings.invertY);
  // only inside the circle shown, as in the Dart version
  if (!spot || !isInCircle(spot, at)) return;
  if (spot.gridPosition) app.dispatch({ type: 'addHelix', group: groupName, gridPosition: spot.gridPosition });
  else app.dispatch({ type: 'addHelix', group: groupName, position: spot.position! });
}

// ---- What the pencil shows

/** The line of a crossover being drawn, to the pointer, or the faint crossover under the pointer. */
export function pencilPreview(scene: MainScene): Preview | undefined {
  const { pending, pointer } = pencil;
  if (!isOn()) return undefined;
  // the line stays at the last point when the pointer leaves, as in the Dart version
  const to = pointer ?? pencil.lastPointer;
  if (pending) {
    const from = centerOf(scene, pending.lineFrom);
    return from && to && { lines: [{ from, to, color: pending.color }], allowed: true };
  }
  if (!pointer) return undefined;
  const hovered = verticalCrossoverAt(scene, pointer, pencil.slop);
  return hovered && { curves: [{ curve: hovered.curve, color: hovered.color }], allowed: true };
}

/** Where the pointer is, for the pencil's preview. */
export function hoverPencil(at: Point | undefined, slop: number) {
  pencil.slop = slop;
  pencil.pointer = isOn() ? at : undefined;
  if (pencil.pointer) pencil.lastPointer = pencil.pointer;
}
