// The parts of strands that can be selected, and the select modes, which say what kinds of parts a click selects.

import type { Design, Strand } from './design.ts';
import { toPieces } from './pieces.ts';
import {
  domainsBetween, dnaLength, end3p, end5p, firstDomain, isOrigami, lastDomain, type Address,
} from './queries.ts';

/** Only modes in the same group can be on together: turning on one turns off those in other groups. */
const MODE_GROUPS = [
  ['strand'],
  ['domain'],
  ['strandEnd5p', 'strandEnd3p', 'domainEnd5p', 'domainEnd3p'],
  ['crossover', 'loopout'],
  ['extension'],
  ['insertion', 'deletion'],
  ['modification'],
] as const;

/** `scaffold` and `staple` say which strands can be selected, or have parts selected. They only matter in an origami. */
export type SelectMode = typeof MODE_GROUPS[number][number] | 'scaffold' | 'staple';

export const SELECT_MODES: readonly SelectMode[] = [...MODE_GROUPS.flat(), 'scaffold', 'staple'];
export const END_MODES = MODE_GROUPS[2];
export const DEFAULT_SELECT_MODES: ReadonlySet<SelectMode> = new Set(['strand', 'scaffold', 'staple']);

export function turnOnMode(modes: ReadonlySet<SelectMode>, mode: SelectMode): ReadonlySet<SelectMode> {
  if (mode === 'scaffold' || mode === 'staple') return new Set([...modes, mode]);
  const group: readonly SelectMode[] = MODE_GROUPS.find((group) => (group as readonly SelectMode[]).includes(mode))!;
  return new Set([...modes, mode].filter((m) => m === 'scaffold' || m === 'staple' || group.includes(m)));
}

export type PartKind =
  | Exclude<SelectMode, 'extension' | 'modification' | 'scaffold' | 'staple'>
  | 'extension5p' | 'extension3p' | 'modification5p' | 'modification3p' | 'modificationInt';

/**
 * A strand or a part of one, found by the address of a base:
 * - of a strand, its modifications, and a domain: the 5' end (3' for `modification3p`)
 * - of a crossover or loopout: the 3' end of the domain before it
 * - of an end, or an extension: the end of the domain there. If a strand has an extension, its strand end is the free
 *   end of the extension, and the end of the domain next to it is a domain end.
 * - of an insertion or deletion: its own offset
 */
export interface Part extends Address {
  readonly kind: PartKind;
  /** Only for `modificationInt`: the index of the base in the strand, counted from the 5' end. */
  readonly baseIdx?: number;
}

/** A part, and where it is: at `strand.substrands[substrandIdx]`, or for a crossover, right after that. */
export interface PartOfStrand { readonly part: Part; readonly substrandIdx: number }

/** The same text for the same part. */
export const partKey = ({ kind, helix, forward, offset, baseIdx }: Part): string =>
  `${kind} ${helix} ${forward} ${offset} ${baseIdx ?? ''}`;

export function modeOf(kind: PartKind): SelectMode {
  switch (kind) {
    case 'extension5p': case 'extension3p': return 'extension';
    case 'modification5p': case 'modification3p': case 'modificationInt': return 'modification';
    default: return kind;
  }
}

/** All parts of this strand that can be selected in this mode. */
export function partsOf(strand: Strand, mode: SelectMode): PartOfStrand[] {
  const { substrands, circular } = strand;
  const last = substrands.length - 1;
  const parts: PartOfStrand[] = [];
  const add = (kind: PartKind, { helix, forward, offset }: Address, substrandIdx: number, baseIdx?: number): void => {
    parts.push({ part: { kind, helix, forward, offset, ...(baseIdx !== undefined && { baseIdx }) }, substrandIdx });
  };
  if (mode === 'strand') add('strand', end5p(firstDomain(strand)), 0);
  if (mode === 'modification') {
    if (strand.modification5p) add('modification5p', end5p(firstDomain(strand)), 0);
    if (strand.modification3p) add('modification3p', end3p(lastDomain(strand)), last);
    let start = 0;
    toPieces(strand).forEach(({ substrand, modifications }, i) => {
      // those on loopouts and extensions are not drawn, so they cannot be selected
      if (substrand.type === 'domain') {
        for (const idx of modifications.keys()) add('modificationInt', end5p(firstDomain(strand)), i, start + idx);
      }
      start += dnaLength(substrand);
    });
  }
  substrands.forEach((ss, i) => {
    if (ss.type !== 'domain') return;
    const [at5p, at3p] = [end5p(ss), end3p(ss)];
    const next = i < last ? substrands[i + 1] : circular ? substrands[0] : undefined;
    const extension5p = substrands[i - 1]?.type === 'extension';
    const extension3p = next?.type === 'extension';
    switch (mode) {
      case 'domain': add(mode, at5p, i); break;
      case 'strandEnd5p':
        if (extension5p) add(mode, at5p, i - 1);
        else if (i === 0 && !circular) add(mode, at5p, i);
        break;
      case 'strandEnd3p':
        if (extension3p) add(mode, at3p, i + 1);
        else if (!next) add(mode, at3p, i);
        break;
      case 'domainEnd5p': if (i > 0 || circular) add(mode, at5p, i); break;
      case 'domainEnd3p': if (next) add(mode, at3p, i); break;
      case 'crossover': if (next?.type === 'domain') add(mode, at3p, i); break;
      case 'loopout': if (next?.type === 'loopout') add(mode, at3p, i + 1); break;
      case 'extension':
        if (extension5p) add('extension5p', at5p, i - 1);
        if (extension3p) add('extension3p', at3p, i + 1);
        break;
      case 'deletion': for (const offset of ss.deletions) add(mode, { ...at5p, offset }, i); break;
      case 'insertion': for (const { offset } of ss.insertions) add(mode, { ...at5p, offset }, i); break;
    }
  });
  return parts;
}

/** Finds these parts in the design. Leaves out those that do not exist. */
export function findParts(design: Design, parts: Iterable<Part>): ReadonlyMap<Strand, readonly PartOfStrand[]> {
  const byStrand = new Map<Strand, { readonly keys: Set<string>; readonly modes: Set<SelectMode> }>();
  for (const part of parts) {
    const strand = domainsBetween(design, part.helix, part.forward, part.offset, part.offset + 1)[0]?.strand;
    if (!strand) continue;
    let wanted = byStrand.get(strand);
    if (!wanted) byStrand.set(strand, wanted = { keys: new Set(), modes: new Set() });
    wanted.keys.add(partKey(part));
    wanted.modes.add(modeOf(part.kind));
  }
  const found = new Map<Strand, readonly PartOfStrand[]>();
  for (const [strand, { keys, modes }] of byStrand) {
    const inStrand = [...modes].flatMap((mode) => partsOf(strand, mode)).filter(({ part }) => keys.has(partKey(part)));
    if (inStrand.length > 0) found.set(strand, inStrand);
  }
  return found;
}

/** Whether the select modes allow selecting this strand or parts of it. */
export const isStrandSelectable = (design: Design, modes: ReadonlySet<SelectMode>, strand: Strand): boolean =>
  !isOrigami(design) || modes.has(strand.isScaffold ? 'scaffold' : 'staple');
