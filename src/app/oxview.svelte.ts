// The design in 3D in an embedded oxView (https://github.com/sulcgroup/oxdna-viewer), shown again after every edit. Edits
// made there are lost. Unlike in the Dart version,
// - oxView is loaded only when it is shown
// - whenever the side and main views are fitted to the design, so is oxView. Otherwise its camera stays where it is, as in
//   the Dart version.
// - several edits quickly after each other are sent once
// - clicking anywhere in scadnano takes the keyboard back from oxView
//   (https://github.com/UC-Davis-molecular-computing/scadnano/issues/979)
//
// oxView's only way to replace a design or select a base is running a script, as a file ending in .js. It uses its own global
// names, so this depends on its code. It ignores scripts that are Blobs rather than Files, without a message
// (https://github.com/UC-Davis-molecular-computing/scadnano/issues/1265).

import type { Design, Strand } from '../state/design.ts';
import { writeOxview } from '../state/exportOxdna.ts';
import { strandDnaLength } from '../state/queries.ts';

/** `frame` is oxView once it has loaded. */
export const oxview: { url: string; frame: HTMLIFrameElement | undefined } = $state({
  url: 'https://sulcgroup.github.io/oxdna-viewer/', frame: undefined,
});

function run(script: string): void {
  const files = [new File([script], 'scadnano.js', { type: 'text/plain' })];
  oxview.frame?.contentWindow?.postMessage({ message: 'iframe_drop', files, ext: ['js'] }, new URL(oxview.url).origin);
}

let count = 0;

/** Replaces the design in oxView. With `fit`, all of it is seen from the same side as in the main view, y down and z to the right. */
export function showInOxview(design: Design, fit: boolean): void {
  const text = writeOxview(design, design.strands);
  // oxView reads files in the background, so a short one could overtake a long one
  run(`if (!(window.scadnanoCount > ${++count})) {
  window.scadnanoCount = ${count};
  resetScene(false);
  view.inboxingMode.set('Monomer');
  view.centeringMode.set('Origin');
  parseOxViewString(${JSON.stringify(text)});
  ${fit ? FIT : ''}
}`);
}

/**
 * The camera is on the x-axis, as near to the origin as it can be with all bases in the picture. An empty design is seen
 * from oxView's own starting distance, 100, so that there is room to draw. oxView also has a camera without perspective, for
 * which the zoom counts and not the distance.
 */
const FIT = `{
    const flat = camera.isOrthographicCamera, aspect = flat ? Math.abs(camera.right / camera.top) : camera.aspect;
    const slope = Math.tan((flat ? 45 : camera.fov) / 2 * Math.PI / 180);
    let distance = systems.some(({ cmOffsets }) => cmOffsets.length > 0) ? 10 : 100, height = 0;
    for (const { cmOffsets: at } of systems) {
      for (let i = 0; i < at.length; i += 3) {
        const needed = 1.1 * Math.max(Math.abs(at[i + 1]), Math.abs(at[i + 2]) / aspect);
        height = Math.max(height, needed);
        distance = Math.max(distance, at[i] + needed / slope);
      }
    }
    if (flat && height > 0) {
      camera.zoom = Math.abs(camera.top) / height;
      camera.updateProjectionMatrix();
    }
    controls.target.set(0, 0, 0);
    camera.position.set(distance, 0, 0);
    camera.up.set(0, -1, 0);
    // for oxView's own key to reset the camera
    controls.position0.copy(camera.position);
    controls.up0.copy(camera.up);
    render();
  }`;

/** Selects the base of a strand with this index, from its 5' end, in oxView and moves the camera there. */
export function focusInOxview(design: Design, strand: Strand, baseIdx: number): void {
  const before = design.strands.slice(0, design.strands.indexOf(strand)).reduce((sum, other) => sum + strandDnaLength(other), 0);
  // the ids that `writeOxview` gives the bases
  run(`{
  const base = elements.get(${before + baseIdx});
  if (base) {
    api.findElement(base);
    api.selectElements([base]);
  }
}`);
}

/** Without this, keys would still go to oxView after clicking in the views, which keep the browser from moving the focus. */
export function takeKeyboardBack(): void {
  if (oxview.frame && document.activeElement === oxview.frame) oxview.frame.blur();
}
