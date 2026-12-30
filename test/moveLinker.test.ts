import { describe, expect, test } from 'vitest';
import { describeAction, type Action } from '../src/actions.ts';
import { appReducer } from '../src/reducers/appReducer.ts';
import { INITIAL_STATE, type AppState } from '../src/state/appState.ts';
import { checkDesign } from '../src/state/checkDesign.ts';
import { createDesign, createHelices } from '../src/state/createDesign.ts';
import type {
  Domain, Modification3Prime, Modification5Prime, ModificationInternal, Strand, VendorFields,
} from '../src/state/design.ts';
import { end3p, end5p, strandDnaSequence, type DomainEnd } from '../src/state/queries.ts';
import { readDesign } from '../src/state/readDesign.ts';
import { writeDesign } from '../src/state/writeDesign.ts';
import { drawStrand } from './drawStrand.ts';

type Drawing = ReturnType<typeof drawStrand>;

const stateWith = (...drawings: Drawing[]): AppState => ({
  ...INITIAL_STATE,
  design: createDesign({ helices: createHelices(3, 'square'), grid: 'square', strands: drawings.map((drawing) => drawing.build()) }),
});

const act = (state: AppState, action: Action): AppState => appReducer(state, action);
const move = (state: AppState, fixedEnd: DomainEnd, to: DomainEnd, linker: 'crossover' | 'loopout' = 'crossover'): AppState =>
  act(state, { type: 'moveLinker', fixedEnd, to, linker });

const strand = (state: AppState, i: number): Strand => state.design!.strands[i]!;
/** Domain `j` of strand `i`. */
const dom = (state: AppState, i: number, j = 0): Domain =>
  strand(state, i).substrands.filter((ss): ss is Domain => ss.type === 'domain')[j]!;
const shape = (s: Strand): string[] => s.substrands.map((ss) => ss.type === 'domain'
  ? `${ss.helix}${ss.forward ? '+' : '-'}${ss.start}-${ss.end}` : `${ss.type[0]}${ss.numBases}`);
const shapes = (state: AppState): string[][] => state.design!.strands.map(shape);
const seqs = (state: AppState): (string | undefined)[] => state.design!.strands.map(strandDnaSequence);

const base = { connectorLength: 4, unknownFields: {} };
const mod5 = (code: string): Modification5Prime => ({ ...base, location: "5'", vendorCode: code, displayText: code });
const mod3 = (code: string): Modification3Prime => ({ ...base, location: "3'", vendorCode: code, displayText: code });
const modInt = (code: string): ModificationInternal => ({ ...base, location: 'internal', vendorCode: code, displayText: code });
const mods = (s: Strand): [string | undefined, string | undefined, [number, string][]] =>
  [s.modification5p?.vendorCode, s.modification3p?.vendorCode, [...s.modificationsInt].map(([i, m]) => [i, m.vendorCode])];
const vendor = (scale: string): VendorFields => ({ scale, purification: 'STD', unknownFields: {} });

const A = 'AAAAAAAA', C = 'CCCCCCCC', G = 'GGGGGGGG';

/*
 * Fixed end 3' (the second diagram of the Dart reducer): strand 0 goes right on helix 0, then by a crossover left on
 * helix 1; strand 2 goes left on helix 1. Strand 1 is in between, to see where the strands go in the list.
 */
const from3p = () => drawStrand(0, 0).to(8).cross(1).to(0);
const to3p = () => drawStrand(1, 24).to(16);
const other = () => drawStrand(2, 0).to(8);
const fixed3p = (state: AppState, i = 0) => end3p(dom(state, i, 0));
const target3p = (state: AppState, i = 2) => end5p(dom(state, i));

/* Fixed end 5' (the first diagram): strand 0 goes right on helix 1, then by a crossover left on helix 0; strand 2 goes right on helix 1. */
const from5p = () => drawStrand(1, 0).to(8).cross(0).to(0);
const to5p = () => drawStrand(1, 16).to(24);
const fixed5p = (state: AppState, i = 0) => end5p(dom(state, i, 1));
const target5p = (state: AppState, i = 2) => end3p(dom(state, i));

describe('moving a crossover', () => {
  test("with the fixed end 3': the joined strand takes the place of the cut one, the part left over that of the other", () => {
    const state = stateWith(from3p().sequence(A + C), other(), to3p().sequence(G));
    const moved = move(state, fixed3p(state), target3p(state));
    expect(shapes(moved)).toEqual([['0+0-8', '1-16-24'], ['2+0-8'], ['1-0-8']]);
    expect(seqs(moved)).toEqual([A + G, undefined, C]);
    expect(strand(moved, 1)).toBe(strand(state, 1));
  });

  test("with the fixed end 5'", () => {
    const state = stateWith(from5p().sequence(A + C), other(), to5p().sequence(G));
    const moved = move(state, fixed5p(state), target5p(state));
    expect(shapes(moved)).toEqual([['1+16-24', '0-0-8'], ['2+0-8'], ['1+0-8']]);
    expect(seqs(moved)).toEqual([G + C, undefined, A]);
  });

  test('the other strand first in the list', () => {
    const state = stateWith(to3p(), other(), from3p());
    const moved = move(state, fixed3p(state, 2), target3p(state, 0));
    expect(shapes(moved)).toEqual([['1-0-8'], ['2+0-8'], ['0+0-8', '1-16-24']]);
  });

  test('a strand with more domains is cut at the right crossover', () => {
    const state = stateWith(drawStrand(0, 0).to(8).cross(1).to(0).cross(2).to(8), to3p());
    const moved = move(state, end3p(dom(state, 0, 1)), end5p(dom(state, 1)));
    expect(shapes(moved)).toEqual([['0+0-8', '1-0-8', '1-16-24'], ['2+0-8']]);
  });

  test('DNA when only one of the strands has it, or neither', () => {
    const run = (s0: string | undefined, s2: string | undefined) => {
      const f = from3p(), t = to3p();
      if (s0) f.sequence(s0);
      if (s2) t.sequence(s2);
      const state = stateWith(f, other(), t);
      return seqs(move(state, fixed3p(state), target3p(state)));
    };
    const W = '????????';
    expect(run(A + C, undefined)).toEqual([A + W, undefined, C]);
    expect(run(undefined, G)).toEqual([W + G, undefined, undefined]);
    expect(run(undefined, undefined)).toEqual([undefined, undefined, undefined]); // Dart gives wildcards
  });

  test('names, colors, vendor fields and domain names', () => {
    const state = stateWith(
      from3p().name('from').color('#ff0000').vendorFields(vendor('25nm')).domainName('d'), other(),
      to3p().name('to').color('#00ff00').vendorFields(vendor('100nm')).domainName('e'));
    // the first part of the cut strand keeps its vendor fields, and the joined strand takes the fields of that part
    const moved = move(state, fixed3p(state), target3p(state));
    const fields = (s: Strand) => [s.name, s.color, s.vendorFields?.scale, s.isScaffold];
    expect(fields(strand(moved, 0))).toEqual(['from', '#ff0000', '25nm', false]);
    expect(fields(strand(moved, 2))).toEqual(['from', '#ff0000', undefined, false]);
    expect(dom(moved, 0, 1).name).toBe('e');

    // with the fixed end 5' the joined strand has the second part, without vendor fields
    const state5 = stateWith(from5p().name('from').color('#ff0000').vendorFields(vendor('25nm')), other(),
      to5p().color('#00ff00').vendorFields(vendor('100nm')));
    const moved5 = move(state5, fixed5p(state5), target5p(state5));
    expect(fields(strand(moved5, 0))).toEqual(['from', '#ff0000', undefined, false]);
    expect(fields(strand(moved5, 2))).toEqual(['from', '#ff0000', '25nm', false]);

    // a name only on the other strand
    const unnamed = stateWith(from3p(), other(), to3p().name('to'));
    expect(strand(move(unnamed, fixed3p(unnamed), target3p(unnamed)), 0).name).toBe('to');
  });

  test('a scaffold gives the joined strand its fields', () => {
    const state = stateWith(from3p().name('from').color('#ff0000').vendorFields(vendor('25nm')), other(),
      to3p().scaffold().name('scaf').color('#0066cc').vendorFields(vendor('100nm')));
    const moved = move(state, fixed3p(state), target3p(state));
    const fields = (s: Strand) => [s.name, s.color, s.vendorFields?.scale, s.isScaffold];
    expect(fields(strand(moved, 0))).toEqual(['scaf', '#0066cc', '100nm', true]);
    expect(fields(strand(moved, 2))).toEqual(['from', '#ff0000', undefined, false]);

    const scaffoldFrom = stateWith(from3p().scaffold().color('#0066cc'), other(), to3p().color('#00ff00'));
    const moved2 = move(scaffoldFrom, fixed3p(scaffoldFrom), target3p(scaffoldFrom));
    expect(fields(strand(moved2, 0))).toEqual([undefined, '#0066cc', undefined, true]);
    expect(fields(strand(moved2, 2))).toEqual([undefined, '#0066cc', undefined, true]);
  });

  test("5', 3' and internal modifications go with their parts", () => {
    const withMods = (d: Drawing) => d.modification5p(mod5('F5')).modification3p(mod3('F3'))
      .modificationInt(modInt('I2'), 2).modificationInt(modInt('I12'), 12);
    const toMods = (d: Drawing) => d.modification5p(mod5('T5')).modification3p(mod3('T3')).modificationInt(modInt('J3'), 3);
    const state = stateWith(withMods(from3p()), other(), toMods(to3p()));
    const moved = move(state, fixed3p(state), target3p(state));
    expect(mods(strand(moved, 0))).toEqual(['F5', 'T3', [[2, 'I2'], [11, 'J3']]]);
    expect(mods(strand(moved, 2))).toEqual([undefined, 'F3', [[4, 'I12']]]);

    const state5 = stateWith(withMods(from5p()), other(), toMods(to5p()));
    const moved5 = move(state5, fixed5p(state5), target5p(state5));
    expect(mods(strand(moved5, 0))).toEqual(['T5', 'F3', [[3, 'J3'], [12, 'I12']]]);
    expect(mods(strand(moved5, 2))).toEqual(['F5', undefined, [[2, 'I2']]]);
  });
});

describe('moving a loopout', () => {
  const loop3p = () => drawStrand(0, 0).to(8).loopout(1, 3).domainName('loop').to(0);
  const loop5p = () => drawStrand(1, 0).to(8).loopout(0, 3).domainName('loop').to(0);

  test("with the fixed end 3', keeping its length, DNA and name", () => {
    const state = stateWith(loop3p().sequence(A + 'CGT' + C), other(), to3p().sequence(G));
    const moved = move(state, fixed3p(state), target3p(state), 'loopout');
    expect(shapes(moved)).toEqual([['0+0-8', 'l3', '1-16-24'], ['2+0-8'], ['1-0-8']]);
    expect(seqs(moved)).toEqual([A + 'CGT' + G, undefined, C]);
    expect(strand(moved, 0).substrands[1]).toMatchObject({ type: 'loopout', numBases: 3, name: 'loop', dnaSequence: 'CGT' });
  });

  test("with the fixed end 5'", () => {
    const state = stateWith(loop5p().sequence(A + 'CGT' + C), other(), to5p().sequence(G));
    const moved = move(state, fixed5p(state), target5p(state), 'loopout');
    expect(shapes(moved)).toEqual([['1+16-24', 'l3', '0-0-8'], ['2+0-8'], ['1+0-8']]);
    expect(seqs(moved)).toEqual([G + 'CGT' + C, undefined, A]);
  });

  test('DNA when only one of the strands has it, or neither', () => {
    const run = (s0: string | undefined, s2: string | undefined) => {
      const f = loop3p(), t = to3p();
      if (s0) f.sequence(s0);
      if (s2) t.sequence(s2);
      const state = stateWith(f, other(), t);
      return seqs(move(state, fixed3p(state), target3p(state), 'loopout'));
    };
    expect(run(A + 'CGT' + C, undefined)).toEqual([A + 'CGT????????', undefined, C]);
    expect(run(undefined, G)).toEqual(['???????????' + G, undefined, undefined]);
    expect(run(undefined, undefined)).toEqual([undefined, undefined, undefined]);
  });

  test('modifications, with an internal one on the loopout staying on it', () => {
    const state = stateWith(loop3p().modification5p(mod5('F5')).modification3p(mod3('F3')).modificationInt(modInt('L'), 9)
      .modificationInt(modInt('I'), 12), other(), to3p().modificationInt(modInt('J'), 3));
    const moved = move(state, fixed3p(state), target3p(state), 'loopout');
    expect(mods(strand(moved, 0))).toEqual(['F5', undefined, [[9, 'L'], [14, 'J']]]);
    expect(mods(strand(moved, 2))).toEqual([undefined, 'F3', [[1, 'I']]]);

    const state5 = stateWith(loop5p().modificationInt(modInt('L'), 9), other(), to5p().modificationInt(modInt('J'), 3));
    const moved5 = move(state5, fixed5p(state5), target5p(state5), 'loopout');
    expect(mods(strand(moved5, 0))).toEqual([undefined, undefined, [[3, 'J'], [9, 'L']]]);
    expect(mods(strand(moved5, 2))).toEqual([undefined, undefined, []]);
  });
});

describe('refused, giving the same state', () => {
  test('a circular strand', () => {
    const state = stateWith(from3p().circular(), other(), to3p());
    expect(move(state, fixed3p(state), target3p(state))).toBe(state);
  });

  test('the same strand', () => {
    const state = stateWith(from3p(), other());
    expect(move(state, fixed3p(state), end5p(dom(state, 0, 0)))).toBe(state);
    const loop = stateWith(drawStrand(0, 0).to(8).loopout(1, 3).to(0));
    expect(move(loop, end3p(dom(loop, 0, 0)), end5p(dom(loop, 0, 0)), 'loopout')).toBe(loop);
  });

  test('no crossover or loopout at the fixed end', () => {
    const state = stateWith(from3p(), other(), to3p(), drawStrand(2, 16).to(24));
    expect(move(state, end3p(dom(state, 0, 1)), target3p(state))).toBe(state); // the 3' end of the strand
    expect(move(state, end5p(dom(state, 0, 0)), end3p(dom(state, 3)))).toBe(state); // the 5' end of the strand
    expect(move(state, { ...fixed3p(state), offset: 5 }, target3p(state))).toBe(state); // not an end of a domain
    expect(move(state, { helix: 2, forward: false, offset: 3, is5p: false }, target3p(state))).toBe(state); // no domain
  });

  test('an extension at the fixed end', () => {
    const state = stateWith(drawStrand(0, 0).to(8).extension(5), drawStrand(0, 16).extension(5).to(24), to3p(), to5p());
    expect(move(state, end3p(dom(state, 0)), end5p(dom(state, 2)))).toBe(state);
    expect(move(state, end5p(dom(state, 1)), end3p(dom(state, 3)))).toBe(state);
  });

  test("`to` not the end of a strand", () => {
    const state = stateWith(from3p(), drawStrand(2, 16).to(24).cross(0).to(16), to3p().extension(4),
      drawStrand(2, 40).extension(2).to(32));
    const fixed = fixed3p(state);
    expect(move(state, fixed, end5p(dom(state, 1, 1)))).toBe(state); // after a crossover
    expect(move(state, fixed, { ...end5p(dom(state, 2)), offset: 20 })).toBe(state); // the middle of a domain
    expect(move(state, fixed, end5p(dom(state, 3)))).toBe(state); // an extension there
    expect(move(state, fixed, { helix: 2, forward: true, offset: 50, is5p: true })).toBe(state); // nothing there
    expect(move(state, fixed, end5p(dom(state, 2)))).not.toBe(state); // but its 5' end is fine
  });

  test("both 5' or both 3' ends", () => {
    const state = stateWith(from3p(), other(), to3p(), to5p());
    expect(move(state, fixed3p(state), end3p(dom(state, 2)))).toBe(state);
    expect(move(state, end5p(dom(state, 0, 1)), end5p(dom(state, 3)))).toBe(state);
  });
});

test('descriptions in the Edit menu', () => {
  const end: DomainEnd = { helix: 0, forward: true, offset: 0, is5p: true };
  expect(describeAction({ type: 'moveLinker', fixedEnd: end, to: end, linker: 'crossover' })).toBe('move crossover');
  expect(describeAction({ type: 'moveLinker', fixedEnd: end, to: end, linker: 'loopout' })).toBe('move loopout');
});

test('saving and loading gives the same design, which checkDesign accepts', () => {
  const crossover = stateWith(from3p().sequence(A + C).modificationInt(modInt('I'), 12), other(), to3p().sequence(G));
  const loopout = stateWith(drawStrand(1, 0).to(8).loopout(0, 3).to(0).modificationInt(modInt('L'), 9), other(), to5p().sequence(G));
  const results = [
    move(crossover, fixed3p(crossover), target3p(crossover)),
    move(loopout, fixed5p(loopout), target5p(loopout), 'loopout'),
  ];
  for (const { design } of results) {
    expect(() => checkDesign(design!)).not.toThrow();
    const loaded = readDesign(writeDesign(design!));
    expect(shapes({ ...INITIAL_STATE, design: loaded })).toEqual(shapes({ ...INITIAL_STATE, design }));
    expect(writeDesign(loaded)).toBe(writeDesign(design!));
  }
});

test('undo and redo', () => {
  const state = stateWith(from3p(), other(), to3p());
  const moved = move(state, fixed3p(state), target3p(state));
  expect(moved.undoRedo.undo).toEqual([{ description: 'move crossover', design: state.design }]);
  const undone = act(moved, { type: 'undo', times: 1 });
  expect(undone.design).toBe(state.design);
  expect(act(undone, { type: 'redo', times: 1 }).design).toBe(moved.design);
  expect(move(state, fixed3p(state), end3p(dom(state, 2))).undoRedo.undo).toEqual([]);
});
