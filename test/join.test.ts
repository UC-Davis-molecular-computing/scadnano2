// Joining strands: ligate, and joining two ends by a crossover.

import { describe, expect, test } from 'vitest';
import type { EditAction } from '../src/actions.ts';
import { appReducer } from '../src/reducers/appReducer.ts';
import { INITIAL_STATE, type AppState } from '../src/state/appState.ts';
import { createDesign, createHelices } from '../src/state/createDesign.ts';
import type {
  Design, Modification3Prime, Modification5Prime, ModificationInternal, Strand,
} from '../src/state/design.ts';
import { end3p, end5p, firstDomain, lastDomain, type DomainEnd } from '../src/state/queries.ts';
import { drawStrand } from './drawStrand.ts';

const stateWith = (design: Design): AppState => ({ ...INITIAL_STATE, design });
const edit = (design: Design, action: EditAction): Design => appReducer(stateWith(design), action).design!;

const start = (strand: Strand): DomainEnd => end5p(firstDomain(strand));
const finish = (strand: Strand): DomainEnd => end3p(lastDomain(strand));

/** The Dart tests do not compare colors either. */
const withoutColors = (design: Design): Design =>
  ({ ...design, strands: design.strands.map((strand) => ({ ...strand, color: '' })) });

function expectSameExceptColors(actual: Design, expected: Design): void {
  expect(withoutColors(actual)).toEqual(withoutColors(expected));
}

describe('ligating two strands merges their domains and their DNA', () => {
  const oneHelix = (...strands: Strand[]): Design => createDesign({ helices: createHelices(1, 'square'), strands });
  const cases = [
    {
      direction: 'forward',
      first: drawStrand(0, 0).to(8).sequence('AGTCAGTC').build(),
      second: drawStrand(0, 8).to(16).sequence('AATTCCGG').build(),
      joined: drawStrand(0, 0).to(16).sequence('AGTCAGTCAATTCCGG').build(),
    },
    {
      direction: 'reverse',
      first: drawStrand(0, 16).to(8).sequence('AGTCAGTC').build(),
      second: drawStrand(0, 8).to(0).sequence('AATTCCGG').build(),
      joined: drawStrand(0, 16).to(0).sequence('AGTCAGTCAATTCCGG').build(),
    },
  ];

  test.for(cases)("$direction, using the 5' end", ({ first, second, joined }) => {
    expectSameExceptColors(edit(oneHelix(first, second), { type: 'ligate', end: start(second) }), oneHelix(joined));
  });

  test.for(cases)("$direction, using the 3' end", ({ first, second, joined }) => {
    expectSameExceptColors(edit(oneHelix(first, second), { type: 'ligate', end: finish(first) }), oneHelix(joined));
  });
});

describe('joining strands on two helices by a crossover', () => {
  const twoHelices = (...strands: Strand[]): Design => createDesign({ helices: createHelices(2, 'square'), strands });
  const forward0 = drawStrand(0, 0).to(16).build();
  const reverse0 = drawStrand(0, 16).to(0).build();
  const forward1 = drawStrand(1, 0).to(16).build();
  const reverse1 = drawStrand(1, 16).to(0).build();
  const design = twoHelices(forward0, reverse0, forward1, reverse1);
  const joined = twoHelices(forward0, reverse1, drawStrand(0, 16).to(0).cross(1).to(16).build());

  // The Dart test of 5' to 3' really clicks two 5' ends, by mistake.
  test.for([
    { name: "a 3' end, then a 5' end", firstEnd: finish(reverse0), secondEnd: start(forward1) },
    { name: "a 5' end, then a 3' end", firstEnd: start(forward1), secondEnd: finish(reverse0) },
  ])('works by clicking $name', ({ firstEnd, secondEnd }) => {
    expectSameExceptColors(edit(design, { type: 'joinStrandsByCrossover', firstEnd, secondEnd }), joined);
  });

  // These tests are commented out in Dart.
  test.for([
    { name: "two 5' ends", firstEnd: start(forward0), secondEnd: start(forward1) },
    { name: "two 3' ends", firstEnd: finish(forward0), secondEnd: finish(forward1) },
  ])('does nothing for $name', ({ firstEnd, secondEnd }) => {
    const state = stateWith(design);
    expect(appReducer(state, { type: 'joinStrandsByCrossover', firstEnd, secondEnd })).toBe(state);
  });
});

describe('joining strands keeps the modifications on their bases', () => {
  const common = { connectorLength: 4, unknownFields: {} };
  const biotin5p: Modification5Prime = { ...common, location: "5'", displayText: 'B', vendorCode: '/5Biosg/' };
  const cy33p: Modification3Prime = { ...common, location: "3'", displayText: 'Cy3', vendorCode: '/3Cy3Sp/' };
  const cy3: ModificationInternal = { ...common, location: 'internal', displayText: 'Cy3', vendorCode: '/iCy3/' };
  const biotin: ModificationInternal =
    { ...common, location: 'internal', displayText: 'B', vendorCode: '/iBiodT/', allowedBases: ['T'] };

  const left4 = drawStrand(4, 0).to(10).modificationInt(cy3, 7).sequence('T'.repeat(10)).build();
  const right4 = drawStrand(4, 10).to(16).modificationInt(biotin, 2).sequence('T'.repeat(6)).build();
  const strand56 = drawStrand(5, 16).to(0).cross(6).to(16).sequence('T'.repeat(32))
    .modificationInt(cy3, 7).modificationInt(biotin, 12).modificationInt(cy3, 23).modificationInt(biotin, 28).build();
  const strand7 = drawStrand(7, 16).to(0).sequence('T'.repeat(16))
    .modificationInt(cy3, 7).modificationInt(biotin, 12).modification3p(cy33p).build();
  const others = [
    drawStrand(0, 0).to(16).deletions(11, 12).sequence('T'.repeat(14))
      .modification5p(biotin5p).modificationInt(cy3, 5).modificationInt(biotin, 10).build(),
    drawStrand(1, 16).to(0).deletions(12).insertions({ offset: 4, length: 1 }).sequence('T'.repeat(16))
      .modificationInt(cy3, 7).modificationInt(biotin, 12).build(),
    drawStrand(2, 0).to(16).sequence('T'.repeat(16)).modificationInt(cy3, 7).modificationInt(biotin, 12).build(),
    drawStrand(3, 16).to(0).sequence('T'.repeat(16)).modificationInt(cy3, 7).modificationInt(biotin, 12).build(),
  ];
  const eightHelices = (...strands: Strand[]): Design =>
    createDesign({ helices: createHelices(8, 'square'), strands: [...others, ...strands] });
  const design = eightHelices(strand56, strand7, left4, right4);

  test('by a crossover', () => {
    const joined = drawStrand(4, 10).to(16).cross(5).to(0).cross(6).to(16).sequence('T'.repeat(38))
      .modificationInt(biotin, 2).modificationInt(cy3, 13).modificationInt(biotin, 18)
      .modificationInt(cy3, 29).modificationInt(biotin, 34).build();
    expectSameExceptColors(
      edit(design, { type: 'joinStrandsByCrossover', firstEnd: finish(right4), secondEnd: start(strand56) }),
      eightHelices(strand7, left4, joined),
    );
  });

  test('by ligating', () => {
    const joined = drawStrand(4, 0).to(16).sequence('T'.repeat(16))
      .modificationInt(cy3, 7).modificationInt(biotin, 12).build();
    expectSameExceptColors(
      edit(design, { type: 'ligate', end: start(right4) }),
      eightHelices(strand56, strand7, joined),
    );
  });
});

describe('joining a strand to itself makes it circular', () => {
  const others = [
    drawStrand(0, 20).to(30).build(),
    drawStrand(1, 30).to(20).build(),
    drawStrand(0, 30).to(40).loopout(1, 5).to(30).cross(2).to(40).circular().build(),
    drawStrand(0, 40).to(50).cross(1).to(40).circular().build(),
  ];

  test.for<{ name: string; strand: Strand; join: (strand: Strand) => EditAction; circle: Strand }>([
    {
      name: 'by a crossover',
      strand: drawStrand(0, 0).to(10).cross(1).to(0).build(),
      join: (strand) => ({ type: 'joinStrandsByCrossover', firstEnd: start(strand), secondEnd: finish(strand) }),
      circle: drawStrand(0, 0).to(10).cross(1).to(0).circular().build(),
    },
    {
      name: 'by ligating',
      strand: drawStrand(0, 15).to(20).cross(1).to(10).cross(0).to(15).build(),
      join: (strand) => ({ type: 'ligate', end: start(strand) }),
      circle: drawStrand(0, 10).to(20).cross(1).to(10).circular().build(),
    },
    {
      name: 'by ligating, with a loopout after the first domain',
      strand: drawStrand(0, 5).to(10).loopout(1, 5).to(0).cross(0).to(5).build(),
      join: (strand) => ({ type: 'ligate', end: start(strand) }),
      circle: drawStrand(0, 0).to(10).loopout(1, 5).to(0).circular().build(),
    },
    {
      name: 'by ligating, with a loopout before the last domain, which must not end up at the end',
      strand: drawStrand(1, 5).to(0).cross(0).to(10).loopout(1, 5).to(5).build(),
      join: (strand) => ({ type: 'ligate', end: start(strand) }),
      circle: drawStrand(0, 0).to(10).loopout(1, 5).to(0).circular().build(),
    },
  ])('$name', ({ strand, join, circle }) => {
    const threeHelices = (changed: Strand): Design =>
      createDesign({ helices: createHelices(3, 'square'), strands: [changed, ...others] });
    expect(edit(threeHelices(strand), join(strand))).toEqual(threeHelices(circle));
  });
});
