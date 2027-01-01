// What the main view's draw functions append to a Drawing: lines, curves, ends, selection, text, stars and the slice bar.

import { describe, expect, test } from 'vitest';
import { baseCenter, placeHelices, type Point } from '../src/geometry/layout.ts';
import { createDesign, createGroup, createHelices } from '../src/state/createDesign.ts';
import { DEFAULT_GEOMETRY, DEFAULT_GROUP_NAME, type Design, type Strand } from '../src/state/design.ts';
import { partKey, type Part } from '../src/state/parts.ts';
import { Drawing } from '../src/view/canvas.svelte.ts';
import {
  drawDna, drawHelices, drawHovered, drawMismatches, drawNames, drawSelection, drawSliceBar, drawStrands, type MainScene,
} from '../src/view/drawMain.ts';
import { GOLDENROD, HOT_PINK, MAIN_LAYERS, mainLayers, RED, rgb, type MainLayer } from '../src/view/style.ts';
import { DEFAULT_VIEW_SETTINGS, type ViewSettings } from '../src/view/viewSettings.ts';
import { colorsOf, expectNear, itemsOf, lettersOf, pointOf } from './drawItems.ts';
import { drawStrand } from './drawStrand.ts';

const BLUE = '#0066cc';

const designOf = (helices: number, ...strands: Strand[]): Design => createDesign({
  helices: createHelices(helices, 'square').map((helix) => ({ ...helix, maxOffset: 20 })), grid: 'square', strands,
});

const sceneOf = (design: Design, settings: Partial<ViewSettings> = {}, shown?: ReadonlySet<number>): MainScene =>
  ({ design, places: placeHelices(design, shown), settings: { ...DEFAULT_VIEW_SETTINGS, ...settings } });

const newDrawing = () => new Drawing(MAIN_LAYERS);
const items = (d: Drawing<MainLayer>, layer: MainLayer) => itemsOf(d, MAIN_LAYERS, layer);

/** The middle of a base, on the page. */
function center(scene: MainScene, helix: number, offset: number, forward: boolean): Point {
  const place = scene.places.get(helix)!;
  return place.placement.apply(...baseCenter(place.y, place.sizes.base, offset, forward));
}

/** From 0 to 8 on helix 0, a crossover, and back to 0 on helix 1. */
const hairpin = () => drawStrand(0, 0).to(8).cross(1).to(0).color(BLUE);
const STRAND: Part = ({ kind: 'strand', helix: 0, forward: true, offset: 0 });
const selectionOf = (...parts: Part[]) => new Map(parts.map((p) => [partKey(p), p]));

describe('strands', () => {
  const design = designOf(2, hairpin().build());
  const scene = sceneOf(design);
  const base = scene.places.get(0)!.sizes.base;

  test("a domain line goes from its 5' base to its 3' base, shortened at the strand's 3' end", () => {
    const d = newDrawing();
    drawStrands(d, scene, design.strands);
    const [first, last] = items(d, 'domains');
    expect(items(d, 'domains')).toHaveLength(2);
    expectNear(pointOf(first!, 0), center(scene, 0, 0, true));
    expectNear(pointOf(first!, 1), center(scene, 0, 7, true));
    expectNear(pointOf(last!, 0), center(scene, 1, 7, false));
    // the reverse domain ends at its left, so half a base to the right of the 3' base's middle
    const [x, y] = center(scene, 1, 0, false);
    expectNear(pointOf(last!, 1), [x + base / 2, y]);
    expect(colorsOf(d, 'domains')).toEqual([rgb(BLUE), rgb(BLUE)]);
  });

  test("a crossover curve starts at the 3' base of one domain and ends at the 5' base of the next", () => {
    const d = newDrawing();
    drawStrands(d, scene, design.strands);
    const [curve] = items(d, 'crossovers');
    expect(items(d, 'crossovers')).toHaveLength(1);
    expectNear(pointOf(curve!, 0), center(scene, 0, 7, true));
    expectNear(pointOf(curve!, 3), center(scene, 1, 7, false));
  });

  test("a linear strand gets a 5' square and a 3' triangle at its ends", () => {
    const d = newDrawing();
    drawStrands(d, scene, design.strands);
    const [square] = items(d, 'ends5p'), [triangle] = items(d, 'ends3p');
    expect(items(d, 'ends5p')).toHaveLength(1);
    expect(items(d, 'ends3p')).toHaveLength(1);
    expectNear(pointOf(square!, 0), center(scene, 0, 0, true));
    // the triangle surrounds the 3' base's middle, on helix 1
    const [cx, cy] = center(scene, 1, 0, false), xs = [0, 1, 2].map((k) => pointOf(triangle!, k)[0]);
    const ys = [0, 1, 2].map((k) => pointOf(triangle!, k)[1]);
    expect(Math.min(...xs)).toBeLessThan(cx);
    expect(Math.max(...xs)).toBeGreaterThan(cx);
    expect(Math.min(...ys)).toBeLessThan(cy);
    expect(Math.max(...ys)).toBeGreaterThan(cy);
  });

  test("a strand of one base gets both the square and the triangle at that base, over its short line", () => {
    const one = designOf(2, drawStrand(0, 5).to(6).color(BLUE).build()), s = sceneOf(one), d = newDrawing();
    drawStrands(d, s, one.strands);
    const [square] = items(d, 'ends5p'), [triangle] = items(d, 'ends3p'), [line] = items(d, 'domains');
    expect([items(d, 'ends5p').length, items(d, 'ends3p').length, items(d, 'domains').length]).toEqual([1, 1, 1]);
    const middle = center(s, 0, 5, true);
    expectNear(pointOf(square!, 0), middle);
    // the triangle surrounds the same middle
    for (const k of [0, 1] as const) {
      expect(Math.min(...[0, 1, 2].map((c) => pointOf(triangle!, c)[k]))).toBeLessThan(middle[k]);
      expect(Math.max(...[0, 1, 2].map((c) => pointOf(triangle!, c)[k]))).toBeGreaterThan(middle[k]);
    }
    // and the line is the left half of the base, under both of them, since it is shortened at the 3' end
    expectNear(pointOf(line!, 0), middle);
    expectNear(pointOf(line!, 1), [middle[0] - base / 2, middle[1]]);
  });

  test('a circular strand has no ends, and a crossover that closes it', () => {
    const circular = designOf(2, hairpin().circular().build()), s = sceneOf(circular), d = newDrawing();
    drawStrands(d, s, circular.strands);
    expect(items(d, 'ends5p')).toEqual([]);
    expect(items(d, 'ends3p')).toEqual([]);
    expect(items(d, 'crossovers')).toHaveLength(2);
    // the line of the last domain reaches the middle of its 3' base, where that crossover starts
    expectNear(pointOf(items(d, 'domains')[1]!, 1), center(s, 1, 0, false));
  });

  test("in a group with its own geometry, everything of a strand is over the bases of its helix", () => {
    const strand = { ...drawStrand(0, 0).to(8).deletions(3).cross(1).to(0).extension(5).build(), dnaSequence: undefined };
    const wide = { ...DEFAULT_GEOMETRY, risePerBasePair: 1.5 * DEFAULT_GEOMETRY.risePerBasePair };
    const wideDesign = createDesign({
      helices: createHelices(2, 'square').map((helix) => ({ ...helix, maxOffset: 20 })), strands: [strand],
      groups: new Map([[DEFAULT_GROUP_NAME, createGroup({ grid: 'square', helicesViewOrder: [0, 1], geometry: wide })]]),
    });
    const s = sceneOf(wideDesign, { showHelices: true, showSliceBar: true, sliceBarOffset: 7 }), d = newDrawing();
    expect(s.places.get(0)!.sizes.base).toBeCloseTo(1.5 * base);
    drawStrands(d, s, wideDesign.strands);
    drawSliceBar(d, s, DEFAULT_GROUP_NAME);
    const line = items(d, 'domains')[0]!, crossover = items(d, 'crossovers')[0]!, bar = items(d, 'sliceBar')[0]!;
    expectNear(pointOf(line, 0), center(s, 0, 0, true));
    expectNear(pointOf(line, 1), center(s, 0, 7, true));
    expectNear(pointOf(crossover, 0), center(s, 0, 7, true));
    expectNear(pointOf(crossover, 3), center(s, 1, 7, false));
    expect(bar[0]).toBeCloseTo(center(s, 0, 7, true)[0], 3);
    expect(bar[2]).toBeCloseTo(1.5 * base, 3);
    // the extension starts at the 3' base of the last domain
    expectNear(pointOf(items(d, 'extensions')[0]!, 0), center(s, 1, 0, false));
  });

  test('a strand on a hidden helix draws nothing', () => {
    const onZero = designOf(2, drawStrand(0, 0).to(8).build()), d = newDrawing();
    drawStrands(d, sceneOf(onZero, {}, new Set([1])), onZero.strands);
    expect([...d.layers.values()].every((layer) => layer.items.length === 0)).toBe(true);
  });

  test('of a strand on a shown and a hidden helix, only the shown domain is drawn, without the crossover', () => {
    const s = sceneOf(design, {}, new Set([1])), d = newDrawing();
    drawStrands(d, s, design.strands);
    expect(items(d, 'domains')).toHaveLength(1);
    expect(items(d, 'crossovers')).toEqual([]);
    expect(items(d, 'ends5p')).toEqual([]);
    expect(items(d, 'ends3p')).toHaveLength(1);
  });

  test('a group turned by its pitch turns the lines', () => {
    const group = design.groups.get(DEFAULT_GROUP_NAME)!;
    const turned = { ...design, groups: new Map([[DEFAULT_GROUP_NAME, { ...group, pitch: 90 }]]) };
    const s = sceneOf(turned), d = newDrawing();
    drawStrands(d, s, turned.strands);
    const [line] = items(d, 'domains'), start = pointOf(line!, 0), end = pointOf(line!, 1);
    // along the helix is down the page
    expect(start[0]).toBeCloseTo(end[0], 6);
    expect(end[1] - start[1]).toBeCloseTo(7 * base, 6);
    expectNear(start, s.places.get(0)!.placement.apply(...baseCenter(s.places.get(0)!.y, base, 0, true)));
  });
});

describe('selection', () => {
  const design = designOf(2, hairpin().build());

  test('a selected strand is drawn again in hot pink on the selected layers, with red rims on its ends', () => {
    const d = newDrawing();
    drawSelection(d, sceneOf(design), selectionOf(STRAND));
    expect(colorsOf(d, 'selectedLines')).toEqual([HOT_PINK, HOT_PINK]);
    expect(colorsOf(d, 'selectedCrossovers')).toEqual([HOT_PINK]);
    expect(colorsOf(d, 'selectedEnds5p')).toEqual([HOT_PINK]);
    expect(items(d, 'selectedEndRims5p')).toHaveLength(1);
    expect(items(d, 'selectedEndRims3p')).toHaveLength(1);
    expect(items(d, 'domains')).toEqual([]);
  });

  test('with retainStrandColorOnSelection, a selected strand keeps its color and its ends get no rims', () => {
    const d = newDrawing();
    drawSelection(d, sceneOf(design, { retainStrandColorOnSelection: true }), selectionOf(STRAND));
    expect(colorsOf(d, 'selectedLines')).toEqual([rgb(BLUE), rgb(BLUE)]);
    expect(colorsOf(d, 'selectedEnds5p')).toEqual([rgb(BLUE)]);
    expect(items(d, 'selectedEndRims5p')).toEqual([]);
  });

  test('a selected crossover draws only the crossover', () => {
    const d = newDrawing();
    drawSelection(d, sceneOf(design), selectionOf({ kind: 'crossover', helix: 0, forward: true, offset: 7 }));
    expect(items(d, 'selectedCrossovers')).toHaveLength(1);
    expect(items(d, 'selectedLines')).toEqual([]);
    expect(items(d, 'selectedEnds5p')).toEqual([]);
  });

  test('a selected helix gets a pink circle with a red rim, the others gold circles', () => {
    const s = sceneOf(design), d = newDrawing();
    drawHelices(d, s, new Set([1]));
    expect(colorsOf(d, 'helixCircles')).toEqual([GOLDENROD, HOT_PINK]);
    const [rim] = items(d, 'helixCircleRims'), [, circle] = items(d, 'helixCircles');
    expect(items(d, 'helixCircleRims')).toHaveLength(1);
    expect(rim!.slice(0, 2)).toEqual(circle!.slice(0, 2));
    // the rim is wider than the pink circle
    expect(rim![2]).toBeGreaterThan(circle![2]!);
    expect(lettersOf(d, 'helixIdxs')).toBe('01');
  });

  test('the major ticks of the top helix are labeled, which is the last one with an inverted y-axis', () => {
    const labelled = (invertY: boolean) => {
      const three = designOf(3), d = newDrawing();
      const s: MainScene = { ...sceneOf(three, { displayMajorTickOffsets: true, invertY }), places: placeHelices(three, undefined, invertY) };
      drawHelices(d, s, new Set());
      const ys = [...s.places.values()].map((p) => p.y), y = items(d, 'tickOffsets')[0]![1]!;
      return { top: Math.min(...ys), y };
    };
    for (const inverted of [false, true]) {
      const { top, y } = labelled(inverted);
      expect(y).toBeLessThan(top);
      expect(top - y).toBeLessThan(20);
    }
  });

  test('the widths between major ticks are between them, also when the helix does not start at 0', () => {
    const design = createDesign({
      helices: createHelices(1, 'square').map((helix) => ({ ...helix, minOffset: -16, maxOffset: 16 })), grid: 'square', strands: [],
    });
    const s = sceneOf(design, { displayMajorTickWidths: true }), d = newDrawing();
    drawHelices(d, s, new Set());
    const ticks = items(d, 'helixMajorTicks').map((line) => line[0]!), widths = items(d, 'tickWidths').map((letter) => letter[0]!);
    expect(ticks).toHaveLength(5); // at -16, -8, 0, 8 and 16
    expect(widths).toHaveLength(4);
    widths.forEach((x, i) => {
      expect(x).toBeGreaterThan(ticks[i]!);
      expect(x).toBeLessThan(ticks[i + 1]!);
    });
  });

  test('crossovers on one helix in one direction have layers of their own', () => {
    const same = designOf(2, drawStrand(0, 0).to(5).cross(0, 8).to(12).cross(1).to(8).build());
    const d = newDrawing();
    drawStrands(d, sceneOf(same), same.strands);
    expect(items(d, 'sameHelixCrossovers')).toHaveLength(1);
    expect(items(d, 'crossovers')).toHaveLength(1);
    drawSelection(d, sceneOf(same), selectionOf(STRAND));
    expect(items(d, 'selectedSameHelixCrossovers')).toHaveLength(1);
    const styles = mainLayers({ strokeWidth: 9, crossoverOpacity: 0.2, crossoverOpacitySameHelix: 0.7, drawDomainLinesOverCrossovers: true });
    expect(styles.crossovers).toMatchObject({ width: 9, opacity: 0.2 });
    expect(styles.sameHelixCrossovers).toMatchObject({ width: 9, opacity: 0.7 });
    expect(styles.selectedSameHelixCrossovers).toMatchObject({ width: 10, opacity: 0.7 });
    expect(Object.keys(styles)).toEqual(Object.keys(MAIN_LAYERS));
  });

  test('the setting puts the domain lines over the crossovers, loopouts and extensions, or under them', () => {
    const settings = { strokeWidth: 9, crossoverOpacity: 0.2, crossoverOpacitySameHelix: 0.7, drawDomainLinesOverCrossovers: true };
    const order = (layers: Record<string, unknown>, layer: string) => Object.keys(layers).indexOf(layer);
    const over = mainLayers(settings), under = mainLayers({ ...settings, drawDomainLinesOverCrossovers: false });
    // under them, the lines come first, which is what the layers say
    const pairs = [['domains', 'extensions', 'loopouts', 'sameHelixCrossovers'], ['selectedLines', 'selectedExtensions', 'selectedCurves', 'selectedSameHelixCrossovers']] as const;
    for (const [lines, ...others] of pairs) {
      for (const other of others) {
        expect(order(under, lines)).toBeLessThan(order(under, other));
        expect(order(over, lines)).toBeGreaterThan(order(over, other));
      }
    }
    // and nothing else moves, or changes
    expect(Object.keys(over).toSorted()).toEqual(Object.keys(under).toSorted());
    expect(Object.keys(over).filter((l) => l !== 'domains' && l !== 'selectedLines'))
      .toEqual(Object.keys(under).filter((l) => l !== 'domains' && l !== 'selectedLines'));
    expect(over).toMatchObject(under);
    // the ends of strands stay over the lines, so that a click can still reach them
    expect(order(over, 'domains')).toBeLessThan(order(over, 'ends5p'));
    expect(order(over, 'selectedLines')).toBeLessThan(order(over, 'selectedEnds5p'));
  });

  test('without showHelices, nothing of the helices is drawn, whatever else is shown', () => {
    const d = newDrawing();
    drawHelices(d, sceneOf(design, { showHelices: false, showHelixCircles: true, displayMajorTickOffsets: true, displayMajorTickWidths: true }), new Set([1]));
    for (const layer of ['helixLines', 'helixMajorTicks', 'helixCircles', 'helixCircleRims', 'helixIdxs', 'tickOffsets', 'tickWidths'] as const) expect(items(d, layer), layer).toEqual([]);
  });

  test('without showHelixCircles, no circles are drawn', () => {
    const d = newDrawing();
    drawHelices(d, sceneOf(design, { showHelixCircles: false }), new Set([1]));
    expect(items(d, 'helixCircles')).toEqual([]);
    expect(items(d, 'helixCircleRims')).toEqual([]);
  });
});

describe('text', () => {
  test('with showDna, each base of a strand with a sequence gets its letter', () => {
    const seq = 'ACGTACGTTGCATGCA', design = designOf(2, hairpin().sequence(seq).build()), s = sceneOf(design, { showDna: true });
    const d = newDrawing();
    drawDna(d, s, design.strands);
    expect(lettersOf(d, 'dna')).toHaveLength(16);
    // the letter over each base: helix 0 from 0 to 7, then helix 1 from 7 back to 0
    const at = new Map(items(d, 'dna').map((g) => {
      const helix = Math.abs(g[1]! - center(s, 0, 0, true)[1]) < Math.abs(g[1]! - center(s, 1, 0, false)[1]) ? 0 : 1;
      const offset = [...Array(8).keys()].reduce((a, b) => Math.abs(center(s, helix, b, true)[0] - g[0]!) < Math.abs(center(s, helix, a, true)[0] - g[0]!) ? b : a);
      return [`${helix} ${offset}`, String.fromCharCode(g[4]!)];
    }));
    expect(at.size).toBe(16);
    for (let i = 0; i < 8; i++) {
      expect(at.get(`0 ${i}`)).toBe(seq[i]);
      expect(at.get(`1 ${7 - i}`)).toBe(seq[8 + i]);
    }
    const off = newDrawing();
    drawDna(off, sceneOf(design, { showDna: false }), design.strands);
    expect(lettersOf(off, 'dna')).toBe('');
  });

  test('a strand name is drawn only with showStrandNames, and moves up a row for the DNA', () => {
    const design = designOf(1, drawStrand(0, 0).to(8).name('abc').label('lbl').build());
    const off = newDrawing();
    drawNames(off, sceneOf(design), design.strands);
    expect(lettersOf(off, 'names')).toBe('');
    const plain = newDrawing(), withDna = newDrawing();
    drawNames(plain, sceneOf(design, { showStrandNames: true, showDna: false }), design.strands);
    drawNames(withDna, sceneOf(design, { showStrandNames: true, showDna: true }), design.strands);
    expect(lettersOf(plain, 'names')).toBe('abc');
    const base = sceneOf(design).places.get(0)!.sizes.base;
    expect(items(withDna, 'names')[0]![1]! - items(plain, 'names')[0]![1]!).toBeCloseTo(-base, 6);
  });

  test('a strand label is drawn only with showStrandLabels, a row above a shown name', () => {
    const design = designOf(1, drawStrand(0, 0).to(8).name('abc').label('lbl').build());
    const labelOnly = newDrawing(), both = newDrawing();
    drawNames(labelOnly, sceneOf(design, { showStrandLabels: true }), design.strands);
    drawNames(both, sceneOf(design, { showStrandLabels: true, showStrandNames: true }), design.strands);
    expect(lettersOf(labelOnly, 'names')).toBe('lbl');
    expect(lettersOf(both, 'names')).toBe('abclbl');
    const base = sceneOf(design).places.get(0)!.sizes.base;
    expect(items(both, 'names')[3]![1]! - items(labelOnly, 'names')[0]![1]!).toBeCloseTo(-base, 6);
  });

  test('a domain name is drawn only with showDomainNames, below a reverse domain', () => {
    const design = designOf(1, drawStrand(0, 8).to(0).domainName('dn').build()), s = sceneOf(design, { showDomainNames: true });
    const off = newDrawing(), on = newDrawing();
    drawNames(off, sceneOf(design, { showStrandNames: true }), design.strands);
    drawNames(on, s, design.strands);
    expect(lettersOf(off, 'names')).toBe('');
    expect(lettersOf(on, 'names')).toBe('dn');
    expect(items(on, 'names')[0]![1]).toBeGreaterThan(center(s, 0, 0, false)[1]);
  });
});

describe('stars and the slice bar', () => {
  /** A forward strand of As, and a reverse one of Ts with a G at offset 3. */
  const pairs = (reverse: string) => designOf(1,
    drawStrand(0, 0).to(8).sequence('AAAAAAAA').build(), drawStrand(0, 8).to(0).sequence(reverse).build());

  test('a base that does not pair gets red stars, with showMismatches', () => {
    const design = pairs('TTTTGTTT'), s = sceneOf(design, { showMismatches: true }), d = newDrawing();
    drawMismatches(d, s);
    const colors = colorsOf(d, 'stars');
    expect(colors.length).toBeGreaterThan(0);
    expect(new Set(colors.map(String))).toEqual(new Set([String(RED)]));
    // the stars are at offset 3, a base above the forward one and a base below the reverse one
    const triangles = items(d, 'stars'), { base } = s.places.get(0)!.sizes;
    expect(triangles).toHaveLength(8);
    triangles.forEach((t, i) => {
      const corners = [0, 1, 2].map((k) => pointOf(t, k)), forward = i < 4 === triangles[0]![1]! < triangles[4]![1]!;
      const [x, y] = [0, 1].map((axis) => corners.reduce((sum, p) => sum + p[axis]!, 0) / 3) as [number, number], [cx, cy] = center(s, 0, 3, forward);
      expect(x).toBeCloseTo(cx, 3);
      expect(y).toBeCloseTo(cy + (forward ? -base : base), 3);
      for (const [px, py] of corners) expect(Math.hypot(px - x, py - y)).toBeCloseTo(0.65 * base, 3);
    });
    const off = newDrawing();
    drawMismatches(off, sceneOf(design, { showMismatches: false }));
    expect(items(off, 'stars')).toEqual([]);
  });

  test('bases that all pair get no stars', () => {
    const design = pairs('TTTTTTTT'), d = newDrawing();
    drawMismatches(d, sceneOf(design, { showMismatches: true }));
    expect(items(d, 'stars')).toEqual([]);
  });

  test('the slice bar is drawn only when shown, at its offset moved into the helices', () => {
    const design = designOf(2, hairpin().build()), base = sceneOf(design).places.get(0)!.sizes.base;
    const off = newDrawing();
    drawSliceBar(off, sceneOf(design), DEFAULT_GROUP_NAME);
    expect(items(off, 'sliceBar')).toEqual([]);
    const barAt = (offset: number | undefined) => {
      const d = newDrawing();
      drawSliceBar(d, sceneOf(design, { showSliceBar: true, sliceBarOffset: offset }), DEFAULT_GROUP_NAME);
      expect(items(d, 'sliceBar')).toHaveLength(1);
      return { x: items(d, 'sliceBar')[0]![0]!, text: lettersOf(d, 'sliceBarOffset') };
    };
    expect(barAt(5)).toEqual({ x: expect.closeTo(5.5 * base, 6), text: '5' });
    // the helices end at 20, so 19 is the largest offset
    expect(barAt(100)).toEqual({ x: expect.closeTo(19.5 * base, 6), text: '19' });
    expect(barAt(-4)).toEqual({ x: expect.closeTo(0.5 * base, 6), text: '0' });
    expect(barAt(undefined).text).toBe('0');
  });
});

describe('what is under the pointer', () => {
  const design = designOf(2, hairpin().build()), scene = sceneOf(design), blue = rgb(BLUE);
  const hovered = (part: Part) => { const d = newDrawing(); drawHovered(d, scene, part); return d; };

  test('a strand glows in its own color: its domains, crossover, and the edges of its ends', () => {
    const d = hovered(STRAND);
    expect(colorsOf(d, 'glowLines')).toEqual([blue, blue]);
    // 4 sides of the square and 3 of the triangle
    expect(colorsOf(d, 'glowEdges')).toEqual(Array(7).fill(blue));
    expect(colorsOf(d, 'glowCrossovers')).toEqual([blue]);
    // nothing sharp is drawn over it
    for (const layer of ['selectedLines', 'hoveredEnds5p', 'hoveredEnds3p'] as const) expect(items(d, layer)).toEqual([]);
  });

  test('of a domain, only it glows', () => {
    const d = hovered({ kind: 'domain', helix: 1, forward: false, offset: 7 });
    expect(items(d, 'glowLines')).toHaveLength(1);
    expect(items(d, 'glowCrossovers')).toEqual([]);
  });

  test('an end inside the strand, which is not drawn otherwise, appears with a black outline', () => {
    const d = hovered({ kind: 'domainEnd3p', helix: 0, forward: true, offset: 7 });
    expect(colorsOf(d, 'hoveredEnds3p')).toEqual([blue]);
    expect(items(d, 'hoveredEndRims3p')).toHaveLength(1);
    expect(items(d, 'glowEdges')).toHaveLength(3);
  });

  test('an end that is selected, alone or with its strand, stays pink', () => {
    const end: Part = { kind: 'strandEnd5p', helix: 0, forward: true, offset: 0 };
    for (const selected of [end, STRAND]) {
      const d = newDrawing();
      drawHovered(d, scene, end, selectionOf(selected));
      expect(colorsOf(d, 'hoveredEnds5p')).toEqual([HOT_PINK]);
      expect(colorsOf(d, 'glowEdges')).toEqual(Array(4).fill(HOT_PINK));
    }
  });

  test('selected parts glow in pink, or in their own color if that is kept', () => {
    const d = newDrawing();
    drawSelection(d, scene, selectionOf(STRAND));
    expect([...colorsOf(d, 'glowLines'), ...colorsOf(d, 'glowEdges')]).toEqual(Array(9).fill(HOT_PINK));
    const kept = newDrawing();
    drawSelection(kept, sceneOf(design, { retainStrandColorOnSelection: true }), selectionOf(STRAND));
    expect([...colorsOf(kept, 'glowLines'), ...colorsOf(kept, 'glowEdges')]).toEqual(Array(9).fill(blue));
  });

  test('nothing is drawn for a part that is no longer there', () => {
    const d = hovered({ kind: 'domain', helix: 1, forward: true, offset: 3 });
    expect(items(d, 'glowLines')).toEqual([]);
  });
});
