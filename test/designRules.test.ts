import { describe, expect, test } from 'vitest';
import { createDesign, createHelices, createStrand } from '../src/state/createDesign.ts';
import { IllegalDesignError, type Domain, type Modification5Prime, type ModificationInternal } from '../src/state/design.ts';
import { drawStrand } from './drawStrand.ts';

const domain = (helix: number, forward: boolean, start: number, end: number): Domain =>
  ({ type: 'domain', helix, forward, start, end, deletions: [], insertions: [], unknownFields: {} });

describe('drawing strands', () => {
  test.for([
    ['right, then back left on the next helix',
      drawStrand(0, 0).to(10).cross(1).to(5), [domain(0, true, 0, 10), domain(1, false, 5, 10)]],
    ['right, then back left on the previous helix',
      drawStrand(1, 5).to(10).cross(0).to(0), [domain(1, true, 5, 10), domain(0, false, 0, 10)]],
    ['always right', drawStrand(0, 0).to(10).cross(1).to(15).cross(2).to(20),
      [domain(0, true, 0, 10), domain(1, true, 10, 15), domain(2, true, 15, 20)]],
    ['always left', drawStrand(0, 20).to(10).cross(1).to(5).cross(2).to(0),
      [domain(0, false, 10, 20), domain(1, false, 5, 10), domain(2, false, 0, 5)]],
    ['two domains in a row on one helix', drawStrand(0, 0).to(10).cross(1).to(5).to(0),
      [domain(0, true, 0, 10), domain(1, false, 5, 10), domain(1, false, 0, 5)]],
    ['with a loopout', drawStrand(0, 0).to(10).cross(1).to(5).loopout(2, 3).to(15), [
      domain(0, true, 0, 10), domain(1, false, 5, 10),
      { type: 'loopout', numBases: 3, unknownFields: {} },
      domain(2, true, 5, 15),
    ]],
  ] as const)('a strand can go %s', ([, drawing, substrands]) => {
    const strand = drawing.build();
    expect(strand.substrands).toEqual(substrands);
    expect(createDesign({ helices: createHelices(6, 'square'), grid: 'square', strands: [strand] }).strands).toEqual([strand]);
  });

  test('strands can be next to each other, in any order', () => {
    const left = drawStrand(0, 0).to(10).cross(1).to(0).build();
    const right = drawStrand(0, 20).to(10).cross(1).to(20).build();
    for (const strands of [[left, right], [right, left]]) {
      expect(createDesign({ helices: createHelices(2, 'square'), grid: 'square', strands }).strands).toEqual(strands);
    }
  });

  test('strands in opposite directions can share offsets', () => {
    const cy3: ModificationInternal =
      { location: 'internal', displayText: 'Cy3', vendorCode: '/iCy3/', connectorLength: 4, unknownFields: {} };
    const biotin: Modification5Prime =
      { location: "5'", displayText: 'B', vendorCode: '/5Biosg/', connectorLength: 4, unknownFields: {} };
    const design = createDesign({
      helices: createHelices(2, 'square'),
      grid: 'square',
      strands: [
        drawStrand(0, 0).to(10).cross(1).to(0).scaffold().modificationInt(cy3, 5).build(),
        drawStrand(0, 10).to(0).cross(1).to(10).modification5p(biotin).build(),
      ],
    });
    const [scaffold, staple] = design.strands;
    expect(scaffold).toMatchObject({ isScaffold: true, substrands: [domain(0, true, 0, 10), domain(1, false, 0, 10)] });
    expect(scaffold!.modificationsInt).toEqual(new Map([[5, cy3]]));
    expect(staple).toMatchObject({
      isScaffold: false, modification5p: biotin, substrands: [domain(0, false, 0, 10), domain(1, true, 0, 10)],
    });
  });
});

describe('extensions', () => {
  const extension = { type: 'extension', numBases: 5 };

  test.for([
    ["3' end", drawStrand(0, 0).to(10).extension(5), [domain(0, true, 0, 10), extension]],
    ["5' end", drawStrand(0, 0).extension(5).to(15), [extension, domain(0, true, 0, 15)]],
    ["3' end, with a label", drawStrand(0, 0).to(10).extension(5).domainLabel('ext1'),
      [domain(0, true, 0, 10), { ...extension, label: 'ext1' }]],
    ["5' end, with a label", drawStrand(0, 0).extension(5).domainLabel('ext1').to(10),
      [{ ...extension, label: 'ext1' }, domain(0, true, 0, 10)]],
    ["3' end, with a name", drawStrand(0, 0).to(10).extension(5).domainName('ext1'),
      [domain(0, true, 0, 10), { ...extension, name: 'ext1' }]],
  ] as const)('a strand can have one at its %s', ([, drawing, substrands]) => {
    expect(drawing.build().substrands).toMatchObject(substrands);
  });

  test.for([
    ["a 3' extension", drawStrand(0, 0).to(10).extension(5).sequence('AAAAAAAAAAGGGGG'), ['AAAAAAAAAA', 'GGGGG']],
    ["a 5' extension", drawStrand(0, 0).extension(5).to(10).sequence('CCCCCTTTTTTTTTT'), ['CCCCC', 'TTTTTTTTTT']],
    ['every kind of substrand', drawStrand(0, 0).to(3).loopout(1, 2).to(0).extension(4).sequence('AAACCGGGTTTT'),
      ['AAA', 'CC', 'GGG', 'TTTT']],
  ] as const)('the DNA of a strand is split correctly with %s', ([, drawing, sequences]) => {
    expect(drawing.build().substrands.map((ss) => ss.dnaSequence)).toEqual(sequences);
  });

  test('if only the extension has DNA, the domain gets wildcards', () => {
    const { substrands } = drawStrand(0, 0).to(10).extension(5).build();
    const strand = createStrand({ substrands: [substrands[0]!, { ...substrands[1]!, dnaSequence: 'GGGGG' }] });
    expect(strand.substrands.map((ss) => ss.dnaSequence)).toEqual(['??????????', 'GGGGG']);
  });

  test.for([
    ['before a domain that is not the first', drawStrand(0, 0).to(10).extension(5).to(15)],
    ['before a crossover', drawStrand(0, 0).to(5).extension(5).cross(1).to(0)],
    ['next to a loopout', drawStrand(0, 0).to(10).loopout(1, 3).extension(5)],
    ['next to another extension', drawStrand(0, 0).to(10).extension(4).extension(5)],
    ["at the 3' end of a circular strand", drawStrand(0, 0).to(10).extension(4).circular()],
    ["at the 5' end of a circular strand", drawStrand(0, 0).extension(4).to(10).circular()],
  ] as const)('an extension is not allowed %s', ([, drawing]) => {
    expect(() => drawing.build()).toThrow(IllegalDesignError);
  });
});
