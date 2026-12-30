import { describe, expect, test } from 'vitest';
import { createDesign, createGroup, createHelices } from '../src/state/createDesign.ts';
import { IllegalDesignError, ORIGIN, type Design, type Strand } from '../src/state/design.ts';
import { readDesign } from '../src/state/readDesign.ts';
import { FILE_VERSION, writeDesign } from '../src/state/writeDesign.ts';
import { drawStrand } from './drawStrand.ts';

const read = (json: object): Design => readDesign(JSON.stringify(json));
const written = (design: Design): any => JSON.parse(writeDesign(design));
const saveAndLoad = (design: Design): Design => readDesign(writeDesign(design));

const domain = { helix: 0, forward: true, start: 0, end: 8 };
const squareHelices = (count: number): object[] => Array.from({ length: count }, (_, v) => ({ grid_position: [0, v] }));

/** The strand after saving and loading a design that has only this strand. */
const saveAndLoadStrand = (strand: Strand): Strand =>
  saveAndLoad(createDesign({ helices: createHelices(4, 'square'), grid: 'square', strands: [strand] })).strands[0]!;

test('text that is not JSON is not a design', () => {
  expect(() => readDesign('not json')).toThrow(IllegalDesignError);
});

describe('strands', () => {
  test('colors of strands, domains, loopouts and extensions are kept', () => {
    const strand = drawStrand(0, 0)
      .extension(5).domainColor('#000000')
      .to(8).domainColor('#010000')
      .cross(1).to(0).domainColor('#020000')
      .loopout(2, 5).domainColor('#030000')
      .to(8)
      .extension(5).domainColor('#040000')
      .color('#050000').build();
    const loaded = saveAndLoadStrand(strand);
    expect(loaded.color).toBe('#050000');
    expect(loaded.substrands.map((ss) => ss.color))
      .toEqual(['#000000', '#010000', '#020000', '#030000', undefined, '#040000']);
  });

  test('a color can be a decimal number', () => {
    const design = read({ grid: 'square', helices: squareHelices(1), strands: [{ color: 26316, substrands: [domain] }] });
    expect(design.strands[0]!.color).toBe('#0066cc');
  });

  test('names and labels of domains and loopouts are kept', () => {
    const { substrands } = saveAndLoadStrand(drawStrand(0, 0).to(8).domainName('dom1')
      .loopout(1, 5).domainName('loop').domainLabel('loop label').to(0).domainName('dom2').build());
    expect(substrands.map((ss) => ss.name)).toEqual(['dom1', 'loop', 'dom2']);
    expect(substrands.map((ss) => ss.label)).toEqual([undefined, 'loop label', undefined]);
  });

  test('the label of a strand is kept', () => { // Dart loses it
    expect(saveAndLoadStrand(drawStrand(0, 0).to(8).label('my label').build()).label).toBe('my label');
  });

  // Dart changes such text in the parts of the file that it writes on one line
  test.for(['a,b', 'a, b,  c', 'a":b', '{"a":1,"b":[2,3]}', 'line 1,\n"line 2"'])('the text %j is kept everywhere', (text) => {
    const unknownFields = { [text]: [text] };
    const strand: Strand = {
      ...drawStrand(0, 0)
        .to(8).domainName(text).domainLabel(text)
        .loopout(1, 5).domainName(text).domainLabel(text)
        .to(0).extension(3).domainName(text).domainLabel(text)
        .name(text).label(text)
        .vendorFields({ scale: text, purification: text, plate: text, well: text, unknownFields })
        .modificationInt({
          location: 'internal', displayText: text, vendorCode: text, connectorLength: 4, allowedBases: ['A', 'C'], unknownFields,
        }, 2)
        .build(),
      unknownFields,
    };
    const design = createDesign({
      groups: new Map([[text, createGroup({ grid: 'square', helicesViewOrder: [0, 1] })]]),
      helices: createHelices(2, 'square').map((helix) => ({ ...helix, group: text, unknownFields })),
      strands: [strand],
      unknownFields,
    });
    expect(saveAndLoad(design)).toEqual(design);
  });

  test('repeated deletions are read once', () => {
    const design = read({ grid: 'square', helices: squareHelices(1), strands: [{ domains: [{ ...domain, deletions: [5, 5, 7] }] }] });
    expect(design.strands[0]!.substrands[0]).toMatchObject({ deletions: [5, 7] });
  });

  const readInsertions = (insertions: number[][]): Design =>
    read({ grid: 'square', helices: squareHelices(1), strands: [{ domains: [{ ...domain, insertions }] }] });

  test('repeated insertions are read once', () => {
    expect(readInsertions([[5, 2], [5, 2], [7, 3]]).strands[0]!.substrands[0])
      .toMatchObject({ insertions: [{ offset: 5, length: 2 }, { offset: 7, length: 3 }] });
  });

  test('two insertions with different lengths at the same offset are an error', () => {
    expect(() => readInsertions([[5, 2], [5, 3], [7, 3]])).toThrow(IllegalDesignError);
  });

  test('extensions are read at both ends', () => {
    const design = read({
      version: '0.17.3', grid: 'square', helices: squareHelices(3),
      strands: [{
        color: '#000000',
        domains: [
          { extension_num_bases: 5, display_length: 2, display_angle: 30 },
          { helix: 0, forward: true, start: 0, end: 16 },
          { helix: 1, forward: false, start: 0, end: 16 },
          { loopout: 3 },
          { helix: 2, forward: true, start: 0, end: 16 },
          { extension_num_bases: 7, name: 'ext_3p' },
        ],
      }],
    });
    expect(design.strands).toEqual([
      drawStrand(0, 0).extension(5, 2, 30).to(16).cross(1).to(0).loopout(2, 3).to(16)
        .extension(7, 1.5, 35).domainName('ext_3p').build(),
    ]);
  });
});

test('unknown fields are kept', () => {
  const extra = (name: string): object => ({ [`foo_${name}`]: 'foo', [`bar_${name}`]: 42, [`list_${name}`]: [11, 12.4, 'item', { a: 'b' }] });
  const file = {
    version: FILE_VERSION,
    grid: 'square',
    extra_design_field: extra('design'),
    helices: [
      { grid_position: [0, 0], extra_string: 'foobar', extra_int: 12 },
      { grid_position: [0, 1], extra_double: 13.1213, extra_object: extra('helix'), extra_array: [4, 'text', { 'object!': 'field' }] },
    ],
    strands: [
      {
        extra_strand_field: extra('strand'),
        color: '#ff0003',
        domains: [{ helix: 0, forward: true, start: 0, end: 16 }],
        name: 'staple1',
        vendor_fields: { scale: '25nm', purification: 'STD', plate: 'plate1', well: 'A1', unused_idt_field: extra('idt') },
      },
      { color: '#000000', domains: [{ helix: 0, forward: false, start: 0, end: 16 }] },
      {
        color: '#000000',
        domains: [
          { helix: 1, forward: true, start: 0, end: 16 },
          { loopout: 3, unknown_field: 'FOO' },
          { helix: 1, forward: false, start: 0, end: 16, unused_domain_field: extra('domain') },
        ],
        '5prime_modification': '/5Biosg/',
      },
    ],
    modifications_5p_in_design: {
      '/5Biosg/': {
        display_text: 'B', vendor_code: '/5Biosg/', font_size: 30, location: "5'", extra_modification_field: extra('modification'),
      },
    },
  };
  expect(written(read(file))).toEqual(file);
});

describe('positions of helices', () => {
  const position = { x: 1, y: 2, z: 3 };
  const rotation = { pitch: 4, roll: 5, yaw: 6 };

  test.for([
    ['in "position"', { version: FILE_VERSION }, { position: { ...position, ...rotation } }],
    ['in "origin" inside "position"', {}, { position: { origin: position, ...rotation } }],
    ['in "origin"', { version: FILE_VERSION }, { origin: position, ...rotation }],
    ['directly in the helix', { version: FILE_VERSION }, { ...position, ...rotation }],
  ] as const)('are read %s', ([, version, helix]) => {
    const design = read({
      ...version, grid: 'none', helices: [helix],
      strands: [{ color: '#0066cc', substrands: [{ helix: 0, forward: true, start: 0, end: 32 }] }],
    });
    expect(design.helices.get(0)!.position).toEqual(position);
  });

  test('have x and z swapped before version 0.13', () => {
    const design = read({
      version: '0.8.0', grid: 'none',
      helices: [{ position: { x: 10, y: 60, z: 30 } }, { position: { x: 20, y: 80, z: 50 } }],
      strands: [{ domains: [domain] }],
    });
    expect([...design.helices.values()].map((helix) => helix.position)).toEqual([{ x: 30, y: 60, z: 10 }, { x: 50, y: 80, z: 20 }]);
  });

  test('have x and z swapped before version 0.13 in groups too', () => {
    const design = read({
      version: '0.12.0',
      groups: {
        east: { position: { x: 3, y: 0, z: 100 }, pitch: 45, grid: 'square' },
        west: { position: { x: 4, y: 0, z: 5 }, grid: 'none' },
      },
      helices: [
        { group: 'west', max_offset: 26, position: { x: 6, y: 8, z: 7 }, idx: 8 },
        { group: 'west', max_offset: 27, position: { x: 2, y: 2.5, z: 1 }, idx: 9 },
        { group: 'east', max_offset: 22, grid_position: [0, 0], idx: 13 },
        { group: 'east', max_offset: 23, grid_position: [0, 1], idx: 15 },
      ],
      strands: [],
    });
    expect(design.groups).toEqual(new Map([
      ['east', createGroup({ grid: 'square', position: { x: 100, y: 0, z: 3 }, pitch: 45, helicesViewOrder: [13, 15] })],
      ['west', createGroup({ grid: 'none', position: { x: 5, y: 0, z: 4 }, helicesViewOrder: [8, 9] })],
    ]));
    expect(design.helices.get(8)!.position).toEqual({ x: 7, y: 8, z: 6 });
    expect(design.helices.get(9)!.position).toEqual({ x: 1, y: 2.5, z: 2 });
    expect(design.helices.get(13)!.gridPosition).toEqual({ h: 0, v: 0 });
    expect(design.helices.get(15)!.gridPosition).toEqual({ h: 0, v: 1 });
    expect(written(design).groups).toEqual({ // a pitch of 0 is not written
      east: { position: { x: 100, y: 0, z: 3 }, pitch: 45, grid: 'square' },
      west: { position: { x: 5, y: 0, z: 4 }, grid: 'none' },
    });
  });
});

test('major ticks start at the min_offset of the helix', () => {
  const design = read({
    grid: 'square', strands: [],
    helices: [0, 1, 2, 3].map((v) => ({ grid_position: [0, v], max_offset: 30, ...(v > 0 ? { min_offset: v } : {}) })),
  });
  expect([...design.helices.values()].map((helix) => helix.majorTickStart)).toEqual([0, 1, 2, 3]);
});

describe('groups', () => {
  const groups = {
    north: { position: { x: 0, y: -200, z: 0 }, grid: 'honeycomb' },
    east: { position: { x: 0, y: 0, z: 100 }, pitch: 45, grid: 'square' },
  };
  const helices = ['north', 'north', 'east', 'east'].map((group, v) => ({ group, grid_position: [0, v] }));

  test('without groups, the grid is written', () => {
    const file = written(read({ grid: 'square', helices: squareHelices(4), strands: [{ domains: [domain] }] }));
    expect(file.grid).toBe('square');
    expect(file).not.toHaveProperty('groups');
  });

  test('with groups, no grid or view order is written for the whole design', () => {
    const file = written(read({ groups, helices, strands: [] }));
    expect(file).toHaveProperty('groups');
    expect(file).not.toHaveProperty('grid');
    expect(file).not.toHaveProperty('helices_view_order');
  });

  test.for([
    ['helices in groups that are not defined', { grid: 'square' }],
    ['both groups and a grid', { groups, grid: 'none' }],
    ['both groups and a view order', { groups, helices_view_order: [3, 2, 1, 0] }],
  ] as const)('a file cannot have %s', ([, fields]) => {
    expect(() => read({ ...fields, helices, strands: [] })).toThrow(IllegalDesignError);
  });

  test('each group has its own grid, position, pitch and view order', () => {
    const inGroup = (group: string, idx: number, place: object): object => ({ group, idx, max_offset: 20 + idx, ...place });
    const design = read({
      groups: {
        ...groups,
        south: { position: { x: 0, y: 70, z: 0 }, grid: 'square', helices_view_order: [7, 6] },
        west: { position: { x: 0, y: 0, z: 0 }, grid: 'none' },
      },
      helices: [
        ...[[1, 1], [0, 1], [0, 2], [1, 2], [2, 2], [2, 1]].map((place, idx) => inGroup('north', idx, { grid_position: place })),
        inGroup('south', 6, { grid_position: [0, 0] }),
        inGroup('south', 7, { grid_position: [0, 1] }),
        inGroup('west', 8, { position: { x: 0, y: 0, z: 0 } }),
        inGroup('west', 9, { position: { x: 0, y: 2.5, z: 0 } }),
        inGroup('east', 13, { grid_position: [0, 0] }),
        inGroup('east', 15, { grid_position: [0, 1] }),
      ],
      strands: [],
    });
    expect(design.groups).toEqual(new Map([
      ['north', createGroup({ grid: 'honeycomb', position: { x: 0, y: -200, z: 0 }, helicesViewOrder: [0, 1, 2, 3, 4, 5] })],
      ['east', createGroup({ grid: 'square', position: { x: 0, y: 0, z: 100 }, pitch: 45, helicesViewOrder: [13, 15] })],
      ['south', createGroup({ grid: 'square', position: { x: 0, y: 70, z: 0 }, helicesViewOrder: [7, 6] })],
      ['west', createGroup({ grid: 'none', position: ORIGIN, helicesViewOrder: [8, 9] })],
    ]));
    expect([6, 7, 13, 15].map((idx) => design.helices.get(idx)!.gridPosition))
      .toEqual([{ h: 0, v: 0 }, { h: 0, v: 1 }, { h: 0, v: 0 }, { h: 0, v: 1 }]);
    expect(written(design).groups).toEqual({ // a pitch of 0 is not written
      ...groups,
      south: { position: { x: 0, y: 70, z: 0 }, grid: 'square', helices_view_order: [7, 6] },
      west: { position: { x: 0, y: 0, z: 0 }, grid: 'none' },
    });
  });

  test.for([
    ['increasing if the file has none', [0, 4], undefined, [0, 4]],
    ['the one in the file', [12, 13, 15, 17], [12, 15, 17, 13], [12, 15, 17, 13]],
  ] as const)('the view order is %s', ([, idxs, viewOrder, expected]) => {
    const design = read({
      grid: 'square', helices: idxs.map((idx, v) => ({ grid_position: [0, v], idx })), helices_view_order: viewOrder, strands: [],
    });
    expect([...design.groups.values()]).toEqual([createGroup({ grid: 'square', helicesViewOrder: expected })]);
  });
});

describe('the pitch and yaw of helices in old files', () => {
  type Rotation = { readonly pitch?: number; readonly yaw?: number };

  /** Helix i is at x = i and has a roll of 5 * i. */
  const readRotated = (groups: Record<string, Rotation>, helices: readonly (Rotation & { readonly group: string })[]): Design => read({
    groups: Object.fromEntries(Object.entries(groups).map(([name, rotation]) =>
      [name, { position: { x: 0, y: -200, z: 0 }, grid: 'none', ...rotation }])),
    helices: helices.map((helix, i) => ({ position: { x: i, y: 2, z: 3 }, roll: 5 * i, ...helix })),
    strands: [{ color: '#0066cc', domains: [{ helix: 0, forward: true, start: 0, end: 32 }] }],
  });

  const north = { pitch: 21, yaw: 13 };
  const south = { pitch: 23, yaw: 98 };
  const none = { pitch: 0, yaw: 0 };

  test.for([
    ['move a helix out of the only group, adding to the rotation of the group',
      { north }, [{ group: 'north', pitch: 4, yaw: 6 }, { group: 'north' }],
      { north, pitch_25_yaw_19: { pitch: 25, yaw: 19 } }, ['pitch_25_yaw_19', 'north']],
    ['make one new group for each rotation',
      { north: {} }, [{ group: 'north', pitch: 25, yaw: 19 }, { group: 'north', pitch: 21, yaw: 13 }],
      { north: none, pitch_25_yaw_19: { pitch: 25, yaw: 19 }, pitch_21_yaw_13: north }, ['pitch_25_yaw_19', 'pitch_21_yaw_13']],
    ['are added to those of the group if there are several groups',
      { north, south }, [{ group: 'north', pitch: 4, yaw: 6 }, { group: 'south' }],
      { north: { pitch: 25, yaw: 19 }, south }, ['north', 'south']],
    ['change nothing if only groups have them',
      { north, south }, [{ group: 'north' }, { group: 'south' }], { north, south }, ['north', 'south']],
    ['are 0 if they are nowhere in the file',
      { north: {}, south: {} }, [{ group: 'north' }, { group: 'south' }], { north: none, south: none }, ['north', 'south']],
  ] as const)('%s', ([, groups, helices, expectedGroups, expectedGroupOfHelix]) => {
    const design = readRotated(groups, helices);
    expect(Object.fromEntries([...design.groups].map(([name, { pitch, yaw }]) => [name, { pitch, yaw }]))).toEqual(expectedGroups);
    expect([...design.helices.values()].map(({ group, position, roll }) => ({ group, position, roll })))
      .toEqual(expectedGroupOfHelix.map((group, i) => ({ group, position: { x: i, y: 2, z: 3 }, roll: 5 * i })));
  });

  test('cannot differ in one of several groups', () => {
    expect(() => readRotated({ north: {}, east: { pitch: 45 } },
      [{ group: 'north', pitch: 4, yaw: 6 }, { group: 'north', pitch: 10, yaw: 84 }])).toThrow(IllegalDesignError);
  });
});
