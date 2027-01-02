// What right-clicking strands, their parts and helices offers, and the dialogs that ask what to change, as in the Dart
// version, with these differences:
// - An item that can change several things changes what is clicked and everything selected of the same kind, and its dialog
//   says how many. In the Dart version some items leave out what is clicked, or change only that. Only what makes no sense
//   for several is for the clicked one alone: assigning DNA or a well, adding an extension, the length and angle of an
//   extension, unstraining a crossover, and an index, roll or position of a helix.
// - Setting a label of domains does not also label all domains of the selected strands.
// - An empty name or label removes it.
// - Cancel really cancels when converting a crossover to a loopout, where the Dart version still makes one of 1 base.
// - The length of an insertion always changes on both strands, also when several are selected.
// - Each item is one edit to undo. In the Dart version vendor fields take one for each strand.
// - Deletions have the menu of their strand, and helices have theirs also when the helix circles are not shown.

import { geometryOfGroup } from '../geometry/layout.ts';
import { assignDnaOrProblem, complementsFromBoundStrandsOrProblem } from '../reducers/dna.ts';
import { baseIdxAt } from '../reducers/insertionsDeletions.ts';
import { currentModification } from '../reducers/modifications.ts';
import { reflectStrandsOrProblem } from '../reducers/reflect.ts';
import { appReducer } from '../reducers/appReducer.ts';
import {
  DEFAULT_CONNECTOR_LENGTH, type Design, type Domain, type Extension, type Helix, type Loopout, type Modification, type Strand, type Substrand,
} from '../state/design.ts';
import { partKey, partsOf, type Part, type PartKind } from '../state/parts.ts';
import {
  dnaLength, domainsOf, end3p, end5p, firstDomain, helixPosition, lastDomain, majorTicks, offset3p, offset5p, strandDnaLength,
  strandDnaSequence, strandsAt, type DomainEnd,
} from '../state/queries.ts';
import type { EditAction } from '../actions.ts';
import type { Helices, MajorTicksChange } from '../reducers/helices.ts';
import type { Hit } from '../view/pick.ts';
import { settings } from '../view/settings.svelte.ts';
import type { MenuItem } from './contextMenu.svelte.ts';
import { ask, checkbox, choice, color, decimal, integer, text } from './dialog.svelte.ts';
import { focusInOxview } from './oxview.svelte.ts';
import { app } from './store.svelte.ts';

/** What the dialogs were last answered with, where the Dart version offers it again. */
const last = {
  assignComplements: true,
  keepBoundSequences: true,
  helices: 'all helices',
  modification: new Map<Modification['location'], Modification>(),
};

const when = (condition: boolean, ...items: MenuItem[]): MenuItem[] => condition ? items : [];
/** The clicked part, and the selected ones of these kinds. */
function withSelected(part: Part, kinds: readonly PartKind[] = [part.kind]): Part[] {
  const selected = [...app.state.selection.values()].filter((p) => kinds.includes(p.kind) && partKey(p) !== partKey(part));
  return [part, ...selected];
}
const strandPart = (strand: Strand): Part => partsOf(strand, 'strand')[0]!.part;
const strandsOf = (parts: readonly Part[]): Strand[] => [...strandsAt(app.state.design!, parts)];
/** "set name", or "set name of 3 strands". */
const titleFor = (title: string, count: number, what: string): string => count === 1 ? title : `${title} of ${count} ${what}s`;
/** Whether an edit would do nothing, for example because there is no room. */
const doesNothing = (action: EditAction): boolean => appReducer(app.state, action).design === app.state.design;
/** The value that all have, if they have the same. */
const shared = <T, V>(items: readonly T[], value: (item: T) => V): V | undefined => {
  const values = new Set(items.map(value));
  return values.size === 1 ? [...values][0] : undefined;
};

/** The menu for the top thing under the pointer in the main view. */
export function menuForHit({ strand, parts, domain, offset }: Hit): MenuItem[] {
  const top = parts[0]!;
  const substrand = <T extends Substrand>(find: (ss: T, i: number) => boolean) => strand.substrands.find((ss, i) => find(ss as T, i)) as T;
  const inStrand = partsOf(strand, top.kind.startsWith('extension') ? 'extension' : top.kind === 'loopout' ? 'loopout' : 'strand')
    .find((p) => partKey(p.part) === partKey(top));
  const own = inStrand && strand.substrands[inStrand.substrandIdx];
  switch (top.kind) {
    case 'crossover': return crossoverMenu(strand, top);
    case 'loopout': return loopoutMenu(top, own as Loopout, strand);
    case 'extension5p': case 'extension3p': return extensionMenu(top, own as Extension, strand);
    case 'insertion': return insertionMenu(top, substrand<Domain>((ss) => ss.type === 'domain' && isOn(ss, top)));
    case 'modification5p': case 'modification3p': case 'modificationInt': return modificationMenu(strand, top);
    default: {
      // the domain next to the end of an extension, or for the name of a strand, its first domain
      const at = domain ?? domainsOf(strand).find((d) => top.kind !== 'strand' && isOn(d, top)) ?? firstDomain(strand);
      const end = top.kind.endsWith('5p') ? "5'" : top.kind.endsWith('3p') ? "3'" : undefined;
      // the end's own base, or the one under the pointer, which for a name can be past the domain
      const base = Math.min(at.end - 1, Math.max(at.start, end || offset === undefined ? top.offset : offset));
      // the free end of an extension is an end of the strand too
      const last = strandDnaLength(strand) - 1;
      const baseIdx = top.kind === 'strandEnd5p' ? 0 : top.kind === 'strandEnd3p' ? last : Math.min(baseIdxAt(strand, at, base), last);
      return strandMenu(strand, at, end, base, baseIdx);
    }
  }
}
const isOn = (domain: Domain, part: Part): boolean =>
  domain.helix === part.helix && domain.forward === part.forward && domain.start <= part.offset && part.offset < domain.end;

// ---- Strands and domains

const reflection = (how: 'horizontal' | 'vertical', reversed: boolean, before: string[], after: string[]): string => [
  `replace strand(s) with ${how} mirror image, ${reversed ? 'with polarity reversed' : 'without reversing polarity'} “vertically”`, '',
  'For example,', 'before:', ...before.map((line) => `  ${line}`), 'after:', ...after.map((line) => `  ${line}`),
].join('\n');

function strandMenu(strand: Strand, domain: Domain, end: "5'" | "3'" | undefined, offset: number, baseIdx: number): MenuItem[] {
  const clicked = strandPart(strand), domainPart: Part = { kind: 'domain', ...addressOf(end5p(domain)) };
  const targets = withSelected(clicked), strands = strandsOf(targets), n = targets.length;
  const reflect = (horizontal: boolean, reversePolarity: boolean) => () => {
    const result = reflectStrandsOrProblem(app.state.design!, targets, horizontal, reversePolarity);
    if (typeof result === 'string') alert(result);
    else app.dispatch({ type: 'reflectStrands', strands: targets, horizontal, reversePolarity });
  };
  const has = (type: 'first' | 'last') => (type === 'first' ? strand.substrands[0] : strand.substrands.at(-1))?.type === 'extension';
  const naming = namingItems(domainPart, domain, strand);
  return [
    {
      label: 'edit DNA', items: [
        { label: 'assign DNA…', title: 'Assign a specific DNA sequence to this strand (and optionally assign complementary sequence to strands bound to it).', run: () => assignDna(strand) },
        {
          label: 'assign DNA complement from bound strands',
          title: 'If other strands bound to this strand (or the selected strands) have DNA already assigned, assign the complementary DNA sequence to this strand.'
            + '\n\nIf two selected strands are bound to each other and have mismatches, the bases of one of them are kept, and the other is changed.',
          run: () => {
            const result = complementsFromBoundStrandsOrProblem(app.state.design!, targets);
            if (typeof result === 'string') alert(result);
            else app.dispatch({ type: 'assignDnaComplementsFromBoundStrands', strands: targets });
          },
        },
        ...when(strands.some((s) => strandDnaSequence(s) !== undefined), { label: 'remove DNA…', run: () => removeDna(targets) }),
      ],
    },
    { label: 'add modification…', run: () => addModification(strand, domain, end, offset) },
    ...when(settings.showOxview, {
      label: 'focus in oxView', title: 'Select this base in the oxView window, and move its camera there.',
      run: () => focusInOxview(app.state.design!, strand, baseIdx),
    }),
    {
      label: 'edit vendor fields', items: [
        { label: 'assign scale/purification…', run: () => assignScale(targets, strands) },
        {
          label: 'assign plate/well…', disabled: !strands.every((s) => s.vendorFields),
          title: 'Needs a scale and purification first.', run: () => assignPlate(targets, strands),
        },
        ...when(strands.some((s) => s.vendorFields), { label: 'remove all vendor fields', run: () => app.dispatch({ type: 'removeVendorFields', strands: targets }) }),
        ...when(strands.some((s) => s.vendorFields?.plate !== undefined), {
          label: 'remove plate/well', run: () => app.dispatch({ type: 'setVendorFields', strands: targets, change: { plate: null, well: null } }),
        }),
      ],
    },
    {
      label: strand.isScaffold ? 'set as non-scaffold' : 'set as scaffold',
      run: () => app.dispatch({ type: 'setScaffold', strands: targets, isScaffold: !strand.isScaffold }),
    },
    {
      label: 'color', items: [
        {
          label: 'set strand color…', run: async () => {
            const answer = await ask({ title: titleFor('set color', n, 'strand'), fields: { color: color('color', strand.color) } });
            if (answer) app.dispatch({ type: 'setStrandFields', strands: targets, fields: answer });
          },
        },
        ...naming.color,
      ],
    },
    {
      label: 'edit name', items: [
        {
          label: 'set strand name…', run: async () => {
            const answer = await ask({ title: titleFor('set name', n, 'strand'), fields: { name: text('name', strand.name ?? '') } });
            if (answer) app.dispatch({ type: 'setStrandFields', strands: targets, fields: { name: answer.name || null } });
          },
        },
        ...when(strands.some((s) => s.name !== undefined), {
          label: 'remove strand name', run: () => app.dispatch({ type: 'setStrandFields', strands: targets, fields: { name: null } }),
        }),
        ...naming.name,
        {
          label: 'assign domain name complement from bound strands',
          title: 'If other strands bound to this strand (or the selected strands) have domain names already assigned, assign the complementary domain names to this strand: '
            + 'a* for a, and a for a*.\n\nTo use this feature for individual domains instead of all domains on the strand, set select mode to domain. '
            + 'Then only clicked and selected domains will be affected.',
          run: () => app.dispatch(app.state.selectModes.has('domain')
            ? { type: 'assignDomainNameComplementsFromBoundDomains', domains: withSelected(domainPart) }
            : { type: 'assignDomainNameComplementsFromBoundStrands', strands: targets }),
        },
      ],
    },
    {
      label: 'edit label', items: [
        {
          label: 'set strand label…', run: async () => {
            const answer = await ask({ title: titleFor('set label', n, 'strand'), fields: { label: text('label', strand.label ?? '', { rows: 8 }) } });
            if (answer) app.dispatch({ type: 'setStrandFields', strands: targets, fields: { label: answer.label || null } });
          },
        },
        ...when(strands.some((s) => s.label !== undefined), {
          label: 'remove strand label', run: () => app.dispatch({ type: 'setStrandFields', strands: targets, fields: { label: null } }),
        }),
        ...naming.label,
      ],
    },
    {
      label: 'reflect', items: [
        {
          label: 'reflect horizontally', run: reflect(true, false),
          title: reflection('horizontal', false, ["strand's 5' end on helix 0", "strand's 3' end on helix 1"], ["strand's 5' end on helix 0", "strand's 3' end on helix 1"]),
        },
        {
          label: 'reflect horizontally (reverse vertical polarity)', run: reflect(true, true),
          title: reflection('horizontal', true, ["strand's 5' end on helix 0", "strand's 3' end on helix 1"], ["strand's 5' end on helix 1", "strand's 3' end on helix 0"]),
        },
        {
          label: 'reflect vertically', run: reflect(false, false),
          title: reflection('vertical', false, ["strand's 5' end is on a helix below that of the strand's 3' end"], ["strand's 5' end is still on a helix below that of the strand's 3' end"]),
        },
        {
          label: 'reflect vertically (reverse vertical polarity)', run: reflect(false, true),
          title: reflection('vertical', true, ["strand's 5' end is on a helix below that of the strand's 3' end"], ["strand's 5' end is now on a helix above that of the strand's 3' end"]),
        },
      ],
    },
    {
      label: 'add extension…', disabled: strand.circular || (has('first') && has('last')),
      title: 'Add single-stranded bases at an end of this strand, on no helix.',
      run: async () => {
        const ends = [...(has('first') ? [] : ["5'"]), ...(has('last') ? [] : ["3'"])];
        const answer = await ask({
          title: 'add extension', fields: {
            end: choice('end of strand', ends, end !== "5'" && ends.includes("3'") ? "3'" : ends[0]!),
            numBases: integer('number of bases', 5, { min: 1, title: 'number of bases to include in this extension' }),
          },
        });
        if (answer) app.dispatch({ type: 'addExtension', end: answer.end === "5'" ? end5p(firstDomain(strand)) : end3p(lastDomain(strand)), numBases: answer.numBases });
      },
    },
  ];
}
const addressOf = ({ helix, forward, offset }: DomainEnd) => ({ helix, forward, offset });

/** Setting and removing the name, label and color of domains, loopouts or extensions. */
function namingItems(part: Part, substrand: Substrand, strand: Strand) {
  const what = substrand.type, kinds: PartKind[] = what === 'extension' ? ['extension5p', 'extension3p'] : [part.kind];
  const targets = withSelected(part, kinds);
  const set = (fields: { name?: string | null; label?: string | null; color?: string | null }) =>
    app.dispatch({ type: 'setSubstrandFields', substrands: targets, fields });
  const items = (field: 'name' | 'label' | 'color', setIt: () => unknown): MenuItem[] => [
    { label: `set ${what} ${field}…`, run: setIt },
    // also for others that are selected, which are not looked up for each menu
    ...when(substrand[field] !== undefined || targets.length > 1, { label: `remove ${what} ${field}`, run: () => set({ [field]: null }) }),
  ];
  const title = (field: string) => titleFor(`set ${field}`, targets.length, what);
  return {
    name: items('name', async () => {
      const answer = await ask({ title: title('name'), fields: { name: text('name', substrand.name ?? '') } });
      if (answer) set({ name: answer.name || null });
    }),
    label: items('label', async () => {
      const answer = await ask({ title: title('label'), fields: { label: text('label', substrand.label ?? '', { rows: 8 }) } });
      if (answer) set({ label: answer.label || null });
    }),
    color: items('color', async () => {
      const present = substrand.color ?? strand.color;
      const answer = await ask({ title: title('color'), fields: { color: color('color', present) } });
      // OK without choosing one leaves a substrand with the strand's color as it is, so that it still follows the strand
      if (answer && (answer.color !== present || targets.length > 1)) set(answer);
    }),
  };
}

const ROTATION = `The standard M13 sequence (p7249) is circular, so GenBank lists its bases starting at a particular point we call 0. The “rotation” here means to advance the start of the sequence by this many bases from the one GenBank calls position 0. For example, for the circular sequence AACCGGTT:
- rotation 0: AACCGGTT
- rotation 1: ACCGGTTA
- rotation 2: CCGGTTAA
- rotation 3: CGGTTAAC
- rotation 4: GGTTAACC
- ...`;

const TYPED = '(the one above)';
/** Where M13 is usually cut, which the Dart version suggests for the standard variant. */
const usualRotation = (scaffold: string): number => scaffold.startsWith('M13 (p7249') ? 5587 : 0;

async function assignDna(strand: Strand) {
  const { SCAFFOLD_SEQUENCES } = await import('../state/scaffoldSequences.ts');
  const sequenceOf = ({ sequence, scaffold, rotation }: { sequence: string; scaffold: string; rotation: number }): string => {
    const dna = SCAFFOLD_SEQUENCES.get(scaffold);
    if (!dna) return sequence;
    const cut = ((rotation % dna.length) + dna.length) % dna.length;
    return dna.slice(cut) + dna.slice(0, cut);
  };
  const actionFor = (v: { sequence: string; scaffold: string; rotation: number; assignComplements: boolean; keepBoundSequences: boolean }) =>
    ({ strand: strandPart(strand), sequence: sequenceOf(v), assignComplements: v.assignComplements, keepBoundSequences: v.assignComplements && v.keepBoundSequences });
  const answer = await ask({
    title: `assign DNA sequence to a strand of ${strandDnaLength(strand)} bases`,
    link: { label: 'Information about sequence variants', url: 'https://scadnano.readthedocs.io/projects/python/en/latest/#scadnano.M13Variant' },
    fields: {
      sequence: text('sequence', strandDnaSequence(strand) ?? '', { rows: 4, title: 'If it is longer than the strand, the rest is left out. If it is shorter, the other bases are unknown (?).' }),
      scaffold: choice('sequence of a scaffold', [TYPED, ...SCAFFOLD_SEQUENCES.keys()], TYPED),
      rotation: integer('rotation', 0, { title: ROTATION }),
      assignComplements: checkbox('assign the complement to the strands bound to it', last.assignComplements,
        'If checked, then assign the complement of the DNA sequence to all strands that are bound to this one. The typical use of this option is that '
        + 'you assign a sequence such as M13 to the scaffold strand, and this option will automatically assign the complement of the M13 sequence to '
        + 'all staple strands bound to the scaffold.'),
      keepBoundSequences: checkbox('refuse to change DNA that the bound strands already have', last.keepBoundSequences,
        'If checked, then if a bound strand already has a DNA sequence assigned, this option will prevent you from assigning a different DNA sequence '
        + 'to it. This is useful if you have assigned DNA to some strands, but not others, and you want to assign the complement to the unassigned '
        + 'strands, and you believe that the sequence being assigned is compatible with the already-assigned strands, but want to have scadnano check '
        + "this for you so you don't accidentally change an existing sequence."),
    },
    disabled: (v) => [...(v.scaffold === TYPED ? ['rotation'] as const : ['sequence'] as const), ...(v.assignComplements ? [] : ['keepBoundSequences'] as const)],
    update: (v, key) => key === 'scaffold' ? { rotation: usualRotation(v.scaffold) } : {},
    problem: (v) => {
      const result = assignDnaOrProblem(app.state.design!, actionFor(v));
      return typeof result === 'string' ? result : undefined;
    },
  });
  if (!answer) return;
  Object.assign(last, { assignComplements: answer.assignComplements, keepBoundSequences: answer.keepBoundSequences });
  app.dispatch({ type: 'assignDna', ...actionFor(answer) });
}

async function removeDna(strands: readonly Part[]) {
  const answer = await ask({
    title: titleFor('remove DNA', strands.length, 'strand'),
    fields: { alsoBound: checkbox('also from the strands bound to them', true), all: checkbox('from all strands', false) },
    disabled: (v) => v.all ? ['alsoBound'] : [],
  });
  if (answer) app.dispatch(answer.all ? { type: 'removeAllDna' } : { type: 'removeDna', strands, alsoBound: answer.alsoBound });
}

const KEEP = '(as it is)', OTHER = 'other';
const SCALES = ['25nm', '100nm', '250nm', '1um', '2um', '5um', '10um', '4nmU', '20nmU', 'PU', '25nmS'];
const PURIFICATIONS = ['STD', 'PAGE', 'HPLC', 'IEHPLC', 'RNASE', 'DUALHPLC', 'PAGEHPLC'];

const SCALE_CODES = `25nm: 25 nmole
100nm: 100 nmole
250nm: 250 nmole
1um: 1 µmole
2um: 2 µmole
5um: 5 µmole
10um: 10 µmole
4nmU: 4 nmole Ultramer™
20nmU: 20 nmole Ultramer™
PU: PAGE Ultramer™
25nmS: 25 nmole Sameday`;
const PURIFICATION_CODES = `STD: Standard Desalting
PAGE: PAGE
HPLC: HPLC
IEHPLC: IE HPLC
RNASE: RNase Free HPLC
DUALHPLC: Dual HPLC
PAGEHPLC: Dual PAGE & HPLC`;

async function assignScale(targets: readonly Part[], strands: readonly Strand[]) {
  const none = strands.every((s) => !s.vendorFields);
  const start = (key: 'scale' | 'purification', options: readonly string[]) => {
    const value = none ? options[0]! : shared(strands, (s) => s.vendorFields?.[key]);
    return { choice: value === undefined ? KEEP : options.includes(value) ? value : OTHER, other: value !== undefined && !options.includes(value) ? value : '' };
  };
  const scale = start('scale', SCALES), purification = start('purification', PURIFICATIONS);
  const valueOf = (chosen: string, other: string) => chosen === KEEP ? undefined : chosen === OTHER ? other.trim() : chosen;
  const keep = none ? [] : [KEEP];
  const answer = await ask({
    title: titleFor('assign scale and purification', strands.length, 'strand'),
    fields: {
      scale: choice('scale', [...keep, ...SCALES, OTHER], scale.choice, SCALE_CODES), otherScale: text('other scale', scale.other),
      purification: choice('purification', [...keep, ...PURIFICATIONS, OTHER], purification.choice, PURIFICATION_CODES), otherPurification: text('other purification', purification.other),
    },
    disabled: (v) => [...(v.scale === OTHER ? [] : ['otherScale'] as const), ...(v.purification === OTHER ? [] : ['otherPurification'] as const)],
    problem: (v) => {
      if (valueOf(v.scale, v.otherScale) === '') return 'Type the other scale.';
      if (valueOf(v.purification, v.otherPurification) === '') return 'Type the other purification.';
      const isNew = strands.some((s) => !s.vendorFields) && (v.scale === KEEP || v.purification === KEEP);
      return isNew ? 'Choose both, because some of the strands have no vendor fields yet.' : undefined;
    },
  });
  if (!answer) return;
  const newScale = valueOf(answer.scale, answer.otherScale), newPurification = valueOf(answer.purification, answer.otherPurification);
  app.dispatch({
    type: 'setVendorFields', strands: targets,
    change: { ...(newScale !== undefined && { scale: newScale }), ...(newPurification !== undefined && { purification: newPurification }) },
  });
}

async function assignPlate(targets: readonly Part[], strands: readonly Strand[]) {
  const several = strands.length > 1, plateNow = shared(strands, (s) => s.vendorFields?.plate) ?? '';
  const answer = await ask({
    title: titleFor('assign plate and well', strands.length, 'strand'),
    fields: {
      plate: text('plate', plateNow),
      well: text('well', several ? '' : strands[0]!.vendorFields?.well ?? '', { title: 'Only one strand at a time can get a well.' }),
    },
    disabled: () => several ? ['well'] : [],
    problem: (v) => several && v.plate === '' && plateNow !== '' ? 'Type a plate, or use “remove plate/well” to remove it, with the wells.' : undefined,
  });
  if (!answer) return;
  const { plate, well } = answer;
  // nothing typed
  if (several && plate === '') return;
  app.dispatch({
    type: 'setVendorFields', strands: targets,
    change: several ? { plate } : plate === '' && well === '' ? { plate: null, well: null } : { plate, well },
  });
}

// ---- Modifications

const LOCATIONS = ["3'", "5'", 'internal'] as const;
type Location = typeof LOCATIONS[number];

/** The fields for any modification, starting as `mod`. */
const modificationFields = (mod: Modification | undefined) => ({
  displayText: text('display text', mod?.displayText ?? '', { title: 'This is the text displayed in the main view to depict the modification.' }),
  vendorCode: text('vendor code', mod?.vendorCode ?? '', { title: "This is the “vendor code” of the modification, for instance /5Biosg/ for 5' biotin when ordering from the vendor IDT DNA.\n\n"
    + "All modifications of the same type (5', 3', or internal) with the same vendor code are the same modification, so if another one has this vendor "
    + 'code, then it is changed to match this one.' }),
  connectorLength: integer('connector length', mod?.connectorLength ?? DEFAULT_CONNECTOR_LENGTH, { min: 0, title: 'The number of lines in the “connector” displayed to separate the modification\'s text from the strand.' }),
});
const internalFields = (mod: Modification | undefined) => {
  const bases = mod?.location === 'internal' ? mod.allowedBases : ['A', 'C', 'G', 'T'];
  return {
    onBase: checkbox('attached to a base', bases !== undefined, 'If checked, then this internal modification is attached to a DNA base (such as internal biotin /iBiodT/). In that '
      + 'case the list of allowed DNA bases to which it can attach must be specified in the field “allowed bases”. If unchecked, then this internal modification goes in '
      + 'between bases (e.g., a carbon linker such as /iSp9/).'),
    allowedBases: text('allowed bases', (bases ?? ['A', 'C', 'G', 'T']).join(''), { title: 'For internal modifications that are attached to a base, this field specifies the bases to which '
      + 'it can be attached. For instance, IDT can only attach a biotin modification /iBiodT/ to a T base, so one would enter T in this field.' }),
  };
};
interface ModificationAnswer {
  readonly displayText: string; readonly vendorCode: string; readonly connectorLength: number; readonly onBase?: boolean; readonly allowedBases?: string;
}
function modificationProblem(location: Location, { vendorCode, onBase, allowedBases = '' }: ModificationAnswer): string | undefined {
  if (vendorCode.trim() === '') return 'Type a vendor code.';
  if (location === 'internal' && onBase && !/^[ACGT]+$/i.test(allowedBases)) return 'Type the allowed bases as some of the letters A, C, G and T.';
  return undefined;
}
function modificationFrom(location: Location, a: ModificationAnswer, old?: Modification): Modification {
  const common = { displayText: a.displayText, vendorCode: a.vendorCode.trim(), connectorLength: a.connectorLength, unknownFields: old?.unknownFields ?? {} };
  if (location !== 'internal') return { location, ...common };
  return { location, ...common, allowedBases: a.onBase ? [...new Set((a.allowedBases ?? '').toUpperCase())].sort() : undefined };
}

async function addModification(strand: Strand, domain: Domain, end: Location | undefined, offset: number) {
  const valuesOf = (mod: Modification | undefined) =>
    ({ displayText: mod?.displayText ?? '', vendorCode: mod?.vendorCode ?? '', connectorLength: mod?.connectorLength ?? DEFAULT_CONNECTOR_LENGTH });
  // at a deletion the next base, but not one of another substrand
  const baseIdx = Math.max(0, Math.min(baseIdxAt(strand, domain, offset), baseIdxAt(strand, domain, offset5p(domain)) + dnaLength(domain) - 1));
  const locations = LOCATIONS.filter((l) => l === 'internal' || !strand.circular);
  const location: Location = end && !strand.circular ? end : 'internal', length = strandDnaLength(strand);
  // As it is in the design now: it may have been edited since, and adding the old one would undo that for all strands.
  const lastAt = (l: Location) => {
    const mod = last.modification.get(l);
    return mod && currentModification(app.state.design!, mod);
  };
  let filled = valuesOf(lastAt(location));
  const answer = await ask({
    title: 'add modification',
    fields: {
      location: choice('where', locations, location, "At the 5' or 3' ends, also on the strands whose ends of that kind are selected."),
      ...modificationFields(lastAt(location)),
      baseIdx: integer('index of the base', baseIdx, { min: 0, title: "The index of the DNA base at which to attach an internal modification, counted from 0 at the 5' end of the strand." }),
      ...internalFields(lastAt('internal')),
    },
    disabled: (v) => v.location !== 'internal' ? ['baseIdx', 'onBase', 'allowedBases'] : v.onBase ? [] : ['allowedBases'],
    update: (v, key) => {
      // what was last added there, unless the user has typed something
      if (key !== 'location' || Object.entries(filled).some(([k, value]) => v[k as keyof typeof filled] !== value)) return {};
      return filled = valuesOf(lastAt(v.location as Location));
    },
    problem: (v) => modificationProblem(v.location as Location, v)
      ?? (v.location === 'internal' && v.baseIdx >= length ? `The index must be less than ${length}, the number of bases of the strand.` : undefined),
  });
  if (!answer) return;
  const chosen = answer.location as Location, modification = modificationFrom(chosen, answer);
  last.modification.set(chosen, modification);
  const ends = chosen === 'internal' ? [] : [...app.state.selection.values()].filter((p) => p.kind === (chosen === "5'" ? 'strandEnd5p' : 'strandEnd3p'));
  app.dispatch({
    type: 'addModifications', modification,
    targets: chosen === 'internal' ? [{ strand: strandPart(strand), baseIdx: answer.baseIdx }] : [strandPart(strand), ...ends].map((s) => ({ strand: s })),
  });
}

const MODIFICATION_KINDS = { "5'": 'modification5p', "3'": 'modification3p', internal: 'modificationInt' } as const;

function modificationMenu(strand: Strand, clicked: Part): MenuItem[] {
  const mod = clicked.kind === 'modification5p' ? strand.modification5p : clicked.kind === 'modification3p' ? strand.modification3p
    : strand.modificationsInt.get(clicked.baseIdx!);
  if (!mod) return [];
  const targetsAt = (location: Location) => withSelected(clicked, [MODIFICATION_KINDS[location]])
    .filter((p) => p.kind === MODIFICATION_KINDS[location]).map((p) => ({ strand: p, baseIdx: p.baseIdx }));
  return [
    {
      label: 'remove modification', run: () => {
        const actions = LOCATIONS.map((location) => ({ type: 'removeModifications', targets: targetsAt(location), location }) as const)
          .filter((action) => action.targets.length > 0);
        app.dispatch(actions.length === 1 ? actions[0]! : { type: 'batch', description: 'remove modifications', actions });
      },
    },
    {
      label: 'edit modification…', run: async () => {
        const { location } = mod, targets = targetsAt(location);
        const isInternal = location === 'internal';
        const answer = await ask({
          title: targets.length === 1 ? 'edit modification' : `edit ${targets.length} modifications`,
          fields: { ...modificationFields(mod), ...(isInternal ? internalFields(mod) : {}) },
          disabled: (v) => isInternal && !v.onBase ? ['allowedBases'] : [],
          problem: (v) => modificationProblem(location, v),
        });
        if (answer) app.dispatch({ type: 'editModifications', targets, modification: modificationFrom(location, answer, mod) });
      },
    },
  ];
}

// ---- Crossovers, loopouts, extensions and insertions

function crossoverMenu(strand: Strand, clicked: Part): MenuItem[] {
  const targets = withSelected(clicked), ss = strand.substrands;
  const i = partsOf(strand, 'crossover').find((p) => partKey(p.part) === partKey(clicked))!.substrandIdx;
  const before = ss[i] as Domain, after = ss[(i + 1) % ss.length] as Domain;
  const losesAll = strandsOf(targets).some((s) => s.circular
    && partsOf(s, 'crossover').every(({ part }) => targets.some((target) => partKey(target) === partKey(part))));
  return [
    {
      label: 'convert to loopout…', run: async () => {
        const answer = await ask({
          title: targets.length === 1 ? 'convert crossover to loopout' : `convert ${targets.length} crossovers to loopouts`,
          fields: { length: integer('number of bases', 1, { min: 1 }) },
          problem: () => losesAll ? 'A circular strand must keep at least one crossover.' : undefined,
        });
        if (answer) app.dispatch({ type: 'setLoopoutLengths', loopouts: targets, length: answer.length });
      },
    },
    {
      label: 'unstrain backbone here', disabled: before.helix === after.helix,
      title: 'Turn the two helices so that their backbones point at each other at this crossover.',
      run: () => app.dispatch({
        type: 'unstrainCrossover', rolls: [
          { helix: before.helix, other: after.helix, forward: before.forward, anchor: offset3p(before) },
          { helix: after.helix, other: before.helix, forward: after.forward, anchor: offset5p(after) },
        ],
      }),
    },
  ];
}

function loopoutMenu(clicked: Part, loopout: Loopout, strand: Strand): MenuItem[] {
  const targets = withSelected(clicked), { name, label, color: colors } = namingItems(clicked, loopout, strand);
  return [
    {
      label: 'change loopout length…', run: async () => {
        const answer = await ask({
          title: titleFor('change length', targets.length, 'loopout'),
          fields: { length: integer('number of bases (0 for a crossover)', loopout.numBases, { min: 0 }) },
        });
        if (answer) app.dispatch({ type: 'setLoopoutLengths', loopouts: targets, length: answer.length });
      },
    },
    ...name, ...label, ...colors,
  ];
}

function extensionMenu(clicked: Part, extension: Extension, strand: Strand): MenuItem[] {
  const targets = withSelected(clicked, ['extension5p', 'extension3p']), { name, label, color: colors } = namingItems(clicked, extension, strand);
  const endOf = (part: Part): DomainEnd => ({ helix: part.helix, forward: part.forward, offset: part.offset, is5p: part.kind === 'extension5p' });
  return [
    {
      label: targets.length === 1 ? 'convert extension to domain on new helix' : 'convert extensions to bound domains on new helix',
      disabled: targets.length > 2, title: 'For one extension, or for two that are to be bound to each other.',
      run: () => app.dispatch({ type: 'convertExtensionsToDomains', extensions: targets }),
    },
    {
      label: 'change extension display length/angle…', run: async () => {
        const answer = await ask({
          title: 'change how the extension is drawn',
          fields: { displayLength: decimal('length (nm)', extension.displayLength), displayAngle: decimal('angle (degrees)', extension.displayAngle) },
          problem: (v) => v.displayLength > 0 ? undefined : 'The length must be more than 0.',
        });
        if (answer) app.dispatch({ type: 'changeExtensions', extensions: [endOf(clicked)], fields: answer });
      },
    },
    {
      label: 'change extension number of bases…', run: async () => {
        const answer = await ask({
          title: titleFor('change number of bases', targets.length, 'extension'),
          fields: { numBases: integer('number of bases', extension.numBases, { min: 1 }) },
        });
        if (answer) app.dispatch({ type: 'changeExtensions', extensions: targets.map(endOf), fields: answer });
      },
    },
    ...name, ...label, ...colors,
  ];
}

function insertionMenu(clicked: Part, domain: Domain): MenuItem[] {
  const targets = withSelected(clicked);
  return [{
    label: 'change insertion length…', run: async () => {
      const length = domain.insertions.find((i) => i.offset === clicked.offset)?.length ?? 1;
      const answer = await ask({
        title: titleFor('change length', targets.length, 'insertion'),
        fields: { length: integer('number of extra bases', length, { min: 1, title: 'Keep in mind that the insertion length is the number of extra bases. So for example an insertion length of 1 would represent at that offset 2 total bases: the original base and the 1 extra base from the insertion.' }) },
      });
      // also the ones at the same places on the bound strands, as clicks do, so that the strands still match
      if (answer) app.dispatch({ type: 'setInsertionLengths', insertions: targets, length: answer.length, alsoOpposite: true });
    },
  }];
}

// ---- Helices

const THIS = 'this helix', SELECTED = 'this and the selected helices', ALL = 'all helices', THESE = 'the helices listed below';

/** For the `helices` field: which of them to change, starting as last time. */
function helixChoices(more: readonly string[] = []) {
  const options = [THIS, ...(app.state.selectedHelices.size > 0 ? [SELECTED] : []), ALL, ...more];
  return choice('change', options, options.includes(last.helices) ? last.helices : THIS);
}
const chosenHelices = (idx: number, chosen: string): Helices =>
  chosen === ALL ? 'all' : chosen === SELECTED ? [...new Set([idx, ...app.state.selectedHelices])] : [idx];
const helicesIn = (design: Design, which: Helices): Helix[] =>
  which === 'all' ? [...design.helices.values()] : which.flatMap((i) => design.helices.get(i) ?? []);

/** The numbers in a text, separated by spaces or commas, or undefined if something else is in it. */
function wholeNumbers(str: string): number[] | undefined {
  const words = str.split(/[\s,]+/).filter(Boolean);
  return words.every((w) => /^-?\d+$/.test(w)) ? words.map(Number) : undefined;
}

export function helixMenu(idx: number): MenuItem[] {
  const design = app.state.design!, helix = design.helices.get(idx);
  const group = helix && design.groups.get(helix.group);
  if (!helix || !group) return [];
  return [
    { label: 'set min offset…', run: () => setOffset(helix, 'min') },
    { label: 'set max offset…', run: () => setOffset(helix, 'max') },
    {
      label: 'set index…', run: async () => {
        const answer = await ask({
          title: `set index of helix ${idx}`, fields: { newIdx: integer('new index', idx, { min: 0 }) },
          problem: (v) => v.newIdx !== idx && design.helices.has(v.newIdx) ? `There already is a helix ${v.newIdx}.` : undefined,
        });
        if (answer) app.dispatch({ type: 'changeHelixIdxs', replacements: [[idx, answer.newIdx]] });
      },
    },
    { label: 'set tick marks…', run: () => setTicks(design, helix) },
    {
      label: 'set roll…', run: async () => {
        const answer = await ask({ title: `set roll of helix ${idx}`, fields: { roll: decimal('degrees', helix.roll) } });
        if (answer) app.dispatch({ type: 'setHelixRoll', helix: idx, roll: ((answer.roll % 360) + 360) % 360 });
      },
    },
    group.grid === 'none' ? {
      label: 'set position…', run: async () => {
        const { x, y, z } = helixPosition(helix, group.grid, geometryOfGroup(design, group));
        const answer = await ask({ title: `set position of helix ${idx} (nm)`, fields: { x: decimal('x', x), y: decimal('y', y), z: decimal('z', z) } });
        if (answer) app.dispatch({ type: 'setHelixPosition', helix: idx, position: answer });
      },
    } : {
      label: 'set grid position…', run: async () => {
        const { h, v } = helix.gridPosition ?? { h: 0, v: 0 };
        const answer = await ask({
          title: `set grid position of helix ${idx}`, fields: { h: integer('h', h), v: integer('v', v) },
          problem: (p) => (p.h !== h || p.v !== v) && doesNothing({ type: 'setHelixPosition', helix: idx, gridPosition: p })
            ? 'Another helix of the group is there.' : undefined,
        });
        if (answer) app.dispatch({ type: 'setHelixPosition', helix: idx, gridPosition: answer });
      },
    },
    {
      label: 'set group…', disabled: design.groups.size < 2, title: 'Move this and the selected helices to another group.', run: async () => {
        const helices = [...new Set([idx, ...app.state.selectedHelices])], groups = [...design.groups.keys()].filter((name) => name !== helix.group);
        const answer = await ask({
          title: `move ${helices.length === 1 ? `helix ${idx}` : `${helices.length} helices`} to another group`, fields: { group: choice('new group', groups, groups[0]!) },
          problem: (v) => doesNothing({ type: 'moveHelicesToGroup', helices, group: v.group })
            ? 'They can’t be moved there: only one of the groups has a grid, or two helices would be at the same grid position.' : undefined,
        });
        if (answer) app.dispatch({ type: 'moveHelicesToGroup', helices, group: answer.group });
      },
    },
  ];
}

async function setOffset(helix: Helix, side: 'min' | 'max') {
  const design = app.state.design!, name = side === 'min' ? 'minimum' : 'maximum';
  const changeFor = (offset: number) => side === 'min' ? { minOffset: offset } : { maxOffset: offset };
  const common = {
    offset: integer(name, side === 'min' ? helix.minOffset : helix.maxOffset, side === 'max' ? { title: 'One more than the largest offset.' } : {}),
    byDomains: checkbox(`set the ${name} by the domains on the helix`, false),
    helices: helixChoices(),
  };
  const answer = await ask({
    title: `set ${name} offset of helix ${helix.idx}`,
    fields: { ...common, ...(side === 'max' ? { sameMax: checkbox('give all helices the same maximum', false) } : {}) },
    disabled: (v) => [...(v.byDomains ? ['offset'] as const : []), ...(v.byDomains && v.helices === ALL ? [] : ['sameMax'] as const)],
    problem: (v) => {
      if (v.byDomains) return undefined;
      const which = chosenHelices(helix.idx, v.helices);
      for (const h of helicesIn(design, which)) {
        const { minOffset, maxOffset } = { ...h, ...changeFor(v.offset) };
        if (minOffset >= maxOffset) return `Helix ${h.idx} would have the offsets from ${minOffset} to ${maxOffset}: the minimum must be less than the maximum.`;
        const isSame = h.minOffset === minOffset && h.maxOffset === maxOffset;
        if (!isSame && doesNothing({ type: 'setHelixOffsets', helices: [h.idx], ...changeFor(v.offset) })) return `A domain on helix ${h.idx} would be outside of the helix.`;
      }
      return undefined;
    },
  });
  if (!answer) return;
  last.helices = answer.helices;
  const helices = chosenHelices(helix.idx, answer.helices);
  app.dispatch(answer.byDomains
    ? { type: 'fitHelicesToDomains', helices, side, sameMax: helices === 'all' && !!answer.sameMax }
    : { type: 'setHelixOffsets', helices, ...changeFor(answer.offset) });
}

const REGULAR = 'one distance', PERIODIC = 'repeated distances', EXACT = 'exact distances';

async function setTicks(design: Design, helix: Helix) {
  const { grid } = design.groups.get(helix.group)!, { majorTickPeriodicDistances: periodic, majorTicks: exact } = helix;
  const ticks = exact ?? majorTicks(helix, grid);
  const differences = ticks.map((tick, i) => i === 0 ? tick : tick - ticks[i - 1]!);
  type Answer = { kind: string; distance: number; distances: string; start: number; helices: string; list: string };
  const changeFor = (v: Answer): MajorTicksChange | string => {
    const distances = wholeNumbers(v.distances);
    if (v.kind === REGULAR) return { start: v.start, distance: v.distance };
    if (!distances || distances.length === 0) return 'Type the distances as whole numbers with spaces between them.';
    if (v.kind === PERIODIC) return distances.every((d) => d > 0) ? { start: v.start, periodicDistances: distances } : 'The distances must be more than 0.';
    if (!distances.slice(1).every((d) => d > 0)) return 'The distances after the first must be more than 0.';
    let at = 0;
    return { ticks: distances.map((d) => at += d) };
  };
  const helicesFor = (v: Answer): Helices | string => {
    if (v.helices !== THESE) return chosenHelices(helix.idx, v.helices);
    const list = wholeNumbers(v.list);
    if (!list || list.length === 0) return 'Type the helices as whole numbers with spaces between them.';
    const missing = list.find((idx) => !design.helices.has(idx));
    return missing === undefined ? list : `There is no helix ${missing}.`;
  };
  const answer = await ask({
    title: `set tick marks of helix ${helix.idx}`,
    fields: {
      kind: choice('spacing', [REGULAR, PERIODIC, EXACT], exact ? EXACT : periodic.length > 1 ? PERIODIC : REGULAR),
      distance: integer('distance', periodic[0] ?? (grid === 'hex' || grid === 'honeycomb' ? 7 : 8), { min: 1 }),
      distances: text('distances', (exact ? differences : periodic).join(' '), {
        title: 'With spaces between them. Repeated distances are used again from the start after the last one. Of exact distances, the first is the offset of the first tick mark.',
      }),
      start: integer('first tick mark', helix.majorTickStart),
      helices: helixChoices([THESE]),
      list: text('helices', String(helix.idx), { title: 'With spaces between them.' }),
    },
    disabled: (v) => [
      ...(v.kind === REGULAR ? ['distances'] as const : ['distance'] as const), ...(v.kind === EXACT ? ['start'] as const : []),
      ...(v.helices === THESE ? [] : ['list'] as const),
    ],
    problem: (v) => {
      const change = changeFor(v), helices = helicesFor(v);
      if (typeof change === 'string') return change;
      if (typeof helices === 'string' && helices !== 'all') return helices;
      const first = change.ticks?.[0] ?? change.start!;
      // distances go on along each helix, so as in the Dart version only the clicked one matters
      const outside = (change.ticks ? helicesIn(design, helices) : [helix]).find((h) => first < h.minOffset);
      return outside && `The first tick mark, ${first}, is before the smallest offset of helix ${outside.idx}, ${outside.minOffset}.`;
    },
  });
  if (!answer) return;
  if (answer.helices !== THESE) last.helices = answer.helices;
  app.dispatch({ type: 'setMajorTicks', helices: helicesFor(answer) as Helices, change: changeFor(answer) as MajorTicksChange });
}
