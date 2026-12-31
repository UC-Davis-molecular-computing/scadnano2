// The formats of exported DNA sequences.

import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, test } from 'vitest';
import type { Modification5Prime, Modification3Prime, ModificationInternal, Strand } from '../src/state/design.ts';
import { exportName, idtAssignedPlates, idtPlates, sortStrands, vendorSequence, writeCadnanoCsv, writeCsv, writeIdtBulk } from '../src/state/exportDna.ts';
import { writeXlsx } from '../src/state/writeXlsx.ts';
import { drawStrand } from './drawStrand.ts';

const mod = { displayText: 'x', connectorLength: 1, unknownFields: {} };
const mod5p: Modification5Prime = { ...mod, location: "5'", vendorCode: '/5M/' }, mod3p: Modification3Prime = { ...mod, location: "3'", vendorCode: '/3M/' };
const between: ModificationInternal = { ...mod, location: 'internal', vendorCode: '/iB/' };
const onT: ModificationInternal = { ...between, vendorCode: '/iT/', allowedBases: ['T'] };

/** Forward on helix 0 from 2 to 6, a loopout of 2, and reverse on helix 1 from 6 to 2. */
const hairpin = drawStrand(0, 2).to(6).loopout(1, 2).to(2).sequence('ACGTTTGGCC').build();
const plain = drawStrand(0, 10).to(13).build();

test('strands without a name are called by their ends', () => {
  expect(exportName(hairpin)).toBe('ST0[2]1[2]');
  expect(exportName({ ...hairpin, isScaffold: true })).toBe('SCAF0[2]1[2]');
  expect(exportName({ ...hairpin, name: 'mine' })).toBe('mine');
});

describe('sequences', () => {
  const modified = (more: Partial<Strand>) => ({ ...hairpin, ...more });
  test('have the delimiter between substrands and modifications at the ends', () => {
    expect(vendorSequence(hairpin)).toBe('ACGTTTGGCC');
    expect(vendorSequence(hairpin, ' ')).toBe('ACGT TT GGCC');
    expect(vendorSequence(modified({ modification5p: mod5p, modification3p: mod3p }), ' ')).toBe('/5M/ ACGT TT GGCC /3M/');
    expect(vendorSequence(plain)).toBeUndefined();
  });
  test('internal modifications go after their base, or replace it', () => {
    expect(vendorSequence(modified({ modificationsInt: new Map([[0, between], [4, onT], [7, between]]) }), ' ')).toBe('A/iB/CGT /iT/T GG/iB/CC');
    expect(() => vendorSequence(modified({ modificationsInt: new Map([[1, onT]]) }))).toThrow('base 1 of the strand ST0[2]1[2] is C');
  });
});

test('CSV quotes what needs it', () => {
  expect(writeCsv([hairpin, { ...plain, name: 'a, "b"' }], '')).toBe('ST0[2]1[2],ACGTTTGGCC\n"a, ""b""",*****NONE*****');
  expect(writeCsv([hairpin], ',')).toBe('ST0[2]1[2],"ACGT,TT,GGCC"');
});

test("IDT's bulk input has the vendor fields of each strand", () => {
  const vendorFields = { scale: '100nm', purification: 'PAGE', unknownFields: {} };
  expect(writeIdtBulk([hairpin, { ...hairpin, name: 'b', vendorFields }], ';', '')).toBe('ST0[2]1[2];ACGTTTGGCC;25nm;STD\nb;ACGTTTGGCC;100nm;PAGE');
  // it has no quotes
  expect(() => writeIdtBulk([{ ...hairpin, name: 'a,b' }], ',', '')).toThrow('“a,b”, of the strand a,b, contains');
  expect(() => writeIdtBulk([hairpin], ',', ',')).toThrow('Choose another delimiter');
  expect(() => writeIdtBulk([{ ...hairpin, name: 'a\nb' }], ';', '')).toThrow('line break');
  expect(() => writeIdtBulk([hairpin], '', '')).toThrow('must not be empty');
});

test("cadnano's format has the ends of staples, also of those with a name", () => {
  expect(writeCadnanoCsv([{ ...plain, isScaffold: true }, { ...hairpin, name: 'mine', color: '#0a0b0c' }, { ...plain, color: '#ffffff' }])).toBe(
    'Start,End,Sequence,Length,Color\n0[2],1[2],ACGTTTGGCC,10,#0A0B0C\n0[10],0[12],???,3,#FFFFFF\n');
  // only bases count, as in cadnano
  const modified = { ...drawStrand(0, 2).to(6).sequence('ACGT').build(), modification5p: mod5p, modificationsInt: new Map([[3, onT]]), color: '#ffffff' as const };
  expect(writeCadnanoCsv([modified])).toContain('\n0[2],0[5],ACGT,4,#FFFFFF\n');
});

describe('plates assigned to the strands', () => {
  const at = (name: string, plate: string, well: string): Strand =>
    ({ ...plain, name, vendorFields: { scale: '25nm', purification: 'STD', plate, well, unknownFields: {} } });

  test('each plate is a sheet, named after it, with its strands down the columns', () => {
    const sheets = idtAssignedPlates([at('a', 'two', 'B1'), at('b', 'one', 'A10'), at('c', 'one', 'B2'), at('d', 'one', 'A2')], '');
    expect(sheets.map(({ name }) => name)).toEqual(['one', 'two']);
    expect(sheets[0]!.rows.map(([well, name]) => `${well} ${name}`)).toEqual(['Well position Name', 'A2 d', 'B2 c', 'A10 b']);
    expect(sheets[1]!.rows[1]).toEqual(['B1', 'a', '*****NONE*****']);
  });

  test.each([
    ['a strand without them', [plain], /ST0\[10\]0\[12\] has no plate and well/],
    ['two strands in one well', [at('a', 'p', 'A1'), at('b', 'p', 'a1')], /a and b are both in the well a1 of the plate p/],
    ['a well that is no place', [at('a', 'p', '1A')], /“1A”, the well of the strand a, is not a letter and a number/],
    ['a plate name too long for Excel', [at('a', 'a plate with far too long a name', 'A1')], /longer than 31 letters/],
  ])('refuses %s', (_, strands, message) => {
    expect(() => idtAssignedPlates(strands, '')).toThrow(message);
  });
});

test('strands are sorted by the chosen part, by offset first or by helix first', () => {
  const strands = [
    { ...drawStrand(3, 9).to(12).cross(0, 20).to(25).cross(2, 30).to(33).build(), name: 'a' }, // 5' (3,9), 3' (2,32), top left (0,20)
    { ...drawStrand(1, 8).to(2).build(), name: 'b' }, // 5' (1,7), 3' (1,2), top left (1,2)
    { ...drawStrand(2, 5).to(9).cross(1, 16).to(12).build(), name: 'c' }, // 5' (2,5), 3' (1,12), top left (1,12)
    { ...drawStrand(0, 28).to(22).cross(3, 1).to(4).build(), name: 'd' }, // 5' (0,27), 3' (3,3), top left (0,22)
  ];
  const order = (...args: [part: 'end5p' | 'end3p' | 'firstEnd' | 'topLeftDomain', columnMajor: boolean]) => sortStrands(strands, ...args).map((s) => s.name).join('');
  expect([order('end5p', true), order('end5p', false)]).toEqual(['cbad', 'dbca']);
  expect([order('end3p', true), order('end3p', false)]).toEqual(['bdca', 'bcad']);
  expect([order('firstEnd', true), order('firstEnd', false)]).toEqual(['bdca', 'dbca']);
  expect([order('topLeftDomain', true), order('topLeftDomain', false)]).toEqual(['bcad', 'adbc']);
});

describe('plates', () => {
  const strands = (n: number) => Array.from({ length: n }, (_, i) => ({ ...plain, name: `${i}` }));
  const sizes = (n: number, wells: 96 | 384 = 96) => idtPlates(strands(n), wells, true, '').map(({ rows }) => rows.length - 1);
  test('the last one gets no fewer strands than the minimum, if there are several', () => {
    expect([1, 96, 97, 120, 121, 192].map((n) => sizes(n))).toEqual([[1], [96], [73, 24], [96, 24], [96, 25], [96, 96]]);
    // the Dart version gives the last one 17
    expect(sizes(209)).toEqual([96, 89, 24]);
    expect(sizes(385, 384)).toEqual([289, 96]);
    expect(sizes(2000)).toHaveLength(21);
  });
  test('wells go down the columns, or along the rows', () => {
    const wells = (columnMajor: boolean, size: 96 | 384) => idtPlates(strands(384), size, columnMajor, '')[0]!.rows.map(([well]) => well);
    const pick = (list: (string | undefined)[]) => [0, 1, 2, 9, 17, list.length - 1].map((i) => list[i]).join(' ');
    expect(pick(wells(true, 96))).toBe('Well position A1 B1 A2 A3 H12');
    expect(pick(wells(false, 96))).toBe('Well position A1 A2 A9 B5 H12');
    expect(pick(wells(true, 384))).toBe('Well position A1 B1 I1 A2 P24');
  });
  test('the names go on over plates', () => {
    const sheets = idtPlates(strands(97), 96, true, '');
    expect(sheets.map(({ name }) => name)).toEqual(['plate1', 'plate2']);
    expect(sheets[1]!.rows[1]).toEqual(['A1', '73', '*****NONE*****']);
  });
});

test('an Excel file has its texts, also with characters that mean something in XML', () => {
  const names = ['a <b> & "c"', ' é ', 'x\u0001y_x0041_'];
  const files = Object.fromEntries(Object.entries(unzipSync(writeXlsx([{ name: 'one', rows: [names, ['z']] }, { name: 'two', rows: [['z']] }])))
    .map(([path, bytes]) => [path, strFromU8(bytes)]));
  expect(files['xl/sharedStrings.xml']!.match(/<t [^>]*>[^<]*/g)!.map((t) => t.replace(/^[^>]*>/, ''))).toEqual(['a &lt;b&gt; &amp; &quot;c&quot;', ' é ', 'xy_x005F_x0041_', 'z']);
  expect(files['xl/worksheets/sheet1.xml']).toContain('<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c></row><row r="2"><c r="A2" t="s"><v>3</v>');
  expect(files['xl/worksheets/sheet2.xml']).toContain('<c r="A1" t="s"><v>3</v></c>');
  expect(files['xl/workbook.xml']).toContain('<sheet name="two" sheetId="2" r:id="rId2"/>');
});
