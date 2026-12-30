import { describe, expect, test } from 'vitest';
import { describeAction, type Action, type EditAction } from '../src/actions.ts';
import { appReducer } from '../src/reducers/appReducer.ts';
import type { ModificationTarget } from '../src/reducers/modifications.ts';
import { INITIAL_STATE, type AppState } from '../src/state/appState.ts';
import { createDesign, createHelices } from '../src/state/createDesign.ts';
import type {
  Domain, Modification, Modification3Prime, Modification5Prime, ModificationInternal, Strand,
} from '../src/state/design.ts';
import { readDesign } from '../src/state/readDesign.ts';
import { writeDesign } from '../src/state/writeDesign.ts';
import { writeCopiedStrands } from '../src/state/copiedStrands.ts';
import type { Address } from '../src/state/queries.ts';
import { drawStrand } from './drawStrand.ts';

type Drawing = ReturnType<typeof drawStrand>;

const stateWith = (numHelices: number, ...drawings: Drawing[]): AppState => ({
  ...INITIAL_STATE,
  design: createDesign({ helices: createHelices(numHelices, 'square'), grid: 'square', strands: drawings.map((drawing) => drawing.build()) }),
});

/** The first base of the first domain of strand `i`. */
function of(state: AppState, i: number): Address {
  const domain = state.design!.strands[i]!.substrands.find((ss): ss is Domain => ss.type === 'domain')!;
  return { helix: domain.helix, forward: domain.forward, offset: domain.start };
}

const base = { connectorLength: 4, unknownFields: {} };
const mod5 = (vendorCode: string, displayText = vendorCode): Modification5Prime => ({ ...base, location: "5'", vendorCode, displayText });
const mod3 = (vendorCode: string, displayText = vendorCode): Modification3Prime => ({ ...base, location: "3'", vendorCode, displayText });
const modInt = (vendorCode: string, displayText = vendorCode): ModificationInternal =>
  ({ ...base, location: 'internal', vendorCode, displayText });

/** Targets strand `i`, or `[i, baseIdx]`. */
type Target = number | [number, number | undefined];
const targets = (state: AppState, ts: Target[]): ModificationTarget[] =>
  ts.map((t) => typeof t === 'number' ? { strand: of(state, t) } : { strand: of(state, t[0]), baseIdx: t[1] });
const act = (state: AppState, action: Action): AppState => appReducer(state, action);
const add = (state: AppState, modification: Modification, ...ts: Target[]): AppState =>
  act(state, { type: 'addModifications', targets: targets(state, ts), modification });
const edit = (state: AppState, modification: Modification, ...ts: Target[]): AppState =>
  act(state, { type: 'editModifications', targets: targets(state, ts), modification });
const remove = (state: AppState, location: Modification['location'], ...ts: Target[]): AppState =>
  act(state, { type: 'removeModifications', targets: targets(state, ts), location });

const strand = (state: AppState, i: number): Strand => state.design!.strands[i]!;
const ints = (state: AppState, i: number): [number, string][] =>
  [...strand(state, i).modificationsInt].map(([idx, mod]) => [idx, mod.displayText]);

const right = (helix = 0, start = 0, end = 16): Drawing => drawStrand(helix, start).to(end);
const left = (helix = 0, start = 0, end = 16): Drawing => drawStrand(helix, end).to(start);

describe('adding', () => {
  test("a 5', 3' and internal modification", () => {
    let state = add(stateWith(1, right()), mod5('/5Biosg/'), 0);
    state = add(state, mod3('/3Bio/'), 0);
    state = add(state, modInt('/iCy3/'), [0, 5]);
    expect(strand(state, 0).modification5p).toEqual(mod5('/5Biosg/'));
    expect(strand(state, 0).modification3p).toEqual(mod3('/3Bio/'));
    expect(ints(state, 0)).toEqual([[5, '/iCy3/']]);
  });

  test('replaces the modification that is there', () => {
    const state = stateWith(1, right().modification5p(mod5('A')).modification3p(mod3('B')).modificationInt(modInt('C'), 2));
    expect(strand(add(state, mod5('D'), 0), 0).modification5p).toEqual(mod5('D'));
    expect(strand(add(state, mod3('E'), 0), 0).modification3p).toEqual(mod3('E'));
    expect(ints(add(state, modInt('F'), [0, 2]), 0)).toEqual([[2, 'F']]);
  });

  test('several strands at once', () => {
    const state = stateWith(2, right(), left(), right(1));
    const added = add(state, mod5('A'), 0, 2);
    expect(added.design!.strands.map((s) => s.modification5p?.vendorCode)).toEqual(['A', undefined, 'A']);
    expect(strand(added, 1)).toBe(strand(state, 1));
    const internal = add(state, modInt('B'), [0, 3], [1, 7]);
    expect([ints(internal, 0), ints(internal, 1), ints(internal, 2)]).toEqual([[[3, 'B']], [[7, 'B']], []]);
  });

  test('several internal ones on one strand, in order of base index', () => {
    const state = add(stateWith(1, right().modificationInt(modInt('A'), 4)), modInt('B'), [0, 9], [0, 1]);
    expect(ints(state, 0)).toEqual([[1, 'B'], [4, 'A'], [9, 'B']]);
  });

  test('edit does the same as add', () => {
    const state = stateWith(2, right().modification5p(mod5('A')).modificationInt(modInt('C'), 2), left());
    for (const [mod, ts] of [[mod5('X'), [0, 1]], [mod3('Y'), [1]], [modInt('Z'), [[0, 2], [1, 5]]]] as [Modification, Target[]][]) {
      expect(edit(state, mod, ...ts).design).toEqual(add(state, mod, ...ts).design);
    }
  });

  test('an internal modification without a base index or out of range is left out', () => {
    const state = stateWith(1, right(), drawStrand(0, 16).to(8).loopout(0, 3).to(0));
    const added = add(state, modInt('A'), [0, undefined], [0, -1], [0, 16], [0, 1.5], [0, 15], [1, 18], [1, 19]);
    expect([ints(added, 0), ints(added, 1)]).toEqual([[[15, 'A']], [[18, 'A']]]);
    expect(add(state, modInt('A'), [0, undefined], [0, 16], [1, 19])).toBe(state);
  });

  test('circular strands', () => {
    const state = stateWith(2, drawStrand(0, 0).to(8).cross(1).to(0).circular());
    const added = add(state, modInt('A'), [0, 0], [0, 15], [0, 16]);
    expect(ints(added, 0)).toEqual([[0, 'A'], [15, 'A']]);
    expect(strand(added, 0).circular).toBe(true);
    expect(ints(remove(added, 'internal', [0, 15]), 0)).toEqual([[0, 'A']]);
  });

  test('other modifications of the same kind with the same vendor code become the new one', () => {
    const state = stateWith(2,
      right().modification5p(mod5('X', 'old')).modification3p(mod3('X', 'old')).modificationInt(modInt('X', 'old'), 1),
      left().modification5p(mod5('Y', 'other')).modificationInt(modInt('X', 'old'), 2).modificationInt(modInt('W', 'w'), 3),
      right(1));
    const five = add(state, mod5('X', 'new'), 2);
    expect(five.design!.strands.map((s) => s.modification5p?.displayText)).toEqual(['new', 'other', 'new']);
    expect(strand(five, 0).modification3p?.displayText).toBe('old');
    expect([ints(five, 0), ints(five, 1)]).toEqual([[[1, 'old']], [[2, 'old'], [3, 'w']]]);
    const three = add(state, mod3('X', 'new'), 2);
    expect(three.design!.strands.map((s) => s.modification3p?.displayText)).toEqual(['new', undefined, 'new']);
    expect(strand(three, 0).modification5p?.displayText).toBe('old');
    const internal = add(state, modInt('X', 'new'), [2, 0]);
    expect([ints(internal, 0), ints(internal, 1), ints(internal, 2)]).toEqual([[[1, 'new']], [[2, 'new'], [3, 'w']], [[0, 'new']]]);
    expect(strand(internal, 0).modification5p?.displayText).toBe('old');
  });

  test('nothing else of the strand changes', () => {
    const state = stateWith(2,
      drawStrand(0, 0).to(8).deletions(3).cross(1).to(0).name('s').label('l').color('#ff0000').sequence('A'.repeat(15)), right(0, 8));
    const withoutMods = ({ modification5p, modification3p, modificationsInt, ...rest }: Strand) => rest;
    for (const next of [add(state, mod5('A'), 0), add(state, mod3('B'), 0), add(state, modInt('C'), [0, 4])]) {
      expect(withoutMods(strand(next, 0))).toEqual(withoutMods(strand(state, 0)));
      expect(strand(next, 1)).toBe(strand(state, 1));
      expect(next.design!.helices).toBe(state.design!.helices);
    }
  });
});

describe('removing', () => {
  const state = stateWith(2,
    right().modification5p(mod5('A')).modification3p(mod3('B')).modificationInt(modInt('C'), 1).modificationInt(modInt('C'), 4)
      .modificationInt(modInt('D'), 9),
    left().modification5p(mod5('A')));

  test('each kind', () => {
    const five = remove(state, "5'", 0);
    expect([strand(five, 0).modification5p, strand(five, 0).modification3p]).toEqual([undefined, mod3('B')]);
    expect(strand(five, 1).modification5p).toEqual(mod5('A'));
    const three = remove(state, "3'", 0);
    expect([strand(three, 0).modification5p, strand(three, 0).modification3p]).toEqual([mod5('A'), undefined]);
    expect(ints(remove(state, 'internal', [0, 4]), 0)).toEqual([[1, 'C'], [9, 'D']]);
    expect(remove(state, "5'", 0, 1).design!.strands.map((s) => s.modification5p)).toEqual([undefined, undefined]);
  });

  test('several internal ones of one strand', () => {
    expect(ints(remove(state, 'internal', [0, 1], [0, 9]), 0)).toEqual([[4, 'C']]);
    expect(ints(remove(state, 'internal', [0, 1], [0, 4], [0, 9]), 0)).toEqual([]);
  });

  test('the same state when there is nothing to remove', () => {
    expect(remove(state, "3'", 1)).toBe(state);
    expect(remove(state, 'internal', [0, 2])).toBe(state);
    expect(remove(state, 'internal', [0, undefined])).toBe(state);
    expect(remove(state, 'internal', 0)).toBe(state);
  });
});

test('the same state when nothing changes', () => {
  const state = stateWith(1, right().modification5p(mod5('A')).modification3p(mod3('B')).modificationInt(modInt('C'), 2));
  expect(add(state, mod5('A'), 0)).toBe(state);
  expect(edit(state, mod3('B'), 0)).toBe(state);
  expect(add(state, modInt('C'), [0, 2])).toBe(state);
  expect(add(state, mod5('A'))).toBe(state);
  expect(act(state, { type: 'addModifications', targets: [{ strand: { helix: 0, forward: false, offset: 0 } }], modification: mod5('Z') }))
    .toBe(state);
});

test('saving and loading gives the same design', () => {
  let state = stateWith(2,
    right().modification5p(mod5('X', 'a')).modificationInt(modInt('I', 'a'), 1), left().modificationInt(modInt('I', 'a'), 3),
    right(1).modification3p(mod3('X', 'a')));
  state = add(state, mod5('X', 'b'), 1);
  state = add(state, modInt('I', 'b'), [2, 6]);
  state = add(state, mod3('X', 'c'), 0);
  const loaded = readDesign(writeDesign(state.design!));
  const mods = (strands: readonly Strand[]) => strands.map((s) => [s.modification5p, s.modification3p, [...s.modificationsInt]]);
  expect(mods(loaded.strands)).toEqual(mods(state.design!.strands));
  expect(writeDesign(loaded)).toBe(writeDesign(state.design!));
});

test('descriptions in the Edit menu', () => {
  const t: ModificationTarget = { strand: { helix: 0, forward: true, offset: 0 } };
  const describe = (type: 'addModifications' | 'editModifications' | 'removeModifications', n: number): string =>
    describeAction((type === 'removeModifications' ? { type, targets: Array(n).fill(t), location: "5'" }
      : { type, targets: Array(n).fill(t), modification: mod5('A') }) as EditAction);
  expect([describe('addModifications', 1), describe('addModifications', 2)]).toEqual(['add modification', 'add modifications']);
  expect([describe('editModifications', 1), describe('editModifications', 3)]).toEqual(['edit modification', 'edit modifications']);
  expect([describe('removeModifications', 1), describe('removeModifications', 2)])
    .toEqual(['remove modification', 'remove modifications']);
});

test('undo and redo', () => {
  const state = stateWith(1, right());
  const added = add(state, mod5('A'), 0);
  expect(added.undoRedo.undo).toEqual([{ description: 'add modification', design: state.design }]);
  const removed = remove(added, "5'", 0);
  expect(removed.undoRedo.undo.at(-1)).toEqual({ description: 'remove modification', design: added.design });
  const undone = act(removed, { type: 'undo', times: 2 });
  expect(undone.design).toBe(state.design);
  expect(act(undone, { type: 'redo', times: 1 }).design).toBe(added.design);
});

describe('found in review', () => {
  test('an equal modification with its fields in another order changes nothing', () => {
    const state = add(stateWith(1, right()), { ...modInt('A'), allowedBases: ['C', 'T'] }, [0, 3]);
    const reordered: ModificationInternal = {
      allowedBases: ['T', 'C'], unknownFields: {}, connectorLength: 4, displayText: 'A', vendorCode: 'A', location: 'internal',
    };
    expect(edit(state, reordered, [0, 3])).toBe(state);
  });

  test("pasted modifications become the design's own ones with the same vendor code", () => {
    let state = add(stateWith(2, right(0), right(1)), mod5('/X/', 'a'), 0);
    const other = add(stateWith(2, right(0)), mod5('/X/', 'b'), 0);
    const text = writeCopiedStrands(other.design!, other.design!.strands)!;
    state = act(state, { type: 'pasteStrands', text, to: { helix: 1, forward: true, offset: 20 }, keepColor: true, extendHelices: true });
    expect(state.design!.strands.map((s) => s.modification5p?.displayText)).toEqual(['a', undefined, 'a']);
  });
});
