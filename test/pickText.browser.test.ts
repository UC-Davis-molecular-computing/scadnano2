// Picking text in the main view, which needs the browser to measure it: strand names and modifications.

import { expect, test } from 'vitest';
import { mainPointer } from '../src/app/mouse.ts';
import { app } from '../src/app/store.svelte.ts';
import { placeHelices, type Point } from '../src/geometry/layout.ts';
import { INITIAL_STATE } from '../src/state/appState.ts';
import { createDesign, createHelices } from '../src/state/createDesign.ts';
import type { Design, Modification5Prime, Strand } from '../src/state/design.ts';
import { DEFAULT_SELECT_MODES } from '../src/state/parts.ts';
import { domainTexts, modificationsOf, modificationText, type MainScene } from '../src/view/drawMain.ts';
import { partsInBox, partsInRope, pick } from '../src/view/pick.ts';
import { textBox } from '../src/view/text.ts';
import { DEFAULT_VIEW_SETTINGS, type ViewSettings } from '../src/view/viewSettings.ts';
import { drawStrand } from './drawStrand.ts';

const designOf = (...strands: Strand[]): Design => createDesign({
  helices: createHelices(2, 'square').map((helix) => ({ ...helix, maxOffset: 30 })), grid: 'square', strands,
});
const sceneOf = (design: Design, settings: Partial<ViewSettings>): MainScene =>
  ({ design, places: placeHelices(design), settings: { ...DEFAULT_VIEW_SETTINGS, ...settings } });

const mod5 = (displayText: string): Modification5Prime =>
  ({ location: "5'", displayText, vendorCode: '/X/', connectorLength: 4, unknownFields: {} });

/** The box of the first name or label drawn for a strand. */
function nameBox(scene: MainScene, strand: Strand) {
  const t = domainTexts(scene, strand)[0]!;
  return textBox(t.str, ...t.at, t.style, { angle: t.angle, dy: t.dy });
}

const named = designOf(drawStrand(0, 0).to(10).name('a long strand name').build());
const namedScene = sceneOf(named, { showStrandNames: true, showModifications: false });

test("a click on a strand's name hits only the strand", () => {
  const box = nameBox(namedScene, named.strands[0]!);
  const hits = pick(namedScene, named.strands, [box.x, box.y], 0);
  expect(hits.map((hit) => hit.parts.map((p) => p.kind))).toEqual([['strand']]);
  // the name is not drawn, and can't be clicked, when the setting is off
  expect(pick(sceneOf(named, { showModifications: false }), named.strands, [box.x, box.y], 0)).toEqual([]);
});

test('a click on a name adds no insertion or deletion to the domain below it', () => {
  for (const mode of ['insertion', 'deletion'] as const) {
    app.state = { ...INITIAL_STATE, editModes: new Set([mode]) };
    app.dispatch({ type: 'loadDesign', design: named });
    const current = (): MainScene => ({ ...namedScene, design: app.state.design! });
    const box = nameBox(namedScene, named.strands[0]!), before = app.state, pointer = mainPointer(current, () => '');
    pointer.click!({ button: 0 } as PointerEvent, [box.x, box.y], 0);
    expect(app.state).toBe(before);
  }
});

test("a selection box that cuts through a strand's name does not select the strand, unless it touches with intersect", () => {
  const box = nameBox(namedScene, named.strands[0]!), strands = named.strands;
  const left = Math.min(box.x - box.halfWidth, 0) - 20, right = Math.max(box.x + box.halfWidth, 300) + 20;
  const cut = { left, right, top: box.y, bottom: 200 };
  expect(partsInBox(namedScene, strands, cut, DEFAULT_SELECT_MODES, false)).toEqual([]);
  expect(partsInBox(namedScene, strands, cut, DEFAULT_SELECT_MODES, true).map((p) => p.kind)).toEqual(['strand']);
  const whole = { ...cut, top: box.y - box.halfHeight - 1 };
  expect(partsInBox(namedScene, strands, whole, DEFAULT_SELECT_MODES, false).map((p) => p.kind)).toEqual(['strand']);
});

/** The middle of the text of the first modification of a strand, and the box of that text. */
function modificationBox(scene: MainScene, strand: Strand) {
  const m = modificationsOf(scene, strand)[0]!, { at, style, angle } = modificationText(m, scene.settings);
  return { at, box: textBox(m.modification.displayText, ...at, style, { angle }) };
}

test("a click on a modification's text hits the modification, then the strand", () => {
  const design = designOf(drawStrand(0, 0).to(10).modification5p(mod5('Biotin')).build()), scene = sceneOf(design, {});
  const { box } = modificationBox(scene, design.strands[0]!);
  const hits = pick(scene, design.strands, [box.x, box.y], 0);
  expect(hits[0]!.parts.map((p) => p.kind)).toEqual(['modification5p', 'strand']);
  expect(pick(sceneOf(design, { showModifications: false }), design.strands, [box.x, box.y], 0)).toEqual([]);
});

test('a modification with no display text is not hit along the vertical line through it', () => {
  const design = designOf(drawStrand(0, 0).to(10).modification5p(mod5('')).build()), scene = sceneOf(design, {});
  const { at } = modificationBox(scene, design.strands[0]!);
  // above the text, away from its connector, which is below it toward the base
  for (const dy of [-30, -60]) {
    const p: Point = [at[0], at[1] + dy];
    expect(pick(scene, design.strands, p, 0)).toEqual([]);
  }
});

test('a rope between the text of a modification and its connector, where nothing is drawn, does not touch it', () => {
  const design = designOf(drawStrand(0, 5).to(15).modification5p(mod5('long text')).build()), strand = design.strands[0]!;
  const scene = sceneOf(design, { showModifications: true, showModificationConnectors: true });
  const { zigzag } = modificationText(modificationsOf(scene, strand)[0]!, scene.settings), box = modificationBox(scene, strand).box;
  const touches = ([x, y]: Point) =>
    partsInRope(scene, design.strands, [[x - 1, y - 1], [x + 1, y - 1], [x, y + 1]], new Set(['modification']), true).length > 0;
  // halfway from the bottom left corner of the text to the start of the connector
  const start = zigzag[0]![0], corner: Point = [box.x - box.halfWidth, box.y + box.halfHeight];
  expect(touches([(start[0] + corner[0]) / 2, (start[1] + corner[1]) / 2])).toBe(false);
  expect(touches(start)).toBe(true);
  expect(touches([box.x, box.y])).toBe(true);
});
