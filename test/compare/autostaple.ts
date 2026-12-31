// Compares the staples of autostaple with those of the Dart version, on the example designs and on random scaffolds.
// Colors and DNA are not compared, because the Dart version gives staples the wrong DNA, nor insertions, which it leaves out.
// The scaffolds have no ends where the Dart version is wrong (see src/reducers/autostaple.ts), so no differences are expected.
// Run: node test/compare/autostaple.ts <reference.js> [number of random scaffolds] [seed]
import { readFileSync } from 'node:fs';
import { appReducer } from '../../src/reducers/appReducer.ts';
import { INITIAL_STATE } from '../../src/state/appState.ts';
import { createDesign } from '../../src/state/createDesign.ts';
import type { Design, Strand, Substrand } from '../../src/state/design.ts';
import { domainsOf } from '../../src/state/queries.ts';
import { readDesign } from '../../src/state/readDesign.ts';
import { writeDesign } from '../../src/state/writeDesign.ts';
import { loadReference } from './reference.ts';

const run = loadReference(process.argv[2]!), count = Number(process.argv[3] ?? 500);
let seed = Number(process.argv[4] ?? 1);
const random = (n: number): number => {
  seed = (seed * 48271) % 2147483647;
  return seed % n;
};

/** Each staple as text, with circular ones turned to a fixed start. */
const staples = (design: Design): string[] => design.strands.filter(({ isScaffold }) => !isScaffold).map((strand) => {
  const domains = domainsOf(strand).map((d) => `${d.helix}${d.forward ? '>' : '<'}${d.start}-${d.end}${d.deletions.map((offset) => ` d${offset}`).join('')}`);
  const first = strand.circular ? domains.indexOf([...domains].sort()[0]!) : 0;
  return (strand.circular ? 'o ' : '') + [...domains.slice(first), ...domains.slice(0, first)].join(' ');
}).sort();

/** A scaffold going back and forth over some helices, with a seam, gaps, and turns at random offsets. */
function randomDesign(): Design {
  const grid = random(2) ? 'square' : 'honeycomb', count = 2 + random(5), length = 100 + random(100);
  // a path over neighboring positions; helices with even numbers are at positions with an even sum, as Dart expects
  const path = [{ h: 0, v: 0 }];
  for (let tries = 0; path.length < count && tries < 100; tries++) {
    const { h, v } = path.at(-1)!, even = (h + v) % 2 === 0, dv = grid === 'square' ? 2 * random(2) - 1 : even ? -1 : 1;
    const next = random(2) ? { h: h + 2 * random(2) - 1, v } : { h, v: v + dv };
    if (!path.some((p) => p.h === next.h && p.v === next.v)) path.push(next);
  }
  // Dart does not join staples, or crashes, where the scaffold ends just at the position of a crossover or one base
  // after it. It takes the left ends of the scaffold for crossovers, which matters 1, 2 and 4 offsets left of such a position.
  const spacing = grid === 'square' ? 8 : 7;
  const noCrossover = (offset: number): number => offset + Math.max(0, 2 - offset % spacing);
  const freeStart = (offset: number): number => {
    while ([0, 2, 3, 5].includes((spacing - offset % spacing) % spacing)) offset++;
    return offset;
  };
  const strands: Strand[] = [], fields = { circular: false, color: '#0066cc' as const, isScaffold: true, modificationsInt: new Map(), unknownFields: {} };
  const domain = (helix: number, start: number, end: number): Substrand => {
    const deletions = random(4) === 0 ? [start + 1 + random(end - start - 2)] : [];
    return { type: 'domain', helix, forward: helix % 2 === 0, start, end, deletions, insertions: [], unknownFields: {} };
  };
  // each pair of helices is joined at the right or the left, or at a seam
  for (let helix = 0; helix < path.length; helix += 2) {
    const start = freeStart(random(30)), end = noCrossover(length - 1 - random(30)), seam = noCrossover(start + 5 + random(end - start - 12));
    if (helix + 1 >= path.length) strands.push({ ...fields, substrands: [domain(helix, start, end)] });
    else if (random(2)) strands.push({ ...fields, substrands: [domain(helix, start, end), domain(helix + 1, freeStart(start + random(9)), end)] });
    else {
      const right = noCrossover(seam + (random(3) ? 0 : random(12) % (end - seam - 5)));
      strands.push({ ...fields, substrands: [domain(helix, start, seam), domain(helix + 1, start, seam)] });
      strands.push({ ...fields, substrands: [domain(helix + 1, right, end), domain(helix, right, end)] });
    }
  }
  return createDesign({ helices: path.map((gridPosition, idx) => ({ idx, gridPosition, maxOffset: length + 2 })), grid, strands });
}

const counts = { same: 0, different: 0, 'Dart crashes': 0 };
function compare(name: string, json: string): void {
  const theirs = run(json, [{ type: 'autostaple' }]);
  if ('error' in theirs) throw new Error(theirs.error);
  if (theirs.crash !== undefined) {
    if (counts['Dart crashes']++ < 5) console.log(`${name}: Dart crashes: ${theirs.crash}`);
    return;
  }
  const design = readDesign(json), ours = staples(appReducer({ ...INITIAL_STATE, design }, { type: 'autostaple' }).design!);
  const expected = staples(readDesign(theirs.ok.at(-1)!));
  if (ours.join('\n') === expected.join('\n')) { counts.same++; return; }
  if (counts.different++ < 5) {
    console.log(`${name} differs\n  scaffold`, design.strands.filter((s) => s.isScaffold).slice(0, 4).map((s) => domainsOf(s).slice(0, 4).map((d) => `${d.helix}${d.forward ? '>' : '<'}${d.start}-${d.end}`).join(' ')));
    console.log('  only here', ours.filter((staple) => !expected.includes(staple)).slice(0, 5), '\n  only in Dart', expected.filter((staple) => !ours.includes(staple)).slice(0, 5));
  }
}

for (const name of ['16_helix_origami_rectangle', '16_helix_origami_rectangle_no_twist', '6_helix_bundle_honeycomb', '6_helix_origami_rectangle', 'very_large_origami']) {
  compare(name, readFileSync(new URL(`../../public/examples/${name}.sc`, import.meta.url), 'utf8'));
}
for (let i = 0; i < count; i++) compare(`random scaffold ${i}`, writeDesign(randomDesign()));
console.log(counts);
