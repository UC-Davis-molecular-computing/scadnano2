// The text on the clipboard after copying strands. It is the same as in the Dart version, so that strands can be copied
// from one to the other.

import { IllegalDesignError, type Design, type Domain, type Strand } from './design.ts';
import { domainsOf, groupOfStrands, type Address } from './queries.ts';
import { asObject, Fields } from './readFields.ts';
import { readModificationList, readModificationLists, readStrand } from './readDesign.ts';
import { modificationListsJson, modificationsJson, strandJson, stringify } from './writeDesign.ts';

export interface CopiedStrands {
  readonly strands: readonly Strand[];
  /** The order of the helices in the group that the strands come from. */
  readonly helicesViewOrder: readonly number[];
  /** The left end of the first domain on the topmost helix. Pasting puts this at the chosen address. */
  readonly from: Address;
}

/** Undefined if the strands are not all in one group, because then they cannot be pasted. */
export function writeCopiedStrands(design: Design, strands: readonly Strand[]): string | undefined {
  const group = groupOfStrands(design, strands);
  if (!group) return undefined;
  const modifications = strands.flatMap((strand) =>
    [strand.modification5p, strand.modification3p, ...strand.modificationsInt.values()]);
  return stringify({
    strands: strands.map(strandJson),
    helices_view_order: group.helicesViewOrder,
    modifications_in_design: [modificationsJson(modifications) ?? {}],
    // the Dart version only reads the list above, which cannot have a 5' and an internal modification with the same code
    ...modificationListsJson(strands),
  });
}

/** Undefined if this is not the text of copied strands. With `bottomUp`, the topmost helix is the last of the order. */
export function readCopiedStrands(text: string, bottomUp = false): CopiedStrands | undefined {
  try {
    const fields = new Fields(JSON.parse(text), 'the clipboard');
    const list = readModificationList(asObject(fields.list('modifications_in_design')?.[0] ?? {}, 'the modifications'));
    const modifications = readModificationLists(fields) ?? { fivePrime: list, threePrime: list, internal: list };
    const strands = (fields.list('strands') ?? []).map((json, i) => readStrand(json, `strand ${i}`, modifications));
    const helicesViewOrder = fields.ints('helices_view_order');
    if (strands.length === 0 || !helicesViewOrder) return undefined;
    const domains = strands.flatMap(domainsOf);
    if (domains.some((domain) => !helicesViewOrder.includes(domain.helix)) || haveOverlap(domains)) return undefined;
    const rows = new Set(domains.map((domain) => helicesViewOrder.indexOf(domain.helix)));
    const topRow = bottomUp ? Math.max(...rows) : Math.min(...rows);
    const { helix, start, forward } = domains
      .filter((domain) => domain.helix === helicesViewOrder[topRow])
      .reduce((leftmost, domain) => domain.start < leftmost.start ? domain : leftmost);
    return { strands, helicesViewOrder, from: { helix, offset: start, forward } };
  } catch (error) {
    if (error instanceof SyntaxError || error instanceof IllegalDesignError) return undefined;
    throw error;
  }
}

/** Only possible if someone changed the text. */
function haveOverlap(domains: readonly Domain[]): boolean {
  const sorted = [...domains].sort((a, b) =>
    a.helix - b.helix || Number(a.forward) - Number(b.forward) || a.start - b.start);
  return sorted.some((domain, i) => {
    const next = sorted[i + 1];
    return next && next.helix === domain.helix && next.forward === domain.forward && next.start < domain.end;
  });
}
