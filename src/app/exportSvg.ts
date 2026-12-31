// Pictures of the views and of the selected strands, as SVG files and on the clipboard. Unlike those of the Dart version,
// they don't show what is selected in pink, are as large as what they show, and leave out what is hidden.

import type { Design, Strand } from '../state/design.ts';
import { domainsBetween, domainsOf, strandsAt } from '../state/queries.ts';
import { placeHelices } from '../geometry/layout.ts';
import type { Drawing } from '../view/canvas.svelte.ts';
import {
  drawBasePairs, drawDna, drawDomainNameMismatches, drawHelices, drawLengths, drawMismatches, drawModifications, drawNames, drawSliceBar, drawStrands,
  drawUnpairedInsertionsDeletions, type MainScene,
} from '../view/drawMain.ts';
import { drawSide } from '../view/drawSide.ts';
import { settings } from '../view/settings.svelte.ts';
import { mainLayers, SIDE_LAYERS, type MainLayer } from '../view/style.ts';
import { writeSvg } from '../view/svg.ts';
import { selectedStrands } from './clipboard.svelte.ts';
import { download, nameWithExtension } from './files.svelte.ts';
import { app } from './store.svelte.ts';

const NOBODY: ReadonlySet<number> = new Set();

function drawParts(d: Drawing<MainLayer>, scene: MainScene, strands: readonly Strand[], isWhole: boolean) {
  const { design } = scene, domains = isWhole ? undefined : new Set(strands.flatMap(domainsOf));
  /** Whether a base pair is of these strands. */
  const isShown = (helix: number, offset: number): boolean => {
    const has = (forward: boolean) => domainsBetween(design, helix, forward, offset, offset + 1).some(({ domain }) => domains!.has(domain));
    return settings.exportBasePairsIfOtherStrandNotSelected ? has(true) || has(false) : has(true) && has(false);
  };
  drawMismatches(d, scene, domains);
  drawDomainNameMismatches(d, scene, domains);
  drawUnpairedInsertionsDeletions(d, scene, domains);
  drawBasePairs(d, scene, domains && isShown);
  drawStrands(d, scene, strands);
  drawModifications(d, scene, strands);
  drawNames(d, scene, strands);
  drawDna(d, scene, strands);
  drawLengths(d, scene, strands);
}

type Picture = 'side' | 'main' | 'selected';

function picture(design: Design, what: Picture, separateText: boolean) {
  if (what === 'side') return writeSvg(SIDE_LAYERS, (d) => drawSide(d, design, settings.shownGroup, NOBODY, settings), { separateText });
  const scene: MainScene = {
    design, places: placeHelices(design, settings.onlyDisplaySelectedHelices ? app.state.selectedHelices : undefined, settings.invertY), settings,
  };
  const without: MainLayer[] = [...settings.exportSvgEnds5p ? [] : ['ends5p'] as const, ...settings.exportSvgEnds3p ? [] : ['ends3p'] as const];
  return writeSvg<MainLayer>(mainLayers(settings), (d) => {
    if (what === 'main') {
      drawHelices(d, scene, NOBODY);
      drawSliceBar(d, scene, settings.shownGroup);
    }
    drawParts(d, scene, what === 'main' ? design.strands : [...strandsAt(design, selectedStrands())], what === 'main');
  }, { separateText, without, joined: ['insertions'] });
}

const NOTHING = 'Nothing is shown there, so there is nothing to export.';

export function exportSvg(what: Picture) {
  const { design } = app.state;
  if (!design) return;
  if (what === 'selected' && selectedStrands().length === 0) {
    alert('No strands are selected, so there is nothing to export.\nPlease select some strands before choosing this option.');
    return;
  }
  const result = picture(design, what, settings.exportSvgTextSeparately);
  if (result) download(result.svg, nameWithExtension('svg', `_${what}`));
  else alert(NOTHING);
}

/** Pixels for each unit of the design, unless the picture would be larger than browsers allow. */
const SCALE = 2;
const MAX_SIDE = 16_384, MAX_PIXELS = 2 ** 28;

async function toPng({ svg, width, height }: { svg: string; width: number; height: number }): Promise<Blob> {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const scale = Math.min(SCALE, MAX_SIDE / width, MAX_SIDE / height, Math.sqrt(MAX_PIXELS / (width * height)));
    const canvas = Object.assign(document.createElement('canvas'), { width: Math.floor(width * scale), height: Math.floor(height * scale) });
    canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
    return await new Promise((resolve, reject) => {
      canvas.toBlob((blob) => { if (blob) resolve(blob); else reject(new Error('the picture is too large')); }, 'image/png');
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Copies a picture of the selected strands, if there are any. */
export function copyImage() {
  const { design } = app.state;
  if (!design || selectedStrands().length === 0) return;
  const result = picture(design, 'selected', false);
  if (!result) { alert(NOTHING); return; }
  // given to the clipboard before it is ready, because browsers allow this only right after the click or key press
  navigator.clipboard.write([new ClipboardItem({ 'image/png': toPng(result) })])
    .catch((error: Error) => alert(`Could not copy the image: ${error.message}`));
}
