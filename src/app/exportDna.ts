// The dialog to export DNA sequences. Selected strands are exported in the order of the design, as the Dart version says it
// does, but not in the order in which they were selected, as it really does.

import { exportName, idtAssignedPlates, idtPlates, sortStrands, writeCadnanoCsv, writeCsv, writeIdtBulk, type StrandPart } from '../state/exportDna.ts';
import type { Strand } from '../state/design.ts';
import { strandsAt } from '../state/queries.ts';
import { writeXlsx } from '../state/writeXlsx.ts';
import { ask, checkbox, choice, text } from './dialog.svelte.ts';
import { selectedStrands } from './clipboard.svelte.ts';
import { download } from './files.svelte.ts';
import { app } from './store.svelte.ts';

const BULK = 'IDT Bulk (.txt)', PLATES96 = 'IDT 96-well plate(s) (.xlsx)', PLATES384 = 'IDT 384-well plate(s) (.xlsx)', CSV = 'CSV (.csv)';
const ASSIGNED = 'use the plates and wells assigned to the strands';
const isPlates = (format: string) => format === PLATES96 || format === PLATES384;
/** The names of a few strands, to say which ones. */
const names = (strands: readonly Strand[]) => strands.slice(0, 3).map(exportName).join(', ') + (strands.length > 3 ? ', ...' : '');

const PARTS: Readonly<Record<string, StrandPart>> = { "5'": 'end5p', "3'": 'end3p', "5' or 3'": 'firstEnd', 'top left domain': 'topLeftDomain' };

/** What was chosen last time, until the page is left. */
let last = {
  includeScaffold: false, onlySelected: false, excludeSelected: false, format: BULK, delimiter: ',', domainDelimiter: '', columnMajorWells: true,
  assignedPlates: false, sort: false, columnMajorStrands: true, part: "5'",
};

export async function askExportDna() {
  const { design } = app.state;
  if (!design) return;
  const selected = strandsAt(design, selectedStrands());
  const chosenBy = (v: typeof last) => design.strands.filter((strand) => (v.includeScaffold || !strand.isScaffold)
    && (!v.onlySelected || selected.has(strand)) && (!v.excludeSelected || !selected.has(strand)));
  const answer = await ask({
    title: 'export DNA sequences',
    fields: {
      includeScaffold: checkbox('include scaffold', last.includeScaffold),
      onlySelected: checkbox('include only selected strands', last.onlySelected),
      excludeSelected: checkbox('exclude selected strands', last.excludeSelected),
      format: choice('export format', [BULK, PLATES96, PLATES384, CSV], last.format,
        `${BULK}: Format for IDT's "bulk input" webpage when specifying strands in individual test tubes.\n\n`
        + `${PLATES96}: Excel file formatted for IDT's plate upload webpage for 96-well plates.\n\n`
        + `${PLATES384}: Excel file formatted for IDT's plate upload webpage for 384-well plates.\n\n`
        + `${CSV}: Simple CSV (comma-separated value) format. Not a format used by any biotech company.`),
      delimiter: text('delimiter between IDT fields', last.delimiter, {
        title: 'Delimiter to separate IDT fields in a "bulk input" text file, for instance if set to ";", then a line of the file could be\n'
          + '  strand_name;AAAAACCCCCGGGGG;25nm;STD',
      }),
      domainDelimiter: text('delimiter between DNA sequences of domains', last.domainDelimiter, {
        title: 'Delimiter to separate DNA sequences from different domains/loopouts/extensions, for instance if set to " ", then the exported DNA sequence '
          + 'could be\n  AAAAA CCCCC GGGGG\nif it had three domains each of length 5.',
      }),
      columnMajorWells: checkbox('column-major well order (uncheck for row-major order)', last.columnMajorWells,
        'For exporting to plates, this customizes the order in which wells are enumerated. Column-major order is A1, B1, C1, ... Row-major order is A1, A2, '
        + 'A3, ... Note that this is distinct from the notion of "sort strands", which helps specify the order in which strands are processed (as opposed to '
        + 'order of wells in a plate).'),
      assignedPlates: checkbox(ASSIGNED, last.assignedPlates,
        'When checked, each strand goes to the plate and well assigned to it in its vendor fields, and there is a sheet for each plate, named after it. '
        + 'Assign them in the context menu of a strand, under "edit vendor fields", or with the scadnano Python package. When this is unchecked, the wells '
        + 'are filled in order and the plates are called plate1, plate2, ..., as in the scadnano Python package with use_default_plates=True.'),
      sort: checkbox('sort strands', last.sort,
        'By default strands are exported in the order they are stored in the .sc file. Checking this box allows some customization of the order in which '
        + 'strands are processed. (See "column-major strand order" below for description.) Note that for exporting plates, this is distinct from the order in '
        + 'which wells are enumerated when putting strands into the plate. That can be customized by selecting "column-major well order" above.'),
      columnMajorStrands: checkbox('column-major strand order (uncheck for row-major order)', last.columnMajorStrands,
        'When checked, strands are processed in column-major "visual order" by their 5\' ends. Column-major means sort first by offset, then by helix index. '
        + "For example, if the 5' addresses are (0,5), meaning helix 0 at offset 5, then (0,10), (0,15), (1,5), (1,10), (1,15), (2,5), (2,10), (2,15), then "
        + 'that is row-major order. Column-major order would be (0,5), (1,5), (2,5), (0,10), (1,10), (2,10), (0,15), (1,15), (2,15). Finally, instead of '
        + 'using the addresses of 5\' ends, other strand "parts" can be used to sort; see options under "strand part to sort by".'),
      part: choice('strand part to sort by', Object.keys(PARTS), last.part,
        'When sorting strands by their "address" (helix index and offset), this indicates which part of the strand to use as the address.\n\n'
        + "5' or 3': Whichever of 5' or 3' appears first is used.\n\n"
        + 'top left domain: The "top-left-most" (smallest helix/smallest offset) domain is used for sorting, regardless of whether it is 5\', 3\', or '
        + 'internal.'),
    },
    disabled: (v) => [
      ...v.onlySelected ? ['excludeSelected'] as const : v.excludeSelected ? ['onlySelected'] as const : [],
      ...v.format === BULK ? [] : ['delimiter'] as const,
      ...v.format === BULK || v.format === CSV ? ['columnMajorWells', 'assignedPlates'] as const : v.assignedPlates ? ['columnMajorWells'] as const : [],
      ...v.sort ? [] : ['columnMajorStrands', 'part'] as const,
    ],
    problem: (v) => {
      if (chosenBy(v).length === 0) return 'There are no such strands to export.';
      const without = isPlates(v.format) && v.assignedPlates ? chosenBy(v).filter(({ vendorFields }) => !vendorFields?.plate || !vendorFields.well) : [];
      return without.length === 0 ? undefined
        : `${without.length === 1 ? '1 strand has' : `${without.length} strands have`} no plate and well assigned: ${names(without)}. Assign them, or uncheck “${ASSIGNED}”.`;
    },
  });
  if (!answer) return;
  last = answer;
  const { format, domainDelimiter } = answer, chosen = chosenBy(answer);
  const ignored = answer.assignedPlates ? 0 : chosen.filter(({ vendorFields }) => vendorFields?.plate || vendorFields?.well).length;
  if (isPlates(format) && ignored > 0) {
    alert(`The plates and wells assigned to ${ignored === 1 ? '1 strand' : `${ignored} strands`} are not used in this file, which fills the wells in order. `
      + `To use them, check “${ASSIGNED}”.`);
  }
  const strands = answer.sort ? sortStrands(chosen, PARTS[answer.part]!, answer.columnMajorStrands) : chosen;
  attempt(() => {
    if (format === CSV) download(writeCsv(strands, domainDelimiter), 'sequences.csv');
    else if (format === BULK) download(writeIdtBulk(strands, answer.delimiter, domainDelimiter), 'sequences.txt');
    else if (answer.assignedPlates) download(writeXlsx(idtAssignedPlates(strands, domainDelimiter)), 'sequences.xlsx');
    else download(writeXlsx(idtPlates(strands, format === PLATES96 ? 96 : 384, answer.columnMajorWells, domainDelimiter)), 'sequences.xlsx');
  });
}

export function exportCadnanoCsv() {
  const { design } = app.state;
  if (design) attempt(() => download(writeCadnanoCsv(design.strands), 'cando_sequences.csv'));
}

function attempt(run: () => void) {
  try { run(); } catch (error) { alert(`Could not export the DNA sequences: ${(error as Error).message}`); }
}
