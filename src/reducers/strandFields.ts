// Names, labels and colors of strands and their substrands, scaffolds, and vendor fields.

import { SCAFFOLD_COLOR, type Color, type Design, type Strand, type Substrand, type VendorFields } from '../state/design.ts';
import { findParts, type Part } from '../state/parts.ts';
import { mapStrands, strandsAt, type Address } from '../state/queries.ts';

/** Fields to change; `null` removes a name or label. */
export interface StrandFields {
  readonly name?: string | null;
  readonly label?: string | null;
  readonly color?: Color;
}

/** Fields to change; `null` removes a name, label or color, so that a substrand has the strand's color. */
export interface SubstrandFields {
  readonly name?: string | null;
  readonly label?: string | null;
  readonly color?: Color | null;
}

/** Fields to change; `null` removes the plate and well, which strands have both or neither. */
export interface VendorFieldsChange {
  readonly scale?: string;
  readonly purification?: string;
  readonly plate?: string | null;
  readonly well?: string | null;
}

/** Strands are given by any of their bases. */
export const setStrandFields = (design: Design, strands: readonly Address[], fields: StrandFields): Design =>
  changeStrands(design, strands, (strand) => withFields(strand, fields));

/** Substrands are given as parts: domains, loopouts, or extensions (`extension5p`, `extension3p`). */
export function setSubstrandFields(design: Design, parts: readonly Part[], fields: SubstrandFields): Design {
  const kinds = new Set(['domain', 'loopout', 'extension5p', 'extension3p']);
  const found = findParts(design, parts.filter((part) => kinds.has(part.kind)));
  return mapStrands(design, (strand) => {
    const inStrand = found.get(strand);
    if (!inStrand) return strand;
    const idxs = new Set(inStrand.map(({ substrandIdx }) => substrandIdx));
    const substrands = strand.substrands.map((ss, i) => idxs.has(i) ? withFields(ss, fields) : ss);
    return substrands.every((ss, i) => ss === strand.substrands[i]) ? strand : { ...strand, substrands };
  });
}

/**
 * Makes the strands scaffolds, with the scaffold color, or staples, each with the next staple color. Strands that are
 * already so stay as they are.
 */
export const setScaffold = (design: Design, strands: readonly Address[], isScaffold: boolean, takeStapleColor: () => Color): Design =>
  changeStrands(design, strands, (strand) => strand.isScaffold === isScaffold ? strand
    : { ...strand, isScaffold, color: isScaffold ? SCAFFOLD_COLOR : takeStapleColor() });

/**
 * Changes vendor fields of the strands, keeping those not given. A strand without vendor fields gets them only if both
 * scale and purification are given. A plate or well given without the other gets an empty other one.
 */
export const setVendorFields = (design: Design, strands: readonly Address[], change: VendorFieldsChange): Design =>
  changeStrands(design, strands, (strand) => {
    const old = strand.vendorFields;
    const scale = change.scale ?? old?.scale;
    const purification = change.purification ?? old?.purification;
    if (scale === undefined || purification === undefined) return strand;
    const removesPlate = change.plate === null || change.well === null;
    let plate = removesPlate ? undefined : change.plate ?? old?.plate;
    let well = removesPlate ? undefined : change.well ?? old?.well;
    if ((plate === undefined) !== (well === undefined)) [plate, well] = [plate ?? '', well ?? ''];
    const vendorFields: VendorFields = { scale, purification, plate, well, unknownFields: old?.unknownFields ?? {} };
    const isSame = old !== undefined && old.scale === scale && old.purification === purification && old.plate === plate && old.well === well;
    return isSame ? strand : { ...strand, vendorFields };
  });

export const removeVendorFields = (design: Design, strands: readonly Address[]): Design =>
  changeStrands(design, strands, (strand) => strand.vendorFields ? { ...strand, vendorFields: undefined } : strand);

function changeStrands(design: Design, addresses: readonly Address[], change: (strand: Strand) => Strand): Design {
  const strands = strandsAt(design, addresses);
  return mapStrands(design, (strand) => strands.has(strand) ? change(strand) : strand);
}

/** The strand or substrand with the fields changed, or itself if they are the same. */
function withFields<T extends Strand | Substrand>(item: T, fields: StrandFields | SubstrandFields): T {
  const changed: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(fields)) {
    if (value === undefined) continue;
    const newValue = value ?? undefined;
    if ((item as unknown as Record<string, unknown>)[key] !== newValue) changed[key] = newValue;
  }
  return Object.keys(changed).length === 0 ? item : { ...item, ...changed };
}
