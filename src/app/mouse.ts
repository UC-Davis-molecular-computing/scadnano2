// What clicks and selection boxes in the views do, by the edit modes, as in the Dart version, with the differences noted.

import type { Point } from '../geometry/layout.ts';
import type { Strand } from '../state/design.ts';
import { isSelecting } from '../state/editModes.ts';
import { isStrandSelectable, modeOf, partKey, type Part, type SelectMode } from '../state/parts.ts';
import type { Box, PointerHandler } from '../view/canvas.svelte.ts';
import { domainsBetween } from '../state/queries.ts';
import type { MainScene } from '../view/drawMain.ts';
import { newHelixSpot, sideCircles } from '../view/drawSide.ts';
import { addressUnder, partsInBox, partsInRope, pick, pickHelixCircle, type Hit } from '../view/pick.ts';
import { dragDomains, dragEnds, dragExtensionEnds, dragGroup, dragSliceBar, dragStrands, isExtensionEnd, onSliceBar } from './drags.svelte.ts';
import { clickPaste, clipboard, hoverPaste } from './clipboard.svelte.ts';
import { clickEnd, clickSide, dragNewStrand, END_KINDS, hoverPencil, hoverSide, isInCircle, joinByVerticalCrossover, pencil, verticalCrossoverAt } from './pencil.svelte.ts';
import { contextMenu, type MenuItem } from './contextMenu.svelte.ts';
import { helixMenu, menuForHit } from './menus.ts';
import { finishRope, hoverRope, pressRope } from './rope.svelte.ts';
import { helixTooltip, hitTooltip, hovering, nameStarTooltip } from './hover.svelte.ts';
import { choose } from './dialog.svelte.ts';
import { settings } from '../view/settings.svelte.ts';
import { app } from './store.svelte.ts';

type Keys = Pick<MouseEvent, 'ctrlKey' | 'metaKey' | 'shiftKey'>;

const toggles = (keys: Keys): boolean => keys.ctrlKey || keys.metaKey;
const hasModifier = (keys: Keys): boolean => keys.ctrlKey || keys.metaKey || keys.shiftKey;

/** A selection box is drawn with Shift, Ctrl or Cmd held, in the select mode. */
const boxes = (keys: Keys): boolean => app.state.editModes.has('select') && hasModifier(keys);

/** A rope is drawn with the same keys, in the rope select mode. */
const ropes = (keys: Keys): boolean => app.state.editModes.has('ropeSelect') && hasModifier(keys);

/** Dragging with the same keys moves the group shown in the side view, in the move group mode, wherever the press is. */
const movesGroup = (keys: Keys): boolean => app.state.editModes.has('moveGroup') && hasModifier(keys);

/**
 * Shift+click on a helix circle adds the helix to the selected ones, and Ctrl+click toggles it, in every edit mode. (In
 * the Dart version it doesn't work in the select mode, where the selection box takes the click.)
 */
function clickHelix(idx: number | undefined, keys: Keys): boolean {
  if (idx === undefined || !hasModifier(keys)) return false;
  app.dispatch({ type: 'selectHelices', helices: [idx], how: toggles(keys) ? 'toggle' : 'add' });
  return true;
}

function openMenu({ clientX: x, clientY: y }: MouseEvent, items: readonly MenuItem[]): boolean {
  if (items.length > 0) contextMenu.open = { x, y, items };
  return items.length > 0;
}

/** The base of a helix under the pointer, if helices are shown. */
const onHelix = (s: MainScene, at: Point) =>
  s.settings.showHelices ? addressUnder(s.places.values(), at) : undefined;

/** The main view. `group` is the group shown in the side view, whose slice bar the main view shows. */
export function mainPointer(scene: () => MainScene | undefined, group: () => string = () => ''): PointerHandler {
  /** Adds, or toggles, the parts that `find` finds in the strands that can be selected. */
  const selectFound = (keys: Keys, find: (s: MainScene, strands: readonly Strand[], modes: ReadonlySet<SelectMode>) => Part[]) => {
    const s = scene(), { design, selectModes } = app.state;
    if (!s || !design) return;
    const parts = find(s, design.strands.filter((strand) => isStrandSelectable(design, selectModes, strand)), selectModes);
    if (parts.length > 0) app.dispatch({ type: 'select', parts, how: toggles(keys) ? 'toggle' : 'add' });
  };
  const click = (keys: Keys, at: Point, slop: number) => {
    const s = scene();
    if (clickPaste(s, at)) return;
    if (!s || onSliceBar(s, group(), at, slop)) return;
    const hits = pick(s, s.design.strands, at, slop);
    // a strand can be over a circle
    if (hits.length === 0 && clickHelix(pickHelixCircle(s, at, slop), keys)) return;
    if (app.state.editModes.has('pencil')) {
      // the faint crossovers are over the strands, as in the Dart version
      const vertical = verticalCrossoverAt(s, at, slop);
      if (vertical) return joinByVerticalCrossover(vertical);
      // also one near the pointer, or under an insertion or deletion
      const nearest = hits.map((hit) => hit.parts[0]!).find(({ kind }) => END_KINDS.has(kind));
      if (nearest && clickEnd(s, nearest)) return;
    }
    clickMain(hits, keys);
  };
  return {
    boxes: (keys) => !clipboard.pasting && boxes(keys),
    crosshair: (keys) => !clipboard.pasting && (ropes(keys) || movesGroup(keys)),
    press(event, at, slop) {
      const s = scene();
      // during a paste, a drag only pans
      if (!s || clipboard.pasting) return undefined;
      if (ropes(event)) return pressRope(at, slop, event);
      if (movesGroup(event)) return dragGroup(scene, group(), at);
      // the slice bar is over everything, and can be dragged in every edit mode, as in the Dart version
      if (onSliceBar(s, group(), at, slop)) return dragSliceBar(scene, group());
      const { design, editModes } = app.state;
      if (design && editModes.has('pencil')) return pressPencil(s, at, slop);
      if (!design || !isSelecting(editModes) || hasModifier(event)) return undefined;
      const top = topSelectable(pick(s, s.design.strands, at, slop));
      if (!top) return undefined;
      const { hit, part } = top;
      if (part.kind === 'strand') return dragStrands(scene, part, hit.strand, at);
      if (part.kind === 'domain' && hit.domain) return dragDomains(scene, part, hit.domain, at);
      if (part.kind === 'strandEnd5p' || part.kind === 'strandEnd3p' || part.kind === 'domainEnd5p' || part.kind === 'domainEnd3p') {
        return isExtensionEnd(design, part) ? dragExtensionEnds(scene, part, at) : dragEnds(scene, part, at);
      }
      return undefined;
    },
    click,
    /** As in the Dart version, the hand is only over empty space, where dragging pans; over anything else there is an arrow. */
    hover(at, slop) {
      if (clipboard.pasting) {
        hoverPaste(scene(), at);
        hoverPencil(undefined, slop);
        hovering.part = hovering.address = undefined;
        return at && { cursor: 'default' };
      }
      hoverPencil(at, slop);
      hoverRope(at);
      const s = at && scene();
      const onBar = s && onSliceBar(s, group(), at, slop), hits = s && !onBar ? pick(s, s.design.strands, at, slop) : [];
      const hit = hits[0], { domain, offset } = hit ?? {};
      // the name of a domain can be past its ends
      hovering.address = domain && offset !== undefined && offset >= domain.start && offset < domain.end
        ? { helix: domain.helix, offset, forward: domain.forward } : s && !onBar ? onHelix(s, at) : undefined;
      hovering.part = isSelecting(app.state.editModes) ? topSelectable(hits)?.part : undefined;
      if (!s) return undefined;
      if (onBar) return { cursor: 'move' };
      if (verticalCrossoverAt(s, at, slop)) return { cursor: 'default', title: 'click to add a crossover' };
      if (hit) return { cursor: 'default', title: hitTooltip(hit) };
      const title = nameStarTooltip(s, at);
      const isOnHelix = pickHelixCircle(s, at, slop) !== undefined || onHelix(s, at);
      return title || isOnHelix ? { cursor: 'default', title } : undefined;
    },
    box(box, keys) { selectFound(keys, (s, strands, modes) => partsInBox(s, strands, box, modes, settings.selectionBoxIntersection)); },
    /** Of what is on top, in every edit mode and whatever the select modes, as in the Dart version. */
    menu(event, at, slop) {
      const s = scene();
      if (!s) return false;
      const hit = pick(s, s.design.strands, at, slop)[0];
      if (hit) return openMenu(event, menuForHit(hit));
      const idx = pickHelixCircle(s, at, slop) ?? onHelix(s, at)?.helix;
      return idx !== undefined && openMenu(event, helixMenu(idx));
    },
    keysReleased() {
      const finished = finishRope();
      if (!finished) return;
      const { corners, presses, keys } = finished;
      if (corners.length >= 3) selectFound(keys, (s, strands, modes) => partsInRope(s, strands, corners, modes, settings.selectionBoxIntersection));
      else for (const { at, slop } of presses) click(keys, at, slop);
    },
  };
}

/**
 * A press with the pencil on an empty row of a helix draws a strand from there. Elsewhere it starts nothing: a click on an
 * end or a faint crossover adds a crossover.
 */
function pressPencil(s: MainScene, at: Point, slop: number) {
  if (pencil.pending || verticalCrossoverAt(s, at, slop)) return undefined;
  // A part of a strand is over the rows of helices; its names and labels are not, as in the Dart version. Without the slop,
  // which reaches the strand on the other row when zoomed out.
  if (pick(s, s.design.strands, at, 0).some((hit) => hit.parts.length > 1)) return undefined;
  // where the strand would be drawn
  const address = onHelix(s, at);
  if (!address || domainsBetween(s.design, address.helix, address.forward, address.offset, address.offset + 1).length > 0) return undefined;
  return dragNewStrand(() => s, address);
}

/** The top part under the pointer that can be selected, and its hit. */
function topSelectable(hits: readonly Hit[]): { hit: Hit; part: Part } | undefined {
  const { design, selectModes } = app.state;
  if (!design) return undefined;
  for (const hit of hits) {
    if (!isStrandSelectable(design, selectModes, hit.strand)) continue;
    const part = hit.parts.find((p) => selectModes.has(modeOf(p.kind)));
    if (part) return { hit, part };
  }
  return undefined;
}

/**
 * Selects only `part`, after asking if that deselects as many objects as the user wants to be asked about. A click on the
 * background deselects nothing, so a click on another object is the way a large selection is lost by mistake.
 */
async function selectOnly(part: Part) {
  const { selection } = app.state, losing = selection.size - (selection.has(partKey(part)) ? 1 : 0);
  if (settings.warnDeselect && losing >= settings.warnDeselectCount) {
    const many = losing === selection.size ? `the ${losing === 1 ? 'object that is' : `${losing} objects that are`} selected now`
      : `${losing} of the ${selection.size} objects that are selected now`;
    const answer = await choose('Deselect?', `A click selects only what it is on, so this one deselects ${many}. To add to the selection instead, hold `
      + 'Ctrl or Shift while clicking.\n\nThis question can be asked about another number of objects, or not at all, under Edit → Copy/Paste/Select.',
    ['Deselect', 'Cancel']);
    if (answer !== 'Deselect') return;
  }
  app.dispatch({ type: 'select', parts: [part], how: 'only' });
}

function clickMain(hits: readonly Hit[], keys: Keys) {
  const { design, editModes } = app.state;
  if (!design) return;
  if (isSelecting(editModes)) {
    // A plain click selects only it, as the Dart version means to, though there it adds strands and domains to the selection.
    const top = topSelectable(hits);
    if (!top) return;
    if (toggles(keys) || keys.shiftKey) app.dispatch({ type: 'select', parts: [top.part], how: toggles(keys) ? 'toggle' : 'add' });
    else void selectOnly(top.part);
    return;
  }
  if (editModes.has('ligate')) {
    // the 5' or 3' end of a strand, but not the free end of an extension
    for (const { strand, parts } of hits) {
      const end = parts.find((p) => p.kind === 'strandEnd5p' || p.kind === 'strandEnd3p');
      if (!end) continue;
      const is5p = end.kind === 'strandEnd5p', ss = strand.substrands;
      if ((is5p ? ss[0] : ss.at(-1))?.type !== 'domain') return;
      app.dispatch({ type: 'ligate', end: { helix: end.helix, forward: end.forward, offset: end.offset, is5p } });
      return;
    }
    return;
  }
  // Only what is on top: as in the Dart version, an insertion or deletion keeps clicks from the domain under it, and an end
  // keeps nicks from it. Unlike there, an insertion or deletion can be added at an end.
  const hit = hits[0], top = hit?.parts[0];
  if (!hit || !top) return;
  if (editModes.has('insertion') && top.kind === 'insertion') return removeAt('removeInsertion', top);
  if (editModes.has('deletion') && top.kind === 'deletion') return removeAt('removeDeletion', top);
  if (editModes.has('nick')) {
    if (top.kind !== 'domain' || !hit.domain || hit.offset === undefined) return;
    // both pieces have at least 2 bases, as in the Dart version
    const { start, end, helix, forward } = hit.domain, { offset } = hit;
    if (start + 1 < offset && offset < end - 1) app.dispatch({ type: 'nick', helix, forward, offset });
    return;
  }
  // a crossover or loopout starts in the middle of the base next to it
  const on = top.kind === 'crossover' || top.kind === 'loopout' ? hits.find(({ strand, parts }) => strand === hit.strand && parts[0]!.kind === 'domain') : hit;
  if (!on?.domain || on.offset === undefined || !ON_DOMAIN.has(on.parts[0]!.kind)) return;
  const { start, end, helix, forward } = on.domain, allHelices = toggles(keys);
  // the round ends of the line, and the triangle of a 3' end, stick out of the domain a little
  const offset = Math.min(Math.max(on.offset, start), end - 1);
  if (editModes.has('insertion')) {
    app.dispatch({ type: 'addInsertion', helix, forward, offset, allHelices });
  } else if (editModes.has('deletion')) {
    app.dispatch({ type: 'addDeletion', helix, forward, offset, allHelices });
  }
}

/** Its line, and what is drawn at its ends, but not names and labels. */
const ON_DOMAIN: ReadonlySet<Part['kind']> = new Set(['domain', 'strandEnd5p', 'strandEnd3p', 'domainEnd5p', 'domainEnd3p']);

const removeAt = (type: 'removeInsertion' | 'removeDeletion', { helix, forward, offset }: Part) =>
  app.dispatch({ type, helix, forward, offset });

/** The side view, showing `group`. A box there selects the helices whose circles are entirely inside it. */
export function sidePointer(group: () => string): PointerHandler {
  const circles = () => (app.state.design ? sideCircles(app.state.design, group(), settings.invertY) : []);
  const helixAt = ([x, y]: Point, slop: number) => circles().findLast(({ cx, cy, r }) => Math.hypot(x - cx, y - cy) <= r + slop)?.helix.idx;
  return {
    boxes,
    click(event, at, slop) {
      if (app.state.editModes.has('pencil')) return clickSide(group(), at);
      clickHelix(helixAt(at, slop), event);
    },
    menu(event, at, slop) {
      const idx = helixAt(at, slop);
      return idx !== undefined && openMenu(event, helixMenu(idx));
    },
    hover(at, slop) {
      hoverSide(at);
      const { design, editModes } = app.state;
      if (!at || !design) return undefined;
      const idx = helixAt(at, slop);
      if (idx !== undefined) return { cursor: 'default', title: helixTooltip(design, design.helices.get(idx)!, settings) };
      const spot = editModes.has('pencil') ? newHelixSpot(design, group(), at, settings.invertY) : undefined;
      if (!spot || !isInCircle(spot, at)) return undefined;
      const { gridPosition: cell, position: p } = spot;
      return { cursor: 'default', title: cell ? `${cell.h}, ${cell.v}` : `(x, y) = ${p!.x.toFixed(2)}, ${p!.y.toFixed(2)}` };
    },
    box({ left, top, right, bottom }: Box, keys) {
      const inside = circles().filter(({ cx, cy, r }) => cx - r >= left && cx + r <= right && cy - r >= top && cy + r <= bottom);
      if (inside.length > 0) app.dispatch({ type: 'selectHelices', helices: inside.map((c) => c.helix.idx), how: toggles(keys) ? 'toggle' : 'add' });
    },
  };
}
