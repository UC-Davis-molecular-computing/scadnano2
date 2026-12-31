import { describe, expect, test } from 'vitest';
import { appReducer } from '../src/reducers/appReducer.ts';
import { INITIAL_STATE } from '../src/state/appState.ts';
import { createDesign, createHelices } from '../src/state/createDesign.ts';
import type {
  Design, Modification3Prime, Modification5Prime, ModificationInternal, Strand,
} from '../src/state/design.ts';
import { end5p, firstDomain } from '../src/state/queries.ts';
import { drawStrand } from './drawStrand.ts';

type Nick = readonly [helix: number, forward: boolean, offset: number];
type Drawing = ReturnType<typeof drawStrand>;

const designOf = (numHelices: number, ...drawings: Drawing[]): Design =>
  createDesign({ helices: createHelices(numHelices, 'square'), strands: drawings.map((drawing) => drawing.build()) });

function nick(design: Design, ...nicks: Nick[]): Design {
  let state = { ...INITIAL_STATE, design };
  for (const [helix, forward, offset] of nicks) {
    const next = appReducer(state, { type: 'nick', helix, forward, offset });
    state = { ...next, design: next.design! };
  }
  return state.design;
}

/** In a fixed order and with the same color, because these tests are not about the order or color of strands. */
function normalize(strands: readonly Strand[]): Strand[] {
  const key = (strand: Strand): string => JSON.stringify(end5p(firstDomain(strand)));
  return strands.map((strand) => ({ ...strand, color: '#000000' })).sort((a, b) => key(a) < key(b) ? -1 : 1);
}

function expectStrands(design: Design, ...expected: Drawing[]): void {
  expect(normalize(design.strands)).toEqual(normalize(expected.map((drawing) => drawing.build())));
}

describe('a strand with one domain', () => {
  const design = designOf(1, drawStrand(0, 0).to(24));

  test('is split in two by a nick', () => {
    expectStrands(nick(design, [0, true, 8]), drawStrand(0, 0).to(8), drawStrand(0, 8).to(24));
  });

  test('is split in three by two nicks', () => {
    expectStrands(nick(design, [0, true, 8], [0, true, 16]),
      drawStrand(0, 0).to(8), drawStrand(0, 8).to(16), drawStrand(0, 16).to(24));
  });

  test('is not split where one side has only deletions', () => {
    const deleted = designOf(1, drawStrand(0, 0).to(24).deletions(0, 1, 22, 23));
    expect(nick(deleted, [0, true, 2], [0, true, 1], [0, true, 22])).toBe(deleted);
    expectStrands(nick(deleted, [0, true, 3]), drawStrand(0, 0).to(3).deletions(0, 1), drawStrand(0, 3).to(24).deletions(22, 23));
  });
});

describe('a nick splits the DNA sequence, and leaves the other strand on the helix alone', () => {
  const forward = drawStrand(0, 0).to(16).sequence('ACGTACGAAACCGGTA');
  const reverse = drawStrand(0, 16).to(0).sequence('GGCCCAAACCGGGTTT');
  const design = designOf(1, forward, reverse);

  test('forward strand', () => {
    expectStrands(nick(design, [0, true, 8]),
      drawStrand(0, 0).to(8).sequence('ACGTACGA'), drawStrand(0, 8).to(16).sequence('AACCGGTA'), reverse);
  });

  test('reverse strand', () => {
    expectStrands(nick(design, [0, false, 8]),
      forward, drawStrand(0, 8).to(0).sequence('CCGGGTTT'), drawStrand(0, 16).to(8).sequence('GGCCCAAA'));
  });
});

test('many nicks on six helices each split only their own strand', () => {
  const right = (helix: number, start: number, end: number): Drawing => drawStrand(helix, start).to(end);
  const left = (helix: number, start: number, end: number): Drawing => drawStrand(helix, end).to(start);
  const helices = [0, 1, 2, 3, 4, 5];
  let design = designOf(6, ...helices.flatMap((helix) => [right(helix, 0, 96), left(helix, 0, 96)]));

  // each nick, and the start and end of the domain it cuts
  const steps: [...Nick, start: number, end: number][] = [
    [5, false, 48, 0, 96],
    [0, false, 40, 0, 96], [0, false, 72, 40, 96],
    [2, false, 40, 0, 96], [2, false, 72, 40, 96],
    [4, false, 40, 0, 96], [4, false, 72, 40, 96],
    [1, true, 24, 0, 96], [1, true, 56, 24, 96],
    [3, true, 24, 0, 96], [3, true, 56, 24, 96],
    [5, true, 24, 0, 96], [5, true, 56, 24, 96],
  ];
  for (const [helix, forward, offset, start, end] of steps) {
    design = nick(design, [helix, forward, offset]);
    const draw = forward ? right : left;
    const parts = [draw(helix, start, offset), draw(helix, offset, end)].map((drawing) => drawing.build());
    expect(normalize(design.strands)).toEqual(expect.arrayContaining(normalize(parts)));
  }

  expectStrands(design,
    ...[0, 2, 4].flatMap((helix) =>
      [right(helix, 0, 96), left(helix, 0, 40), left(helix, 40, 72), left(helix, 72, 96)]),
    ...[1, 3, 5].flatMap((helix) => [right(helix, 0, 24), right(helix, 24, 56), right(helix, 56, 96)]),
    left(1, 0, 96), left(3, 0, 96), left(5, 0, 48), left(5, 48, 96));
});

test.for<[string, (drawing: Drawing) => Drawing]>([
  ['deletion', (drawing) => drawing.deletions(16)],
  ['insertion', (drawing) => drawing.insertions({ offset: 16, length: 3 })],
])('%s stays at its offset when there are nicks on both sides of it', ([, addTo]) => {
  const design = designOf(1, addTo(drawStrand(0, 0).to(32)), addTo(drawStrand(0, 32).to(0)));

  const nickedLeft = nick(design, [0, true, 8], [0, false, 8]);
  expectStrands(nickedLeft,
    drawStrand(0, 0).to(8), addTo(drawStrand(0, 8).to(32)),
    drawStrand(0, 8).to(0), addTo(drawStrand(0, 32).to(8)));

  expectStrands(nick(nickedLeft, [0, true, 24], [0, false, 24]),
    drawStrand(0, 0).to(8), addTo(drawStrand(0, 8).to(24)), drawStrand(0, 24).to(32),
    drawStrand(0, 8).to(0), addTo(drawStrand(0, 24).to(8)), drawStrand(0, 32).to(24));
});

test('nicks in the middle domain of strands with three domains', () => {
  const design = designOf(3,
    drawStrand(0, 0).to(16).cross(1).to(0).cross(2).to(16)
      .sequence('AGTCAGTCAGTCAGTCCCGGAATTCCGGAATTAAAATTTTCCCCGGGG'),
    drawStrand(0, 16).to(0).cross(1).to(16).cross(2).to(0)
      .sequence('GACTGACTGACTGACTAATTCCGGAATTCCGGCCCCGGGGAAAATTTT'));
  expectStrands(nick(design, [1, false, 8], [1, true, 8]),
    drawStrand(0, 0).to(16).cross(1).to(8).sequence('AGTCAGTCAGTCAGTCCCGGAATT'),
    drawStrand(1, 8).to(0).cross(2).to(16).sequence('CCGGAATTAAAATTTTCCCCGGGG'),
    drawStrand(0, 16).to(0).cross(1).to(8).sequence('GACTGACTGACTGACTAATTCCGG'),
    drawStrand(1, 8).to(16).cross(2).to(0).sequence('AATTCCGGCCCCGGGGAAAATTTT'));
});

test('modifications stay on their bases', () => {
  const common = { connectorLength: 4, unknownFields: {} };
  const biotin5p: Modification5Prime = { ...common, location: "5'", displayText: 'B', vendorCode: '/5Biosg/' };
  const cy33p: Modification3Prime = { ...common, location: "3'", displayText: 'Cy3', vendorCode: '/3Cy3Sp/' };
  const cy3: ModificationInternal = { ...common, location: 'internal', displayText: 'Cy3', vendorCode: '/iCy3/' };
  const biotin: ModificationInternal =
    { ...common, location: 'internal', displayText: 'B', vendorCode: '/iBiodT/', allowedBases: ['T'] };

  /** Adds Cy3 at each of these bases, and biotin 5 bases after it. */
  const modify = (drawing: Drawing, ...idxs: number[]): Drawing => {
    for (const idx of idxs) drawing.modificationInt(cy3, idx).modificationInt(biotin, idx + 5);
    return drawing;
  };
  /** Goes back and forth on helices 0 to 5, and ends on helix 6. */
  const drawToHelix6 = (end: number): Drawing => drawStrand(0, 0).to(16).deletions(11, 12)
    .cross(1).to(0).deletions(12).insertions({ offset: 4, length: 1 })
    .cross(2).to(16).cross(3).to(0).cross(4).to(16).cross(5).to(0).cross(6).to(end);

  const whole = drawToHelix6(16).cross(7).to(0)
    .sequence('T'.repeat(126)).modification5p(biotin5p).modification3p(cy33p);
  const design = designOf(8, modify(whole, 5, 21, 37, 53, 69, 85, 101, 117));
  const nicked = nick(design, [6, true, 4]);

  expectStrands(nicked,
    modify(drawToHelix6(4).sequence('T'.repeat(98)).modification5p(biotin5p), 5, 21, 37, 53, 69, 85),
    modify(drawStrand(6, 4).to(16).cross(7).to(0).sequence('T'.repeat(28)).modification3p(cy33p), 3, 19));
  expect(nicked.helices).toEqual(design.helices);
});

describe('a nick makes a circular strand linear, starting at the nick', () => {
  const others = [
    drawStrand(0, 0).to(10).cross(1).to(0),
    drawStrand(0, 15).to(20).cross(1).to(10).cross(0).to(15),
    drawStrand(0, 20).to(30),
    drawStrand(1, 30).to(20),
  ];
  const threeDomains = drawStrand(0, 30).to(40).loopout(1, 5).to(30).cross(2).to(40).circular();
  const twoDomains = drawStrand(0, 40).to(50).cross(1).to(40).circular();
  const design = designOf(3, ...others, threeDomains, twoDomains);

  test.for<[string, strandIdx: number, Nick, Drawing]>([
    ['first of 2 domains', 5, [0, true, 45], drawStrand(0, 45).to(50).cross(1).to(40).cross(0).to(45)],
    ['second of 2 domains', 5, [1, false, 45], drawStrand(1, 45).to(40).cross(0).to(50).cross(1).to(45)],
    ['first of 3 domains', 4, [0, true, 35],
      drawStrand(0, 35).to(40).loopout(1, 5).to(30).cross(2).to(40).cross(0, 30).to(35)],
    ['middle of 3 domains', 4, [1, false, 35],
      drawStrand(1, 35).to(30).cross(2).to(40).cross(0, 30).to(40).loopout(1, 5).to(35)],
    ['last of 3 domains', 4, [2, true, 35],
      drawStrand(2, 35).to(40).cross(0, 30).to(40).loopout(1, 5).to(30).cross(2).to(35)],
  ])('%s', ([, strandIdx, where, expected]) => {
    const { strands } = nick(design, where);
    expect(strands).toEqual(design.strands.with(strandIdx, expected.build()));
  });
});
