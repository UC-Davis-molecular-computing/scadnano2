// The DNA sequences of strands in the formats of companies that make them, and of cadnano, as the Dart version writes them,
// with these differences:
// - If there are several plates, none gets fewer strands than IDT's minimum, also with three or more. There can be more than 10.
// - The plates and wells assigned to the strands can be used, as in the Python package with use_default_plates=False. The
//   Dart version always fills the wells in order.
// - The names given to scaffolds without one do not end with a stray }.
// - For IDT's bulk input, a delimiter that is also in a field is refused.
// - IDT's bulk input has the scale and purification of the strands' vendor fields.
// - Fields of CSV files that contain a comma or a quote are quoted.
// - For cadnano's format, strands can have any name, because that format has only their ends. The length is the number of
//   bases, and bases without DNA are question marks, as in cadnano. The Dart version counts the letters of modifications too.

import { IllegalDesignError, WILDCARD, type Strand } from './design.ts';
import { dnaLength, end3p, end5p, firstDomain, lastDomain, strandDnaLength, strandDnaSequence } from './queries.ts';
import type { Sheet } from './writeXlsx.ts';

const NO_SEQUENCE = '*****NONE*****';

const endsOf = (strand: Strand) => ({ start: end5p(firstDomain(strand)), end: end3p(lastDomain(strand)) });
const inCadnano = ({ helix, offset }: { readonly helix: number; readonly offset: number }) => `${helix}[${offset}]`;

/** The strand's name, or one made of its ends, as in cadnano. */
export function exportName(strand: Strand): string {
  const { start, end } = endsOf(strand);
  return strand.name ?? `${strand.isScaffold ? 'SCAF' : 'ST'}${inCadnano(start)}${inCadnano(end)}`;
}

/**
 * The strand's sequence with the vendor codes of its modifications, and `delimiter` between substrands and modifications
 * at the ends. Undefined if it has none.
 */
export function vendorSequence(strand: Strand, delimiter = ''): string | undefined {
  const parts: string[] = [];
  if (strand.modification5p) parts.push(strand.modification5p.vendorCode);
  let first = 0;
  for (const ss of strand.substrands) {
    if (ss.dnaSequence === undefined) return undefined;
    parts.push([...ss.dnaSequence].map((base, i) => {
      const mod = strand.modificationsInt.get(first + i);
      if (!mod) return base;
      if (!mod.allowedBases) return base + mod.vendorCode;
      if (mod.allowedBases.includes(base)) return mod.vendorCode;
      throw new IllegalDesignError(`The internal modification ${mod.vendorCode} can only replace one of the bases ${mod.allowedBases.join(', ')}, but base `
        + `${first + i} of the strand ${exportName(strand)} is ${base}.`);
    }).join(''));
    first += dnaLength(ss);
  }
  if (strand.modification3p) parts.push(strand.modification3p.vendorCode);
  return parts.join(delimiter);
}
const sequenceOf = (strand: Strand, delimiter: string) => vendorSequence(strand, delimiter) ?? NO_SEQUENCE;

/** Which part of a strand to sort by. */
export type StrandPart = 'end5p' | 'end3p' | 'firstEnd' | 'topLeftDomain';

/** In the order of offsets, and of helices at the same offset, if `columnMajor`, and otherwise the other way around. */
export function sortStrands(strands: readonly Strand[], part: StrandPart, columnMajor: boolean): Strand[] {
  type Key = readonly [number, number];
  const compare = (a: Key, b: Key) => a[0] - b[0] || a[1] - b[1];
  const keyOf = (strand: Strand): Key => {
    const key = ({ helix, offset }: { readonly helix: number; readonly offset: number }): Key => columnMajor ? [offset, helix] : [helix, offset];
    const { start, end } = endsOf(strand);
    if (part === 'end5p') return key(start);
    if (part === 'end3p') return key(end);
    if (part === 'firstEnd') return compare(key(start), key(end)) <= 0 ? key(start) : key(end);
    // the top one, and the left one of those, whatever the order
    const [helix, offset] = strand.substrands.flatMap((ss) => ss.type === 'domain' ? [[ss.helix, ss.start] as const] : []).sort(compare)[0]!;
    return key({ helix, offset });
  };
  return strands.map((strand) => ({ strand, key: keyOf(strand) })).sort((a, b) => compare(a.key, b.key)).map(({ strand }) => strand);
}

const csvField = (text: string) => /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;

export const writeCsv = (strands: readonly Strand[], domainDelimiter: string): string =>
  strands.map((strand) => `${csvField(exportName(strand))},${csvField(sequenceOf(strand, domainDelimiter))}`).join('\n');

/** For the page of IDT where strands in tubes are ordered. */
export const writeIdtBulk = (strands: readonly Strand[], delimiter: string, domainDelimiter: string): string =>
  strands.map((strand) => {
    const { scale = '25nm', purification = 'STD' } = strand.vendorFields ?? {};
    const fields = [exportName(strand), sequenceOf(strand, domainDelimiter), scale, purification];
    // this format has no quotes
    const bad = fields.find((field) => delimiter === '' || field.includes(delimiter) || /[\r\n]/.test(field));
    if (bad !== undefined) {
      throw new IllegalDesignError(delimiter === '' ? 'The delimiter between IDT fields must not be empty.'
        : `“${bad}”, of the strand ${exportName(strand)}, contains a line break or the delimiter “${delimiter}”. Choose another delimiter between IDT fields.`);
    }
    return fields.join(delimiter);
  }).join('\n');

/** The sizes of plates. IDT charges extra for a plate with fewer strands than `least`. */
const PLATES = { 96: { rows: 8, columns: 12, least: 24 }, 384: { rows: 16, columns: 24, least: 96 } } as const;

/** For the page of IDT where plates are ordered: a sheet for each plate. */
export function idtPlates(strands: readonly Strand[], wells: 96 | 384, columnMajor: boolean, domainDelimiter: string): Sheet[] {
  const { rows, columns, least } = PLATES[wells], sheets: Sheet[] = [];
  for (let from = 0, to; from < strands.length; from = to) {
    const left = strands.length - from;
    // the last but one leaves enough for the last
    to = from + (left <= wells ? left : Math.min(wells, left - least));
    sheets.push({
      name: `plate${sheets.length + 1}`,
      rows: [['Well position', 'Name', 'Sequence'], ...strands.slice(from, to).map((strand, i) => {
        const [row, column] = columnMajor ? [i % rows, Math.floor(i / rows)] : [Math.floor(i / columns), i % columns];
        return [`${String.fromCharCode(65 + row)}${column + 1}`, exportName(strand), sequenceOf(strand, domainDelimiter)];
      })],
    });
  }
  return sheets;
}

/** The longest name a sheet of an Excel file can have. */
const SHEET_NAME_LENGTH = 31;

/**
 * For the same page of IDT, but with the plates and wells that the strands have: a sheet for each plate, named after it,
 * and in it the strands by their well, down the columns. This is what the Python package writes with
 * `use_default_plates=False`, except that it also refuses two strands in one well and a well that is not a letter and a
 * number.
 */
export function idtAssignedPlates(strands: readonly Strand[], domainDelimiter: string): Sheet[] {
  interface Place { readonly strand: Strand; readonly well: string; readonly row: string; readonly column: number }
  const plates = new Map<string, Place[]>();
  for (const strand of strands) {
    const { plate, well } = strand.vendorFields ?? {};
    if (plate === undefined || well === undefined) throw new Error(`The strand ${exportName(strand)} has no plate and well assigned.`);
    if (plate.length > SHEET_NAME_LENGTH) {
      throw new Error(`The plate name “${plate}” is longer than ${SHEET_NAME_LENGTH} letters, which Excel does not allow for a sheet.`);
    }
    const found = /^([A-Z]+)([0-9]+)$/i.exec(well);
    if (!found) throw new Error(`“${well}”, the well of the strand ${exportName(strand)}, is not a letter and a number, such as A1.`);
    const places = plates.get(plate) ?? [];
    const taken = places.find((place) => place.well.toUpperCase() === well.toUpperCase());
    if (taken) throw new Error(`The strands ${exportName(taken.strand)} and ${exportName(strand)} are both in the well ${well} of the plate ${plate}.`);
    places.push({ strand, well, row: found[1]!.toUpperCase(), column: Number(found[2]) });
    plates.set(plate, places);
  }
  return [...plates.keys()].sort().map((name) => ({
    name,
    rows: [['Well position', 'Name', 'Sequence'], ...plates.get(name)!
      .toSorted((a, b) => a.column - b.column || (a.row < b.row ? -1 : a.row > b.row ? 1 : 0))
      .map(({ strand, well }) => [well, exportName(strand), sequenceOf(strand, domainDelimiter)])],
  }));
}

/** The format in which cadnano version 2 exports the sequences of staples, which CanDo reads. */
export function writeCadnanoCsv(strands: readonly Strand[]): string {
  const lines = strands.filter((strand) => !strand.isScaffold).map((strand) => {
    const { start, end } = endsOf(strand), sequence = strandDnaSequence(strand) ?? WILDCARD.repeat(strandDnaLength(strand));
    return [inCadnano(start), inCadnano(end), csvField(sequence), sequence.length, strand.color.toUpperCase()].join(',');
  });
  return ['Start,End,Sequence,Length,Color', ...lines].map((line) => `${line}\n`).join('');
}
