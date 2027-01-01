// Compares the TypeScript port with the original Dart code: loads and saves every example design in both, then applies
// the same random edits in both. Usage, after building the reference as described in README.md in this folder:
//   node test/compare/compare.ts <reference.js> <folder of the Dart scadnano repository> [edits per design] [seed]
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { join, relative } from 'node:path';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import type { Action } from '../../src/actions.ts';
import { appReducer } from '../../src/reducers/appReducer.ts';
import { removeHelices } from '../../src/reducers/helices.ts';
import { isSameModification } from '../../src/reducers/modifications.ts';
import { INITIAL_STATE, type AppState } from '../../src/state/appState.ts';
import { readCopiedStrands } from '../../src/state/copiedStrands.ts';
import { IllegalDesignError, type Design, type Domain, type Strand } from '../../src/state/design.ts';
import { findParts } from '../../src/state/parts.ts';
import {
  domainAt, domainsBetween, domainsByHelix, domainsOf, domainWithEnd, domainWithStrandEnd, end3p, end5p, firstDomain, lastDomain,
  strandDnaSequence, strandsAt, type Address, type DomainEnd, helixIdxsByGroup, helixPosition,
} from '../../src/state/queries.ts';
import { NM_TO_SVG, placeHelices } from '../../src/geometry/layout.ts';
import { readDesign } from '../../src/state/readDesign.ts';
import { writeDesign } from '../../src/state/writeDesign.ts';
import { firstDifference, ignoreIntendedDifferences } from './intendedDifferences.ts';
import { createRandom, randomAction, randomDnaEdit, randomFieldEdit, randomHelixEdit, randomModificationEdit, randomDomainsEndsMove, randomLengthChange, randomMove, randomPartsDeletion, type PartsDeletion } from './randomActions.ts';
import { loadReference, type RunReference } from './reference.ts';

interface Task { readonly path: string; readonly name: string; readonly edits: number; readonly seed: number; readonly kind: Kind }

/**
 * Which edits are chosen: those that leave circular strands alone, all of them, mostly moving and pasting, also to
 * places where the strands do not fit, or mostly changing and deleting parts of strands.
 */
type Kind = 'no circles' | 'all' | 'moves' | 'parts';
interface Result {
  readonly name: string;
  readonly outcome: 'loaded' | 'refused by both' | 'failed';
  readonly sameText: boolean;
  readonly edits: readonly string[];
  readonly intended: readonly string[];
  readonly failures: readonly string[];
}

/** Whether going from one design to the other made a strand circular, or a circular strand linear or part of another. */
function changesCircle(before: Design, after: Design): boolean {
  const circles = (design: Design) => design.strands.filter((strand) => strand.circular);
  const [old, now] = [new Set(circles(before)), circles(after)];
  return old.size !== now.length || now.some((strand) => !old.has(strand));
}

/**
 * Whether the Dart version would join the wrong domain: it takes any domain across the nick, in either direction,
 * if its strand touches the clicked strand somewhere, even if that is in another place.
 */
function dartLigatesWrongDomain(design: Design, end: DomainEnd): boolean {
  const strand = domainAt(design, end)!.strand;
  const offset = end.offset + (end.forward === end.is5p ? -1 : 1);
  const touches = (a: Strand, b: Strand): boolean => {
    const [from, to] = [end3p(lastDomain(a)), end5p(firstDomain(b))];
    return from.helix === to.helix && from.forward === to.forward && to.offset - from.offset === (from.forward ? 1 : -1);
  };
  const right = domainWithStrandEnd(design, { ...end, offset, is5p: !end.is5p });
  return [true, false].some((forward) => {
    const across = domainAt(design, { helix: end.helix, offset, forward });
    return across && across.domain !== right?.domain && (touches(strand, across.strand) || touches(across.strand, strand));
  });
}

/**
 * Whether the Dart version would join unrelated parts of a circular strand: if deleting domains cuts the circle into
 * several parts, it joins the last to the first even if a deleted domain was between them.
 */
function dartJoinsUnrelatedParts(design: Design, action: Action | PartsDeletion): boolean {
  if (action.type === 'removeGroup') {
    // Dart removes the helices of the group one at a time
    return [...design.helices.values()].filter((helix) => helix.group === action.name).some((helix, i, all) =>
      dartJoinsUnrelatedParts(removeHelices(design, all.slice(0, i).map((h) => h.idx)), { type: 'removeHelix', helix: helix.idx }));
  }
  if (action.type !== 'removeHelix' && action.type !== 'deleteParts') return false;
  const found = action.type === 'deleteParts' ? findParts(design, action.parts) : undefined;
  return design.strands.some((strand) => {
    if (!strand.circular) return false;
    const inStrand = found?.get(strand) ?? [];
    const deleted = strand.substrands.filter((ss, i) => ss.type === 'domain' && (action.type === 'removeHelix'
      ? ss.helix === action.helix
      : inStrand.some(({ part, substrandIdx }) => substrandIdx === i && ['domain', 'domainEnd5p', 'domainEnd3p'].includes(part.kind))));
    return deleted.length > 1 && (deleted.includes(strand.substrands[0]!) || deleted.includes(strand.substrands.at(-1)!));
  });
}

/**
 * How far an end can go, as dna_ends_move_start.dart computes it if `likeDart`: there, any selected end at the same
 * offset counts as moving, and ends that move to the end of the helix do not leave room for each other.
 */
function endLimit(design: Design, end: DomainEnd, selected: readonly DomainEnd[], toRight: boolean, likeDart: boolean): number {
  const others = domainsByHelix(design).get(end.helix)!.filter(({ domain }) => domain.forward === end.forward)
    .flatMap(({ domain }) => [{ offset: domain.start, is5p: domain.forward }, { offset: domain.end - 1, is5p: !domain.forward }])
    .filter(({ offset }) => toRight ? offset > end.offset : offset < end.offset);
  const isMoving = (other: { offset: number; is5p: boolean }): boolean => selected.some((s) => s.offset === other.offset &&
    (likeDart || (s.helix === end.helix && s.forward === end.forward && s.is5p === other.is5p)));
  const fixed = others.filter((other) => !isMoving(other)).map(({ offset }) => offset);
  const helix = design.helices.get(end.helix)!;
  if (fixed.length === 0 && likeDart) return toRight ? helix.maxOffset - 1 : helix.minOffset;
  const nearest = fixed.length > 0
    ? (toRight ? Math.min(...fixed) : Math.max(...fixed))
    : (toRight ? helix.maxOffset : helix.minOffset - 1);
  const between = others.filter((other) => isMoving(other) && (toRight ? other.offset < nearest : other.offset > nearest)).length;
  return nearest + (toRight ? -1 - between : 1 + between);
}

/** How the Dart version moves ends wrongly: into another domain, keeping insertions it passed, or crashing. */
function dartMovesEndsWrongly(design: Design, ends: readonly DomainEnd[], delta: number): string | undefined {
  const found = ends.flatMap((end) => { const at = domainWithEnd(design, end); return at ? [{ end, at }] : []; });
  if (found.some(({ at }) => at.strand.modificationsInt.size > 0)) {
    return 'Dart keeps internal modifications at the same index of the strand when an end moves, also past its end (these edits are skipped)';
  }
  const selected = found.map(({ end }) => end);
  for (const { end, at: { domain } } of found) {
    const target = (likeDart: boolean): number => Math.min(Math.max(end.offset + delta,
      endLimit(design, end, selected, false, likeDart)), endLimit(design, end, selected, true, likeDart));
    const dartTarget = target(true);
    if (dartTarget !== target(false)) {
      return 'Dart treats ends at the same offset on other helices as moving too, and does not leave room for ends that move together to the end of a helix, so an end can go into another domain (these edits are skipped)';
    }
    const isStart = end.is5p === domain.forward;
    const passed = [...domain.deletions, ...domain.insertions.map(({ offset }) => offset)]
      .filter((offset) => isStart ? offset <= dartTarget : offset >= dartTarget);
    if (passed.includes(dartTarget)) {
      return 'Dart removes insertions and deletions that a moving end stops on, not only those it passes (these edits are skipped)';
    }
    if (passed.some((offset) => domainsBetween(design, end.helix, !end.forward, offset, offset + 1)
      .some(({ domain: other }) => offset === other.start || offset === other.end - 1))) {
      return 'Dart does not remove the matching insertion or deletion of the bound strand if it is at an end of its domain (these edits are skipped)';
    }
    if (domain.end - domain.start === 1 && found.filter((other) => other.at.domain === domain).length === 1 &&
      (isStart ? dartTarget > end.offset : dartTarget < end.offset)) {
      return 'Dart moves one end of a domain with one base past its other end (these edits are skipped)';
    }
    const offsets = [...domain.deletions, ...domain.insertions.map((insertion) => insertion.offset)];
    if (offsets.length === 0) continue;
    if (found.filter((other) => other.at.domain === domain).length > 1) {
      return 'Dart keeps insertions and deletions that one end passed if both ends of a domain move (these edits are skipped)';
    }
    const inStrandWithOthers = offsets.some((offset) => domainsBetween(design, end.helix, !end.forward, offset, offset + 1)
      .some(({ strand, substrandIdx }) => strand.substrands.slice(0, substrandIdx).some((ss) => ss.type !== 'domain')));
    if (inStrandWithOthers) {
      return 'Dart removes insertions and deletions from the wrong domain of a strand with loopouts or extensions (these edits are skipped)';
    }
  }
  return undefined;
}

/** The strands with a domain bound to one of the strand's domains, maybe the strand itself. */
const strandsBoundTo = (design: Design, strand: Strand): Set<Strand> => new Set(domainsOf(strand).flatMap((domain) =>
  domainsBetween(design, domain.helix, !domain.forward, domain.start, domain.end).map((at) => at.strand)));

/** Whether a domain of the strand has an insertion or deletion that a domain bound to it does not have, at any offset. */
function hasUnpaired(design: Design, strand: Strand): boolean {
  const lengthAt = (domain: Domain, offset: number): number => domain.deletions.includes(offset) ? -1
    : domain.insertions.find((insertion) => insertion.offset === offset)?.length ?? 0;
  return domainsOf(strand).some((domain) => {
    const offsets = [...domain.deletions, ...domain.insertions.map(({ offset }) => offset)];
    const bound = domainsBetween(design, domain.helix, !domain.forward, domain.start, domain.end);
    return bound.some(({ domain: other }) =>
      [...offsets, ...other.deletions, ...other.insertions.map(({ offset }) => offset)].some((offset) =>
        offset >= Math.max(domain.start, other.start) && offset < Math.min(domain.end, other.end) &&
        lengthAt(domain, offset) !== lengthAt(other, offset)));
  });
}

/** How the Dart version assigns complementary DNA differently. */
function dartAssignsComplementsDifferently(design: Design, action: Action | PartsDeletion): string | undefined {
  const strandAt = ({ helix, forward, offset }: Address): Strand | undefined =>
    domainsBetween(design, helix, forward, offset, offset + 1)[0]?.strand;
  const unpaired = 'Dart refuses to assign complementary DNA if a strand to assign it to has an insertion or deletion that is not on the bound strand, even where the two are not bound (these edits are skipped)';
  if (action.type === 'assignDna' && action.assignComplements) {
    const strand = strandAt(action.strand)!;
    const bound = strandsBoundTo(design, strand);
    if (bound.has(strand)) return 'Dart replaces the DNA assigned to a strand bound to itself by the complement of its other parts (these edits are skipped)';
    if ([...bound].some((other) => hasUnpaired(design, other))) return unpaired;
  }
  if (action.type === 'assignDnaComplementsFromBoundStrands') {
    const strands = action.strands.map(strandAt).filter((strand) => strand !== undefined);
    if (strands.some((strand) => strandDnaSequence(strand) !== undefined && strandsBoundTo(design, strand).has(strand))) {
      return 'Dart swaps the mismatched bases of a strand bound to itself when complementing it from bound strands (these edits are skipped)';
    }
    if (strands.some((strand) => [...strandsBoundTo(design, strand)].some((other) => strandDnaSequence(other) !== undefined) &&
      hasUnpaired(design, strand))) return unpaired;
  }
  return undefined;
}

const deletePartsOf = (state: AppState, { modes, parts }: PartsDeletion): AppState =>
  ([{ type: 'addSelectModes', modes }, { type: 'select', parts, how: 'only' }, { type: 'deleteSelected' }] satisfies Action[])
    .reduce(appReducer, state);

function compare(task: Task, reference: RunReference): Result {
  const { name } = task;
  const text = readFileSync(task.path, 'utf8');
  const result = { name, outcome: 'loaded' as Result['outcome'], sameText: false, edits: [] as string[], intended: [] as string[], failures: [] as string[] };
  const fail = (message: string): Result => ({ ...result, outcome: 'failed', failures: [message] });
  let design: Design;
  try {
    design = readDesign(text);
  } catch (error) {
    if (!(error instanceof IllegalDesignError)) return fail(`crashed: ${(error as Error).stack}`);
    if ('ok' in reference(text, [])) return fail(`only TypeScript refuses this file: ${error.message}`);
    return { ...result, outcome: 'refused by both' };
  }

  // choose edits with the TypeScript version, then apply the same ones in Dart
  let state: AppState = { ...INITIAL_STATE, design };
  const saved = [writeDesign(design)];
  const actions: (Action | PartsDeletion)[] = [];
  let firstCircleEdit = Infinity;
  let firstReversal = Infinity;
  let firstInsertionDeletionEdit = Infinity;
  let firstLengthEdit = Infinity;
  let firstRollEdit = Infinity;
  let viewOrderChangedSincePaste = false;
  // Dart keeps a copy of the grid in each helix, and does not change it when the helix moves to a group with another grid
  let staleHelixGrid = false;
  let inlined = Infinity;
  let unevenHelices: ReadonlySet<number> = new Set();
  const random = createRandom(task.seed);
  for (let i = 0; i < task.edits; i++) {
    const action = task.kind !== 'moves' && random(6) === 0
      ? [randomDnaEdit, randomModificationEdit, randomFieldEdit, randomHelixEdit][random(4)]!(state.design!, random)
      : task.kind === 'moves' ? (random(4) === 0 ? randomDomainsEndsMove(state.design!, random) : randomMove(state, random))
      : task.kind === 'parts' && i === task.edits - 1 ? { type: 'inlineInsertionsDeletions' } as const
      : task.kind === 'parts' && random(4) > 0
        ? (random(3) === 0 ? randomPartsDeletion(state.design!, random)
          : random(3) === 0 ? randomDomainsEndsMove(state.design!, random)
          : randomLengthChange(state.design!, random))
      : randomAction(state, random);
    if (!action) continue;
    const next = action.type === 'deleteParts' ? deletePartsOf(state, action) : appReducer(state, action);
    if (next === state) {
      if (task.kind !== 'moves') continue; // Dart would still add this to the list of edits to undo
      result.edits.push('refused');
    }
    if (action.type === 'ligate' && dartLigatesWrongDomain(state.design!, action.end)) {
      result.intended.push('Dart ligates the wrong domains (these edits are skipped)');
      continue;
    }
    // from these edits on, the Dart version may have modifications on other bases, so it cannot find the same ones
    if (action.type === 'deleteParts' && action.modes.includes('modification') &&
      Math.min(firstCircleEdit, firstReversal, firstInsertionDeletionEdit, firstLengthEdit) < Infinity) continue;
    if (action.type === 'addStrand') {
      const { helix, forward, start, end } = action;
      const isAt = (offset: number): boolean => domainsBetween(state.design!, helix, forward, offset, offset + 1).length > 0;
      if (domainsBetween(state.design!, helix, forward, start, end).length > 0 && !isAt(start) && !isAt(end - 1)) {
        result.intended.push('Dart adds a strand over another one if they overlap only between its ends (these edits are skipped)');
        continue;
      }
    }
    if (action.type === 'convertExtensionsToDomains') {
      const extensions = [...findParts(state.design!, action.extensions)].flatMap(([strand, inStrand]) =>
        inStrand.map(({ substrandIdx }) => ({ strand, substrand: strand.substrands[substrandIdx]! })));
      if (new Set(extensions.map(({ strand }) => strand)).size < extensions.length) {
        result.intended.push('Dart loses the first new domain when both extensions are on one strand (these edits are skipped)');
        continue;
      }
      const places = placeHelices(state.design!);
      if (extensions.some(({ strand, substrand }) => {
        const { helix, group, y } = places.get((strand.substrands[substrand === strand.substrands[0] ? 1 : strand.substrands.length - 2] as Domain).helix)!;
        const own = helixPosition(helix, group.grid, group.geometry ?? state.design!.geometry).y * NM_TO_SVG;
        return group.pitch !== 0 || helix.minOffset !== 0 || (group.grid === 'none' && helix.position!.z !== 0) || Math.abs(y - own) > 1e-6;
      })) {
        result.intended.push('Dart puts the new helix of a converted extension in the wrong place in some groups (these edits are skipped)');
        continue;
      }
      if (extensions.some(({ substrand: { name, label, color } }) => name !== undefined || label !== undefined || color !== undefined)) {
        result.intended.push('Dart drops the names, labels and colors of extensions it converts to domains (these edits are skipped)');
        continue;
      }
    }
    if (action.type === 'setGrid' && state.design!.groups.get(action.group)?.grid === 'none' && action.grid !== 'none') {
      result.intended.push('Dart uses z in place of x for the grid position nearest to a position (these edits are skipped)');
      continue;
    }
    if (action.type === 'pasteStrands') {
      const mods = readCopiedStrands(action.text)?.strands.flatMap((s) => [s.modification5p, s.modification3p, ...s.modificationsInt.values()]) ?? [];
      const locations = new Map<string, Set<string>>();
      for (const mod of mods) if (mod) locations.set(mod.vendorCode, (locations.get(mod.vendorCode) ?? new Set()).add(mod.location));
      if ([...locations.values()].some((at) => at.size > 1)) {
        result.intended.push('Dart cannot paste strands if two of their modifications have the same code but are at different ends (these edits are skipped)');
        continue;
      }
    }
    if (action.type === 'moveEnds' && action.ends.some((e) => !e.is5p && action.ends.some((f) => f.is5p &&
      f.helix === e.helix && f.forward === e.forward && f.offset === e.offset))) {
      result.intended.push('Dart moves a domain of one base the wrong way when both of its ends move (these edits are skipped)');
      continue;
    }
    if (action.type === 'addInsertion' || action.type === 'addDeletion') {
      const { forward, offset } = action, group = state.design!.helices.get(action.helix)!.group;
      const helices = action.allHelices ? helixIdxsByGroup(state.design!).get(group)! : [action.helix];
      if (helices.some((helix) => [forward, !forward].some((direction) =>
        domainsBetween(state.design!, helix, direction, offset, offset + 1).some(({ domain }) => domain.start === offset || domain.end - 1 === offset)))) {
        result.intended.push('Dart does not add insertions and deletions at the ends of domains (these edits are skipped)');
        continue;
      }
    }
    if (action.type === 'removeInsertion' || action.type === 'removeDeletion') {
      const { helix, forward, offset } = action;
      const atEnd = domainsBetween(state.design!, helix, !forward, offset, offset + 1).some(({ domain }) =>
        (domain.start === offset || domain.end - 1 === offset) &&
        (action.type === 'removeInsertion' ? domain.insertions.some((i) => i.offset === offset) : domain.deletions.includes(offset)));
      if (atEnd) {
        result.intended.push('Dart leaves the insertion or deletion in the other direction when it is at the end of a domain (these edits are skipped)');
        continue;
      }
    }
    if (action.type === 'reflectStrands' && action.horizontal &&
      [...strandsAt(state.design!, action.strands)].flatMap(domainsOf).some((d) => d.deletions.length > 0 || d.insertions.length > 0)) {
      result.intended.push('Dart moves insertions and deletions one offset too far when mirroring strands left to right (these edits are skipped)');
      continue;
    }
    if (action.type === 'joinEndsByCrossovers' && [...state.design!.groups.keys()].some((name) =>
      !action.ends.some((end) => state.design!.helices.get(end.helix)!.group === name))) {
      result.intended.push('Dart crashes joining ends by crossovers unless every group has a selected end (these edits are skipped)');
      continue;
    }
    if ((action.type === 'relaxRolls' || action.type === 'unstrainCrossover') && staleHelixGrid) {
      result.intended.push('Dart places a helix moved to a group with another grid by its old grid (these edits are skipped)');
      continue;
    }
    if (action.type === 'relaxRolls' && [...state.design!.helices.values()].some((h) => h.minOffset !== 0) ||
      action.type === 'relaxRolls' && state.design!.strands.flatMap(domainsOf).some((d) => d.insertions.length > 0 || d.deletions.length > 0)) {
      result.intended.push('Dart counts the backbone angle from offset 0 without insertions and deletions when relaxing rolls (these edits are skipped)');
      continue;
    }
    if (action.type === 'relaxRolls' && state.design!.strands.some((strand) => strand.circular)) {
      result.intended.push('Dart leaves out the crossover that closes a circular strand when relaxing rolls (these edits are skipped)');
      continue;
    }
    if (action.type === 'fitHelicesToDomains') {
      const idxs = action.helices === 'all' || action.sameMax ? [...state.design!.helices.keys()] : action.helices;
      if (idxs.some((idx) => (domainsByHelix(state.design!).get(idx) ?? []).length === 0)) {
        result.intended.push('Dart crashes fitting the smallest offset of a helix without domains, and makes the largest 10 (these edits are skipped)');
        continue;
      }
    }
    if (action.type === 'assignDnaComplementsFromBoundStrands' && firstCircleEdit < Infinity) {
      result.intended.push('Dart may have lost DNA when making a strand circular or linear, and copies that loss to bound strands (these edits are skipped)');
      continue;
    }
    // Dart sees no move when only the group changes
    const copied = action.type === 'pasteStrands' && action.to ? readCopiedStrands(action.text) : undefined;
    const move = action.type === 'moveStrands' ? { from: action.from, to: action.to }
      : action.type === 'pasteStrands' && action.to && copied ? { from: copied.from, to: action.to } : undefined;
    if (move && move.to.offset === move.from.offset && move.to.forward === move.from.forward) {
      const row = ({ helix }: Address): number => {
        const group = state.design!.helices.get(helix)?.group;
        return group ? state.design!.groups.get(group)!.helicesViewOrder.indexOf(helix) : -1;
      };
      const groupOf = ({ helix }: Address): string | undefined => state.design!.helices.get(helix)?.group;
      const fromRow = copied ? copied.helicesViewOrder.indexOf(move.from.helix) : row(move.from);
      if (groupOf(move.to) !== groupOf(move.from) && row(move.to) === fromRow) {
        result.intended.push('Dart ignores moving or pasting strands to the same row and offset of another group (these edits are skipped)');
        continue;
      }
    }
    const lastTo = state.lastPaste?.to;
    if (action.type === 'pasteStrands' && !action.to && lastTo && state.lastPaste!.text === action.text && viewOrderChangedSincePaste) {
      result.intended.push('Dart pastes again with the order of helices from before helices were added, removed or reordered (these edits are skipped)');
      continue;
    }
    if (action.type === 'pasteStrands' && !action.to && lastTo && state.lastPaste!.text === action.text && state.lastPaste!.step) {
      const order = state.design!.groups.get(state.design!.helices.get(lastTo.helix)!.group)!.helicesViewOrder;
      if (order.indexOf(lastTo.helix) + state.lastPaste!.step.rowsDown >= order.length) {
        result.intended.push('Dart pastes again past the last helix of a group, on the helix with the next idx, even in another group (these edits are skipped)');
        continue;
      }
    }
    if (action.type === 'pasteStrands' && !action.to && lastTo &&
      !readCopiedStrands(action.text)!.helicesViewOrder.includes(lastTo.helix)) {
      result.intended.push('Dart cannot paste again after pasting in another group (these edits are skipped)');
      continue;
    }
    if (action.type === 'inlineInsertionsDeletions' && [...state.design!.helices.keys()].some((idx) => idx >= state.design!.helices.size)) {
      result.intended.push('Dart crashes when inlining if the helices are not numbered 0, 1, 2, … (these edits are skipped)');
      continue;
    }
    if (action.type === 'deleteParts' && [...findParts(state.design!, action.parts)].some(([strand, parts]) =>
      parts.some(({ part, substrandIdx }) => part.kind.startsWith('strandEnd') && strand.substrands[substrandIdx]!.type === 'extension'))) {
      result.intended.push('Dart crashes when deleting the free end of an extension (these edits are skipped)');
      continue;
    }
    if ((action.type === 'addModifications' || action.type === 'editModifications') && state.design!.strands.some((strand) =>
      [strand.modification5p, strand.modification3p, ...strand.modificationsInt.values()].some((mod) =>
        mod?.location === action.modification.location && mod.vendorCode === action.modification.vendorCode &&
        !isSameModification(mod, action.modification)))) {
      result.intended.push('Dart lets modifications with the same vendor code differ, though a file keeps only one of them; this changes them all (these edits are skipped)');
      continue;
    }
    const complements = dartAssignsComplementsDifferently(state.design!, action);
    if (complements) {
      result.intended.push(complements);
      continue;
    }
    const wrongEnds = action.type === 'moveEnds' ? dartMovesEndsWrongly(state.design!, action.ends, action.delta) : undefined;
    if (wrongEnds) {
      result.intended.push(wrongEnds);
      continue;
    }
    if (action.type === 'moveDomains') {
      const group = (helix: number): string | undefined => state.design!.helices.get(helix)?.group;
      const groups = new Set([action.from, ...action.domains].map(({ helix }) => group(helix)));
      if (groups.size > 1) continue; // Dart crashes, but the app may not let users try
    }
    if (dartJoinsUnrelatedParts(state.design!, action)) {
      result.intended.push('Dart joins unrelated parts of a circular strand when deleting domains (these edits are skipped)');
      continue;
    }
    if (changesCircle(state.design!, next.design!)) {
      if (task.kind === 'no circles') continue;
      firstCircleEdit = Math.min(firstCircleEdit, saved.length);
    }
    const isInsertionDeletionEdit = action.type === 'deleteParts' ? action.modes.includes('insertion')
      : ['addInsertion', 'addDeletion', 'removeInsertion', 'removeDeletion', 'setInsertionLengths'].includes(action.type);
    if (isInsertionDeletionEdit || (action.type === 'changeExtensions' && action.fields.numBases !== undefined)) {
      firstInsertionDeletionEdit = Math.min(firstInsertionDeletionEdit, saved.length);
    }
    if (action.type === 'moveEnds') firstInsertionDeletionEdit = Math.min(firstInsertionDeletionEdit, saved.length);
    // Dart also loses the internal modifications of a loopout that it moves to another strand
    if (action.type === 'setLoopoutLengths' || action.type === 'addExtension' ||
      (action.type === 'moveLinker' && action.linker === 'loopout' && next.design !== state.design) ||
      (action.type === 'deleteParts' && action.modes.includes('extension'))) {
      firstLengthEdit = Math.min(firstLengthEdit, saved.length);
    }
    if (action.type === 'pasteStrands') viewOrderChangedSincePaste = false;
    if (action.type === 'moveHelicesToGroup' && next.design !== state.design && action.helices.some((idx) =>
      state.design!.groups.get(state.design!.helices.get(idx)?.group ?? action.group)!.grid !== state.design!.groups.get(action.group)!.grid)) {
      staleHelixGrid = true;
    }
    const viewOrders = (design: Design | null): string => JSON.stringify([...design?.groups ?? []].map(([name, g]) => [name, g.helicesViewOrder]));
    if (viewOrders(state.design) !== viewOrders(next.design)) viewOrderChangedSincePaste = true;
    if (action.type === 'relaxRolls' || action.type === 'unstrainCrossover') firstRollEdit = Math.min(firstRollEdit, saved.length);
    if (action.type === 'inlineInsertionsDeletions') {
      inlined = saved.length;
      unevenHelices = helicesWithUnevenInsertions(state.design!);
    }
    if (action.type === 'moveStrands' || action.type === 'pasteStrands') {
      const from = action.type === 'moveStrands' ? action.from : readCopiedStrands(action.text)!.from;
      const to = action.to ?? next.lastPaste?.to;
      if (to && to.forward !== from.forward) firstReversal = Math.min(firstReversal, saved.length);
    }
    // these reverse the order of the domains
    if (action.type === 'reflectStrands' && action.horizontal === action.reversePolarity) firstReversal = Math.min(firstReversal, saved.length);
    state = next;
    actions.push(action);
    saved.push(writeDesign(state.design!));
  }
  result.edits.push(...actions.map((action) => action.type));

  const theirs = reference(text, actions);
  if ('error' in theirs && theirs.error.includes('grid is none, but Helix')) {
    result.intended.push('Dart refuses files from before version 0.7 that left out the square grid');
    return result;
  }
  if ('error' in theirs) return fail(`only Dart refuses this file: ${theirs.error}`);
  result.sameText = saved[0] === theirs.ok[0];
  for (const [i, ours] of saved.entries()) {
    const other = theirs.ok[i];
    if (other === undefined) {
      const modificationsDiffer = i > Math.min(firstCircleEdit, firstReversal, firstInsertionDeletionEdit, firstLengthEdit);
      if (modificationsDiffer && theirs.crash?.includes('dna_idx cannot be greater than dna_length')) {
        result.intended.push('Dart crashes after an edit that left internal modifications past the end of their strand');
        return result;
      }
      save(task, saved[i - 1]!, actions, i - 1);
      return fail(`Dart crashed after edit ${i}, ${JSON.stringify(actions[i - 1])}: ${theirs.crash}`);
    }
    if (ours === other) continue;
    const [a, b] = ignoreIntendedDifferences(JSON.parse(ours), JSON.parse(other), {
      circleEdit: i >= firstCircleEdit, reversal: i >= firstReversal, insertionDeletionEdit: i >= firstInsertionDeletionEdit,
      lengthEdit: i >= firstLengthEdit, inlined: i >= inlined, unevenHelices, rollEdit: i >= firstRollEdit, staleHelixGrid,
    }, (what) => result.intended.push(what));
    const difference = firstDifference(a, b);
    if (difference) {
      save(task, saved[i - 1]!, actions, i - 1);
      return fail(`${i === 0 ? 'after loading' : `after edit ${i}, ${JSON.stringify(actions[i - 1])}`}\n  ${difference}`);
    }
  }
  if (writeDesign(readDesign(saved.at(-1)!)) !== saved.at(-1)) return fail('changes when saved and loaded again');
  return result;
}

/**
 * With the environment variable COMPARE_SAVE set to a folder, saves the design before a failing edit, the edit, and in
 * `.all.json` the design as loaded with all edits up to the failing one.
 */
function save(task: Task, design: string, actions: readonly (Action | PartsDeletion)[], failing: number): void {
  const folder = process.env.COMPARE_SAVE;
  if (!folder) return;
  const name = task.name.replace(/[^\w.]+/g, '_');
  writeFileSync(join(folder, `${name}.sc`), design);
  writeFileSync(join(folder, `${name}.json`), JSON.stringify(actions[failing]));
  writeFileSync(join(folder, `${name}.all.json`), JSON.stringify({ text: readFileSync(task.path, 'utf8'), actions: actions.slice(0, failing + 1) }));
}

function findDesigns(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : findDesigns(path);
    return /\.(sc|dna)$/.test(entry.name) ? [path] : [];
  });
}

async function main(): Promise<void> {
  const [referencePath, dartFolder, edits = '40', seed = '1'] = process.argv.slice(2);
  if (!referencePath || !dartFolder) throw new Error('Give the compiled reference and the folder of the Dart repository');
  const paths = ['example_designs', 'tutorial', 'test', 'web'].flatMap((folder) => findDesigns(join(dartFolder, folder)));
  // the slowest first, so that no thread is left with a long task at the end; those with moves are the slowest, so do
  // them in two halves that can run at the same time
  const tasks = paths.sort((a, b) => statSync(b).size - statSync(a).size).flatMap((path, i) =>
    (['moves', 'moves', 'no circles', 'all', 'parts'] as const).map((kind, run): Task => ({
      path, name: `${relative(dartFolder, path)} (${kind})`, kind,
      edits: kind === 'moves' ? Math.ceil(Number(edits) / 2) : Number(edits),
      seed: Number(seed) * 1000 + i + (run === 1 ? 500 : 0),
    })));

  const results: Result[] = [];
  const count = Math.ceil(availableParallelism() / 2);
  await Promise.all(Array.from({ length: count }, () => new Promise<void>((resolve, reject) => {
    const worker = new Worker(new URL(import.meta.url), { workerData: referencePath });
    const next = (): void => {
      const task = tasks.shift();
      if (task) worker.postMessage(task);
      else void worker.terminate().then(() => resolve());
    };
    worker.on('message', (result: Result) => { results.push(result); next(); });
    worker.on('error', reject);
    next();
  })));

  const tally = (items: readonly string[]) => Object.fromEntries([...Map.groupBy(items, (x) => x)].map(([key, same]) => [key, same.length]));
  const loaded = results.filter((result) => result.outcome === 'loaded');
  const failures = results.flatMap(({ name, failures }) => failures.map((message) => `DIFFERENT ${name}\n  ${message}`));
  console.log(failures.join('\n'));
  console.log(`${paths.length} files, each compared with four kinds of edits:`, tally(results.map((r) => r.outcome)));
  console.log(`${loaded.filter((r) => r.sameText).length} of ${loaded.length} are saved as exactly the same text after loading`);
  console.log('random edits:', tally(results.flatMap((r) => r.edits)));
  console.log('intended differences:', tally(results.flatMap((r) => r.intended)));
  console.log(failures.length === 0 ? 'No unexpected differences' : `${failures.length} UNEXPECTED DIFFERENCES`);
  process.exitCode = failures.length === 0 ? 0 : 1;
}

if (isMainThread) {
  await main();
} else {
  console.warn = () => {};
  const reference = loadReference(workerData as string);
  parentPort!.on('message', (task: Task) => parentPort!.postMessage(compare(task, reference)));
}

/** The helices where the insertions and deletions in the two directions do not match. */
function helicesWithUnevenInsertions(design: Design): ReadonlySet<number> {
  const uneven = new Set<number>();
  for (const [idx, domains] of domainsByHelix(design)) {
    const [forward, reverse] = [true, false].map((isForward) => JSON.stringify(domains
      .filter(({ domain }) => domain.forward === isForward)
      .flatMap(({ domain }) => [...domain.deletions.map((offset) => [offset, -1]), ...domain.insertions.map(({ offset, length }) => [offset, length])])
      .sort((a, b) => a[0]! - b[0]! || a[1]! - b[1]!)));
    if (forward !== reverse) uneven.add(idx);
  }
  return uneven;
}
