import type { Color, Design } from '../state/design.ts';
import type { LastPaste } from '../state/appState.ts';
import { readCopiedStrands, type CopiedStrands } from '../state/copiedStrands.ts';
import { groupOfStrands, type Address, type AddressStep } from '../state/queries.ts';
import { withModificationsOf } from './modifications.ts';
import { isSameAddress, pasteStrands, placeStrands } from './moveStrands.ts';

export interface PasteOptions {
  readonly text: string;
  readonly to?: Address;
  readonly keepColor: boolean;
  readonly extendHelices: boolean;
  readonly bottomUp?: boolean;
}

/** Pastes copied strands, and chooses the place if `to` is not given. Undefined if there is nothing to paste or no place. */
export function paste(
  design: Design, lastPaste: LastPaste | null, { text, to: chosen, keepColor, extendHelices, bottomUp = false }: PasteOptions,
  nextStapleColor: () => Color,
): { readonly design: Design; readonly lastPaste: LastPaste } | undefined {
  const read = readCopiedStrands(text, bottomUp);
  if (!read) return undefined;
  // the design's modifications win over pasted ones with the same vendor code, as saving would make them
  const copied = { ...read, strands: withModificationsOf(design, read.strands) };
  const previous = !chosen && lastPaste?.text === text && lastPaste.bottomUp === bottomUp && lastPaste.step ? lastPaste : undefined;
  const step = chosen && isSameGroup(design, chosen, copied) && !isSameAddress(chosen, copied.from)
    ? stepBetween(copied.from, chosen, copied.helicesViewOrder)
    : previous?.step ?? firstFreeStep(design, copied);
  const places = chosen ? [chosen] : [copied.from, ...(step ? placesAlong(design, previous?.to ?? copied.from, step) : [])];
  for (const to of places) {
    const pasted = pasteStrands(design, { ...copied, to, extendHelices }, keepColor ? undefined : nextStapleColor);
    if (pasted !== design) return { design: pasted, lastPaste: { text, to, step, bottomUp } };
  }
  return undefined;
}

/**
 * The way to the first place where the strands fit without making helices longer: on the helices below where they were
 * copied from, or else on the same helices to the right. Undefined if there is none, or they come from another design.
 */
function firstFreeStep(design: Design, copied: CopiedStrands): AddressStep | undefined {
  const { strands, helicesViewOrder, from } = copied;
  const group = groupOfStrands(design, strands);
  if (!group) return undefined;
  if (group.helicesViewOrder.some((idx) => !helicesViewOrder.includes(idx))) return undefined;

  const fits = (step: AddressStep): boolean => {
    const to = takeStep(design, from, step);
    return to !== undefined && placeStrands(design, { ...copied, to, extendHelices: false }) !== undefined;
  };
  for (let rowsDown = 1; rowsDown < group.helicesViewOrder.length; rowsDown++) {
    const step = { rowsDown, offsetsRight: 0, flip: false };
    if (fits(step)) return step;
  }
  const { maxOffset } = design.helices.get(from.helix)!;
  for (let offsetsRight = 1; from.offset + offsetsRight < maxOffset; offsetsRight++) {
    const step = { rowsDown: 0, offsetsRight, flip: false };
    if (fits(step)) return step;
  }
  return undefined;
}

const stepBetween = (from: Address, to: Address, helicesViewOrder: readonly number[]): AddressStep => ({
  rowsDown: helicesViewOrder.indexOf(to.helix) - helicesViewOrder.indexOf(from.helix),
  offsetsRight: to.offset - from.offset,
  flip: to.forward !== from.forward,
});

/** The places reached by taking the same step again and again, up to the edge of the helices. */
function* placesAlong(design: Design, from: Address, step: AddressStep): Generator<Address> {
  let to = takeStep(design, from, step);
  while (to) {
    yield to;
    const { minOffset, maxOffset } = design.helices.get(to.helix)!;
    const isMoving = step.rowsDown !== 0 || step.offsetsRight !== 0;
    if (!isMoving || to.offset < minOffset || to.offset >= maxOffset) return;
    to = takeStep(design, to, step);
  }
}

/** Undefined if there is no helix there. */
function takeStep(design: Design, { helix, offset, forward }: Address, step: AddressStep): Address | undefined {
  const order = orderAround(design, helix);
  const newHelix = order?.[order.indexOf(helix) + step.rowsDown];
  if (newHelix === undefined) return undefined;
  return { helix: newHelix, offset: offset + step.offsetsRight, forward: forward !== step.flip };
}

/** Whether the group with this address has the same helices as the one that the strands were copied from. */
function isSameGroup(design: Design, { helix }: Address, { helicesViewOrder }: CopiedStrands): boolean {
  const order = orderAround(design, helix);
  return order?.length === helicesViewOrder.length && order.every((idx, i) => idx === helicesViewOrder[i]);
}

/** The order of the helices in the group of this helix. */
function orderAround(design: Design, helix: number): readonly number[] | undefined {
  const group = design.helices.get(helix)?.group;
  return group === undefined ? undefined : design.groups.get(group)?.helicesViewOrder;
}
