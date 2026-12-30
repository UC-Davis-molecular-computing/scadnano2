// The dialogs of the Edit menu.

import type { StrandTrait } from '../reducers/selection.ts';
import { ask, checkbox, decimal } from './dialog.svelte.ts';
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

export async function askGeometry() {
  const { design } = app.state;
  if (!design) return;
  const { geometry } = design;
  const answer = await ask({
    title: 'adjust geometric parameters',
    fields: {
      risePerBasePair: decimal('rise per base pair (nm)', geometry.risePerBasePair),
      helixRadius: decimal('helix radius (nm)', geometry.helixRadius),
      interHelixGap: decimal('inter helix gap (nm)', geometry.interHelixGap),
      basesPerTurn: decimal('bases per turn', geometry.basesPerTurn),
      minorGrooveAngle: decimal('minor groove angle (degrees)', geometry.minorGrooveAngle),
    },
    problem: (v) => v.risePerBasePair <= 0 || v.helixRadius <= 0 || v.basesPerTurn <= 0
      ? 'The rise, the radius and the bases per turn must be more than 0.'
      : v.interHelixGap < 0 ? "The gap can't be negative." : undefined,
  });
  if (answer) app.dispatch({ type: 'setGeometry', geometry: { ...geometry, ...answer } });
}
