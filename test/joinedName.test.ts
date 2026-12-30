import { expect, test } from 'vitest';
import { appReducer } from '../src/reducers/appReducer.ts';
import { INITIAL_STATE } from '../src/state/appState.ts';
import { createDesign, createHelices } from '../src/state/createDesign.ts';
import { drawStrand } from './drawStrand.ts';

interface Case {
  readonly names: readonly [string | undefined, string | undefined];
  readonly scaffolds: readonly [boolean, boolean];
  readonly clicked: 'first' | 'second';
  readonly expected: string;
}

const cases: readonly Case[] = [
  { names: ['ABC', 'XYZ'], scaffolds: [false, false], clicked: 'first', expected: 'ABC' },
  { names: ['ABC', 'XYZ'], scaffolds: [false, false], clicked: 'second', expected: 'XYZ' },
  { names: ['ABC', 'XYZ'], scaffolds: [true, true], clicked: 'first', expected: 'ABC' },
  { names: ['ABC', 'XYZ'], scaffolds: [true, true], clicked: 'second', expected: 'XYZ' },
  { names: ['ABC', 'XYZ'], scaffolds: [true, false], clicked: 'second', expected: 'ABC' },
  { names: ['ABC', undefined], scaffolds: [true, false], clicked: 'second', expected: 'ABC' },
  { names: ['ABC', undefined], scaffolds: [false, false], clicked: 'second', expected: 'ABC' },
];

/** The name of the strand made by joining the 3' end of a strand to the 5' end of a second one. */
function joinedName({ names, scaffolds, clicked }: Case, how: 'ligate' | 'crossover'): string | undefined {
  const drawings = [drawStrand(0, 0).to(8), how === 'ligate' ? drawStrand(0, 8).to(16) : drawStrand(0, 8).to(0)];
  const strands = drawings.map((drawing, i) => {
    if (names[i] !== undefined) drawing.name(names[i]);
    if (scaffolds[i]) drawing.scaffold();
    return drawing.build();
  });
  const design = createDesign({ helices: createHelices(1, 'square'), strands });
  const end3p = { helix: 0, offset: 7, forward: true, is5p: false };
  const end5p = how === 'ligate'
    ? { helix: 0, offset: 8, forward: true, is5p: true }
    : { helix: 0, offset: 7, forward: false, is5p: true };
  const [firstEnd, secondEnd] = clicked === 'first' ? [end3p, end5p] : [end5p, end3p];
  const state = appReducer({ ...INITIAL_STATE, design }, how === 'ligate'
    ? { type: 'ligate', end: firstEnd }
    : { type: 'joinStrandsByCrossover', firstEnd, secondEnd });
  expect(state.design!.strands).toHaveLength(1);
  return state.design!.strands[0]!.name;
}

test.for(cases)('names $names, scaffolds $scaffolds, $clicked strand clicked: the joined strand is named $expected', (c) => {
  expect(joinedName(c, 'ligate')).toBe(c.expected);
  expect(joinedName(c, 'crossover')).toBe(c.expected);
});
