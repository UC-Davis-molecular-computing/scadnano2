// SVG files of what the views show, from the same items that they draw. Each layer is a group with the layer's name as its
// id, so that programs like Inkscape can hide or remove a layer as a whole. Nothing hidden is in the file.

import { Drawing, extentOf } from './canvas.svelte.ts';
import { atlas, FONTS, HALO, textWidth, type FontName } from './fonts.ts';
import { ITEM_SIZE, type Style } from './gpu.ts';
import { recordTexts, type RecordedText } from './text.ts';

/** Around the drawing. */
const MARGIN = 5;
const FONT_NAMES = Object.keys(FONTS) as FontName[];

const number = (x: number): string => String(Math.round(x * 1000) / 1000 + 0);
const numbers = (...all: number[]): string => all.map(number).join(' ');
const hex = (rgb: ArrayLike<number>, at = 0): string => '#' + [0, 1, 2].map((i) => rgb[at + i]!.toString(16).padStart(2, '0')).join('');
// characters that XML doesn't allow are left out
const escape = (s: string): string => s.replace(/[\0-\x08\x0b\x0c\x0e-\x1f]/g, '')
  .replace(/[&<>"]/g, (c) => `&${{ '&': 'amp', '<': 'lt', '>': 'gt', '"': 'quot' }[c]!};`);
const degrees = (radians: number): number => radians * 180 / Math.PI;
const rotated = (radians: number, x: number, y: number): string => number(degrees(radians)) === '0' ? '' : ` transform="rotate(${numbers(degrees(radians), x, y)})"`;

const isAscii = (s: string): boolean => /^[\x20-\x7e]*$/.test(s);
let measuring: CanvasRenderingContext2D | undefined;
/** The width of a text, also with letters that the views don't have. */
function widthOf(str: string, font: FontName, size: number, letterSpacing: number): number {
  if (isAscii(str)) return textWidth(atlas().metrics[font], str, letterSpacing) * size;
  measuring ??= document.createElement('canvas').getContext('2d')!;
  measuring.font = FONTS[font].replace(/^(bold )?/, `$1${size}px `);
  return measuring.measureText(str).width + str.length * letterSpacing * size;
}

interface Bounds { left: number; top: number; right: number; bottom: number }
/** Makes room for a text from `from` to `to` along its baseline, seen from a point on it. */
function growForText(b: Bounds, x: number, y: number, angle: number, from: number, to: number, font: FontName, size: number) {
  const { baselines } = atlas().metrics[font], cos = Math.cos(angle), sin = Math.sin(angle);
  for (const along of [from, to]) for (const across of [-baselines['text-before-edge'] * size, -baselines.ideographic * size]) {
    const px = x + along * cos - across * sin, py = y + along * sin + across * cos;
    b.left = Math.min(b.left, px); b.right = Math.max(b.right, px); b.top = Math.min(b.top, py); b.bottom = Math.max(b.bottom, py);
  }
}

function fontOf(font: FontName, size: number): string {
  const [, bold, family] = /^(bold )?(.*)$/.exec(FONTS[font])!;
  return ` font-family="${escape(family!)}" font-size="${number(size)}"${bold ? ' font-weight="bold"' : ''}`;
}

/**
 * The texts of a layer, or with `separate`, each letter as a text of its own. `attributes` gives more of them for an item
 * and its font size.
 */
function texts(
  items: readonly number[], recorded: readonly RecordedText[], attributes: (item: number, size: number) => string, separate: boolean, bounds: Bounds,
): string[] {
  const size = ITEM_SIZE.glyphs;
  return recorded.flatMap(({ at, letters: characters, straight }, k) => {
    const end = recorded[k + 1]?.at ?? items.length;
    if (end === at) return [];
    if (straight && !separate) {
      const { text, x, y, angle, style: { font, size: fontSize, letterSpacing = 0 }, anchor, step } = straight;
      const spacing = letterSpacing ? ` letter-spacing="${number(letterSpacing * fontSize)}"` : '';
      const width = widthOf(step === undefined ? text : 'A', font, fontSize, letterSpacing);
      const before = anchor === 'start' ? 0 : anchor === 'middle' ? width / 2 : width, last = step === undefined ? 0 : (text.length - 1) * step;
      growForText(bounds, x, y, angle, -before, last + width - before, font, fontSize);
      // The letters of DNA stand at their bases. Without the spaces, because SVG viewers leave out some of them.
      const xs = step === undefined ? [x] : [...text].flatMap((c, i) => c === ' ' ? [] : [x + i * step]);
      const content = step === undefined ? text : characters.join('');
      const space = / {2}|^ | $/.test(content) ? ' xml:space="preserve"' : '';
      return [`<text x="${numbers(...xs)}" y="${number(y)}"${rotated(angle, x, y)}${fontOf(font, fontSize)}${spacing} text-anchor="${anchor}"${space}`
        + `${attributes(at / size, fontSize)}>${escape(content)}</text>`];
    }
    const fontName = FONT_NAMES[items[at + 5]!]!, fontSize = items[at + 3]!, font = fontOf(fontName, fontSize);
    const letters: { x: number; y: number; angle: number; letter: string }[] = [];
    for (let i = at; i < end; i += size) {
      const [x, y, angle] = items.slice(i, i + 3) as [number, number, number], character = characters[(i - at) / size]!;
      // from the middle of the letter to its start
      const half = widthOf(character, fontName, fontSize, 0) / 2;
      growForText(bounds, x, y, angle, -half, half, fontName, fontSize);
      letters.push({ x: x - half * Math.cos(angle), y: y - half * Math.sin(angle), angle, letter: escape(character) });
    }
    if (separate) return letters.map(({ x, y, angle, letter }) => `<text x="${number(x)}" y="${number(y)}"${rotated(angle, x, y)}${font}${attributes(at / size, fontSize)}>${letter}</text>`);
    // along a curve
    const list = (of: (l: typeof letters[number]) => number) => numbers(...letters.map(of));
    return [`<text x="${list((l) => l.x)}" y="${list((l) => l.y)}" rotate="${list((l) => degrees(l.angle))}"${font}${attributes(at / size, fontSize)}>${letters.map((l) => l.letter).join('')}</text>`];
  });
}

/** The elements of one layer, other than texts. With `joins`, curves that continue each other are one path. */
function shapes({ kind }: Style, items: readonly number[], colorAt: (item: number) => string, joins: boolean): string[] {
  const size = ITEM_SIZE[kind], result: string[] = [];
  let path = '', pathColor = '', end: string | undefined;
  const endPath = () => { if (path) result.push(`<path d="${path}"${pathColor}/>`); path = ''; };
  for (let i = 0; i < items.length; i += size) {
    const [a, b, c, d, e, f] = items.slice(i, i + 6) as [number, number, number, number, number, number], color = colorAt(i / size);
    if (kind === 'lines') result.push(`<line x1="${number(a)}" y1="${number(b)}" x2="${number(c)}" y2="${number(d)}"${color}/>`);
    else if (kind === 'triangles') result.push(`<polygon points="${numbers(a, b, c, d, e, f)}"${color}/>`);
    else if (kind === 'curves') {
      if (!joins || numbers(a, b) !== end || color !== pathColor) {
        endPath();
        path = `M${numbers(a, b)}`;
        pathColor = color;
      }
      const to = items.slice(i + 6, i + 8);
      path += ` C${numbers(c, d, e, f, ...to)}`;
      end = numbers(...to);
    } else if (c === d && f >= c / 2) result.push(`<circle cx="${number(a)}" cy="${number(b)}" r="${number(c / 2)}"${color}/>`);
    else {
      result.push(`<rect x="${number(a - c / 2)}" y="${number(b - d / 2)}" width="${number(c)}" height="${number(d)}"${f ? ` rx="${number(f)}"` : ''}`
        + `${rotated(e, a, b)}${color}/>`);
    }
  }
  endPath();
  return result;
}

export interface SvgOptions<Layer> {
  /** Every letter is a text of its own, which PowerPoint shows better. */
  readonly separateText?: boolean;
  readonly without?: readonly Layer[];
  /** Where curves that continue each other are one path, as the two halves of a loop. Others only happen to meet. */
  readonly joined?: readonly Layer[];
}

/** An SVG file of what `draw` draws, just large enough for it, and its size. Undefined if nothing is drawn. */
export function writeSvg<Layer extends string>(
  styles: Record<Layer, Style>, draw: (d: Drawing<Layer>) => void, { separateText = false, without = [], joined = [] }: SvgOptions<Layer> = {},
): { svg: string; width: number; height: number } | undefined {
  const drawing = new Drawing(styles), names = Object.keys(styles) as Layer[];
  const recorded = new Map(names.filter((name) => styles[name].kind === 'glyphs').map((name) => [name, recordTexts(drawing.items(name))]));
  draw(drawing);
  const bounds: Bounds = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
  const groups = names.flatMap((name) => {
    const layer = drawing.layers.get(name), style = styles[name];
    if (!layer?.items.length || without.includes(name)) return [];
    const { items, colors } = layer, { kind, color, width = 1, opacity = 1, cap = 'butt', halo } = style;
    if (kind !== 'glyphs') {
      const { fit } = extentOf(style, new Float32Array(items));
      bounds.left = Math.min(bounds.left, fit.left); bounds.right = Math.max(bounds.right, fit.right);
      bounds.top = Math.min(bounds.top, fit.top); bounds.bottom = Math.max(bounds.bottom, fit.bottom);
    }
    const paint = kind === 'lines' || kind === 'curves' ? 'stroke' : 'fill';
    const colorAt = color ? () => '' : (item: number) => ` ${paint}="${hex(colors, item * 4)}"`;
    const elements = (attributes: (item: number, size: number) => string) => kind === 'glyphs'
      ? texts(items, recorded.get(name)!, attributes, separateText, bounds) : shapes(style, items, colorAt, joined.includes(name));
    const group = (id: string, attributes: string, content: string[]) => `<g id="${id}"${attributes}>\n${content.join('\n')}\n</g>`;
    const stroke = paint === 'fill' ? '' : ` fill="none" stroke-width="${number(width)}"${cap === 'butt' ? '' : ` stroke-linecap="${cap}"`}`;
    const shared = (color ? ` ${paint}="${hex(color)}"` : '') + stroke + (opacity === 1 ? '' : ` ${paint}-opacity="${number(opacity)}"`);
    return [
      // PowerPoint would draw these outlines over the letters
      ...halo && !separateText ? [group(`${name}-outlines`, ` fill="#ffffff" stroke="#ffffff" stroke-linejoin="round"`,
        elements((_, size) => ` stroke-width="${number(2 * HALO * size)}"`))] : [],
      group(name, shared, elements(colorAt)),
    ];
  });
  if (groups.length === 0) return undefined;
  const left = Math.floor(bounds.left - MARGIN), top = Math.floor(bounds.top - MARGIN);
  const w = Math.ceil(bounds.right + MARGIN) - left, h = Math.ceil(bounds.bottom + MARGIN) - top;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${left} ${top} ${w} ${h}">\n${groups.join('\n')}\n</svg>\n`;
  return { svg, width: w, height: h };
}
