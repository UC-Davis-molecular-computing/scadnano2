// SVG files, drawn by the browser: they must look as the views do, and hold texts as texts.

import { expect, test } from 'vitest';
import type { Drawing } from '../src/view/canvas.svelte.ts';
import type { Style } from '../src/view/gpu.ts';
import { writeSvg, type SvgOptions } from '../src/view/svg.ts';
import { spreadText, text, textOnPath } from '../src/view/text.ts';
import { Polyline } from '../src/geometry/curves.ts';

const STYLES = {
  lines: { kind: 'lines', width: 4, cap: 'round' }, faint: { kind: 'curves', width: 2, opacity: 0.5, color: [255, 0, 0] }, boxes: { kind: 'boxes' },
  triangles: { kind: 'triangles', color: [0, 0, 255] }, texts: { kind: 'glyphs', color: [0, 0, 0] }, outlined: { kind: 'glyphs', halo: true },
} as const satisfies Record<string, Style>;
type Layer = keyof typeof STYLES;

function svgOf(draw: (d: Drawing<Layer>) => void, options?: SvgOptions<Layer>): SVGSVGElement {
  const parsed = new DOMParser().parseFromString(writeSvg<Layer>(STYLES, draw, options)!.svg, 'image/svg+xml');
  expect(parsed.querySelector('parsererror')).toBeNull();
  return document.body.appendChild(document.importNode(parsed.documentElement as unknown as SVGSVGElement, true));
}
const parts = (svg: SVGSVGElement, selector: string) => [...svg.querySelectorAll(selector)].map((e) => e.outerHTML.replace(' xmlns="http://www.w3.org/2000/svg"', '').replace(/><\/\w+>$/, '/>'));

test('shapes, in the order of the layers', () => {
  const svg = svgOf((d) => {
    d.items('triangles').push(0, 0, 5, 0, 0, 5);
    d.add('boxes', [255, 165, 0], (out) => out.push(10, 10, 6, 6, 0, 3, 30, 10, 8, 4, Math.PI / 2, 1, 30, 30, 8, 4, 0, 0));
    d.add('lines', [1, 2, 255], (out) => out.push(0, 0, 100, 0.12345));
    // two that continue each other, and one apart
    d.items('faint').push(0, 0, 1, 1, 2, 1, 3, 0, 3, 0, 4, -1, 5, -1, 6, 0, 50, 50, 51, 51, 52, 51, 53, 50);
  }, { joined: ['faint'] });
  expect([...svg.children].map((g) => g.id)).toEqual(['lines', 'faint', 'boxes', 'triangles']);
  expect(parts(svg, 'line')).toEqual(['<line x1="0" y1="0" x2="100" y2="0.123" stroke="#0102ff"/>']);
  expect(parts(svg, 'path')).toEqual(['<path d="M0 0 C1 1 2 1 3 0 C4 -1 5 -1 6 0"/>', '<path d="M50 50 C51 51 52 51 53 50"/>']);
  expect(parts(svg, 'circle')).toEqual(['<circle cx="10" cy="10" r="3" fill="#ffa500"/>']);
  expect(parts(svg, 'rect')).toEqual([
    '<rect x="26" y="8" width="8" height="4" rx="1" transform="rotate(90 30 10)" fill="#ffa500"/>', '<rect x="26" y="28" width="8" height="4" fill="#ffa500"/>']);
  expect(parts(svg, 'polygon')).toEqual(['<polygon points="0 0 5 0 0 5"/>']);
  const faint = svg.querySelector('#faint')!;
  expect([faint.getAttribute('stroke'), faint.getAttribute('stroke-opacity'), faint.getAttribute('fill')]).toEqual(['#ff0000', '0.5', 'none']);
  // around all of it
  expect(svg.getAttribute('viewBox')).toBe('-7 -7 114 64');
});

test('nothing drawn gives no file, and layers can be left out', () => {
  expect(writeSvg<Layer>(STYLES, () => {})).toBeUndefined();
  expect(writeSvg<Layer>(STYLES, (d) => { d.items('triangles').push(0, 0, 5, 0, 0, 5); }, { without: ['triangles'] })).toBeUndefined();
});

test.for([false, true])('letters are where the views draw them (each letter a text of its own: %s)', (separateText) => {
  const glyphs: number[] = [];
  const svg = svgOf((d) => {
    const out = d.items('texts');
    text(out, 'A <b> & "c"', 50, 60, { font: 'sans', size: 16, baseline: 'central' }, { angle: 0.5, dy: 3 });
    text(out, 'end', 200, 60, { font: 'helvetica', size: 20 }, { anchor: 'end' });
    text(out, 'tight', 300, 60, { font: 'mono', size: 12, letterSpacing: -0.1 }, { anchor: 'start' });
    spreadText(out, ' AC  GT', 90, 100, 10, { font: 'mono', size: 12, baseline: 'ideographic' }, Math.PI);
    textOnPath(out, 'curve', new Polyline(Array.from({ length: 40 }, (_, i) => [100 + 40 * Math.sin(i / 13), 160 - 40 * Math.cos(i / 13)]).flat()), { font: 'sansBold', size: 12 });
    glyphs.push(...out);
  }, { separateText });
  const drawn: { letter: string; x: number; y: number }[] = [];
  for (const element of svg.querySelectorAll<SVGTextElement>('text')) {
    const turn = element.transform.baseVal.consolidate()?.matrix ?? svg.createSVGMatrix();
    [...element.textContent].forEach((letter, i) => {
      if (letter === ' ') return;
      const [from, to] = [element.getStartPositionOfChar(i).matrixTransform(turn), element.getEndPositionOfChar(i).matrixTransform(turn)];
      drawn.push({ letter, x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 });
    });
  }
  expect(drawn.map(({ letter }) => letter).join('')).toBe('A<b>&"c"endtightACGTcurve');
  drawn.forEach(({ x, y }, i) => {
    const [gx, gy] = glyphs.slice(6 * i, 6 * i + 2) as [number, number];
    // the browser counts the letter spacing, up to 1.2 here, as a part of the letter
    expect(Math.hypot(x - gx, y - gy), `letter ${i}`).toBeLessThan(0.7);
  });
  expect(svg.querySelectorAll('text')).toHaveLength(separateText ? 25 : 5);
});

test('all characters are kept, also those that the views don\'t have, and several spaces', () => {
  const draw = (d: Drawing<Layer>) => {
    text(d.items('texts'), 'α  5′ 😀', 0, 0, { font: 'sans', size: 16 });
    textOnPath(d.items('texts'), 'γ 😀x', new Polyline([0, 50, 100, 50]), { font: 'sans', size: 16 });
  };
  const [first, second] = svgOf(draw).querySelectorAll('text');
  expect([first!.textContent, first!.getNumberOfChars(), second!.textContent]).toEqual(['α  5′ 😀', 8, 'γ😀x']);
  expect([...svgOf(draw, { separateText: true }).querySelectorAll('text')].map((e) => e.textContent)).toEqual([...'α5′😀γ😀x']);
});

test.for([
  ['a descender', 'gypsy', 60, 0], ['turned text', 'gypsy', 40, Math.PI / 2], ['wide characters', '漢字漢字漢字漢字', 16, 0], ['wide letters', 'WgW', 80, 0.7],
] as const)('the picture is large enough for %s', async ([, str, size, angle]) => {
  const { svg, width, height } = writeSvg<Layer>(STYLES, (d) => text(d.items('texts'), str, 0, 0, { font: 'sans', size }, { angle }))!;
  const image = new Image();
  image.src = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  await image.decode();
  const context = Object.assign(document.createElement('canvas'), { width, height }).getContext('2d')!;
  context.drawImage(image, 0, 0);
  const ink = (x: number, y: number, w: number, h: number) => context.getImageData(x, y, w, h).data.some((v) => v > 0);
  expect(ink(0, 0, width, height)).toBe(true);
  expect([ink(0, 0, width, 2), ink(0, height - 2, width, 2), ink(0, 0, 2, height), ink(width - 2, 0, 2, height)]).toEqual([false, false, false, false]);
});

test('a turned box counts as turned', () => {
  expect(svgOf((d) => d.add('boxes', [0, 0, 0], (out) => out.push(0, 0, 9, 499, Math.PI / 2, 0))).getAttribute('viewBox')).toBe('-255 -10 510 20');
});

test('letters with an outline have it under them, but not if they are apart', () => {
  const draw = (d: Drawing<Layer>) => d.add('outlined', [255, 0, 0], (out) => text(out, 'x', 0, 0, { font: 'sans', size: 12 }));
  const svg = svgOf((d) => { draw(d); d.add('outlined', [0, 0, 0], (out) => text(out, 'y', 20, 0, { font: 'sans', size: 6 })); });
  expect([...svg.children].map((g) => g.id)).toEqual(['outlined-outlines', 'outlined']);
  // as wide as the size of each asks for
  expect([...svg.querySelectorAll('#outlined-outlines text')].map((e) => e.getAttribute('stroke-width'))).toEqual(['1.4', '0.7']);
  expect([...svgOf(draw, { separateText: true }).children].map((g) => g.id)).toEqual(['outlined']);
});
