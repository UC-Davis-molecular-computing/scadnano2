import { expect, test } from 'vitest';
import { readDesign } from '../src/state/readDesign.ts';
import { basePairs, dnaMismatches, domainNameMismatches, overlappingDomains } from '../src/state/pairing.ts';

/** A design with two helices of 16 bases and these strands, written as in a .sc file. */
const design = (...strands: { domains: object[]; sequence?: string }[]) => readDesign(JSON.stringify({
  version: '0.19.0', grid: 'square', helices: [{ grid_position: [0, 0], max_offset: 16 }, { grid_position: [0, 1], max_offset: 16 }],
  strands: strands.map((s) => ({ color: '#000000', ...s })),
}));

test('overlapping domains come in order of the forward one, then the reverse one', () => {
  const d = design(
    { domains: [{ helix: 0, forward: true, start: 8, end: 16 }] },
    { domains: [{ helix: 0, forward: true, start: 0, end: 8 }] },
    { domains: [{ helix: 0, forward: false, start: 4, end: 12 }] },
    { domains: [{ helix: 0, forward: false, start: 12, end: 16 }] },
    { domains: [{ helix: 0, forward: false, start: 0, end: 4 }] },
  );
  expect(overlappingDomains(d, 0).map(([f, r]) => [f.start, r.start])).toEqual([[0, 0], [0, 4], [8, 4], [8, 12]]);
});

test('base pairs skip deletions, and without DNA or with wildcards every overlapping base pairs', () => {
  const d = design(
    { domains: [{ helix: 0, forward: true, start: 0, end: 6, deletions: [2] }] },
    { domains: [{ helix: 0, forward: false, start: 3, end: 8 }] },
  );
  expect(basePairs(d, false).get(0)).toEqual([3, 4, 5]);
  expect(basePairs(d, false).has(1)).toBe(false);
});

test('base pairs need complementary DNA, in any case, unless mismatches are wanted; insertions must match in length', () => {
  // forward AcGTA? from offset 0, reverse from offset 5 down to 0: TACGTA reads, at offsets 0..5, A T G C A T
  const d = design(
    { domains: [{ helix: 0, forward: true, start: 0, end: 6 }], sequence: 'AcGTA?' },
    { domains: [{ helix: 0, forward: false, start: 0, end: 6 }], sequence: 'TACGTA' },
  );
  // offset 0: A-A no; 1: c-T no; 2: G-G no; 3: T-C no; 4: A-A no; 5: ? pairs
  expect(basePairs(d, false).get(0)).toEqual([5]);
  expect(basePairs(d, true).get(0)).toEqual([0, 1, 2, 3, 4, 5]);
  const good = design(
    { domains: [{ helix: 0, forward: true, start: 0, end: 4 }], sequence: 'AcGT' },
    { domains: [{ helix: 0, forward: false, start: 0, end: 4 }], sequence: 'ACGT' },
  );
  expect(basePairs(good, false).get(0)).toEqual([0, 1, 2, 3]);
  const inserted = design(
    { domains: [{ helix: 0, forward: true, start: 0, end: 2, insertions: [[0, 1]] }], sequence: 'AAC' },
    { domains: [{ helix: 0, forward: false, start: 0, end: 2, insertions: [[0, 1]] }], sequence: 'GTT' },
  );
  expect(basePairs(inserted, false).get(0)).toEqual([0, 1]);
});

test('DNA mismatches are case-sensitive, a wildcard matches only a wildcard, and need DNA on both strands', () => {
  // forward ACGT at 0..3; reverse from offset 3 down: read at offsets 0..3 as  T g C ?  against A C G T
  const d = design(
    { domains: [{ helix: 0, forward: true, start: 0, end: 4 }], sequence: 'ACGT' },
    { domains: [{ helix: 0, forward: false, start: 0, end: 4 }], sequence: '?CgT' },
  );
  const [forward, reverse] = d.strands.map((s) => s.substrands[0]!);
  expect(dnaMismatches(d).get(forward as never)).toEqual([1, 3]);
  expect(dnaMismatches(d).get(reverse as never)).toEqual([1, 3]);
  const noDna = design(
    { domains: [{ helix: 0, forward: true, start: 0, end: 4 }], sequence: 'ACGT' },
    { domains: [{ helix: 0, forward: false, start: 0, end: 4 }] },
  );
  expect(dnaMismatches(noDna).size).toBe(0);
});

test('a deletion or an insertion on only one side is a DNA mismatch', () => {
  const d = design(
    { domains: [{ helix: 0, forward: true, start: 0, end: 4, deletions: [1], insertions: [[2, 1]] }], sequence: 'AGGA' },
    { domains: [{ helix: 0, forward: false, start: 0, end: 4 }], sequence: 'TCCT' },
  );
  const [forward, reverse] = d.strands.map((s) => s.substrands[0]!);
  expect(dnaMismatches(d).get(forward as never)).toEqual([2]);
  expect(dnaMismatches(d).get(reverse as never)).toEqual([1, 2]);
});

test('DNA mismatches with several domains across, on a helix with many', () => {
  const count = 400, sequence = 'A'.repeat(8);
  const d = readDesign(JSON.stringify({
    grid: 'square', helices: [{ grid_position: [0, 0], max_offset: 8 * count + 8 }],
    strands: Array.from({ length: count }, (_, i) => [
      { color: '#000000', sequence, domains: [{ helix: 0, forward: true, start: 8 * i, end: 8 * i + 8 }] },
      // its first letter, at its last offset, is the only one that doesn't pair
      { color: '#000000', sequence: 'GTTTTTTT', domains: [{ helix: 0, forward: false, start: 8 * i + 4, end: 8 * i + 12 }] },
    ]).flat(),
  }));
  const before = performance.now(), found = dnaMismatches(d);
  // it took seconds when it looked for the domains across from each one separately
  expect(performance.now() - before).toBeLessThan(1000);
  // the last reverse domain has nothing across from its second half
  expect([...found.values()].flat()).toHaveLength(2 * (count - 1));
  expect(found.get(d.strands[2]!.substrands[0] as never)).toEqual([11]);
});

test('domain names mismatch unless the domains start and end together and are named like "a" and "a*"', () => {
  const named = (fName: string, rName: string | undefined, rStart = 0) => design(
    { domains: [{ helix: 0, forward: true, start: 0, end: 8, name: fName }] },
    { domains: [{ helix: 0, forward: false, start: rStart, end: 8, ...(rName !== undefined && { name: rName }) }] },
  );
  expect(domainNameMismatches(named('a', 'a*')).size).toBe(0);
  expect(domainNameMismatches(named('a*', 'a')).size).toBe(0);
  expect(domainNameMismatches(named('a', 'b*')).get(0)?.length).toBe(1);
  expect(domainNameMismatches(named('a', 'a*', 2)).get(0)?.length).toBe(1);
  expect(domainNameMismatches(named('a', undefined)).size).toBe(0);
});
