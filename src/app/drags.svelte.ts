// Dragging strands, domains, ends of domains, free ends of extensions, helix groups and the slice bar in the main view, as
// in the Dart version, with these differences:
// - Pressing a part that is not selected selects only it, and then it moves alone, as in most editors. The Dart version
//   adds it to the selection, so it moves with the others.
// - A drag starts once the pointer is 4 pixels from the press, as a selection box does. In the Dart version any motion
//   moves, so a click can move by a base.
// - The point under the pointer moves by as much as the pointer, so nothing jumps at the start. In the Dart version the
//   end of a domain, or the free end of an extension, jumps to the pointer.
// - Escape stops every drag, not only those of strands and domains.
// - Ends can be on several helix groups, as each just moves by the same number of offsets. In the Dart version they
//   cannot, nor extensions.
// - With "dynamically update helices", the helices are made longer only when the strands are dropped, so that undo
//   makes them shorter again. In the Dart version they grow while dragging, and stay longer after an undo or Escape.
// - The free ends of extensions are placed in the group's turned coordinates, so they also follow the pointer in a group
//   with a pitch. Their angles are kept between -180 and 180 degrees.
// - Past the right end of a helix, the pointer is on its last base; in the Dart version it is one past it.
// - Strands or domains in several helix groups can't be moved: the Dart version says so at every move of the pointer,
//   this says so once, when the button is released.
// - With Shift, Ctrl or Cmd held nothing is dragged, also in the rope select mode, where the Dart version moves.
// - A helix group being moved follows the pointer until the button is released, also if the key is released before it, and
//   the wheel zooms meanwhile. In the Dart version releasing the key freezes it, and the next release anywhere drops it.
// - An undo or other edit during a drag stops it, so that the drop doesn't edit a design that the preview didn't show.

import { NM_TO_SVG, Placement, sliceBarOffset, type Point } from '../geometry/layout.ts';
import { movedEnds, placeDomains, type MovedEnd } from '../reducers/moveDomainsEnds.ts';
import { isSameAddress, placeStrands, type StrandsMove } from '../reducers/moveStrands.ts';
import type { Design, Domain, Extension, Strand } from '../state/design.ts';
import type { Part, PartKind } from '../state/parts.ts';
import { partKey } from '../state/parts.ts';
import { domainsBetween, domainsOf, end5p, strandsAt, type Address, type DomainEnd } from '../state/queries.ts';
import type { EditAction } from '../actions.ts';
import type { Drag } from '../view/canvas.svelte.ts';
import { designBase, extensionEnds, sliceBarRect, type MainScene, type Preview } from '../view/drawMain.ts';
import { closestAddress } from '../view/pick.ts';
import { settings } from '../view/settings.svelte.ts';
import { app } from './store.svelte.ts';

class Dragging {
  /** What the drag in progress would do, drawn over the main view. */
  preview: Preview | undefined = $state.raw();
}
export const dragging = new Dragging();

type Scene = () => MainScene | undefined;

const END_KINDS: readonly PartKind[] = ['strandEnd5p', 'strandEnd3p', 'domainEnd5p', 'domainEnd3p'];

/** Whether this part is the end of a strand that is the free end of an extension, rather than the end of a domain. */
export function isExtensionEnd(design: Design, part: Part): boolean {
  if (part.kind !== 'strandEnd5p' && part.kind !== 'strandEnd3p') return false;
  const at = domainsBetween(design, part.helix, part.forward, part.offset, part.offset + 1)[0];
  if (!at) return false;
  const ss = at.strand.substrands, i = ss.indexOf(at.domain);
  return ss[part.kind === 'strandEnd5p' ? i - 1 : i + 1]?.type === 'extension';
}

/**
 * The selected parts that `wanted` accepts, once `part` is selected: if it is not, only it is selected now, before it
 * starts moving.
 */
function movingParts(part: Part, wanted: (p: Part) => boolean): Part[] {
  if (!app.state.selection.has(partKey(part))) app.dispatch({ type: 'select', parts: [part], how: 'only' });
  return [...app.state.selection.values()].filter(wanted);
}

/**
 * Undefined if these helices are all in one group, as moving strands and domains needs. If not, what to say, as the Dart
 * version. It is said when the button is released: an alert while it is down would keep the release from the page.
 */
function notInOneGroup(design: Design, helices: Iterable<number>, what: string): string | undefined {
  const groups = [...new Set([...helices].map((idx) => design.helices.get(idx)?.group))];
  if (groups.length === 1) return undefined;
  return `Cannot move or copy ${what} unless they are all on the same helix group.\n`
    + `These ${what} occupy the following helix groups: ${groups.join(', ')}`;
}

/** Whether the design is no longer the one the drag started on: then the drag stops, and its preview goes. */
export function edited(design: Design): boolean {
  if (app.state.design === design) return false;
  dragging.preview = undefined;
  return true;
}

const placesOf = (scene: MainScene, helices: ReadonlySet<number>) => [...scene.places.values()].filter((p) => helices.has(p.helix.idx));

/** Selects these parts only, after a drop of more than one of them, as the Dart version does. One is left unselected. */
function reselect(parts: readonly Part[]) {
  if (parts.length > 1) app.dispatch({ type: 'select', parts, how: 'only' });
}

/**
 * The selected strands, moved by as many helices and offsets as the base under the pointer is from the base under the
 * press, on a helix of `pressed`. Going from the top row of a helix to the bottom row turns them around. Where they would
 * go past the helices, they stay where they were; where they would land on other strands, they are gray.
 */
export function dragStrands(scene: Scene, part: Part, pressed: Strand, at: Point): Drag {
  const start = scene()!, design = start.design, base = designBase(design);
  const extendHelices = settings.dynamicallyUpdateHelices;
  // as `to` below, so that a press past the end of a helix doesn't jump
  const from = closestAddress(placesOf(start, new Set(domainsOf(pressed).map((d) => d.helix))), base, at, extendHelices);
  let moving: { strands: Strand[]; addresses: Address[]; ignored: ReadonlySet<Strand>; order: readonly number[] } | undefined;
  let failed = !from, current: { to: Address; fits: boolean } | undefined, refusal: string | undefined;
  return {
    move(p) {
      const s = scene();
      if (failed || !from || !s || (failed = edited(design))) return;
      if (!moving) {
        const addresses = movingParts(part, (q) => q.kind === 'strand');
        const strands = [...strandsAt(design, addresses)];
        refusal = notInOneGroup(design, strands.flatMap((strand) => domainsOf(strand).map((d) => d.helix)), 'strands');
        if (refusal) { failed = true; return; }
        const order = design.groups.get(design.helices.get(from.helix)!.group)!.helicesViewOrder;
        moving = { strands, addresses, ignored: new Set(strands), order };
      }
      const to = closestAddress(s.places.values(), base, p, extendHelices);
      if (!to || (current && isSameAddress(to, current.to))) return;
      const move: StrandsMove = { strands: moving.strands, helicesViewOrder: moving.order, from, to, extendHelices };
      // past the helices, or onto a helix that is not there: it stays where it was
      const anywhere = placeStrands(design, move, new Set(design.strands));
      if (!anywhere) return;
      const placed = placeStrands(design, move, moving.ignored);
      current = { to, fits: !!placed };
      dragging.preview = { strands: (placed ?? anywhere).strands, allowed: !!placed };
    },
    drop() {
      dragging.preview = undefined;
      const stale = edited(design);
      if (refusal && !stale) alert(refusal);
      if (stale || !from || !moving || !current?.fits || isSameAddress(from, current.to)) return;
      app.dispatch({ type: 'moveStrands', strands: moving.addresses, from, to: current.to, extendHelices });
    },
    cancel() { dragging.preview = undefined; },
  };
}

/**
 * The selected domains, moved as strands are, but alone: the rest of their strands stays. They cannot go past the ends
 * of helices.
 */
export function dragDomains(scene: Scene, part: Part, pressed: Domain, at: Point): Drag {
  const start = scene()!, design = start.design, base = designBase(design);
  const from = closestAddress(placesOf(start, new Set([pressed.helix])), base, at);
  let moving: { domains: Set<Domain>; strandOf: Map<Domain, Strand>; addresses: Address[] } | undefined;
  let failed = !from, current: { to: Address; fits: boolean; newDomains: ReadonlyMap<Domain, Domain> } | undefined;
  let refusal: string | undefined;
  return {
    move(p) {
      const s = scene();
      if (failed || !from || !s || (failed = edited(design))) return;
      if (!moving) {
        const addresses = movingParts(part, (q) => q.kind === 'domain');
        const found = addresses.flatMap(({ helix, forward, offset }) => domainsBetween(design, helix, forward, offset, offset + 1));
        refusal = notInOneGroup(design, found.map(({ domain }) => domain.helix), 'domains');
        if (refusal) { failed = true; return; }
        moving = { domains: new Set(found.map((f) => f.domain)), strandOf: new Map(found.map((f) => [f.domain, f.strand])), addresses };
      }
      const to = closestAddress(s.places.values(), base, p);
      if (!to || (current && isSameAddress(to, current.to))) return;
      const placed = placeDomains(design, moving.domains, from, to);
      if (!placed) return;
      current = { to, ...placed };
      const strandOf = moving.strandOf;
      dragging.preview = { domains: [...placed.newDomains].map(([old, domain]) => ({ domain, strand: strandOf.get(old)! })), allowed: placed.fits };
    },
    drop() {
      dragging.preview = undefined;
      const stale = edited(design);
      if (refusal && !stale) alert(refusal);
      if (stale || !from || !moving || !current?.fits || isSameAddress(from, current.to)) return;
      app.dispatch({ type: 'moveDomains', domains: moving.addresses, from, to: current.to });
      reselect([...current.newDomains.values()].map((domain): Part => ({ kind: 'domain', ...end5p(domain) })));
    },
    cancel() { dragging.preview = undefined; },
  };
}

/** The domain with the end moved to `offset`. */
function withEndAt({ end, domain, offset }: MovedEnd): Domain {
  return end.is5p === domain.forward ? { ...domain, start: offset } : { ...domain, end: offset + 1 };
}

/**
 * The selected ends of domains, moved by as many offsets as the pointer is from the press, on the helix of `pressed`.
 * Each stops before the nearest end that is not moving, as `moveEnds` does.
 */
export function dragEnds(scene: Scene, part: Part, at: Point): Drag {
  const start = scene()!, design = start.design, base = designBase(design), places = placesOf(start, new Set([part.helix]));
  const from = closestAddress(places, base, at);
  let ends: { part: Part; end: DomainEnd }[] | undefined, delta = 0, moved: MovedEnd[] = [];
  return {
    move(p) {
      const to = closestAddress(places, base, p);
      if (!from || !to || edited(design)) return;
      if (!ends) {
        ends = movingParts(part, (q) => END_KINDS.includes(q.kind) && !isExtensionEnd(design, q))
          .map((q) => ({ part: q, end: { helix: q.helix, forward: q.forward, offset: q.offset, is5p: q.kind.endsWith('5p') } }));
      }
      if (moved.length > 0 && to.offset - from.offset === delta) return;
      delta = to.offset - from.offset;
      moved = movedEnds(design, ends.map((e) => e.end), delta);
      dragging.preview = {
        ends: moved.map((m) => ({ strand: { ...m.strand, substrands: [withEndAt(m)] }, end: { i: 0, is5p: m.end.is5p } })),
        allowed: true,
      };
    },
    drop() {
      dragging.preview = undefined;
      if (!ends || !moved.some((m) => m.offset !== m.end.offset) || edited(design)) return;
      app.dispatch({ type: 'moveEnds', ends: ends.map((e) => e.end), delta });
      const kindOf = new Map(ends.map(({ part: q, end }) => [end, q.kind]));
      reselect(moved.map((m): Part => ({ kind: kindOf.get(m.end)!, helix: m.end.helix, forward: m.end.forward, offset: m.offset })));
    },
    cancel() { dragging.preview = undefined; },
  };
}

/**
 * The selected free ends of extensions, moved as far as the pointer from the press. Dropping them sets the lengths and
 * angles of their extensions.
 */
export function dragExtensionEnds(scene: Scene, part: Part, at: Point): Drag {
  const design = scene()!.design;
  let moving: { part: Part; strand: Strand; i: number }[] | undefined;
  let changed: { part: Part; strand: Strand; i: number; displayLength: number; displayAngle: number }[] = [];
  let away = false;
  return {
    move([x, y]) {
      const s = scene();
      if (!s || edited(design)) return;
      if (!moving) {
        moving = movingParts(part, (q) => isExtensionEnd(design, q)).flatMap((q) => {
          const at = domainsBetween(design, q.helix, q.forward, q.offset, q.offset + 1)[0];
          if (!at) return [];
          const ss = at.strand.substrands, i = ss.indexOf(at.domain) + (q.kind === 'strandEnd5p' ? -1 : 1);
          return [{ part: q, strand: at.strand, i }];
        });
      }
      const [dx, dy] = [x - at[0], y - at[1]];
      // back where it started, it changes nothing, though the length and angle computed back may differ in the last digits
      away = dx !== 0 || dy !== 0;
      changed = moving.flatMap(({ part: q, strand, i }) => {
        const e = extensionEnds(s, strand, i);
        if (!e) return [];
        const [fx, fy] = e.place.placement.unapply(e.free[0] + dx, e.free[1] + dy);
        // as extensionEnds() places the free end, backwards
        let ux = fx - e.attachedLocal[0], uy = fy - e.attachedLocal[1];
        if (e.adjacent.forward) uy = -uy;
        if (e.adjacent.forward === e.is5p) ux = -ux;
        return [{ part: q, strand, i, displayLength: Math.hypot(ux, uy) / NM_TO_SVG, displayAngle: Math.atan2(uy, ux) * 180 / Math.PI }];
      });
      dragging.preview = {
        extensions: changed.map(({ strand, i, displayLength, displayAngle }) => ({
          strand: { ...strand, substrands: strand.substrands.map((ss, k) => k === i ? { ...ss as Extension, displayLength, displayAngle } : ss) },
          i,
        })),
        allowed: true,
      };
    },
    drop() {
      dragging.preview = undefined;
      if (!away || edited(design)) return;
      const actions = changed.filter((c) => c.displayLength > 0).map(({ part: q, displayLength, displayAngle }): EditAction => ({
        type: 'changeExtensions',
        extensions: [{ helix: q.helix, forward: q.forward, offset: q.offset, is5p: q.kind === 'strandEnd5p' }],
        fields: { displayLength, displayAngle },
      }));
      if (actions.length === 0) return;
      app.dispatch(actions.length === 1 ? actions[0]! : { type: 'batch', description: 'move extension ends', actions });
      reselect(changed.map((c) => c.part));
    },
    cancel() { dragging.preview = undefined; },
  };
}

/** Whether a point on the page is on the slice bar of `groupName`, within `slop`. */
export function onSliceBar(scene: MainScene, groupName: string, [x, y]: Point, slop: number): boolean {
  const bar = sliceBarRect(scene, groupName);
  if (!bar) return false;
  const [u, v] = bar.place.placement.unapply(x, y), { left, top, width, height } = bar;
  return u >= left - slop && u <= left + width + slop && v >= top - slop && v <= top + height + slop;
}

/** The slice bar of `groupName`, to the offset under the pointer. It is a setting, not an edit, so undo does not move it. */
export function dragSliceBar(scene: Scene, groupName: string): Drag {
  const original = settings.sliceBarOffset;
  return {
    move([x, y]) {
      const s = scene(), bar = s && sliceBarRect(s, groupName);
      if (!s || !bar) return;
      const offset = Math.floor(bar.place.placement.unapply(x, y)[0] / bar.base);
      const clamped = sliceBarOffset(s.design, groupName, offset);
      if (clamped !== settings.sliceBarOffset) settings.sliceBarOffset = clamped;
    },
    drop() {},
    cancel() { settings.sliceBarOffset = original; },
  };
}

/**
 * A helix group, up, down, left or right in the main view, by as much as the pointer moves from the press. Only a copy of
 * its helices moves until it is dropped, as in the Dart version.
 */
export function dragGroup(scene: Scene, name: string, pressed: Point): Drag {
  const { design, selectedHelices } = app.state, group = design?.groups.get(name);
  const isEmpty = !design || ![...design.helices.values()].some((helix) => helix.group === name);
  let position = group?.position;
  return {
    move([x, y]) {
      const s = scene();
      if (!s || !design || !group || isEmpty || edited(design)) return;
      // the main view shows z from left to right, and y down, or up if inverted
      const { position: from } = group, { invertY } = s.settings, dy = (y - pressed[1]) / NM_TO_SVG;
      position = { x: from.x, y: from.y + (invertY ? -dy : dy), z: from.z + (x - pressed[0]) / NM_TO_SVG };
      const placement = new Placement({ ...group, position }, invertY);
      const places = new Map([...s.places].filter(([, place]) => place.helix.group === name).map(([idx, place]) => [idx, { ...place, placement }]));
      dragging.preview = { helices: { places, selected: selectedHelices }, allowed: true };
    },
    drop() {
      dragging.preview = undefined;
      if (isEmpty) return alert('Cannot move a helix group that has no helices in it.');
      if (!design || !group || !position || edited(design)) return;
      app.dispatch({ type: 'changeGroup', name, what: 'move', fields: { position } });
    },
    cancel() { dragging.preview = undefined; },
  };
}
