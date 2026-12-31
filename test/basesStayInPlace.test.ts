import { readdirSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import type { Action } from '../src/actions.ts';
import { appReducer } from '../src/reducers/appReducer.ts';
import { INITIAL_STATE, type AppState } from '../src/state/appState.ts';
import { checkDesign } from '../src/state/checkDesign.ts';
import { createDesign, createHelices } from '../src/state/createDesign.ts';
import {
  DEFAULT_GEOMETRY, type Design, type Modification3Prime, type Modification5Prime, type ModificationInternal, type Strand,
} from '../src/state/design.ts';
import { findParts, type Part, type PartKind } from '../src/state/parts.ts';
import { dnaLength, end3p, end5p, firstDomain, lastDomain, type Address } from '../src/state/queries.ts';
import { readDesign } from '../src/state/readDesign.ts';
import { writeDesign } from '../src/state/writeDesign.ts';
import { createRandom, randomAction, randomPartsDeletion } from './compare/randomActions.ts';
import { drawStrand } from './drawStrand.ts';

const folder = new URL('designs/', import.meta.url);

interface Base { readonly place: string; readonly letter: string; readonly modification: string; readonly substrandIdx: number }

/** Every base of the strand from 5' to 3', by its place on a helix or beside a domain. */
function basesOf(strand: Strand): Base[] {
  const bases: Base[] = [];
  strand.substrands.forEach((ss, substrandIdx) => {
    if (ss.dnaSequence !== undefined && ss.dnaSequence.length !== dnaLength(ss)) throw new Error('DNA has the wrong length');
    let n = 0;
    const add = (place: string): void => {
      const modification = strand.modificationsInt.get(bases.length)?.vendorCode ?? '';
      bases.push({ place, letter: ss.dnaSequence?.[n++] ?? '', modification, substrandIdx });
    };
    if (ss.type !== 'domain') {
      const is5p = substrandIdx === 0;
      const beside = strand.substrands[is5p ? 1 : substrandIdx - 1]!;
      if (beside.type !== 'domain') throw new Error('not beside a domain');
      const at = placeOf(is5p ? end5p(beside) : end3p(beside));
      for (let i = 0; i < ss.numBases; i++) add(`${ss.type} ${is5p ? 5 : 3}' of ${at}: ${i}`);
      return;
    }
    for (let k = 0; k < ss.end - ss.start; k++) {
      const offset = ss.forward ? ss.start + k : ss.end - 1 - k;
      if (ss.deletions.includes(offset)) continue;
      const extra = ss.insertions.find((insertion) => insertion.offset === offset)?.length ?? 0;
      for (let j = 0; j <= extra; j++) add(`${placeOf({ ...ss, offset })}: ${ss.forward ? j : extra - j}`); // numbered from the left
    }
  });
  for (const at of strand.modificationsInt.keys()) if (at >= bases.length) throw new Error('modification beyond the end of its strand');
  return bases;
}

const placeOf = ({ helix, forward, offset }: Address): string => `${helix} ${forward} ${offset}`;

/** Every base of the design, by its place, with its letter and modification. */
function basesByPlace(design: Design): Map<string, string> {
  const bases = new Map<string, string>();
  for (const { place, letter, modification } of design.strands.flatMap(basesOf)) {
    if (bases.has(place)) throw new Error(`two bases at ${place}`);
    bases.set(place, `${letter} ${modification}`);
  }
  return bases;
}

/** The modifications at the ends of strands, by the end of the domain there. */
const endModifications = (design: Design): Map<string, string> => new Map(design.strands.flatMap((strand) => [
  ...(strand.modification5p ? [[`5' end ${placeOf(end5p(firstDomain(strand)))}`, strand.modification5p.vendorCode] as const] : []),
  ...(strand.modification3p ? [[`3' end ${placeOf(end3p(lastDomain(strand)))}`, strand.modification3p.vendorCode] as const] : []),
]));

const basesAndEnds = (design: Design): Map<string, string> => new Map([...basesByPlace(design), ...endModifications(design)]);

/** What `basesAndEnds` should be after deleting these parts. */
function expectedAfterDeleting(design: Design, parts: readonly Part[]): Map<string, string> {
  const expected = basesAndEnds(design);
  for (const [strand, found] of findParts(design, parts)) {
    const bases = basesOf(strand);
    const { substrands } = strand;
    for (const { part, substrandIdx } of found) {
      const at = placeOf(part);
      const substrand = substrands[substrandIdx]!;
      switch (part.kind) {
        case 'crossover': break;
        case 'modification5p': expected.delete(`5' end ${at}`); break;
        case 'modification3p': expected.delete(`3' end ${at}`); break;
        case 'modificationInt': {
          const { place, letter } = bases[part.baseIdx!]!;
          expected.set(place, `${letter} `);
          break;
        }
        case 'deletion': expected.set(`${at}: 0`, '? '); break;
        case 'insertion':
          for (const { place } of bases) if (place.startsWith(`${at}: `) && place !== `${at}: 0`) expected.delete(place);
          break;
        default: { // a whole substrand, and if it is a domain, also the loopouts and extensions next to it
          const isDomain = substrand.type === 'domain';
          const isGone = (i: number): boolean => i === substrandIdx ||
            (isDomain && Math.abs(i - substrandIdx) === 1 && substrands[i]!.type !== 'domain');
          for (const base of bases) if (isGone(base.substrandIdx)) expected.delete(base.place);
          if (isDomain) {
            expected.delete(`5' end ${placeOf(end5p(substrand))}`);
            expected.delete(`3' end ${placeOf(end3p(substrand))}`);
          }
        }
      }
    }
  }
  return expected;
}

/** Joining a strand without DNA to one that has it gives the first one wildcards, so these count as the same. */
const normalize = (base: string | undefined): string | undefined => base?.replace(/^ /, '? ');

function expectSameBases(old: ReadonlyMap<string, string>, now: ReadonlyMap<string, string>): void {
  const different = [...now].filter(([place, base]) => normalize(base) !== normalize(old.get(place)));
  expect(different).toEqual([]);
  expect([...old.keys()].filter((place) => !now.has(place))).toEqual([]);
}

const designs = readdirSync(folder).filter((name) => name.endsWith('.sc'));

test.for(designs)('cutting and joining strands leaves every base and modification in place: %s', (name) => {
  for (let seed = 0; seed < 15; seed++) {
    const random = createRandom(seed);
    let state: AppState = { ...INITIAL_STATE, design: readDesign(readFileSync(new URL(name, folder), 'utf8')) };
    for (let i = 0; i < 60; i++) {
      const action = randomAction(state, random);
      if (!action) continue;
      const next = appReducer(state, action);
      checkDesign(next.design!);
      if (action.type === 'nick' || action.type === 'ligate' || action.type === 'joinStrandsByCrossover') {
        expectSameBases(basesByPlace(state.design!), basesByPlace(next.design!));
      }
      state = next;
    }
    const text = writeDesign(state.design!);
    expect(writeDesign(readDesign(text))).toBe(text);
  }
});

/** The example designs have no extensions, and no modifications beside domains. */
function designWithExtensions(): Design {
  const mod = (location: string) => ({ location, displayText: 'M', vendorCode: `/${location}/`, connectorLength: 4, unknownFields: {} });
  const internal = mod('internal') as ModificationInternal;
  return createDesign({
    helices: createHelices(3, 'square'),
    strands: [
      drawStrand(0, 0).extension(3).modificationInt(internal).to(20).deletions(5, 9).cross(1).to(0).insertions({ offset: 6, length: 2 })
        .loopout(2, 4).modificationInt(internal).to(20).extension(2).modificationInt(internal)
        .modification5p(mod("5'") as Modification5Prime).modification3p(mod("3'") as Modification3Prime)
        .sequence('ACGGTCATTCGAGCTTAGCCATGCAAGTCTGACCGATTGACGTACCTGAGTCATGCAATGC').build(),
      drawStrand(0, 30).to(40).deletions(33).loopout(1, 3).modificationInt(internal).to(30).insertions({ offset: 35, length: 1 })
        .cross(2).to(40).modificationInt(internal, 2).modificationInt(internal, 20).circular().sequence('GATTACAGGCTTAACGTCCATGGAC').build(),
    ],
  });
}

test('deleting parts of strands leaves the other bases and modifications in place', () => {
  const start = [...designs.map((name) => readDesign(readFileSync(new URL(name, folder), 'utf8'))), designWithExtensions()];
  const deletedKinds = new Set<PartKind>();
  for (const design of start) {
    for (let seed = 0; seed < 100; seed++) {
      const random = createRandom(seed);
      let state: AppState = { ...INITIAL_STATE, design };
      for (let i = 0; i < 15; i++) {
        if (random(3) === 0) { // so that there are also strands that the example designs do not have
          const action = randomAction(state, random);
          if (action) state = appReducer(state, action);
          continue;
        }
        const deletion = randomPartsDeletion(state.design!, random);
        if (!deletion) continue;
        const { modes, parts } = deletion;
        const actions: Action[] = [{ type: 'addSelectModes', modes }, { type: 'select', parts, how: 'only' }, { type: 'deleteSelected' }];
        const next = actions.reduce(appReducer, state);
        checkDesign(next.design!);
        expectSameBases(expectedAfterDeleting(state.design!, parts), basesAndEnds(next.design!));
        for (const { kind } of parts) deletedKinds.add(kind);
        state = next;
      }
    }
  }
  expect([...deletedKinds].sort()).toEqual([
    'crossover', 'deletion', 'domain', 'domainEnd3p', 'domainEnd5p', 'extension3p', 'extension5p', 'insertion', 'loopout',
    'modification3p', 'modification5p', 'modificationInt', 'strandEnd3p', 'strandEnd5p',
  ]);
}, 20_000); // many designs, which can take a while when other tests run at the same time

test('the default geometry is not written', () => {
  const design = readDesign('{"helices": [], "strands": [], "geometry": {"inter_helix_gap": 1}}');
  expect(design.geometry).toEqual(DEFAULT_GEOMETRY);
  expect(writeDesign(design)).not.toContain('geometry');
});
