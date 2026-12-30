// The tooltips of strands and their parts, for what the pointer finds.

import { expect, test } from 'vitest';
import { hitTooltip, strandTooltip } from '../src/app/hover.svelte.ts';
import type { Domain, Strand } from '../src/state/design.ts';
import type { Hit } from '../src/view/pick.ts';
import { readDesign } from '../src/state/readDesign.ts';

const design = readDesign(JSON.stringify({
  grid: 'square', helices: [{ max_offset: 40, grid_position: [0, 0] }, { max_offset: 40, grid_position: [0, 1] }],
  strands: [{
    color: '#0066cc', name: 's1', label: 'l1', idt: { scale: '25nm', purification: 'STD', plate: 'P1', well: 'A1' },
    domains: [
      { helix: 0, forward: true, start: 0, end: 10, name: 'a', deletions: [3] }, { loopout: 4 },
      { helix: 1, forward: false, start: 2, end: 10 }, { extension_num_bases: 5 },
    ],
  }],
}));
const strand = design.strands[0]! as Strand, [first, , last] = strand.substrands as unknown as [Domain, unknown, Domain];
const STRAND = `Strand:
    name=s1
    length=26
    5' end=(helix=0, offset=0)
    3' end=(helix=1, offset=2)
    label=l1
    vendor fields:
      scale: 25nm
      purification: STD
      plate: P1
      well: A1`;
const hit = (kind: Hit['parts'][number]['kind'], offset: number, domain?: Domain): Hit =>
  ({ strand, parts: [{ kind, helix: 0, forward: true, offset }], ...(domain && { domain }) }) as Hit;

test('that of a strand lists its name, length, ends, label and vendor fields', () => expect(strandTooltip(strand)).toBe(STRAND));

test('that of a domain is followed by that of its strand', () => {
  expect(hitTooltip(hit('domain', 0, first))).toBe(`forward domain:\n    length=9\n    helix=0\n    start=0\n    end=10\n    name=a\n${STRAND}`);
  expect(hitTooltip({ ...hit('domain', 9, last) })).toContain('reverse domain:\n    length=8\n    helix=1');
});

test('that of an extension, also at its free end, and of a loopout', () => {
  const extension = `3' extension:\n    num_bases=5\n${STRAND}`;
  expect(hitTooltip(hit('extension3p', 2, last))).toBe(extension);
  expect(hitTooltip(hit('strandEnd3p', 2, last))).toBe(extension);
  expect(hitTooltip(hit('loopout', 9))).toBe('loopout: length 4');
});

test('a crossover has none, as in the Dart version', () => expect(hitTooltip(hit('crossover', 9))).toBeUndefined());
