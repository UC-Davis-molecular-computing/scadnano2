// The menus of the menu bar, arranged as in the Dart version, with its explanations as tooltips.

import { autostapleOrProblem } from '../reducers/autostaple.ts';
import { setHelixCoordinatesOrProblem } from '../reducers/helixCoordinates.ts';
import { isSelecting } from '../state/editModes.ts';
import { DEFAULT_GEOMETRY, DEFAULT_STRAND_COLOR } from '../state/design.ts';
import { domainsOf, type DomainEnd } from '../state/queries.ts';
import type { UndoItem } from '../state/appState.ts';
import { settings } from '../view/settings.svelte.ts';
import { DEFAULT_VIEW_SETTINGS, type BasePairDisplay, type ViewSettings } from '../view/viewSettings.ts';
import type { MenuItem } from './contextMenu.svelte.ts';
import { askExportDna, exportCadnanoCsv } from './exportDna.ts';
import { exportOxdna, toggleOxview } from './exportOxdna.ts';
import { copyImage, exportSvg } from './exportSvg.ts';
import { chooseFile, EXAMPLES, exportCadnano, fitViews, loadExample, mayReplace, savesToFile } from './files.svelte.ts';
import { copyStrands, pasteFromClipboard, selectedStrands } from './clipboard.svelte.ts';
import { askAutobreak, askGeometry, askSelectSimilar } from './editDialogs.ts';
import { GITHUB, link } from './helpMenu.ts';
import { NAME_MISMATCHES } from './hover.svelte.ts';
import { saveFile, saveFileAs, toggleSavingToFile } from './openedFile.svelte.ts';
import { reset } from './storage.svelte.ts';
import { app } from './store.svelte.ts';

type Of<T> = { [K in keyof ViewSettings]: ViewSettings[K] extends T ? K : never }[keyof ViewSettings];

const check = (key: Of<boolean>, label: string, title: string): MenuItem =>
  ({ label, title, checked: settings[key], run: () => { settings[key] = !settings[key]; } });
const fontSize = (key: Exclude<Of<number>, undefined>, label: string, title: string): MenuItem =>
  ({ label, title, number: { value: settings[key], min: 1, set: (value) => { settings[key] = value; } } });
const opacity = (key: 'crossoverOpacity' | 'crossoverOpacitySameHelix', label: string, title: string): MenuItem =>
  ({ label, title, number: { value: settings[key], min: 0, max: 1, step: 0.05, set: (value) => { settings[key] = value; } } });
/** Items that are only there while they have an effect. */
const only = (condition: boolean, ...items: MenuItem[]): MenuItem[] => condition ? items : [];

const saving = (when: ViewSettings['saveDesign'], label: string, title: string): MenuItem =>
  ({ label, title, checked: settings.saveDesign === when, run: () => { settings.saveDesign = when; } });

export const fileMenu = (): MenuItem[] => [
  {
    label: '📄 Load example', title: 'Load one of the designs that come with scadnano.',
    items: EXAMPLES.map((name) => ({ label: name, run: () => loadExample(name, mayReplace) })),
  },
  { label: '📂 Open…', shortcut: 'Ctrl+O', title: 'Open a design from a .sc file. You can also drag a file into the window.', run: () => chooseFile() },
  {
    label: '💾 Save', shortcut: 'Ctrl+S', separated: true, disabled: !app.state.design, run: saveFile,
    title: (savesToFile() ? 'Save the design to the file it was opened from or last saved to. If there is none, asks for one. '
      : 'Save the design to a .sc file, which the browser downloads. ')
      + 'A * before the name in the title of the tab shows that there are unsaved changes.',
  },
  {
    label: 'Save As…', shortcut: 'Ctrl+Shift+S', disabled: !app.state.design || !savesToFile(), run: saveFileAs,
    title: 'Save the design to another file, which later saves then go to.',
  },
  {
    label: 'Save to the opened file', checked: savesToFile(), run: toggleSavingToFile,
    title: 'If checked, saving writes to the file that the design was opened from, and if another program changes that file, such as a Python script, the '
      + 'changed design is shown. Otherwise, saving downloads the design as a new file. Only some browsers support this, for example Chrome and Edge.',
  },
  check('warnOnExitIfUnsaved', 'Warn on exit if unsaved',
    'If checked, before attempting to close or refresh the page, if the design has changed since it was last saved, a warning dialog is displayed to ask '
    + 'if you really want to exit without saving.'),
  check('confirmBeforeReplacingDesign', 'Confirm before replacing current design on drag-and-drop',
    'If checked, when dragging a file to the scadnano browser tab, if a design is currently loaded, then a confirmation window will display to ask before '
    + 'replacing the current design. Uncheck to suppress this popup window confirmation.'),
  {
    ...link('⬇️ Download scadnano executable', `${GITHUB}/scadnano2/blob/main/standalone/README.md`,
      'Open instructions for downloading and installing the scadnano offline/standalone executable (Windows, macOS, Linux).'),
    separated: true,
  },
  {
    label: 'Import cadnano v2…', separated: true, run: () => chooseFile(['.json']),
    title: 'Open a design from a .json file of cadnano version 2. Dragging it into the window does the same. Saving it writes a .sc file.',
  },
  {
    label: 'Reset local storage', title: 'Clear the stored design, reset all local settings, and reload the page.', separated: true, run: reset,
  },
  {
    label: 'Local storage design save options',
    title: 'When to save the design in the browser, so that it is there when you open scadnano again.\n\nVersion 2 keeps it in the browser\u2019s database '
      + '(IndexedDB), which holds gigabytes, and not in localStorage, which holds only a few megabytes and so loses the edits of a large design. The menu '
      + 'keeps the names of version 1.',
    items: [
      saving('onEdit', 'Save design in localStorage on every edit',
        'On every edit, save current design in your web browser.'),
      saving('onExit', 'Save design in localStorage before exiting',
        'Before exiting, save current design in your web browser. For large designs, this is faster than saving on every edit, but if '
        + 'the browser crashes, all changes made will be lost, so it is not as safe as storing on every edit.'),
      saving('never', 'Do not save design in localStorage',
        'Never saves the design in your web browser, and removes the one saved there.\n\nWARNING: your design will be lost when you close the browser tab.'),
      saving('periodic', 'Save design in localStorage periodically',
        'Every <period> seconds, save current design in your web browser. Also saves before exiting. This is safer than never saving, '
        + 'or saving only before exiting, but will not save edits that occurred between the last save and a browser crash.'),
      ...only(settings.saveDesign === 'periodic', {
        label: 'period (seconds)', title: 'Number of seconds between saving the design in your web browser.',
        number: { value: settings.saveDesignPeriod, min: 1, set: (value) => { settings.saveDesignPeriod = value; } },
      }),
    ],
  },
  {
    ...check('clearHelixSelectionWhenLoading', 'Clear helix selection when loading new design',
      'If checked, the selected helices will be cleared when loading a new design. Otherwise, helix selection is not cleared, meaning that all the selected '
      + 'helices in the current design will be selected (based on helix index) on the loaded design.'),
    separated: true,
  },
];

function setCoordinates(): void {
  const { selectedHelices, selection } = app.state, design = app.state.design!, name = settings.shownGroup;
  const options = {
    group: name, helices: selectedHelices.size > 0 ? [...selectedHelices] : 'all' as const, selected: [...selection.values()],
    scaffold: settings.scaffoldCrossoversSetCoordinates, staple: settings.stapleCrossoversSetCoordinates,
  };
  const result = setHelixCoordinatesOrProblem(design, options);
  if (typeof result === 'string') return alert(result);
  app.dispatch({ type: 'setHelixCoordinates', ...options });
  if (design.groups.size > 1) alert(`Only helices in the group "${name}" were moved, because it is the one shown in the side view.`);
}

/** Whether crossovers of this kind are used where none is selected. The last one that is on can't be turned off. */
function defaultCrossover(kind: 'scaffold' | 'staple'): MenuItem {
  const keys = { scaffold: 'scaffoldCrossoversSetCoordinates', staple: 'stapleCrossoversSetCoordinates' } as const;
  const other = kind === 'scaffold' ? 'staple' : 'scaffold';
  return {
    label: `Default to leftmost ${kind} crossover`, checked: settings[keys[kind]],
    run: () => { if (settings[keys[other]]) settings[keys[kind]] = !settings[keys[kind]]; },
    title: 'When selecting “Set helix coordinates based on crossovers”, if two adjacent helices do not have a crossover selected, determines which types to '
      + `select automatically.\n\nIf this is checked and “Default to leftmost ${other} crossover” is unchecked, then the leftmost ${kind} crossover will be `
      + 'used.\n\nIf both are checked, the leftmost crossover of any type will be used. They can’t both be unchecked.\n\n'
      + 'Ignored if the design is not an origami (i.e., does not have at least one scaffold).',
  };
}

export function editMenu(): MenuItem[] {
  const { design, undoRedo: { undo, redo }, editModes, selection, selectedHelices } = app.state;
  const ends = [...selection.values()].flatMap(({ kind, helix, forward, offset }): DomainEnd[] => {
    const is5p = kind === 'strandEnd5p' || kind === 'domainEnd5p';
    return is5p || kind === 'strandEnd3p' || kind === 'domainEnd3p' ? [{ helix, forward, offset, is5p }] : [];
  });
  const hasInsertionsOrDeletions = !!design?.strands.some((strand) =>
    domainsOf(strand).some((domain) => domain.insertions.length > 0 || domain.deletions.length > 0));
  const { risePerBasePair, helixRadius, interHelixGap, basesPerTurn, minorGrooveAngle } = DEFAULT_GEOMETRY;
  /** What can be undone or redone, the latest first. Choosing one also does those above it. */
  const history = (type: 'undo' | 'redo', name: string, items: readonly UndoItem[]): MenuItem[] => items.toReversed().map(({ description }, i) =>
    ({ label: `${name} “${description}”${i === 0 ? ' [most recent]' : ''}`, run: () => app.dispatch({ type, times: i + 1 }) }));
  return [
    { label: 'Undo', shortcut: 'Ctrl+Z', disabled: undo.length === 0, title: 'Undo the latest change, or go back several changes at once.', items: history('undo', 'Undo', undo) },
    { label: 'Redo', shortcut: 'Ctrl+Shift+Z', disabled: redo.length === 0, title: 'Redo the change undone last, or several at once.', items: history('redo', 'Redo', redo) },
    {
      label: 'Copy/Paste/Select', separated: true, items: [
        {
          label: 'Copy', shortcut: 'Ctrl+C', disabled: selectedStrands().length === 0, run: copyStrands,
          title: 'Copy the currently selected strand(s). They can be pasted into this design, or into another design in another browser or tab. You can '
            + 'also paste into a text document to see a JSON description of the copied strand(s).',
        },
        {
          label: 'Copy image', shortcut: 'Ctrl+I', disabled: selectedStrands().length === 0, run: copyImage,
          title: 'Copy a (PNG bitmap) image of the currently selected strand(s) to the system clipboard. This image can be pasted into graphics programs '
            + 'such as PowerPoint or Inkscape. Note that the bitmap image will be pixelated on zoom-in, unlike SVG (scalable vector graphics). To retain '
            + 'the vector graphics in the image so that it stays sharp on zoom-in, use the option Export → SVG of selected strands to save an SVG file '
            + 'of the selected strands.',
        },
        {
          label: 'Paste', shortcut: 'Ctrl+V', disabled: !design, run: () => pasteFromClipboard(false),
          title: 'Paste the previously copied strand(s): they follow the pointer, and a click puts them there. Press Escape to stop. They can be '
            + 'pasted into this design, or into another design in another browser or tab. You can also paste into a text document to see a JSON '
            + 'description of the copied strand(s).',
        },
        {
          label: 'Autopaste', shortcut: 'Ctrl+Shift+V', disabled: !design, run: () => pasteFromClipboard(true),
          title: 'This automatically pastes copied strands to an automatically selected position in the design, which can be faster to create many '
            + 'copies of strand(s) than manually selecting each position to paste. First copy some strand(s), then manually paste them using the menu '
            + 'Edit → Copy/Paste/Select → Paste or pressing Ctrl+V. Once this is done once, by selecting Edit → Copy/Paste/Select → Autopaste (or pressing Ctrl+Shift+V), another copy of the '
            + 'same strand(s) are pasted, in the same “direction” as the first paste.\n\n'
            + 'For example, if the first paste was one helix down from the copied strand(s), and 10 offset positions to the right, then Autopaste will '
            + 'make the next paste also one helix down from the first paste, and 10 offset positions to its right.\n\n'
            + 'You can also Autopaste immediately after copying, without having pasted first, with some default direction chosen. Play with it and see!',
        },
        {
          label: 'Select all', shortcut: 'Ctrl+A', separated: true, disabled: !design || !isSelecting(editModes), run: () => app.dispatch({ type: 'selectAll' }),
          title: 'Select everything in the design that the select modes allow. Only in select mode and rope select mode.',
        },
        {
          label: 'Select all in helix group', shortcut: 'Ctrl+Shift+A', disabled: !design || !isSelecting(editModes),
          run: () => app.dispatch({ type: 'selectAll', group: settings.shownGroup }),
          title: 'Select everything in the helix group shown in the side view that the select modes allow. Only in select mode and rope select mode.',
        },
        {
          label: 'Select all with same…', shortcut: 'Alt+Shift+A', disabled: !design, run: askSelectSimilar,
          title: 'Select all strands that share given trait(s) as the currently selected strand(s).',
        },
        {
          ...check('selectionBoxIntersection', 'Selection box intersection',
            'In select mode, Shift+drag draws a selection box, and in rope select mode, one can draw a more general polygon, a “rope”. '
            + 'This determines which objects these shapes select.\n\n'
            + 'If unchecked, any object entirely contained in the shape.\n\n'
            + 'If checked, any object that intersects the shape, even if some parts of it are outside. For a selection box, what counts is the rectangle around the object, '
            + 'so that a box can also select a strand between whose parts it is.\n\n'
            + 'In the side view, a box always selects only the helices entirely inside.'),
          separated: true,
        },
        check('pastedStrandsKeepColor', 'Pasted strands keep original color',
          'If checked, when copying and pasting a strand, the color is preserved. If unchecked, then a new color is generated.'),
        {
          ...check('warnDeselect', 'Warn before deselecting',
            'A click selects only the object it is on, so one click can deselect many objects. A click on the background deselects nothing.\n\n'
            + 'If checked, a click that would deselect at least the number of objects below asks first. Hold Ctrl or Shift while clicking to add to the '
            + 'selection instead of replacing it.'),
          separated: true,
        },
        ...only(settings.warnDeselect, {
          label: 'Objects selected before warning',
          title: 'How many objects have to be selected for a click that deselects them to ask first.',
          number: { value: settings.warnDeselectCount, min: 1, step: 1, set: (value: number) => { settings.warnDeselectCount = Math.max(1, Math.round(value)); } },
        }),
      ],
    },
    {
      ...check('dynamicallyUpdateHelices', 'Dynamically update helices',
        'If checked, helices get longer when strands are moved, pasted or created past their ends.'),
      separated: true,
    },
    {
      label: 'Inline insertions/deletions', separated: true, disabled: !hasInsertionsOrDeletions, run: () => app.dispatch({ type: 'inlineInsertionsDeletions' }),
      title: 'Remove insertions and deletions from the design and replace them with domains whose lengths correspond to the true strand length. Also moves '
        + 'major tick marks on helices so that they are adjacent to the same bases as before.',
    },
    {
      label: 'Connect selected ends by crossovers', disabled: ends.length === 0, run: () => app.dispatch({ type: 'joinEndsByCrossovers', ends }),
      title: 'Ends of strands are connected by crossovers as follows. Within each helix group:\n\n'
        + 'Iterate over ends in the following order: first by helix, then by forward/reverse, then by offset. For each end e1 in this order, join it to '
        + 'the first end e2 after it in this order, if\n'
        + '1) e1 and e2 have the same offset (making a “vertical” crossover),\n'
        + '2) e1 is “above” e2 (earlier in the order of helices in the group),\n'
        + '3) opposite direction (one is forward and the other reverse), and\n'
        + "4) opposite side of a strand (i.e., one is 5' and the other 3').",
    },
    {
      label: 'Helix rolls', items: [
        {
          label: 'Set helix rolls to unstrain crossovers', disabled: !design, run: () => app.dispatch({ type: 'relaxRolls', helices: 'all' }),
          title: 'Sets all helix rolls to “relax” them based on their crossovers.\n\n'
            + 'The “strain” of a crossover is the angle between where its backbone points, given the current helix roll, and the direction of the helix it '
            + 'goes to. This minimizes the sum of the squares of the strains (if modeling crossovers as rotational springs, this minimizes the total '
            + 'energy stored in the springs). This can be used to create a design with “reasonable” crossover locations and then set the rolls to match '
            + 'the crossover locations as best as possible.',
        },
        {
          label: 'Set *selected* helix rolls to unstrain crossovers', disabled: selectedHelices.size === 0,
          run: () => app.dispatch({ type: 'relaxRolls', helices: [...selectedHelices] }),
          title: 'Same as the option above, but changes the rolls only of selected helices.',
        },
        {
          label: 'Set helix coordinates based on crossovers', separated: true, disabled: design?.groups.get(settings.shownGroup)?.grid !== 'none', run: setCoordinates,
          title: 'Only in a helix group whose grid is none, and only for the helix group shown in the side view.\n\n'
            + 'Select some crossovers and some helices. If no helices are selected, then all helices of the group are processed. At most one crossover '
            + 'between pairs of adjacent (in view order) helices can be selected. If a pair of adjacent helices has no crossover selected, it is assumed '
            + 'to be the first crossover.\n\n'
            + 'New helix positions are calculated based on the crossovers to ensure that each pair of adjacent helices has crossover angles that point '
            + 'the backbone angles directly at the adjoining helix. The first helix stays where it is.',
        },
        defaultCrossover('scaffold'),
        defaultCrossover('staple'),
      ],
    },
    {
      label: 'Set geometric parameters…', separated: true, disabled: !design, run: askGeometry,
      title: 'Set geometric parameters affecting how the design is displayed.\n\n'
        + `- rise per base pair: the number of nanometers a single base pair occupies (i.e., width in main view). Default ${risePerBasePair} nm\n`
        + `- helix radius: the radius of a helix in nanometers. Default ${helixRadius} nm\n`
        + '- inter-helix gap: the distance between two adjacent helices. The value 2 × helix radius + inter-helix gap is the distance between the centers '
        + `of two adjacent helices. Default ${interHelixGap} nm\n`
        + `- bases per turn: the number of bases in a single full turn of DNA. Default ${basesPerTurn}\n`
        + '- minor groove angle: the angle in degrees of the minor groove, when looking at the helix in the direction of its long axis. '
        + `Default ${minorGrooveAngle} degrees`,
    },
    {
      label: 'Autostaple (experimental)', separated: true, disabled: !design, run: autostaple,
      title: 'Removes all staple strands and puts long “precursor” staples everywhere the scaffold appears.\n\n'
        + 'WARNING: this is an experimental feature and may be modified or removed. It only works on square and honeycomb grids.\n\n'
        + 'The rules for where crossovers go are those of cadnano2, by Shawn Douglas and others.',
    },
    {
      label: 'Autobreak… (experimental)', disabled: !design, run: askAutobreak,
      title: 'Puts nicks in long staple strands automatically, either thermodynamically optimized, so that the staples bind to the scaffold as strongly as '
        + 'possible, or to bring their lengths as near to a target length as possible. If any strands are '
        + 'selected, only those are nicked. A scaffold is only nicked if no staple is selected with it.\n\n'
        + 'WARNING: this is an experimental feature and may be modified or removed.\n\n'
        + 'The method is that of cadnano2, by Shawn Douglas, Nick Conway, Jonathan deWerd and others. How strongly staples bind is estimated as in '
        + '“Design principles for accurate folding of DNA origami”, by Tural Aksel, Erik Navarro, Nicholas Fong and Shawn Douglas (PNAS 2024).',
    },
  ];
}

function autostaple(): void {
  const result = autostapleOrProblem(app.state.design!, () => DEFAULT_STRAND_COLOR);
  if (typeof result === 'string') alert(result);
  else app.dispatch({ type: 'autostaple' });
}

export function viewMenu(): MenuItem[] {
  const s = settings;
  const basePairs = (value: BasePairDisplay, label: string, title: string): MenuItem =>
    ({ label, title, checked: s.basePairDisplay === value, run: () => { s.basePairDisplay = s.basePairDisplay === value ? 'none' : value; } });
  return [
    {
      label: 'Autofit', items: [
        {
          label: 'Auto-fit current design', disabled: !app.state.design, run: fitViews,
          title: 'The side and main views, and oxView if it is shown, will be moved and zoomed to fit the current design in the window.',
        },
        check('autofit', 'Auto-fit on loading new design',
          'The side and main views, and oxView if it is shown, will be moved and zoomed to fit the design in the window whenever loading a new design. Otherwise, after loading the '
          + 'design, you may not be able to see it because it is off the screen.\n\n'
          + 'You may want to uncheck this when working on a design with the scripting library. In that case, when repeatedly re-running the script to modify '
          + 'the design and then re-loading it, it is preferable to keep the view where it was, in order to see the same part of the design you were '
          + 'looking at before changing the script.\n\n'
          + 'To autofit the current design without reloading, click “Auto-fit current design”.'),
      ],
    },
    {
      label: 'Warnings', items: [
        check('showMismatches', 'Show DNA base mismatches',
          'Show mismatches between DNA assigned to one strand and the strand on the same helix with the opposite orientation.'),
        check('showDomainNameMismatches', 'Show domain name mismatches',
          `Show mismatches between domain names assigned to one strand and the strand on the same helix with the opposite orientation.\n\n${NAME_MISMATCHES}`),
        check('showUnpairedInsertionDeletions', 'Show unpaired insertions/deletions',
          'Show unpaired deletions and insertions: those on a strand where another strand is at the same helix and offset in the opposite direction, '
          + 'which lacks the insertion or deletion. There is no warning if there is no other strand there.'),
        check('warnAboutUnknownDnaInOxview', 'Unassigned DNA if oxView open',
          'If checked, when opening the oxView view and unassigned DNA sequences are detected, a warning popup will appear. If unchecked, the warning '
          + 'will not appear.'),
        check('warnAboutUnknownDnaOnExport', 'Unassigned DNA on oxView/oxDNA export',
          'If checked, when exporting to oxView or oxDNA and unassigned DNA sequences are detected, a warning popup will appear. If unchecked, the '
          + 'warning will not appear.'),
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
      label: 'Strands', items: [
        {
          label: 'Stroke width', title: 'Adjust the width of lines representing strands (e.g., domains, crossovers, loopouts, etc.).',
          number: { value: s.strokeWidth, min: 0.1, set: (value) => { settings.strokeWidth = value; } },
        },
        opacity('crossoverOpacity', 'Crossover opacity', 'Adjust the opacity of crossover curves between different helices, or between domains on the same helix in opposite directions.'),
        opacity('crossoverOpacitySameHelix', 'Crossover opacity (same helix)',
          'Adjust the opacity of crossover curves between domains on the same helix in the same direction.'),
        {
          ...check('drawDomainLinesOverCrossovers', 'Domain lines over crossovers',
            'Draw the lines of domains above the crossovers, loopouts and extensions, instead of below them.\n\n'
            + 'A design can have very long crossovers, loopouts and extensions, which would otherwise cross the domains of many helices and cover them. '
            + 'Enough of each is still visible to see and to point at.\n\n'
            + "The 5' and 3' ends of strands stay above both. Version 1 draws strand by strand, so it has neither order: a crossover of one strand covers "
            + 'the domains of the strands before it.'),
          separated: true,
        },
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
        check('showHelices', 'Show main view helices',
          'Shows helix representation in the main view. Hiding them hides all view elements associated with a helix: grid lines depicting offsets, circles '
          + 'with helix index, major tick offsets.'),
        ...only(s.showHelices, check('showHelixCircles', 'Show main view helix circles/idx',
          "Shows helix circles and idx's in the main view. You may want to hide them for designs that have overlapping non-parallel helices.\n\n"
          + 'To hide all view elements associated with helices (e.g., major ticks), toggle “Show main view helices”.')),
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
        ...only(s.basePairDisplay !== 'none', check('exportBasePairsIfOtherStrandNotSelected', 'Export base pairs if other strand not selected',
          'When exporting an image of strands while base pairs are displayed, either through Edit → Copy/Paste/Select → Copy image (Ctrl+I), or through '
          + 'Export → SVG of selected strands, where it is possible that some strands are not selected, but are bound to strands that are selected, '
          + 'this determines whether to export the base pairs connecting the exported strand to the other (non-exported) strand.')),
      ],
    },
    {
      label: 'DNA', items: [
        check('showDna', 'DNA sequences', 'Show DNA sequences that have been assigned to strands.'),
        ...only(s.showDna, check('displayReverseDnaRightSideUp', 'Display reverse DNA right-side up', 'Displays DNA right-side up on reverse strands.')),
      ],
    },
    {
      label: 'Show oxView', separated: true, checked: s.showOxview, run: toggleOxview,
      title: 'Displays an embedded oxView window to visualize the 3D structure of the design.\n\n'
        + 'Currently the view is “read-only”: it will show the scadnano design in the oxView window, but changes made in the oxView window are not '
        + 'propagated back to the scadnano design. Any changes will be lost the next time the scadnano design is edited.\n\n'
        + 'The oxView window will just show the structure at first, but if you click in it and press the M key, it will show the oxView controls.\n\n'
        + 'After clicking in the oxView window, keyboard shortcuts (e.g., Ctrl+Z to undo, or Delete to delete selected strands) go to oxView. Click '
        + 'anywhere in scadnano to use its shortcuts again.',
    },
    {
      label: 'Zoom', separated: true, title: 'How fast the side and main views zoom, and how far they can zoom out and in.',
      items: [
        {
          label: 'Zoom speed', title: 'The speed at which the mouse wheel or two-finger scroll zooms the view in and out.',
          number: { value: s.zoomSpeed, min: 0, step: 0.05, set: (value) => { settings.zoomSpeed = value; } },
        },
        {
          label: 'Minimum zoom', separated: true,
          title: 'How far the views can zoom out, in pixels per unit of the design\u2019s coordinates, of which one base is about 10 wide. At the default of '
            + '0.01, which is the limit of version 1, a base is a tenth of a pixel wide, so that a design of a few hundred thousand bases fits in the window. '
            + 'Make it smaller to zoom out further.\n\nIf a view is already zoomed out past a new limit, it zooms back to it.',
          number: { value: s.minZoom, min: 0.0001, max: s.maxZoom, set: (value) => { settings.minZoom = value; } },
        },
        {
          label: 'Maximum zoom',
          title: 'How far the views can zoom in, in pixels per unit of the design\u2019s coordinates, of which one base is about 10 wide. At the default of '
            + '20, which is the limit of version 1, a base is about 200 pixels wide. Make it larger to zoom in further.\n\n'
            + 'If a view is already zoomed in past a new limit, it zooms back to it.',
          number: { value: s.maxZoom, min: s.minZoom, set: (value) => { settings.maxZoom = value; } },
        },
        {
          label: 'Restore the zoom limits', separated: true,
          title: `Puts the limits back to ${DEFAULT_VIEW_SETTINGS.minZoom} and ${DEFAULT_VIEW_SETTINGS.maxZoom}, those of version 1.`,
          disabled: s.minZoom === DEFAULT_VIEW_SETTINGS.minZoom && s.maxZoom === DEFAULT_VIEW_SETTINGS.maxZoom,
          run: () => { settings.minZoom = DEFAULT_VIEW_SETTINGS.minZoom; settings.maxZoom = DEFAULT_VIEW_SETTINGS.maxZoom; },
        },
      ],
    },
    {
      ...check('invertY', 'Invert y-axis', 'Invert the y-axis by rotating 180 degrees about the z-axis (within the x/y plane).\n\n'
        + 'If unchecked, then use “screen coordinates”, where increasing y moves down.\n\n'
        + 'If checked, then use Cartesian coordinates, where increasing y moves up.\n\n'
        + 'To inspect how all axes change, check View → Axis arrows.'),
      separated: true,
    },
    check('showAxisArrows', 'Axis arrows', 'Show axis arrows in the side and main view.\nRed: X-axis\nGreen: Y-axis\nBlue: Z-axis'),
    check('showLoopoutExtensionLengths', 'Loopout/extension lengths', 'When selected, the length of each loopout and extension is displayed next to it.'),
    check('showSliceBar', 'Slice bar',
      'When selected, a slice bar is displayed, which can be dragged to display the DNA backbone angles of all helices at a particular offset.'),
    check('showDetailsInFooter', 'Strand and helix details in footer',
      'When selected, the footer displays details about the design based on where the cursor is. If the cursor is on a helix in the main view, the '
      + 'helix index and the base offset are displayed. If the cursor is on a strand, then the strand details are also displayed.'),
    check('retainStrandColorOnSelection', 'Retain strand color on selection', 'Selected strands are normally highlighted in hot pink. '
      + 'This keeps the original color of a selected strand, which still glows and gets a little wider.'),
  ];
}

export const exportMenu = (): MenuItem[] => [
  {
    label: 'SVG side view', title: 'Export SVG figure of side view (cross-section of helices on the left side of screen).', disabled: !app.state.design,
    run: () => exportSvg('side'),
  },
  {
    label: 'SVG main view', title: 'Export SVG figure of main view (design shown in center of screen).', disabled: !app.state.design,
    run: () => exportSvg('main'),
  },
  { label: 'SVG of selected strands', title: 'Export SVG figure of selected strands', disabled: !app.state.design, run: () => exportSvg('selected') },
  check('exportSvgTextSeparately', 'export svg text separately (PPT)', 'When selected, every symbol of all text, such as DNA sequences, names and offsets, is exported as a separate SVG '
    + 'text element, without the white outline around letters. This is useful if the SVG will be imported into PowerPoint, which is less expressive than SVG and can render the text strangely.'),
  check('exportSvgEnds5p', "export 5' end squares", "When unchecked, 5' end squares will be excluded from exported SVGs."),
  check('exportSvgEnds3p', "export 3' end arrowhead", "When unchecked, 3' end arrowhead will be excluded from exported SVGs."),
  { label: 'DNA sequences…', separated: true, title: 'Export DNA sequences of strands to a file.', disabled: !app.state.design, run: askExportDna },
  {
    label: 'DNA sequences (cadnano v2 format)', separated: true, disabled: !app.state.design, run: exportCadnanoCsv,
    title: "Export design's DNA sequences as a CSV in the same way as cadnano v2. This is useful, for example, with CanDo's atomic model generator.",
  },
  {
    label: 'cadnano v2', title: 'Export design to cadnano (version 2) .json file.', disabled: !app.state.design, run: () => exportCadnano(true),
  },
  {
    label: 'cadnano v2 export instructions',
    title: 'Read constraints that the scadnano design must obey to be exportable to cadnano v2. The linked page describes them '
      + 'for the scadnano Python package. The web interface has a few more, and if one is not met, a message says which.',
    run: () => { window.open('https://scadnano-python-package.readthedocs.io/en/latest/#interoperability-cadnano-v2', '_blank', 'noopener'); },
  },
  {
    label: 'cadnano v2 no whitespace', disabled: !app.state.design, run: () => exportCadnano(false),
    title: 'Export design to cadnano (version 2) .json file with no whitespace or newlines. This is necessary to use the cadnano file with CanDo, which '
      + 'causes a confusing error on cadnano files that have whitespace. ("Bad .json file format is detected in \'structure.json\'. Or no dsDNA or strand '
      + 'crossovers exist.")',
  },
  {
    label: 'oxView', title: 'Export design to oxView files, which can be loaded in oxView.', disabled: !app.state.design, run: () => exportOxdna('oxView'),
  },
  {
    label: 'oxDNA', title: 'Export design to oxDNA .dat and .top files, which can be loaded in oxDNA or oxView.', disabled: !app.state.design,
    run: () => exportOxdna('oxDNA'),
  },
  check('exportOnlySelectedStrands', 'export only selected strands', 'When selected, only selected strands will be exported to oxDNA or oxView formats.'),
];
