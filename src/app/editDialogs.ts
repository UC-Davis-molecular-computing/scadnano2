// The dialogs of the Edit menu.

import { autobreakWithProblems, type AutobreakOptions } from '../reducers/autobreak.ts';
import type { StrandTrait } from '../reducers/selection.ts';
import { unboundness } from '../reducers/stapleEnergy.ts';
import { DEFAULT_STRAND_COLOR, type Geometry } from '../state/design.ts';
import { findParts, partKey, partsOf } from '../state/parts.ts';
import { domainsOf, end5p, strandDnaLength, strandDnaSequence } from '../state/queries.ts';
import { ask, checkbox, choice, decimal, integer } from './dialog.svelte.ts';
import { selectedStrands } from './clipboard.svelte.ts';
import { app } from './store.svelte.ts';

export async function askSelectSimilar() {
  if (selectedStrands().length === 0) return alert('No strands are selected. Select at least one strand before choosing this option.');
  const answer = await ask({
    title: 'Select all strands with same traits as currently selected strand(s)',
    fields: {
      name: checkbox('name', false),
      label: checkbox('label', false),
      color: checkbox('color', false),
      modification5p: checkbox("5' modification", false),
      modification3p: checkbox("3' modification", false),
      modificationsInt: checkbox('internal modification', false),
      dnaSequence: checkbox('DNA sequence', false),
      vendorFields: checkbox('vendor fields', false),
      circular: checkbox('circular', false),
      helices: checkbox('helices', false),
      excludeScaffolds: checkbox('(Exclude scaffold(s))', false,
        'If checked, then only strands that are not scaffolds will be selected. However, currently selected scaffold strands will remain selected.'),
    } satisfies Record<StrandTrait | 'excludeScaffolds', unknown>,
    // without one, all strands would be selected, as in the Dart version
    problem: ({ excludeScaffolds: _, ...traits }) => Object.values(traits).includes(true) ? undefined : 'Choose at least one trait.',
  });
  if (!answer) return;
  const { excludeScaffolds, ...chosen } = answer;
  const traits = (Object.keys(chosen) as (keyof typeof chosen)[]).filter((trait) => chosen[trait]);
  app.dispatch({ type: 'selectSimilarStrands', traits, excludeScaffolds });
}

export const geometryFields = (geometry: Geometry) => ({
  risePerBasePair: decimal('rise per base pair (nm)', geometry.risePerBasePair),
  helixRadius: decimal('helix radius (nm)', geometry.helixRadius),
  interHelixGap: decimal('inter helix gap (nm)', geometry.interHelixGap),
  basesPerTurn: decimal('bases per turn', geometry.basesPerTurn),
  minorGrooveAngle: decimal('minor groove angle (degrees)', geometry.minorGrooveAngle),
});
export const geometryProblem = (v: Omit<Geometry, 'unknownFields'>): string | undefined => v.risePerBasePair <= 0 || v.helixRadius <= 0 || v.basesPerTurn <= 0
  ? 'The rise, the radius and the bases per turn must be more than 0.'
  : v.interHelixGap < 0 ? "The gap can't be negative." : undefined;

export async function askGeometry() {
  const { design } = app.state;
  if (!design) return;
  const { geometry } = design;
  const answer = await ask({ title: 'adjust geometric parameters', fields: geometryFields(geometry), problem: geometryProblem });
  if (answer) app.dispatch({ type: 'setGeometry', geometry: { ...geometry, ...answer } });
}

/** The dialog starts with the last answer. */
let autobreakOptions: AutobreakOptions = { targetLength: 49, minLength: 15, maxLength: 60, minDistanceToCrossover: 3, thermodynamic: true };
const THERMODYNAMIC = 'thermodynamically optimized', BY_LENGTH = 'nearest to target length';

export async function askAutobreak() {
  const design = app.state.design!, selected = selectedStrands();
  const scaffolds = new Set(design.strands.filter(({ isScaffold }) => isScaffold).flatMap((strand) => partsOf(strand, 'strand')).map(({ part }) => partKey(part)));
  // selecting everything should not cut the scaffold
  const staples = selected.filter((part) => !scaffolds.has(partKey(part))), chosen = staples.length > 0 ? staples : selected;
  if (chosen.length === 0 && scaffolds.size === 0) {
    // otherwise the scaffold would be broken too
    return alert('The design has no scaffold strand. To make a strand a scaffold, right-click it. Or select the strands that should be nicked.');
  }
  // nothing binds to a scaffold if there is none, or if only scaffolds are to be nicked
  const canBind = scaffolds.size > 0 && (chosen.length === 0 || staples.length > 0);
  // strands that bind to no scaffold are cut by length with both methods
  const needsLength = canBind && (chosen.length > 0 ? [...findParts(design, chosen).keys()] : design.strands.filter(({ isScaffold }) => !isScaffold))
    .some((strand) => !unboundness(design, strand));
  const hasDna = design.strands.every((strand) => !strand.isScaffold || /^[ACGT]+$/i.test(strandDnaSequence(strand) ?? ''));
  const answer = await ask({
    title: chosen.length > 0 ? `Choose autobreak parameters (for ${chosen.length} selected ${chosen.length === 1 ? 'strand' : 'strands'})` : 'Choose autobreak parameters',
    ...(canBind && !hasDna && { text: `Some of the scaffold has no DNA sequence. There, “${THERMODYNAMIC}” uses the average strength of all bases. To use the DNA, assign it to the scaffold first.` }),
    fields: {
      method: choice('method', [THERMODYNAMIC, BY_LENGTH], autobreakOptions.thermodynamic && canBind ? THERMODYNAMIC : BY_LENGTH,
        `${THERMODYNAMIC}: the staples bind to the scaffold as strongly as possible, which is estimated from the DNA of the scaffold, and from how far apart on `
        + 'the scaffold the domains of the staple are: the farther, the harder it is to bring them together. The energy model is that of the paper '
        + '“Design principles for accurate folding of DNA origami” (Aksel, Navarro, Fong and Douglas, PNAS 2024, https://doi.org/10.1073/pnas.2406769121) and its '
        + 'program pyOrigamiBreak, which makes staples of 21 to 60 bases.\n\n'
        + `${BY_LENGTH}: the lengths of the staples get as near to the target length as possible, as in cadnano2. The DNA does not matter.`),
      targetLength: integer('target length', autobreakOptions.targetLength, { title: 'Staples get as near to this length as possible, in bases. With “thermodynamically optimized”, this is only used for strands that don\'t bind to a scaffold.' }),
      minLength: integer('min length', autobreakOptions.minLength, { title: 'No staple is made shorter than this.' }),
      maxLength: integer('max length', autobreakOptions.maxLength, { title: 'No nicked staple is longer than this.' }),
      minDistanceToCrossover: integer('min distance to xover', autobreakOptions.minDistanceToCrossover, {
        title: 'There are at least this many bases between a nick and the nearest crossover, loopout or extension of the same strand.',
      }),
    },
    disabled: ({ method }) => method === THERMODYNAMIC && !needsLength ? ['targetLength'] : [],
    problem: ({ method, targetLength, minLength, maxLength, minDistanceToCrossover }) =>
      minLength < 1 || minDistanceToCrossover < 1 ? 'The lengths and the distance must be at least 1.'
        : method === THERMODYNAMIC ? scaffolds.size === 0 ? 'The design has no scaffold strand to bind to. To make a strand a scaffold, right-click it.'
          : minLength > maxLength ? "The min length can't be more than the max length."
          : needsLength && (minLength > targetLength || targetLength > maxLength) ? 'The target length must be between the min length and the max length.' : undefined
        : minLength > targetLength || targetLength > maxLength ? 'The target length must be between the min length and the max length.' : undefined,
  });
  if (!answer || !app.state.design) return;
  const { method, ...numbers } = answer;
  // the box of the target length can be empty while it is not used
  const options = { ...numbers, targetLength: numbers.targetLength ?? autobreakOptions.targetLength, thermodynamic: method === THERMODYNAMIC };
  // length is the only choice that makes sense without a scaffold, so it is not remembered for designs with one
  autobreakOptions = canBind ? options : { ...options, thermodynamic: autobreakOptions.thermodynamic };
  const strands = chosen.length > 0 ? chosen : 'staples' as const;
  const { design: broken, uncut } = autobreakWithProblems(app.state.design, strands, options, () => DEFAULT_STRAND_COLOR);
  const wasBroken = broken !== app.state.design;
  app.dispatch({ type: 'autobreak', strands, ...options });
  if (uncut.length > 0) {
    const places = uncut.slice(0, 5).map((strand) => {
      const { helix, offset } = end5p(domainsOf(strand)[0]!);
      return `- ${strand.circular ? 'circular, at' : "5' end at"} helix ${helix}, offset ${offset}, length ${strandDnaLength(strand)}`;
    });
    alert(`${uncut.length} ${uncut.length === 1 ? 'strand was' : 'strands were'} not nicked, because nicks at least ${answer.minDistanceToCrossover} bases from crossovers can't give only `
      + `lengths from ${answer.minLength} to ${answer.maxLength}:\n${places.join('\n')}${uncut.length > 5 ? '\n- …' : ''}`);
  } else if (!wasBroken) alert(`No strand was nicked: nicks would not ${options.thermodynamic ? 'make the staples bind more strongly' : 'bring the lengths nearer to the target length'}.`);
}
