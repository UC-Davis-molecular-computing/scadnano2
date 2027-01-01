import { describe, expect, test } from 'vitest';
import type { Action } from '../src/actions.ts';
import { appReducer } from '../src/reducers/appReducer.ts';
import { assignDnaOrProblem, complementName, dnaSequenceProblem, type DnaAssignment } from '../src/reducers/dna.ts';
import { INITIAL_STATE, type AppState } from '../src/state/appState.ts';
import { createDesign, createHelices } from '../src/state/createDesign.ts';
import type { Domain } from '../src/state/design.ts';
import { PREDEFINED_SEQUENCES, rotatedSequence } from '../src/state/predefinedSequences.ts';
import { strandDnaSequence, type Address } from '../src/state/queries.ts';
import { drawStrand } from './drawStrand.ts';

type Drawing = ReturnType<typeof drawStrand>;

const stateWith = (numHelices: number, ...drawings: Drawing[]): AppState => ({
  ...INITIAL_STATE,
  design: createDesign({ helices: createHelices(numHelices, 'square'), strands: drawings.map((drawing) => drawing.build()) }),
});

/** The first base of the first domain of strand `i`. */
function of(state: AppState, i: number): Address {
  const domain = state.design!.strands[i]!.substrands.find((ss): ss is Domain => ss.type === 'domain')!;
  return { helix: domain.helix, forward: domain.forward, offset: domain.start };
}

const assignment = (state: AppState, i: number, sequence: string, assignComplements = true, keepBoundSequences = true): DnaAssignment =>
  ({ strand: of(state, i), sequence, assignComplements, keepBoundSequences });
const assign = (state: AppState, i: number, sequence: string, assignComplements = true, keepBoundSequences = true): AppState =>
  appReducer(state, { type: 'assignDna', ...assignment(state, i, sequence, assignComplements, keepBoundSequences) });
const complements = (state: AppState, ...strands: number[]): AppState =>
  appReducer(state, { type: 'assignDnaComplementsFromBoundStrands', strands: strands.map((i) => of(state, i)) });
const removeDna = (state: AppState, alsoBound: boolean, ...strands: number[]): AppState =>
  appReducer(state, { type: 'removeDna', strands: strands.map((i) => of(state, i)), alsoBound });
const act = (state: AppState, action: Action): AppState => appReducer(state, action);

const sequences = (state: AppState): (string | undefined)[] => state.design!.strands.map(strandDnaSequence);
const PAIRS: Readonly<Record<string, string>> = { A: 'T', C: 'G', G: 'C', T: 'A', '?': '?' };
const reverseComplement = (bases: string): string => [...bases].reverse().map((base) => PAIRS[base]).join('');

const right = (helix = 0, start = 0, end = 16): Drawing => drawStrand(helix, start).to(end);
const left = (helix = 0, start = 0, end = 16): Drawing => drawStrand(helix, end).to(start);

describe('ported from assign_dna_unit_test.dart', () => {
  test('two bound strands, then assigning without complements', () => {
    const state = assign(stateWith(1, right(), left()), 0, 'AACGTACGATGCATCC');
    expect(sequences(state)).toEqual(['AACGTACGATGCATCC', 'GGATGCATCGTACGTT']);
    expect(sequences(assign(state, 1, 'ATCCAACAGCCCCTCG', false, false))).toEqual(['AACGTACGATGCATCC', 'ATCCAACAGCCCCTCG']);
  });

  test('hairpin', () => {
    const state = stateWith(1, drawStrand(0, 0).to(5).loopout(0, 5).to(0));
    expect(sequences(assign(state, 0, 'AAACCTGCAC'))).toEqual(['AAACCTGCACGGTTT']);
  });

  const withLoopout = (): AppState => stateWith(2, drawStrand(0, 0).to(5).loopout(1, 5).to(0), left(0, 0, 5), right(1, 0, 5));

  test('from a strand with a loopout', () => {
    expect(sequences(assign(withLoopout(), 0, 'AAACCTGCACATTCG'))).toEqual(['AAACCTGCACATTCG', 'GGTTT', 'CGAAT']);
  });

  test('to a strand with a loopout', () => {
    const state = assign(withLoopout(), 1, 'GGTTT');
    expect(sequences(state)).toEqual(['AAACC??????????', 'GGTTT', undefined]);
    expect(sequences(assign(state, 2, 'CGAAT'))).toEqual(['AAACC?????ATTCG', 'GGTTT', 'CGAAT']);
  });

  const multiOtherSingle = (): AppState => stateWith(2, drawStrand(0, 4).to(8).cross(1).to(0).cross(0).to(4), left(0, 0, 8));

  test('from a strand bound twice to one other strand', () => {
    expect(sequences(assign(multiOtherSingle(), 0, 'CTGTATGATTCGAAAC'))).toEqual(['CTGTATGATTCGAAAC', 'ACAGGTTT']);
  });

  test('to a strand bound twice to one other strand', () => {
    expect(sequences(assign(multiOtherSingle(), 1, 'ACAGGTTT'))).toEqual(['CTGT????????AAAC', 'ACAGGTTT']);
  });

  test('without complements, both strands keep what is assigned, in either order', () => {
    const state = stateWith(1, right(0, 0, 8), left(0, 0, 4));
    expect(sequences(assign(assign(state, 0, 'CAAAGTCG', false), 1, 'TTTG', false))).toEqual(['CAAAGTCG', 'TTTG']);
    const beyond = stateWith(1, right(0, 0, 8), left(0, 2, 6));
    expect(sequences(assign(assign(beyond, 1, 'ACTT', false), 0, 'CAAAGTCG', false))).toEqual(['CAAAGTCG', 'ACTT']);
  });

  test('two strands of equal length', () => {
    expect(sequences(assign(stateWith(1, right(0, 0, 5), left(0, 0, 5)), 1, 'AAAAC'))).toEqual(['GTTTT', 'AAAAC']);
  });

  test('a sequence with wildcards', () => {
    expect(sequences(assign(stateWith(1, right(0, 0, 5), left(0, 0, 5)), 1, 'AA??C'))[0]).toBe('G??TT');
  });

  test('one strand gets complements from two other strands', () => {
    const state = assign(stateWith(1, right(0, 0, 8), left(0, 0, 4), left(0, 4, 8)), 1, 'CAAA');
    expect(sequences(state)[0]).toBe('TTTG????');
    expect(sequences(assign(state, 2, 'AGGG'))[0]).toBe('TTTGCCCT');
  });

  describe('adapter assigned from scaffold and tiles', () => {
    type Change = (drawing: Drawing) => Drawing;
    const none: Change = (drawing) => drawing;
    const deletions = (...offsets: number[]) => (drawing: Drawing): Drawing => drawing.deletions(...offsets);
    const insertion8 = (drawing: Drawing): Drawing => drawing.insertions({ offset: 8, length: 1 });
    // changes to domains with offset 3, offsets 3 and 8, and offset 8
    test.for<[string, [Change, Change, Change], [string, string, string], string[]]>([
      ['plain', [none, none, none], ['AAAATG', 'TGCCGG', 'AATTTGGAAATG'],
        ['????CATT????????', '????CATTGGCA????', 'TTTCCATTGGCACAAA']],
      ['with deletions', [deletions(3), deletions(3, 8), deletions(8)], ['AAATG', 'TGCGG', 'AATTTGGAATG'],
        ['???CAT???????', '???CATGCA????', 'TTCCATGCACAAA']],
      ['with insertions', [none, insertion8, insertion8], ['AAAAATG', 'TGCCCGG', 'AATTTGGAAATG'],
        ['????CATTT?????????', '????CATTTGGGCA????', 'TTTCCATTTGGGCACAAA']],
    ])('%s', ([, [at3, at3and8, at8], [tile1, tile2, scaffold], expected]) => {
      let state = stateWith(2, at3(drawStrand(1, 0).to(6).cross(0).to(0)), at8(at3and8(drawStrand(0, 2).to(10)).cross(1).to(2)),
        at8(left(0, 6, 12)), at8(right(1, 6, 12)));
      state = assign(state, 2, tile1);
      expect(sequences(state)[1]).toBe(expected[0]);
      state = assign(state, 3, tile2);
      expect(sequences(state)[1]).toBe(expected[1]);
      state = assign(state, 0, scaffold);
      expect(sequences(state)[1]).toBe(expected[2]);
    });
  });

  test('a sequence shorter than the complementary strand', () => {
    expect(sequences(assign(stateWith(1, right(0, 0, 10), left(0, 0, 5)), 1, 'AAAAC'))[0]).toBe('GTTTT?????');
    expect(sequences(assign(stateWith(1, right(0, 0, 5), left(0, 0, 10)), 0, 'AAAAC'))[1]).toBe('?????GTTTT');
  });

  test('a domain that is not bound gets wildcards', () => {
    const sameHelix = stateWith(1, left(0, 0, 5), drawStrand(0, 0).to(10).to(7));
    expect(sequences(assign(sameHelix, 0, 'AAAAC'))[1]).toBe('GTTTT????????');
    const twoHelices = stateWith(2, left(0, 5, 10), drawStrand(0, 0).to(10).cross(1).to(7));
    expect(sequences(assign(twoHelices, 0, 'AAAAC'))[1]).toBe('?????GTTTT???');
  });

  test('one helix with one bottom strand and three top strands', () => {
    const state = stateWith(1, left(0, 0, 9), right(0, 0, 3), right(0, 3, 6), right(0, 6, 9));
    expect(sequences(assign(state, 0, 'AAACCCGGG'))).toEqual(['AAACCCGGG', 'CCC', 'GGG', 'TTT']);
  });

  test('two helices with several domains bound', () => {
    const state = stateWith(2, drawStrand(0, 0).to(12).cross(1).to(0),
      drawStrand(0, 3).to(0).cross(1).to(6).cross(0).to(3), drawStrand(1, 9).to(12).cross(0).to(6).cross(1).to(9));
    expect(sequences(assign(state, 0, 'ACC TAA GAA AAC ACT CAT GAA ATC'))).toEqual(
      ['ACCTAAGAAAACACTCATGAAATC', 'GGTGATTTCTTA', 'AGTGTTTTCATG']);
  });

  test('upper left edge staple of a 16 helix origami rectangle', () => {
    const state = stateWith(2, drawStrand(1, 16).to(0).cross(0).to(16), drawStrand(1, 0).to(16).cross(0).to(0));
    expect(sequences(assign(state, 0, 'AAGATGAGTGTTTTAGTGTATTCTTTTGCCTC'))[1]).toBe('CTAAAACACTCATCTTGAGGCAAAAGAATACA');
  });

  test('two helices with deletions', () => {
    const state = stateWith(2,
      drawStrand(1, 3).to(0).deletions(1).cross(0).to(6).deletions(1, 4).cross(1).to(3).deletions(4),
      drawStrand(1, 0).to(3).deletions(1).cross(0).to(0).deletions(1),
      drawStrand(0, 6).to(3).deletions(4).cross(1).to(6).deletions(4));
    expect(sequences(assign(state, 0, 'AACATCGT'))).toEqual(['AACATCGT', 'TTTG', 'GAAC']);
  });

  test('wildcards are filled in by later assignments', () => {
    const state = stateWith(1, right(0, 0, 3), right(0, 3, 6), right(0, 6, 9), left(0, 0, 9));
    const first = assign(state, 0, 'TTC');
    expect(sequences(first)[3]).toBe('??????GAA');
    const second = assign(first, 2, 'CCT');
    expect(sequences(second)[3]).toBe('AGG???GAA');
    expect(sequences(assign(second, 1, 'GGA'))[3]).toBe('AGGTCCGAA');
  });

  test('removing DNA also from bound strands (issue #109)', () => {
    const state = stateWith(1, right().sequence('AACGTACGATGCATCC'), left().sequence('GGATGCATCGTACGTT'));
    expect(sequences(removeDna(state, true, 1))).toEqual([undefined, undefined]);
  });

  describe('complements from bound strands', () => {
    test('without insertions or deletions', () => {
      const state = stateWith(1, right().sequence('AACGTACGATGCATCC'), left());
      expect(sequences(complements(state, 0, 1))).toEqual(['AACGTACGATGCATCC', 'GGATGCATCGTACGTT']);
    });

    test('insertions, one bound strand', () => {
      const ins = { offset: 8, length: 3 };
      const state = stateWith(1, right().insertions(ins).sequence('AACGTATCGCGATGCATCC'), left().insertions(ins));
      expect(sequences(complements(state, 1))).toEqual(['AACGTATCGCGATGCATCC', 'GGATGCATCGCGATACGTT']);
    });

    test('insertions, two bound strands', () => {
      const ins = { offset: 8, length: 3 };
      const state = stateWith(1, right().insertions(ins), left(0, 0, 5).sequence('ACGTT'),
        left(0, 5).insertions(ins).sequence('GGATGCATCGCGAT'));
      expect(sequences(complements(state, 0))).toEqual(['AACGTATCGCGATGCATCC', 'ACGTT', 'GGATGCATCGCGAT']);
    });

    test('deletions, one bound strand', () => {
      const state = stateWith(1, right().deletions(8).sequence('AACGTACGTGCATCC'), left().deletions(8));
      expect(sequences(complements(state, 1))).toEqual(['AACGTACGTGCATCC', 'GGATGCACGTACGTT']);
    });

    test('deletions, two bound strands', () => {
      const state = stateWith(1, right().deletions(8), left(0, 0, 5).sequence('ACGTT'), left(0, 5).deletions(8).sequence('TGCATCGGAT'));
      expect(sequences(complements(state, 0))).toEqual(['AACGTATCCGATGCA', 'ACGTT', 'TGCATCGGAT']);
    });
  });
});

describe('assigning DNA', () => {
  const SEQUENCE = 'AACGTCCGATGGATCAG'; // 17 bases: 16 offsets, an insertion of 2 and a deletion

  test('insertions and deletions on both bound strands, assigning to either one', () => {
    const both = (drawing: Drawing): Drawing => drawing.insertions({ offset: 4, length: 2 }).deletions(10);
    const state = stateWith(1, both(right()), both(left()));
    expect(sequences(assign(state, 0, SEQUENCE))).toEqual([SEQUENCE, reverseComplement(SEQUENCE)]);
    expect(sequences(assign(state, 1, SEQUENCE))).toEqual([reverseComplement(SEQUENCE), SEQUENCE]);
  });

  test('loopouts and extensions of a bound strand get wildcards', () => {
    const state = stateWith(2, drawStrand(0, 0).extension(2).to(8).loopout(1, 3).to(0).extension(2), left(0, 0, 8));
    expect(sequences(assign(state, 1, 'AAAACCCC'))[0]).toBe(`??GGGGTTTT${'?'.repeat(3 + 8 + 2)}`);
  });

  test.for([
    ['shorter', 'ACG', 'ACG?????????????'],
    ['longer', 'AACGTACGATGCATCCGGGG', 'AACGTACGATGCATCC'],
    ['lower case with spaces', ' aacg tacg\natgc atcc ', 'AACGTACGATGCATCC'],
  ])('a sequence %s than the strand is cut or filled at the 3\' end', ([, sequence, expected]) => {
    expect(sequences(assign(stateWith(1, right(), left()), 0, sequence!))).toEqual([expected, reverseComplement(expected!)]);
  });

  test('keeping bound sequences refuses to change a base, with a message, and changes nothing', () => {
    const state = stateWith(1, right(), left(0, 0, 8).sequence('TTTTTTTT'), left(0, 8).sequence('GTTTTTTT'));
    const problem = assignDnaOrProblem(state.design!, assignment(state, 0, 'A'.repeat(16)));
    expect(problem).toMatch(/change the DNA of a bound strand/);
    expect(assign(state, 0, 'A'.repeat(16))).toBe(state);
  });

  test('keeping bound sequences allows bases that are already complementary', () => {
    const state = stateWith(1, right(), left(0, 0, 8).sequence('TTTTTTTT'), left(0, 8).sequence('T???????'));
    expect(sequences(assign(state, 0, 'A'.repeat(16)))).toEqual(['A'.repeat(16), 'TTTTTTTT', 'TTTTTTTT']);
  });

  test('without keeping bound sequences, they are replaced', () => {
    const state = stateWith(1, right(), left(0, 0, 8).sequence('TTTTTTTT'), left(0, 8).sequence('GCGCGCGC'));
    expect(sequences(assign(state, 0, 'A'.repeat(16), true, false))).toEqual(['A'.repeat(16), 'TTTTTTTT', 'TTTTTTTT']);
  });

  test('a hairpin keeps the bases assigned to it, and gets complements only where it has wildcards', () => {
    // Dart replaces the bases of a strand bound to itself with the complement of its other parts
    const state = stateWith(1, drawStrand(0, 0).to(5).loopout(0, 5).to(0));
    expect(sequences(assign(state, 0, 'AAACCTGCACAAAAA'))).toEqual(['AAACCTGCACAAAAA']);
    expect(sequences(assign(state, 0, 'AAACCTGCACA'))).toEqual(['AAACCTGCACAGTTT']);
  });

  test('circular strands', () => {
    const state = stateWith(2, drawStrand(0, 0).to(8).cross(1).to(0).circular(), left(0, 0, 8), right(1, 0, 8));
    expect(sequences(assign(state, 0, 'AAAACCCCGGGGTTTT'))).toEqual(['AAAACCCCGGGGTTTT', 'GGGGTTTT', 'AAAACCCC']);
    expect(sequences(assign(state, 2, 'AAAACCCC'))).toEqual(['????????GGGGTTTT', undefined, 'AAAACCCC']);
  });

  test('several bound strands on several helices', () => {
    const state = stateWith(2, drawStrand(0, 0).to(8).cross(1).to(0), left(0, 0, 4), left(0, 4, 8), right(1, 0, 8));
    expect(sequences(assign(state, 0, 'ACGTACGTTTTTCCCC'))).toEqual(['ACGTACGTTTTTCCCC', 'ACGT', 'ACGT', 'GGGGAAAA']);
  });

  test('mismatched insertions or deletions are refused only where the strands are bound', () => {
    // Dart refuses if a bound strand has an unpaired insertion or deletion anywhere on its domains
    const insertion = { offset: 12, length: 1 };
    const partly = stateWith(1, right().insertions(insertion), left(0, 0, 8));
    expect(sequences(assign(partly, 1, 'AAAACCCC'))).toEqual(['GGGGTTTT?????????', 'AAAACCCC']);
    expect(sequences(assign(partly, 0, 'A'.repeat(17)))).toEqual(['A'.repeat(17), 'TTTTTTTT']);
    for (const other of [left(), left().deletions(12), left().insertions({ offset: 12, length: 2 })]) {
      const state = stateWith(1, right().insertions(insertion), other);
      for (const keepBoundSequences of [true, false]) {
        expect(assignDnaOrProblem(state.design!, assignment(state, 1, 'A'.repeat(16), true, keepBoundSequences)))
          .toMatch(/insertion or deletion on only one of two bound strands.*offset 12/);
        expect(assign(state, 0, 'A'.repeat(17), true, keepBoundSequences)).toBe(state);
      }
      // without complements, it is allowed
      expect(sequences(assign(state, 0, 'A'.repeat(17), false))[0]).toBe('A'.repeat(17));
    }
  });

  test('there is no strand there', () => {
    const state = stateWith(1, right(0, 0, 8));
    expect(assignDnaOrProblem(state.design!, { ...assignment(state, 0, 'ACGT'), strand: { helix: 0, forward: false, offset: 2 } }))
      .toMatch(/no strand/);
  });

  test('the same state when nothing changes', () => {
    const state = assign(stateWith(1, right(), left()), 0, 'AACGTACGATGCATCC');
    expect(assign(state, 0, 'aacg tacg atgc atcc')).toBe(state);
    expect(assign(state, 1, 'GGATGCATCGTACGTT')).toBe(state);
  });

  test('undo and redo', () => {
    const state = stateWith(1, right(), left());
    const assigned = assign(state, 0, 'AACGTACGATGCATCC');
    expect(assigned.undoRedo.undo).toEqual([{ description: 'assign DNA sequence', design: state.design }]);
    const undone = act(assigned, { type: 'undo', times: 1 });
    expect(undone.design).toBe(state.design);
    expect(act(undone, { type: 'redo', times: 1 }).design).toBe(assigned.design);
  });
});

describe('complements from bound strands', () => {
  test('several strands, on several helices', () => {
    const state = stateWith(2, right(0, 0, 8).sequence('AAAACCCC'), left(0, 0, 8), right(1, 0, 8).sequence('GGGGTTTT'), left(1, 0, 8));
    expect(sequences(complements(state, 1, 3))).toEqual(['AAAACCCC', 'GGGGTTTT', 'GGGGTTTT', 'AAAACCCC']);
  });

  test('a strand bound to several strands, some without DNA', () => {
    const state = stateWith(1, right(), left(0, 0, 4).sequence('ACGT'), left(0, 4, 8), left(0, 8, 12).sequence('TTTT'));
    expect(sequences(complements(state, 0))[0]).toBe('ACGT????AAAA????');
  });

  test('bases that are already there are replaced', () => {
    const state = stateWith(1, right(0, 0, 8).sequence('AAAACCCC'), left(0, 0, 8).sequence('ACGTACGT'));
    expect(sequences(complements(state, 1))[1]).toBe('GGGGTTTT');
  });

  test('mismatched insertions are refused', () => {
    const state = stateWith(1, right().insertions({ offset: 4, length: 1 }).sequence('A'.repeat(17)), left());
    expect(complements(state, 1)).toBe(state);
  });

  test('the same state when nothing changes', () => {
    const state = stateWith(2, right().sequence('AACGTACGATGCATCC'), left().sequence('GGATGCATCGTACGTT'), right(1), left(1));
    expect(complements(state, 0, 1, 2)).toBe(state);
  });
});

describe('removing DNA', () => {
  const state = stateWith(2, right().sequence('AACGTACGATGCATCC'), left().sequence('GGATGCATCGTACGTT'),
    right(1).sequence('A'.repeat(16)), left(1));

  test('only of the strands, or also of the bound strands', () => {
    expect(sequences(removeDna(state, false, 1))).toEqual(['AACGTACGATGCATCC', undefined, 'A'.repeat(16), undefined]);
    expect(sequences(removeDna(state, true, 0))).toEqual([undefined, undefined, 'A'.repeat(16), undefined]);
    expect(sequences(removeDna(state, false, 0, 2))).toEqual([undefined, 'GGATGCATCGTACGTT', undefined, undefined]);
  });

  test('of all strands', () => {
    const removed = act(state, { type: 'removeAllDna' });
    expect(sequences(removed)).toEqual([undefined, undefined, undefined, undefined]);
    expect(removed.undoRedo.undo).toEqual([{ description: 'remove DNA sequence', design: state.design }]);
  });

  test('the same state when nothing changes', () => {
    expect(removeDna(state, false, 3)).toBe(state);
    const none = stateWith(1, right(), left());
    expect(act(none, { type: 'removeAllDna' })).toBe(none);
  });
});

describe('domain names from bound strands', () => {
  const names = (state: AppState): (string | undefined)[] =>
    state.design!.strands.flatMap((strand) => strand.substrands.map((ss) => ss.name));

  test('complementName', () => {
    expect([complementName('a'), complementName('a*'), complementName('a**')]).toEqual(['a*', 'a', 'a*']);
  });

  test('only bound domains with the same start and end give names', () => {
    const state = stateWith(1, right(0, 0, 8).domainName('a'), right(0, 8, 16).domainName('b*'), left(0, 0, 8), left(0, 8, 12));
    const named = act(state, { type: 'assignDomainNameComplementsFromBoundStrands', strands: [of(state, 2), of(state, 3)] });
    expect(names(named)).toEqual(['a', 'b*', 'a*', undefined]);
    expect(act(named, { type: 'assignDomainNameComplementsFromBoundStrands', strands: [of(state, 2)] })).toBe(named);
  });
});

describe('dnaSequenceProblem', () => {
  test.for<[string, RegExp | undefined]>([
    ['ACGT acgt\nAC', undefined],
    ['', /empty/],
    [' \n ', /empty/],
    ['ACGU', /but it has U/],
    ['AC?T', /but it has \?/],
    ['AC?X', /but it has X/], // in a sequence that may have wildcards, only X is wrong
  ])('%j', ([sequence, problem]) => {
    if (problem) expect(dnaSequenceProblem(sequence)).toMatch(problem);
    else expect(dnaSequenceProblem(sequence)).toBeUndefined();
  });
});

describe('rotatedSequence', () => {
  const [m13] = PREDEFINED_SEQUENCES;
  const unrotated = m13!.bases.replace(/\s+/g, '');

  test('lengths, and only bases', () => {
    expect(PREDEFINED_SEQUENCES.map((sequence) => rotatedSequence(sequence).length)).toEqual([7249, 7560, 8064, 8634, 7559, 7557]);
    for (const sequence of PREDEFINED_SEQUENCES) expect(rotatedSequence(sequence)).toMatch(/^[ACGT]+$/);
  });

  test('the default rotation of M13 p7249 is 5587', () => {
    expect(rotatedSequence(m13!)).toBe(unrotated.slice(5587) + unrotated.slice(0, 5587));
    expect(rotatedSequence(m13!)).toMatch(/^TTCCCTTCCTTTCTCGCCAC/);
    expect(rotatedSequence(m13!, 0)).toBe(unrotated);
  });

  test('negative and large rotations', () => {
    expect(rotatedSequence(m13!, -1)).toBe(unrotated.slice(-1) + unrotated.slice(0, -1));
    expect(rotatedSequence(m13!, 7249 + 5)).toBe(rotatedSequence(m13!, 5));
    expect(rotatedSequence(m13!, -7249 * 3 - 5)).toBe(rotatedSequence(m13!, 7249 - 5));
  });
});

describe('found in review', () => {
  test('complements from bound strands keep the bases of a strand bound to itself', () => {
    const hairpin = (sequence: string): AppState => stateWith(1, drawStrand(0, 0).to(4).loopout(0, 3).to(0).sequence(sequence));
    expect(sequences(complements(hairpin('AAAAGGGCCCC'), 0))).toEqual(['AAAAGGGCCCC']);
    expect(sequences(complements(hairpin('AAAAGGG????'), 0))).toEqual(['AAAAGGGTTTT']);
  });

  test('of two selected strands bound to each other, the first in the design keeps its bases', () => {
    const state = stateWith(1, right(0, 0, 4).sequence('AAAA'), left(0, 0, 4).sequence('CCCC'));
    expect(sequences(complements(state, 0, 1))).toEqual(['AAAA', 'TTTT']);
    expect(sequences(complements(state, 1, 0))).toEqual(['AAAA', 'TTTT']);
  });

  test('of two selected strands bound to each other, each fills the wildcards of the other', () => {
    const wild = stateWith(1, right(0, 0, 4).sequence('A??C'), left(0, 0, 4).sequence('TG?A'));
    expect(sequences(complements(wild, 0, 1))).toEqual(['A?CC', 'GG?T']);
    const none = stateWith(1, right(0, 0, 4), left(0, 0, 4).sequence('CCAA'));
    expect(sequences(complements(none, 0, 1))).toEqual(['TTGG', 'CCAA']);
  });

  // from version 1's test/assign_dna_unit_test.dart; the second and third strand are given and expected from 5' to 3' too
  test.each([
    [['ACGTTGCA', 'TGCACCGT'], [0, 1], ['ACGTTGCA', 'TGCAACGT']],
    [['ACGT????', 'TGCA???C'], [1, 0], ['ACGTTGCA', 'TGCAACGT']],
    [['AAAAAAAACCCC', 'CCCCCCCC', 'ACGT'], [0, 1], ['AAAAAAAAACGT', 'TTTTTTTT', 'ACGT']],
    [['AAAAAAAACCCC', 'CCCCCCCC', 'ACGT'], [0], ['GGGGGGGGACGT', 'CCCCCCCC', 'ACGT']],
    [['AAAAAAAACCCC', 'CCCCCCCC', 'ACGT'], [1], ['AAAAAAAACCCC', 'TTTTTTTT', 'ACGT']],
    [['AAAAAAAACCCC', 'CCCCCCCC', 'ACGT'], [1, 2, 0], ['AAAAAAAACCCC', 'TTTTTTTT', 'GGGG']],
  ])('complements of %j with strands %j selected are as in version 1', (dna, selected, expected) => {
    const [first, second, third] = dna;
    const state = stateWith(1, right(0, 0, first!.length).sequence(first!), left(0, 0, 8).sequence(second!),
      ...(third ? [left(0, 8, 12).sequence(third)] : []));
    expect(sequences(complements(state, ...selected))).toEqual(expected);
  });

  test('a selected scaffold keeps its bases, and its selected staples become its complement', () => {
    const state = stateWith(1, right(0, 0, 8).sequence('AAAACCCC'), left(0, 0, 4).sequence('GGGG'), left(0, 4, 8));
    expect(sequences(complements(state, 0, 1, 2))).toEqual(['AAAACCCC', 'TTTT', 'GGGG']);
  });

  test('an insertion and a deletion at the same offset', () => {
    const both = (drawing: Drawing): Drawing => drawing.deletions(4).insertions({ offset: 4, length: 2 });
    const state = assign(stateWith(1, both(right(0, 0, 8)), both(left(0, 0, 8))), 0, 'ACGTTTTAC');
    expect(sequences(state)).toEqual(['ACGTTTTAC', reverseComplement('ACGTTTTAC')]);
  });

  test('letters other than A, C, G, T and ? are refused', () => {
    const state = stateWith(1, right(), left());
    expect(assign(state, 0, 'ACGU')).toBe(state);
    expect(assign(state, 0, '  ')).toBe(state);
    expect(typeof assignDnaOrProblem(state.design!, assignment(state, 0, 'ACGN'))).toBe('string');
  });
});
