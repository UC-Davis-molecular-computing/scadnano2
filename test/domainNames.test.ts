import { describe, expect, test } from 'vitest';
import { appReducer } from '../src/reducers/appReducer.ts';
import { complementName } from '../src/reducers/dna.ts';
import { INITIAL_STATE, type AppState } from '../src/state/appState.ts';
import { createDesign, createHelices } from '../src/state/createDesign.ts';
import type { Address } from '../src/state/queries.ts';
import { drawStrand } from './drawStrand.ts';

type Drawing = ReturnType<typeof drawStrand>;
type Names = (string | undefined)[][];

const stateWith = (numHelices: number, ...drawings: Drawing[]): AppState => ({
  ...INITIAL_STATE,
  design: createDesign({
    helices: createHelices(numHelices, 'square').map((fields) => ({ ...fields, minOffset: 0, maxOffset: 64 })),
    strands: drawings.map((drawing) => drawing.build()),
  }),
});

const at = (helix: number, forward: boolean, offset: number): Address => ({ helix, forward, offset });

const fromStrands = (state: AppState, ...strands: Address[]): AppState =>
  appReducer(state, { type: 'assignDomainNameComplementsFromBoundStrands', strands });
const fromDomains = (state: AppState, ...domains: Address[]): AppState =>
  appReducer(state, { type: 'assignDomainNameComplementsFromBoundDomains', domains });

/** The name of each substrand of each strand. */
const names = (state: AppState): Names => state.design!.strands.map((strand) => strand.substrands.map((ss) => ss.name));

test('complementName', () => {
  expect(['ABC', 'ABC*', 'a**', ''].map(complementName)).toEqual(['ABC*', 'ABC', 'a*', '*']);
});

// The Dart tests that allow either of two results expect the one where the first domain gets a name.
describe('one helix, as in the Dart tests', () => {
  /** A strand going right on 0 to `end`, then left from `end` to 0. */
  const hairpin = (end: number, name1?: string, name2?: string, circular = false): Drawing => {
    let drawing = drawStrand(0, 0).to(end);
    if (name1) drawing = drawing.domainName(name1);
    drawing = drawing.cross(0, 8).to(0);
    if (name2) drawing = drawing.domainName(name2);
    return circular ? drawing.circular() : drawing;
  };
  const right = (end: number, name?: string): Drawing => name ? drawStrand(0, 0).to(end).domainName(name) : drawStrand(0, 0).to(end);
  const left = (name?: string): Drawing => name ? drawStrand(0, 8).to(0).domainName(name) : drawStrand(0, 8).to(0);
  const all = [at(0, true, 0), at(0, false, 0)];

  test.for<[string, AppState, Address[], Names]>([
    ['hairpin, both named, bound', stateWith(1, hairpin(8, 'ABC', 'XYZ')), all, [['XYZ*', 'XYZ']]],
    ['hairpin, both named, ends differ', stateWith(1, hairpin(9, 'ABC', 'XYZ')), all, [['ABC', 'XYZ']]],
    ['hairpin, no names', stateWith(1, hairpin(8)), all, [[undefined, undefined]]],
    ['two strands, both named, bound', stateWith(1, right(8, 'ABC'), left('XYZ')), all, [['XYZ*'], ['XYZ']]],
    ['two strands, both named, ends differ', stateWith(1, right(9, 'ABC'), left('XYZ')), all, [['ABC'], ['XYZ']]],
    ['two strands, no names', stateWith(1, right(8), left()), all, [[undefined], [undefined]]],
    ['two strands, both named, one selected', stateWith(1, right(8, 'ABC'), left('XYZ')), [all[0]!], [['XYZ*'], ['XYZ']]],
    ['two strands, ends differ, one selected', stateWith(1, right(9, 'ABC'), left('XYZ')), [all[0]!], [['ABC'], ['XYZ']]],
    ['two strands, no names, one selected', stateWith(1, right(8), left()), [all[0]!], [[undefined], [undefined]]],
    ['two strands, no names, ends differ, one selected', stateWith(1, right(9), left()), [all[0]!], [[undefined], [undefined]]],
    ['circular, first named', stateWith(1, hairpin(8, 'ABC', undefined, true)), all, [['ABC', 'ABC*']]],
    ['hairpin, second named', stateWith(1, hairpin(8, undefined, 'DEF')), all, [['DEF*', 'DEF']]],
    ['circular, both named, bound', stateWith(1, hairpin(8, 'ABC', 'JKL*', true)), all, [['JKL', 'JKL*']]],
    ['circular, both named, first selected', stateWith(1, hairpin(8, 'ABC', 'JKL*', true)), [all[0]!], [['JKL', 'JKL*']]],
    ['circular, first named and selected', stateWith(1, hairpin(8, 'ABC', undefined, true)), [all[0]!], [['ABC', undefined]]],
    ['circular, first named, second selected', stateWith(1, hairpin(8, 'ABC', undefined, true)), [all[1]!], [['ABC', 'ABC*']]],
    ['hairpin, both named, second selected', stateWith(1, hairpin(8, 'JKL', 'DEF')), [all[1]!], [['JKL', 'JKL*']]],
  ])('%s', ([, state, addresses, expected]) => {
    expect(names(fromDomains(state, ...addresses))).toEqual(expected);
    // selecting a strand selects all its domains, so a single domain of the only strand is not a test for strands
    if (addresses.length > 1 || state.design!.strands.length > 1) {
      expect(names(fromStrands(state, ...addresses))).toEqual(expected);
    }
  });

  test('circular, both named, ends differ', () => {
    const state = stateWith(1, drawStrand(0, 0).to(8).domainName('JKL').cross(0, 4).to(1).domainName('JKL*').circular());
    expect(names(fromDomains(state, at(0, true, 0), at(0, false, 1)))).toEqual([['JKL', 'JKL*']]);
  });

  test('hairpin, first named, second ends differ and is selected', () => {
    const state = stateWith(1, drawStrand(0, 0).to(8).domainName('JKL').cross(0, 8).to(2));
    expect(names(fromDomains(state, at(0, false, 2)))).toEqual([['JKL', undefined]]);
  });
});

describe('strands on two helices', () => {
  /*  0              16               32      40       50
   0  /------------------------------\        [-------->
     |<--------------++--------------])       <--------]
     |               ||       GHI      )          JKL
     |       ABC     ||                )
   1 |[--------------++-------------->)
      \--------------]<--------------/
                             DEF*                        */
  const state = stateWith(2,
    drawStrand(1, 16).to(0).cross(0, 0).to(32).loopout(1, 3, 32).to(16).domainName('DEF*').scaffold(),
    drawStrand(1, 0).to(16).domainName('ABC').cross(0, 16).to(0),
    drawStrand(0, 32).to(16).domainName('GHI').cross(1, 16).to(32),
    drawStrand(0, 40).to(50),
    drawStrand(0, 50).to(40).domainName('JKL'),
  );
  const [scaffold, abc, ghi, right, jkl] = [at(1, false, 0), at(1, true, 0), at(0, false, 20), at(0, true, 45), at(0, false, 45)];
  const before: Names = [[undefined, undefined, undefined, 'DEF*'], ['ABC', undefined], ['GHI', undefined], [undefined], ['JKL']];

  test.for<[string, Address[], Names]>([
    ['all strands', [scaffold, abc, ghi, right, jkl], [['ABC*', undefined, undefined, 'DEF*'], ['ABC', undefined], ['GHI', 'DEF'], ['JKL*'], ['JKL']]],
    ['the strand bound to JKL', [right], [before[0]!, before[1]!, before[2]!, ['JKL*'], ['JKL']]],
    ['the scaffold and the strand bound to JKL', [scaffold, right], [['ABC*', undefined, undefined, 'DEF*'], before[1]!, before[2]!, ['JKL*'], ['JKL']]],
    ['the scaffold and the GHI strand', [scaffold, ghi], [['ABC*', undefined, undefined, 'DEF*'], before[1]!, ['GHI', 'DEF'], [undefined], ['JKL']]],
    ['two addresses on the same strand', [at(1, false, 3), at(0, true, 3), right], [['ABC*', undefined, undefined, 'DEF*'], before[1]!, before[2]!, ['JKL*'], ['JKL']]],
  ])('%s', ([, strands, expected]) => {
    expect(names(state)).toEqual(before);
    expect(names(fromStrands(state, ...strands))).toEqual(expected);
  });

  test('only the domains selected', () => {
    expect(names(fromDomains(state, scaffold, at(1, true, 20), right))).toEqual(
      [['ABC*', undefined, undefined, 'DEF*'], before[1]!, ['GHI', 'DEF'], ['JKL*'], ['JKL']]);
  });

  test('only the names change, and it can be undone', () => {
    const after = fromStrands(state, right);
    const expected = state.design!.strands.map((strand, i) => i !== 3 ? strand
      : { ...strand, substrands: strand.substrands.map((ss) => ({ ...ss, name: 'JKL*' })) });
    expect(after.design).toEqual({ ...state.design, strands: expected });
    expect(after.design!.strands.filter((strand, i) => strand !== state.design!.strands[i])).toHaveLength(1);
    expect(after.undoRedo.undo).toEqual([{ description: 'assign domain name complement from bound strands', design: state.design }]);
    expect(appReducer(after, { type: 'undo', times: 1 }).design).toBe(state.design);
    const byDomains = fromDomains(state, right);
    expect(byDomains.design).toEqual(after.design);
    expect(byDomains.undoRedo.undo).toEqual([{ description: 'assign domain name complement from bound domains', design: state.design }]);
  });

  test('the same state when nothing changes', () => {
    expect(fromStrands(state, right)).not.toBe(state);
    expect(fromStrands(state, abc)).toBe(state);
    expect(fromStrands(state)).toBe(state);
    expect(fromDomains(state)).toBe(state);
    expect(fromStrands(state, at(0, true, 60), at(1, false, 40))).toBe(state);
    expect(fromDomains(state, jkl, at(0, false, 3))).toBe(state);
    const named = fromStrands(state, scaffold, abc, ghi, right, jkl);
    expect(fromStrands(named, scaffold, abc, ghi, right, jkl)).toBe(named);
  });
});

describe('circular strands on one helix', () => {
  /*  0       8       16      24      32
        ABC
   0  /------\[------\/------> /------\
      \------/<------/\------] \---/
                DEF     GHI     JKL*     */
  const state = stateWith(1,
    drawStrand(0, 0).to(8).domainName('ABC').cross(0, 8).to(0).circular(),
    drawStrand(0, 8).to(16).cross(0, 16).to(8).domainName('DEF'),
    drawStrand(0, 24).to(16).domainName('GHI').cross(0, 16).to(24),
    drawStrand(0, 25).to(33).cross(0, 29).to(26).domainName('JKL*').circular(),
  );
  const [abc, def, ghi, jkl] = [at(0, true, 0), at(0, true, 8), at(0, false, 16), at(0, true, 25)];

  test.for<[string, Address[], Names]>([
    ['all strands', [abc, def, ghi, jkl], [['ABC', 'ABC*'], ['DEF*', 'DEF'], ['GHI', 'GHI*'], [undefined, 'JKL*']]],
    ['the ABC strand', [abc], [['ABC', 'ABC*'], [undefined, 'DEF'], ['GHI', undefined], [undefined, 'JKL*']]],
    ['the ABC and GHI strands', [abc, ghi], [['ABC', 'ABC*'], [undefined, 'DEF'], ['GHI', 'GHI*'], [undefined, 'JKL*']]],
  ])('%s', ([, strands, expected]) => {
    expect(names(fromStrands(state, ...strands))).toEqual(expected);
  });
});

describe('domains with a different start or end', () => {
  test('get no name, even if another domain is bound to all of them', () => {
    const state = stateWith(1,
      drawStrand(0, 0).to(16),
      drawStrand(0, 8).to(0).domainName('a'),
      drawStrand(0, 16).to(8).domainName('b'),
      drawStrand(0, 20).to(30).domainName('c'),
      drawStrand(0, 31).to(20),
    );
    const after = fromStrands(state, at(0, true, 0), at(0, false, 20));
    expect(after).toBe(state);
    expect(names(fromDomains(state, at(0, false, 0), at(0, false, 8)))).toEqual([[undefined], ['a'], ['b'], ['c'], [undefined]]);
  });
});

describe('two selected bound domains', () => {
  const state = stateWith(1, drawStrand(0, 0).to(8).domainName('ABC'), drawStrand(0, 8).to(0).domainName('XYZ'));

  test.for<[string, Address[], Names]>([
    ['first, then second', [at(0, true, 0), at(0, false, 0)], [['XYZ*'], ['XYZ']]],
    ['second, then first', [at(0, false, 0), at(0, true, 0)], [['ABC'], ['ABC*']]],
  ])('do not swap names: %s', ([, domains, expected]) => {
    expect(names(fromDomains(state, ...domains))).toEqual(expected);
  });

  test('already complementary, nothing changes', () => {
    const named = fromDomains(state, at(0, true, 0));
    expect(fromDomains(named, at(0, true, 0), at(0, false, 0))).toBe(named);
    expect(fromStrands(named, at(0, false, 0), at(0, true, 0))).toBe(named);
  });
});
