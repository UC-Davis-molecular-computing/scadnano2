// What drawPreview appends to a Drawing while something is dragged: moved strands, domains, ends and extensions.

import { describe, expect, test } from 'vitest';
import { baseCenter, NM_TO_SVG, Placement, placeHelices, type Point } from '../src/geometry/layout.ts';
import { createDesign, createHelices } from '../src/state/createDesign.ts';
import type { Design, Domain, Strand } from '../src/state/design.ts';
import { Drawing } from '../src/view/canvas.svelte.ts';
import { drawHelices, drawPreview, endShape, extensionEnds, type MainScene, type Preview } from '../src/view/drawMain.ts';
import { MAIN_LAYERS, rgb, type MainLayer } from '../src/view/style.ts';
import { DEFAULT_VIEW_SETTINGS } from '../src/view/viewSettings.ts';
import { colorsOf, expectNear, itemsOf, pointOf } from './drawItems.ts';
import { drawStrand } from './drawStrand.ts';

const BLUE = '#0066cc', GREENISH = '#33aa55';
const LIGHT_GRAY = [211, 211, 211];

const designOf = (helices: number, ...strands: Strand[]): Design => createDesign({
  helices: createHelices(helices, 'square').map((helix) => ({ ...helix, maxOffset: 20 })), grid: 'square', strands,
});

const sceneOf = (design: Design): MainScene => ({ design, places: placeHelices(design), settings: DEFAULT_VIEW_SETTINGS });

const items = (d: Drawing<MainLayer>, layer: MainLayer) => itemsOf(d, MAIN_LAYERS, layer);

/** The layers that have items. */
const layersOf = (d: Drawing<MainLayer>) => new Set([...d.layers].filter(([, l]) => l.items.length > 0).map(([name]) => name));

function preview(scene: MainScene, p: Preview) {
  const d = new Drawing(MAIN_LAYERS);
  drawPreview(d, scene, p);
  return d;
}

/** The middle of a base, on the page. */
function center(scene: MainScene, helix: number, offset: number, forward: boolean): Point {
  const place = scene.places.get(helix)!;
  return place.placement.apply(...baseCenter(place.y, place.sizes.base, offset, forward));
}

/** The middle of a triangle's corners' bounding box. */
function middleOf(triangle: readonly number[]): Point {
  const xs = [0, 1, 2].map((k) => pointOf(triangle, k)[0]), ys = [0, 1, 2].map((k) => pointOf(triangle, k)[1]);
  return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
}

describe('strands', () => {
  // Three domains on helices 0, 1 and 2: a crossover between the first two, a loopout of 3 between the last two, and an
  // insertion and a deletion on the first.
  const strand = drawStrand(0, 0).to(8).insertions({ offset: 3, length: 2 }).deletions(5).cross(1).to(0).loopout(2, 3).to(8).color(BLUE).build();
  const scene = sceneOf(designOf(3, strand));

  test('go to the moving layers only, without insertions or deletions', () => {
    const d = preview(scene, { strands: [strand], allowed: true });
    expect(layersOf(d)).toEqual(new Set(['movingLines', 'movingCurves', 'movingCaps', 'movingEnds5p', 'movingEnds3p']));
    // a line per domain, and no crosses of deletions
    expect(items(d, 'movingLines')).toHaveLength(3);
    // the crossover and the loopout, and no loops of insertions
    expect(items(d, 'movingCurves')).toHaveLength(2);
    // the round ends of the loopout
    expect(items(d, 'movingCaps')).toHaveLength(2);
    expect(items(d, 'movingEnds5p')).toHaveLength(1);
    expect(items(d, 'movingEnds3p')).toHaveLength(1);
  });

  test("are drawn where the strand is: lines from 5' to 3' bases, the 5' square and 3' triangle at the strand's ends", () => {
    const d = preview(scene, { strands: [strand], allowed: true });
    const [first] = items(d, 'movingLines');
    expectNear(pointOf(first!, 0), center(scene, 0, 0, true));
    expectNear(pointOf(first!, 1), center(scene, 0, 7, true));
    expectNear(pointOf(items(d, 'movingEnds5p')[0]!, 0), center(scene, 0, 0, true));
    // the 3' end is at offset 7 of the forward domain on helix 2; the triangle's box is about its middle
    const [tx, ty] = middleOf(items(d, 'movingEnds3p')[0]!), [cx, cy] = center(scene, 2, 7, true);
    expect(Math.abs(tx - cx)).toBeLessThan(1);
    expect(ty).toBeCloseTo(cy, 6);
  });

  test('are all in the color of the strand when allowed, even a domain with its own color', () => {
    const colored = drawStrand(0, 0).to(8).domainColor(GREENISH).cross(1).to(0).color(BLUE).build();
    const d = preview(sceneOf(designOf(2, colored)), { strands: [colored], allowed: true });
    for (const layer of ['movingLines', 'movingCurves', 'movingEnds5p', 'movingEnds3p'] as const) {
      expect(colorsOf(d, layer).length, layer).toBeGreaterThan(0);
      for (const color of colorsOf(d, layer)) expect(color, layer).toEqual(rgb(BLUE));
    }
  });

  test('are all light gray when not allowed', () => {
    const d = preview(scene, { strands: [strand], allowed: false });
    for (const layer of layersOf(d)) {
      for (const color of colorsOf(d, layer)) expect(color, layer).toEqual(LIGHT_GRAY);
    }
    expect(colorsOf(d, 'movingLines')).toHaveLength(3);
  });

  test('a circular strand has no ends', () => {
    const circular = drawStrand(0, 0).to(8).cross(1).to(0).circular().color(BLUE).build();
    const d = preview(sceneOf(designOf(2, circular)), { strands: [circular], allowed: true });
    expect(items(d, 'movingEnds5p')).toHaveLength(0);
    expect(items(d, 'movingEnds3p')).toHaveLength(0);
    expect(items(d, 'movingCurves')).toHaveLength(2); // both crossovers
  });

  test('the layers of the ends are half transparent, and the moving layers are drawn over the normal ones', () => {
    expect(MAIN_LAYERS.movingEnds5p.opacity).toBe(0.5);
    expect(MAIN_LAYERS.movingEnds3p.opacity).toBe(0.5);
    const order = Object.keys(MAIN_LAYERS);
    for (const layer of ['movingLines', 'movingCurves', 'movingEnds5p', 'movingEnds3p']) {
      expect(order.indexOf(layer)).toBeGreaterThan(order.indexOf('selectedEnds3p'));
      expect(order.indexOf(layer)).toBeGreaterThan(order.indexOf('domains'));
    }
  });
});

describe('domains', () => {
  const strand = drawStrand(0, 2).to(10).cross(1).to(4).domainColor(GREENISH).color(BLUE).build();
  const scene = sceneOf(designOf(2, strand));
  const [first, second] = strand.substrands as Domain[];

  test("are lines from their 5' base center to their 3' base center, in the domain's color, and nothing else", () => {
    const d = preview(scene, { domains: [{ domain: first!, strand }, { domain: second!, strand }], allowed: true });
    expect(layersOf(d)).toEqual(new Set(['movingLines']));
    const [a, b] = items(d, 'movingLines');
    expectNear(pointOf(a!, 0), center(scene, 0, 2, true));
    expectNear(pointOf(a!, 1), center(scene, 0, 9, true));
    // the reverse domain from 9 down to 4, not shortened at the strand's 3' end
    expectNear(pointOf(b!, 0), center(scene, 1, 9, false));
    expectNear(pointOf(b!, 1), center(scene, 1, 4, false));
    expect(colorsOf(d, 'movingLines')).toEqual([rgb(BLUE), rgb(GREENISH)]);
  });

  test('are light gray when not allowed', () => {
    const d = preview(scene, { domains: [{ domain: first!, strand }, { domain: second!, strand }], allowed: false });
    expect(colorsOf(d, 'movingLines')).toEqual([LIGHT_GRAY, LIGHT_GRAY]);
  });

  test('on a helix that is not shown are not drawn', () => {
    const elsewhere = { ...first!, helix: 7 };
    const d = preview(scene, { domains: [{ domain: elsewhere, strand }], allowed: true });
    expect(layersOf(d)).toEqual(new Set());
  });
});

describe('ends', () => {
  const strand = drawStrand(0, 2).to(10).domainColor(GREENISH).color(BLUE).build();
  const scene = sceneOf(designOf(1, strand));
  // the strand as dragEnds makes it: its domain with the 5' end moved to offset 5
  const moved: Strand = { ...strand, substrands: [{ ...strand.substrands[0] as Domain, start: 5 }] };

  test("a 5' end is a square at its new place, in the domain's color, and nothing else is drawn", () => {
    const d = preview(scene, { ends: [{ strand: moved, end: { i: 0, is5p: true } }], allowed: true });
    expect(layersOf(d)).toEqual(new Set(['movingEnds5p']));
    expectNear(pointOf(items(d, 'movingEnds5p')[0]!, 0), center(scene, 0, 5, true));
    expect(colorsOf(d, 'movingEnds5p')).toEqual([rgb(GREENISH)]);
  });

  test("a 3' end is a triangle about its new place", () => {
    const end3: Strand = { ...strand, substrands: [{ ...strand.substrands[0] as Domain, end: 15 }] };
    const d = preview(scene, { ends: [{ strand: end3, end: { i: 0, is5p: false } }], allowed: true });
    expect(layersOf(d)).toEqual(new Set(['movingEnds3p']));
    const [tx, ty] = middleOf(items(d, 'movingEnds3p')[0]!), [cx, cy] = center(scene, 0, 14, true);
    expect(Math.abs(tx - cx)).toBeLessThan(1);
    expect(ty).toBeCloseTo(cy, 6);
    expect(colorsOf(d, 'movingEnds3p')).toEqual([rgb(GREENISH)]);
  });

  test('are light gray when not allowed', () => {
    const d = preview(scene, { ends: [{ strand: moved, end: { i: 0, is5p: true } }], allowed: false });
    expect(colorsOf(d, 'movingEnds5p')).toEqual([LIGHT_GRAY]);
  });
});

describe('extensions', () => {
  // a 5' extension, then a domain from 2 to 10, and a 3' extension
  const strand = drawStrand(0, 2).extension(5, 3, 30).to(10).extension(4, 2, 60).color(BLUE).build();
  const scene = sceneOf(designOf(1, strand));

  test("a 5' extension is a faint line from the attached end to the free end, and a square at the free end", () => {
    const d = preview(scene, { extensions: [{ strand, i: 0 }], allowed: true });
    expect(layersOf(d)).toEqual(new Set(['faintLines', 'movingEnds5p']));
    const e = extensionEnds(scene, strand, 0)!, [line] = items(d, 'faintLines');
    expect(items(d, 'faintLines')).toHaveLength(1);
    expectNear(pointOf(line!, 0), e.attached);
    expectNear(pointOf(line!, 1), e.free);
    expectNear(e.attached, center(scene, 0, 2, true));
    expectNear(pointOf(items(d, 'movingEnds5p')[0]!, 0), e.free);
    expect(colorsOf(d, 'faintLines')).toEqual([rgb(BLUE)]);
    expect(colorsOf(d, 'movingEnds5p')).toEqual([rgb(BLUE)]);
    expect(MAIN_LAYERS.faintLines.opacity).toBeLessThan(1);
  });

  test("a 3' extension draws a triangle at its free end", () => {
    const d = preview(scene, { extensions: [{ strand, i: 2 }], allowed: true });
    expect(layersOf(d)).toEqual(new Set(['faintLines', 'movingEnds3p']));
    const e = extensionEnds(scene, strand, 2)!, [line] = items(d, 'faintLines');
    expectNear(pointOf(line!, 0), e.attached);
    expectNear(pointOf(line!, 1), e.free);
    expectNear(e.attached, center(scene, 0, 9, true));
    // the triangle that the strand has at its free end, turned along the extension
    const triangle = items(d, 'movingEnds3p')[0]!, shape = endShape(scene, strand, { i: 2, is5p: false })!;
    for (let k = 0; k < 3; k++) expectNear(pointOf(triangle, k), shape.triangle[k]!);
    const [tx, ty] = middleOf(triangle);
    expect(Math.hypot(tx - e.free[0], ty - e.free[1])).toBeLessThan(5);
  });

  test('a changed length and angle move the free end', () => {
    const longer: Strand = { ...strand, substrands: strand.substrands.map((ss, k) => k === 0 ? { ...ss, displayLength: 6, displayAngle: -45 } : ss) };
    const before = extensionEnds(scene, strand, 0)!, after = extensionEnds(scene, longer, 0)!;
    const d = preview(scene, { extensions: [{ strand: longer, i: 0 }], allowed: true });
    expectNear(pointOf(items(d, 'faintLines')[0]!, 1), after.free);
    expectNear(pointOf(items(d, 'movingEnds5p')[0]!, 0), after.free);
    expect(Math.hypot(after.free[0] - before.free[0], after.free[1] - before.free[1])).toBeGreaterThan(1);
  });
});

test('the helices of a moved group go to layers above the strands, at their new places, without numbers at the ticks', () => {
  const scene = sceneOf(designOf(2)), selected = new Set([1]);
  const placement = new Placement({ position: { x: 0, y: 5, z: 7 }, pitch: 0 });
  const places = new Map([...scene.places].map(([idx, place]) => [idx, { ...place, placement }]));
  const d = preview(scene, { helices: { places, selected }, allowed: true });
  expect(layersOf(d)).toEqual(new Set(['movingHelixRims', 'movingHelixCircles', 'movingHelixIdxs', 'movingHelixLines', 'movingHelixTicks']));
  const names = Object.keys(MAIN_LAYERS);
  for (const layer of layersOf(d)) expect(names.indexOf(layer)).toBeGreaterThan(names.indexOf('lengths'));
  expect(items(d, 'movingHelixCircles')).toHaveLength(2);
  expect(items(d, 'movingHelixRims')).toHaveLength(1);
  // the same as the helices themselves, moved
  const still = new Drawing(MAIN_LAYERS);
  drawHelices(still, scene, selected);
  const [a, b] = [items(still, 'helixLines')[0]!, items(d, 'movingHelixLines')[0]!];
  expect(items(d, 'movingHelixLines')).toHaveLength(items(still, 'helixLines').length);
  expectNear(pointOf(b, 0), [pointOf(a, 0)[0] + 7 * NM_TO_SVG, pointOf(a, 0)[1] + 5 * NM_TO_SVG]);
});
