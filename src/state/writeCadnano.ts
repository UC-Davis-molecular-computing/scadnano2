// Writes designs in the format of cadnano version 2, as the Dart version does, with these differences:
// - Crossovers from a forward domain to another one are linked in both directions. In the Dart version, the link back is at a
//   wrong base.
// - Circular strands are closed also when the numbers of the helices are not 0, 1, 2...
// - The length of the helices always tells which of the two grids it is.
// - Paranemic crossovers are possible between all rows. Cadnano has no rule about them, and its own files have such ones.
// - Helices are moved if cadnano could not have them where they are. See positionsFor.
// - Scaffolds of other colors than the usual one keep them, in the field that cadnano has for them since version 2.4.11.
// - Helices are in the order in which they are shown, not in that of the design.
// - Designs that cadnano would not read, or would read as something else, are refused.
// The format: https://github.com/UC-Davis-molecular-computing/scadnano-python-package/blob/main/misc/cadnano-format-specs/v2.txt

import { IllegalDesignError, SCAFFOLD_COLOR, type Design, type Domain, type GridPosition, type Strand } from './design.ts';

interface Base { readonly helix: number; readonly offset: number; readonly forward: boolean }
interface VirtualHelix {
  readonly num: number;
  readonly row: number;
  readonly col: number;
  readonly scaf: number[][];
  readonly loop: number[];
  readonly skip: number[];
  readonly stap: number[][];
  readonly stap_colors: number[][];
  scaf_colors?: number[][];
  readonly scafLoop: readonly number[];
  readonly stapLoop: readonly number[];
}

/**
 * Throws an IllegalDesignError if cadnano can't have such a design. CanDo needs a file without `whitespace`, also in the
 * name.
 */
export function writeCadnano(design: Design, name: string, whitespace = true): string {
  if (design.helices.size === 0) throw new IllegalDesignError('A design without helices cannot be exported to cadnano v2.');
  const length = lengthFor(design), helices = new Map([...positionsFor(design)].map(([idx, position]) => [idx, blank(idx, position, length)]));
  const changes: Changes = new Map([...helices.keys()].map((idx) => [idx, new Map()]));
  for (const strand of design.strands) place(helices, changes, strand);
  const vstrands = [...helices.values()];
  if (!whitespace) return JSON.stringify({ name, vstrands }).replace(/\s+/g, '');
  const lines = vstrands.map((helix) => Object.entries(helix).map(([key, value]) => `   ${JSON.stringify(key)}: ${JSON.stringify(value)}`).join(',\n'));
  return `{\n "name": ${JSON.stringify(name)},\n "vstrands": [${lines.map((fields) => `\n  {\n${fields}\n  }`).join(',')}\n ]\n}\n`;
}

/** The length that all helices get: a multiple of 32 on the square grid, and of 21 on the honeycomb grid, but not of both. */
function lengthFor(design: Design): number {
  const grids = new Set([...design.groups.values()].map(({ grid }) => grid));
  if (grids.size > 1) throw new IllegalDesignError('Designs with helix groups can be exported to cadnano v2 only if all groups have the same grid.');
  const [grid] = grids;
  if (grid !== 'square' && grid !== 'honeycomb') throw new IllegalDesignError('Only designs on the square or honeycomb grid can be exported to cadnano v2.');
  const [step, other] = grid === 'square' ? [32, 21] : [21, 32];
  let length = step;
  for (const { maxOffset } of design.helices.values()) length = Math.max(length, Math.ceil(maxOffset / step) * step);
  return length % other === 0 ? length + step : length;
}

/**
 * Where the helices are in cadnano. They stay where they are unless
 * - their row or column is negative,
 * - they are where a helix of another group is; then the whole group moves to the right of the groups before it, or
 * - they are all in places for helices of the other parity, on the square grid, where moving by one column mends that.
 *   Cadnano draws the scaffold forward where the sum of row and column is even, whatever the number of the helix.
 */
function positionsFor({ groups, helices }: Design): Map<number, GridPosition> {
  const positions = new Map<number, GridPosition>(), taken = new Set<string>(), key = ({ h, v }: GridPosition) => `${h} ${v}`;
  const up = (n: number) => n + (n & 1); // to an even number, which changes neither directions nor the shape of a honeycomb
  let right = 0;
  for (const { grid, helicesViewOrder } of groups.values()) {
    const own = helicesViewOrder.map((idx) => {
      const at = helices.get(idx)!.gridPosition;
      if (!at) throw new IllegalDesignError(`Helix ${idx} has no grid position, which cadnano v2 needs.`);
      return { idx, at };
    });
    if (own.length === 0) continue;
    const isOdd = ({ idx, at }: (typeof own)[number]) => (idx + at.h + at.v) % 2 !== 0, allOdd = own.every(isOdd);
    const wrong = own.find(isOdd);
    if (wrong && !(allOdd && grid === 'square')) {
      const { idx, at } = wrong;
      throw new IllegalDesignError('In cadnano v2, helices with even numbers must be where the sum of row and column is even, and those with odd numbers '
        + `where it is odd. Helix ${idx} is at grid position (${at.h}, ${at.v}).`);
    }
    const left = Math.min(...own.map(({ at }) => at.h)), top = Math.min(...own.map(({ at }) => at.v));
    const one = wrong ? 1 : 0, down = up(Math.max(0, -top));
    let across = one + up(Math.max(0, -left - one));
    const moved = ({ h, v }: GridPosition): GridPosition => ({ h: h + across, v: v + down });
    if (own.some(({ at }) => taken.has(key(moved(at))))) across += up(Math.max(0, right + 2 - (left + across)));
    for (const { idx, at } of own) {
      const to = moved(at);
      positions.set(idx, to);
      taken.add(key(to));
      right = Math.max(right, to.h);
    }
  }
  // In the order in which they are shown, which importing keeps.
  return positions;
}

function blank(num: number, { h: col, v: row }: GridPosition, length: number): VirtualHelix {
  const none = () => Array.from({ length }, () => [-1, -1, -1, -1]), zeros = () => Array.from({ length }, () => 0);
  return { num, row, col, scaf: none(), loop: zeros(), skip: zeros(), stap: none(), stap_colors: [], scafLoop: [], stapLoop: [] };
}

/** For each helix and offset that has a strand, how many bases are inserted there, or -1 if it is deleted. */
type Changes = ReadonlyMap<number, Map<number, number>>;

function place(helices: ReadonlyMap<number, VirtualHelix>, changes: Changes, strand: Strand) {
  const domains = strand.substrands.map((ss) => {
    if (ss.type !== 'domain') throw new IllegalDesignError('Designs with loopouts or extensions cannot be exported to cadnano v2, which does not have them.');
    checkDomain(ss, strand.isScaffold);
    return ss;
  });
  const bases = domains.flatMap(basesOf), kind = strand.isScaffold ? 'scaf' : 'stap', none = [-1, -1];
  bases.forEach(({ helix, offset }, i) => {
    const link = (base: Base | undefined) => base ? [base.helix, base.offset] : none;
    const before = bases[i - 1] ?? (strand.circular ? bases.at(-1) : undefined), after = bases[i + 1] ?? (strand.circular ? bases[0] : undefined);
    if (!isReadable(bases[i]!, before, after)) {
      throw new IllegalDesignError(`The domain at offset ${offset} of helix ${helix} has only one base, which cadnano v2 can read only at the end of a strand, `
        + 'next to a crossover to another helix.');
    }
    helices.get(helix)![kind][offset] = [...link(before), ...link(after)];
  });
  for (const { helix, forward, start, end, insertions, deletions } of domains) {
    const virtualHelix = helices.get(helix)!, { loop, skip, stap_colors } = virtualHelix;
    for (const { offset, length } of insertions) loop[offset] = length;
    for (const offset of deletions) skip[offset] = -1;
    // both strands of a helix share them in cadnano
    const inserted = new Map(insertions.map(({ offset, length }) => [offset, length])), deleted = new Set(deletions), onHelix = changes.get(helix)!;
    for (let offset = start; offset < end; offset++) {
      const change = deleted.has(offset) ? -1 : inserted.get(offset) ?? 0, other = onHelix.get(offset) ?? change;
      if (other !== change) {
        throw new IllegalDesignError('In cadnano v2, both strands at a base have the same insertion or deletion. '
          + `At offset ${offset} of helix ${helix}, they are different.`);
      }
      onHelix.set(offset, change);
    }
    const color = [forward ? start : end - 1, parseInt(strand.color.slice(1), 16)];
    if (!strand.isScaffold) stap_colors.push(color);
    else if (strand.color !== SCAFFOLD_COLOR) (virtualHelix.scaf_colors ??= []).push(color);
  }
}

/** From the 5' end to the 3' end. */
function basesOf({ helix, forward, start, end }: Domain): Base[] {
  return Array.from({ length: end - start }, (_, i) => ({ helix, forward, offset: forward ? start + i : end - 1 - i }));
}

/**
 * Whether cadnano can read this base, between these on its strand. It finds the ends of domains one by one, and needs two
 * for each, but finds only one for most domains of one base.
 */
function isReadable(base: Base, before: Base | undefined, after: Base | undefined): boolean {
  const follows = (a: Base, b: Base) => a.helix === b.helix && b.offset - a.offset === (a.forward ? 1 : -1);
  if ((before && follows(before, base)) || (after && follows(base, after))) return true;
  const only = before && after ? undefined : before ?? after;
  return only !== undefined && only.helix !== base.helix;
}

function checkDomain({ helix, forward, start, end }: Domain, isScaffold: boolean) {
  const where = `The domain on helix ${helix} from offset ${start} to ${end} goes`;
  if (start < 0) throw new IllegalDesignError(`${where} to negative offsets, which cadnano v2 does not have.`);
  if (forward !== (isScaffold === (helix % 2 === 0))) {
    throw new IllegalDesignError('In cadnano v2, scaffolds go forward on helices with even numbers and in reverse on those with odd numbers, and staples the '
      + `other way around. ${where} ${forward ? 'forward' : 'in reverse'}, in a ${isScaffold ? 'scaffold' : 'staple'}.`);
  }
}
