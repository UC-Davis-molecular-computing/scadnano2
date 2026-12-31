// Everything the user can do, as plain objects. An action says what to do; the reducers do it.

import type { AutobreakOptions } from './reducers/autobreak.ts';
import type { DnaAssignment } from './reducers/dna.ts';
import type { ModificationTarget } from './reducers/modifications.ts';
import type { StrandFields, SubstrandFields, VendorFieldsChange } from './reducers/strandFields.ts';
import type { Design, Geometry, Grid, GridPosition, HelixGroup, Modification, Position3D } from './state/design.ts';
import type { HelixCoordinatesOptions } from './reducers/helixCoordinates.ts';
import type { GroupFields, Helices, MajorTicksChange } from './reducers/helices.ts';
import type { EditMode } from './state/editModes.ts';
import type { Part, SelectMode } from './state/parts.ts';
import type { Address, DomainEnd } from './state/queries.ts';
import type { ExtensionFields } from './reducers/loopoutsExtensions.ts';
import type { SelectHow, StrandTrait } from './reducers/selection.ts';

/** An action that edits the design, and that can be undone. */
export type EditAction =
  /** Cuts a domain between `offset - 1` and `offset`. */
  | { readonly type: 'nick'; readonly helix: number; readonly forward: boolean; readonly offset: number }
  /** Joins the strand with this end to the strand that ends right next to it on the same helix. */
  | { readonly type: 'ligate'; readonly end: DomainEnd }
  /**
   * Joins the ends of two strands, or of one. The new strand gets the color of the scaffold if exactly one of them is
   * a scaffold, otherwise that of the strand with `firstEnd`.
   */
  | { readonly type: 'joinStrandsByCrossover'; readonly firstEnd: DomainEnd; readonly secondEnd: DomainEnd }
  /** See `reflectStrands`. */
  | { readonly type: 'reflectStrands'; readonly strands: readonly Address[]; readonly horizontal: boolean; readonly reversePolarity: boolean }
  /** See `joinEndsByCrossovers`. */
  | { readonly type: 'joinEndsByCrossovers'; readonly ends: readonly DomainEnd[] }
  | { readonly type: 'setHelixOffsets'; readonly helices: Helices; readonly minOffset?: number; readonly maxOffset?: number }
  | { readonly type: 'fitHelicesToDomains'; readonly helices: Helices; readonly side: 'min' | 'max'; readonly sameMax?: boolean }
  | { readonly type: 'setMajorTicks'; readonly helices: Helices; readonly change: MajorTicksChange }
  | { readonly type: 'setHelixRoll'; readonly helix: number; readonly roll: number }
  | { readonly type: 'relaxRolls'; readonly helices: Helices }
  /** See `setHelixCoordinatesOrProblem`. */
  | ({ readonly type: 'setHelixCoordinates' } & HelixCoordinatesOptions)
  /**
   * At a crossover, turns each of its two helices so that the backbone points at the other one. `anchor` is the offset of
   * the end of the domain on `helix` at the crossover.
   */
  | {
    readonly type: 'unstrainCrossover';
    readonly rolls: readonly { readonly helix: number; readonly other: number; readonly forward: boolean; readonly anchor: number }[];
  }
  /** Pairs of old and new idx. */
  | { readonly type: 'changeHelixIdxs'; readonly replacements: readonly (readonly [number, number])[] }
  | ({ readonly type: 'setHelixPosition'; readonly helix: number } & ({ readonly gridPosition: GridPosition } | { readonly position: Position3D }))
  | { readonly type: 'addGroup'; readonly name: string; readonly fields: Partial<Omit<HelixGroup, 'helicesViewOrder'>> }
  | { readonly type: 'removeGroup'; readonly name: string }
  /** See `changeGroup`. `what` only says what the Edit menu calls it. */
  | {
    readonly type: 'changeGroup'; readonly name: string; readonly what?: 'move' | 'geometry';
    readonly fields: GroupFields & { readonly newName?: string; readonly geometry?: Geometry | null };
  }
  | { readonly type: 'setGrid'; readonly group: string; readonly grid: Grid }
  | { readonly type: 'moveHelicesToGroup'; readonly helices: readonly number[]; readonly group: string }
  | { readonly type: 'setGeometry'; readonly geometry: Geometry }
  /** A new staple strand with one domain from `start` to `end` (exclusive). */
  | { readonly type: 'addStrand'; readonly helix: number; readonly forward: boolean; readonly start: number; readonly end: number }
  /** See `moveLinker`. `linker` only says what the Edit menu calls it. */
  | { readonly type: 'moveLinker'; readonly fixedEnd: DomainEnd; readonly to: DomainEnd; readonly linker: 'crossover' | 'loopout' }
  /** `gridPosition` if the group has a grid, otherwise `position`. */
  | { readonly type: 'addHelix'; readonly group: string; readonly gridPosition: GridPosition }
  | { readonly type: 'addHelix'; readonly group: string; readonly position: Position3D }
  /** Also deletes the domains on the helix. */
  | { readonly type: 'removeHelix'; readonly helix: number }
  | { readonly type: 'deleteSelectedHelices' }
  /** Deletes the selected strands and parts of strands. */
  | { readonly type: 'deleteSelected' }
  /** `strands` has the address of any one base of each strand. */
  | { readonly type: 'deleteStrands'; readonly strands: readonly Address[] }
  /**
   * Moves strands as far as `to` is from `from`. If these have different directions, all domains change direction.
   * `extendHelices` makes helices longer where needed.
   */
  | {
    readonly type: 'moveStrands'; readonly strands: readonly Address[];
    readonly from: Address; readonly to: Address; readonly extendHelices: boolean;
  }
  /**
   * Adds the strands in `text`, which is from `writeCopiedStrands`. Without `to`, they go where they were copied from if
   * that place is free. Otherwise the first copy goes to the first free place below, or else to the right. Each later
   * copy goes as far from the one before, or again as far if that place is not free.
   */
  | {
    readonly type: 'pasteStrands'; readonly text: string; readonly to?: Address;
    readonly keepColor: boolean; readonly extendHelices: boolean;
    /** If the y-axis is inverted. `to` is for the topmost helix, which is then the last in the order. */
    readonly bottomUp?: boolean;
  }
  /**
   * Moves domains as far as `to` is from `from`, while the rest of their strands stays where it is. `domains` has the
   * address of any one base of each domain.
   */
  | {
    readonly type: 'moveDomains'; readonly domains: readonly Address[];
    readonly from: Address; readonly to: Address;
  }
  /** Moves the ends of domains by `delta` offsets, which makes the domains longer or shorter. */
  | { readonly type: 'moveEnds'; readonly ends: readonly DomainEnd[]; readonly delta: number }
  /**
   * Adds an insertion of 1 base, or a deletion, also in the other direction. With `allHelices`, also on the other
   * helices in the group.
   */
  | {
    readonly type: 'addInsertion' | 'addDeletion';
    readonly helix: number; readonly forward: boolean; readonly offset: number; readonly allHelices: boolean;
  }
  /** Removes an insertion or deletion, also in the other direction. */
  | {
    readonly type: 'removeInsertion' | 'removeDeletion';
    readonly helix: number; readonly forward: boolean; readonly offset: number;
  }
  /** `length` is the number of extra bases. `alsoOpposite` also changes the insertions in the other direction. */
  | {
    readonly type: 'setInsertionLengths'; readonly insertions: readonly Address[]; readonly length: number;
    readonly alsoOpposite: boolean;
  }
  /** Replaces insertions and deletions by longer and shorter domains. */
  | { readonly type: 'inlineInsertionsDeletions' }
  /**
   * Changes loopouts, or crossovers into loopouts, or with length 0, loopouts into crossovers. Each is given by the 3'
   * end of the domain before it.
   */
  | { readonly type: 'setLoopoutLengths'; readonly loopouts: readonly Address[]; readonly length: number }
  | { readonly type: 'addExtension'; readonly end: DomainEnd; readonly numBases: number }
  /** Each extension is given by the end of the domain next to it. */
  | { readonly type: 'changeExtensions'; readonly extensions: readonly DomainEnd[]; readonly fields: ExtensionFields }
  /** See `DnaAssignment`. */
  | ({ readonly type: 'assignDna' } & DnaAssignment)
  /** Each strand gets the complement of the DNA of the strands bound to it. Strands are given by any of their bases. */
  | { readonly type: 'assignDnaComplementsFromBoundStrands'; readonly strands: readonly Address[] }
  | { readonly type: 'removeDna'; readonly strands: readonly Address[]; readonly alsoBound: boolean }
  | { readonly type: 'removeAllDna' }
  /** Replaces all staples by long ones along the whole scaffold. */
  | { readonly type: 'autostaple' }
  /** Cuts long strands into shorter ones, all staples or the strands with these 5' ends. See `autobreak`. */
  | ({ readonly type: 'autobreak'; readonly strands: readonly Address[] | 'staples' } & AutobreakOptions)
  /** Names domains after the bound domains with the same start and end: `a*` after `a`, and `a` after `a*`. */
  | { readonly type: 'assignDomainNameComplementsFromBoundStrands'; readonly strands: readonly Address[] }
  | { readonly type: 'assignDomainNameComplementsFromBoundDomains'; readonly domains: readonly Address[] }
  /** See `setModifications`. Adding and editing do the same; only the description in the Edit menu differs. */
  | {
    readonly type: 'addModifications' | 'editModifications'; readonly targets: readonly ModificationTarget[];
    readonly modification: Modification;
  }
  | { readonly type: 'removeModifications'; readonly targets: readonly ModificationTarget[]; readonly location: Modification['location'] }
  /** Strands are given by any of their bases. */
  | { readonly type: 'setStrandFields'; readonly strands: readonly Address[]; readonly fields: StrandFields }
  /** Domains, loopouts and extensions, given as parts. */
  | { readonly type: 'setSubstrandFields'; readonly substrands: readonly Part[]; readonly fields: SubstrandFields }
  | { readonly type: 'setScaffold'; readonly strands: readonly Address[]; readonly isScaffold: boolean }
  | { readonly type: 'setVendorFields'; readonly strands: readonly Address[]; readonly change: VendorFieldsChange }
  | { readonly type: 'removeVendorFields'; readonly strands: readonly Address[] }
  /** One or two extensions, given as parts. */
  | { readonly type: 'convertExtensionsToDomains'; readonly extensions: readonly Part[] }
  /** Shows the design's file again, after something else changed it. */
  | { readonly type: 'replaceDesign'; readonly design: Design }
  /** Several edits that are undone together. */
  | { readonly type: 'batch'; readonly description: string; readonly actions: readonly EditAction[] };

export type Action =
  | EditAction
  /** Shows another design, for example one from a file, and forgets the edits made to the previous one. */
  | { readonly type: 'loadDesign'; readonly design: Design }
  | { readonly type: 'undo'; readonly times: number }
  | { readonly type: 'redo'; readonly times: number }
  | { readonly type: 'clearUndo' }
  /** Selects strands or parts of strands, but only those that the select modes allow. */
  | { readonly type: 'select'; readonly parts: readonly Part[]; readonly how: SelectHow }
  /** Also selects everything that the select modes allow, in the whole design or only in `group`. */
  | { readonly type: 'selectAll'; readonly group?: string }
  /** Also selects the strands that, for each of the traits, have the same as at least one of the selected strands. */
  | { readonly type: 'selectSimilarStrands'; readonly traits: readonly StrandTrait[]; readonly excludeScaffolds: boolean }
  | { readonly type: 'selectHelices'; readonly helices: readonly number[]; readonly how: SelectHow }
  /** Unselects everything, also helices unless `partsOnly`. */
  | { readonly type: 'clearSelection'; readonly partsOnly?: boolean }
  /** Changing the select modes unselects all strands and their parts. */
  | { readonly type: 'toggleSelectMode'; readonly mode: SelectMode }
  | { readonly type: 'addSelectModes'; readonly modes: readonly SelectMode[] }
  | { readonly type: 'toggleEditMode'; readonly mode: EditMode }
  /** Brings back saved modes. */
  | { readonly type: 'setModes'; readonly editModes: readonly EditMode[]; readonly selectModes: readonly SelectMode[] };

/** What the Edit menu calls an action. */
export function describeAction(action: EditAction): string {
  switch (action.type) {
    case 'nick': return 'nick';
    case 'ligate': return 'ligate';
    case 'joinStrandsByCrossover': return 'add crossover';
    case 'joinEndsByCrossovers': return 'join strands by multiple crossovers';
    case 'reflectStrands': return `reflect strand${action.strands.length === 1 ? '' : 's'} ${action.horizontal ? 'horizontally' : 'vertically'}`;
    case 'moveLinker': return `move ${action.linker}`;
    case 'addStrand': return 'create strand';
    case 'setHelixOffsets': return action.helices === 'all' ? 'change all helix offsets' : 'change helix offset';
    case 'fitHelicesToDomains': return `set helix ${action.side} offset`;
    case 'setMajorTicks': return action.change.ticks ? 'change helix major ticks'
      : action.change.distance !== undefined || action.change.periodicDistances ? 'change helix major tick distance' : 'change helix major tick start';
    case 'setHelixRoll': return 'set helix roll';
    case 'relaxRolls': return 'set helix rolls to unstrain crossovers';
    case 'setHelixCoordinates': return 'set helix coordinates based on crossovers';
    case 'unstrainCrossover': return 'unstrain backbone at crossover';
    case 'changeHelixIdxs': return 'set helix idx';
    case 'setHelixPosition': return 'gridPosition' in action ? 'set helix grid position' : 'set helix position';
    case 'addGroup': return 'create new helix group';
    case 'removeGroup': return 'remove group';
    case 'changeGroup': return action.what === 'move' ? 'move helix group'
      : action.what === 'geometry' ? 'set helix group geometric parameters' : 'adjust helix group';
    case 'setGrid': return 'change grid';
    case 'moveHelicesToGroup': return 'move helices to group';
    case 'setGeometry': return 'set geometric parameters';
    case 'addHelix': return 'create helix';
    case 'removeHelix': return 'delete helix';
    case 'deleteSelectedHelices': return 'delete selected helices';
    case 'deleteSelected': return 'delete selected items';
    case 'deleteStrands': return 'delete strands';
    case 'moveStrands': return 'move strands';
    case 'pasteStrands': return 'paste strands';
    case 'moveDomains': return 'move domains';
    case 'moveEnds': return 'move DNA ends';
    case 'addInsertion': return 'add insertion';
    case 'addDeletion': return 'add deletion';
    case 'removeInsertion': return 'remove insertion';
    case 'removeDeletion': return 'remove deletion';
    case 'setInsertionLengths': return 'change insertion length';
    case 'inlineInsertionsDeletions': return 'inline insertions/deletions';
    case 'setLoopoutLengths': return 'change loopout length';
    case 'addExtension': return 'add extension';
    case 'changeExtensions': return 'change extension';
    case 'assignDna': return 'assign DNA sequence';
    case 'convertExtensionsToDomains': return action.extensions.length > 1
      ? 'convert extensions to bound domains on new helix' : 'convert extension to domain on new helix';
    case 'setStrandFields': return describeFields('strand', action.fields);
    case 'setSubstrandFields': {
      const kinds = new Set(action.substrands.map(({ kind }) => kind.startsWith('extension') ? 'extension' : kind));
      return describeFields(kinds.size === 1 ? [...kinds][0]! : 'substrand', action.fields);
    }
    case 'setScaffold': return action.isScaffold ? 'set scaffold' : 'set staple';
    case 'setVendorFields': return action.change.plate === null || action.change.well === null
      ? 'remove plate/well vendor fields' : 'assign vendor fields';
    case 'removeVendorFields': return 'remove vendor fields';
    case 'addModifications': return action.targets.length === 1 ? 'add modification' : 'add modifications';
    case 'editModifications': return action.targets.length === 1 ? 'edit modification' : 'edit modifications';
    case 'removeModifications': return action.targets.length === 1 ? 'remove modification' : 'remove modifications';
    case 'assignDnaComplementsFromBoundStrands': return 'add DNA complement from bound strands';
    case 'removeDna': case 'removeAllDna': return 'remove DNA sequence';
    case 'assignDomainNameComplementsFromBoundStrands': return 'assign domain name complement from bound strands';
    case 'assignDomainNameComplementsFromBoundDomains': return 'assign domain name complement from bound domains';
    case 'autostaple': return 'autostaple';
    case 'autobreak': return 'autobreak';
    case 'replaceDesign': return 'load changed file';
    case 'batch': return action.description;
  }
}

/** For example 'set domain name and color', or 'remove strand label' if every value given is null. */
function describeFields(what: string, fields: StrandFields | SubstrandFields): string {
  const names = (['name', 'label', 'color'] as const).filter((key) => fields[key] !== undefined);
  const verb = names.length > 0 && names.every((key) => fields[key] === null) ? 'remove' : 'set';
  const list = names.length <= 1 ? names[0] ?? 'fields' : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
  return `${verb} ${what} ${list}`;
}
