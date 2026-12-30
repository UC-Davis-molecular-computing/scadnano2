// Text as glyph items (see gpu.ts), placed the way an SVG viewer places <text> and <textPath>.

import type { Polyline } from '../geometry/curves.ts';
import { advance, atlas, fontIndex, textWidth, type Baseline, type FontName } from './fonts.ts';

/** The characters that the atlas has; others become '?', which is how the shader draws them. */
const printable = (s: string): string => s.replace(/[^\x20-\x7e]/gu, '?');

export interface TextStyle {
  readonly font: FontName;
  /** World units. */
  readonly size: number;
  readonly baseline?: Baseline;
  /** As a part of the font size. */
  readonly letterSpacing?: number;
}

/**
 * One line of text through (x, y), along the direction `angle` (radians, clockwise). `anchor` is SVG's text-anchor, and
 * `dy` moves the text perpendicular to its direction (down when it reads left to right).
 */
export function text(out: number[], str: string, x: number, y: number, style: TextStyle,
  { angle = 0, anchor = 'middle', dy = 0 }: { angle?: number; anchor?: 'start' | 'middle' | 'end'; dy?: number } = {}) {
  const s = printable(str), { font, size, baseline = 'alphabetic', letterSpacing = 0 } = style, metrics = atlas().metrics[font];
  const width = textWidth(metrics, s, letterSpacing) * size;
  let along = anchor === 'start' ? 0 : anchor === 'middle' ? -width / 2 : -width;
  const across = dy + metrics.baselines[baseline] * size, cos = Math.cos(angle), sin = Math.sin(angle), f = fontIndex(font);
  for (let i = 0; i < s.length; i++) {
    const code = s.charCodeAt(i), w = advance(metrics, code) * size, mid = along + w / 2;
    if (code !== 32) out.push(x + mid * cos - across * sin, y + mid * sin + across * cos, angle, size, code, f);
    along += w + letterSpacing * size;
  }
}

/**
 * Text along a path, centered on its middle, as <textPath startOffset="50%"> with text-anchor middle. Each letter is
 * turned to the path's direction under its middle, and letters whose middle is beyond the path are left out.
 */
export function textOnPath(out: number[], str: string, path: Polyline, style: TextStyle, dy = 0) {
  const s = printable(str), { font, size, baseline = 'alphabetic', letterSpacing = 0 } = style, metrics = atlas().metrics[font];
  let along = path.length / 2 - textWidth(metrics, s, letterSpacing) * size / 2;
  const across = dy + metrics.baselines[baseline] * size, f = fontIndex(font);
  for (let i = 0; i < s.length; i++) {
    const code = s.charCodeAt(i), w = advance(metrics, code) * size, mid = along + w / 2;
    if (code !== 32 && mid >= 0 && mid <= path.length) {
      const p = path.pointAt(mid);
      out.push(p.x - across * Math.sin(p.angle), p.y + across * Math.cos(p.angle), p.angle, size, code, f);
    }
    along += w + letterSpacing * size;
  }
}

/** The box that `text` fills, from the top of the font to its bottom, as its middle, half sizes and direction. */
export function textBox(str: string, x: number, y: number, style: TextStyle,
  { angle = 0, anchor = 'middle', dy = 0 }: { angle?: number; anchor?: 'start' | 'middle' | 'end'; dy?: number } = {}) {
  const { font, size, baseline = 'alphabetic', letterSpacing = 0 } = style, metrics = atlas().metrics[font];
  const width = textWidth(metrics, printable(str), letterSpacing) * size;
  const along = anchor === 'start' ? width / 2 : anchor === 'middle' ? 0 : -width / 2;
  const ascent = metrics.baselines['text-before-edge'] * size, descent = -metrics.baselines.ideographic * size;
  // the alphabetic baseline is this far below the line through (x, y)
  const across = dy + metrics.baselines[baseline] * size + (descent - ascent) / 2;
  const cos = Math.cos(angle), sin = Math.sin(angle);
  return { x: x + along * cos - across * sin, y: y + along * sin + across * cos, halfWidth: width / 2, halfHeight: (ascent + descent) / 2, angle };
}
