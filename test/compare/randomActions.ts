import type { Action, EditAction } from '../../src/actions.ts';
import type { AppState } from '../../src/state/appState.ts';
import type { Design, Domain, Geometry } from '../../src/state/design.ts';
import { writeCopiedStrands } from '../../src/state/copiedStrands.ts';
import { END_MODES, partsOf, type Part, type SelectMode } from '../../src/state/parts.ts';
import { domainsOf, end3p, end5p, firstDomain, lastDomain, strandDnaLength, type Address, type DomainEnd } from '../../src/state/queries.ts';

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

type Random = (below: number) => number;

const pickFrom = <T>(items: readonly T[], random: Random): T | undefined => items[random(items.length || 1)];

function randomDeletion(design: Design, random: Random): Action | undefined {
  const strand = pickFrom(design.strands, random);
  return strand && { type: 'deleteStrands', strands: [end5p(firstDomain(strand))] };
}

/** Moves or pastes one to three strands, sometimes to a place where they do not fit. */
export function randomMove(state: AppState, random: Random): Action | undefined {
  const design = state.design!;
  if (design.strands.length === 0) return undefined;
  if (random(6) === 0) return randomDeletion(design, random);
  const strands = [...new Set(Array.from({ length: 1 + random(3) }, () => pickFrom(design.strands, random)!))];
  const [address, ...others] = strands.map((strand) => end5p(firstDomain(strand)));
  const from: Address = { helix: address!.helix, offset: address!.offset, forward: address!.forward };
  const order = design.groups.get(design.helices.get(from.helix)!.group)!.helicesViewOrder;
  if (strands.some((strand) => domainsOf(strand).some((domain) => !order.includes(domain.helix)))) return undefined;
  const rowsDown = random(3) === 0 ? 0 : random(5) - 2;
  const to: Address = {
    helix: (random(8) === 0 ? pickFrom([...design.helices.keys()], random) : order[order.indexOf(from.helix) + rowsDown]) ?? from.helix,
    offset: from.offset + (random(3) === 0 ? 0 : random(41) - 20),
    forward: random(3) === 0 ? !from.forward : from.forward,
  };
  if (random(2) === 0) return { type: 'moveStrands', strands: [from, ...others], from, to, extendHelices: false };
  const text = state.lastPaste && random(2) === 0 ? state.lastPaste.text : writeCopiedStrands(design, strands)!;
  return { type: 'pasteStrands', text, keepColor: random(2) === 0, extendHelices: false, ...(random(2) === 0 ? { to } : {}) };
}

/** Moves one to three domains, or the ends of one to three domains. */
export function randomDomainsEndsMove(design: Design, random: Random): EditAction | undefined {
  const toAddress = ({ helix, forward, offset }: Address): Address => ({ helix, forward, offset });
  const someDomains = (): readonly Domain[] => {
    const picked = Array.from({ length: 1 + random(3) }, () => {
      const strand = pickFrom(design.strands, random);
      return strand && pickFrom(domainsOf(strand), random);
    });
    return [...new Set(picked.filter((domain) => domain !== undefined))];
  };
  const domains = someDomains();
  if (domains.length === 0) return undefined;
  if (random(2) === 0) {
    const ends = domains.flatMap((domain) => random(3) === 0 ? [end5p(domain), end3p(domain)]
      : random(2) === 0 ? [end5p(domain)] : [end3p(domain)]);
    const delta = random(2) === 0 ? 1 + random(8) : -1 - random(8);
    return { type: 'moveEnds', ends, delta };
  }
  const from = toAddress(end5p(domains[0]!));
  const group = design.helices.get(from.helix)!.group;
  const order = design.groups.get(group)!.helicesViewOrder;
  const rowsDown = random(3) === 0 ? 0 : random(5) - 2;
  const to: Address = {
    // sometimes in another group
    helix: random(4) === 0 ? pickFrom([...design.helices.keys()], random)! : order[order.indexOf(from.helix) + rowsDown] ?? from.helix,
    offset: from.offset + (random(3) === 0 ? 0 : random(21) - 10),
    forward: random(4) === 0 ? !from.forward : from.forward,
  };
  const inGroup = domains.filter((domain) => design.helices.get(domain.helix)!.group === group);
  return { type: 'moveDomains', domains: inGroup.map((domain) => toAddress(end5p(domain))), from, to };
}

/** Selects some parts of strands, and deletes them. */
export interface PartsDeletion { readonly type: 'deleteParts'; readonly modes: readonly SelectMode[]; readonly parts: readonly Part[] }

export function randomPartsDeletion(design: Design, random: Random): PartsDeletion | undefined {
  const modes = pickFrom<readonly SelectMode[]>([
    ['domain'], END_MODES, ['crossover', 'loopout'], ['extension'], ['insertion', 'deletion'], ['modification'],
  ], random)!;
  const strand = pickFrom(design.strands, random);
  if (!strand) return undefined;
  const all = [strand, pickFrom(design.strands, random)!].map((s) => modes.flatMap((mode) => partsOf(s, mode)));
  // several from one strand, and sometimes one from another
  const picked = [...Array.from({ length: 1 + random(4) }, () => pickFrom(all[0]!, random)), random(2) === 0 ? pickFrom(all[1]!, random) : undefined];
  const parts = new Set(picked.filter((found) => found !== undefined).map(({ part }) => part));
  return parts.size === 0 ? undefined : { type: 'deleteParts', modes, parts: [...parts] };
}

/** Adds, changes or removes insertions, deletions, loopouts or extensions. */
export function randomLengthChange(design: Design, random: Random): EditAction | undefined {
  const strand = pickFrom(design.strands, random);
  if (!strand) return undefined;
  const some = (mode: SelectMode): readonly Part[] => {
    const all = partsOf(strand, mode).map(({ part }) => part);
    return all.length === 0 ? [] : [...new Set(Array.from({ length: 1 + random(3) }, () => pickFrom(all, random)!))];
  };
  const toAddress = ({ helix, forward, offset }: Address): Address => ({ helix, forward, offset });
  const kind = random(9);
  if (kind < 3) {
    const domain = pickFrom(domainsOf(strand), random)!;
    if (domain.end - domain.start < 3) return undefined;
    // Dart allows the last base of the domain that was clicked, but not the first, nor either end of other domains
    const offset = domain.start + 1 + random(domain.end - domain.start - 2);
    const allHelices = random(6) === 0;
    // Dart lets an insertion and a deletion be at the same offset
    const isUsed = design.strands.some((other) => domainsOf(other).some(({ helix, deletions, insertions }) =>
      (allHelices || helix === domain.helix) && (deletions.includes(offset) || insertions.some((insertion) => insertion.offset === offset))));
    return isUsed ? undefined : { type: random(2) === 0 ? 'addInsertion' : 'addDeletion', helix: domain.helix, forward: domain.forward, offset, allHelices };
  }
  if (kind === 3) {
    const [part] = some(random(2) === 0 ? 'insertion' : 'deletion');
    return part && { type: part.kind === 'insertion' ? 'removeInsertion' : 'removeDeletion', ...toAddress(part) };
  }
  if (kind === 4) {
    const insertions = some('insertion').map(toAddress);
    return insertions.length === 0 ? undefined : { type: 'setInsertionLengths', insertions, length: 1 + random(4), alsoOpposite: false };
  }
  if (kind < 7) {
    const isCrossover = random(2) === 0;
    const loopouts = some(isCrossover ? 'crossover' : 'loopout').map(toAddress);
    // if several are changed, Dart makes an illegal strand if one of them closes a circle
    if (loopouts.length === 0 || (strand.circular && loopouts.length > 1)) return undefined;
    return { type: 'setLoopoutLengths', loopouts, length: random(6) + (isCrossover ? 1 : 0) };
  }
  const extensions = some('extension').map((part): DomainEnd => ({ ...toAddress(part), is5p: part.kind === 'extension5p' }));
  if (extensions.length > 0) {
    return { type: 'changeExtensions', extensions, fields: random(2) === 0 ? { numBases: 1 + random(8) } : { displayLength: 1 + random(4), displayAngle: random(90) } };
  }
  if (strand.circular) return undefined;
  const end = random(2) === 0 ? end5p(firstDomain(strand)) : end3p(lastDomain(strand));
  return { type: 'addExtension', end, numBases: 1 + random(8) };
}

/** Adds, edits or removes modifications, sometimes with the vendor code of one the design has. */
export function randomModificationEdit(design: Design, random: Random): EditAction | undefined {
  const strands = Array.from({ length: 1 + random(3) }, () => pickFrom(design.strands, random)).filter((s) => s !== undefined);
  if (strands.length === 0) return undefined;
  const location = pickFrom(["5'", "3'", 'internal'] as const, random)!;
  const targets = strands.flatMap((strand) => {
    const at = { helix: firstDomain(strand).helix, forward: firstDomain(strand).forward, offset: firstDomain(strand).start };
    if (location !== 'internal') return [{ strand: at }];
    const existing = [...strand.modificationsInt.keys()];
    if (existing.length === 0 && strandDnaLength(strand) === 0) return []; // every base deleted
    const baseIdx = existing.length > 0 && random(2) === 0 ? pickFrom(existing, random)! : random(strandDnaLength(strand));
    return [{ strand: at, baseIdx }];
  });
  if (random(4) === 0) return { type: 'removeModifications', targets: targets.slice(0, 1), location };
  const codes = design.strands.flatMap((strand) => [strand.modification5p, strand.modification3p, ...strand.modificationsInt.values()])
    .filter((mod) => mod?.location === location).map((mod) => mod!.vendorCode);
  const vendorCode = codes.length > 0 && random(2) === 0 ? pickFrom(codes, random)! : `/m${random(5)}/`;
  const common = { displayText: `M${random(3)}`, vendorCode, connectorLength: random(3) === 0 ? 2 : 4, unknownFields: {} };
  const modification = location === 'internal'
    ? { ...common, location, ...(random(2) === 0 ? { allowedBases: ['T'] } : {}) }
    : { ...common, location };
  return { type: random(2) === 0 ? 'addModifications' : 'editModifications', targets, modification };
}

/**
 * Sets names, labels, colors, scaffolds or vendor fields of one or two strands or substrands, or converts one or two
 * extensions to domains.
 */
export function randomFieldEdit(design: Design, random: Random): EditAction | undefined {
  const strands = [pickFrom(design.strands, random), random(2) === 0 ? pickFrom(design.strands, random) : undefined]
    .filter((s) => s !== undefined);
  if (strands.length === 0) return undefined;
  const at = strands.map((strand): Address => ({ helix: firstDomain(strand).helix, forward: firstDomain(strand).forward, offset: firstDomain(strand).start }));
  const text = (): string | null => random(4) === 0 ? null : `t${random(4)}`;
  const color = (): string => '#' + Array.from({ length: 6 }, () => '0123456789abcdef'[random(16)]).join('');
  switch (random(8)) {
    case 7: {
      const extensions = design.strands.flatMap((strand) => partsOf(strand, 'extension').map(({ part }) => part));
      const chosen = Array.from({ length: 1 + random(2) }, () => pickFrom(extensions, random)).filter((p) => p !== undefined);
      return chosen.length === 0 ? undefined : { type: 'convertExtensionsToDomains', extensions: chosen };
    }
    case 0: return { type: 'setStrandFields', strands: at, fields: random(2) === 0 ? { name: text() } : { label: text() } };
    case 1: return { type: 'setStrandFields', strands: at, fields: { color: color() } };
    case 2: {
      const kinds = new Set(['domain', 'loopout', 'extension5p', 'extension3p']);
      const parts = strands.flatMap((strand) => (['domain', 'loopout', 'extension'] as const).flatMap((mode) => partsOf(strand, mode)))
        .map(({ part }) => part).filter((part) => kinds.has(part.kind));
      const chosen = Array.from({ length: 1 + random(2) }, () => pickFrom(parts, random)).filter((p) => p !== undefined);
      const which = random(3);
      const fields = which === 0 ? { name: text() } : which === 1 ? { label: text() } : { color: random(4) === 0 ? null : color() };
      return chosen.length === 0 ? undefined : { type: 'setSubstrandFields', substrands: chosen, fields };
    }
    case 3: return { type: 'setScaffold', strands: at, isScaffold: random(2) === 0 };
    case 4: return { type: 'setVendorFields', strands: at, change: { scale: pickFrom(['25nm', '100nm'], random)!, purification: pickFrom(['STD', 'HPLC'], random)! } };
    case 5: return random(3) === 0
      ? { type: 'setVendorFields', strands: at, change: { plate: null } }
      : { type: 'setVendorFields', strands: at.slice(0, 1), change: { plate: `p${random(3)}`, well: `A${random(12) + 1}` } };
    default: return { type: 'removeVendorFields', strands: at };
  }
}

/** Assigns or removes DNA, or names domains after bound domains. */
/** Helix and group edits, as the side menu and helix context menu make them. */
export function randomHelixEdit(design: Design, random: Random): EditAction | undefined {
  const helices = [...design.helices.values()];
  const helix = pickFrom(helices, random);
  const groupNames = [...design.groups.keys()];
  const groupName = helix?.group ?? groupNames[0]!;
  const group = design.groups.get(groupName)!;
  const which = (): readonly number[] | 'all' => random(3) === 0 ? 'all' : helix ? [helix.idx] : [];
  switch (random(15)) {
    case 13: return { type: 'relaxRolls', helices: which() };
    case 14: {
      const crossovers = design.strands.flatMap((strand) => strand.substrands.flatMap((ss, i) => {
        const next = strand.substrands[i + 1];
        // not within one helix, which the Dart version turns to a meaningless angle
        return ss.type === 'domain' && next?.type === 'domain' && ss.helix !== next.helix ? [[ss, next] as const] : [];
      }));
      const picked = pickFrom(crossovers, random);
      if (!picked) return undefined;
      const [before, after] = picked;
      return {
        type: 'unstrainCrossover', rolls: [
          { helix: before.helix, other: after.helix, forward: before.forward, anchor: end3p(before).offset },
          { helix: after.helix, other: before.helix, forward: after.forward, anchor: end5p(after).offset },
        ],
      };
    }
    case 0: {
      const min = random(2) === 0 ? random(3) * 8 - 8 : undefined;
      return { type: 'setHelixOffsets', helices: which(), minOffset: min, maxOffset: min === undefined || random(2) === 0 ? 8 * (1 + random(12)) : undefined };
    }
    case 1: {
      const side = random(2) === 0 ? 'min' : 'max';
      return { type: 'fitHelicesToDomains', helices: which(), side, sameMax: side === 'max' && random(4) === 0 };
    }
    case 2: {
      const change = random(4) === 0 ? { start: random(16) } : random(3) === 0 ? { ticks: [random(4), 10 + random(10)] }
        : random(2) === 0 ? { distance: 5 + random(10) } : { periodicDistances: [7, 7, 8] };
      return helix && { type: 'setMajorTicks', helices: [helix.idx], change };
    }
    case 3: return helix && { type: 'setHelixRoll', helix: helix.idx, roll: random(360) };
    case 4: {
      if (helices.length === 0) return undefined;
      const chosen = [...new Set(Array.from({ length: 1 + random(3) }, () => pickFrom(helices, random)!.idx))];
      const replacements = random(3) === 0 && chosen.length > 1
        ? chosen.map((idx, i) => [idx, chosen[(i + 1) % chosen.length]!] as const)
        : chosen.map((idx) => [idx, random(4) === 0 ? pickFrom(helices, random)!.idx : 20 + random(30)] as const);
      return { type: 'changeHelixIdxs', replacements };
    }
    case 5:
      if (!helix) return undefined;
      return group.grid === 'none'
        ? { type: 'setHelixPosition', helix: helix.idx, position: { x: random(20) - 10, y: random(20) - 10, z: random(5) } }
        : { type: 'setHelixPosition', helix: helix.idx, gridPosition: { h: random(6) - 1, v: random(6) - 1 } };
    case 6: return {
      type: 'addGroup', name: random(3) === 0 ? groupName : `g${random(5)}`,
      fields: { grid: pickFrom(['square', 'honeycomb', 'hex', 'none'] as const, random)!, position: { x: random(30), y: random(30), z: 0 }, pitch: random(4) * 45 },
    };
    case 7: return { type: 'removeGroup', name: groupName };
    case 8: {
      const fields = random(3) === 0 ? { newName: random(3) === 0 ? pickFrom(groupNames, random)! : `r${random(5)}` }
        : random(2) === 0 ? { position: { x: random(30), y: random(30), z: random(3) }, pitch: random(4) * 90, yaw: random(2) * 30, roll: random(2) * 15 }
        : { helicesViewOrder: [...group.helicesViewOrder].sort(() => random(3) - 1) };
      return { type: 'changeGroup', name: groupName, fields };
    }
    case 9: return { type: 'changeGroup', name: groupName, what: 'geometry', fields: { geometry: randomGeometry(random) } };
    case 10: return { type: 'setGrid', group: groupName, grid: pickFrom(['square', 'honeycomb', 'hex', 'none'] as const, random)! };
    case 11: {
      if (helices.length === 0) return undefined;
      const chosen = [...new Set(Array.from({ length: 1 + random(3) }, () => pickFrom(helices, random)!.idx))];
      return { type: 'moveHelicesToGroup', helices: chosen, group: pickFrom(groupNames, random)! };
    }
    default: return { type: 'setGeometry', geometry: randomGeometry(random) };
  }
}

function randomGeometry(random: Random): Geometry {
  return {
    risePerBasePair: pickFrom([0.332, 0.34], random)!, helixRadius: pickFrom([1, 1.2], random)!, interHelixGap: pickFrom([1, 0.5], random)!,
    basesPerTurn: pickFrom([10.5, 10.4], random)!, minorGrooveAngle: pickFrom([150, 140], random)!, unknownFields: {},
  };
}

export function randomDnaEdit(design: Design, random: Random): EditAction | undefined {
  const strand = pickFrom(design.strands, random);
  if (!strand) return undefined;
  const domain = pickFrom(domainsOf(strand), random)!;
  const at: Address = { helix: domain.helix, forward: domain.forward, offset: domain.start };
  const kind = random(10);
  if (kind < 5) {
    const length = Math.max(1, strandDnaLength(strand) + random(9) - 4);
    // sometimes lower case, with spaces
    const bases = Array.from({ length }, () => 'ACGTacgt'[random(random(3) === 0 ? 8 : 4)]! + (random(20) === 0 ? ' ' : '')).join('');
    return { type: 'assignDna', strand: at, sequence: bases, assignComplements: random(4) > 0, keepBoundSequences: random(2) === 0 };
  }
  if (kind < 6) return { type: 'assignDnaComplementsFromBoundStrands', strands: [at] };
  if (kind < 8) return random(6) === 0 ? { type: 'removeAllDna' } : { type: 'removeDna', strands: [at], alsoBound: random(2) === 0 };
  return random(2) === 0
    ? { type: 'assignDomainNameComplementsFromBoundStrands', strands: [at] }
    : { type: 'assignDomainNameComplementsFromBoundDomains', domains: [at] };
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
  if (kind < 45) return kind < 25 ? randomDeletion(design, random) : randomMove(state, random);
  if (kind < 50) {
    const entry = pick([...design.groups]);
    if (!entry) return undefined;
    const [group, { grid }] = entry;
    return grid === 'none'
      ? { type: 'addHelix', group, position: { x: random(100) / 4, y: random(100) / 4, z: 0 } }
      : { type: 'addHelix', group, gridPosition: { h: random(40) - 20, v: random(40) + 60 } };
  }
  if (!strand) return undefined;
  if (kind < 72) {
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
  if (kind < 90) {
    const end = pick(strandEnds(strand));
    return end && { type: 'ligate', end };
  }
  if (kind < 92) {
    const helix = pick([...design.helices.values()])!;
    const start = helix.minOffset + random(helix.maxOffset - helix.minOffset + 2) - 1;
    return { type: 'addStrand', helix: helix.idx, forward: random(2) === 0, start, end: start + 1 + random(random(3) === 0 ? 60 : 12) };
  }
  if (kind < 95) {
    // an end next to a crossover or loopout, and the end of another strand
    const ends = strand.circular ? [] : strand.substrands.flatMap((ss, i) => {
      if (ss.type !== 'domain') return [];
      const before = strand.substrands[i - 1], after = strand.substrands[i + 1];
      return [
        ...(before && before.type !== 'extension' ? [{ end: end5p(ss), linker: before.type === 'loopout' ? 'loopout' : 'crossover' } as const] : []),
        ...(after && after.type !== 'extension' ? [{ end: end3p(ss), linker: after.type === 'loopout' ? 'loopout' : 'crossover' } as const] : []),
      ];
    });
    const fixed = pick(ends);
    const to = fixed && strandEnds(pick(design.strands)!).find((end) => end.is5p !== fixed.end.is5p);
    return fixed && to && { type: 'moveLinker', fixedEnd: fixed.end, to, linker: fixed.linker };
  }
  if (kind < 97) {
    // ends at an offset where several strands end, and maybe a few others
    const all = design.strands.flatMap(strandEnds);
    const byOffset = Map.groupBy(all, (end) => end.offset);
    const atOffset = pick([...byOffset.values()].filter((ends) => ends.length > 1)) ?? [];
    const ends = [...new Set([...atOffset.filter(() => random(4) > 0), ...Array.from({ length: random(3) }, () => pick(all)!)])].filter(Boolean);
    return ends.length === 0 ? undefined : { type: 'joinEndsByCrossovers', ends };
  }
  if (kind < 98) {
    const strands = [...new Set([strand, ...Array.from({ length: random(3) }, () => pick(design.strands)!)])];
    return {
      type: 'reflectStrands', strands: strands.map((s) => ({ helix: firstDomain(s).helix, forward: firstDomain(s).forward, offset: firstDomain(s).start })),
      horizontal: random(2) === 0, reversePolarity: random(2) === 0,
    };
  }
  const firstEnd = pick(strandEnds(strand));
  const other = random(4) === 0 ? strand : pick(design.strands)!;
  const secondEnd = firstEnd && strandEnds(other).find((end) => end.is5p !== firstEnd.is5p);
  return firstEnd && secondEnd && { type: 'joinStrandsByCrossover', firstEnd, secondEnd };
}
