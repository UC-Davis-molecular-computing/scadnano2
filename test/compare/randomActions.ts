import type { Action, EditAction } from '../../src/actions.ts';
import type { AppState } from '../../src/state/appState.ts';
import { domainsOf, end3p, end5p, type DomainEnd } from '../../src/state/queries.ts';

/** Random numbers that are the same every time for the same seed. */
export function createRandom(seed: number): (below: number) => number {
  let state = seed;
  return (below) => { // mulberry32
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) % below;
  };
}

/** An action that makes sense for the current design, or undefined if this kind of action is not possible. */
export function randomAction(state: AppState, random: (below: number) => number): Action | undefined {
  const { undoRedo } = state;
  const design = state.design!;
  const pick = <T>(items: readonly T[]): T | undefined => items[random(items.length || 1)];
  const strand = pick(design.strands);
  const kind = random(100);
  if (kind < 8) return undoRedo.undo.length > 0 ? { type: 'undo', times: 1 + random(Math.min(3, undoRedo.undo.length)) } : undefined;
  if (kind < 14) return undoRedo.redo.length > 0 ? { type: 'redo', times: 1 + random(Math.min(3, undoRedo.redo.length)) } : undefined;
  if (kind < 18) return pick([...design.helices.keys()].map((helix): EditAction => ({ type: 'removeHelix', helix })));
  if (kind < 24) {
    const entry = pick([...design.groups]);
    if (!entry) return undefined;
    const [group, { grid }] = entry;
    return grid === 'none'
      ? { type: 'addHelix', group, position: { x: random(100) / 4, y: random(100) / 4, z: 0 } }
      : { type: 'addHelix', group, gridPosition: { h: random(40) - 20, v: random(40) + 60 } };
  }
  if (!strand) return undefined;
  if (kind < 55) {
    const domain = pick(domainsOf(strand))!;
    if (domain.end - domain.start < 2) return undefined;
    const offset = domain.start + 1 + random(domain.end - domain.start - 1);
    return { type: 'nick', helix: domain.helix, forward: domain.forward, offset };
  }
  const strandEnds = (s: typeof strand): DomainEnd[] => {
    const [first, last] = [s.substrands[0]!, s.substrands.at(-1)!];
    if (s.circular) return [];
    return [...(first.type === 'domain' ? [end5p(first)] : []), ...(last.type === 'domain' ? [end3p(last)] : [])];
  };
  if (kind < 85) {
    const end = pick(strandEnds(strand));
    return end && { type: 'ligate', end };
  }
  const firstEnd = pick(strandEnds(strand));
  const other = random(4) === 0 ? strand : pick(design.strands)!;
  const secondEnd = firstEnd && strandEnds(other).find((end) => end.is5p !== firstEnd.is5p);
  return firstEnd && secondEnd && { type: 'joinStrandsByCrossover', firstEnd, secondEnd };
}
