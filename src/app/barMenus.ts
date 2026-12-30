// The menus of the menu bar, arranged as in the Dart version, with its explanations as tooltips.

import type { UndoItem } from '../state/appState.ts';
import { settings } from '../view/settings.svelte.ts';
import type { BasePairDisplay, ViewSettings } from '../view/viewSettings.ts';
import type { MenuItem } from './contextMenu.svelte.ts';
import { chooseFile, EXAMPLES, loadExample } from './files.svelte.ts';
import { NAME_MISMATCHES } from './hover.svelte.ts';
import { reset } from './storage.svelte.ts';
import { app } from './store.svelte.ts';

type Of<T> = { [K in keyof ViewSettings]: ViewSettings[K] extends T ? K : never }[keyof ViewSettings];

const check = (key: Of<boolean>, label: string, title: string): MenuItem =>
  ({ label, title, checked: settings[key], run: () => { settings[key] = !settings[key]; } });
const fontSize = (key: Exclude<Of<number>, undefined>, label: string, title: string): MenuItem =>
  ({ label, title, number: { value: settings[key], min: 1, set: (value) => { settings[key] = value; } } });
/** Items that are only there while they have an effect. */
const only = (condition: boolean, ...items: MenuItem[]): MenuItem[] => condition ? items : [];

const saving = (when: ViewSettings['saveDesign'], label: string, title: string): MenuItem =>
  ({ label, title, checked: settings.saveDesign === when, run: () => { settings.saveDesign = when; } });

export const fileMenu = (): MenuItem[] => [
  {
    label: '📄 Load example', title: 'Load one of the designs that come with scadnano.',
    items: EXAMPLES.map((name) => ({ label: name, run: () => loadExample(name) })),
  },
  { label: '📂 Open…', shortcut: 'Ctrl+O', title: 'Open a design from a .sc file. You can also drag a file into the window.', run: chooseFile },
  {
    label: 'Reset local storage', title: 'Clear the stored design, reset all local settings, and reload the page.', separated: true, run: reset,
  },
  {
    label: 'Local storage design save options', title: 'When to save the design in the browser, so that it is there when you open scadnano again.', items: [
      saving('onEdit', 'Save design in localStorage on every edit',
        'On every edit, save current design in localStorage (in your web browser).'),
      saving('onExit', 'Save design in localStorage before exiting',
        'Before exiting, save current design in localStorage (in your web browser). For large designs, this is faster than saving on every edit, but if '
        + 'the browser crashes, all changes made will be lost, so it is not as safe as storing on every edit.'),
      saving('never', 'Do not save design in localStorage',
        'Never saves the design in localStorage, and removes the one saved there.\n\nWARNING: your design will be lost when you close the browser tab.'),
      saving('periodic', 'Save design in localStorage periodically',
        'Every <period> seconds, save current design in localStorage (in your web browser). Also saves before exiting. This is safer than never saving, '
        + 'or saving only before exiting, but will not save edits that occurred between the last save and a browser crash.'),
      ...only(settings.saveDesign === 'periodic', {
        label: 'period (seconds)', title: 'Number of seconds between saving design to localStorage.',
        number: { value: settings.saveDesignPeriod, min: 1, set: (value) => { settings.saveDesignPeriod = value; } },
      }),
    ],
  },
];

export function editMenu(): MenuItem[] {
  const { undo, redo } = app.state.undoRedo;
  /** What can be undone or redone, the latest first. Choosing one also does those above it. */
  const history = (type: 'undo' | 'redo', name: string, items: readonly UndoItem[]): MenuItem[] => items.toReversed().map(({ description }, i) =>
    ({ label: `${name} “${description}”${i === 0 ? ' [most recent]' : ''}`, run: () => app.dispatch({ type, times: i + 1 }) }));
  return [
    { label: 'Undo', shortcut: 'Ctrl+Z', disabled: undo.length === 0, title: 'Undo the latest change, or go back several changes at once.', items: history('undo', 'Undo', undo) },
    { label: 'Redo', shortcut: 'Ctrl+Shift+Z', disabled: redo.length === 0, title: 'Redo the change undone last, or several at once.', items: history('redo', 'Redo', redo) },
    {
      ...check('dynamicallyUpdateHelices', 'Dynamically update helices',
        'If checked, helices get longer when strands are moved or created past their ends.'),
      separated: true,
    },
    check('selectionBoxIntersection', 'Selection box intersection',
      'In select mode, Shift+drag draws a selection box, and in rope select mode, one can draw a more general polygon, a “rope”. '
      + 'This determines which objects these shapes select.\n\n'
      + 'If unchecked, any object entirely contained in the shape.\n\n'
      + 'If checked, any object that intersects the shape, even if some parts of it are outside.\n\n'
      + 'In the side view, a box always selects only the helices entirely inside.'),
  ];
}

export function viewMenu(): MenuItem[] {
  const s = settings;
  const basePairs = (value: BasePairDisplay, label: string, title: string): MenuItem =>
    ({ label, title, checked: s.basePairDisplay === value, run: () => { s.basePairDisplay = s.basePairDisplay === value ? 'none' : value; } });
  return [
    {
      label: 'Warnings', items: [
        check('showMismatches', 'Show DNA base mismatches',
          'Show mismatches between DNA assigned to one strand and the strand on the same helix with the opposite orientation.'),
        check('showDomainNameMismatches', 'Show domain name mismatches',
          `Show mismatches between domain names assigned to one strand and the strand on the same helix with the opposite orientation.\n\n${NAME_MISMATCHES}`),
        check('showUnpairedInsertionDeletions', 'Show unpaired insertions/deletions',
          'Show unpaired deletions and insertions: those on a strand where another strand is at the same helix and offset in the opposite direction, '
          + 'which lacks the insertion or deletion. There is no warning if there is no other strand there.'),
      ],
    },
    {
      label: 'Strand/domain names/labels', items: [
        check('showStrandNames', 'Show strand names', "Show strand names near the 5' domain of the strand."),
        ...only(s.showStrandNames, fontSize('strandNameFontSize', 'strand name font size', 'Adjust the font size of strand names.')),
        check('showStrandLabels', 'Show strand labels', "Show strand labels near the 5' domain of the strand."),
        ...only(s.showStrandLabels, fontSize('strandLabelFontSize', 'strand label font size', 'Adjust the font size of strand labels.')),
        check('showDomainNames', 'Show domain names', 'Show the names of domains, loopouts and extensions.'),
        check('showDomainLabels', 'Show domain labels', 'Show the labels of domains, loopouts and extensions.'),
        ...only(s.showDomainNames || s.showDomainLabels, fontSize('domainNameFontSize', 'domain name and label font size',
          'Adjust the font size of the names and labels of domains, loopouts and extensions.')),
      ],
    },
    {
      label: 'Modifications', items: [
        check('showModifications', 'Show modifications', 'Check to show DNA modifications (e.g., biotins, fluorophores).'),
        ...only(s.showModifications,
          check('showModificationConnectors', 'Display modification connectors',
            "Check to display DNA modification “connectors”, short lines that connect the 5'/3' end, or DNA base (for internal modifications), to the "
            + 'modification. This is useful to keep the modification from visually obstructing the design.\n\n'
            + "If this is unchecked, then the modification is displayed directly on top of the 5'/3' end or the base. This is useful for visualizing the "
            + 'exact position of the modifications, e.g., to see where a pattern of biotins will appear on the surface of a DNA origami.'),
          fontSize('modificationFontSize', 'modification font size', 'Adjust the font size of the text of modifications.')),
      ],
    },
    {
      label: 'Helices', items: [
        check('onlyDisplaySelectedHelices', 'Display only selected helices', 'Only helices selected in the side view are displayed in the main view.'),
        check('showHelixCircles', 'Show main view helix circles/idx',
          "Shows helix circles and idx's in the main view. You may want to hide them for designs that have overlapping non-parallel helices."),
        check('showGridCoordinatesSideView', 'Show helix coordinates in side view',
          'Displays coordinates of each helix in the side view (either grid coordinates or real coordinates in nanometers, depending on whether a grid is selected).'),
      ],
    },
    {
      label: 'Major ticks', items: [
        check('displayMajorTickOffsets', 'Display major tick offsets', 'Display the integer base offset to the right of each major tick, on the first helix.'),
        ...only(s.displayMajorTickOffsets,
          {
            label: '… offsets on all helices', title: 'Display the integer base offset to the right of each major tick, for all helices.',
            checked: !s.displayMajorTickOffsetsOnlyFirstHelix, run: () => { s.displayMajorTickOffsetsOnlyFirstHelix = !s.displayMajorTickOffsetsOnlyFirstHelix; },
          },
          fontSize('majorTickOffsetFontSize', 'major tick offset font size', 'Adjust the font size of major tick offsets.')),
        {
          ...check('displayMajorTickWidths', 'Display major tick widths', 'Display the number of bases between each adjacent pair of major ticks, on the first helix.'),
          separated: true,
        },
        ...only(s.displayMajorTickWidths,
          check('displayMajorTickWidthsAllHelices', '… widths on all helices', 'Display the number of bases between each adjacent pair of major ticks, on all helices.'),
          fontSize('majorTickWidthFontSize', 'major tick width font size', 'Adjust the font size of major tick widths.')),
      ],
    },
    {
      label: 'Base pairs', items: [
        basePairs('lines', 'Display as lines', 'Draw a line between the two bases of each base pair.'),
        basePairs('rectangle', 'Display as rectangles', 'Fill the space between base pairs next to each other with gray rectangles.'),
        ...only(s.basePairDisplay !== 'none', check('showBasePairsWithMismatches', '… even if bases mismatch',
          'They are drawn between all pairs of bases at the same offset on the same helix, regardless of whether the bases are complementary. '
          + 'If unchecked, they are left out where the DNA of both bases is known and they are not complementary.')),
      ],
    },
    {
      label: 'DNA', items: [
        check('showDna', 'DNA sequences', 'Show DNA sequences that have been assigned to strands.'),
        ...only(s.showDna, check('displayReverseDnaRightSideUp', 'Display reverse DNA right-side up', 'Displays DNA right-side up on reverse strands.')),
      ],
    },
    { ...check('showAxisArrows', 'Axis arrows', 'Show axis arrows in the side and main view.\nRed: X-axis\nGreen: Y-axis\nBlue: Z-axis'), separated: true },
    check('showLoopoutExtensionLengths', 'Loopout/extension lengths', 'When selected, the length of each loopout and extension is displayed next to it.'),
    check('showSliceBar', 'Slice bar',
      'When selected, a slice bar is displayed, which can be dragged to display the DNA backbone angles of all helices at a particular offset.'),
    check('retainStrandColorOnSelection', 'Retain strand color on selection', 'Selected strands are normally highlighted in hot pink. '
      + 'This keeps the original color of a selected strand, which still glows and gets a little wider.'),
  ];
}
