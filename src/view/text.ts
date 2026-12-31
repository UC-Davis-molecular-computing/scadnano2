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

type Anchor = 'start' | 'middle' | 'end';
/** What a text was drawn from, for writing it as a text again. */
export interface RecordedText {
  /** Where its glyphs start in the list of items. They end where those of the next text start. */
  readonly at: number;
  /** The character of each glyph, also those that the views show as '?'. */
  readonly letters: readonly string[];
  /** Unless it follows a curve: the text, and where its anchor is, on the baseline. With a `step`, the middle of each letter is that far from the one before. */
  readonly straight?: {
    readonly text: string; readonly x: number; readonly y: number; readonly angle: number; readonly style: TextStyle; readonly anchor: Anchor; readonly step?: number;
  };
}
/** The characters that get glyphs. */
const drawn = (str: string): string[] => [...str].filter((c) => c !== ' ');
const records = new WeakMap<number[], RecordedText[]>();
/** Also records the texts that are added to these items from now on. */
export function recordTexts(out: number[]): readonly RecordedText[] {
  const recorded: RecordedText[] = [];
  records.set(out, recorded);
  return recorded;
}

/**
 * One line of text through (x, y), along the direction `angle` (radians, clockwise). `anchor` is SVG's text-anchor, and
 * `dy` moves the text perpendicular to its direction (down when it reads left to right).
 */
export function text(out: number[], str: string, x: number, y: number, style: TextStyle,
  { angle = 0, anchor = 'middle', dy = 0 }: { angle?: number; anchor?: Anchor; dy?: number } = {}) {
  const s = printable(str), { font, size, baseline = 'alphabetic', letterSpacing = 0 } = style, metrics = atlas().metrics[font];
  const width = textWidth(metrics, s, letterSpacing) * size;
  let along = anchor === 'start' ? 0 : anchor === 'middle' ? -width / 2 : -width;
  const across = dy + metrics.baselines[baseline] * size, cos = Math.cos(angle), sin = Math.sin(angle), f = fontIndex(font);
  records.get(out)?.push({ at: out.length, letters: drawn(str), straight: { text: str, x: x - across * sin, y: y + across * cos, angle, style, anchor } });
  for (let i = 0; i < s.length; i++) {
    const code = s.charCodeAt(i), w = advance(metrics, code) * size, mid = along + w / 2;
    if (code !== 32) out.push(x + mid * cos - across * sin, y + mid * sin + across * cos, angle, size, code, f);
    along += w + letterSpacing * size;
  }
}

/** Letters in a line, each `step` after the one before, with the middle of the first at (x, y). */
export function spreadText(out: number[], letters: string, x: number, y: number, step: number, style: TextStyle, angle: number) {
  const s = printable(letters), { font, size, baseline = 'alphabetic' } = style, across = atlas().metrics[font].baselines[baseline] * size;
  const cos = Math.cos(angle), sin = Math.sin(angle), x0 = x - across * sin, y0 = y + across * cos, f = fontIndex(font);
  records.get(out)?.push({ at: out.length, letters: drawn(letters), straight: { text: letters, x: x0, y: y0, angle, style, anchor: 'middle', step } });
  for (let i = 0; i < s.length; i++) {
    const code = s.charCodeAt(i);
    if (code !== 32) out.push(x0 + i * step * cos, y0 + i * step * sin, angle, size, code, f);
  }
}

/**
 * Text along a path, centered on its middle, as <textPath startOffset="50%"> with text-anchor middle. Each letter is
 * turned to the path's direction under its middle, and letters whose middle is beyond the path are left out.
 */
export function textOnPath(out: number[], str: string, path: Polyline, style: TextStyle, dy = 0) {
  const s = printable(str), { font, size, baseline = 'alphabetic', letterSpacing = 0 } = style, metrics = atlas().metrics[font];
  const recorded = records.get(out), letters: string[] = [], characters = recorded && [...str];
  recorded?.push({ at: out.length, letters });
  let along = path.length / 2 - textWidth(metrics, s, letterSpacing) * size / 2;
  const across = dy + metrics.baselines[baseline] * size, f = fontIndex(font);
  for (let i = 0; i < s.length; i++) {
    const code = s.charCodeAt(i), w = advance(metrics, code) * size, mid = along + w / 2;
    if (code !== 32 && mid >= 0 && mid <= path.length) {
      const p = path.pointAt(mid);
      out.push(p.x - across * Math.sin(p.angle), p.y + across * Math.cos(p.angle), p.angle, size, code, f);
      if (characters) letters.push(characters[i]!);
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
