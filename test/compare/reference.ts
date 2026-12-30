// Runs the compiled Dart code (see reference.dart) inside Node.
import { readFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';

export type ReferenceResult = { readonly ok: readonly string[]; readonly crash?: string } | { readonly error: string };

export type RunReference = (json: string, actions: readonly object[]) => ReferenceResult;

export function loadReference(path: string): RunReference {
  // the Dart code reads a few things about the browser when it starts
  const context: Record<string, unknown> = {
    console, setTimeout, clearTimeout, setInterval, clearInterval, queueMicrotask, URL,
    navigator: { userAgent: 'Chrome', appVersion: 'Chrome', vendor: 'Google Inc.', platform: 'Win32' },
    document: { currentScript: {} }, location: { href: 'http://localhost/' },
  };
  context.window = context.self = context;
  createContext(context);
  runInContext(readFileSync(path, 'utf8'), context, { filename: path });
  const run = context.scadnanoReference as (json: string, actions: string) => string;
  return (json, actions) => JSON.parse(run(json, JSON.stringify(actions))) as ReferenceResult;
}
