// Moving helices so that crossovers between them point straight from one to the other.
//
// Differences from the Dart version:
// - only the helices of one group are moved, the one shown in the side view
//   (https://github.com/UC-Davis-molecular-computing/scadnano/issues/721). The Dart version fails with more than one group.
// - the minor groove angle of the geometry is used, not always 150 degrees
//   (https://github.com/UC-Davis-molecular-computing/scadnano/issues/455)
// - the first helix stays where it is. The Dart version sets its x to its z.
// - an insertion or deletion at the last base of a domain counts at a crossover there, as in relaxing rolls.

import type { Design, Domain, Helix, Position3D } from '../state/design.ts';
import { partKey, partsOf, type Part } from '../state/parts.ts';
import { helixPosition, isOrigami, offset3p, offset5p } from '../state/queries.ts';
import { isClose } from '../state/readDesign.ts';
import type { Helices } from './helices.ts';
import { angleAtEnd, geometryOf, mod360 } from './rolls.ts';

export interface HelixCoordinatesOptions {
  readonly group: string;
  /** Those of other groups are ignored. */
  readonly helices: Helices;
  /** Crossovers to use, at most one for each two consecutive helices. Other parts are ignored. */
  readonly selected: readonly Part[];
  /** Where none is selected, the leftmost crossover of these kinds is used. In a design without a scaffold, of any kind. */
  readonly scaffold: boolean;
  readonly staple: boolean;
}

/** One end of a crossover: the end of a domain. */
interface End { readonly domain: Domain; readonly is5p: boolean }
interface Crossover { readonly top: End; readonly bottom: End; readonly isScaffold: boolean; readonly isSelected: boolean }

const offsetOf = ({ domain, is5p }: End): number => is5p ? offset5p(domain) : offset3p(domain);

/** Does nothing if `setHelixCoordinatesOrProblem` gives a problem. */
export function setHelixCoordinates(design: Design, options: HelixCoordinatesOptions): Design {
  const result = setHelixCoordinatesOrProblem(design, options);
  return typeof result === 'string' ? design : result;
}

/**
 * Takes the helices of a group in their order in the main view. The first one stays where it is. Each other one is put next
 * to the one before it, where the backbone of that one points at the crossover between them, and is turned so that its own
 * backbone there points back. Gives the same design if they already are like that, and a message for the user instead if that is not possible.
 */
export function setHelixCoordinatesOrProblem(design: Design, { group: name, helices: which, selected, scaffold, staple }: HelixCoordinatesOptions): Design | string {
  const group = design.groups.get(name);
  if (!group) return `There is no helix group "${name}".`;
  if (group.grid !== 'none') return `The grid of the helix group "${name}" must be none.`;
  const idxs = group.helicesViewOrder.filter((idx) => which === 'all' || which.includes(idx));
  if (idxs.length < 2) return `There must be at least two helices in the helix group "${name}", and if any helices are selected, at least two selected ones in it.`;

  const between = crossoversBetween(design, idxs, new Set(selected.map(partKey)));
  const ofAnyKind = !isOrigami(design);
  const used: Crossover[] = [];
  for (const [i, crossovers] of between.entries()) {
    const pair = `helices ${idxs[i]} and ${idxs[i + 1]}`;
    const chosen = crossovers.filter(({ isSelected }) => isSelected);
    if (chosen.length > 1) {
      return `You can select at most one crossover between any pair of adjacent helices. But you have selected multiple crossovers between ${pair}. `
        + 'Please select only one, or select none to default to the first crossover between the helices.';
    }
    const allowed = crossovers.filter(({ isScaffold }) => ofAnyKind || (isScaffold ? scaffold : staple));
    const crossover = chosen[0] ?? leftmost(allowed);
    if (!crossover) {
      const kind = crossovers.length === 0 ? '' : scaffold ? 'scaffold ' : 'staple ';
      return `There must be at least one ${kind}crossover between ${pair}.`;
    }
    used.push(crossover);
  }

  const { minorGrooveAngle, helixRadius, interHelixGap } = geometryOf(design, design.helices.get(idxs[0]!)!);
  const distance = 2 * helixRadius + interHelixGap;
  /** The angle of the backbone at an end of a crossover. */
  const angleOf = (helix: Helix, { domain, is5p }: End): number => angleAtEnd(design, helix, domain, is5p) + (domain.forward ? 0 : minorGrooveAngle);
  const positionOf = (helix: Helix): Position3D => helixPosition(helix, 'none', design.geometry);

  const helices = new Map(design.helices);
  used.forEach(({ top, bottom }, i) => {
    const above = helices.get(idxs[i]!)!, below = helices.get(idxs[i + 1]!)!;
    const angle = angleOf(above, top), radians = angle * Math.PI / 180, from = positionOf(above), old = positionOf(below);
    const turn = mod360(angle + 180 - angleOf(below, bottom));
    const x = from.x + distance * Math.sin(radians), y = from.y - distance * Math.cos(radians);
    if ((isClose(turn, 0) || isClose(turn, 360)) && isClose(x, old.x) && isClose(y, old.y)) return;
    helices.set(below.idx, { ...below, roll: mod360(below.roll + turn), position: { x, y, z: old.z } });
  });
  return idxs.every((idx) => helices.get(idx) === design.helices.get(idx)) ? design : { ...design, helices };
}

/** The crossovers between each of these helices and the next one. */
function crossoversBetween(design: Design, idxs: readonly number[], selected: ReadonlySet<string>): readonly (readonly Crossover[])[] {
  const between: Crossover[][] = idxs.slice(1).map(() => []);
  const places = new Map(idxs.map((idx, i) => [idx, i]));
  for (const strand of design.strands) {
    for (const { part, substrandIdx } of partsOf(strand, 'crossover')) {
      const before: End = { domain: strand.substrands[substrandIdx] as Domain, is5p: false };
      const after: End = { domain: strand.substrands[(substrandIdx + 1) % strand.substrands.length] as Domain, is5p: true };
      const from = places.get(before.domain.helix), to = places.get(after.domain.helix);
      if (from === undefined || to === undefined || Math.abs(from - to) !== 1) continue;
      const [top, bottom] = from < to ? [before, after] : [after, before];
      between[Math.min(from, to)]!.push({ top, bottom, isScaffold: strand.isScaffold, isSelected: selected.has(partKey(part)) });
    }
  }
  return between;
}

/** The crossover with the smallest offset on the helix that comes first. */
const leftmost = (crossovers: readonly Crossover[]): Crossover | undefined =>
  crossovers.toSorted((a, b) => offsetOf(a.top) - offsetOf(b.top))[0];
