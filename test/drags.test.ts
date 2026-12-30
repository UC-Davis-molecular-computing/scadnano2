// Dragging in the main view: what the Drag that mainPointer's press returns does to the real store, the settings and
// the preview, for strands, domains, ends of domains, free ends of extensions and the slice bar. No canvas: the tests
// call move, drop and cancel as the canvas would.

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { dragging } from '../src/app/drags.svelte.ts';
import { mainPointer } from '../src/app/mouse.ts';
import { app } from '../src/app/store.svelte.ts';
import { baseCenter, NM_TO_SVG, placeHelices, type Point } from '../src/geometry/layout.ts';
import { INITIAL_STATE } from '../src/state/appState.ts';
import { createDesign, createGroup, createHelices } from '../src/state/createDesign.ts';
import type { Design, Domain, Extension, Strand } from '../src/state/design.ts';
import type { EditMode } from '../src/state/editModes.ts';
import { END_MODES, type Part, type SelectMode } from '../src/state/parts.ts';
import type { Drag } from '../src/view/canvas.svelte.ts';
import { crossoverCurve, extensionEnds, sliceBarRect, type MainScene } from '../src/view/drawMain.ts';
import { closestAddress, pick } from '../src/view/pick.ts';
import { settings } from '../src/view/settings.svelte.ts';
import { DEFAULT_VIEW_SETTINGS } from '../src/view/viewSettings.ts';
import { drawStrand } from './drawStrand.ts';

/**
 * Helix 0: A forward from 0 to 10, and B forward from 14 to 20. Helix 1: C reverse from 20 to 0. Helix 2: D forward from
 * 0 to 8 with an extension at its 3' end, and E forward from 12 to 16. Every helix goes to 30.
 */
const plain: Design = createDesign({
  helices: createHelices(3, 'square').map((helix) => ({ ...helix, maxOffset: 30 })), grid: 'square',
  strands: [
    drawStrand(0, 0).to(10).build(),
    drawStrand(0, 14).to(20).build(),
    drawStrand(1, 20).to(0).build(),
    drawStrand(2, 0).to(8).extension(5).build(),
    drawStrand(2, 12).to(16).build(),
  ],
});
const A: Part = { kind: 'strand', helix: 0, forward: true, offset: 0 };
const B: Part = { kind: 'strand', helix: 0, forward: true, offset: 14 };
const C: Part = { kind: 'strand', helix: 1, forward: false, offset: 19 };

/**
 * Helix 0: X forward from 0 to 8, crossing over to helix 1 going back from 8 to 0. Y forward on helix 0 from 12 to 20.
 * Helix 2 is empty.
 */
const crossing: Design = createDesign({
  helices: createHelices(3, 'square').map((helix) => ({ ...helix, maxOffset: 30 })), grid: 'square',
  strands: [drawStrand(0, 0).to(8).cross(1).to(0).build(), drawStrand(0, 12).to(20).build()],
});

/** Helix 0 in the default group and helix 1 in Group 2, each with a strand from 0 to 10. */
const twoGroups: Design = createDesign({
  groups: new Map([
    ['default_group', createGroup({ grid: 'square', helicesViewOrder: [0] })],
    ['Group 2', createGroup({ grid: 'square', helicesViewOrder: [1], position: { x: 0, y: 10, z: 0 } })],
  ]),
  helices: [
    { idx: 0, group: 'default_group', maxOffset: 30, gridPosition: { h: 0, v: 0 } },
    { idx: 1, group: 'Group 2', maxOffset: 30, gridPosition: { h: 0, v: 0 } },
  ],
  strands: [drawStrand(0, 0).to(10).build(), drawStrand(1, 0).to(10).build()],
});

/** As twoGroups' helix 0 alone, but in a group turned by a pitch of 30 degrees, with an extension at the 5' end. */
const pitched: Design = createDesign({
  groups: new Map([['default_group', createGroup({ grid: 'square', helicesViewOrder: [0], pitch: 30 })]]),
  helices: [{ idx: 0, group: 'default_group', maxOffset: 30, gridPosition: { h: 0, v: 0 } }],
  strands: [drawStrand(0, 0).extension(4, 2, 60).to(10).build()],
});

/** The scene of the design in the store, as the main view draws it, with the settings that the drags read. */
const current = (): MainScene => ({ design: app.state.design!, places: placeHelices(app.state.design!), settings });
/** The group shown in the side view. */
let shownGroup = 'default_group';
const main = mainPointer(() => app.state.design ? current() : undefined, () => shownGroup);

interface Keys { readonly ctrl?: boolean; readonly shift?: boolean }
const event = ({ ctrl = false, shift = false }: Keys = {}) =>
  ({ ctrlKey: ctrl, metaKey: false, shiftKey: shift, button: 0 }) as unknown as PointerEvent;

/** The middle of a base, on the page. */
const at = (helix: number, offset: number, forward: boolean): Point => {
  const place = current().places.get(helix)!;
  return place.placement.apply(...baseCenter(place.y, place.sizes.base, offset, forward));
};

const press = (point: Point, keys: Keys = {}): Drag | undefined => main.press!(event(keys), point, 0);
/** Presses, moves to each point in turn and drops. */
function drag(from: Point, ...to: Point[]): void {
  const d = press(from);
  expect(d).toBeDefined();
  for (const p of to) d!.move(p);
  d!.drop();
}

const selected = (): Part[] => [...app.state.selection.values()];
const strands = (): readonly Strand[] => app.state.design!.strands;
const domainsOf = (strand: Strand): Domain[] => strand.substrands.filter((ss): ss is Domain => ss.type === 'domain');
/** Helix, direction, start and end of each domain of a strand. */
const shape = (strand: Strand): [number, boolean, number, number][] =>
  domainsOf(strand).map(({ helix, forward, start, end }) => [helix, forward, start, end]);
const undoCount = (): number => app.state.undoRedo.undo.length;
const select = (...parts: Part[]): void => app.dispatch({ type: 'select', parts, how: 'only' });

function start(design: Design, selectModes?: readonly SelectMode[], editModes: readonly EditMode[] = ['select']): void {
  app.state = { ...INITIAL_STATE, editModes: new Set(editModes), ...(selectModes && { selectModes: new Set(selectModes) }) };
  app.dispatch({ type: 'loadDesign', design });
}

beforeEach(() => {
  Object.assign(settings, DEFAULT_VIEW_SETTINGS, {
    showModifications: false, showStrandNames: false, showStrandLabels: false, showDomainNames: false, showDomainLabels: false,
  });
  dragging.preview = undefined;
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('dragging strands', () => {
  beforeEach(() => start(plain));

  test('a press alone selects nothing; the first move selects only the pressed strand, which moves alone', () => {
    select(B, C);
    const d = press(at(0, 4, true))!;
    expect(new Set(selected())).toEqual(new Set([B, C]));
    d.move(at(0, 6, true));
    expect(selected()).toEqual([A]);
    expect(dragging.preview!.strands!.map(shape)).toEqual([[[0, true, 2, 12]]]);
    d.drop();
    expect(shape(strands()[0]!)).toEqual([[0, true, 2, 12]]);
    expect(shape(strands()[1]!)).toEqual([[0, true, 14, 20]]);
    expect(shape(strands()[2]!)).toEqual([[1, false, 0, 20]]);
  });

  test('a press on a selected strand moves all selected strands', () => {
    select(A, C);
    drag(at(0, 4, true), at(0, 6, true));
    expect(shape(strands()[0]!)).toEqual([[0, true, 2, 12]]);
    expect(shape(strands()[2]!)).toEqual([[1, false, 2, 22]]);
    expect(new Set(selected())).toEqual(new Set([
      { kind: 'strand', helix: 0, forward: true, offset: 2 }, { kind: 'strand', helix: 1, forward: false, offset: 21 },
    ]));
  });

  test('the preview is the strand shifted, allowed where it is free, gray where it overlaps a strand that stays', () => {
    const d = press(at(0, 4, true))!;
    d.move(at(0, 5, true));
    expect(dragging.preview).toEqual({ strands: [expect.anything()], allowed: true });
    expect(dragging.preview!.strands!.map(shape)).toEqual([[[0, true, 1, 11]]]);
    expect(dragging.preview!.strands![0]!.color).toEqual(strands()[0]!.color);
    // 6 to 16 would overlap B at 14
    d.move(at(0, 10, true));
    expect(dragging.preview!.allowed).toBe(false);
    expect(dragging.preview!.strands!.map(shape)).toEqual([[[0, true, 6, 16]]]);
    // past B: 21 to 31 goes past the end of the helix at 30, so the last preview stays
    d.move(at(0, 25, true));
    expect(dragging.preview!.strands!.map(shape)).toEqual([[[0, true, 6, 16]]]);
    d.move(at(0, 23, true));
    expect(dragging.preview).toMatchObject({ allowed: false });
    expect(dragging.preview!.strands!.map(shape)).toEqual([[[0, true, 19, 29]]]);
    // left of the start of the helix, the last preview stays too
    d.move(at(0, 3, true));
    expect(dragging.preview!.strands!.map(shape)).toEqual([[[0, true, 19, 29]]]);
    d.move(at(0, 6, true));
    expect(dragging.preview).toMatchObject({ allowed: true });
    expect(dragging.preview!.strands!.map(shape)).toEqual([[[0, true, 2, 12]]]);
    d.cancel();
  });

  test('moving the strands past the last helix keeps the last preview that was on the helices', () => {
    select(A, C);
    const d = press(at(0, 4, true))!;
    d.move(at(1, 4, true));
    expect(dragging.preview!.strands!.map(shape)).toEqual([[[1, true, 0, 10]], [[2, false, 0, 20]]]);
    // C would go to a fourth helix, which is not there
    d.move(at(2, 4, true));
    expect(dragging.preview!.strands!.map(shape)).toEqual([[[1, true, 0, 10]], [[2, false, 0, 20]]]);
    // as far below as that, helix 2 is still the nearest
    d.move([at(2, 4, true)[0], at(2, 4, true)[1] + 1000]);
    expect(dragging.preview!.strands!.map(shape)).toEqual([[[1, true, 0, 10]], [[2, false, 0, 20]]]);
    d.drop();
    expect(shape(strands()[0]!)).toEqual([[1, true, 0, 10]]);
    expect(shape(strands()[2]!)).toEqual([[2, false, 0, 20]]);
  });

  test('a pointer past the end of the helix moves the strand as far as the base at the end', () => {
    const [x, y] = at(0, 19, true), base = current().places.get(0)!.sizes.base;
    drag(at(0, 19, true), [x + 21 * base, y]);
    expect(shape(strands()[1]!)).toEqual([[0, true, 24, 30]]);
  });

  test('a drop that is allowed and moved commits one moveStrands, which undo takes back', () => {
    const before = app.state.design;
    drag(at(0, 4, true), at(0, 5, true), at(0, 7, true));
    expect(dragging.preview).toBeUndefined();
    expect(undoCount()).toBe(1);
    expect(shape(strands()[0]!)).toEqual([[0, true, 3, 13]]);
    app.dispatch({ type: 'undo', times: 1 });
    expect(app.state.design).toBe(before);
  });

  test('a drop where the strand overlaps another, or where it started, changes nothing', () => {
    drag(at(0, 4, true), at(0, 10, true));
    expect(undoCount()).toBe(0);
    expect(dragging.preview).toBeUndefined();
    drag(at(0, 4, true), at(0, 7, true), at(0, 4, true));
    expect(undoCount()).toBe(0);
    expect(shape(strands()[0]!)).toEqual([[0, true, 0, 10]]);
  });

  test('a drop back where it overlapped last, after a free place, changes nothing', () => {
    drag(at(0, 4, true), at(0, 5, true), at(0, 10, true));
    expect(undoCount()).toBe(0);
  });

  test('from the top row to the bottom row it turns around', () => {
    drag(at(0, 4, true), at(0, 4, false));
    expect(undoCount()).toBe(1);
    // pressed and moved to offset 4, so it keeps its offsets
    expect(shape(strands()[0]!)).toEqual([[0, false, 0, 10]]);
  });

  test('to another helix', () => {
    drag(at(0, 4, true), at(1, 6, true));
    expect(shape(strands()[0]!)).toEqual([[1, true, 2, 12]]);
    // onto the bottom row of helix 1, where C is, it is gray and does not drop
    drag(at(1, 4, true), at(1, 4, false));
    expect(shape(strands()[0]!)).toEqual([[1, true, 2, 12]]);
  });

  test('strands in several groups do nothing, and an alert says so when the button is released', () => {
    const alert = vi.fn();
    vi.stubGlobal('alert', alert);
    start(twoGroups);
    const one: Part = { kind: 'strand', helix: 1, forward: true, offset: 0 };
    select(A, one);
    const before = app.state;
    const d = press(at(0, 4, true))!;
    d.move(at(0, 6, true));
    d.move(at(0, 8, true));
    // not while the button is down, which would keep its release from the page
    expect(alert).not.toHaveBeenCalled();
    expect(dragging.preview).toBeUndefined();
    d.drop();
    expect(alert).toHaveBeenCalledTimes(1);
    expect(alert.mock.calls[0]![0]).toContain('same helix group');
    expect(app.state).toBe(before);
  });

  test('a strand in another group than the default one moves within its group', () => {
    start(twoGroups);
    drag(at(1, 4, true), at(1, 6, true));
    expect(shape(strands()[1]!)).toEqual([[1, true, 2, 12]]);
  });

  test('with dynamicallyUpdateHelices, the helices are made longer only on the drop, and undo makes them shorter', () => {
    settings.dynamicallyUpdateHelices = true;
    const d = press(at(1, 4, false))!;
    d.move(at(1, 16, false));
    // 12 to 32: past the end at 30, but allowed
    expect(dragging.preview).toMatchObject({ allowed: true });
    expect(dragging.preview!.strands!.map(shape)).toEqual([[[1, false, 12, 32]]]);
    expect(app.state.design!.helices.get(1)!.maxOffset).toBe(30);
    d.drop();
    expect(shape(strands()[2]!)).toEqual([[1, false, 12, 32]]);
    expect(app.state.design!.helices.get(1)!.maxOffset).toBe(32);
    expect(undoCount()).toBe(1);
    app.dispatch({ type: 'undo', times: 1 });
    expect(app.state.design!.helices.get(1)!.maxOffset).toBe(30);
  });

  test('without dynamicallyUpdateHelices, the strand cannot go past the end of the helix', () => {
    const before = app.state.design;
    drag(at(1, 4, false), at(1, 16, false));
    expect(app.state.design).toBe(before);
    expect(app.state.design!.helices.get(1)!.maxOffset).toBe(30);
  });

  test('the setting is read at the press', () => {
    const d = press(at(1, 4, false))!;
    settings.dynamicallyUpdateHelices = true;
    d.move(at(1, 16, false));
    d.drop();
    expect(app.state.design!.helices.get(1)!.maxOffset).toBe(30);
  });

  test('cancel clears the preview and changes nothing', () => {
    const d = press(at(0, 4, true))!;
    d.move(at(0, 6, true));
    expect(dragging.preview).toBeDefined();
    const before = app.state;
    d.cancel();
    expect(dragging.preview).toBeUndefined();
    expect(app.state).toBe(before);
  });
});

describe('dragging domains', () => {
  const X0: Part = { kind: 'domain', helix: 0, forward: true, offset: 0 };
  const X1: Part = { kind: 'domain', helix: 1, forward: false, offset: 7 };
  beforeEach(() => start(crossing, ['domain']));

  test('only the selected domain moves; the rest of the strand stays', () => {
    const d = press(at(0, 3, true))!;
    d.move(at(0, 5, true));
    expect(selected()).toEqual([X0]);
    expect(dragging.preview).toMatchObject({ allowed: true });
    expect(dragging.preview!.domains!.map(({ domain, strand }) => [domain.start, domain.end, strand === strands()[0]]))
      .toEqual([[2, 10, true]]);
    d.drop();
    expect(shape(strands()[0]!)).toEqual([[0, true, 2, 10], [1, false, 0, 8]]);
    expect(undoCount()).toBe(1);
    // one domain is left unselected
    expect(selected()).toEqual([]);
  });

  test('overlapping a domain that stays is not allowed, and does not drop', () => {
    const d = press(at(0, 3, true))!;
    d.move(at(0, 8, true));
    // 5 to 13 overlaps Y at 12
    expect(dragging.preview).toMatchObject({ allowed: false });
    expect(dragging.preview!.domains!.map(({ domain }) => [domain.start, domain.end])).toEqual([[5, 13]]);
    d.drop();
    expect(undoCount()).toBe(0);
    expect(dragging.preview).toBeUndefined();
  });

  test('past the end of the helix the last preview stays', () => {
    const d = press(at(0, 3, true))!;
    d.move(at(0, 5, true));
    // Y is moving too, so it does not block; 26 to 34 is past the end at 30
    d.move(at(0, 29, true));
    expect(dragging.preview!.domains!.map(({ domain }) => [domain.start, domain.end])).toEqual([[2, 10]]);
    d.drop();
    expect(shape(strands()[0]!)).toEqual([[0, true, 2, 10], [1, false, 0, 8]]);
  });

  test('a pointer past the start of the helix moves the domain as far as the base at the start', () => {
    // pressed at the 5' end of Y, at 12, and moved 22 bases left: as if to offset 0
    const [x, y] = at(0, 12, true), base = current().places.get(0)!.sizes.base;
    const d = press(at(0, 12, true))!;
    d.move([x - 22 * base, y]);
    // there it is on X
    expect(dragging.preview).toMatchObject({ allowed: false });
    expect(dragging.preview!.domains!.map(({ domain }) => [domain.start, domain.end])).toEqual([[0, 8]]);
    d.cancel();
  });

  test('more than one domain move together and stay selected in their new places', () => {
    select(X0, X1);
    drag(at(0, 3, true), at(1, 3, true));
    // one helix down: X0 to helix 1, X1 to helix 2
    expect(shape(strands()[0]!)).toEqual([[1, true, 0, 8], [2, false, 0, 8]]);
    expect(new Set(selected())).toEqual(new Set([
      { kind: 'domain', helix: 1, forward: true, offset: 0 }, { kind: 'domain', helix: 2, forward: false, offset: 7 },
    ]));
  });

  test('cancel clears the preview and changes nothing', () => {
    const d = press(at(0, 3, true))!;
    d.move(at(0, 5, true));
    const before = app.state;
    d.cancel();
    expect(dragging.preview).toBeUndefined();
    expect(app.state).toBe(before);
  });

  test('domains in several groups do nothing, and an alert says so when the button is released', () => {
    const alert = vi.fn();
    vi.stubGlobal('alert', alert);
    start(twoGroups, ['domain']);
    select({ kind: 'domain', helix: 0, forward: true, offset: 0 }, { kind: 'domain', helix: 1, forward: true, offset: 0 });
    const before = app.state;
    const d = press(at(0, 4, true))!;
    d.move(at(0, 6, true));
    expect(alert).not.toHaveBeenCalled();
    expect(dragging.preview).toBeUndefined();
    d.drop();
    expect(alert).toHaveBeenCalledTimes(1);
    expect(app.state).toBe(before);
  });
});

describe('dragging ends of domains', () => {
  const end3pA: Part = { kind: 'strandEnd3p', helix: 0, forward: true, offset: 9 };
  const end3pB: Part = { kind: 'strandEnd3p', helix: 0, forward: true, offset: 19 };
  beforeEach(() => start(plain, END_MODES));

  test('dragging the 3\' end of a domain makes it longer or shorter', () => {
    drag(at(0, 9, true), at(0, 11, true));
    expect(shape(strands()[0]!)).toEqual([[0, true, 0, 12]]);
    expect(undoCount()).toBe(1);
    // the edit clears the selection, and one end is not selected again
    expect(selected()).toEqual([]);
    drag(at(0, 11, true), at(0, 6, true));
    expect(shape(strands()[0]!)).toEqual([[0, true, 0, 7]]);
  });

  test('dragging the 5\' end of a domain moves its start', () => {
    drag(at(0, 14, true), at(0, 12, true));
    expect(shape(strands()[1]!)).toEqual([[0, true, 12, 20]]);
  });

  test('the end stops before the nearest end that stays, and the preview shows where', () => {
    const d = press(at(0, 9, true))!;
    d.move(at(0, 20, true));
    expect(selected()).toEqual([end3pA]);
    expect(dragging.preview).toMatchObject({ allowed: true });
    const { ends } = dragging.preview!;
    expect(ends).toHaveLength(1);
    expect(ends![0]!.end).toEqual({ i: 0, is5p: false });
    // B starts at 14
    expect(shape(ends![0]!.strand)).toEqual([[0, true, 0, 14]]);
    d.drop();
    expect(shape(strands()[0]!)).toEqual([[0, true, 0, 14]]);
  });

  test('several selected ends move together, each capped, and stay selected', () => {
    select(end3pA, end3pB);
    const d = press(at(0, 9, true))!;
    d.move(at(0, 22, true));
    // A stops at 13, before B; B goes by 13 to 32, so it stops at the end of the helix, 29
    expect(dragging.preview!.ends!.map(({ strand }) => shape(strand)[0])).toEqual([[0, true, 0, 14], [0, true, 14, 30]]);
    d.drop();
    expect(shape(strands()[0]!)).toEqual([[0, true, 0, 14]]);
    expect(shape(strands()[1]!)).toEqual([[0, true, 14, 30]]);
    expect(undoCount()).toBe(1);
    expect(new Set(selected())).toEqual(new Set([{ ...end3pA, offset: 13 }, { ...end3pB, offset: 29 }]));
  });

  test('an end does not stop at a selected end that moves with it', () => {
    // A's 3' end at 9 and B's 5' end at 14, moved right by 6: B's start stops before B's 3' end at 19, and A's end stops
    // only before B's new start
    select(end3pA, { kind: 'strandEnd5p', helix: 0, forward: true, offset: 14 });
    const d = press(at(0, 9, true))!;
    d.move(at(0, 15, true));
    expect(dragging.preview!.ends!.map(({ strand }) => shape(strand)[0])).toEqual([[0, true, 0, 16], [0, true, 18, 20]]);
    d.drop();
    expect(shape(strands()[0]!)).toEqual([[0, true, 0, 16]]);
    expect(shape(strands()[1]!)).toEqual([[0, true, 18, 20]]);
  });

  test('a selected free end of an extension does not move with ends of domains', () => {
    const freeD: Part = { kind: 'strandEnd3p', helix: 2, forward: true, offset: 7 };
    select(end3pA, freeD);
    const d = press(at(0, 9, true))!;
    d.move(at(0, 11, true));
    expect(dragging.preview!.ends!.map(({ strand }) => shape(strand)[0])).toEqual([[0, true, 0, 12]]);
    d.drop();
    expect(shape(strands()[0]!)).toEqual([[0, true, 0, 12]]);
    expect(strands()[3]).toBe(plain.strands[3]);
  });

  test('the 3\' end stops before the 5\' end of its own domain', () => {
    drag(at(0, 9, true), at(0, 0, true));
    expect(shape(strands()[0]!)).toEqual([[0, true, 0, 2]]);
  });

  test('both ends of a domain selected move the whole domain', () => {
    select({ kind: 'strandEnd5p', helix: 0, forward: true, offset: 0 }, end3pA);
    drag(at(0, 9, true), at(0, 12, true));
    expect(shape(strands()[0]!)).toEqual([[0, true, 3, 13]]);
  });

  test('in the domain end modes, the ends of the domains inside a strand move too', () => {
    start(crossing, END_MODES);
    // the 3' end of X's first domain, where it crosses over
    const end: Part = { kind: 'domainEnd3p', helix: 0, forward: true, offset: 7 };
    expect(pick(current(), [strands()[0]!], at(0, 7, true), 0)[0]!.parts.map((p) => p.kind)).toContain('domainEnd3p');
    select(end);
    drag(at(0, 7, true), at(0, 9, true));
    expect(shape(strands()[0]!)).toEqual([[0, true, 0, 10], [1, false, 0, 8]]);
  });

  test('a drop where nothing moved, or a cancel, changes nothing', () => {
    const before = app.state.design;
    const d = press(at(0, 9, true))!;
    d.move(at(0, 11, true));
    d.move(at(0, 9, true));
    expect(shape(dragging.preview!.ends![0]!.strand)).toEqual([[0, true, 0, 10]]);
    d.drop();
    expect(app.state.design).toBe(before);
    const e = press(at(0, 9, true))!;
    e.move(at(0, 12, true));
    e.cancel();
    expect(dragging.preview).toBeUndefined();
    expect(app.state.design).toBe(before);
  });

  test('a first move that stays on the base of the end shows the end where it is, and the drop changes nothing', () => {
    const before = app.state.design, [x, y] = at(0, 9, true), base = current().places.get(0)!.sizes.base;
    const d = press([x - base / 4, y])!;
    d.move([x + base / 4, y]);
    expect(dragging.preview).toMatchObject({ allowed: true });
    expect(shape(dragging.preview!.ends![0]!.strand)).toEqual([[0, true, 0, 10]]);
    d.drop();
    expect(app.state.design).toBe(before);
  });

  test('a pointer on another helix moves the end by the offset across from it', () => {
    drag(at(0, 9, true), at(2, 11, false));
    expect(shape(strands()[0]!)).toEqual([[0, true, 0, 12]]);
  });
});

describe('dragging free ends of extensions', () => {
  beforeEach(() => start(plain, END_MODES));

  /** The extension of strand `s`, which is substrand `i`, and where its free end is, on the page. */
  const freeEnd = (s: number, i: number): Point => extensionEnds(current(), strands()[s]!, i)!.free;
  const expectNear = ([x, y]: Point, [ex, ey]: Point) => {
    expect(x).toBeCloseTo(ex, 6);
    expect(y).toBeCloseTo(ey, 6);
  };

  test('the free end lands under the pointer', () => {
    const free = freeEnd(3, 1), to: Point = [free[0] + 30, free[1] - 12];
    expect(pick(current(), [strands()[3]!], free, 0)[0]!.parts[0]!.kind).toBe('strandEnd3p');
    const d = press(free)!;
    d.move([free[0] + 5, free[1] + 5]);
    d.move(to);
    const shown = dragging.preview!.extensions!;
    expect(shown).toHaveLength(1);
    expectNear(extensionEnds(current(), shown[0]!.strand, shown[0]!.i)!.free, to);
    d.drop();
    expectNear(freeEnd(3, 1), to);
    const extension = strands()[3]!.substrands[1] as Extension;
    expect(extension.numBases).toBe(5);
    expect(extension.displayAngle).toBeGreaterThan(-180);
    expect(extension.displayAngle).toBeLessThanOrEqual(180);
    expect(undoCount()).toBe(1);
    expect(selected()).toEqual([]);
  });

  test('a press off the free end moves the free end by as much as the pointer', () => {
    const free = freeEnd(3, 1), pressed: Point = [free[0] + 1, free[1] - 1];
    const d = press(pressed)!;
    d.move([pressed[0] - 20, pressed[1] + 25]);
    d.drop();
    expectNear(freeEnd(3, 1), [free[0] - 20, free[1] + 25]);
  });

  test('in a group with a pitch, the free end also lands under the pointer', () => {
    start(pitched, END_MODES);
    const free = freeEnd(0, 0), to: Point = [free[0] - 15, free[1] - 20];
    expect(pick(current(), [strands()[0]!], free, 0)[0]!.parts[0]!.kind).toBe('strandEnd5p');
    drag(free, to);
    expectNear(freeEnd(0, 0), to);
  });

  test('several free ends move in one undo step and stay selected', () => {
    const withTwo: Design = { ...plain, strands: [...plain.strands, drawStrand(1, 25).extension(3).to(28).build()] };
    start(withTwo, END_MODES); // F: forward from 25 to 28 on helix 1, with an extension at its 5' end
    const ends: Part[] = [
      { kind: 'strandEnd3p', helix: 2, forward: true, offset: 7 }, { kind: 'strandEnd5p', helix: 1, forward: true, offset: 25 },
    ];
    select(...ends);
    const [freeD, freeF] = [freeEnd(3, 1), freeEnd(5, 0)];
    drag(freeD, [freeD[0] + 10, freeD[1] + 10]);
    expectNear(freeEnd(3, 1), [freeD[0] + 10, freeD[1] + 10]);
    expectNear(freeEnd(5, 0), [freeF[0] + 10, freeF[1] + 10]);
    expect(undoCount()).toBe(1);
    expect(new Set(selected())).toEqual(new Set(ends));
    app.dispatch({ type: 'undo', times: 1 });
    expectNear(freeEnd(3, 1), freeD);
    expectNear(freeEnd(5, 0), freeF);
  });

  test('cancel clears the preview and changes nothing', () => {
    const free = freeEnd(3, 1), before = app.state.design;
    const d = press(free)!;
    d.move([free[0] + 10, free[1]]);
    expect(dragging.preview).toBeDefined();
    d.cancel();
    expect(dragging.preview).toBeUndefined();
    expect(app.state.design).toBe(before);
  });
});

describe('dragging the slice bar', () => {
  beforeEach(() => {
    start(plain);
    settings.showSliceBar = true;
  });

  /** The middle of the slice bar, or of its bar at another offset, on the page. */
  const barAt = (offset?: number): Point => {
    const bar = sliceBarRect(current(), 'default_group')!;
    const x = offset === undefined ? bar.left + bar.width / 2 : (offset + 0.5) * bar.base;
    return bar.place.placement.apply(x, bar.top + bar.height / 2);
  };

  test.each<EditMode>(['select', 'pencil', 'nick'])('a press on it in the %s mode starts dragging it', (mode) => {
    start(plain, undefined, [mode]);
    const d = press(barAt());
    expect(d).toBeDefined();
    d!.move(barAt(12));
    expect(settings.sliceBarOffset).toBe(12);
    d!.move(barAt(5));
    expect(settings.sliceBarOffset).toBe(5);
    d!.drop();
    expect(settings.sliceBarOffset).toBe(5);
    expect(app.state.design).toBe(plain);
    expect(undoCount()).toBe(0);
  });

  test('the offset stays within the offsets of the group', () => {
    const d = press(barAt())!;
    d.move(barAt(100));
    expect(settings.sliceBarOffset).toBe(29);
    d.move(barAt(-20));
    expect(settings.sliceBarOffset).toBe(0);
  });

  test('cancel puts it back', () => {
    settings.sliceBarOffset = 3;
    const d = press(barAt())!;
    d.move(barAt(12));
    expect(settings.sliceBarOffset).toBe(12);
    d.cancel();
    expect(settings.sliceBarOffset).toBe(3);
  });

  test('it is over strands: a press on it at a strand drags the bar, and a click there selects nothing', () => {
    // the bar is at offset 0, over A
    const d = press(barAt())!;
    d.move(barAt(2));
    expect(settings.sliceBarOffset).toBe(2);
    d.drop();
    main.click!(event(), barAt(2), 0);
    expect(selected()).toEqual([]);
  });

  test('a press a base or two beside it drags the strand there instead', () => {
    settings.sliceBarOffset = 5;
    const d = press(at(0, 3, true))!;
    d.move(at(0, 6, true));
    d.drop();
    expect(settings.sliceBarOffset).toBe(5);
    expect(shape(strands()[0]!)).toEqual([[0, true, 3, 13]]);
  });

  test('a press within the slop of its side drags it; one just outside the slop drags the strand there', () => {
    settings.sliceBarOffset = 5;
    const bar = sliceBarRect(current(), 'default_group')!, [x, y] = at(0, 5, true);
    // a quarter of a base left of the bar, over A at offset 4
    const beside: Point = [x - 0.75 * bar.base, y];
    const onBar = main.press!(event(), beside, bar.base / 2)!;
    onBar.move(barAt(8));
    expect(settings.sliceBarOffset).toBe(8);
    onBar.drop();
    settings.sliceBarOffset = 5;
    const onStrand = main.press!(event(), beside, bar.base / 8)!;
    onStrand.move(at(0, 8, true));
    expect(settings.sliceBarOffset).toBe(5);
    expect(dragging.preview!.strands!.map(shape)).toEqual([[[0, true, 4, 14]]]);
    onStrand.cancel();
  });

  test('when it is hidden, a press there drags the strand under it', () => {
    settings.showSliceBar = false;
    const point = at(0, 0, true);
    drag(point, at(0, 2, true));
    expect(settings.sliceBarOffset).toBeUndefined();
    expect(shape(strands()[0]!)).toEqual([[0, true, 2, 12]]);
  });
});

describe('fixes found in review', () => {
  test('with dynamicallyUpdateHelices, a press on an extension past the end of its helix does not make the strand jump', () => {
    // D's extension, at its 3' end on helix 2, points right; G ends at the end of helix 0 with one that goes past it
    const pastEnd: Design = { ...plain, strands: [...plain.strands, drawStrand(0, 25).to(30).extension(5, 3, 0).build()] };
    start(pastEnd);
    settings.dynamicallyUpdateHelices = true;
    const free = extensionEnds(current(), strands()[5]!, 1)!.free;
    const pressAt: Point = [free[0] - 5, free[1]];
    const d = press(pressAt)!;
    // two bases to the right of the press, wherever the press was
    d.move([pressAt[0] + 2 * 10.0, pressAt[1]]);
    d.drop();
    expect(shape(strands()[5]!)).toEqual([[0, true, 27, 32]]);
    expect(app.state.design!.helices.get(0)!.maxOffset).toBe(32);
  });

  test('an undo during a drag stops it: the preview goes, and the drop changes nothing', () => {
    start(plain);
    drag(at(0, 16, true), at(0, 18, true)); // B moves from 14..20 to 16..22
    const d = press(at(0, 18, true))!;
    d.move(at(0, 20, true));
    expect(dragging.preview).toBeDefined();
    app.dispatch({ type: 'undo', times: 1 });
    const undone = app.state;
    d.move(at(0, 22, true));
    expect(dragging.preview).toBeUndefined();
    d.drop();
    expect(app.state).toBe(undone);
  });

  test('releasing a free end of an extension where it was pressed changes nothing', () => {
    start(plain, END_MODES);
    const free = extensionEnds(current(), strands()[3]!, 1)!.free;
    const d = press(free)!;
    d.move([free[0] + 13, free[1] - 7]);
    d.move(free);
    d.drop();
    expect(undoCount()).toBe(0);
  });

  test('in the domain mode, a press on the 3\' end of a domain drags the domain', () => {
    start(plain, ['domain']);
    // B goes from 14 to 20, so its 3' end is on base 19, under the end's triangle
    drag(at(0, 19, true), at(0, 22, true));
    expect(shape(strands()[1]!)).toEqual([[0, true, 17, 23]]);
  });
});

describe('presses that start no drag', () => {
  beforeEach(() => start(plain));

  test('in an edit mode that does not select', () => {
    start(plain, undefined, ['pencil']);
    expect(press(at(0, 4, true))).toBeUndefined();
  });

  test('with Shift or Ctrl held', () => {
    expect(press(at(0, 4, true), { shift: true })).toBeUndefined();
    expect(press(at(0, 4, true), { ctrl: true })).toBeUndefined();
  });

  test('on empty space', () => {
    expect(press(at(0, 25, true))).toBeUndefined();
    expect(press(at(0, 4, false))).toBeUndefined();
  });

  test('on a part whose select mode is off', () => {
    start(plain, ['domain']);
    // the free end of D's extension is not a domain
    expect(press(extensionEnds(current(), strands()[3]!, 1)!.free)).toBeUndefined();
  });

  test('on a crossover', () => {
    start(crossing, ['crossover', 'loopout']);
    const strand = strands()[0]!, [prev, next] = domainsOf(strand);
    const [p0, p1, p2, p3] = crossoverCurve(current(), prev!, next!)!;
    // the middle of the curve, put on the page
    const mid = (k: 0 | 1) => (p0[k] + 3 * p1[k] + 3 * p2[k] + p3[k]) / 8;
    const point = current().places.get(0)!.placement.apply(mid(0), mid(1));
    expect(pick(current(), [strand], point, 0)[0]!.parts[0]!.kind).toBe('crossover');
    expect(press(point)).toBeUndefined();
  });

  test('but in the strand mode, a press on a crossover drags its strand', () => {
    start(crossing, ['crossover', 'loopout']);
    const strand = strands()[0]!, [prev, next] = domainsOf(strand);
    const [p0, p1, p2, p3] = crossoverCurve(current(), prev!, next!)!;
    const mid = (k: 0 | 1) => (p0[k] + 3 * p1[k] + 3 * p2[k] + p3[k]) / 8;
    const point = current().places.get(0)!.placement.apply(mid(0), mid(1));
    start(crossing, ['strand']);
    drag(point, [point[0] + 2 * current().places.get(0)!.sizes.base, point[1]]);
    expect(shape(strands()[0]!)).toEqual([[0, true, 2, 10], [1, false, 2, 10]]);
  });

  test('with no design', () => {
    app.state = INITIAL_STATE;
    expect(press([0, 0])).toBeUndefined();
  });
});

describe('closestAddress', () => {
  beforeEach(() => start(plain));
  const base = () => current().places.get(0)!.sizes.base;

  test('is the base under a point on a helix, in the top or bottom row', () => {
    const places = current().places.values();
    expect(closestAddress(places, base(), at(1, 7, false))).toEqual({ helix: 1, forward: false, offset: 7 });
    expect(closestAddress(current().places.values(), base(), at(2, 0, true))).toEqual({ helix: 2, forward: true, offset: 0 });
  });

  test('is on the nearest helix, kept within its offsets unless beyondEnds', () => {
    const [x, y] = at(0, 3, true);
    const far: Point = [x + 40 * base(), y - 500];
    expect(closestAddress(current().places.values(), base(), far)).toEqual({ helix: 0, forward: true, offset: 29 });
    expect(closestAddress(current().places.values(), base(), far, true)).toEqual({ helix: 0, forward: true, offset: 43 });
    const left: Point = [x - 10 * base(), at(2, 3, false)[1] + 500];
    expect(closestAddress(current().places.values(), base(), left)).toEqual({ helix: 2, forward: false, offset: 0 });
    expect(closestAddress(current().places.values(), base(), left, true)).toEqual({ helix: 2, forward: false, offset: -7 });
  });

  test('is on the helix whose rectangle is nearest, counting how far past its end the point is', () => {
    // helix 0 ends at 10 and helix 1 at 30: right of the end of helix 0, at its height, helix 1 is nearer
    start(createDesign({
      helices: createHelices(2, 'square').map((helix) => ({ ...helix, maxOffset: helix.idx === 0 ? 10 : 30 })), grid: 'square',
    }));
    const [x, y] = at(0, 0, true), b = base();
    expect(closestAddress(current().places.values(), b, [x + 25 * b, y])).toEqual({ helix: 1, forward: true, offset: 25 });
    expect(closestAddress(current().places.values(), b, [x + 11 * b, y])).toEqual({ helix: 0, forward: true, offset: 9 });
  });

  test('counts how far before the start of each helix the point is, from its own minOffset', () => {
    // helix 0 starts at 0 and helix 1 at -20: left of the start of helix 0, at its height, helix 1 is nearer
    start(createDesign({
      helices: createHelices(2, 'square').map((helix) => ({ ...helix, minOffset: helix.idx === 0 ? 0 : -20, maxOffset: 10 })),
      grid: 'square',
    }));
    const [x, y] = at(0, 0, true), b = base();
    expect(closestAddress(current().places.values(), b, [x - 15 * b, y])).toEqual({ helix: 1, forward: true, offset: -15 });
    expect(closestAddress(current().places.values(), b, [x - b, y])).toEqual({ helix: 0, forward: true, offset: 0 });
  });

  test('halfway between two helices it is on the first', () => {
    const [p0, p1] = [current().places.get(0)!, current().places.get(1)!], b = base();
    const y = (p0.y + 2 * b + p1.y) / 2;
    // the point is as far from both
    expect(y - (p0.y + 2 * b)).toBe(p1.y - y);
    const point = p0.placement.apply(5.5 * b, y);
    expect(closestAddress(current().places.values(), b, point)).toEqual({ helix: 0, forward: false, offset: 5 });
  });

  test('is on one of the places given', () => {
    const only = [current().places.get(2)!];
    expect(closestAddress(only, base(), at(0, 5, false))).toEqual({ helix: 2, forward: true, offset: 5 });
    expect(closestAddress([], base(), at(0, 5, false))).toBeUndefined();
  });
});

describe('moving a helix group', () => {
  /** twoGroups with Group 2 turned and moved in x too, which moving it in the main view keeps. */
  const design: Design = {
    ...twoGroups,
    groups: new Map([...twoGroups.groups].map(([name, g]) => [name, name === 'Group 2' ? { ...g, pitch: 30, position: { x: 3, y: 10, z: -1 } } : g])),
  };
  const group = (name = 'Group 2') => app.state.design!.groups.get(name)!;
  beforeEach(() => { start(design, undefined, ['moveGroup']); shownGroup = 'Group 2'; });
  afterEach(() => { shownGroup = 'default_group'; });
  const by = ([x, y]: Point, dx: number, dy: number): Point => [x + dx, y + dy];

  test.each<Keys>([{ shift: true }, { ctrl: true }])('with %o held, a drag from anywhere moves the group shown in the side view by as much as the pointer', (keys) => {
    // over a strand of the other group
    const from = at(0, 5, true), before = at(1, 5, true), d = press(from, keys)!;
    d.move(by(from, 9, 9));
    d.move(by(from, 2 * NM_TO_SVG, -3 * NM_TO_SVG));
    expect(group()).toBe(design.groups.get('Group 2'));
    d.drop();
    expect(dragging.preview).toBeUndefined();
    const { x, y, z } = group().position;
    expect([x, y, z].map((v) => +v.toFixed(9))).toEqual([3, 7, 1]);
    expect(group().pitch).toBe(30);
    expect(group('default_group')).toEqual(design.groups.get('default_group'));
    const after = at(1, 5, true);
    expect(after[0] - before[0]).toBeCloseTo(2 * NM_TO_SVG, 6);
    expect(after[1] - before[1]).toBeCloseTo(-3 * NM_TO_SVG, 6);
    expect(undoCount()).toBe(1);
    app.dispatch({ type: 'undo', times: 1 });
    expect(group().position).toEqual({ x: 3, y: 10, z: -1 });
  });

  test('with an inverted y-axis, moving it up increases its y', () => {
    settings.invertY = true;
    try {
      const from: Point = [0, 0], d = press(from, { shift: true })!;
      d.move(by(from, 0, -3 * NM_TO_SVG));
      const [place] = dragging.preview!.helices!.places.values();
      expect(place!.placement.dy).toBeCloseTo(-13 * NM_TO_SVG, 6);
      d.drop();
      expect(group().position.y).toBeCloseTo(13, 9);
    } finally { settings.invertY = false; }
  });

  test('the preview has the helices of that group only, at the place where the drop puts them, and which are selected', () => {
    app.dispatch({ type: 'selectHelices', helices: [1], how: 'add' });
    const from: Point = [0, 0], d = press(from, { shift: true })!;
    expect(dragging.preview).toBeUndefined();
    d.move([50, 70]);
    const { helices, allowed } = dragging.preview!;
    expect(allowed).toBe(true);
    expect([...helices!.places.keys()]).toEqual([1]);
    expect(helices!.selected).toEqual(new Set([1]));
    const shown = helices!.places.get(1)!;
    d.drop();
    const placed = current().places.get(1)!;
    expect(shown.y).toBe(placed.y);
    for (const [x, y] of [[0, 0], [100, 20]] as const) {
      const a = shown.placement.apply(x, y), b = placed.placement.apply(x, y);
      expect(a[0]).toBeCloseTo(b[0], 6);
      expect(a[1]).toBeCloseTo(b[1], 6);
    }
  });

  test('without a key held, or in another mode, nothing moves', () => {
    expect(press(at(1, 5, true))).toBeUndefined();
    start(design, undefined, ['select']);
    expect(press(at(1, 5, true), { shift: true })).toBeUndefined();
  });

  test('a drop where it started, Escape, and an edit during the drag change nothing', () => {
    let d = press([0, 0], { shift: true })!;
    d.move([50, 0]);
    d.move([0, 0]);
    d.drop();
    expect(undoCount()).toBe(0);
    d = press([0, 0], { shift: true })!;
    d.move([50, 0]);
    d.cancel();
    expect(dragging.preview).toBeUndefined();
    expect(undoCount()).toBe(0);
    d = press([0, 0], { shift: true })!;
    d.move([50, 0]);
    app.dispatch({ type: 'nick', helix: 0, forward: true, offset: 5 });
    d.move([60, 0]);
    expect(dragging.preview).toBeUndefined();
    d.drop();
    expect(group().position).toEqual({ x: 3, y: 10, z: -1 });
  });

  test('a group without helices only gives an alert, when the button is released', () => {
    const alert = vi.fn();
    vi.stubGlobal('alert', alert);
    start({ ...design, groups: new Map([...design.groups, ['empty', createGroup({ grid: 'square', helicesViewOrder: [] })]]) }, undefined, ['moveGroup']);
    shownGroup = 'empty';
    const d = press([0, 0], { shift: true })!;
    d.move([50, 0]);
    d.move([60, 0]);
    expect(alert).not.toHaveBeenCalled();
    expect(dragging.preview).toBeUndefined();
    d.drop();
    expect(alert).toHaveBeenCalledOnce();
    expect(undoCount()).toBe(0);
  });

  test('the cursor is a crosshair with a key held', () => {
    expect(main.crosshair!(event({ shift: true }))).toBe(true);
    expect(main.crosshair!(event())).toBe(false);
  });
});
