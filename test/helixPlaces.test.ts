import { describe, expect, test } from 'vitest';
import { baseCenter, placeHelices } from '../src/geometry/layout.ts';
import { convertExtensionsToDomains } from '../src/reducers/convertExtensions.ts';
import { createDesign, createGroup, type HelixFields } from '../src/state/createDesign.ts';
import { DEFAULT_GEOMETRY, DEFAULT_GROUP_NAME, type Design, type Domain } from '../src/state/design.ts';
import { partsOf } from '../src/state/parts.ts';
import { helixPosition, nearestGridPosition } from '../src/state/queries.ts';
import { drawStrand } from './drawStrand.ts';

test.each(['square', 'honeycomb', 'hex'] as const)('on the %s grid, a place goes to the nearest grid position', (grid) => {
  const distance = (h: number, v: number, x: number, y: number) => {
    const at = helixPosition({ gridPosition: { h, v }, minOffset: 0 }, grid, DEFAULT_GEOMETRY);
    return Math.hypot(at.x - x, at.y - y);
  };
  let seed = 1;
  const random = () => (seed = seed * 48271 % 2147483647) / 2147483647 * 30 - 15;
  for (let i = 0; i < 1000; i++) {
    const x = random(), y = random(), { h, v } = nearestGridPosition({ x, y, z: 0 }, grid, DEFAULT_GEOMETRY);
    let nearest = Infinity;
    for (let a = -10; a <= 10; a++) for (let b = -10; b <= 10; b++) nearest = Math.min(nearest, distance(a, b, x, y));
    expect(distance(h, v, x, y), `${x} ${y}`).toBeCloseTo(nearest, 9);
  }
});

describe('the new domain of a converted extension starts where the extension was attached', () => {
  const center = (design: Design, { helix, forward }: Domain, offset: number) => {
    const { placement, y, sizes } = placeHelices(design).get(helix)!;
    return placement.apply(...baseCenter(y, sizes.base, offset, forward));
  };
  const minOffset = 16;
  // the second helix is below the first by its distance from it, not at its own y
  const designs: [string, HelixFields[], Parameters<typeof createGroup>[0]][] = [
    ['a helix that starts at offset 16', [{ idx: 0, gridPosition: { h: 0, v: 0 }, minOffset }], { grid: 'square', helicesViewOrder: [0] }],
    ['a turned group', [{ idx: 0, gridPosition: { h: 0, v: 3 } }], { grid: 'square', helicesViewOrder: [0], pitch: 90, position: { x: 1, y: 2, z: 30 } }],
    ['a helix beside the one above it', [{ idx: 1, gridPosition: { h: 0, v: 0 } }, { idx: 0, gridPosition: { h: 5, v: 0 } }], { grid: 'square', helicesViewOrder: [1, 0] }],
    ['a helix without a grid that is not at z = 0', [{ idx: 0, position: { x: 3, y: 4, z: 20 } }], { grid: 'none', helicesViewOrder: [0] }],
  ];
  const strands = {
    "5' forward": drawStrand(0, 20).extension(5).to(30), "3' forward": drawStrand(0, 20).to(30).extension(5),
    "5' reverse": drawStrand(0, 30).extension(5).to(20), "3' reverse": drawStrand(0, 30).to(20).extension(5),
  };
  test.each(designs.flatMap(([name, helices, group]) => Object.entries(strands).map(([end, strand]) => [name, end, helices, group, strand] as const)))(
    '%s, %s', (_, end, helices, group, strand) => {
      const before = createDesign({ helices, groups: new Map([[DEFAULT_GROUP_NAME, createGroup(group)]]), strands: [strand.build()] });
      const extension = partsOf(before.strands[0]!, 'extension').map(({ part }) => part);
      const after = convertExtensionsToDomains(before, extension), ss = after.strands[0]!.substrands as Domain[];
      const is5p = end.startsWith("5'"), [created, kept] = is5p ? [ss[0]!, ss[1]!] : [ss[1]!, ss[0]!];
      const attached = center(before, kept, is5p === kept.forward ? kept.start : kept.end - 1);
      const [x, y] = center(after, created, is5p ? created.end - 1 : 0);
      // the group turns about a corner of a base, and not about its center
      expect(Math.hypot(x - attached[0], y - attached[1])).toBeLessThan(1.5 * 10);
    });
});
