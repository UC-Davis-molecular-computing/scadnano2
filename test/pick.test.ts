// Finding what is drawn under a point of the main view, and in a box.

import { expect, test } from 'vitest';
import { samplePath } from '../src/geometry/curves.ts';
import { baseCenter, placeHelices, type Point } from '../src/geometry/layout.ts';
import { createDesign, createHelices } from '../src/state/createDesign.ts';
import type { Design, Domain } from '../src/state/design.ts';
import { DEFAULT_SELECT_MODES } from '../src/state/parts.ts';
import { crossoverCurve, type MainScene } from '../src/view/drawMain.ts';
import { offsetAt, partsInBox, pick, pickHelixCircle } from '../src/view/pick.ts';
import { DEFAULT_VIEW_SETTINGS as settings } from '../src/view/viewSettings.ts';
import { drawStrand } from './drawStrand.ts';

const sceneOf = (design: Design): MainScene => ({ design, places: placeHelices(design), settings: { ...settings, showModifications: false } });

/** From 0 to 8 on helix 0, a crossover, and back to 0 on helix 1; a deletion at 2 and an insertion at 5. */
const design = createDesign({
  helices: createHelices(2, 'square').map((helix) => ({ ...helix, maxOffset: 20 })), grid: 'square',
  strands: [drawStrand(0, 0).to(8).deletions(2).insertions({ offset: 5, length: 3 }).cross(1).to(0).build()],
});
const scene = sceneOf(design);

/** The middle of a base, on the page. */
const at = (helix: number, offset: number, forward: boolean): Point => {
  const place = scene.places.get(helix)!;
  return place.placement.apply(...baseCenter(place.y, place.sizes.base, offset, forward));
};
const topKinds = (p: Point) => pick(scene, design.strands, p, 0).map((hit) => hit.parts.map((part) => part.kind));

test('a click on a domain gives the domain, then the strand, and the base under it', () => {
  const hits = pick(scene, design.strands, at(0, 4, true), 0);
  expect(hits.map((hit) => hit.parts.map((p) => p.kind))).toEqual([['domain', 'strand']]);
  expect(hits[0]!.parts[0]).toEqual({ kind: 'domain', helix: 0, forward: true, offset: 0 });
  expect(hits[0]!.offset).toBe(4);
});

test('ends, insertions and deletions are on top of the line of their domain', () => {
  // a click on an end is also on its domain, after the end, for the domain mode
  expect(topKinds(at(0, 0, true))).toEqual([['strandEnd5p', 'domain', 'strand'], ['domain', 'strand']]);
  // the end of the domain before the crossover is hidden, but it can be clicked, as in the Dart version
  expect(topKinds(at(0, 7, true))[0]).toEqual(['domainEnd3p', 'domain', 'strand']);
  expect(topKinds(at(0, 2, true))).toEqual([['deletion', 'strand'], ['domain', 'strand']]);
  expect(topKinds(at(0, 5, true))[0]).toEqual(['insertion', 'strand']);
  // above the base, on the loop
  const [x, y] = at(0, 5, true);
  expect(topKinds([x, y - 15])).toEqual([['insertion', 'strand']]);
});

test('a crossover, and nothing between helices', () => {
  const [x, y1] = at(0, 7, true), [, y2] = at(1, 7, false);
  // the crossover bulges to the right of the line between its ends
  const hits = pick(scene, design.strands, [x, (y1 + y2) / 2], 2);
  expect(hits.map((hit) => hit.parts[0]!.kind)).toContain('crossover');
  expect(pick(scene, design.strands, [x - 40, (y1 + y2) / 2], 2)).toEqual([]);
});

test('slop makes lines wider', () => {
  const [x, y] = at(0, 4, true);
  expect(pick(scene, design.strands, [x, y + 4], 0)).toEqual([]);
  expect(pick(scene, design.strands, [x, y + 4], 2)).toHaveLength(1);
});

test('what is exactly under the point comes before what is only near it, as when zoomed out', () => {
  // both rows of a helix, in both orders of the strands
  const both = [drawStrand(0, 0).to(20).build(), drawStrand(0, 20).to(0).build()];
  for (const strands of [both, [...both].reverse()]) {
    const s = sceneOf(createDesign({ helices: createHelices(1, 'square').map((helix) => ({ ...helix, maxOffset: 20 })), grid: 'square', strands }));
    for (const forward of [true, false]) {
      const hits = pick(s, strands, at(0, 10, forward), 10); // 2 pixels at a zoom of 0.2
      expect(hits.map((hit) => (hit.parts[0] as { forward: boolean }).forward)).toEqual([forward, !forward]);
      // an end near the point is still found, but not first
      const nearEnd = pick(s, strands, at(0, 1, forward), 10).filter((hit) => hit.parts[0]!.forward === forward);
      expect(nearEnd.map((hit) => hit.parts[0]!.kind)).toEqual(['domain', forward ? 'strandEnd5p' : 'strandEnd3p']);
    }
  }
});

test('a turned and moved group is picked where it is drawn', () => {
  const turned = createDesign({
    helices: createHelices(1, 'square').map((helix) => ({ ...helix, maxOffset: 20 })), grid: 'square',
    strands: [drawStrand(0, 0).to(10).build()],
  });
  const group = turned.groups.get('default_group')!;
  const moved = { ...turned, groups: new Map([['default_group', { ...group, pitch: 90, position: { x: 0, y: 3, z: 2 } }]]) };
  const s = sceneOf(moved), place = s.places.get(0)!, p = place.placement.apply(...baseCenter(place.y, place.sizes.base, 6, true));
  const hits = pick(s, moved.strands, p, 0);
  expect(hits.map((hit) => hit.parts[0]!.kind)).toEqual(['domain']);
  expect(hits[0]!.offset).toBe(6);
  expect(offsetAt(place, p)).toBe(6);
});

test('a box selects what is entirely inside it, or with intersect, what it touches', () => {
  const [x0, y0] = at(0, 0, true), [x1, y1] = at(1, 0, false);
  const all = { left: x0 - 50, top: y0 - 50, right: x1 + 200, bottom: y1 + 50 };
  expect(partsInBox(scene, design.strands, all, DEFAULT_SELECT_MODES, false).map((p) => p.kind)).toEqual(['strand']);
  const top = { left: x0 - 50, top: y0 - 50, right: x0 + 200, bottom: y0 + 6 };
  expect(partsInBox(scene, design.strands, top, DEFAULT_SELECT_MODES, false)).toEqual([]);
  expect(partsInBox(scene, design.strands, top, new Set(['domain']), false).map((p) => p.kind)).toEqual(['domain']);
  expect(partsInBox(scene, design.strands, top, DEFAULT_SELECT_MODES, true).map((p) => p.kind)).toEqual(['strand']);
  expect(partsInBox(scene, design.strands, top, new Set(['domainEnd3p', 'strandEnd5p']), false).map((p) => p.kind).sort())
    .toEqual(['domainEnd3p', 'strandEnd5p']);
});

test('helix circles', () => {
  const place = scene.places.get(1)!, { base, helixDistance } = place.sizes;
  const center = place.placement.apply(-(2 * base + helixDistance / 2), place.y + base);
  expect(pickHelixCircle(scene, center, 0)).toBe(1);
  expect(pickHelixCircle(scene, [center[0] + 100, center[1]], 0)).toBeUndefined();
});

test('where a crossover passes a domain, a click is on the one that is drawn on top', () => {
  const crossing = [drawStrand(0, 10).to(18).cross(2).to(10).build(), drawStrand(1, 0).to(30).build()];
  const d = createDesign({ helices: createHelices(3, 'square').map((helix) => ({ ...helix, maxOffset: 30 })), grid: 'square', strands: crossing });
  const places = placeHelices(d), [from, to] = crossing[0]!.substrands as Domain[];
  const path = samplePath([crossoverCurve(sceneOf(d), from!, to!)!]), curve = path.flatMap((x, i): Point[] => i % 2 === 0 ? [[x, path[i + 1]!]] : []);
  const line = baseCenter(places.get(1)!.y, 10, 0, true)[1];
  const p = curve.reduce((a, b) => Math.abs(b[1] - line) < Math.abs(a[1] - line) ? b : a);
  for (const [drawDomainLinesOverCrossovers, first] of [[true, 'domain'], [false, 'crossover']] as const) {
    const kinds = pick({ design: d, places, settings: { ...settings, drawDomainLinesOverCrossovers } }, crossing, p, 2).map((hit) => hit.parts[0]!.kind);
    expect(kinds).toEqual(expect.arrayContaining(['domain', 'crossover']));
    expect(kinds[0]).toBe(first);
  }
});
