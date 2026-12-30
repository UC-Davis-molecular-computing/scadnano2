import { describe, expect, test } from 'vitest';
import { describeAction, type Action, type EditAction } from '../src/actions.ts';
import { appReducer } from '../src/reducers/appReducer.ts';
import type { StrandFields, SubstrandFields, VendorFieldsChange } from '../src/reducers/strandFields.ts';
import { INITIAL_STATE, type AppState } from '../src/state/appState.ts';
import { createDesign, createHelices } from '../src/state/createDesign.ts';
import { SCAFFOLD_COLOR, STAPLE_COLORS, type Domain, type Strand, type VendorFields } from '../src/state/design.ts';
import { partsOf, type Part, type SelectMode } from '../src/state/parts.ts';
import type { Address } from '../src/state/queries.ts';
import { readDesign } from '../src/state/readDesign.ts';
import { writeDesign } from '../src/state/writeDesign.ts';
import { drawStrand } from './drawStrand.ts';

type Drawing = ReturnType<typeof drawStrand>;

const stateWith = (numHelices: number, ...drawings: Drawing[]): AppState => ({
  ...INITIAL_STATE,
  design: createDesign({ helices: createHelices(numHelices, 'square'), grid: 'square', strands: drawings.map((drawing) => drawing.build()) }),
});

/** A base in the middle of the first domain of strand `i`. */
function of(state: AppState, i: number): Address {
  const domain = state.design!.strands[i]!.substrands.find((ss): ss is Domain => ss.type === 'domain')!;
  return { helix: domain.helix, forward: domain.forward, offset: domain.start + 2 };
}

const act = (state: AppState, action: Action): AppState => appReducer(state, action);
const setStrands = (state: AppState, fields: StrandFields, ...is: number[]): AppState =>
  act(state, { type: 'setStrandFields', strands: is.map((i) => of(state, i)), fields });
const setSubstrands = (state: AppState, fields: SubstrandFields, ...substrands: Part[]): AppState =>
  act(state, { type: 'setSubstrandFields', substrands, fields });
const setScaffold = (state: AppState, isScaffold: boolean, ...is: number[]): AppState =>
  act(state, { type: 'setScaffold', strands: is.map((i) => of(state, i)), isScaffold });
const setVendor = (state: AppState, change: VendorFieldsChange, ...is: number[]): AppState =>
  act(state, { type: 'setVendorFields', strands: is.map((i) => of(state, i)), change });
const removeVendor = (state: AppState, ...is: number[]): AppState =>
  act(state, { type: 'removeVendorFields', strands: is.map((i) => of(state, i)) });

const strand = (state: AppState, i: number): Strand => state.design!.strands[i]!;
/** The parts of strand `i` that can be selected in this mode. */
const parts = (state: AppState, i: number, mode: SelectMode): Part[] => partsOf(strand(state, i), mode).map(({ part }) => part);
const substrandFields = (state: AppState, i: number) => strand(state, i).substrands.map(({ name, label, color }) => [name, label, color]);
const vendor = (scale: string, purification: string, plate?: string, well?: string): VendorFields =>
  ({ scale, purification, plate, well, unknownFields: {} });
const vendors = (state: AppState) => state.design!.strands.map((s) => s.vendorFields);

const right = (helix = 0, start = 0, end = 16): Drawing => drawStrand(helix, start).to(end);
const left = (helix = 0, start = 0, end = 16): Drawing => drawStrand(helix, end).to(start);
/** An extension, domain, loopout, domain and extension. */
const withAllKinds = (): Drawing => drawStrand(0, 0).extension(3).to(8).loopout(1, 4).to(0).extension(2);

describe('strands', () => {
  test('names and labels are set and removed', () => {
    const state = stateWith(2, right(), left().name('old').label('old'), right(1));
    const set = setStrands(state, { name: 'n', label: 'l' }, 0, 1);
    expect(set.design!.strands.map((s) => [s.name, s.label])).toEqual([['n', 'l'], ['n', 'l'], [undefined, undefined]]);
    expect(strand(set, 2)).toBe(strand(state, 2));
    const removed = setStrands(set, { name: null }, 0, 1);
    expect(removed.design!.strands.map((s) => [s.name, s.label])).toEqual([[undefined, 'l'], [undefined, 'l'], [undefined, undefined]]);
    expect(setStrands(removed, { label: null }, 1).design!.strands[1]!.label).toBeUndefined();
  });

  test('colors, keeping the colors of substrands and everything else', () => {
    const state = stateWith(2, withAllKinds().domainColor('#00ff00').name('s'), right(0, 16, 24));
    const colored = setStrands(state, { color: '#123456' }, 0, 1);
    expect(colored.design!.strands.map((s) => s.color)).toEqual(['#123456', '#123456']);
    expect({ ...strand(colored, 0), color: undefined }).toEqual({ ...strand(state, 0), color: undefined });
  });

  test('a strand is given by any of its bases, and several bases of one strand change it once', () => {
    const state = stateWith(2, drawStrand(0, 0).to(8).cross(1).to(0));
    const named = act(state, { type: 'setStrandFields', strands: [
      { helix: 0, forward: true, offset: 7 }, { helix: 1, forward: false, offset: 3 }, { helix: 1, forward: true, offset: 3 },
    ], fields: { name: 'x' } });
    expect(named.design!.strands.map((s) => s.name)).toEqual(['x']);
    expect(named.undoRedo.undo).toHaveLength(1);
  });
});

describe('substrands', () => {
  test('names, labels and colors of domains, loopouts and extensions', () => {
    const state = stateWith(2, withAllKinds());
    for (const mode of ['domain', 'loopout', 'extension'] as const) {
      const set = setSubstrands(state, { name: 'n', label: 'l', color: '#abcdef' }, ...parts(state, 0, mode));
      const kinds = { domain: 'domain', loopout: 'loopout', extension: 'extension' }[mode];
      expect(substrandFields(set, 0)).toEqual(strand(state, 0).substrands.map((ss) =>
        ss.type === kinds ? ['n', 'l', '#abcdef'] : [undefined, undefined, undefined]));
    }
  });

  test('one extension of a strand, and the 3\' one', () => {
    const state = stateWith(2, withAllKinds());
    const [ext5p, ext3p] = parts(state, 0, 'extension');
    expect([ext5p!.kind, ext3p!.kind]).toEqual(['extension5p', 'extension3p']);
    expect(substrandFields(setSubstrands(state, { name: 'e' }, ext3p!), 0).map(([name]) => name))
      .toEqual([undefined, undefined, undefined, undefined, 'e']);
  });

  test('names, labels and colors are removed; without a color a substrand has the strand\'s', () => {
    const state = stateWith(2, drawStrand(0, 0).to(8).domainName('a').domainLabel('b').domainColor('#ff0000')
      .loopout(1, 3).domainColor('#00ff00').to(0));
    const all = [...parts(state, 0, 'domain'), ...parts(state, 0, 'loopout')];
    expect(substrandFields(setSubstrands(state, { color: null }, ...all), 0))
      .toEqual([['a', 'b', undefined], [undefined, undefined, undefined], [undefined, undefined, undefined]]);
    expect(substrandFields(setSubstrands(state, { name: null, label: null }, ...all), 0))
      .toEqual([[undefined, undefined, '#ff0000'], [undefined, undefined, '#00ff00'], [undefined, undefined, undefined]]);
  });

  test('several parts of several strands at once, leaving other strands and the strand fields', () => {
    const state = stateWith(2, drawStrand(0, 0).to(8).cross(1).to(0).name('s').color('#111111'), left(0, 8, 16), right(1, 8, 16));
    const [d0, d1] = parts(state, 0, 'domain');
    const named = setSubstrands(state, { name: 'x' }, d0!, d1!, ...parts(state, 1, 'domain'));
    expect([substrandFields(named, 0), substrandFields(named, 1)])
      .toEqual([[['x', undefined, undefined], ['x', undefined, undefined]], [['x', undefined, undefined]]]);
    expect([strand(named, 0).name, strand(named, 0).color]).toEqual(['s', '#111111']);
    expect(strand(named, 2)).toBe(strand(state, 2));
    expect(named.undoRedo.undo).toHaveLength(1);
  });

  test('parts that are not substrands, or not there, are left out', () => {
    const state = stateWith(2, drawStrand(0, 0).to(8).cross(1).to(0));
    const others = [...parts(state, 0, 'strand'), ...parts(state, 0, 'crossover'), { kind: 'domain', helix: 0, forward: false, offset: 3 } as Part];
    expect(setSubstrands(state, { name: 'x' }, ...others)).toBe(state);
  });
});

describe('scaffold and staple', () => {
  test('a scaffold gets the scaffold color, and staples the next staple colors', () => {
    const state = { ...stateWith(2, right(), left(), right(1)), nextStapleColor: STAPLE_COLORS.length - 1 };
    const scaffolds = setScaffold(state, true, 0, 2);
    expect(scaffolds.design!.strands.map((s) => [s.isScaffold, s.color]))
      .toEqual([[true, SCAFFOLD_COLOR], [false, strand(state, 1).color], [true, SCAFFOLD_COLOR]]);
    expect(scaffolds.nextStapleColor).toBe(state.nextStapleColor);
    const staples = setScaffold(scaffolds, false, 0, 2);
    expect(staples.design!.strands.map((s) => [s.isScaffold, s.color]))
      .toEqual([[false, STAPLE_COLORS.at(-1)], [false, strand(state, 1).color], [false, STAPLE_COLORS[0]]]);
    expect(staples.nextStapleColor).toBe(1);
  });

  test('strands that already are so are left alone, and take no staple color', () => {
    const state = stateWith(2, right().scaffold().color('#123456'), left().color('#654321'), right(1).scaffold());
    expect(setScaffold(state, true, 0, 2)).toBe(state);
    expect(setScaffold(state, false, 1)).toBe(state);
    const staples = setScaffold(state, false, 0, 1);
    expect(staples.design!.strands.map((s) => s.color)).toEqual([STAPLE_COLORS[state.nextStapleColor], '#654321', strand(state, 2).color]);
    expect(strand(staples, 1)).toBe(strand(state, 1));
    expect(staples.nextStapleColor).toBe(state.nextStapleColor + 1);
    expect(strand(setScaffold(state, true, 0, 1), 0)).toBe(strand(state, 0));
  });
});

describe('vendor fields', () => {
  const unknown = { ...vendor('25nm', 'STD', 'P1', 'A1'), unknownFields: { extra: 1 } };
  const state = stateWith(2, right(), left().vendorFields(unknown), right(1).vendorFields(vendor('100nm', 'HPLC')));

  test('scale and purification, on strands with and without vendor fields, keeping plate, well and unknown fields', () => {
    const set = setVendor(state, { scale: '1um', purification: 'PAGE' }, 0, 1, 2);
    expect(vendors(set)).toEqual([vendor('1um', 'PAGE'), { ...unknown, scale: '1um', purification: 'PAGE' }, vendor('1um', 'PAGE')]);
  });

  test('only a scale or a purification changes strands with vendor fields', () => {
    const scaled = setVendor(state, { scale: '1um' }, 0, 1, 2);
    expect(vendors(scaled)).toEqual([undefined, { ...unknown, scale: '1um' }, vendor('1um', 'HPLC')]);
    expect(strand(scaled, 0)).toBe(strand(state, 0));
    expect(vendors(setVendor(state, { purification: 'PAGE' }, 2))[2]).toEqual(vendor('100nm', 'PAGE'));
  });

  test('plate and well', () => {
    const set = setVendor(state, { plate: 'P2', well: 'B3' }, 1, 2);
    expect(vendors(set)).toEqual([undefined, { ...unknown, plate: 'P2', well: 'B3' }, vendor('100nm', 'HPLC', 'P2', 'B3')]);
  });

  test('a plate without a well keeps the well, or gets an empty one, and the other way around', () => {
    expect(vendors(setVendor(state, { plate: 'P2' }, 1, 2)).slice(1))
      .toEqual([{ ...unknown, plate: 'P2' }, vendor('100nm', 'HPLC', 'P2', '')]);
    expect(vendors(setVendor(state, { well: 'C4' }, 1, 2)).slice(1))
      .toEqual([{ ...unknown, well: 'C4' }, vendor('100nm', 'HPLC', '', 'C4')]);
  });

  test('a strand without vendor fields gets a plate and well only with a scale and purification', () => {
    expect(setVendor(state, { plate: 'P2', well: 'B3' }, 0)).toBe(state);
    expect(setVendor(state, { scale: '1um', plate: 'P2', well: 'B3' }, 0)).toBe(state);
    const set = setVendor(state, { scale: '1um', purification: 'PAGE', plate: 'P2', well: 'B3' }, 0);
    expect(vendors(set)[0]).toEqual(vendor('1um', 'PAGE', 'P2', 'B3'));
  });

  test('removing plate and well', () => {
    for (const change of [{ plate: null }, { well: null }, { plate: null, well: null }]) {
      const removed = setVendor(state, change, 0, 1, 2);
      expect(vendors(removed)).toEqual([undefined, { ...unknown, plate: undefined, well: undefined }, vendor('100nm', 'HPLC')]);
      expect(strand(removed, 2)).toBe(strand(state, 2));
    }
    expect(setVendor(state, { plate: null }, 0, 2)).toBe(state);
  });

  test('removing all vendor fields', () => {
    expect(vendors(removeVendor(state, 0, 1, 2))).toEqual([undefined, undefined, undefined]);
    expect(vendors(removeVendor(state, 2))).toEqual([undefined, unknown, undefined]);
    expect(removeVendor(state, 0)).toBe(state);
  });
});

test('the same state when nothing changes', () => {
  const state = stateWith(2, drawStrand(0, 0).to(8).domainName('a').loopout(1, 3).to(0).name('s').label('l').color('#123456')
    .vendorFields(vendor('25nm', 'STD', 'P1', 'A1')), right(0, 8, 16));
  expect(setStrands(state, { name: 's', label: 'l', color: '#123456' }, 0)).toBe(state);
  expect(setStrands(state, { name: null, label: null }, 1)).toBe(state);
  expect(setStrands(state, {}, 0, 1)).toBe(state);
  expect(setStrands(state, { name: 'x' })).toBe(state);
  expect(setStrands(state, { name: 'x' }, 0).design!.strands[1]).toBe(strand(state, 1));
  expect(act(state, { type: 'setStrandFields', strands: [{ helix: 1, forward: true, offset: 0 }], fields: { name: 'x' } })).toBe(state);
  expect(setSubstrands(state, { name: 'a', color: null }, ...parts(state, 0, 'domain').slice(0, 1))).toBe(state);
  expect(setSubstrands(state, { label: null }, ...parts(state, 0, 'loopout'))).toBe(state);
  expect(setVendor(state, { scale: '25nm', purification: 'STD', plate: 'P1', well: 'A1' }, 0)).toBe(state);
  expect(setVendor(state, { scale: '25nm' }, 0, 1)).toBe(state);
  expect(removeVendor(state, 1)).toBe(state);
});

test('saving and loading gives the same design', () => {
  let state = stateWith(2, withAllKinds(), right(0, 16, 24), left(1, 16, 24).vendorFields(vendor('25nm', 'STD', 'P1', 'A1')));
  state = setStrands(state, { name: 's', label: 'l', color: '#123456' }, 0);
  state = setSubstrands(state, { name: 'n', label: 'm', color: '#abcdef' }, ...parts(state, 0, 'domain'), ...parts(state, 0, 'loopout'),
    ...parts(state, 0, 'extension'));
  state = setScaffold(state, true, 1);
  state = setVendor(state, { scale: '1um', purification: 'PAGE', plate: 'P2' }, 1);
  state = setVendor(state, { scale: '100nm' }, 2);
  const loaded = readDesign(writeDesign(state.design!));
  const fields = (strands: readonly Strand[]) => strands.map((s) =>
    [s.name, s.label, s.color, s.isScaffold, s.vendorFields, s.substrands.map(({ name, label, color }) => [name, label, color])]);
  expect(fields(loaded.strands)).toEqual(fields(state.design!.strands));
  expect(writeDesign(loaded)).toBe(writeDesign(state.design!));
});

test('descriptions in the Edit menu', () => {
  const strands = [{ helix: 0, forward: true, offset: 0 }];
  const d = (action: EditAction): string => describeAction(action);
  expect(d({ type: 'setStrandFields', strands, fields: { name: 'a' } })).toBe('set strand name');
  expect(d({ type: 'setStrandFields', strands, fields: { label: null } })).toBe('remove strand label');
  expect(d({ type: 'setStrandFields', strands, fields: { name: 'a', color: '#000000' } })).toBe('set strand name and color');
  expect(d({ type: 'setStrandFields', strands, fields: {} })).toBe('set strand fields');
  expect(d({ type: 'setSubstrandFields', substrands: [], fields: { name: 'a', label: 'b', color: null } }))
    .toBe('set substrand name, label and color');
  const domain = { kind: 'domain' as const, helix: 0, forward: true, offset: 0 };
  expect(d({ type: 'setSubstrandFields', substrands: [domain, domain], fields: { color: null } })).toBe('remove domain color');
  expect(d({ type: 'setSubstrandFields', substrands: [domain, { ...domain, kind: 'extension5p' }], fields: { name: 'a' } }))
    .toBe('set substrand name');
  expect(d({ type: 'setScaffold', strands, isScaffold: true })).toBe('set scaffold');
  expect(d({ type: 'setScaffold', strands, isScaffold: false })).toBe('set staple');
  expect(d({ type: 'setVendorFields', strands, change: { plate: null } })).toBe('remove plate/well vendor fields');
  expect(d({ type: 'removeVendorFields', strands })).toBe('remove vendor fields');
});

test('undo and redo', () => {
  const state = stateWith(2, right(), left(), right(1));
  const named = setStrands(state, { name: 'a' }, 0, 1);
  expect(named.undoRedo.undo).toEqual([{ description: 'set strand name', design: state.design }]);
  const colored = setSubstrands(named, { color: '#ff0000' }, ...parts(named, 2, 'domain'));
  const scaffold = setScaffold(colored, true, 0);
  const vendored = setVendor(scaffold, { scale: '25nm', purification: 'STD' }, 0, 1, 2);
  const removed = removeVendor(vendored, 1);
  expect(removed.undoRedo.undo.map((item) => item.description))
    .toEqual(['set strand name', 'set domain color', 'set scaffold', 'assign vendor fields', 'remove vendor fields']);
  expect(removed.undoRedo.undo.at(-1)!.design).toBe(vendored.design);
  const undone = act(removed, { type: 'undo', times: 5 });
  expect(undone.design).toBe(state.design);
  expect(act(undone, { type: 'redo', times: 3 }).design).toBe(scaffold.design);
});
