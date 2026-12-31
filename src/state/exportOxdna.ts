// Exports to oxDNA and oxView, which place every base of a design in 3D. As the Dart version writes them, except that
// - bases that are not known are T, also in strands where others are known;
// - for oxView, both bases of a pair say so, each base of an insertion pairs with the one across from it, and strands can
//   be exported without those they are bound to;
// - a loopout between two bases at the same place, as in a hairpin, is a circle past the end of the helix;
// - a3 points from the 3' to the 5' end also in loopouts and 3' extensions, where the Dart version has the opposite;
// - where the strands of a helix have different insertions or deletions, there is room for the one with most bases;
// - a domain without bases is refused only next to a loopout or extension, which need its place.

import { IllegalDesignError, WILDCARD, type Design, type Domain, type Helix, type Strand } from './design.ts';
import { overlappingDomains } from './pairing.ts';
import { dnaLength, helixPosition, strandDnaLength } from './queries.ts';

type Vector = readonly [x: number, y: number, z: number];

const add = (a: Vector, b: Vector): Vector => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const times = (a: Vector, by: number): Vector => [a[0] * by, a[1] * by, a[2] * by];
const minus = (a: Vector): Vector => times(a, -1);
const dot = (a: Vector, b: Vector): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vector, b: Vector): Vector => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vector): Vector => times(a, 1 / Math.hypot(...a));
/** Turned clockwise, seen from the tip of `axis`, which has length 1. */
function rotate(a: Vector, degrees: number, axis: Vector): Vector {
  const angle = degrees * Math.PI / 180, cos = Math.cos(angle);
  return add(add(times(a, cos), times(axis, dot(axis, a) * (1 - cos))), times(cross(axis, a), -Math.sin(angle)));
}

/** oxDNA's unit of length is 0.8518 nm. */
const PER_NM = 1 / 0.8518;
/** Between the center of the helix and the center of mass of a base, in oxDNA's unit. */
const BASE_DISTANCE = 0.6;
/** Between the bases of a loopout that is a circle, in oxDNA's unit. */
const LOOPOUT_STEP = 0.8;
/** oxView takes 0, which is black, for no color. */
const NEARLY_BLACK = 0x000001;
/** Degrees by which oxDNA turns the backbone away from the base. */
const GROOVE_GAMMA = 20;

interface Nucleotide {
  readonly base: string;
  /** On the axis of the helix. */
  readonly center: Vector;
  /** From the base to the backbone. */
  readonly normal: Vector;
  /** From the 5' to the 3' end, reversed. */
  readonly forward: Vector;
}

const centerOfMass = ({ center, normal }: Nucleotide): Vector => add(center, times(normal, BASE_DISTANCE));

interface System {
  /** From the 5' to the 3' end of each strand. */
  readonly strands: readonly { readonly strand: Strand; readonly nucleotides: readonly Nucleotide[]; readonly firstId: number }[];
  /** The ids of the bases at each offset of a domain, from left to right. */
  readonly idsAt: ReadonlyMap<Domain, ReadonlyMap<number, readonly number[]>>;
  /** The side of the cube around them. */
  readonly boxSide: number;
}

/** The axis of a helix, and which way the backbone of its forward strand points at the smallest offset. */
function helixVectors(design: Design, helix: Helix): { origin: Vector; along: Vector; normal: Vector } {
  const group = design.groups.get(helix.group)!, geometry = group.geometry ?? design.geometry;
  let x: Vector = [1, 0, 0], y: Vector = [0, 1, 0], z: Vector = [0, 0, 1];
  [x, z] = [rotate(x, -group.yaw, y), rotate(z, -group.yaw, y)];
  [y, z] = [rotate(y, group.pitch, x), rotate(z, group.pitch, x)];
  [x, y] = [rotate(x, -group.roll, z), rotate(y, -group.roll, z)];
  const at = helixPosition(helix, group.grid, geometry), { position } = group;
  // in a grid, offset 0 of every helix is at the same height
  const inGroup = add(add(times(x, at.x), times(y, at.y)), times(z, group.grid === 'none' ? at.z : 0));
  return { origin: times(add(inGroup, [position.x, position.y, position.z]), PER_NM), along: z, normal: rotate(minus(y), -helix.roll, z) };
}

/**
 * For each offset of a helix from its smallest one, how many bases the insertions and deletions up to there add. If they
 * differ between the domains at an offset, the one with most bases counts.
 */
function addedBases(design: Design, strands: readonly Strand[]): ReadonlyMap<number, readonly number[]> {
  // -2 where there is no domain
  const added = new Map([...design.helices.values()].map((helix) => [helix.idx, new Array<number>(helix.maxOffset - helix.minOffset).fill(-2)]));
  for (const { substrands } of strands) {
    for (const ss of substrands) {
      if (ss.type !== 'domain') continue;
      const { minOffset } = design.helices.get(ss.helix)!, ofHelix = added.get(ss.helix)!;
      const here = new Array<number>(ss.end - ss.start).fill(0);
      for (const { offset, length } of ss.insertions) here[offset - ss.start] = length;
      for (const offset of ss.deletions) here[offset - ss.start] = -1;
      here.forEach((length, i) => { ofHelix[ss.start - minOffset + i] = Math.max(ofHelix[ss.start - minOffset + i]!, length); });
    }
  }
  for (const ofHelix of added.values()) {
    let sum = 0;
    ofHelix.forEach((length, i) => { ofHelix[i] = sum += length === -2 ? 0 : length; });
  }
  return added;
}

/** The bases of a loopout from one base to another, on a line, or on a circle if they are at the same place. */
function placeLoopout(letters: readonly string[], before: Nucleotide, after: Nucleotide): Nucleotide[] {
  const line = add(after.center, minus(before.center)), parts = letters.length + 1;
  if (Math.hypot(...line) > 1e-6) {
    const forward = minus(unit(line)), normal = unit(cross(Math.abs(forward[0]) > 0.999 ? [0, 1, 0] : [1, 0, 0], line));
    return letters.map((base, k) => ({ base, forward, normal, center: add(before.center, times(line, (k + 1) / parts)) }));
  }
  // starting and ending at that place, with the backbone outside
  const onward = minus(before.forward), aside = before.normal, radius = parts * LOOPOUT_STEP / (2 * Math.PI);
  return letters.map((base, k) => {
    const angle = 2 * Math.PI * (k + 1) / parts, cos = Math.cos(angle), sin = Math.sin(angle);
    const normal = add(times(onward, -cos), times(aside, sin));
    return {
      base, normal, forward: minus(add(times(onward, sin), times(aside, cos))),
      center: add(before.center, times(add(onward, normal), radius)),
    };
  });
}

function placeStrands(design: Design, strands: readonly Strand[]): System {
  const added = addedBases(design, strands);
  const vectors = new Map([...design.helices.values()].map((helix) => [helix.idx, helixVectors(design, helix)]));
  const idsAt = new Map<Domain, ReadonlyMap<number, readonly number[]>>();

  /** From the 5' end, and the offset of each. */
  const placeDomain = (domain: Domain, bases: string): { nucleotides: Nucleotide[]; offsets: number[] } => {
    const helix = design.helices.get(domain.helix)!, { origin, along, normal } = vectors.get(domain.helix)!;
    const { basesPerTurn, risePerBasePair, minorGrooveAngle } = design.groups.get(helix.group)!.geometry ?? design.geometry;
    // oxDNA turns it back
    const first = rotate(normal, domain.forward ? GROOVE_GAMMA : -minorGrooveAngle - GROOVE_GAMMA, along);
    const forward = domain.forward ? minus(along) : along;
    const deletions = new Set(domain.deletions), insertions = new Map(domain.insertions.map(({ offset, length }) => [offset, length]));
    const nucleotides: Nucleotide[] = [], offsets: number[] = [];
    for (let offset = domain.start; offset < domain.end; offset++) {
      if (deletions.has(offset)) continue;
      const shift = added.get(domain.helix)![offset - helix.minOffset]!;
      // the bases of an insertion are on the left of the base at the offset
      for (let place = offset + shift - (insertions.get(offset) ?? 0); place <= offset + shift; place++) {
        nucleotides.push({
          base: bases[domain.forward ? nucleotides.length : bases.length - 1 - nucleotides.length]!, forward,
          center: add(origin, times(along, place * risePerBasePair * PER_NM)),
          normal: rotate(first, -360 / basesPerTurn * (place - helix.minOffset), along),
        });
        offsets.push(offset);
      }
    }
    return domain.forward ? { nucleotides, offsets } : { nucleotides: nucleotides.reverse(), offsets: offsets.reverse() };
  };

  let nextId = 0;
  const placed = strands.map((strand) => {
    const bases = strand.substrands.map((ss) => (ss.dnaSequence ?? '').replaceAll(WILDCARD, 'T').padEnd(dnaLength(ss), 'T'));
    const domains = strand.substrands.map((ss, i) => {
      if (ss.type !== 'domain') return undefined;
      const neighbors = [strand.substrands[i - 1], strand.substrands[i + 1]];
      if (dnaLength(ss) === 0 && (strandDnaLength(strand) === 0 || neighbors.some((other) => other && other.type !== 'domain'))) {
        throw new IllegalDesignError(`Every base of the domain on helix ${ss.helix} from offset ${ss.start} to ${ss.end} is deleted.`);
      }
      return placeDomain(ss, bases[i]!);
    });
    const firstId = nextId;
    const nucleotides = strand.substrands.flatMap((ss, i): Nucleotide[] => {
      const letters = [...bases[i]!], before = domains[i - 1]?.nucleotides.at(-1), after = domains[i + 1]?.nucleotides[0];
      let result: Nucleotide[];
      if (ss.type === 'domain') {
        const { nucleotides, offsets } = domains[i]!, ids = new Map<number, number[]>();
        offsets.forEach((offset, k) => {
          if (!ids.has(offset)) ids.set(offset, []);
          ids.get(offset)![ss.forward ? 'push' : 'unshift'](nextId + k);
        });
        idsAt.set(ss, ids);
        result = nucleotides;
      } else if (ss.type === 'loopout') {
        result = placeLoopout(letters, before!, after!);
      } else {
        // straight away from the helix
        const { center, normal, forward } = (after ?? before)!;
        result = letters.map((base, k) => ({
          base, normal: forward, forward: after ? normal : minus(normal), center: add(center, times(normal, after ? letters.length - k : k + 1)),
        }));
      }
      nextId += result.length;
      return result;
    });
    return { strand, nucleotides, firstId };
  });

  const sides = [0, 1, 2].map((axis) => {
    let [min, max] = [Infinity, -Infinity];
    for (const { nucleotides } of placed) for (const { center } of nucleotides) [min, max] = [Math.min(min, center[axis]!), Math.max(max, center[axis]!)];
    return max - min;
  });
  // some room, and large enough that oxView draws all crossovers; with no bases at all there is nothing to hold, and
  // the Dart version writes 1 there
  const empty = placed.every(({ nucleotides }) => nucleotides.length === 0);
  return { strands: placed, idsAt, boxSide: empty ? 1 : 1.5 * (Math.max(...sides) + 5) };
}

/** The ids of the bases before (5') and after (3') the one at `index`, if there are any. */
function neighbors({ strand, nucleotides, firstId }: System['strands'][number], index: number): { n5?: number; n3?: number } {
  const last = nucleotides.length - 1;
  return {
    ...index > 0 ? { n5: firstId + index - 1 } : strand.circular ? { n5: firstId + last } : {},
    ...index < last ? { n3: firstId + index + 1 } : strand.circular ? { n3: firstId } : {},
  };
}

/** The .dat and .top files of oxDNA. */
export function writeOxdna(design: Design, strands: readonly Strand[]): { dat: string; top: string } {
  const system = placeStrands(design, strands), side = system.boxSide;
  const dat = ['t = 0', `b = ${side} ${side} ${side}`, 'E = 0 0 0'], top: string[] = [];
  system.strands.forEach((placed, i) => placed.nucleotides.forEach((nucleotide, k) => {
    const { n5 = -1, n3 = -1 } = neighbors(placed, k);
    top.push(`${i + 1} ${nucleotide.base} ${n3} ${n5}`);
    // the last six are the velocity and the angular velocity
    dat.push([...centerOfMass(nucleotide), ...minus(nucleotide.normal), ...nucleotide.forward, 0, 0, 0, 0, 0, 0].join(' '));
  }));
  return { dat: dat.join('\n') + '\n', top: [`${top.length} ${strands.length}`, ...top].join('\n') + '\n' };
}

const COMPLEMENT: Readonly<Record<string, string>> = { A: 'T', T: 'A', C: 'G', G: 'C' };

/** An .oxview file. */
export function writeOxview(design: Design, strands: readonly Strand[]): string {
  const { strands: placed, idsAt, boxSide } = placeStrands(design, strands);
  const known = placed.flatMap(({ strand }) => strand.substrands.flatMap((ss) => [...(ss.dnaSequence ?? '').padEnd(dnaLength(ss), WILDCARD)]));
  const canPair = (a: string, b: string): boolean => a === WILDCARD || b === WILDCARD || COMPLEMENT[a.toUpperCase()] === b.toUpperCase();
  const pairOf = new Map<number, number>();
  for (const helix of design.helices.keys()) {
    for (const [forward, reverse] of overlappingDomains(design, helix)) {
      const [ids, others] = [idsAt.get(forward), idsAt.get(reverse)];
      if (!ids || !others) continue;
      for (const [offset, here] of ids) {
        const across = others.get(offset) ?? [];
        // the last one is at the offset itself, and those of an insertion on its left
        for (let k = 1; k <= Math.min(here.length, across.length); k++) {
          const [a, b] = [here.at(-k)!, across.at(-k)!];
          if (canPair(known[a]!, known[b]!)) pairOf.set(a, b).set(b, a);
        }
      }
    }
  }
  return JSON.stringify({
    box: [boxSide, boxSide, boxSide],
    date: new Date().toISOString(),
    systems: [{
      id: 0,
      strands: placed.map((one, i) => ({
        id: i + 1, class: 'NucleicAcidStrand', end5: one.firstId, end3: one.firstId + one.nucleotides.length - 1,
        monomers: one.nucleotides.map((nucleotide, k) => {
          const id = one.firstId + k, bp = pairOf.get(id);
          return {
            id, p: centerOfMass(nucleotide), a1: minus(nucleotide.normal), a3: nucleotide.forward, class: 'DNA', type: nucleotide.base, cluster: 1,
            ...neighbors(one, k), color: parseInt(one.strand.color.slice(1), 16) || NEARLY_BLACK, ...bp === undefined ? {} : { bp },
          };
        }),
      })),
    }],
    forces: [],
    selections: [],
  });
}
