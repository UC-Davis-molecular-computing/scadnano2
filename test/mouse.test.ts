// What clicks and selection boxes in the main and side views do to the real store, by the edit and select modes.

import { beforeEach, describe, expect, test } from 'vitest';
import { dialogs } from '../src/app/dialog.svelte.ts';
import { hovering } from '../src/app/hover.svelte.ts';
import { mainPointer, sidePointer } from '../src/app/mouse.ts';
import { app } from '../src/app/store.svelte.ts';
import { baseCenter, placeHelices, type Point } from '../src/geometry/layout.ts';
import { INITIAL_STATE } from '../src/state/appState.ts';
import { createDesign, createGroup, createHelices } from '../src/state/createDesign.ts';
import { DEFAULT_GEOMETRY, type Design, type Domain } from '../src/state/design.ts';
import type { EditMode } from '../src/state/editModes.ts';
import type { Part, SelectMode } from '../src/state/parts.ts';
import type { Box } from '../src/view/canvas.svelte.ts';
import { extensionEnds, type MainScene } from '../src/view/drawMain.ts';
import { sideCircles } from '../src/view/drawSide.ts';
import { pick, pickHelixCircle } from '../src/view/pick.ts';
import { settings as appSettings } from '../src/view/settings.svelte.ts';
import { DEFAULT_VIEW_SETTINGS } from '../src/view/viewSettings.ts';
import { drawStrand } from './drawStrand.ts';

const settings = {
  ...DEFAULT_VIEW_SETTINGS, showModifications: false,
  showStrandNames: false, showStrandLabels: false, showDomainNames: false, showDomainLabels: false,
};

/**
 * Helix 0: A forward from 0 to 10, and B right after it to 20. Helix 1: C reverse from 20 to 0. Helix 2: D forward from
 * 0 to 8 with an extension at its 3' end, and E right after it to 16.
 */
const plain: Design = createDesign({
  helices: createHelices(3, 'square').map((helix) => ({ ...helix, maxOffset: 30 })), grid: 'square',
  strands: [
    drawStrand(0, 0).to(10).build(),
    drawStrand(0, 10).to(20).build(),
    drawStrand(1, 20).to(0).build(),
    drawStrand(2, 0).to(8).extension(5).build(),
    drawStrand(2, 8).to(16).build(),
  ],
});
const A: Part = { kind: 'strand', helix: 0, forward: true, offset: 0 };
const B: Part = { kind: 'strand', helix: 0, forward: true, offset: 10 };
const C: Part = { kind: 'strand', helix: 1, forward: false, offset: 19 };

/** A scaffold forward on helix 0 and a staple reverse on it. */
const origami: Design = createDesign({
  helices: createHelices(1, 'square').map((helix) => ({ ...helix, maxOffset: 30 })), grid: 'square',
  strands: [drawStrand(0, 0).to(20).scaffold().build(), drawStrand(0, 20).to(0).build()],
});

const sceneOf = (design: Design): MainScene => ({ design, places: placeHelices(design), settings });
/** The scene of the design in the store, as the main view draws it. */
const current = (): MainScene => sceneOf(app.state.design!);
const main = mainPointer(() => app.state.design ? current() : undefined);
const side = sidePointer(() => 'default_group');

interface Keys { readonly ctrl?: boolean; readonly shift?: boolean }
const event = ({ ctrl = false, shift = false }: Keys = {}) =>
  ({ ctrlKey: ctrl, metaKey: false, shiftKey: shift }) as unknown as PointerEvent;
const keysOf = ({ ctrl = false, shift = false }: Keys = {}) => ({ ctrlKey: ctrl, metaKey: false, shiftKey: shift, altKey: false });

/** The middle of a base, on the page. */
const at = (helix: number, offset: number, forward: boolean): Point => {
  const place = current().places.get(helix)!;
  return place.placement.apply(...baseCenter(place.y, place.sizes.base, offset, forward));
};
/** The middle of the circle left of a helix in the main view. */
const circleOf = (helix: number): Point => {
  const place = current().places.get(helix)!, { base, helixDistance } = place.sizes;
  return place.placement.apply(-(2 * base + helixDistance / 2), place.y + base);
};
/** A box around both rows of bases of a helix, from one offset to another. */
const boxAround = (helix: number, from: number, to: number): Box => {
  const base = current().places.get(helix)!.sizes.base;
  const [left, top] = at(helix, from, true), [right, bottom] = at(helix, to, false);
  return { left: left - base, top: top - base, right: right + base, bottom: bottom + base };
};

const click = (point: Point, keys: Keys = {}): void => main.click!(event(keys), point, 0);
const selected = (): Part[] => [...app.state.selection.values()];
const domains = (): Domain[] => app.state.design!.strands.flatMap((s) => s.substrands.filter((ss): ss is Domain => ss.type === 'domain'));

function start(design: Design, editModes: readonly EditMode[] = ['select'], selectModes?: readonly SelectMode[]): void {
  app.state = { ...INITIAL_STATE, editModes: new Set(editModes), ...(selectModes && { selectModes: new Set(selectModes) }) };
  app.dispatch({ type: 'loadDesign', design });
}

describe('selecting with clicks', () => {
  beforeEach(() => start(plain));

  test('a plain click selects only the strand under the pointer', () => {
    click(at(0, 4, true));
    expect(selected()).toEqual([A]);
    click(at(0, 14, true));
    expect(selected()).toEqual([B]);
  });

  test('a click that deselects several objects asks first', async () => {
    // the settings are shared with the other tests
    try {
      const settle = async () => { await Promise.resolve(); };
      app.dispatch({ type: 'selectAll' });
      expect(selected()).toHaveLength(5);
      // the strand clicked stays selected, so four are deselected: one fewer than the number to ask about
      click(at(0, 4, true));
      expect(dialogs.open).toBeUndefined();
      expect(selected()).toEqual([A]);

      // four others, and a click on a strand that is not one of them
      click(at(0, 14, true), { shift: true });
      click(at(1, 4, false), { shift: true });
      click(at(2, 4, true), { shift: true });
      appSettings.warnDeselectCount = 4;
      click(at(2, 12, true));
      await settle();
      expect(dialogs.open!.question.text).toContain('deselects the 4 objects that are selected now');
      expect(selected()).toHaveLength(4);
      dialogs.open!.answer({ button: 'Cancel' });
      await settle();
      expect(selected()).toHaveLength(4);

      click(at(2, 12, true));
      await settle();
      dialogs.open!.answer({ button: 'Deselect' });
      await settle();
      expect(selected()).toHaveLength(1);

      // the one clicked is not counted, because it stays selected
      app.dispatch({ type: 'selectAll' });
      click(at(0, 4, true));
      await settle();
      expect(dialogs.open!.question.text).toContain('deselects 4 of the 5 objects that are selected now');
      dialogs.open!.answer(undefined);
      await settle();
      expect(selected()).toHaveLength(5);

      // or where the user does not want to be asked at all
      appSettings.warnDeselect = false;
      click(at(0, 4, true));
      expect(dialogs.open).toBeUndefined();
      expect(selected()).toEqual([A]);
    } finally {
      Object.assign(appSettings, { warnDeselect: DEFAULT_VIEW_SETTINGS.warnDeselect, warnDeselectCount: DEFAULT_VIEW_SETTINGS.warnDeselectCount });
    }
  });

  test('Shift+click adds to the selection and Ctrl+click toggles', () => {
    click(at(0, 4, true));
    click(at(1, 4, false), { shift: true });
    expect(new Set(selected())).toEqual(new Set([A, C]));
    click(at(0, 4, true), { ctrl: true });
    expect(selected()).toEqual([C]);
    click(at(0, 4, true), { ctrl: true });
    expect(new Set(selected())).toEqual(new Set([A, C]));
  });

  test('a click on the end of a strand selects the strand, or the end when end modes are on', () => {
    click(at(0, 0, true));
    expect(selected()).toEqual([A]);
    app.dispatch({ type: 'addSelectModes', modes: ['strandEnd5p', 'strandEnd3p'] });
    click(at(0, 0, true));
    expect(selected()).toEqual([{ kind: 'strandEnd5p', helix: 0, forward: true, offset: 0 }]);
  });

  test('in the domain mode a click selects the domain', () => {
    app.dispatch({ type: 'toggleSelectMode', mode: 'domain' });
    click(at(1, 4, false));
    expect(selected()).toEqual([{ kind: 'domain', helix: 1, forward: false, offset: 19 }]);
  });

  test('clicking empty space changes nothing', () => {
    click(at(0, 4, true));
    const before = app.state;
    click(at(0, 25, true));
    click(at(0, 25, true), { ctrl: true });
    expect(app.state).toBe(before);
  });

  test('clicks select nothing in other edit modes', () => {
    app.dispatch({ type: 'toggleEditMode', mode: 'pencil' });
    click(at(0, 4, true));
    expect(selected()).toEqual([]);
  });
});

describe('scaffold and staple select modes, in an origami', () => {
  const scaffold: Part = { kind: 'strand', helix: 0, forward: true, offset: 0 };
  const staple: Part = { kind: 'strand', helix: 0, forward: false, offset: 19 };

  test('with staple off, a click on a staple selects nothing, and one on the scaffold selects it', () => {
    start(origami, ['select'], ['strand', 'scaffold']);
    click(at(0, 5, false));
    expect(selected()).toEqual([]);
    click(at(0, 5, true));
    expect(selected()).toEqual([scaffold]);
  });

  test('with scaffold off, only staples are selected, also by a box', () => {
    start(origami, ['select'], ['strand', 'staple']);
    click(at(0, 5, true));
    expect(selected()).toEqual([]);
    main.box!(boxAround(0, 0, 19), keysOf({ shift: true }));
    expect(selected()).toEqual([staple]);
  });
});

describe('helix circles', () => {
  beforeEach(() => start(plain));

  test('in the main view, Shift+click adds a helix and Ctrl+click toggles it; a plain click does nothing', () => {
    click(circleOf(1));
    expect(app.state.selectedHelices.size).toBe(0);
    click(circleOf(1), { shift: true });
    click(circleOf(2), { shift: true });
    expect([...app.state.selectedHelices].sort()).toEqual([1, 2]);
    click(circleOf(1), { ctrl: true });
    expect([...app.state.selectedHelices]).toEqual([2]);
  });

  test('Shift+click or Ctrl+click on a strand over a circle selects the strand', () => {
    start(createDesign({
      helices: createHelices(2, 'square').map((helix) => ({ ...helix, minOffset: -20, maxOffset: 30 })), grid: 'square',
      strands: [drawStrand(0, 0).to(10).build(), drawStrand(1, -10).to(-2).build()],
    }));
    const point = at(1, -5, true);
    expect(pickHelixCircle(current(), point, 0)).toBe(1);
    for (const keys of [{ shift: true }, { ctrl: true }]) {
      click(at(0, 4, true));
      click(point, keys);
      expect(selected().map((p) => p.helix)).toEqual([0, 1]);
      expect(app.state.selectedHelices.size).toBe(0);
    }
  });

  test('they can be selected in other edit modes too', () => {
    app.dispatch({ type: 'toggleEditMode', mode: 'nick' });
    click(circleOf(0), { shift: true });
    expect([...app.state.selectedHelices]).toEqual([0]);
  });

  test('in the side view, Shift+click adds a helix and Ctrl+click toggles it', () => {
    const circles = sideCircles(app.state.design!, 'default_group');
    const centerOf = (idx: number): Point => {
      const { cx, cy } = circles.find((c) => c.helix.idx === idx)!;
      return [cx, cy];
    };
    side.click!(event(), centerOf(0), 0);
    expect(app.state.selectedHelices.size).toBe(0);
    side.click!(event({ shift: true }), centerOf(0), 0);
    side.click!(event({ shift: true }), centerOf(2), 0);
    expect([...app.state.selectedHelices].sort()).toEqual([0, 2]);
    side.click!(event({ ctrl: true }), centerOf(2), 0);
    expect([...app.state.selectedHelices]).toEqual([0]);
  });

  test('a side view box selects the helices whose circles are entirely inside it', () => {
    const circles = sideCircles(app.state.design!, 'default_group');
    const [c0, c1] = [0, 1].map((idx) => circles.find((c) => c.helix.idx === idx)!);
    const box = {
      left: Math.min(c0!.cx, c1!.cx) - c0!.r, right: Math.max(c0!.cx, c1!.cx) + c0!.r,
      top: Math.min(c0!.cy, c1!.cy) - c0!.r, bottom: Math.max(c0!.cy, c1!.cy) + c0!.r,
    };
    side.box!(box, keysOf({ shift: true }));
    expect([...app.state.selectedHelices].sort()).toEqual([0, 1]);
    // a box that cuts through a circle does not select it
    side.box!({ ...box, bottom: box.bottom - c0!.r }, keysOf({ ctrl: true }));
    expect([...app.state.selectedHelices].sort()).toEqual([1]);
  });
});

describe('selection boxes in the main view', () => {
  beforeEach(() => start(plain));

  test('are drawn with Shift or Ctrl held in the select mode only', () => {
    expect(main.boxes!(keysOf())).toBe(false);
    expect(main.boxes!(keysOf({ shift: true }))).toBe(true);
    app.dispatch({ type: 'toggleEditMode', mode: 'ropeSelect' });
    expect(main.boxes!(keysOf({ shift: true }))).toBe(false);
  });

  test('a box selects the strands entirely inside it', () => {
    main.box!(boxAround(0, 0, 19), keysOf({ shift: true }));
    expect(new Set(selected())).toEqual(new Set([A, B]));
  });

  test('a box that holds only part of a strand does not select it', () => {
    main.box!(boxAround(0, 0, 14), keysOf({ shift: true }));
    expect(selected()).toEqual([A]);
  });

  test('a box with Ctrl toggles what is inside it', () => {
    click(at(0, 4, true));
    main.box!(boxAround(0, 0, 19), keysOf({ ctrl: true }));
    expect(selected()).toEqual([B]);
  });
});

describe('nick mode', () => {
  beforeEach(() => start(plain, ['nick']));

  test('a click nicks a domain only where both pieces keep at least 2 bases', () => {
    // (offset 9, the last base, is covered by the 3' end, which keeps the click from the domain anyway)
    click(at(0, 1, true));
    click(at(0, 9, true));
    expect(app.state.design!.strands).toHaveLength(5);
    click(at(0, 2, true));
    click(at(0, 8, true));
    expect(app.state.design!.strands).toHaveLength(7);
    expect(domains().filter((d) => d.helix === 0).map((d) => [d.start, d.end]).sort((a, b) => a[0]! - b[0]!))
      .toEqual([[0, 2], [2, 8], [8, 10], [10, 20]]);
  });

  test('a deletion on top keeps the base under it from being nicked', () => {
    start(plain, ['deletion']);
    click(at(0, 5, true));
    expect(domains()[0]!.deletions).toEqual([5]);
    app.dispatch({ type: 'toggleEditMode', mode: 'nick' });
    click(at(0, 5, true));
    expect(app.state.design!.strands).toHaveLength(5);
    click(at(0, 4, true));
    expect(app.state.design!.strands).toHaveLength(6);
  });
});

describe('insertion and deletion modes', () => {
  test('a click adds an insertion, and a click on it removes it', () => {
    start(plain, ['insertion']);
    click(at(0, 5, true));
    expect(domains()[0]!.insertions).toEqual([{ offset: 5, length: 1 }]);
    expect(domains().filter((d) => d.insertions.length > 0)).toHaveLength(1);
    click(at(0, 5, true));
    expect(domains()[0]!.insertions).toEqual([]);
  });

  test('a click adds a deletion, and a click on it removes it', () => {
    start(plain, ['deletion']);
    click(at(1, 5, false));
    const onHelix1 = () => domains().find((d) => d.helix === 1)!;
    expect(onHelix1().deletions).toEqual([5]);
    click(at(1, 5, false));
    expect(onHelix1().deletions).toEqual([]);
  });

  test.for(['insertion', 'deletion'] as const)('a click on the first or last base adds an %s, and a click on it removes it', (kind) => {
    // the ends of strands are drawn over the domain there: 5' and 3' ends going right (A, B), and going left (C)
    for (const [helix, offset, forward] of [[0, 0, true], [0, 9, true], [0, 10, true], [0, 19, true], [1, 19, false], [1, 0, false]] as const) {
      start(plain, [kind]);
      const offsets = () => domains().map((d) => kind === 'insertion' ? d.insertions.map((i) => i.offset) : d.deletions).filter((all) => all.length > 0);
      click(at(helix, offset, forward));
      expect(offsets()).toEqual([[offset]]);
      click(at(helix, offset, forward));
      expect(offsets()).toEqual([]);
    }
  });

  test('a click on the base next to a crossover, also in a circular strand, which has no ends', () => {
    for (const circular of [false, true]) {
      const strand = { ...drawStrand(0, 0).to(8).cross(1).to(0).build(), circular };
      for (const [offset, forward] of [[7, true], [7, false], [0, true], [0, false]] as const) {
        start({ ...plain, strands: [strand] }, ['deletion']);
        click(at(forward ? 0 : 1, offset, forward));
        expect(domains().map((d) => d.deletions)).toEqual(forward ? [[offset], []] : [[], [offset]]);
      }
    }
  });

  test('a click on the free end of an extension does nothing', () => {
    start(plain, ['insertion']);
    const before = app.state, d = before.design!.strands[3]!;
    click(extensionEnds(current(), d, d.substrands.length - 1)!.free);
    expect(app.state).toBe(before);
  });

  test('Ctrl+click adds on every helix of the group that has a domain there', () => {
    start(plain, ['insertion']);
    click(at(0, 5, true), { ctrl: true });
    expect(domains().filter((d) => d.insertions.length > 0).map((d) => d.helix).sort()).toEqual([0, 1, 2]);
  });
});

describe('ligate mode', () => {
  beforeEach(() => start(plain, ['ligate']));

  test('a click on the end of a strand joins it to the strand that ends right next to it', () => {
    click(at(0, 9, true));
    expect(app.state.design!.strands).toHaveLength(4);
    expect(domains().filter((d) => d.helix === 0).map((d) => [d.start, d.end])).toEqual([[0, 20]]);
  });

  test('a click in the middle of a domain does nothing', () => {
    const before = app.state;
    click(at(0, 5, true));
    expect(app.state).toBe(before);
  });

  test('a click on the free end of an extension does nothing', () => {
    const d = app.state.design!.strands[3]!;
    const { free } = extensionEnds(current(), d, d.substrands.length - 1)!;
    // the point is on the 3' end of the strand, which is the free end of the extension
    expect(pick(current(), [d], free, 0)[0]!.parts[0]!.kind).toBe('strandEnd3p');
    const before = app.state;
    click(free);
    expect(app.state).toBe(before);
  });
});

test('the base under the pointer is measured with the geometry of its own group, as helices are drawn', () => {
  const design = createDesign({
    helices: [{ idx: 0, gridPosition: { h: 0, v: 0 }, maxOffset: 32 }],
    groups: new Map([['default_group', createGroup({
      grid: 'square', helicesViewOrder: [0], geometry: { ...DEFAULT_GEOMETRY, risePerBasePair: 2 * DEFAULT_GEOMETRY.risePerBasePair },
    })]]),
  });
  start(design);
  for (const [offset, forward] of [[16, true], [30, false]] as const) {
    const place = current().places.get(0)!;
    main.hover!(place.placement.apply(...baseCenter(place.y, place.sizes.base, offset, forward)), 0);
    expect(hovering.address).toEqual({ helix: 0, offset, forward });
  }
  // so are strands, which are on the bases they are on in the design
  app.dispatch({ type: 'addStrand', helix: 0, forward: true, start: 12, end: 25 });
  const hitsAt = (offset: number) => pick(current(), app.state.design!.strands, at(0, offset, true), 0);
  expect([11, 12, 24, 25].map((offset) => hitsAt(offset)[0]?.offset)).toEqual([undefined, 12, 24, undefined]);
});
