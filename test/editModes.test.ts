// Turning edit modes on and off: which modes go together, as in the Dart version's table.

import { describe, expect, test } from 'vitest';
import { DEFAULT_EDIT_MODES, EDIT_MODES, isSelecting, toggleEditMode, type EditMode } from '../src/state/editModes.ts';

const modes = (...on: EditMode[]): ReadonlySet<EditMode> => new Set(on);
const toggled = (from: ReadonlySet<EditMode>, mode: EditMode): EditMode[] => [...toggleEditMode(from, mode)].sort();

/** What each mode turns off when it is turned on (mouse-select.md §9). */
const TURNS_OFF: Readonly<Record<EditMode, readonly EditMode[]>> = {
  select: EDIT_MODES,
  ropeSelect: EDIT_MODES,
  pencil: ['select', 'ropeSelect', 'ligate', 'moveGroup'],
  nick: ['select', 'ropeSelect', 'ligate', 'insertion', 'deletion', 'moveGroup'],
  ligate: EDIT_MODES,
  insertion: ['select', 'ropeSelect', 'nick', 'ligate', 'deletion', 'moveGroup'],
  deletion: ['select', 'ropeSelect', 'nick', 'ligate', 'insertion', 'moveGroup'],
  moveGroup: EDIT_MODES,
};

describe('turning a mode on', () => {
  for (const mode of EDIT_MODES) {
    test(`${mode} turns off exactly the modes in the Dart table`, () => {
      for (const other of EDIT_MODES) {
        if (other === mode) continue;
        const after = toggleEditMode(modes(other), mode);
        expect(after.has(mode)).toBe(true);
        expect(after.has(other), `${other} after turning on ${mode}`).toBe(!TURNS_OFF[mode].includes(other));
      }
    });
  }

  test('pencil stays on with nick, insertion or deletion, but those three replace each other', () => {
    expect(toggled(modes('pencil'), 'nick')).toEqual(['nick', 'pencil']);
    expect(toggled(modes('pencil', 'nick'), 'insertion')).toEqual(['insertion', 'pencil']);
    expect(toggled(modes('pencil', 'insertion'), 'deletion')).toEqual(['deletion', 'pencil']);
    expect(toggled(modes('deletion'), 'pencil')).toEqual(['deletion', 'pencil']);
  });

  test('select, rope select, ligate and move group are always alone', () => {
    for (const mode of ['select', 'ropeSelect', 'ligate', 'moveGroup'] as const) {
      expect(toggled(modes('pencil', 'nick'), mode)).toEqual([mode]);
    }
  });
});

describe('turning a mode off', () => {
  test('pressing the only mode that is on leaves no mode on', () => {
    expect(toggleEditMode(DEFAULT_EDIT_MODES, 'select').size).toBe(0);
  });

  test('turning off one of two modes keeps the other', () => {
    expect(toggled(modes('pencil', 'nick'), 'pencil')).toEqual(['nick']);
  });
});

test('clicks select in the select and rope select modes only', () => {
  expect(isSelecting(modes('select'))).toBe(true);
  expect(isSelecting(modes('ropeSelect'))).toBe(true);
  expect(isSelecting(modes('pencil', 'nick'))).toBe(false);
  expect(isSelecting(modes())).toBe(false);
});
