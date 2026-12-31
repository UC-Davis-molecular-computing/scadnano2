// Exporting to oxDNA and oxView, and opening the embedded oxView.

import { WILDCARD, type Strand } from '../state/design.ts';
import { exportName } from '../state/exportDna.ts';
import { writeOxdna, writeOxview } from '../state/exportOxdna.ts';
import { strandsAt } from '../state/queries.ts';
import { settings } from '../view/settings.svelte.ts';
import { selectedStrands } from './clipboard.svelte.ts';
import { download, nameWithExtension } from './files.svelte.ts';
import { app } from './store.svelte.ts';

/** How many strands without DNA the warning names. */
const MOST_NAMES = 20;

/** Warns if there are strands with bases that are not known. `menuItem` in View→Warnings turns that off. */
function warnAboutUnknownDna(strands: readonly Strand[], where: string, menuItem: string) {
  const unknown = strands.filter((strand) => strand.substrands.some((ss) => ss.dnaSequence?.includes(WILDCARD) ?? true)).map(exportName);
  if (unknown.length === 0) return;
  const names = unknown.slice(0, MOST_NAMES).join(', ') + (unknown.length > MOST_NAMES ? `, and ${unknown.length - MOST_NAMES} more` : '');
  alert(`The following strands do not have complete DNA sequences assigned: ${names}. These strands will be exported with a default sequence of "T" for `
    + `each nucleotide whose base is not specified. This can lead to unexpected behavior in ${where}. For best results, assign a DNA sequence to each `
    + `strand before exporting.\n\nTo silence this warning, uncheck View→Warnings→${menuItem}.`);
}

/** Shows or hides the embedded oxView. */
export function toggleOxview() {
  settings.showOxview = !settings.showOxview;
  if (settings.showOxview && settings.warnAboutUnknownDnaInOxview && app.state.design) {
    warnAboutUnknownDna(app.state.design.strands, 'oxView', 'Unassigned DNA if oxView open');
  }
}

export function exportOxdna(format: 'oxDNA' | 'oxView') {
  const { design } = app.state;
  if (!design) return;
  const strands = settings.exportOnlySelectedStrands ? [...strandsAt(design, selectedStrands())] : design.strands;
  if (settings.exportOnlySelectedStrands && strands.length === 0) {
    alert('No strands are selected, so nothing to export. First select some strands, or uncheck Export→"export only selected strands" to export all '
      + 'strands in the design.');
    return;
  }
  if (settings.warnAboutUnknownDnaOnExport) {
    warnAboutUnknownDna(strands, format === 'oxDNA' ? 'oxDNA simulations' : 'oxView', 'Unassigned DNA on oxView/oxDNA export');
  }
  try {
    if (format === 'oxView') return download(writeOxview(design, strands), nameWithExtension('oxview'));
    const { dat, top } = writeOxdna(design, strands);
    download(dat, nameWithExtension('dat'));
    download(top, nameWithExtension('top'));
  } catch (error) {
    alert(`Could not export the design to ${format}: ${(error as Error).message}`);
  }
}
