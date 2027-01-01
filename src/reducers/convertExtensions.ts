// Turning extensions into domains on a new helix, where two of them can bind.

import { geometryOfGroup, NM_TO_SVG, placeHelices } from '../geometry/layout.ts';
import { ORIGIN, type Design, type Domain, type Extension, type Helix, type HelixGroup, type Position3D, type Strand } from '../state/design.ts';
import { createGroup } from '../state/createDesign.ts';
import { findParts, partKey, type Part } from '../state/parts.ts';
import { helixPosition, offset3p, offset5p } from '../state/queries.ts';

/**
 * Puts one or two extensions, given as parts, on a new helix in a new group: the first as a forward domain, the second
 * as a reverse domain, both starting at offset 0, so that they bind. The group is placed and turned so that the first
 * domain lies where the first extension was drawn. The domains keep the extensions' DNA, names, labels and colors.
 * Returns the same design unless one or two extensions are found.
 */
export function convertExtensionsToDomains(design: Design, parts: readonly Part[]): Design {
  const extensionParts = parts.filter((part) => part.kind === 'extension5p' || part.kind === 'extension3p');
  const byKey = new Map([...findParts(design, extensionParts)].flatMap(([strand, inStrand]) =>
    inStrand.map(({ part, substrandIdx }) => [partKey(part), { strand, substrandIdx }] as const)));
  // in the order given, without repeats
  const extensions = [...new Set(extensionParts.map(partKey))].flatMap((key) => byKey.get(key) ?? []);
  if (extensions.length < 1 || extensions.length > 2) return design;
  // these would make domains with no bases
  if (extensions.some(({ strand, substrandIdx }) => (strand.substrands[substrandIdx] as Extension).numBases < 1)) return design;

  const first = extensions[0]!;
  const extension = first.strand.substrands[first.substrandIdx] as Extension;
  const is5p = first.substrandIdx === 0;
  const adjacent = first.strand.substrands[is5p ? 1 : first.substrandIdx - 1] as Domain;
  const sourceGroup = design.groups.get(design.helices.get(adjacent.helix)!.group)!;

  const idx = Math.max(0, ...design.helices.keys()) + 1; // as in the Dart version
  let groupName = `group_${idx}`;
  for (let counter = 1; design.groups.has(groupName); counter++) groupName = `group_${idx}_${counter}`;

  const lengths = extensions.map(({ strand, substrandIdx }) => (strand.substrands[substrandIdx] as Extension).numBases);
  const helix: Helix = {
    idx, group: groupName, position: ORIGIN, roll: 0, minOffset: 0, maxOffset: Math.max(...lengths),
    majorTickStart: 0, majorTickPeriodicDistances: [], unknownFields: {},
  };
  const group = createGroup({
    helicesViewOrder: [idx], ...placeOfGroup(design, extension, is5p, adjacent, sourceGroup), geometry: sourceGroup.geometry,
  });

  const changed = new Map<Strand, Strand>();
  extensions.forEach(({ strand, substrandIdx }, i) => {
    const { name, label, color, dnaSequence, numBases } = strand.substrands[substrandIdx] as Extension;
    const domain: Domain = {
      type: 'domain', helix: idx, forward: i === 0, start: 0, end: numBases, deletions: [], insertions: [],
      name, label, color, dnaSequence, unknownFields: {},
    };
    const old = changed.get(strand) ?? strand;
    changed.set(strand, { ...old, substrands: old.substrands.map((ss, j) => j === substrandIdx ? domain : ss) });
  });
  return {
    ...design,
    groups: new Map([...design.groups, [groupName, group]]),
    helices: new Map([...design.helices, [idx, helix]]),
    strands: design.strands.map((strand) => changed.get(strand) ?? strand),
  };
}

/**
 * Puts the new group where the extension is drawn in the main view. The Dart version counts the smallest offset of the
 * helix twice, doesn't turn the place by the pitch of the group, and takes the y of the helix from its position, though
 * the main view stacks the helices.
 */
function placeOfGroup(
  design: Design, extension: Extension, is5p: boolean, adjacent: Domain, sourceGroup: HelixGroup,
): { position: Position3D; pitch: number } {
  const geometry = geometryOfGroup(design, sourceGroup);
  const rise = geometry.risePerBasePair;
  const place = placeHelices(design).get(adjacent.helix)!;
  const x0 = (is5p ? offset5p(adjacent) : offset3p(adjacent)) * place.sizes.base;
  // reverse domains are drawn on the lower half of the helix
  const [across, down] = place.placement.apply(x0, place.y + (adjacent.forward ? 0 : 2 * place.sizes.base));
  const attached = {
    // not seen in the main view
    x: helixPosition(design.helices.get(adjacent.helix)!, sourceGroup.grid, geometry).x + sourceGroup.position.x,
    y: down / NM_TO_SVG,
    z: across / NM_TO_SVG,
  };

  // the angle at which the extension is drawn, in the main view
  const radians = extension.displayAngle * Math.PI / 180;
  const x = is5p ? -Math.cos(radians) : Math.cos(radians);
  const y = -Math.sin(radians);
  const drawnAngle = Math.atan2(y, x) * 180 / Math.PI + sourceGroup.pitch;
  // a 5' extension points away from its strand's 3' end, and the angles of reverse domains are measured the other way
  const pitch = drawnAngle + (is5p ? 180 : 0) + (adjacent.forward ? 0 : 180);

  if (!is5p) return { position: attached, pitch };
  // the 3' end of the new domain goes where the extension was attached
  const length = extension.numBases * rise;
  const pitchRadians = pitch * Math.PI / 180;
  return { position: { x: attached.x, y: attached.y - length * Math.sin(pitchRadians), z: attached.z - length * Math.cos(pitchRadians) }, pitch };
}
