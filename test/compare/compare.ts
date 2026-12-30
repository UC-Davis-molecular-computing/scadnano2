// Compares the TypeScript port with the original Dart code: loads and saves every example design in both, then applies
// the same random edits in both. Usage, after building the reference as described in README.md in this folder:
//   node test/compare/compare.ts <reference.js> <folder of the Dart scadnano repository> [edits per design] [seed]
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { join, relative } from 'node:path';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import type { Action } from '../../src/actions.ts';
import { appReducer } from '../../src/reducers/appReducer.ts';
import { INITIAL_STATE, type AppState } from '../../src/state/appState.ts';
import { readCopiedStrands } from '../../src/state/copiedStrands.ts';
import { IllegalDesignError, type Design, type Strand } from '../../src/state/design.ts';
import { domainAt, domainWithStrandEnd, end3p, end5p, firstDomain, lastDomain, type DomainEnd } from '../../src/state/queries.ts';
import { readDesign } from '../../src/state/readDesign.ts';
import { writeDesign } from '../../src/state/writeDesign.ts';
import { firstDifference, ignoreIntendedDifferences } from './intendedDifferences.ts';
import { createRandom, randomAction, randomMove } from './randomActions.ts';
import { loadReference, type RunReference } from './reference.ts';

interface Task { readonly path: string; readonly name: string; readonly edits: number; readonly seed: number; readonly kind: Kind }

/**
 * Which edits are chosen: those that leave circular strands alone, all of them, or mostly moving and pasting, also to
 * places where the strands do not fit.
 */
const KINDS = ['no circles', 'all', 'moves'] as const;
type Kind = typeof KINDS[number];
interface Result {
  readonly name: string;
  readonly outcome: 'loaded' | 'refused by both' | 'failed';
  readonly sameText: boolean;
  readonly edits: readonly string[];
  readonly intended: readonly string[];
  readonly failures: readonly string[];
}

/** Whether going from one design to the other made a strand circular, or a circular strand linear or part of another. */
function changesCircle(before: Design, after: Design): boolean {
  const circles = (design: Design) => design.strands.filter((strand) => strand.circular);
  const [old, now] = [new Set(circles(before)), circles(after)];
  return old.size !== now.length || now.some((strand) => !old.has(strand));
}

/**
 * Whether the Dart version would join the wrong domain: it takes any domain across the nick, in either direction,
 * if its strand touches the clicked strand somewhere, even if that is in another place.
 */
function dartLigatesWrongDomain(design: Design, end: DomainEnd): boolean {
  const strand = domainAt(design, end)!.strand;
  const offset = end.offset + (end.forward === end.is5p ? -1 : 1);
  const touches = (a: Strand, b: Strand): boolean => {
    const [from, to] = [end3p(lastDomain(a)), end5p(firstDomain(b))];
    return from.helix === to.helix && from.forward === to.forward && to.offset - from.offset === (from.forward ? 1 : -1);
  };
  const right = domainWithStrandEnd(design, { ...end, offset, is5p: !end.is5p });
  return [true, false].some((forward) => {
    const across = domainAt(design, { helix: end.helix, offset, forward });
    return across && across.domain !== right?.domain && (touches(strand, across.strand) || touches(across.strand, strand));
  });
}

/**
 * Whether the Dart version would join unrelated parts of a circular strand: if deleting the helix cuts the circle into
 * several parts, it joins the last to the first even if a deleted domain was between them.
 */
function dartJoinsUnrelatedParts(design: Design, helix: number): boolean {
  return design.strands.some((strand) => {
    const onHelix = strand.substrands.filter((ss) => ss.type === 'domain' && ss.helix === helix);
    return strand.circular && onHelix.length > 1 &&
      (onHelix.includes(strand.substrands[0]!) || onHelix.includes(strand.substrands.at(-1)!));
  });
}

function compare(task: Task, reference: RunReference): Result {
  const { name } = task;
  const text = readFileSync(task.path, 'utf8');
  const result = { name, outcome: 'loaded' as Result['outcome'], sameText: false, edits: [] as string[], intended: [] as string[], failures: [] as string[] };
  const fail = (message: string): Result => ({ ...result, outcome: 'failed', failures: [message] });
  let design: Design;
  try {
    design = readDesign(text);
  } catch (error) {
    if (!(error instanceof IllegalDesignError)) return fail(`crashed: ${(error as Error).stack}`);
    if ('ok' in reference(text, [])) return fail(`only TypeScript refuses this file: ${error.message}`);
    return { ...result, outcome: 'refused by both' };
  }

  // choose edits with the TypeScript version, then apply the same ones in Dart
  let state: AppState = { ...INITIAL_STATE, design };
  const saved = [writeDesign(design)];
  const actions: Action[] = [];
  let firstCircleEdit = Infinity;
  let firstReversal = Infinity;
  const random = createRandom(task.seed);
  for (let i = 0; i < task.edits; i++) {
    const action = task.kind === 'moves' ? randomMove(state, random) : randomAction(state, random);
    if (!action) continue;
    const next = appReducer(state, action);
    if (next === state) {
      if (task.kind !== 'moves') continue; // Dart would still add this to the list of edits to undo
      result.edits.push('refused');
    }
    if (action.type === 'ligate' && dartLigatesWrongDomain(state.design!, action.end)) {
      result.intended.push('Dart ligates the wrong domains (these edits are skipped)');
      continue;
    }
    const lastTo = state.lastPaste?.to;
    if (action.type === 'pasteStrands' && !action.to && lastTo &&
      !readCopiedStrands(action.text)!.helicesViewOrder.includes(lastTo.helix)) {
      result.intended.push('Dart cannot paste again after pasting in another group (these edits are skipped)');
      continue;
    }
    if (action.type === 'removeHelix' && dartJoinsUnrelatedParts(state.design!, action.helix)) {
      result.intended.push('Dart joins unrelated parts of a circular strand when deleting a helix (these edits are skipped)');
      continue;
    }
    if (changesCircle(state.design!, next.design!)) {
      if (task.kind === 'no circles') continue;
      firstCircleEdit = Math.min(firstCircleEdit, saved.length);
    }
    if (action.type === 'moveStrands' || action.type === 'pasteStrands') {
      const from = action.type === 'moveStrands' ? action.from : readCopiedStrands(action.text)!.from;
      const to = action.to ?? next.lastPaste?.to;
      if (to && to.forward !== from.forward) firstReversal = Math.min(firstReversal, saved.length);
    }
    state = next;
    actions.push(action);
    saved.push(writeDesign(state.design!));
  }
  result.edits.push(...actions.map((action) => action.type));

  const theirs = reference(text, actions);
  if ('error' in theirs) return fail(`only Dart refuses this file: ${theirs.error}`);
  result.sameText = saved[0] === theirs.ok[0];
  for (const [i, ours] of saved.entries()) {
    const other = theirs.ok[i];
    if (other === undefined) return fail(`Dart crashed after edit ${i}, ${JSON.stringify(actions[i - 1])}: ${theirs.crash}`);
    if (ours === other) continue;
    const [a, b] = ignoreIntendedDifferences(JSON.parse(ours), JSON.parse(other), { circleEdit: i >= firstCircleEdit, reversal: i >= firstReversal },
      (what) => result.intended.push(what));
    const difference = firstDifference(a, b);
    if (difference) {
      return fail(`${i === 0 ? 'after loading' : `after edit ${i}, ${JSON.stringify(actions[i - 1])}`}\n  ${difference}`);
    }
  }
  if (writeDesign(readDesign(saved.at(-1)!)) !== saved.at(-1)) return fail('changes when saved and loaded again');
  return result;
}

function findDesigns(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : findDesigns(path);
    return /\.(sc|dna)$/.test(entry.name) ? [path] : [];
  });
}

async function main(): Promise<void> {
  const [referencePath, dartFolder, edits = '40', seed = '1'] = process.argv.slice(2);
  if (!referencePath || !dartFolder) throw new Error('Give the compiled reference and the folder of the Dart repository');
  const paths = ['example_designs', 'tutorial', 'test', 'web'].flatMap((folder) => findDesigns(join(dartFolder, folder)));
  // the largest first, so that no thread is left with a long task at the end
  const tasks = paths.sort((a, b) => statSync(b).size - statSync(a).size).flatMap((path, i) => KINDS.map((kind): Task =>
    ({ path, name: `${relative(dartFolder, path)}${` (${kind})`}`, edits: Number(edits), seed: Number(seed) * 1000 + i, kind })));

  const results: Result[] = [];
  const count = Math.min(8, Math.ceil(availableParallelism() / 2));
  await Promise.all(Array.from({ length: count }, () => new Promise<void>((resolve, reject) => {
    const worker = new Worker(new URL(import.meta.url), { workerData: referencePath });
    const next = (): void => {
      const task = tasks.shift();
      if (task) worker.postMessage(task);
      else void worker.terminate().then(() => resolve());
    };
    worker.on('message', (result: Result) => { results.push(result); next(); });
    worker.on('error', reject);
    next();
  })));

  const tally = (items: readonly string[]) => Object.fromEntries([...Map.groupBy(items, (x) => x)].map(([key, same]) => [key, same.length]));
  const loaded = results.filter((result) => result.outcome === 'loaded');
  const failures = results.flatMap(({ name, failures }) => failures.map((message) => `DIFFERENT ${name}\n  ${message}`));
  console.log(failures.join('\n'));
  console.log(`${paths.length} files, each compared with three kinds of edits:`, tally(results.map((r) => r.outcome)));
  console.log(`${loaded.filter((r) => r.sameText).length} of ${loaded.length} are saved as exactly the same text after loading`);
  console.log('random edits:', tally(results.flatMap((r) => r.edits)));
  console.log('intended differences:', tally(results.flatMap((r) => r.intended)));
  console.log(failures.length === 0 ? 'No unexpected differences' : `${failures.length} UNEXPECTED DIFFERENCES`);
  process.exitCode = failures.length === 0 ? 0 : 1;
}

if (isMainThread) {
  await main();
} else {
  console.warn = () => {};
  const reference = loadReference(workerData as string);
  parentPort!.on('message', (task: Task) => parentPort!.postMessage(compare(task, reference)));
}
