// What right-clicking in the views offers, and what each item does to the real store once its dialog is answered. In the
// browser because finding what is under a point measures text.

import { beforeEach, describe, expect, test, vi } from 'vitest';
import { contextMenu, type MenuItem } from '../src/app/contextMenu.svelte.ts';
import { dialogs, problemOf, type FieldValue } from '../src/app/dialog.svelte.ts';
import { mainPointer, sidePointer } from '../src/app/mouse.ts';
import { oxview } from '../src/app/oxview.svelte.ts';
import { app } from '../src/app/store.svelte.ts';
import type { Cubic } from '../src/geometry/curves.ts';
import { baseCenter, placeHelices, type Point } from '../src/geometry/layout.ts';
import { INITIAL_STATE } from '../src/state/appState.ts';
import { createDesign, createGroup, createHelices } from '../src/state/createDesign.ts';
import type { Design, Domain, Extension, Modification3Prime, Modification5Prime, ModificationInternal } from '../src/state/design.ts';
import type { Part, SelectMode } from '../src/state/parts.ts';
import { strandDnaSequence } from '../src/state/queries.ts';
import { sideCircles } from '../src/view/drawSide.ts';
import { crossoverCurve, extensionEnds, loopoutCurve, modificationsOf, modificationText, type MainScene } from '../src/view/drawMain.ts';
import { settings } from '../src/view/settings.svelte.ts';
import { DEFAULT_VIEW_SETTINGS } from '../src/view/viewSettings.ts';
import { drawStrand } from './drawStrand.ts';

const common = { connectorLength: 4, unknownFields: {} };
const mod5: Modification5Prime = { location: "5'", displayText: 'B', vendorCode: '/5B/', ...common };
const mod3: Modification3Prime = { location: "3'", displayText: 'C', vendorCode: '/3C/', ...common };
const modInt: ModificationInternal = { location: 'internal', displayText: 'D', vendorCode: '/iD/', allowedBases: ['T'], ...common };

/**
 * A: helix 0 forward from 0 to 10, crossing over to helix 1 back from 10 to 0. B: helix 0 forward from 12 to 20, loopout of 3
 * to helix 1 back from 20 to 12. C: helix 2 forward from 0 to 10, an extension at the 3' end, an insertion at 3 and a deletion at 6.
 * D: helix 2 reverse from 10 to 0, bound to C, with the same insertion and deletion.
 */
const design: Design = createDesign({
  helices: createHelices(4, 'square').map((helix) => ({ ...helix, maxOffset: 30 })), grid: 'square',
  strands: [
    drawStrand(0, 0).to(10).cross(1).to(0).build(),
    drawStrand(0, 12).to(20).loopout(1, 3).to(12).build(),
    drawStrand(2, 0).to(10).insertions({ offset: 3, length: 1 }).deletions(6).extension(5).build(),
    drawStrand(2, 10).to(0).insertions({ offset: 3, length: 1 }).deletions(6).build(),
  ],
});
const [A, B, C, D] = [0, 1, 2, 3] as const;

const now = () => app.state.design!;
const scene = (): MainScene => ({ design: now(), places: placeHelices(now()), settings });
const main = mainPointer(scene, () => 'default_group'), side = sidePointer(() => 'default_group');
const strand = (i: number) => now().strands[i]!;
const sub = <T>(i: number, k: number) => strand(i).substrands[k] as T;
const undoCount = () => app.state.undoRedo.undo.length;
const select = (modes: SelectMode[], ...parts: Part[]) => {
  app.state = { ...app.state, selectModes: new Set<SelectMode>([...modes, 'scaffold', 'staple']) };
  app.dispatch({ type: 'select', parts, how: 'only' });
};
const strandPart = (i: number): Part => {
  const d = strand(i).substrands.find((ss): ss is Domain => ss.type === 'domain')!;
  return { kind: 'strand', helix: d.helix, forward: d.forward, offset: d.forward ? d.start : d.end - 1 };
};

const at = (helix: number, offset: number, forward: boolean): Point => {
  const place = scene().places.get(helix)!;
  return place.placement.apply(...baseCenter(place.y, place.sizes.base, offset, forward));
};
/** The middle of a curve. */
const middle = ([a, b, c, d]: Cubic): Point => [(a[0] + 3 * b[0] + 3 * c[0] + d[0]) / 8, (a[1] + 3 * b[1] + 3 * c[1] + d[1]) / 8];

function open(point: Point): readonly MenuItem[] {
  contextMenu.open = undefined;
  expect(main.menu!({ clientX: 7, clientY: 9 } as MouseEvent, point, 0)).toBe(true);
  expect(contextMenu.open).toMatchObject({ x: 7, y: 9 });
  return contextMenu.open!.items;
}
const labels = (items: readonly MenuItem[]) => items.map((i) => i.label);
function find(items: readonly MenuItem[], ...path: string[]): MenuItem {
  const item = items.find((i) => i.label === path[0]);
  if (!item) throw new Error(`No ${path[0]} in ${labels(items).join(', ')}`);
  return path.length > 1 ? find(item.items!, ...path.slice(1)) : item;
}

/** Runs an item. With `answers`, changes these fields in its dialog and chooses OK, or 'cancel'. */
async function run(item: MenuItem, answers?: Record<string, FieldValue> | 'cancel') {
  const done = item.run!();
  if (answers) {
    // the dialog for assigning DNA first loads the sequences of the scaffolds, which can take a while on a busy computer
    await expect.poll(() => dialogs.open, { timeout: 10_000 }).toBeDefined();
    const { question, answer } = dialogs.open!;
    if (answers === 'cancel') answer(undefined);
    else {
      for (const key of Object.keys(answers)) expect(Object.keys(question.fields)).toContain(key);
      const values = valuesWith(answers);
      expect(problemOf(question, values)).toBeUndefined();
      answer(values);
    }
  }
  await done;
  expect(dialogs.open).toBeUndefined();
}
const valuesWith = (answers: Record<string, FieldValue> = {}) =>
  ({ ...Object.fromEntries(Object.entries(dialogs.open!.question.fields).map(([key, field]) => [key, field.value])), ...answers });
/** What the dialog of an item says about these answers. */
async function problem(item: MenuItem, answers: Record<string, FieldValue>) {
  const done = item.run!();
  await expect.poll(() => dialogs.open).toBeDefined();
  const result = problemOf(dialogs.open!.question, valuesWith(answers));
  dialogs.open!.answer(undefined);
  await done;
  return result;
}

function start(d: Design = design) {
  app.state = INITIAL_STATE;
  app.dispatch({ type: 'loadDesign', design: d });
}
beforeEach(() => {
  Object.assign(settings, DEFAULT_VIEW_SETTINGS);
  contextMenu.open = undefined;
  dialogs.open = undefined;
  start();
});

const onA = () => open(at(0, 5, true));
const onC = () => open(at(2, 1, true));

describe('which menu', () => {
  test('nothing is under the pointer', () => {
    expect(main.menu!({} as MouseEvent, [-1000, -1000], 0)).toBe(false);
    expect(contextMenu.open).toBeUndefined();
  });

  test('a domain, an end and a deletion give that of the strand, in every edit mode', () => {
    for (const mode of ['select', 'nick', 'pencil'] as const) {
      app.state = { ...app.state, editModes: new Set([mode]) };
      for (const point of [at(0, 5, true), at(0, 0, true), at(2, 6, true)]) expect(labels(open(point))[0]).toBe('edit DNA');
    }
  });

  test('opening it selects nothing', () => { onA(); expect(app.state.selection.size).toBe(0); });

  test('an empty row of a helix, its circle, and its circle in the side view give that of the helix, with or without the circles', () => {
    const items = labels(open(at(3, 5, true)));
    expect(items).toEqual(['set min offset…', 'set max offset…', 'set index…', 'set tick marks…', 'set roll…', 'set grid position…', 'set group…']);
    settings.showHelixCircles = false;
    expect(labels(open(at(3, 5, true)))).toEqual(items);
    const { cx, cy } = sideCircles(now(), 'default_group')[2]!;
    expect(side.menu!({ clientX: 0, clientY: 0 } as MouseEvent, [cx, cy], 0)).toBe(true);
    expect(labels(contextMenu.open!.items)).toEqual(items);
    expect(side.menu!({} as MouseEvent, [-1000, -1000], 0)).toBe(false);
  });
});

describe('strands', () => {
  test('assign DNA, with the complement on the bound strand', async () => {
    await run(find(onC(), 'edit DNA', 'assign DNA…'), { sequence: 'aacgt aacgt' });
    expect(strandDnaSequence(strand(C))).toBe('AACGTAACGT?????');
    expect(strandDnaSequence(strand(D))).toMatch(/^[ACGT?]+$/);
    expect(undoCount()).toBe(1);
  });

  test('assign DNA explains what is wrong, also when a bound strand has other DNA', async () => {
    const item = find(onC(), 'edit DNA', 'assign DNA…');
    expect(await problem(item, { sequence: 'AXC' })).toContain('X');
    expect(await problem(item, { sequence: '' })).toContain('empty');
    app.dispatch({ type: 'assignDna', strand: strandPart(D), sequence: 'AAAAAAAAAA', assignComplements: false, keepBoundSequences: false });
    expect(await problem(item, { sequence: 'AAAAAAAAAA' })).toBeTruthy();
    expect(await problem(item, { sequence: 'AAAAAAAAAA', keepBoundSequences: false })).toBeUndefined();
    expect(await problem(item, { sequence: 'AAAAAAAAAA', assignComplements: false })).toBeUndefined();
  });

  test('the sequence of a scaffold, from its rotation', async () => {
    const { SCAFFOLD_SEQUENCES } = await import('../src/state/scaffoldSequences.ts');
    expect([...SCAFFOLD_SEQUENCES.values()].map((s) => s.length)).toEqual([7249, 7560, 8064, 8634, 7559, 7557]);
    const [name, dna] = [...SCAFFOLD_SEQUENCES][0]!;
    const item = find(onA(), 'edit DNA', 'assign DNA…');
    await run(item, { scaffold: name, rotation: 7245 });
    expect(strandDnaSequence(strand(A))).toBe(dna.slice(7245) + dna.slice(0, 16));
    void item.run!();
    await expect.poll(() => dialogs.open).toBeDefined();
    const { question } = dialogs.open!, values = valuesWith({ scaffold: name });
    expect(question.update!(values, 'scaffold')).toEqual({ rotation: 5587 });
    expect(question.disabled!(values)).toContain('sequence');
    expect(question.disabled!(valuesWith())).toContain('rotation');
  });

  test('assign the complement, and remove DNA from the strand, the bound ones, or all', async () => {
    app.dispatch({ type: 'assignDna', strand: strandPart(D), sequence: 'ACGTACGTAC', assignComplements: false, keepBoundSequences: false });
    await run(find(onC(), 'edit DNA', 'assign DNA complement from bound strands'));
    expect(strandDnaSequence(strand(C))).toMatch(/[ACGT]{5}/);
    const has = () => [A, C, D].map((i) => strandDnaSequence(strand(i)) !== undefined);
    await run(find(onC(), 'edit DNA', 'remove DNA…'), { alsoBound: false });
    expect(has()).toEqual([false, false, true]);
    app.dispatch({ type: 'undo', times: 1 });
    await run(find(onC(), 'edit DNA', 'remove DNA…'), {});
    expect(has()).toEqual([false, false, false]);
    app.dispatch({ type: 'undo', times: 1 });
    app.dispatch({ type: 'assignDna', strand: strandPart(A), sequence: 'A', assignComplements: false, keepBoundSequences: false });
    await run(find(onC(), 'edit DNA', 'remove DNA…'), { all: true });
    expect(has()).toEqual([false, false, false]);
    // not offered without DNA
    expect(labels(find(onC(), 'edit DNA').items!)).not.toContain('remove DNA…');
  });

  test('scale and purification, then plate and well, and removing them, each one edit', async () => {
    expect(find(onA(), 'edit vendor fields', 'assign plate/well…').disabled).toBe(true);
    select(['strand'], strandPart(B));
    await run(find(onA(), 'edit vendor fields', 'assign scale/purification…'), { scale: 'other', otherScale: ' 7um ' });
    for (const i of [A, B]) expect(strand(i).vendorFields).toMatchObject({ scale: '7um', purification: 'STD' });
    expect(undoCount()).toBe(1);
    // of several, only a plate
    select(['strand'], strandPart(B));
    await run(find(onA(), 'edit vendor fields', 'assign plate/well…'), { plate: 'P1' });
    for (const i of [A, B]) expect(strand(i).vendorFields).toMatchObject({ plate: 'P1' });
    app.dispatch({ type: 'clearSelection' });
    await run(find(onA(), 'edit vendor fields', 'assign plate/well…'), { well: 'A1' });
    expect(strand(A).vendorFields).toMatchObject({ plate: 'P1', well: 'A1' });
    await run(find(onA(), 'edit vendor fields', 'remove plate/well'));
    expect(strand(A).vendorFields!.plate).toBeUndefined();
    expect(strand(B).vendorFields!.plate).toBe('P1');
    await run(find(onA(), 'edit vendor fields', 'remove all vendor fields'));
    expect(strand(A).vendorFields).toBeUndefined();
    expect(strand(B).vendorFields).toBeDefined();
  });

  test('scale and purification of strands that differ are kept, but one without vendor fields needs both', async () => {
    app.dispatch({ type: 'setVendorFields', strands: [strandPart(A)], change: { scale: '100nm', purification: 'HPLC' } });
    app.dispatch({ type: 'setVendorFields', strands: [strandPart(B)], change: { scale: '25nm', purification: 'HPLC' } });
    select(['strand'], strandPart(B));
    const item = find(onA(), 'edit vendor fields', 'assign scale/purification…');
    void item.run!();
    expect(valuesWith()).toMatchObject({ scale: '(as it is)', purification: 'HPLC' });
    dialogs.open!.answer(undefined);
    await run(item, { purification: 'PAGE' });
    expect([A, B].map((i) => strand(i).vendorFields!.scale)).toEqual(['100nm', '25nm']);
    expect([A, B].map((i) => strand(i).vendorFields!.purification)).toEqual(['PAGE', 'PAGE']);
    select(['strand'], strandPart(D));
    expect(await problem(find(onA(), 'edit vendor fields', 'assign scale/purification…'), {})).toContain('Choose both');
    expect(await problem(find(onA(), 'edit vendor fields', 'assign scale/purification…'), { scale: 'other' })).toContain('scale');
  });

  test('scaffold, on what is clicked and all that is selected', async () => {
    select(['strand'], strandPart(B));
    await run(find(onA(), 'set as scaffold'));
    expect(now().strands.map((s) => s.isScaffold)).toEqual([true, true, false, false]);
    app.dispatch({ type: 'clearSelection' });
    await run(find(onA(), 'set as non-scaffold'));
    expect(now().strands.map((s) => s.isScaffold)).toEqual([false, true, false, false]);
  });

  test('name, label and color of strands; empty removes, and cancel changes nothing', async () => {
    select(['strand'], strandPart(B));
    const item = find(onA(), 'edit name', 'set strand name…');
    void item.run!();
    expect(dialogs.open!.question.title).toBe('set name of 2 strands');
    dialogs.open!.answer(undefined);
    await run(item, 'cancel');
    expect(undoCount()).toBe(0);
    await run(item, { name: 'n' });
    // an edit unselects strands, as in the Dart version
    select(['strand'], strandPart(B));
    await run(find(onA(), 'edit label', 'set strand label…'), { label: 'l1\nl2' });
    select(['strand'], strandPart(B));
    await run(find(onA(), 'color', 'set strand color…'), { color: '#123456' });
    for (const i of [A, B]) expect(strand(i)).toMatchObject({ name: 'n', label: 'l1\nl2', color: '#123456' });
    expect(strand(C).name).toBeUndefined();
    app.dispatch({ type: 'clearSelection' });
    await run(find(onA(), 'edit name', 'remove strand name'));
    await run(find(onA(), 'edit label', 'set strand label…'), { label: '' });
    expect([strand(A).name, strand(A).label, strand(B).name]).toEqual([undefined, undefined, 'n']);
    expect(labels(find(onA(), 'edit name').items!)).not.toContain('remove strand name');
  });

  test('name, label and color of the clicked domain and the selected ones', async () => {
    const selectB = () => select(['domain'], { kind: 'domain', helix: 0, forward: true, offset: 12 });
    selectB();
    await run(find(onA(), 'edit name', 'set domain name…'), { name: 'd' });
    selectB();
    await run(find(onA(), 'edit label', 'set domain label…'), { label: 'x' });
    selectB();
    await run(find(onA(), 'color', 'set domain color…'), { color: '#010203' });
    for (const domain of [sub<Domain>(A, 0), sub<Domain>(B, 0)]) expect(domain).toMatchObject({ name: 'd', label: 'x', color: '#010203' });
    expect(sub<Domain>(A, 1).name).toBeUndefined();
    app.dispatch({ type: 'clearSelection' });
    for (const [menu, field] of [['edit name', 'name'], ['edit label', 'label'], ['color', 'color']] as const) {
      await run(find(onA(), menu, `remove domain ${field}`));
      expect(sub<Domain>(A, 0)[field]).toBeUndefined();
      expect(sub<Domain>(B, 0)[field]).toBeDefined();
    }
  });

  test('a right click on the name of a domain is about that domain', () => {
    app.dispatch({ type: 'setSubstrandFields', substrands: [{ kind: 'domain', helix: 1, forward: false, offset: 9 }], fields: { name: 'second' } });
    // without the row of the DNA between them
    Object.assign(settings, { showDomainNames: true, showDna: false });
    const [x, y] = at(1, 5, false), [, base] = at(1, 5, true);
    // the name is under the reverse domain
    const items = open([x, y + 0.9 * (y - base)]);
    void find(items, 'edit name', 'set domain name…').run!();
    expect(valuesWith()).toEqual({ name: 'second' });
  });

  test('names of domains from bound ones: of the strands, or in the domain mode of the domains', async () => {
    app.dispatch({ type: 'setSubstrandFields', substrands: [{ kind: 'domain', helix: 2, forward: true, offset: 0 }], fields: { name: 'a' } });
    const onD = () => open(at(2, 8, false)), label = 'assign domain name complement from bound strands';
    await run(find(onD(), 'edit name', label));
    expect(sub<Domain>(D, 0).name).toBe('a*');
    app.dispatch({ type: 'undo', times: 1 });
    select(['domain']);
    await run(find(onD(), 'edit name', label));
    expect(sub<Domain>(D, 0).name).toBe('a*');
  });

  test.each([
    ['reflect horizontally', true, false], ['reflect horizontally (reverse vertical polarity)', true, true],
    ['reflect vertically', false, false], ['reflect vertically (reverse vertical polarity)', false, true],
  ])('%s', async (label, horizontal, reversePolarity) => {
    app.dispatch({ type: 'reflectStrands', strands: [strandPart(A)], horizontal, reversePolarity });
    const wanted = now().strands;
    app.dispatch({ type: 'undo', times: 1 });
    await run(find(onA(), 'reflect', label));
    expect(now().strands).toEqual(wanted);
  });

  test('focus in oxView, if it is shown, on the clicked base', async () => {
    expect(labels(onC())).not.toContain('focus in oxView');
    settings.showOxview = true;
    const postMessage = vi.fn();
    oxview.frame = { contentWindow: { postMessage } } as unknown as HTMLIFrameElement;
    // A has 20 bases, B 19, and C 15, of which 5 in its extension
    const { free } = extensionEnds(scene(), strand(C), 1)!;
    const cases: [Point, number][] = [[at(0, 9, true), 9], [at(1, 9, false), 10], [at(1, 0, false), 19], [at(2, 1, true), 40], [at(2, 6, true), 46], [free, 53]];
    for (const [point, id] of cases) {
      find(open(point), 'focus in oxView').run!();
      const [{ files }, origin] = postMessage.mock.lastCall!;
      expect(await files[0].text()).toContain(`elements.get(${id})`);
      expect(origin).toBe('https://sulcgroup.github.io');
    }
    oxview.frame = undefined;
  });

  test('add an extension at the end that is free, the clicked one if both are', async () => {
    const endOf = (point: Point) => {
      void find(open(point), 'add extension…').run!();
      const { end } = valuesWith();
      dialogs.open!.answer(undefined);
      return end;
    };
    expect(endOf(at(0, 0, true))).toBe("5'");
    expect(endOf(at(0, 5, true))).toBe("3'");
    // C has one at its 3' end
    expect(endOf(at(2, 1, true))).toBe("5'");
    await run(find(onC(), 'add extension…'), { numBases: 7 });
    expect(sub<Extension>(C, 0)).toMatchObject({ type: 'extension', numBases: 7 });
    expect(find(onC(), 'add extension…').disabled).toBe(true);
    expect(await problem(find(onA(), 'add extension…'), { numBases: 0 })).toContain('at least 1');
  });
});

describe('modifications', () => {
  test('an internal one goes to the clicked base, counted with insertions and deletions', async () => {
    // on C: 0, 1, 2, two bases at 3, 4, 5, none at 6, 7
    void find(open(at(2, 7, true)), 'add modification…').run!();
    expect(valuesWith()).toMatchObject({ location: 'internal', baseIdx: 7 });
    dialogs.open!.answer(undefined);
    // on the second domain of A, from its 5' end at offset 9
    await run(find(open(at(1, 7, false)), 'add modification…'), { vendorCode: ' /iX/ ', displayText: 'X', allowedBases: 'tta' });
    expect([...strand(A).modificationsInt]).toEqual([[12, { location: 'internal', displayText: 'X', vendorCode: '/iX/', connectorLength: 4, allowedBases: ['A', 'T'], unknownFields: {} }]]);
  });

  test('at a deletion at the end of a domain, the base before it is proposed, not one on the next helix', () => {
    app.dispatch({ type: 'addDeletion', helix: 0, forward: true, offset: 9, allHelices: false });
    void find(open(at(0, 9, true)), 'add modification…').run!();
    expect(valuesWith()).toMatchObject({ location: 'internal', baseIdx: 8 });
    dialogs.open!.answer(undefined);
  });

  test("one at the 5' end goes also to the selected 5' ends, but not the 3' ones; the next starts with it", async () => {
    select(['strandEnd5p', 'strandEnd3p'], { kind: 'strandEnd5p', helix: 0, forward: true, offset: 12 }, { kind: 'strandEnd3p', helix: 2, forward: false, offset: 0 });
    await run(find(open(at(0, 0, true)), 'add modification…'), { vendorCode: '/5Q/', displayText: 'Q' });
    expect(now().strands.map((s) => s.modification5p?.vendorCode)).toEqual(['/5Q/', '/5Q/', undefined, undefined]);
    expect(undoCount()).toBe(1);
    // beside the connector, which is over the end
    const [x, y] = at(0, 0, true);
    void find(open([x - 3, y]), 'add modification…').run!();
    expect(valuesWith()).toMatchObject({ location: "5'", vendorCode: '/5Q/', displayText: 'Q' });
  });

  test('what is offered again has the edits made since, so that adding it keeps them', async () => {
    await run(find(open(at(0, 0, true)), 'add modification…'), { vendorCode: '/5V/', displayText: 'V' });
    const old = strand(0).modification5p!;
    app.dispatch({ type: 'editModifications', targets: [{ helix: 0, forward: true, offset: 0 }].map((s) => ({ strand: s })), modification: { ...old, displayText: 'edited', connectorLength: 2 } });
    await run(find(open(at(0, 12, true)), 'add modification…'), {});
    expect(now().strands.map((s) => s.modification5p?.displayText)).toEqual(['edited', 'edited', undefined, undefined]);
    expect(strand(0).modification5p!.connectorLength).toBe(2);
  });

  test('says what is missing', async () => {
    const item = find(onA(), 'add modification…'), good = { vendorCode: '/i/', location: 'internal' };
    expect(await problem(item, { ...good, vendorCode: ' ' })).toContain('vendor code');
    expect(await problem(item, { ...good, baseIdx: 20 })).toContain('less than 20');
    expect(await problem(item, { ...good, allowedBases: 'AB' })).toContain('allowed bases');
    expect(await problem(item, { ...good, allowedBases: 'AB', onBase: false })).toBeUndefined();
    expect(await problem(item, { ...good, allowedBases: 'AB', baseIdx: 99, location: "3'" })).toBeUndefined();
  });

  const modified = createDesign({
    helices: createHelices(2, 'square').map((helix) => ({ ...helix, maxOffset: 30 })), grid: 'square',
    strands: [
      drawStrand(0, 0).to(10).modification5p(mod5).modification3p(mod3).modificationInt(modInt, 4).build(),
      drawStrand(0, 15).to(25).modification5p({ ...mod5, vendorCode: '/5E/' }).build(),
    ],
  });
  /** Where the connector of a modification of the first strand starts. */
  const modAt = (kind: string): Point => {
    const s = scene(), m = modificationsOf(s, strand(0)).find((x) => x.kind === kind)!;
    const zigzag = modificationText(m, settings).zigzag.at(-1)!;
    return [(zigzag[0][0] + zigzag[1][0]) / 2, (zigzag[0][1] + zigzag[1][1]) / 2];
  };

  test('edit one, or the selected ones of its kind', async () => {
    start(modified);
    await run(find(open(modAt('modificationInt')), 'edit modification…'), { displayText: 'new', onBase: false });
    expect(strand(0).modificationsInt.get(4)).toEqual({ ...modInt, displayText: 'new', allowedBases: undefined });
    select(['modification'], { kind: 'modification5p', helix: 0, forward: true, offset: 15 }, { kind: 'modification3p', helix: 0, forward: true, offset: 9 });
    await run(find(open(modAt('modification5p')), 'edit modification…'), { vendorCode: '/5Z/' });
    expect(now().strands.map((s) => s.modification5p!.vendorCode)).toEqual(['/5Z/', '/5Z/']);
    expect(strand(0).modification3p).toEqual(mod3);
  });

  test('remove the clicked one, and the selected ones of every kind, as one edit', async () => {
    start(modified);
    await run(find(open(modAt('modification5p')), 'remove modification'));
    expect(strand(0)).toMatchObject({ modification5p: undefined, modification3p: mod3 });
    select(['modification'], { kind: 'modification5p', helix: 0, forward: true, offset: 15 }, { kind: 'modification3p', helix: 0, forward: true, offset: 9 });
    await run(find(open(modAt('modificationInt')), 'remove modification'));
    expect(strand(0).modificationsInt.size).toBe(0);
    expect([strand(0).modification3p, strand(1).modification5p]).toEqual([undefined, undefined]);
    expect(undoCount()).toBe(2);
  });
});

describe('crossovers, loopouts, extensions and insertions', () => {
  const onCrossover = () => open(middle(crossoverCurve(scene(), sub<Domain>(A, 0), sub<Domain>(A, 1))!));
  const onLoopout = () => open(middle(loopoutCurve(scene(), sub<Domain>(B, 0), sub<Domain>(B, 2), 3)!));
  const onExtension = () => {
    const { attached, free } = extensionEnds(scene(), strand(C), 1)!;
    return open([(attached[0] + free[0]) / 2, (attached[1] + free[1]) / 2]);
  };

  test('a crossover becomes a loopout, but not after Cancel', async () => {
    await run(find(onCrossover(), 'convert to loopout…'), 'cancel');
    expect(undoCount()).toBe(0);
    expect(await problem(find(onCrossover(), 'convert to loopout…'), { length: 0 })).toContain('at least 1');
    await run(find(onCrossover(), 'convert to loopout…'), { length: 4 });
    expect(strand(A).substrands[1]).toMatchObject({ type: 'loopout', numBases: 4 });
  });

  test('unstrain a crossover', async () => {
    await run(find(onCrossover(), 'unstrain backbone here'));
    const got = now().helices;
    app.dispatch({ type: 'undo', times: 1 });
    app.dispatch({ type: 'unstrainCrossover', rolls: [{ helix: 0, other: 1, forward: true, anchor: 9 }, { helix: 1, other: 0, forward: false, anchor: 9 }] });
    expect(got).toEqual(now().helices);
    expect(got.get(0)!.roll === 0 && got.get(1)!.roll === 0).toBe(false);
  });

  test('a loopout: length, name, label and color; 0 makes a crossover', async () => {
    await run(find(onLoopout(), 'set loopout name…'), { name: 'loop' });
    await run(find(onLoopout(), 'set loopout label…'), { label: 'lab' });
    await run(find(onLoopout(), 'set loopout color…'), { color: '#abcdef' });
    expect(strand(B).substrands[1]).toMatchObject({ name: 'loop', label: 'lab', color: '#abcdef' });
    await run(find(onLoopout(), 'remove loopout color'));
    expect(strand(B).substrands[1]!.color).toBeUndefined();
    await run(find(onLoopout(), 'change loopout length…'), { length: 0 });
    expect(strand(B).substrands).toHaveLength(2);
  });

  test('an extension: bases, how it is drawn, name, and into a domain', async () => {
    await run(find(onExtension(), 'change extension number of bases…'), { numBases: 9 });
    expect(await problem(find(onExtension(), 'change extension display length/angle…'), { displayLength: 0 })).toContain('more than 0');
    await run(find(onExtension(), 'change extension display length/angle…'), { displayLength: 2.5, displayAngle: 60 });
    await run(find(onExtension(), 'set extension name…'), { name: 'e' });
    expect(strand(C).substrands[1]).toMatchObject({ numBases: 9, displayLength: 2.5, displayAngle: 60, name: 'e' });
    await run(find(onExtension(), 'convert extension to domain on new helix'));
    expect(now().helices.size).toBe(5);
    expect(strand(C).substrands.map((ss) => ss.type)).toEqual(['domain', 'domain']);
  });

  test('an insertion alone, on both strands', async () => {
    app.dispatch({ type: 'addInsertion', helix: 2, forward: false, offset: 8, allHelices: false });
    const place = scene().places.get(2)!, base = place.sizes.base, [x, y] = at(2, 8, true);
    await run(find(open([x, y - 1.25 * base]), 'change insertion length…'), { length: 3 });
    for (const domain of [sub<Domain>(C, 0), sub<Domain>(D, 0)]) expect(domain.insertions.find((i) => i.offset === 8)!.length).toBe(3);
  });
});

describe('helices', () => {
  const onHelix = (idx = 3) => open(at(idx, 25, true)), helix = (idx: number) => now().helices.get(idx)!;

  test('offsets of this, the selected or all helices, which the next dialog starts with', async () => {
    await run(find(onHelix(), 'set max offset…'), { offset: 40, helices: 'this helix' });
    expect([0, 1, 2, 3].map((i) => helix(i).maxOffset)).toEqual([30, 30, 30, 40]);
    void find(onHelix(), 'set min offset…').run!();
    expect(valuesWith()).toMatchObject({ helices: 'this helix' });
    dialogs.open!.answer(undefined);
    app.dispatch({ type: 'selectHelices', helices: [1], how: 'add' });
    await run(find(onHelix(), 'set min offset…'), { offset: -5, helices: 'this and the selected helices' });
    expect([0, 1, 2, 3].map((i) => helix(i).minOffset)).toEqual([0, -5, 0, -5]);
    await run(find(onHelix(), 'set max offset…'), { offset: 50, helices: 'all helices' });
    expect([0, 1, 2, 3].map((i) => helix(i).maxOffset)).toEqual([50, 50, 50, 50]);
  });

  test('offsets that a helix or its domains do not allow are explained', async () => {
    const max = find(onHelix(), 'set max offset…');
    expect(await problem(max, { offset: 0, helices: 'this helix' })).toContain('Helix 3');
    expect(await problem(max, { offset: 15, helices: 'all helices' })).toBe('A domain on helix 0 would be outside of the helix.');
    expect(await problem(max, { offset: 15, helices: 'this helix' })).toBeUndefined();
    expect(await problem(max, { offset: 1.5, helices: 'this helix' })).toContain('whole number');
  });

  test('offsets by the domains', async () => {
    await run(find(onHelix(2), 'set max offset…'), { byDomains: true, helices: 'all helices' });
    expect([0, 1, 2, 3].map((i) => helix(i).maxOffset)).toEqual([20, 20, 10, 30]);
    await run(find(open(at(0, 11, true)), 'set max offset…'), { byDomains: true, helices: 'all helices', sameMax: true });
    expect([0, 1, 2, 3].map((i) => helix(i).maxOffset)).toEqual([20, 20, 20, 20]);
  });

  test('index, roll and grid position', async () => {
    expect(await problem(find(onHelix(), 'set index…'), { newIdx: 1 })).toContain('already');
    await run(find(onHelix(), 'set index…'), { newIdx: 9 });
    expect([...now().helices.keys()]).toEqual([0, 1, 2, 9]);
    await run(find(onHelix(9), 'set roll…'), { roll: -90 });
    expect(helix(9).roll).toBe(270);
    expect(await problem(find(onHelix(9), 'set grid position…'), { h: 0, v: 0 })).toContain('Another helix');
    await run(find(onHelix(9), 'set grid position…'), { h: 3, v: 4 });
    expect(helix(9).gridPosition).toEqual({ h: 3, v: 4 });
  });

  test('position in a group without a grid', async () => {
    start(createDesign({
      grid: 'none', strands: [], helices: [{ idx: 0, group: 'default_group', maxOffset: 30, position: { x: 1, y: 2, z: 3 } }],
      groups: new Map([['default_group', createGroup({ grid: 'none', helicesViewOrder: [0] })]]),
    }));
    await run(find(open(at(0, 5, true)), 'set position…'), { y: 2.5 });
    expect(helix(0).position).toEqual({ x: 1, y: 2.5, z: 3 });
  });

  test('group, of this and the selected helices', async () => {
    expect(find(onHelix(), 'set group…').disabled).toBe(true);
    app.dispatch({ type: 'addGroup', name: 'other', fields: { grid: 'square' } });
    app.dispatch({ type: 'addGroup', name: 'free', fields: { grid: 'none' } });
    app.dispatch({ type: 'selectHelices', helices: [1], how: 'add' });
    expect(await problem(find(onHelix(), 'set group…'), { group: 'free' })).toContain('grid');
    await run(find(onHelix(), 'set group…'), { group: 'other' });
    expect([0, 1, 2, 3].map((i) => helix(i).group)).toEqual(['default_group', 'other', 'default_group', 'other']);
  });

  test('tick marks: one distance, repeated or exact ones, on the helices listed', async () => {
    const item = () => find(onHelix(), 'set tick marks…'), these = 'the helices listed below';
    await run(item(), { kind: 'one distance', distance: 5, start: 2, helices: 'this helix' });
    expect(helix(3)).toMatchObject({ majorTickPeriodicDistances: [5], majorTickStart: 2 });
    await run(item(), { kind: 'repeated distances', distances: '10, 11', helices: these, list: '0 2' });
    expect([0, 1, 2, 3].map((i) => helix(i).majorTickPeriodicDistances)).toEqual([[10, 11], [], [10, 11], [5]]);
    await run(item(), { kind: 'exact distances', distances: '1 4 6', helices: 'this helix' });
    expect(helix(3).majorTicks).toEqual([1, 5, 11]);
    // starts with what the helix has
    void item().run!();
    expect(valuesWith()).toMatchObject({ kind: 'exact distances', distances: '1 4 6' });
    dialogs.open!.answer(undefined);
    const same = { helices: 'this helix' };
    expect(await problem(item(), { ...same, kind: 'repeated distances', distances: '10 x' })).toContain('whole numbers');
    expect(await problem(item(), { ...same, kind: 'repeated distances', distances: '10 0' })).toContain('more than 0');
    expect(await problem(item(), { ...same, kind: 'exact distances', distances: '-3 4' })).toContain('before the smallest offset');
    expect(await problem(item(), { ...same, kind: 'one distance', distance: 0 })).toContain('at least 1');
    expect(await problem(item(), { helices: these, list: '0 77' })).toBe('There is no helix 77.');
  });
});

test('asking again answers the open dialog with nothing', async () => {
  const items = onA(), first = find(items, 'edit name', 'set strand name…').run!();
  void find(items, 'edit label', 'set strand label…').run!();
  await first;
  expect(dialogs.open!.question.title).toBe('set label');
  expect(undoCount()).toBe(0);
});

describe('found in review', () => {
  const twoPairs = (...extra: Parameters<ReturnType<typeof drawStrand>['insertions']>) => createDesign({
    helices: createHelices(2, 'square').map((helix) => ({ ...helix, maxOffset: 40 })), grid: 'square',
    strands: [
      drawStrand(0, 0).to(10).sequence('ACGTACGTAC').build(), drawStrand(0, 10).to(0).build(),
      drawStrand(1, 0).to(10).sequence('ACGTACGTAC').build(), drawStrand(1, 10).to(0).insertions(...extra).build(),
    ],
  });
  const alerts = () => { const alert = vi.fn(); vi.stubGlobal('alert', alert); return alert; };

  test('DNA complements that cannot be assigned are explained', async () => {
    const alert = alerts(), label = 'assign DNA complement from bound strands';
    start(twoPairs({ offset: 3, length: 1 }));
    select(['strand'], strandPart(3));
    await run(find(open(at(0, 5, false)), 'edit DNA', label));
    expect(alert).toHaveBeenCalledOnce();
    expect(undoCount()).toBe(0);
    start(twoPairs());
    await run(find(open(at(0, 5, false)), 'edit DNA', label));
    expect(alert).toHaveBeenCalledOnce();
    expect(strandDnaSequence(strand(1))).toBe('GTACGTACGT');
  });

  test('reflections that cannot be done are explained', async () => {
    const alert = alerts();
    // C and D swap their places if both are reflected, but one alone gets in the way of the other
    await run(find(onC(), 'reflect', 'reflect horizontally'));
    expect(alert).toHaveBeenLastCalledWith('The reflected strands would overlap other strands or each other.');
    app.dispatch({ type: 'addGroup', name: 'other', fields: { grid: 'square' } });
    app.dispatch({ type: 'moveHelicesToGroup', helices: [2], group: 'other' });
    select(['strand'], strandPart(C));
    await run(find(onA(), 'reflect', 'reflect vertically'));
    expect(alert).toHaveBeenLastCalledWith(expect.stringContaining('same helix group'));
    expect(undoCount()).toBe(2);
  });

  test('a circular strand keeps its last crossover', async () => {
    start(createDesign({
      helices: createHelices(2, 'square').map((helix) => ({ ...helix, maxOffset: 40 })), grid: 'square',
      strands: [drawStrand(0, 0).to(10).loopout(1, 3).to(0).circular().build()],
    }));
    const curve = crossoverCurve(scene(), sub<Domain>(0, 2), sub<Domain>(0, 0))!;
    expect(await problem(find(open(middle(curve)), 'convert to loopout…'), {})).toContain('at least one crossover');
  });

  test('a crossover within one helix has no other helix to turn to', () => {
    start(createDesign({
      helices: createHelices(1, 'square').map((helix) => ({ ...helix, maxOffset: 40 })), grid: 'square',
      strands: [drawStrand(0, 0).to(10).cross(0, 20).to(30).build()],
    }));
    const curve = crossoverCurve(scene(), sub<Domain>(0, 0), sub<Domain>(0, 1))!;
    expect(find(open(middle(curve)), 'unstrain backbone here').disabled).toBe(true);
    const before = now();
    app.dispatch({ type: 'unstrainCrossover', rolls: [{ helix: 0, other: 0, forward: true, anchor: 9 }] });
    expect(now()).toBe(before);
  });

  test('an insertion stays the same length on both strands when others are selected', async () => {
    app.dispatch({ type: 'addInsertion', helix: 0, forward: true, offset: 5, allHelices: false });
    select(['insertion'], { kind: 'insertion', helix: 0, forward: true, offset: 5 });
    const [x, y] = at(2, 3, true), { base } = scene().places.get(2)!.sizes;
    await run(find(open([x, y - 1.25 * base]), 'change insertion length…'), { length: 4 });
    for (const domain of [sub<Domain>(C, 0), sub<Domain>(D, 0)]) expect(domain.insertions).toEqual([{ offset: 3, length: 4 }]);
    expect(sub<Domain>(A, 0).insertions).toEqual([{ offset: 5, length: 4 }]);
  });

  test('OK without choosing a color leaves a domain with that of its strand', async () => {
    await run(find(onA(), 'color', 'set domain color…'), {});
    expect(sub<Domain>(A, 0).color).toBeUndefined();
    expect(undoCount()).toBe(0);
  });

  test('clearing the plate of several strands says how to remove it', async () => {
    app.dispatch({ type: 'setVendorFields', strands: [strandPart(A), strandPart(B)], change: { scale: '25nm', purification: 'STD', plate: 'P', well: 'A1' } });
    select(['strand'], strandPart(B));
    const item = find(onA(), 'edit vendor fields', 'assign plate/well…');
    expect(await problem(item, { plate: '' })).toContain('remove plate/well');
    expect(await problem(item, { plate: 'Q' })).toBeUndefined();
  });

  test('tick marks on all helices, also where a helix starts later; exact ones must be on every helix', async () => {
    app.dispatch({ type: 'setHelixOffsets', helices: [3], minOffset: 16 });
    const item = () => find(onHelix2(), 'set tick marks…'), all = { helices: 'all helices' }, onHelix2 = () => open(at(2, 25, true));
    for (const [answers, distances] of [[{ kind: 'one distance', distance: 7 }, [7]], [{ kind: 'repeated distances', distances: '5 6' }, [5, 6]]] as const) {
      await run(item(), { ...all, ...answers });
      for (const helix of now().helices.values()) expect(helix.majorTickPeriodicDistances).toEqual(distances);
    }
    expect(await problem(item(), { ...all, kind: 'exact distances', distances: '8 8' })).toContain('helix 3, 16');
    await run(item(), { ...all, kind: 'exact distances', distances: '16 8' });
    for (const helix of now().helices.values()) expect(helix.majorTicks).toEqual([16, 24]);
  });

  test('after changing selected helices, a dialog without any starts with the clicked one', async () => {
    app.dispatch({ type: 'selectHelices', helices: [1], how: 'add' });
    const item = () => find(open(at(3, 25, true)), 'set max offset…');
    await run(item(), { offset: 50, helices: 'this and the selected helices' });
    app.dispatch({ type: 'clearSelection' });
    void item().run!();
    expect(valuesWith()).toMatchObject({ helices: 'this helix' });
  });

  test('numbers that would freeze the app are refused', async () => {
    for (const offset of [1e12, -1e12]) {
      expect(await problem(find(open(at(3, 5, true)), 'set max offset…'), { offset, helices: 'this helix' })).toContain('too large');
    }
  });

  test('changing where a modification goes offers what was last added there, unless something is typed', async () => {
    const add = () => find(onA(), 'add modification…');
    await run(add(), { location: "5'", vendorCode: '/5L/', displayText: 'five' });
    await run(add(), { location: "3'", vendorCode: '/3L/', displayText: 'three' });
    void add().run!();
    const { question } = dialogs.open!, first = valuesWith();
    const at3 = { ...first, location: "3'", ...question.update!({ ...first, location: "3'" }, 'location') };
    expect(at3).toMatchObject({ vendorCode: '/3L/', displayText: 'three' });
    const at5 = { ...at3, location: "5'", ...question.update!({ ...at3, location: "5'" }, 'location') };
    expect(at5).toMatchObject({ vendorCode: '/5L/', displayText: 'five' });
    expect(question.update!({ ...at5, location: "3'", vendorCode: '/typed/' }, 'location')).toEqual({});
  });
});
