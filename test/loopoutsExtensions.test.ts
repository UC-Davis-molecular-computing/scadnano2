import { describe, expect, test } from 'vitest';
import type { Action, EditAction } from '../src/actions.ts';
import type { ExtensionFields } from '../src/reducers/loopoutsExtensions.ts';
import { appReducer } from '../src/reducers/appReducer.ts';
import { INITIAL_STATE, type AppState } from '../src/state/appState.ts';
import { createDesign, createHelices } from '../src/state/createDesign.ts';
import type { Modification3Prime, Modification5Prime, ModificationInternal } from '../src/state/design.ts';
import type { Address, DomainEnd } from '../src/state/queries.ts';
import { drawStrand } from './drawStrand.ts';

type Drawing = ReturnType<typeof drawStrand>;

const common = { connectorLength: 4, unknownFields: {} };
const biotin5p: Modification5Prime = { ...common, location: "5'", displayText: 'B', vendorCode: '/5Biosg/' };
const cy33p: Modification3Prime = { ...common, location: "3'", displayText: 'Cy3', vendorCode: '/3Cy3Sp/' };
const cy3: ModificationInternal = { ...common, location: 'internal', displayText: 'Cy3', vendorCode: '/iCy3/' };
const cy5: ModificationInternal = { ...common, location: 'internal', displayText: 'Cy5', vendorCode: '/iCy5/' };
const [red, blue] = ['#ff0000', '#0000ff'];

const stateWith = (...drawings: Drawing[]): AppState => ({
  ...INITIAL_STATE,
  design: createDesign({ helices: createHelices(3, 'square'), strands: drawings.map((drawing) => drawing.build()) }),
});

const at = (helix: number, forward: boolean, offset: number): Address => ({ helix, forward, offset });
const end5p = (helix: number, forward: boolean, offset: number): DomainEnd => ({ ...at(helix, forward, offset), is5p: true });
const end3p = (helix: number, forward: boolean, offset: number): DomainEnd => ({ ...at(helix, forward, offset), is5p: false });

const setLengths = (length: number, ...loopouts: Address[]): EditAction => ({ type: 'setLoopoutLengths', loopouts, length });
const add = (end: DomainEnd, numBases: number): EditAction => ({ type: 'addExtension', end, numBases });
const change = (fields: ExtensionFields, ...extensions: DomainEnd[]): EditAction => ({ type: 'changeExtensions', extensions, fields });

/** Only the strands may change, and undoing gives back the old design. */
function expectStrands(before: AppState, action: Action, ...expected: Drawing[]): AppState {
  const after = appReducer(before, action);
  expect(after.design).toEqual({ ...before.design, strands: expected.map((drawing) => drawing.build()) });
  const undone = appReducer(after, { type: 'undo', times: 1 });
  expect(undone.design).toBe(before.design);
  expect(appReducer(undone, { type: 'redo', times: 1 }).design).toBe(after.design);
  return after;
}

describe('loopouts of linear strands', () => {
  const sequence = (loopout: string): string => `AGTCAGTCAGTCAGTC${loopout}GACTGACTGACTGACT`;
  const withLoopout = (loopout: string): Drawing =>
    drawStrand(0, 0).to(16).loopout(0, loopout.length).to(0).sequence(sequence(loopout));

  test('changing the length', () => {
    const longer = expectStrands(stateWith(withLoopout('AATT')), setLengths(5, at(0, true, 15)), withLoopout('AATT?'));
    expectStrands(longer, setLengths(3, at(0, true, 15)), withLoopout('AAT'));
  });

  test('length 0 makes a crossover', () => {
    expectStrands(stateWith(withLoopout('AATT')), setLengths(0, at(0, true, 15)),
      drawStrand(0, 0).to(16).cross(0).to(0).sequence(sequence('')));
  });

  test('converting a crossover', () => {
    const [forward, reverse] = [drawStrand(0, 0).to(16), drawStrand(1, 16).to(0)];
    expectStrands(stateWith(forward, drawStrand(0, 16).to(0).cross(1).to(16), reverse), setLengths(4, at(0, false, 0)),
      forward, drawStrand(0, 16).to(0).loopout(1, 4).to(16), reverse);
  });

  test('several at once, on two strands', () => {
    const state = stateWith(
      drawStrand(0, 0).to(8).cross(1).to(0).loopout(2, 3).to(8).sequence('AAAAAAAACCCCCCCCTGTGGGGGGGG'),
      drawStrand(0, 16).to(24).loopout(1, 1).to(16), drawStrand(2, 16).to(24));
    const links = [at(1, false, 0), at(0, true, 23), at(0, true, 7)];
    const last = drawStrand(2, 16).to(24);
    expectStrands(state, setLengths(2, ...links),
      drawStrand(0, 0).to(8).loopout(1, 2).to(0).loopout(2, 2).to(8).sequence('AAAAAAAA??CCCCCCCCTGGGGGGGGG'),
      drawStrand(0, 16).to(24).loopout(1, 2).to(16), last);
    expectStrands(state, setLengths(0, ...links),
      drawStrand(0, 0).to(8).cross(1).to(0).cross(2).to(8).sequence('AAAAAAAACCCCCCCCGGGGGGGG'),
      drawStrand(0, 16).to(24).cross(1).to(16), last);
  });

  /** Domains AAAA and CCCC, with everything a strand can have. */
  function decorated(loopout: string, ...loopoutMods: number[]): Drawing {
    const drawing = drawStrand(0, 0).to(4).domainName('d0').domainLabel('l0').domainColor(red).modificationInt(cy3, 1);
    if (loopout) drawing.loopout(1, loopout.length).domainName('loop').domainLabel('ll').domainColor(blue);
    else drawing.cross(1);
    drawing.cross(1, 4).to(0).domainName('d1').domainLabel('l1').modificationInt(cy5, 4 + loopout.length + 2);
    for (const idx of loopoutMods) drawing.modificationInt(cy3, 4 + idx);
    return drawing.sequence(`AAAA${loopout}CCCC`).name('strand').label('label').color(blue).scaffold()
      .modification5p(biotin5p).modification3p(cy33p);
  }

  test.for<[number, Drawing]>([
    [5, decorated('GTG??', 0, 2)], [2, decorated('GT', 0)], [0, decorated('')],
  ])('length %i keeps everything on the other bases', ([length, expected]) => {
    expectStrands(stateWith(decorated('GTG', 0, 2)), setLengths(length, at(0, true, 3)), expected);
  });

  test('converting a crossover keeps everything', () => {
    expectStrands(stateWith(decorated('')), setLengths(2, at(0, true, 3)),
      drawStrand(0, 0).to(4).domainName('d0').domainLabel('l0').domainColor(red).modificationInt(cy3, 1)
        .loopout(1, 2).to(0).domainName('d1').domainLabel('l1').modificationInt(cy5, 8)
        .sequence('AAAA??CCCC').name('strand').label('label').color(blue).scaffold()
        .modification5p(biotin5p).modification3p(cy33p));
  });

  test.for<{ name: string; action: EditAction }>([
    { name: 'the same length', action: setLengths(4, at(0, true, 15)) },
    { name: 'a negative length', action: setLengths(-1, at(0, true, 15)) },
    { name: 'no loopout there', action: setLengths(2, at(0, true, 14), at(0, false, 0), at(1, true, 3)) },
    { name: 'nothing to change', action: setLengths(2) },
  ])('$name changes nothing', ({ action }) => {
    const state = stateWith(withLoopout('AATT'));
    expect(appReducer(state, action)).toBe(state);
  });

  test('length 0 or less leaves a crossover as it is', () => {
    const state = stateWith(drawStrand(0, 0).to(8).cross(1).to(0));
    for (const length of [0, -1]) expect(appReducer(state, setLengths(length, at(0, true, 7)))).toBe(state);
  });
});

describe('loopouts of circular strands', () => {
  const twoDomains = drawStrand(0, 40).to(50).cross(1).to(40).circular();
  const other = drawStrand(0, 0).to(10);
  const [right, left] = [at(0, true, 49), at(1, false, 40)];

  test.for<{ name: string; link: Address; expected: Drawing }>([
    { name: 'a crossover', link: right, expected: drawStrand(0, 40).to(50).loopout(1, 5).to(40).circular() },
    { name: 'the closing crossover rotates the list', link: left, expected: drawStrand(1, 50).to(40).loopout(0, 5).to(50).circular() },
  ])('converting $name', ({ link, expected }) => {
    expectStrands(stateWith(other, twoDomains), setLengths(5, link), other, expected);
  });

  test('converting a loopout to a crossover', () => {
    expectStrands(stateWith(drawStrand(0, 30).to(40).loopout(1, 5).to(30).cross(2).to(40).circular()), setLengths(0, at(0, true, 39)),
      drawStrand(0, 30).to(40).cross(1).to(30).cross(2).to(40).circular());
  });

  // the crossovers are after AAAA, CCCC, and GGGG
  const triangle = (): Drawing => drawStrand(0, 0).to(4).domainName('a').modificationInt(cy3, 1).cross(1).to(0).domainName('b')
    .modificationInt(cy5, 6).cross(2).to(4).domainName('c').sequence('AAAACCCCGGGG').name('circle').label('label').color(red).circular();
  const [afterA, afterC, afterG] = [at(0, true, 3), at(1, false, 0), at(2, true, 3)];

  test('converting the closing crossover and another one keeps DNA and modifications on their bases', () => {
    const state = stateWith(triangle());
    expectStrands(state, setLengths(2, afterG, afterA),
      drawStrand(2, 0).to(4).domainName('c').loopout(0, 2, 0).to(4).domainName('a').modificationInt(cy3, 7)
        .loopout(1, 2).to(0).domainName('b').modificationInt(cy5, 14)
        .sequence('GGGG??AAAA??CCCC').name('circle').label('label').color(red).circular());
    expectStrands(state, setLengths(2, afterC, afterG),
      drawStrand(1, 4).to(0).domainName('b').modificationInt(cy5, 2).loopout(2, 2).to(4).domainName('c')
        .loopout(0, 2, 0).to(4).domainName('a').modificationInt(cy3, 13)
        .sequence('CCCC??GGGG??AAAA').name('circle').label('label').color(red).circular());
  });

  test('converting all crossovers does nothing', () => {
    const state = stateWith(triangle(), twoDomains);
    expect(appReducer(state, setLengths(2, afterA, afterC, afterG))).toBe(state);
    expect(appReducer(state, setLengths(2, left, right))).toBe(state);
  });

  test('converting the only crossover does nothing, but other strands change', () => {
    const onlyOne = drawStrand(0, 40).to(50).loopout(1, 5).to(40).circular();
    const state = stateWith(onlyOne, drawStrand(0, 0).to(8).cross(1).to(0));
    expect(appReducer(state, setLengths(3, left))).toBe(state);
    expectStrands(state, setLengths(3, left, at(0, true, 7)), onlyOne, drawStrand(0, 0).to(8).loopout(1, 3).to(0));
  });
});

describe('adding extensions', () => {
  const plain = (): Drawing => drawStrand(0, 0).to(8).cross(1).to(0);
  const [start, end] = [end5p(0, true, 0), end3p(1, false, 0)];
  const circle = drawStrand(2, 0).to(8).cross(2, 8).to(0).circular();

  test("at the 5' and the 3' end", () => {
    const state = stateWith(plain());
    const with5p = expectStrands(state, add(start, 5), drawStrand(0, 0).extension(5, 1.5, 35).to(8).cross(1).to(0));
    expectStrands(with5p, add(end, 3), drawStrand(0, 0).extension(5, 1.5, 35).to(8).cross(1).to(0).extension(3, 1.5, 35));
    expectStrands(state, add(end, 3), plain().extension(3, 1.5, 35));
  });

  test('keeps the DNA, modifications, name, label and colours', () => {
    const decorate = (drawing: Drawing, shift: number): Drawing => drawing.domainName('d').domainLabel('l').domainColor(blue)
      .modificationInt(cy3, shift + 1).modification5p(biotin5p).modification3p(cy33p).name('strand').label('label').color(red);
    const state = stateWith(decorate(drawStrand(0, 0).to(4), 0).sequence('ACGT'));
    expectStrands(state, add(start, 2), decorate(drawStrand(0, 0).extension(2, 1.5, 35).to(4), 2).sequence('??ACGT'));
    expectStrands(state, add(end3p(0, true, 3), 2), decorate(drawStrand(0, 0).to(4), 0).extension(2, 1.5, 35).sequence('ACGT??'));
  });

  test.for<{ name: string; action: EditAction }>([
    { name: 'length 0', action: add(start, 0) },
    { name: 'a negative length', action: add(start, -2) },
    { name: 'an end with a crossover', action: add(end3p(0, true, 7), 3) },
    { name: 'a base that is not an end', action: add(end5p(0, true, 1), 3) },
    { name: 'the wrong kind of end', action: add(end3p(0, true, 0), 3) },
    { name: 'an empty place', action: add(end5p(0, false, 0), 3) },
    { name: 'a circular strand', action: add(end5p(2, true, 0), 3) },
  ])('$name changes nothing', ({ action }) => {
    const state = stateWith(plain(), circle);
    expect(appReducer(state, action)).toBe(state);
  });

  test('where there already is one changes nothing', () => {
    const state = stateWith(drawStrand(0, 0).extension(2).to(8).cross(1).to(0).extension(2));
    for (const action of [add(start, 3), add(end, 3)]) expect(appReducer(state, action)).toBe(state);
  });
});

describe('changing extensions', () => {
  /** With Cy3 on the first and last base of the strand, Cy5 on the extension bases next to the domain and in the domain. */
  const drawing = (dna5p: string, dna3p: string, mods: readonly (readonly [ModificationInternal, number])[]): Drawing => {
    const strand = drawStrand(0, 0).extension(dna5p.length, 2, 30).domainName('e5').domainLabel('l5').domainColor(red)
      .to(4).extension(dna3p.length, 3, 40).domainName('e3').domainLabel('l3').domainColor(blue)
      .sequence(`${dna5p}ACGT${dna3p}`).name('strand').label('label').modification5p(biotin5p).modification3p(cy33p);
    for (const [modification, idx] of mods) strand.modificationInt(modification, idx);
    return strand;
  };
  const [ext5p, ext3p] = [end5p(0, true, 0), end3p(0, true, 3)];
  const state = stateWith(drawing('CTG', 'GTC', [[cy3, 0], [cy5, 2], [cy5, 4], [cy5, 7], [cy3, 9]]));

  test.for<{ name: string; numBases: number; ends: DomainEnd[]; expected: Drawing }>([
    {
      name: "longer at the 5' end", numBases: 5, ends: [ext5p],
      expected: drawing('??CTG', 'GTC', [[cy3, 2], [cy5, 4], [cy5, 6], [cy5, 9], [cy3, 11]]),
    },
    {
      name: "longer at the 3' end", numBases: 5, ends: [ext3p],
      expected: drawing('CTG', 'GTC??', [[cy3, 0], [cy5, 2], [cy5, 4], [cy5, 7], [cy3, 9]]),
    },
    {
      name: "shorter at the 5' end", numBases: 1, ends: [ext5p],
      expected: drawing('G', 'GTC', [[cy5, 0], [cy5, 2], [cy5, 5], [cy3, 7]]),
    },
    {
      name: "shorter at the 3' end", numBases: 1, ends: [ext3p],
      expected: drawing('CTG', 'G', [[cy3, 0], [cy5, 2], [cy5, 4], [cy5, 7]]),
    },
    {
      name: 'shorter at both ends', numBases: 2, ends: [ext3p, ext5p],
      expected: drawing('TG', 'GT', [[cy5, 1], [cy5, 3], [cy5, 6]]),
    },
  ])('$name', ({ numBases, ends, expected }) => {
    expectStrands(state, change({ numBases }, ...ends), expected);
  });

  test('without DNA, on two strands', () => {
    const before = stateWith(drawStrand(0, 0).to(8).extension(2), drawStrand(1, 8).extension(4).to(0), drawStrand(2, 0).to(8));
    expectStrands(before, change({ numBases: 4, displayLength: 2.5 }, end3p(0, true, 7), end5p(1, false, 7)),
      drawStrand(0, 0).to(8).extension(4, 2.5), drawStrand(1, 8).extension(4, 2.5).to(0), drawStrand(2, 0).to(8));
  });

  test('display length and angle', () => {
    const plain = stateWith(drawStrand(0, 0).extension(2, 1, 35).to(8).extension(3, 2, 50));
    const [start, end] = [end5p(0, true, 0), end3p(0, true, 7)];
    expectStrands(plain, change({ displayLength: 4.5 }, start), drawStrand(0, 0).extension(2, 4.5, 35).to(8).extension(3, 2, 50));
    expectStrands(plain, change({ displayAngle: 0 }, end), drawStrand(0, 0).extension(2, 1, 35).to(8).extension(3, 2, 0));
    expectStrands(plain, change({ displayLength: 3, displayAngle: -20 }, start, end),
      drawStrand(0, 0).extension(2, 3, -20).to(8).extension(3, 3, -20));
  });

  test.for<{ name: string; action: EditAction }>([
    { name: 'length 0', action: change({ numBases: 0 }, ext5p) },
    { name: 'a negative length', action: change({ numBases: -1, displayAngle: 10 }, ext5p) },
    { name: 'display length 0', action: change({ displayLength: 0 }, ext3p) },
    { name: 'a negative display length', action: change({ displayLength: -1, numBases: 5 }, ext3p) },
    { name: 'the same values', action: change({ numBases: 3, displayLength: 2, displayAngle: 30 }, ext5p) },
    { name: 'no fields', action: change({}, ext5p, ext3p) },
    { name: 'no extension there', action: change({ numBases: 5 }, end3p(0, true, 0), end5p(1, true, 0)) },
    { name: 'no extensions given', action: change({ numBases: 5 }) },
  ])('$name changes nothing', ({ action }) => {
    expect(appReducer(state, action)).toBe(state);
  });
});

test('undo describes and reverts each edit', () => {
  const state = stateWith(drawStrand(0, 0).to(8).cross(1).to(0));
  const after = [
    setLengths(3, at(0, true, 7)), add(end5p(0, true, 0), 2), change({ numBases: 4 }, end5p(0, true, 0)),
  ].reduce(appReducer, state);
  expect(after.undoRedo.undo.map((item) => item.description)).toEqual(['change loopout length', 'add extension', 'change extension']);
  expect(appReducer(after, { type: 'undo', times: 3 }).design).toBe(state.design);
});
