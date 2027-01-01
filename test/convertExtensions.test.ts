import { describe, expect, test } from 'vitest';
import { describeAction, type Action } from '../src/actions.ts';
import { appReducer } from '../src/reducers/appReducer.ts';
import { INITIAL_STATE, type AppState } from '../src/state/appState.ts';
import { checkDesign } from '../src/state/checkDesign.ts';
import { createDesign, createGroup, createHelices, type HelixFields } from '../src/state/createDesign.ts';
import {
  DEFAULT_GEOMETRY, DEFAULT_GROUP_NAME, ORIGIN, type Domain, type Geometry, type Grid, type HelixGroup, type Position3D, type Strand,
} from '../src/state/design.ts';
import { partsOf, type Part } from '../src/state/parts.ts';
import { helixPosition, strandDnaSequence } from '../src/state/queries.ts';
import { readDesign } from '../src/state/readDesign.ts';
import { writeDesign } from '../src/state/writeDesign.ts';
import { drawStrand } from './drawStrand.ts';

type Drawing = ReturnType<typeof drawStrand>;

const stateWith = (numHelices: number, ...drawings: Drawing[]): AppState => ({
  ...INITIAL_STATE,
  design: createDesign({ helices: createHelices(numHelices, 'square'), grid: 'square', strands: drawings.map((d) => d.build()) }),
});

/** The extensions of strand `i`, 5' first. */
const exts = (state: AppState, i: number): Part[] => partsOf(strand(state, i), 'extension').map(({ part }) => part);
const act = (state: AppState, action: Action): AppState => appReducer(state, action);
const convert = (state: AppState, ...extensions: Part[]): AppState => act(state, { type: 'convertExtensionsToDomains', extensions });

const strand = (state: AppState, i: number): Strand => state.design!.strands[i]!;
const domain = (state: AppState, i: number, j: number): Domain => strand(state, i).substrands[j] as Domain;
const place = (state: AppState, name: string): { position: Position3D; pitch: number } => {
  const { position, pitch } = state.design!.groups.get(name)!;
  return { position, pitch };
};
function expectPlace(state: AppState, name: string, [x, y, z]: number[], pitch: number): void {
  const actual = place(state, name);
  [actual.position.x, actual.position.y, actual.position.z, actual.pitch].forEach((v, i) => expect(v).toBeCloseTo([x, y, z, pitch][i]!, 5));
}
const fields = ({ type, helix, forward, start, end, dnaSequence, name, label, color }: Domain) =>
  ({ type, helix, forward, start, end, dnaSequence, name, label, color });

const rise = DEFAULT_GEOMETRY.risePerBasePair;
const [sin35, cos35] = [Math.sin(35 * Math.PI / 180), Math.cos(35 * Math.PI / 180)];

describe('one extension', () => {
  test.each([["5'", drawStrand(0, 0).extension(5).to(16), 0], ["3'", drawStrand(0, 0).to(16).extension(5), 1]] as const)(
    "a %s extension becomes a forward domain on a new helix in a new group", (_, drawing, j) => {
      const state = stateWith(2, drawing);
      const converted = convert(state, ...exts(state, 0));
      expect(fields(domain(converted, 0, j))).toEqual({
        type: 'domain', helix: 2, forward: true, start: 0, end: 5, dnaSequence: undefined, name: undefined, label: undefined, color: undefined,
      });
      expect(domain(converted, 0, 1 - j)).toBe(domain(state, 0, 1 - j));
      expect(converted.design!.helices.get(2)).toEqual({
        idx: 2, group: 'group_2', position: ORIGIN, roll: 0, minOffset: 0, maxOffset: 5, majorTickStart: 0,
        majorTickPeriodicDistances: [], unknownFields: {},
      });
      const { position, pitch, ...group } = converted.design!.groups.get('group_2')!;
      expect(group).toEqual({ grid: 'none', helicesViewOrder: [2], yaw: 0, roll: 0, geometry: undefined });
      expect(converted.design!.groups.get(DEFAULT_GROUP_NAME)).toBe(state.design!.groups.get(DEFAULT_GROUP_NAME));
      checkDesign(converted.design!);
    });

  test('the new idx is one more than the largest, and the group name gets _1, _2... if taken', () => {
    const groups = new Map<string, HelixGroup>([
      [DEFAULT_GROUP_NAME, createGroup({ grid: 'square', helicesViewOrder: [0, 3] })],
      ['group_4', createGroup({})], ['group_4_1', createGroup({})],
    ]);
    const helices: HelixFields[] = [{ idx: 0, gridPosition: { h: 0, v: 0 } }, { idx: 3, gridPosition: { h: 0, v: 1 } }];
    const state = { ...INITIAL_STATE, design: createDesign({ helices, groups, strands: [drawStrand(3, 0).to(8).extension(3).build()] }) };
    const converted = convert(state, ...exts(state, 0));
    expect(domain(converted, 0, 1).helix).toBe(4);
    expect(converted.design!.helices.get(4)!.group).toBe('group_4_2');
    expect([...converted.design!.groups.keys()]).toEqual([DEFAULT_GROUP_NAME, 'group_4', 'group_4_1', 'group_4_2']);
  });

  test('DNA, name, label and color are kept', () => {
    const state = stateWith(1, drawStrand(0, 0).extension(3).domainName('e').domainLabel('l').domainColor('#ff0000').to(4).sequence('ACGTTTG'));
    const converted = convert(state, ...exts(state, 0));
    expect(fields(domain(converted, 0, 0))).toMatchObject({ dnaSequence: 'ACG', name: 'e', label: 'l', color: '#ff0000' });
    expect(strandDnaSequence(strand(converted, 0))).toBe('ACGTTTG');
  });
});

describe('two extensions', () => {
  test('become a forward and a reverse domain that bind, on a helix as long as the longer one', () => {
    const state = stateWith(2, drawStrand(0, 0).to(8).extension(5).sequence('AAAAAAAACCCCC'), drawStrand(1, 8).extension(7).to(0).sequence('GGGGGGGTTTTTTTT'));
    const converted = convert(state, ...exts(state, 0), ...exts(state, 1));
    expect(fields(domain(converted, 0, 1))).toMatchObject({ helix: 2, forward: true, start: 0, end: 5, dnaSequence: 'CCCCC' });
    expect(fields(domain(converted, 1, 0))).toMatchObject({ helix: 2, forward: false, start: 0, end: 7, dnaSequence: 'GGGGGGG' });
    expect(converted.design!.helices.get(2)!.maxOffset).toBe(7);
    // placed by the first one: a 3' extension on a forward domain
    expectPlace(converted, 'group_2', [0, 0, 7 * rise], -35);
    checkDesign(converted.design!);
  });

  test('the first given becomes the forward domain', () => {
    const state = stateWith(2, drawStrand(0, 0).to(8).extension(5), drawStrand(1, 8).extension(7).to(0));
    const converted = convert(state, ...exts(state, 1), ...exts(state, 0));
    expect([domain(converted, 1, 0).forward, domain(converted, 0, 1).forward]).toEqual([true, false]);
  });

  test('both on one strand', () => {
    const state = stateWith(1, drawStrand(0, 0).extension(4).to(16).extension(6));
    const converted = convert(state, ...exts(state, 0));
    expect(strand(converted, 0).substrands.map((ss) => ss.type)).toEqual(['domain', 'domain', 'domain']);
    expect(fields(domain(converted, 0, 0))).toMatchObject({ helix: 1, forward: true, start: 0, end: 4 });
    expect(fields(domain(converted, 0, 2))).toMatchObject({ helix: 1, forward: false, start: 0, end: 6 });
    expect(converted.design!.helices.get(1)!.maxOffset).toBe(6);
    checkDesign(converted.design!);
  });
});

describe('place of the new group, computed by hand', () => {
  test("5' and 3' extensions next to forward and reverse domains", () => {
    const state = stateWith(2,
      drawStrand(0, 0).extension(5).to(16), drawStrand(0, 16).to(32).extension(5),
      drawStrand(1, 16).to(0).extension(5), drawStrand(1, 32).extension(5).to(16));
    const length = 5 * rise;
    expectPlace(convert(state, ...exts(state, 0)), 'group_2', [0, -length * sin35, -length * cos35], 35);
    expectPlace(convert(state, ...exts(state, 1)), 'group_2', [0, 0, 31 * rise], -35);
    // reverse domains are 2 rises lower; helix 1 is 3 nm down
    expectPlace(convert(state, ...exts(state, 2)), 'group_2', [0, 3 + 2 * rise, 0], 145);
    expectPlace(convert(state, ...exts(state, 3)), 'group_2', [0, 3 + 2 * rise + length * sin35, 31 * rise + length * cos35], 215);
  });

  test("a source group with its own position, pitch and geometry, which is copied", () => {
    const geometry: Geometry = { ...DEFAULT_GEOMETRY, risePerBasePair: 0.5, helixRadius: 1.5 }; // 4 nm between helices
    const groups = new Map([['g', createGroup({ grid: 'square', helicesViewOrder: [0], position: { x: 1, y: 2, z: 3 }, pitch: 10, geometry })]]);
    const state = {
      ...INITIAL_STATE,
      design: createDesign({
        helices: [{ idx: 0, group: 'g', gridPosition: { h: 1, v: 2 } }], groups,
        strands: [drawStrand(0, 0).to(10).extension(5).build(), drawStrand(0, 10).extension(4).to(0).build()],
      }),
    };
    const forward = convert(state, ...exts(state, 0));
    // the source group turns by 10 degrees about its own origin, and then moves to (2, 3)
    const turned = (y: number, z: number) => [2 + y * Math.cos(Math.PI / 18) + z * Math.sin(Math.PI / 18), 3 + z * Math.cos(Math.PI / 18) - y * Math.sin(Math.PI / 18)] as const;
    expectPlace(forward, 'group_1', [5, ...turned(8, 9 * 0.5)], -25);
    expect(forward.design!.groups.get('group_1')!.geometry).toBe(geometry);
    const s = Math.SQRT1_2 * 2; // 4 bases of 0.5 nm at 225 degrees
    const [y, z] = turned(9, 9 * 0.5);
    expectPlace(convert(state, ...exts(state, 1)), 'group_1', [5, y + s, z + s], 225);
  });

  test('a hex grid', () => {
    const groups = new Map([[DEFAULT_GROUP_NAME, createGroup({ grid: 'hex', helicesViewOrder: [0] })]]);
    const state = { ...INITIAL_STATE, design: createDesign({ helices: [{ idx: 0, gridPosition: { h: 1, v: 0 } }], groups, strands: [drawStrand(0, 0).to(8).extension(5).build()] }) };
    expectPlace(convert(state, ...exts(state, 0)), 'group_1', [3 * Math.sin(Math.PI / 3), 1.5, 7 * rise], -35);
  });
});

test.each([
  ['square', { h: 2, v: -1 }, 10, [6, -3, 10 * rise]],
  ['hex', { h: 1, v: 0 }, 0, [3 * Math.sin(Math.PI / 3), 1.5, 0]],
  ['hex', { h: -1, v: 2 }, 0, [-3 * Math.sin(Math.PI / 3), 7.5, 0]],
  ['hex', { h: 2, v: 1 }, 0, [6 * Math.sin(Math.PI / 3), 3, 0]],
  ['honeycomb', { h: 1, v: 0 }, 0, [3 * Math.sin(Math.PI / 3), 1.5, 0]],
  ['honeycomb', { h: 0, v: 1 }, 0, [0, 6, 0]],
  ['honeycomb', { h: 1, v: 1 }, 0, [3 * Math.sin(Math.PI / 3), 4.5, 0]],
  ['honeycomb', { h: -2, v: -1 }, 0, [-6 * Math.sin(Math.PI / 3), -3, 0]],
] as const)('helixPosition on a %s grid at %o', (grid, gridPosition, minOffset, expected) => {
  const helix = { idx: 0, group: 'g', gridPosition, roll: 0, minOffset, maxOffset: 20, majorTickStart: 0, majorTickPeriodicDistances: [], unknownFields: {} };
  const { x, y, z } = helixPosition(helix, grid as Grid, DEFAULT_GEOMETRY);
  [x, y, z].forEach((v, i) => expect(v).toBeCloseTo(expected[i]!, 5));
  expect(helixPosition({ ...helix, position: { x: 1, y: 2, z: 3 } }, 'none', DEFAULT_GEOMETRY)).toEqual({ x: 1, y: 2, z: 3 });
});

describe('what is converted', () => {
  const state = stateWith(2, drawStrand(0, 0).extension(3).to(8).extension(4), drawStrand(1, 0).to(8).extension(5));

  test('nothing found, or more than two extensions, gives the same state', () => {
    const [a, b] = exts(state, 0);
    const missing: Part = { ...b!, offset: 5 };
    const domainPart = partsOf(strand(state, 1), 'domain')[0]!.part;
    expect(convert(state)).toBe(state);
    expect(convert(state, missing, domainPart)).toBe(state);
    expect(convert(state, a!, b!, ...exts(state, 1))).toBe(state);
  });

  test('an extension with no bases is not converted (found in review)', () => {
    const empty = stateWith(2, drawStrand(0, 0).to(8).extension(0), drawStrand(1, 0).to(8).extension(5));
    expect(convert(empty, ...exts(empty, 0))).toBe(empty);
    expect(convert(empty, ...exts(empty, 1), ...exts(empty, 0))).toBe(empty);
  });

  test('repeated parts are counted once, and other parts are left out', () => {
    const [a, b] = exts(state, 0);
    const domainPart = partsOf(strand(state, 1), 'domain')[0]!.part;
    const once = convert(state, a!, { ...a! }, domainPart);
    expect(once.design).toEqual(convert(state, a!).design);
    const twice = convert(state, a!, b!, a!, b!);
    expect(twice.design).toEqual(convert(state, a!, b!).design);
  });
});

test('descriptions in the Edit menu', () => {
  const part: Part = { kind: 'extension3p', helix: 0, forward: true, offset: 0 };
  const d = (n: number): string => describeAction({ type: 'convertExtensionsToDomains', extensions: Array(n).fill(part) });
  expect([d(1), d(2)]).toEqual(['convert extension to domain on new helix', 'convert extensions to bound domains on new helix']);
});

test('saving and loading give the same design', () => {
  const geometry: Geometry = { ...DEFAULT_GEOMETRY, risePerBasePair: 0.4 };
  const groups = new Map([[DEFAULT_GROUP_NAME, createGroup({ grid: 'square', helicesViewOrder: [0, 1], pitch: 20, geometry })]]);
  const strands = [drawStrand(0, 0).extension(3).domainName('e').domainColor('#00ff00').to(8).sequence('ACGTTTTTTTT').build(),
    drawStrand(1, 8).to(0).extension(6).domainLabel('l').build()];
  const state = { ...INITIAL_STATE, design: createDesign({ helices: createHelices(2, 'square'), groups, strands }) };
  const converted = convert(state, ...exts(state, 0), ...exts(state, 1));
  const loaded = readDesign(writeDesign(converted.design!));
  expect(loaded).toEqual(converted.design);
  expect(writeDesign(loaded)).toBe(writeDesign(converted.design!));
});

test('undo and redo', () => {
  const state = stateWith(1, drawStrand(0, 0).to(8).extension(5));
  const converted = convert(state, ...exts(state, 0));
  expect(converted.undoRedo.undo).toEqual([{ description: 'convert extension to domain on new helix', design: state.design }]);
  const undone = act(converted, { type: 'undo', times: 1 });
  expect(undone.design).toBe(state.design);
  expect(act(undone, { type: 'redo', times: 1 }).design).toBe(converted.design);
});
