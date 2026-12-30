// Select modes, and selecting strands, parts of strands, and helices.

import { describe, expect, test } from 'vitest';
import type { Action } from '../src/actions.ts';
import { appReducer } from '../src/reducers/appReducer.ts';
import type { SelectHow, StrandTrait } from '../src/reducers/selection.ts';
import { INITIAL_STATE, type AppState } from '../src/state/appState.ts';
import { writeCopiedStrands } from '../src/state/copiedStrands.ts';
import { createDesign, createGroup, createHelices } from '../src/state/createDesign.ts';
import type {
  Design, Modification3Prime, Modification5Prime, ModificationInternal, VendorFields,
} from '../src/state/design.ts';
import { DEFAULT_SELECT_MODES, type Part, type PartKind, type SelectMode } from '../src/state/parts.ts';
import type { Address } from '../src/state/queries.ts';
import { drawStrand } from './drawStrand.ts';

type Drawing = ReturnType<typeof drawStrand>;

const designOf = (numHelices: number, ...drawings: Drawing[]): Design => createDesign({
  helices: createHelices(numHelices, 'square').map((helix) => ({ ...helix, maxOffset: 40 })), grid: 'square',
  strands: drawings.map((drawing) => drawing.build()),
});

const stateWith = (design: Design, ...modes: SelectMode[]): AppState =>
  ({ ...INITIAL_STATE, design, selectModes: modes.length > 0 ? new Set(modes) : DEFAULT_SELECT_MODES });

const run = (state: AppState, ...actions: Action[]): AppState => actions.reduce(appReducer, state);
const select = (state: AppState, how: SelectHow, ...parts: Part[]): AppState => run(state, { type: 'select', parts, how });
const selectHelices = (state: AppState, how: SelectHow, ...helices: number[]): AppState =>
  run(state, { type: 'selectHelices', helices, how });

const forward = (helix: number, offset: number): Address => ({ helix, offset, forward: true });
const reverse = (helix: number, offset: number): Address => ({ helix, offset, forward: false });
const parts = (kind: PartKind, ...addresses: Address[]): Part[] => addresses.map((address) => ({ kind, ...address }));
const strandAt = (address: Address): Part => ({ kind: 'strand', ...address });

const expectSelected = (state: AppState, ...expected: Part[]): void =>
  expect(new Set(state.selection.values())).toEqual(new Set(expected));

/** Two helices, each with a forward and a reverse strand. */
const twoHelices = designOf(2,
  drawStrand(0, 0).to(16), drawStrand(0, 16).to(0), drawStrand(1, 0).to(16), drawStrand(1, 16).to(0));

describe('select modes', () => {
  test.for<{ on: SelectMode[]; toggled: SelectMode; expected: SelectMode[] }>([
    { on: ['strandEnd3p', 'domainEnd5p'], toggled: 'strandEnd3p', expected: ['domainEnd5p'] },
    { on: ['strandEnd3p', 'domainEnd5p'], toggled: 'domainEnd3p', expected: ['strandEnd3p', 'domainEnd5p', 'domainEnd3p'] },
    { on: ['strandEnd3p', 'domainEnd5p'], toggled: 'strand', expected: ['strand'] },
    { on: ['strandEnd3p', 'domainEnd5p', 'scaffold'], toggled: 'crossover', expected: ['crossover', 'scaffold'] },
    { on: ['strandEnd3p', 'domainEnd5p', 'scaffold'], toggled: 'loopout', expected: ['loopout', 'scaffold'] },
    { on: ['crossover', 'loopout', 'scaffold'], toggled: 'strandEnd3p', expected: ['strandEnd3p', 'scaffold'] },
  ])('toggling $toggled when $on are on', ({ on, toggled, expected }) => {
    expect(run(stateWith(twoHelices, ...on), { type: 'toggleSelectMode', mode: toggled }).selectModes)
      .toEqual(new Set(expected));
  });

  const groups: SelectMode[][] = [
    ['strand'], ['domain'], ['strandEnd5p', 'strandEnd3p', 'domainEnd5p', 'domainEnd3p'], ['crossover', 'loopout'],
    ['extension'], ['insertion', 'deletion'], ['modification'],
  ];
  test.for(groups.flat())('turning on %s turns off the modes that do not go with it', (mode) => {
    const group = groups.find((modes) => modes.includes(mode))!;
    for (const other of groups.flat().filter((other) => other !== mode)) {
      const expected = new Set([mode, ...(group.includes(other) ? [other] : []), 'scaffold', 'staple']);
      const before = stateWith(twoHelices, other, 'scaffold', 'staple');
      expect(run(before, { type: 'toggleSelectMode', mode }).selectModes).toEqual(expected);
      expect(run(before, { type: 'addSelectModes', modes: [mode] }).selectModes).toEqual(expected);
    }
  });

  test('toggling scaffold or staple does not change other modes', () => {
    const withoutScaffold = run(stateWith(twoHelices), { type: 'toggleSelectMode', mode: 'scaffold' });
    expect(withoutScaffold.selectModes).toEqual(new Set(['strand', 'staple']));
    expect(run(withoutScaffold, { type: 'toggleSelectMode', mode: 'scaffold' }).selectModes).toEqual(DEFAULT_SELECT_MODES);
  });

  test('adding modes keeps those that are on already', () => {
    const state = stateWith(twoHelices, 'strandEnd5p', 'staple');
    expect(run(state, { type: 'addSelectModes', modes: ['strandEnd5p', 'strandEnd3p', 'scaffold'] }).selectModes)
      .toEqual(new Set(['strandEnd5p', 'strandEnd3p', 'scaffold', 'staple']));
  });

  test.for<Action>([
    { type: 'toggleSelectMode', mode: 'strandEnd3p' },
    { type: 'toggleSelectMode', mode: 'crossover' },
    { type: 'addSelectModes', modes: ['domainEnd3p'] },
  ])('$type unselects all parts, but no helices', (action) => {
    const ends = select(stateWith(twoHelices, 'strandEnd3p'), 'only', ...parts('strandEnd3p', forward(0, 15)));
    const after = run(selectHelices(ends, 'only', 1), action);
    expectSelected(after);
    expect(after.selectedHelices).toEqual(new Set([1]));
  });
});

describe('selecting ends', () => {
  const state = stateWith(twoHelices, 'strandEnd5p', 'strandEnd3p', 'domainEnd5p', 'domainEnd3p', 'scaffold', 'staple');
  const [first3p, second3p] = parts('strandEnd3p', forward(0, 15), reverse(0, 0)) as [Part, Part];
  const [first5p, last5p] = parts('strandEnd5p', forward(0, 0), reverse(1, 15)) as [Part, Part];
  const two = select(state, 'only', first3p, last5p);

  test('one after another', () => {
    const one = select(state, 'add', first3p);
    expectSelected(one, first3p);
    expectSelected(select(one, 'add', last5p), first3p, last5p);
  });

  test('toggling a selected end unselects it', () => expectSelected(select(two, 'toggle', first3p), last5p));
  test('only one end', () => expectSelected(select(two, 'only', second3p), second3p));
  test('clearing the selection', () => expectSelected(run(two, { type: 'clearSelection' })));

  test('several ends, with and without keeping the end that was selected', () => {
    const one = select(state, 'only', first5p);
    expectSelected(select(one, 'add', first3p, second3p, last5p), first5p, first3p, second3p, last5p);
    expectSelected(select(one, 'only', first3p, second3p, last5p), first3p, second3p, last5p);
  });

  test('toggling several unselects those that were selected and selects the others', () => {
    expectSelected(select(two, 'toggle', first3p, second3p), last5p, second3p);
  });

  test.for<[string, Part]>([
    ['of a kind that the modes do not allow', strandAt(forward(0, 0))],
    ['that is not at the end of the strand', { kind: 'strandEnd5p', ...forward(0, 1) }],
    ['of a strand that ends there, but is not joined to another domain', { kind: 'domainEnd3p', ...forward(0, 15) }],
    ['where there is no strand', { kind: 'strandEnd5p', ...forward(0, 20) }],
    ['on a helix that does not exist', { kind: 'strandEnd5p', ...forward(7, 0) }],
  ])('nothing happens for a part %s', ([, part]) => {
    for (const how of ['only', 'add', 'toggle'] as const) expect(select(two, how, part)).toBe(two);
  });
});

const common = { connectorLength: 4, unknownFields: {} };
const mod5p = (vendorCode: string, displayText = 'B'): Modification5Prime =>
  ({ ...common, location: "5'", displayText, vendorCode });
const mod3p = (vendorCode: string, displayText = 'B'): Modification3Prime =>
  ({ ...common, location: "3'", displayText, vendorCode });
const modInt = (vendorCode: string, displayText = 'B'): ModificationInternal =>
  ({ ...common, location: 'internal', displayText, vendorCode });

describe('select all', () => {
  // The first strand has bases 0-2 on the extension, 3-13 on helix 0, 14-23 on helix 1, 24-27 on the loopout,
  // 28-37 on helix 2, and 38-39 on the other extension.
  const everyKind = designOf(3,
    drawStrand(0, 0).extension(3).to(10).deletions(2).insertions({ offset: 5, length: 2 })
      .cross(1).to(0).loopout(2, 4).to(10).extension(2)
      .modification5p(mod5p('/5/')).modification3p(mod3p('/3/'))
      .modificationInt(modInt('/i/'), 1).modificationInt(modInt('/i/'), 5)
      .modificationInt(modInt('/i/'), 14).modificationInt(modInt('/i/'), 25),
    drawStrand(0, 20).to(30).cross(1).to(20).circular(),
    drawStrand(2, 20).to(30));

  test.for<[SelectMode, Part[]]>([
    ['strand', parts('strand', forward(0, 0), forward(0, 20), forward(2, 20))],
    ['domain', parts('domain',
      forward(0, 0), reverse(1, 9), forward(2, 0), forward(0, 20), reverse(1, 29), forward(2, 20))],
    // the first strand ends at the free ends of its extensions, so it also has domain ends next to them
    ['strandEnd5p', parts('strandEnd5p', forward(0, 0), forward(2, 20))],
    ['strandEnd3p', parts('strandEnd3p', forward(2, 9), forward(2, 29))],
    ['domainEnd5p', parts('domainEnd5p', forward(0, 0), reverse(1, 9), forward(2, 0), forward(0, 20), reverse(1, 29))],
    ['domainEnd3p', parts('domainEnd3p', forward(0, 9), reverse(1, 0), forward(2, 9), forward(0, 29), reverse(1, 20))],
    ['crossover', parts('crossover', forward(0, 9), forward(0, 29), reverse(1, 20))],
    ['loopout', parts('loopout', reverse(1, 0))],
    ['extension', [...parts('extension5p', forward(0, 0)), ...parts('extension3p', forward(2, 9))]],
    ['insertion', parts('insertion', forward(0, 5))],
    ['deletion', parts('deletion', forward(0, 2))],
    // not those on the extension and the loopout
    ['modification', [
      ...parts('modification5p', forward(0, 0)), ...parts('modification3p', forward(2, 9)),
      { kind: 'modificationInt', ...forward(0, 0), baseIdx: 5 }, { kind: 'modificationInt', ...forward(0, 0), baseIdx: 14 },
    ]],
  ])('in mode %s', ([mode, expected]) => {
    const state = stateWith(everyKind, mode);
    expectSelected(run(state, { type: 'selectAll' }), ...expected);
    // each part can also be selected on its own
    for (const part of expected) expectSelected(select(state, 'only', part), part);
  });

  test('in two modes', () => {
    expectSelected(run(stateWith(everyKind, 'crossover', 'loopout'), { type: 'selectAll' }),
      ...parts('crossover', forward(0, 9), forward(0, 29), reverse(1, 20)), ...parts('loopout', reverse(1, 0)));
  });

  const inTwoGroups = (...drawings: Drawing[]): Design => createDesign({
    groups: new Map([
      ['default_group', createGroup({ grid: 'square', helicesViewOrder: [0] })],
      ['Group 2', createGroup({ grid: 'square', helicesViewOrder: [1] })],
    ]),
    helices: ['default_group', 'Group 2'].map((group, idx) =>
      ({ idx, group, maxOffset: 100, gridPosition: { h: 0, v: 0 } })),
    strands: drawings.map((drawing) => drawing.build()),
  });
  const separate = [drawStrand(0, 0).to(9), drawStrand(1, 0).to(9)];
  const inBoth = drawStrand(0, 10).to(19).cross(1).to(10);

  test.for<[string, Drawing[]]>([
    ['each strand is in one group', separate],
    ['one strand is in both groups', [...separate, inBoth]],
  ])('in one group, if %s', ([, drawings]) => {
    const state = stateWith(inTwoGroups(...drawings));
    const first = run(state, { type: 'selectAll', group: 'default_group' });
    expectSelected(first, strandAt(forward(0, 0)));
    // this keeps what was selected
    expectSelected(run(first, { type: 'selectAll', group: 'Group 2' }), strandAt(forward(0, 0)), strandAt(forward(1, 0)));
    expect(run(state, { type: 'selectAll', group: 'no such group' })).toBe(state);
  });

  test('in one group leaves out the parts of a strand that is in both', () => {
    expectSelected(run(stateWith(inTwoGroups(...separate, inBoth), 'domain'), { type: 'selectAll', group: 'default_group' }),
      ...parts('domain', forward(0, 0)));
  });
});

describe('scaffold and staple modes', () => {
  const staple = drawStrand(1, 0).to(10);
  const origami = designOf(2, drawStrand(0, 0).to(10).scaffold(), staple);
  const [ofScaffold, ofStaple] = [forward(0, 0), forward(1, 0)];

  test.for<{ on: SelectMode[]; allowed: Address[] }>([
    { on: ['scaffold', 'staple'], allowed: [ofScaffold, ofStaple] },
    { on: ['scaffold'], allowed: [ofScaffold] },
    { on: ['staple'], allowed: [ofStaple] },
    { on: [], allowed: [] },
  ])('in an origami with $on on', ({ on, allowed }) => {
    for (const mode of ['strand', 'domain', 'strandEnd5p'] as const) {
      const state = stateWith(origami, mode, ...on);
      expectSelected(run(state, { type: 'selectAll' }), ...parts(mode, ...allowed));
      expectSelected(select(state, 'only', ...parts(mode, ofScaffold, ofStaple)), ...parts(mode, ...allowed));
    }
  });

  test('do not matter without a scaffold', () => {
    const state = stateWith(designOf(2, staple), 'strand');
    expectSelected(run(state, { type: 'selectAll' }), strandAt(ofStaple));
    expectSelected(select(state, 'only', strandAt(ofStaple)), strandAt(ofStaple));
  });
});

describe('selecting similar strands', () => {
  /** Selects the strands with these indexes, then the similar ones, and returns the indexes of all selected strands. */
  function similar(drawings: Drawing[], selected: number[], traits: StrandTrait[], excludeScaffolds = false): number[] {
    const design = designOf(2 * drawings.length, ...drawings);
    const strands = design.strands.map(({ substrands: [first] }) =>
      first?.type === 'domain' ? strandAt(forward(first.helix, first.start)) : expect.unreachable());
    const before = select(stateWith(design), 'only', ...selected.map((i) => strands[i]!));
    const after = run(before, { type: 'selectSimilarStrands', traits, excludeScaffolds });
    const isSelected = new Set([...after.selection.values()].map(({ helix, offset }) => `${helix} ${offset}`));
    return strands.flatMap(({ helix, offset }, i) => isSelected.has(`${helix} ${offset}`) ? [i] : []);
  }

  type Change = (strand: Drawing) => Drawing;
  /** Strands of the same shape, each on two helices of its own. */
  const draw = (...changes: Change[]): Drawing[] =>
    changes.map((change, i) => change(drawStrand(2 * i, 0).to(8).cross(2 * i + 1).to(0)));
  const plain: Change = (strand) => strand;
  const vendor = (purification: string, plate = 'P1'): VendorFields =>
    ({ scale: '25nm', purification, plate, well: 'A1', unknownFields: {} });

  test.for<{ trait: StrandTrait; selected: Change; same: Change; different: Change }>([
    { trait: 'name', selected: (s) => s.name('a'), same: (s) => s.name('a'), different: (s) => s.name('b') },
    { trait: 'label', selected: (s) => s.label('a'), same: (s) => s.label('a'), different: (s) => s.label('b') },
    { trait: 'color', selected: (s) => s.color('#ff0000'), same: (s) => s.color('#ff0000'), different: (s) => s.color('#0000ff') },
    // only the codes of modifications matter
    {
      trait: 'modification5p', selected: (s) => s.modification5p(mod5p('/5Cy3/', 'Cy3')),
      same: (s) => s.modification5p(mod5p('/5Cy3/', 'other text')), different: (s) => s.modification5p(mod5p('/5Cy5/', 'Cy3')),
    },
    {
      trait: 'modification3p', selected: (s) => s.modification3p(mod3p('/3Cy3/', 'Cy3')),
      same: (s) => s.modification3p(mod3p('/3Cy3/', 'other text')), different: (s) => s.modification3p(mod3p('/3Cy5/', 'Cy3')),
    },
    // one in common is enough, on any base
    {
      trait: 'modificationsInt', selected: (s) => s.modificationInt(modInt('/iCy3/'), 2).modificationInt(modInt('/iCy5/'), 4),
      same: (s) => s.modificationInt(modInt('/iBio/'), 2).modificationInt(modInt('/iCy5/'), 9),
      different: (s) => s.modificationInt(modInt('/iBio/'), 2),
    },
    {
      trait: 'dnaSequence', selected: (s) => s.sequence('ACGTACGTACGTACGT'), same: (s) => s.sequence('ACGTACGTACGTACGT'),
      different: (s) => s.sequence('ACGTACGTACGTACGA'),
    },
    {
      trait: 'vendorFields', selected: (s) => s.vendorFields(vendor('STD')), same: (s) => s.vendorFields(vendor('STD')),
      different: (s) => s.vendorFields(vendor('STD', 'P2')),
    },
    { trait: 'circular', selected: (s) => s.circular(), same: (s) => s.circular(), different: plain },
  ])('by $trait', ({ trait, selected, same, different }) => {
    expect(similar(draw(selected, same, different, plain), [0], [trait])).toEqual([0, 1]);
  });

  test.for<{ trait: StrandTrait; other: Change }>([
    { trait: 'name', other: (s) => s.name('a') },
    { trait: 'label', other: (s) => s.label('a') },
    { trait: 'modification5p', other: (s) => s.modification5p(mod5p('/5Cy3/')) },
    { trait: 'modification3p', other: (s) => s.modification3p(mod3p('/3Cy3/')) },
    { trait: 'dnaSequence', other: (s) => s.sequence('ACGTACGTACGTACGT') },
    { trait: 'vendorFields', other: (s) => s.vendorFields(vendor('STD')) },
  ])('strands without $trait have that in common', ({ trait, other }) => {
    expect(similar(draw(plain, plain, other), [0], [trait])).toEqual([0, 1]);
  });

  test('strands without internal modifications have none in common', () => {
    expect(similar(draw(plain, plain), [0], ['modificationsInt'])).toEqual([0]);
  });

  test('by helices, where one in common is enough', () => {
    const drawings = [
      drawStrand(0, 0).to(8).cross(1).to(0), drawStrand(1, 10).to(18).cross(2).to(10), drawStrand(2, 20).to(28),
    ];
    expect(similar(drawings, [0], ['helices'])).toEqual([0, 1]);
  });

  const [a, b]: Change[] = [(s) => s.name('a'), (s) => s.name('b')];
  const red = (change: Change): Change => (s) => change(s).color('#ff0000');
  const blue = (change: Change): Change => (s) => change(s).color('#0000ff');

  test('by two traits, both must be the same', () => {
    expect(similar(draw(red(a!), red(a!), red(b!), blue(a!)), [0], ['name', 'color'])).toEqual([0, 1]);
  });

  test('each trait can be the same as in another selected strand', () => {
    const green: Change = (s) => s.name('a').color('#00ff00');
    expect(similar(draw(red(a!), blue(b!), red(b!), blue(a!), green), [0, 1], ['name', 'color'])).toEqual([0, 1, 2, 3]);
  });

  test('can leave out scaffolds, except those that are selected already', () => {
    const drawings = draw((s) => a!(s).scaffold(), a!, (s) => a!(s).scaffold());
    expect(similar(drawings, [0], ['name'])).toEqual([0, 1, 2]);
    expect(similar(drawings, [0], ['name'], true)).toEqual([0, 1]);
  });

  test('finds nothing if no strand is selected', () => {
    expect(similar(draw(plain, plain), [], ['name', 'color'])).toEqual([]);
  });
});

describe('after an edit', () => {
  // the strand on helix 2 is never moved
  const design = designOf(3, drawStrand(0, 0).to(8), drawStrand(0, 10).to(18), drawStrand(2, 0).to(8));
  const [first, second, third] = [forward(0, 0), forward(0, 10), forward(2, 0)];
  const all = select(stateWith(design), 'only', strandAt(first), strandAt(second), strandAt(third));
  const move = (strands: Address[], to: Address): Action =>
    ({ type: 'moveStrands', strands, from: first, to, extendHelices: false });

  test('one moved strand is not selected', () => {
    const after = run(select(all, 'only', strandAt(first)), move([first], forward(1, 5)));
    expect(after.design!.strands[0]).toEqual(drawStrand(1, 5).to(13).build());
    expectSelected(after);
  });

  test('several moved strands are selected, and nothing else', () => {
    expectSelected(run(all, move([first, second], forward(1, 5))), strandAt(forward(1, 5)), strandAt(forward(1, 15)));
    // these go from the forward to the reverse direction, so that their 5' ends are on the right
    expectSelected(run(all, move([first, second], reverse(1, 5))), strandAt(reverse(1, 12)), strandAt(reverse(1, 22)));
  });

  test('strands that cannot be moved stay selected', () => {
    expect(run(all, move([first, second], forward(2, 0)))).toBe(all);
  });

  const paste = (...strands: number[]): Action => ({
    type: 'pasteStrands', text: writeCopiedStrands(design, strands.map((i) => design.strands[i]!))!,
    to: forward(1, 0), keepColor: true, extendHelices: false,
  });

  test('pasted strands are selected, and nothing else', () => {
    expectSelected(run(all, paste(0)), strandAt(forward(1, 0)));
    expectSelected(run(all, paste(0, 1)), strandAt(forward(1, 0)), strandAt(forward(1, 10)));
  });

  test('new strands are not selected if the select modes do not allow it', () => {
    const domains = select(stateWith(design, 'domain'), 'only', ...parts('domain', first));
    expectSelected(run(domains, paste(0, 1)));
    expectSelected(run(domains, move([first, second], forward(1, 0))));
  });

  test('undo and redo unselect strands, but no helices', () => {
    const moved = selectHelices(run(all, move([first, second], forward(1, 5))), 'only', 0, 2);
    const undone = run(moved, { type: 'undo', times: 1 });
    expect(undone.design).toBe(design);
    expectSelected(undone);
    const redone = run(select(undone, 'only', strandAt(third)), { type: 'redo', times: 1 });
    expectSelected(redone);
    for (const { selectedHelices } of [undone, redone]) expect(selectedHelices).toEqual(new Set([0, 2]));
  });

  test('loading a design unselects strands and keeps the select modes', () => {
    const domains = select(stateWith(design, 'domain'), 'only', ...parts('domain', first));
    const loaded = run(domains, { type: 'loadDesign', design });
    expectSelected(loaded);
    expect(loaded.selectModes).toEqual(new Set(['domain']));
  });
});

describe('selecting helices', () => {
  const state = stateWith(designOf(3,
    drawStrand(0, 0).to(16).cross(1).to(0).cross(2).to(16), drawStrand(0, 16).to(0).cross(1).to(16).cross(2).to(0)));
  const expectHelices = ({ selectedHelices }: AppState, ...expected: number[]): void =>
    expect(selectedHelices).toEqual(new Set(expected));

  test('one at a time', () => {
    const first = selectHelices(state, 'toggle', 0);
    expectHelices(first, 0);
    const both = selectHelices(first, 'toggle', 1);
    expectHelices(both, 0, 1);
    const second = selectHelices(both, 'toggle', 0);
    expectHelices(second, 1);
    expectHelices(selectHelices(second, 'add', 1), 1);
  });

  test('several at once', () => {
    const first = selectHelices(state, 'toggle', 0);
    expectHelices(first, 0);
    expectHelices(selectHelices(first, 'toggle', 0, 1, 2), 1, 2);
    expectHelices(selectHelices(first, 'only', 1, 2), 1, 2);
  });

  test('those that do not exist are left out', () => {
    expectHelices(selectHelices(state, 'add', 2, 3), 2);
    expect(selectHelices(state, 'add', 3)).toBe(state);
  });

  test('clearing the selection', () => {
    expectHelices(run(selectHelices(state, 'only', 1), { type: 'clearSelection' }));
  });

  const twoSelected = selectHelices(state, 'only', 0, 2);

  test('loading a design keeps helices selected if they still exist', () => {
    expectHelices(run(twoSelected, { type: 'loadDesign', design: state.design! }), 0, 2);
    const oneHelix = designOf(1, drawStrand(0, 0).to(16), drawStrand(0, 16).to(0));
    expectHelices(run(twoSelected, { type: 'loadDesign', design: oneHelix }), 0);
  });

  test('removing a helix unselects it, and undo does not select it again', () => {
    const removed = run(twoSelected, { type: 'removeHelix', helix: 2 });
    expectHelices(removed, 0);
    expectHelices(run(removed, { type: 'undo', times: 1 }), 0);
  });
});
