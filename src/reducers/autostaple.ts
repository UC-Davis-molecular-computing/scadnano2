// Replacing all staples by long ones along the whole scaffold, with crossovers wherever they fit, to be cut by nicks later.
// The rules are those of cadnano2 (https://github.com/douglaslab/cadnano2, autoStaple in model/parts/part.py), by Shawn Douglas,
// Nick Conway, Jonathan deWerd and others, from which the Python and Dart versions of scadnano were translated. Its license is in
// public/LICENSE-cadnano2.txt. The only difference from cadnano2 in where crossovers go is that it overlooks some crossovers of scaffold domains
// of a single base. Unlike in the other two,
// - staples get the complement of the scaffold's DNA. There they get the same bases as the scaffold, always from the left end
//   of the helix.
// - staples get the scaffold's insertions too, not only its deletions
// - only crossovers of the scaffold keep those of staples away, as in cadnano2. The others also take the left end of the
//   scaffold for one.
// - where the scaffold ends just at the position of a crossover, staples are joined there, as in cadnano2. The others give an
//   error if the scaffold is on the left of the position, and do not join them if it is on the right.
// - helices without scaffold, helix groups, any helix numbers, and loopouts and extensions are fine
// - on a square grid, the scaffold can go in either direction on any helix. The Dart version expects it to go forward on
//   helices with even numbers.

import { createStrand } from '../state/createDesign.ts';
import type { Color, Design, Domain, Helix, Strand } from '../state/design.ts';
import { domainsByHelix, domainsOf, end5p, helixIdxsByGroup } from '../state/queries.ts';
import { assignDnaComplementsFromBoundStrands } from './dna.ts';

/** The remainder of `x / n`, in [0, n) also for negative `x`. */
const mod = (x: number, n: number): number => ((x % n) + n) % n;

/** After how many bases the crossover positions repeat. */
const PERIOD = { square: 32, honeycomb: 21 } as const;
/**
 * Where the neighbors of a helix with a forward scaffold are, and the offset left of the crossovers of staples to them, within
 * a period. From squarepart.py and honeycombpart.py of cadnano2.
 */
const NEIGHBORS = {
  square: [{ h: 1, v: 0, left: 31 }, { h: 0, v: 1, left: 23 }, { h: -1, v: 0, left: 15 }, { h: 0, v: -1, left: 7 }],
  honeycomb: [{ h: 1, v: 0, left: 6 }, { h: 0, v: -1, left: 13 }, { h: -1, v: 0, left: 20 }],
} as const;

/** The scaffold on one helix, from left to right. */
interface Scaffold {
  readonly helix: Helix;
  readonly forward: boolean;
  readonly domains: readonly Domain[];
  /** The offsets at the ends of domains where the scaffold continues, usually by a crossover. */
  readonly joined: ReadonlySet<number>;
}

/** A domain of a staple, and the domain after it. */
interface Piece { readonly domain: Domain; next?: Piece; hasPrevious?: true }

/** Where the scaffold is, or why there can be no staples for it. */
function findScaffold(design: Design): ReadonlyMap<number, Scaffold> | string {
  if (!design.strands.some(({ isScaffold }) => isScaffold)) return 'The design has no scaffold strand. To make a strand a scaffold, right-click it.';
  const found = new Map<number, Scaffold>();
  for (const [idx, all] of domainsByHelix(design)) {
    const onHelix = all.filter(({ strand }) => strand.isScaffold);
    if (onHelix.length === 0) continue;
    const helix = design.helices.get(idx)!, { grid } = design.groups.get(helix.group)!, { forward } = onHelix[0]!.domain;
    if ((grid !== 'square' && grid !== 'honeycomb') || !helix.gridPosition) {
      return `Staples can only be added on a square or honeycomb grid, but helix ${idx} is not on one.`;
    }
    if (onHelix.some(({ domain }) => domain.forward !== forward)) return `The scaffold goes in both directions on helix ${idx}.`;
    const { h, v } = helix.gridPosition;
    if (grid === 'honeycomb' && forward !== (mod(h + v, 2) === 0)) {
      return `On a honeycomb grid, the scaffold must go forward on helices whose grid position has an even sum and in reverse on the others, but it goes `
        + `${forward ? 'forward' : 'in reverse'} on helix ${idx}, which is at (${h}, ${v}).`;
    }
    const joined = new Set<number>();
    for (const { domain, strand } of onHelix) {
      const { substrands, circular } = strand, i = substrands.indexOf(domain);
      const continues = (j: number) => circular || (substrands[j] && substrands[j].type !== 'extension');
      if (continues(domain.forward ? i - 1 : i + 1)) joined.add(domain.start);
      if (continues(domain.forward ? i + 1 : i - 1)) joined.add(domain.end - 1);
    }
    found.set(idx, { helix, forward, domains: onHelix.map(({ domain }) => domain), joined });
  }
  return found;
}

/** The stretches of a helix with scaffold, as offsets from `start` to before `end`. */
function stretches({ domains }: Scaffold): { start: number; end: number }[] {
  const found: { start: number; end: number }[] = [];
  for (const { start, end } of domains) {
    const last = found.at(-1);
    if (last?.end === start) last.end = end;
    else found.push({ start, end });
  }
  return found;
}

/** Replaces the staples of the design as said at the top. Does nothing if `autostapleOrProblem` gives a problem. */
export function autostaple(design: Design, nextStapleColor: () => Color): Design {
  const result = autostapleOrProblem(design, nextStapleColor);
  return typeof result === 'string' ? design : result;
}

/** The design with the new staples, or why there can be none, to show to the user. */
export function autostapleOrProblem(design: Design, nextStapleColor: () => Color): Design | string {
  const scaffold = findScaffold(design);
  if (typeof scaffold === 'string') return scaffold;
  const covered = new Map([...scaffold].map(([idx, on]) => [idx, stretches(on)]));
  /** Whether there is scaffold at `left` and right of it, with at least one more base at each side. */
  const isInside = (idx: number, left: number) => covered.get(idx)!.some(({ start, end }) => start < left && left + 2 < end);
  const isCovered = (idx: number, offset: number) => covered.get(idx)!.some(({ start, end }) => start <= offset && offset < end);

  /** Pairs of helices next to each other, the one with a forward scaffold first, and the offsets left of possible crossovers between them. */
  const pairs: { readonly from: number; readonly to: number; readonly lefts: readonly number[] }[] = [];
  for (const [group, idxs] of helixIdxsByGroup(design)) {
    const { grid } = design.groups.get(group)!;
    if (grid !== 'square' && grid !== 'honeycomb') continue;
    const at = new Map(idxs.flatMap((idx) => {
      const { gridPosition } = design.helices.get(idx)!;
      return gridPosition && scaffold.has(idx) ? [[`${gridPosition.h} ${gridPosition.v}`, idx]] : [];
    }));
    for (const from of at.values()) {
      const { helix, forward } = scaffold.get(from)!, { h, v } = helix.gridPosition!;
      if (!forward) continue;
      for (const { h: dh, v: dv, left } of NEIGHBORS[grid]) {
        const to = at.get(`${h + dh} ${v + dv}`);
        if (to === undefined || scaffold.get(to)!.forward) continue;
        const lefts: number[] = [], first = covered.get(from)![0]!.start - 1, last = covered.get(from)!.at(-1)!.end - 1;
        for (let offset = first + mod(left - first, PERIOD[grid]); offset <= last; offset += PERIOD[grid]) lefts.push(offset);
        pairs.push({ from, to, lefts });
      }
    }
  }

  // Where new crossovers go in the middle of the scaffold: not near one of the scaffold, nor where only one base would be
  // left at its end, or if the scaffold crosses over at that end, only two (or three on the left). Like cadnano2, this looks
  // for crossovers of the scaffold only on the helix on which staples go forward.
  const cuts = new Map([...covered].map(([idx, all]) => [idx, new Set(all.map(({ start }) => start))]));
  for (const { from, to, lefts } of pairs) {
    const { joined } = scaffold.get(to)!;
    for (const left of lefts) {
      if (!isInside(from, left) || !isInside(to, left) || joined.has(left - 4) || joined.has(left + 5)) continue;
      if ([-1, -2].some((d) => joined.has(left + d) && !isCovered(to, left + d - 1))) continue;
      if (joined.has(left + 2) && !isCovered(to, left + 3)) continue;
      cuts.get(from)!.add(left + 1);
      cuts.get(to)!.add(left + 1);
    }
  }

  const pieces: Piece[] = [], byStart = new Map<string, Piece>(), byLast = new Map<string, Piece>();
  for (const [helix, { forward, domains }] of scaffold) {
    const deletions = domains.flatMap((domain) => domain.deletions), insertions = domains.flatMap((domain) => domain.insertions);
    for (const stretch of covered.get(helix)!) {
      const starts = [...cuts.get(helix)!].filter((offset) => stretch.start <= offset && offset < stretch.end).sort((a, b) => a - b);
      starts.forEach((start, i) => {
        const end = starts[i + 1] ?? stretch.end, isHere = (offset: number) => start <= offset && offset < end;
        const piece: Piece = { domain: {
          type: 'domain', helix, forward: !forward, start, end, unknownFields: {},
          deletions: deletions.filter(isHere), insertions: insertions.filter(({ offset }) => isHere(offset)),
        } };
        pieces.push(piece);
        byStart.set(`${helix} ${start}`, piece);
        byLast.set(`${helix} ${end - 1}`, piece);
      });
    }
  }

  // Also where the scaffold ends on both helices just at the position of a crossover. Staples go in reverse on `from`.
  const join = (before: Piece | undefined, after: Piece | undefined) => {
    if (!before || !after) return;
    before.next = after;
    after.hasPrevious = true;
  };
  for (const { from, to, lefts } of pairs) {
    for (const left of lefts) {
      join(byLast.get(`${to} ${left}`), byLast.get(`${from} ${left}`));
      join(byStart.get(`${from} ${left + 1}`), byStart.get(`${to} ${left + 1}`));
    }
  }

  const staples: Strand[] = [], done = new Set<Piece>();
  // circles, which have no first piece, are what is left at the end
  for (const first of [...pieces.filter((piece) => !piece.hasPrevious), ...pieces]) {
    if (done.has(first)) continue;
    const substrands: Domain[] = [];
    let piece: Piece | undefined = first;
    for (; piece && !done.has(piece); piece = piece.next) {
      done.add(piece);
      substrands.push(piece.domain);
    }
    staples.push(createStrand({ substrands, circular: piece !== undefined, color: nextStapleColor() }));
  }
  const stapled = { ...design, strands: [...design.strands.filter(({ isScaffold }) => isScaffold), ...staples] };
  return assignDnaComplementsFromBoundStrands(stapled, staples.map((staple) => end5p(domainsOf(staple)[0]!)));
}
