import { readdirSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { appReducer } from '../src/reducers/appReducer.ts';
import { INITIAL_STATE, type AppState } from '../src/state/appState.ts';
import { DEFAULT_GEOMETRY, type Design } from '../src/state/design.ts';
import { checkDesign } from '../src/state/checkDesign.ts';
import { dnaLength } from '../src/state/queries.ts';
import { readDesign } from '../src/state/readDesign.ts';
import { writeDesign } from '../src/state/writeDesign.ts';
import { createRandom, randomAction } from './compare/randomActions.ts';

const folder = new URL('designs/', import.meta.url);

/** Every base of the design, by its place on a helix or beside a domain, with its letter and modification. */
function basesByPlace(design: Design): Map<string, string> {
  const bases = new Map<string, string>();
  for (const strand of design.strands) {
    let idx = 0;
    const add = (place: string, letter: string | undefined): void => {
      if (bases.has(place)) throw new Error(`two bases at ${place}`);
      bases.set(place, `${letter ?? ''} ${strand.modificationsInt.get(idx)?.vendorCode ?? ''}`);
      idx++;
    };
    strand.substrands.forEach((ss, i) => {
      if (ss.dnaSequence !== undefined && ss.dnaSequence.length !== dnaLength(ss)) throw new Error('DNA has the wrong length');
      if (ss.type !== 'domain') {
        const beside = strand.substrands[i === 0 ? 1 : i - 1]!;
        if (beside.type !== 'domain') throw new Error('not beside a domain');
        const offset = (i === 0) === beside.forward ? beside.start : beside.end - 1;
        for (let n = 0; n < ss.numBases; n++) add(`${ss.type} ${i === 0 ? 5 : 3}' of ${beside.helix} ${beside.forward} ${offset}: ${n}`, ss.dnaSequence?.[n]);
        return;
      }
      let n = 0;
      for (let k = 0; k < ss.end - ss.start; k++) {
        const offset = ss.forward ? ss.start + k : ss.end - 1 - k;
        if (ss.deletions.includes(offset)) continue;
        const extra = ss.insertions.find((insertion) => insertion.offset === offset)?.length ?? 0;
        for (let j = 0; j <= extra; j++) add(`${ss.helix} ${ss.forward} ${offset}: ${j}`, ss.dnaSequence?.[n++]);
      }
    });
    for (const at of strand.modificationsInt.keys()) if (at >= idx) throw new Error('modification beyond the end of its strand');
  }
  return bases;
}

/** Joining a strand without DNA to one that has it gives the first one wildcards, so these count as the same. */
const normalize = (base: string | undefined): string | undefined => base?.replace(/^ /, '? ');

function expectSameBases(before: Design, after: Design): void {
  const [old, now] = [basesByPlace(before), basesByPlace(after)];
  const different = [...now].filter(([place, base]) => normalize(base) !== normalize(old.get(place)));
  expect(different).toEqual([]);
  expect(now.size).toBe(old.size);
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
        expectSameBases(state.design!, next.design!);
      }
      state = next;
    }
    const text = writeDesign(state.design!);
    expect(writeDesign(readDesign(text))).toBe(text);
  }
});

test('the default geometry is not written', () => {
  const design = readDesign('{"helices": [], "strands": [], "geometry": {"inter_helix_gap": 1}}');
  expect(design.geometry).toEqual(DEFAULT_GEOMETRY);
  expect(writeDesign(design)).not.toContain('geometry');
});
