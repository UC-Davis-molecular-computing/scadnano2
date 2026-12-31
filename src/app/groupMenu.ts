// The Group menu above the side view, about the helix group shown there. As in the Dart version, except that mistakes are
// explained in the dialogs, a new group is shown at once, and a group without a geometry of its own starts with the design's.

import { gridConflict } from '../reducers/helices.ts';
import type { Design, Geometry, Grid } from '../state/design.ts';
import type { MenuItem } from './contextMenu.svelte.ts';
import { ask, choice, decimal, integer, text } from './dialog.svelte.ts';
import { geometryFields, geometryProblem } from './editDialogs.ts';
import { app } from './store.svelte.ts';
import { settings } from '../view/settings.svelte.ts';

const GRIDS = ['square', 'honeycomb', 'hex', 'none'] as const satisfies readonly Grid[];

export function groupMenu(name: string): MenuItem[] {
  const design = app.state.design, group = design?.groups.get(name);
  if (!design || !group) return [];
  return [
    ...[...design.groups.keys()].map((other): MenuItem => ({
      label: other, title: `Show the helix group ${other} in the side view.`, current: other === name, run: () => { settings.shownGroup = other; },
    })),
    {
      label: 'Grid', separated: true, title: 'The grid on which the helices of this group lie.',
      items: GRIDS.map((grid) => ({ label: grid, current: grid === group.grid, run: () => setGrid(design, name, grid) })),
    },
    { label: 'adjust current group…', title: 'Change the name, position and angles of this group, and the order of its helices in the main view.', run: () => adjust(design, name) },
    { label: 'new group…', run: () => addGroup(design) },
    { label: 'remove current group', disabled: design.groups.size === 1, run: () => remove(design, name) },
    {
      label: 'adjust helix indices…', title: 'Change the indices of all helices of this group at once.', disabled: group.helicesViewOrder.length === 0,
      run: () => changeIndices(design, name),
    },
    {
      label: 'adjust current group geometry…', title: 'Change the geometric parameters of this group only. Those of the design are in the Edit menu.',
      run: () => adjustGeometry(design, name),
    },
  ];
}

function setGrid(design: Design, name: string, grid: Grid) {
  const conflict = gridConflict(design, name, grid);
  if (!conflict) return app.dispatch({ type: 'setGrid', group: name, grid });
  const [a, b] = conflict.helices, at = (idx: number) => {
    const { x, y, z } = design.helices.get(idx)!.position!;
    return `(${x}, ${y}, ${z})`;
  };
  return alert(`This design cannot be automatically converted to the ${grid} grid. Two helices, ${a} and ${b}, have positions that are both closest to grid position `
    + `(${conflict.gridPosition.h}, ${conflict.gridPosition.v}). They have positions ${at(a)} and ${at(b)}, respectively.`);
}

async function addGroup(design: Design) {
  const answer = await ask({
    title: 'create new helix group',
    fields: { name: text('name', ''), grid: choice('grid', GRIDS, 'square') },
    problem: (v) => nameProblem(design, v.name),
  });
  if (!answer) return;
  const name = answer.name.trim();
  app.dispatch({ type: 'addGroup', name, fields: { grid: answer.grid as Grid } });
  settings.shownGroup = name;
}

const nameProblem = (design: Design, typed: string, old?: string): string | undefined => {
  const name = typed.trim();
  return name === '' ? 'Type a name.' : name !== old && design.groups.has(name) ? `There already is a group with the name ${name}.` : undefined;
};

async function adjust(design: Design, name: string) {
  const group = design.groups.get(name)!, { x, y, z } = group.position;
  const answer = await ask({
    title: 'adjust current helix group', text: 'To change the grid, use the Grid menu in the Group menu.',
    fields: {
      name: text('name', name), x: decimal('x (nm)', x), y: decimal('y (nm)', y), z: decimal('z (nm)', z),
      pitch: decimal('pitch (degrees)', group.pitch), roll: decimal('roll (degrees)', group.roll), yaw: decimal('yaw (degrees)', group.yaw),
      order: text('helices view order (space separated)', group.helicesViewOrder.join(' '), { title: 'The order of the helices in the main view, from top to bottom.' }),
    },
    problem: (v) => nameProblem(design, v.name, name) ?? orderProblem(group.helicesViewOrder, v.order),
  });
  if (!answer) return;
  const newName = answer.name.trim(), { pitch, roll, yaw } = answer;
  app.dispatch({
    type: 'changeGroup', name,
    fields: { newName, position: { x: answer.x, y: answer.y, z: answer.z }, pitch, roll, yaw, helicesViewOrder: wordsOf(answer.order).map(Number) },
  });
  settings.shownGroup = newName;
}

const wordsOf = (typed: string): string[] => typed.split(/[\s,]+/).filter(Boolean);
/** Why this is not an order of all the helices, if it isn't. */
function orderProblem(helices: readonly number[], typed: string): string | undefined {
  const words = wordsOf(typed), wrong = words.find((word) => !/^-?\d+$/.test(word));
  if (wrong !== undefined) return `${wrong} is not an integer.`;
  const order = words.map(Number), other = order.find((idx) => !helices.includes(idx));
  if (other !== undefined) return `${other} is not the index of a helix of this group.`;
  const missing = helices.filter((idx) => !order.includes(idx)), twice = [...new Set(order.filter((idx, i) => order.indexOf(idx) !== i))];
  return [
    ...missing.length > 0 ? [`These helices are missing: ${missing.join(', ')}.`] : [], ...twice.length > 0 ? [`These helices are there more than once: ${twice.join(', ')}.`] : [],
  ].join(' ') || undefined;
}

function remove(design: Design, name: string) {
  if (design.groups.get(name)!.helicesViewOrder.length > 0 && !confirm(`Group "${name}" has helices in it. If you delete the group, the helices will be removed, `
    + `including any portions of strands on them.\n\nAre you sure you wish to remove group "${name}"?`)) return;
  app.dispatch({ type: 'removeGroup', name });
}

async function changeIndices(design: Design, name: string) {
  const { helicesViewOrder: helices } = design.groups.get(name)!;
  const answer = await ask({
    title: 'adjust helix indices', text: `Current view order: ${helices.join(' ')}`,
    fields: Object.fromEntries(helices.map((idx) => [`helix ${idx}`, integer(`helix ${idx}`, idx, { min: Math.min(0, idx) })])),
    problem: (v) => {
      const byNew = Map.groupBy(helices, (idx) => v[`helix ${idx}`]!);
      const twice = [...byNew].find(([, old]) => old.length > 1);
      if (twice) return `Each helix must have an index of its own, but helices ${twice[1].join(' and ')} would both have ${twice[0]}.`;
      const taken = [...byNew.keys()].find((idx) => design.helices.has(idx) && !helices.includes(idx));
      return taken === undefined ? undefined : `Another group already has a helix ${taken}.`;
    },
  });
  if (answer) app.dispatch({ type: 'changeHelixIdxs', replacements: helices.map((idx) => [idx, answer[`helix ${idx}`]!] as const) });
}

async function adjustGeometry(design: Design, name: string) {
  const old: Geometry = design.groups.get(name)!.geometry ?? design.geometry;
  const answer = await ask({ title: `adjust geometric parameters of group ${name}`, fields: geometryFields(old), problem: geometryProblem });
  if (answer) app.dispatch({ type: 'changeGroup', name, what: 'geometry', fields: { geometry: { ...old, ...answer } } });
}
