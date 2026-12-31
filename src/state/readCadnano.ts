// Reads designs from cadnano version 2, as the Dart version does, with these differences:
// - Insertions and deletions at the last offset of a domain are kept, and those of circular strands. The Dart version
//   loses the former, and the latter in the domain where it cuts the circle.
// - A circular strand that stays on one helix can be read.
// - The direction of a domain is the one its bases go in, instead of the one its helix has in cadnano, so that it is
//   right also for designs that other programs wrote. Only a domain of one base goes the way it does in cadnano.
// - Scaffolds have the colors that cadnano writes since version 2.4.11.

import { createDesign, createGroup, createStrand } from './createDesign.ts';
import { DEFAULT_GROUP_NAME, IllegalDesignError, SCAFFOLD_COLOR, type Color, type Design, type Domain, type Insertion } from './design.ts';
import { Fields, parseColor } from './readFields.ts';

/** The color that cadnano gives staples without one. */
const NO_COLOR: Color = '#bfbfbf';

interface Base { readonly helix: number; readonly offset: number }
/** Scaffolds or staples. */
type Kind = 'scaf' | 'stap';

interface VirtualHelix {
  readonly num: number;
  readonly row: number;
  readonly col: number;
  /** For each offset, the bases before and after it on its strand: [helix, offset, helix, offset], with -1 for none. */
  readonly scaf: readonly (readonly number[])[];
  readonly stap: readonly (readonly number[])[];
  /** For each offset, how many bases are inserted. */
  readonly loop: readonly number[];
  /** For each offset, -1 if it is deleted. */
  readonly skip: readonly number[];
  /** Of strands, by the offsets where they or their domains start. */
  readonly colors: Readonly<Record<Kind, ReadonlyMap<number, Color>>>;
}

export const isCadnano = (json: unknown): boolean => typeof json === 'object' && json !== null && 'vstrands' in json;

/** Whether it is a file in the newer format of cadnano 2.5, which can't be read. */
export const isNewerCadnano = (json: unknown): boolean =>
  typeof json === 'object' && json !== null && 'format' in json && 'parts' in json && !('helices' in json);

/** `json` is that of a whole file. Throws an IllegalDesignError if it is not a legal design. */
export function readCadnano(json: unknown): Design {
  const file = new Fields(json, 'the cadnano design');
  const list = file.required('vstrands', file.list('vstrands')).map(readHelix);
  if (list.length === 0) throw new IllegalDesignError('The cadnano design has no helices.');
  const helices = new Map(list.map((helix) => [helix.num, helix])), length = list[0]!.scaf.length;
  if (list.some(({ scaf, stap, loop, skip }) => [scaf, stap, loop, skip].some((row) => row.length !== length))) {
    throw new IllegalDesignError('The helices of a cadnano design must all have the same length.');
  }
  // The file does not say. Cadnano's helices have the length of some number of 21 bases on the honeycomb grid, and of 32
  // on the square grid. If both fit, this chooses honeycomb, as the Dart version. The files that version 2 writes never
  // have such a length, so its own designs come back from cadnano on the grid they went there with.
  const grid = length % 21 === 0 ? 'honeycomb' : 'square';
  return createDesign({
    groups: new Map([[DEFAULT_GROUP_NAME, createGroup({ grid, helicesViewOrder: list.map(({ num }) => num) })]]),
    helices: list.map(({ num, row, col }) => ({ idx: num, gridPosition: { h: col, v: row }, maxOffset: length })),
    strands: strandsOf(helices),
  });
}

function readHelix(json: unknown, i: number): VirtualHelix {
  const fields = new Fields(json, `helix number ${i + 1} of the cadnano design`);
  const number = (key: string) => fields.required(key, fields.int(key)), ints = (key: string) => fields.required(key, fields.ints(key));
  const links = (kind: Kind) => fields.required(kind, fields.list(kind)).map((link) => {
    if (!Array.isArray(link) || link.length !== 4 || !link.every(Number.isInteger)) {
      throw new IllegalDesignError(`"${kind}" of helix number ${i + 1} of the cadnano design must have four integers for each base.`);
    }
    return link as number[];
  });
  const colors = (key: string) => new Map((fields.list(key) ?? [])
    .filter((c): c is [number, number] => Array.isArray(c) && c.length === 2 && c.every(Number.isInteger))
    .map(([offset, color]) => [offset, parseColor(color)]));
  return {
    num: number('num'), row: number('row'), col: number('col'), scaf: links('scaf'), stap: links('stap'), loop: ints('loop'), skip: ints('skip'),
    colors: { scaf: colors('scaf_colors'), stap: colors('stap_colors') },
  };
}

function strandsOf(helices: ReadonlyMap<number, VirtualHelix>) {
  const strands = [], seen = { scaf: new Set<string>(), stap: new Set<string>() };
  for (const { num: helix, scaf } of helices.values()) {
    for (const kind of ['scaf', 'stap'] as const) {
      for (let offset = 0; offset < scaf.length; offset++) {
        // most offsets of large designs are empty
        if (helices.get(helix)![kind][offset]!.every((n) => n === -1) || seen[kind].has(`${helix} ${offset}`)) continue;
        const { bases, circular } = strandAt(helices, kind, { helix, offset });
        if (bases.length === 0) continue;
        for (const base of bases) seen[kind].add(keyOf(base));
        const isScaffold = kind === 'scaf';
        const colorAt = (base: Base) => helices.get(base.helix)!.colors[kind].get(base.offset);
        const color = (circular ? bases.map(colorAt).find((c) => c !== undefined) : colorAt(bases[0]!)) ?? (isScaffold ? SCAFFOLD_COLOR : NO_COLOR);
        strands.push(createStrand({ substrands: domainsOf(helices, kind, bases), isScaffold, circular, color }));
      }
    }
  }
  return strands;
}

const keyOf = ({ helix, offset }: Base): string => `${helix} ${offset}`;

/** Whether two bases that follow each other on a strand are also next to each other on a helix. */
const areAdjacent = (a: Base, b: Base): boolean => a.helix === b.helix && Math.abs(a.offset - b.offset) === 1;

/**
 * All bases of the strand that has a base here, from its 5' end, or if it is circular, from the start of the domain that
 * has this base. Empty if there is no strand.
 */
function strandAt(helices: ReadonlyMap<number, VirtualHelix>, kind: Kind, base: Base): { bases: Base[]; circular: boolean } {
  const linkOf = ({ helix, offset }: Base): readonly number[] => {
    const link = helices.get(helix)?.[kind][offset];
    if (!link) throw new IllegalDesignError(`A strand of the cadnano design goes to offset ${offset} of helix ${helix}, which does not exist.`);
    return link;
  };
  const neighbor = (at: Base, side: 0 | 2): Base | undefined => {
    const link = linkOf(at), helix = link[side]!, offset = link[side + 1]!;
    return helix === -1 && offset === -1 ? undefined : { helix, offset };
  };
  /** From `base`, without it, to the end, or all around the circle to `base`. */
  const walk = (side: 0 | 2): { found: Base[]; circular: boolean } => {
    const found: Base[] = [], seen = new Set([keyOf(base)]);
    for (let at = neighbor(base, side); at; at = neighbor(at, side)) {
      if (keyOf(at) === keyOf(base)) return { found, circular: true };
      if (seen.has(keyOf(at))) throw new IllegalDesignError(`A strand of the cadnano design comes twice to offset ${at.offset} of helix ${at.helix}.`);
      seen.add(keyOf(at));
      found.push(at);
    }
    return { found, circular: false };
  };

  const after = walk(2);
  if (after.circular) {
    const bases = [base, ...after.found];
    let start = bases.length;
    while (start > 0 && areAdjacent(bases[start - 1]!, bases[start % bases.length]!)) start--;
    return { bases: [...bases.slice(start), ...bases.slice(0, start)], circular: true };
  }
  const before = walk(0).found.reverse();
  if (before.length + after.found.length === 0) return { bases: [], circular: false };
  return { bases: [...before, base, ...after.found], circular: false };
}

function domainsOf(helices: ReadonlyMap<number, VirtualHelix>, kind: Kind, bases: readonly Base[]): Domain[] {
  const domains: Domain[] = [];
  for (let from = 0, to; from < bases.length; from = to) {
    const { helix, offset } = bases[from]!, next = bases[from + 1];
    const step = next && areAdjacent(bases[from]!, next) ? next.offset - offset : 0;
    for (to = from + 1; step !== 0 && to < bases.length; to++) {
      if (bases[to]!.helix !== helix || bases[to]!.offset !== bases[to - 1]!.offset + step) break;
    }
    const last = bases[to - 1]!.offset, start = Math.min(offset, last), end = Math.max(offset, last) + 1;
    // A domain of one base doesn't show its direction. In cadnano, scaffolds go right on even helices, and staples on odd ones.
    const forward = step === 0 ? (kind === 'scaf') === (helix % 2 === 0) : step > 0;
    domains.push({ type: 'domain', helix, forward, start, end, ...changesOf(helices.get(helix)!, start, end), unknownFields: {} });
  }
  return domains;
}

function changesOf({ loop, skip }: VirtualHelix, start: number, end: number): Pick<Domain, 'insertions' | 'deletions'> {
  const insertions: Insertion[] = [], deletions: number[] = [];
  for (let offset = start; offset < end; offset++) {
    // cadnano adds them too
    const change = loop[offset]! + skip[offset]!;
    if (change < 0) deletions.push(offset);
    if (change > 0) insertions.push({ offset, length: change });
  }
  return { insertions, deletions };
}
