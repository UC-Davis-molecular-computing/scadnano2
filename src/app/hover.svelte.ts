// What the pointer is over, while no button is pressed: the part of a strand that a click would select, which glows, and
// the tooltips, as in the Dart version, with these differences:
// - Only what a click would select glows. In the Dart version, with several select modes on, everything under the pointer
//   that can be selected does, for example a domain and its strand.
// - Domains glow as other parts do. The Dart version makes them pink instead, because SVG can't blur straight lines.
// - The parts of strands don't also get wider, except for the outline of ends.
// - Ends have the tooltip of their domain too.
// The details in the footer are those of the Dart version.

import type { Point } from '../geometry/layout.ts';
import { baseIdxAt } from '../reducers/insertionsDeletions.ts';
import { isSameAddress } from '../reducers/moveStrands.ts';
import { rotationForward } from '../reducers/rolls.ts';
import type { Design, Domain, Extension, Helix, Strand } from '../state/design.ts';
import { isSelecting } from '../state/editModes.ts';
import { partKey, type Part } from '../state/parts.ts';
import {
  dnaLength, domainAt, end3p, end5p, firstDomain, helixPosition, lastDomain, strandDnaLength, type Address, type DomainEnd,
} from '../state/queries.ts';
import { geometryOfGroup, sliceBarOffset } from '../geometry/layout.ts';
import { domainNameStars, type MainScene } from '../view/drawMain.ts';
import type { Hit } from '../view/pick.ts';
import type { ViewSettings } from '../view/viewSettings.ts';
import { app } from './store.svelte.ts';

class Hovering {
  private found: { readonly part: Part; readonly design: Design | null; readonly modes: unknown } | undefined = $state.raw();
  /** What a click would select. Undefined after the design or the select modes change, until the pointer moves. */
  get part(): Part | undefined {
    const { design, editModes, selectModes } = app.state, { found } = this;
    return found?.design === design && found?.modes === selectModes && isSelecting(editModes) ? found.part : undefined;
  }
  set part(part: Part | undefined) {
    // the same part is not drawn again at each move
    if (part && this.part && partKey(part) === partKey(this.part)) return;
    this.found = part && { part, design: app.state.design, modes: app.state.selectModes };
  }

  private base: Address | undefined = $state.raw();
  /** The base of a helix that the pointer is over in the main view. */
  get address(): Address | undefined { return this.base; }
  set address(address: Address | undefined) {
    if (!address || !this.base || !isSameAddress(address, this.base)) this.base = address;
  }
}
export const hovering = new Hovering();

/** What the footer says about a base of a helix, and the domain there; undefined if there is no such base. */
export function footerDetails(design: Design, address: Address): string | undefined {
  const { helix: idx, offset } = address, helix = design.helices.get(idx);
  if (!helix || offset < helix.minOffset || offset >= helix.maxOffset) return undefined;
  const found = domainAt(design, address);
  const parts: [string, string | number | undefined][] = [['helix', idx], ['offset', offset]];
  if (found) {
    const { strand, domain } = found;
    parts.push(
      ['strand DNA index', domain.deletions.includes(offset) ? 'deletion' : baseIdxAt(strand, domain, offset)],
      ['domain length', dnaLength(domain)], ['strand length', strandDnaLength(strand)], ['domain name', domain.name],
      ['domain label', domain.label], ['strand name', strand.name], ['strand label', strand.label],
    );
  }
  return parts.filter(([, value]) => value !== undefined).map(([name, value]) => `${name}: ${value}`).join(', ');
}

// ---- Tooltips

const lines = (...parts: (string | undefined)[]): string => parts.filter((part) => part !== undefined).join('\n');
const field = (name: string, value: string | number | undefined): string | undefined => value === undefined ? undefined : `    ${name}=${value}`;

export function strandTooltip(strand: Strand): string {
  const end = ({ helix, offset }: DomainEnd) => `(helix=${helix}, offset=${offset})`, vendor = strand.vendorFields;
  return lines(
    'Strand:', field('name', strand.name), field('length', strandDnaLength(strand)), strand.circular ? '    circular' : undefined,
    field("5' end", end(end5p(firstDomain(strand)))), field("3' end", end(end3p(lastDomain(strand)))), field('label', strand.label),
    ...vendor ? [
      '    vendor fields:', `      scale: ${vendor.scale}`, `      purification: ${vendor.purification}`,
      ...vendor.plate !== undefined ? [`      plate: ${vendor.plate}`, `      well: ${vendor.well ?? ''}`] : [],
    ] : [],
  );
}

const domainTooltip = (domain: Domain): string => lines(
  `${domain.forward ? 'forward' : 'reverse'} domain:`, field('length', dnaLength(domain)), field('helix', domain.helix),
  field('start', domain.start), field('end', domain.end), field('name', domain.name), field('label', domain.label),
);

const extensionTooltip = (extension: Extension, is5p: boolean): string => lines(
  `${is5p ? "5'" : "3'"} extension:`, field('num_bases', extension.numBases), field('name', extension.name), field('label', extension.label),
);

/** Of what is on top under the pointer. */
export function hitTooltip({ strand, parts, domain }: Hit): string | undefined {
  const top = parts[0]!, ss = strand.substrands;
  // the free end of an extension belongs to it
  const is5p = top.kind === 'extension5p' || (top.kind === 'strandEnd5p' && ss[0]?.type === 'extension');
  const is3p = top.kind === 'extension3p' || (top.kind === 'strandEnd3p' && ss.at(-1)?.type === 'extension');
  if (is5p || is3p) return lines(extensionTooltip((is5p ? ss[0] : ss.at(-1)) as Extension, is5p), strandTooltip(strand));
  if (top.kind === 'loopout') {
    const loopout = ss.find((substrand, i) => {
      const before = ss[i - 1];
      return substrand.type === 'loopout' && before?.type === 'domain' && end3p(before).offset === top.offset
        && before.helix === top.helix && before.forward === top.forward;
    });
    return loopout && `loopout: length ${dnaLength(loopout)}`;
  }
  return domain && lines(domainTooltip(domain), strandTooltip(strand));
}

/** Of a star where domain names don't match, if one is at this point. */
export function nameStarTooltip(scene: MainScene, [x, y]: Point): string | undefined {
  const star = domainNameStars(scene).find(({ middle, r }) => Math.hypot(x - middle[0], y - middle[1]) <= r);
  const nameOf = ({ name }: Domain) => name === undefined ? 'no name' : `“${name}”`;
  return star && `Domain name mismatch: ${nameOf(star.domain)} and ${nameOf(star.other)}\n\n${NAME_MISMATCHES}`;
}
export const NAME_MISMATCHES = 'Domain names match if they are the same except that one ends in *, and the domains have the same start and end on the '
  + 'helix they share. If they overlap only partially, they do not match.';

export function helixTooltip(design: Design, helix: Helix, settings: ViewSettings): string {
  const group = design.groups.get(helix.group)!, geometry = geometryOfGroup(design, group);
  const { x, y } = helixPosition(helix, group.grid, geometry), { gridPosition } = helix;
  const offset = settings.showSliceBar ? sliceBarOffset(design, helix.group, settings.sliceBarOffset) : undefined;
  const isOnHelix = offset !== undefined && offset >= helix.minOffset && offset < helix.maxOffset;
  const forward = isOnHelix ? rotationForward(design, helix, offset) : 0;
  return lines(
    `helix ${helix.idx}`,
    `position:  ${gridPosition && group.grid !== 'none' ? `${gridPosition.h}, ${gridPosition.v}` : `${x.toFixed(1)}, ${y.toFixed(1)}`}`,
    `roll:      ${helix.roll.toFixed(1)}`,
    ...isOnHelix ? [
      `backbone angles at current slice bar offset = ${offset}:`, `  forward: ${forward.toFixed(1)}`,
      `  reverse: ${((forward + geometry.minorGrooveAngle) % 360).toFixed(1)}`,
    ] : [],
  );
}
