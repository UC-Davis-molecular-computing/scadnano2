// Letters for WebGL: every printable ASCII character of each font the Dart version uses, drawn once into a texture, and
// the measurements needed to lay out text as an SVG viewer would.

/** The fonts of the Dart version's CSS. */
export const FONTS = {
  sans: 'sans-serif',
  sansBold: 'bold sans-serif',
  mono: 'bold Consolas, "Lucida Console", "Courier New", monospace',
  helvetica: 'Helvetica, serif',
} as const;
export type FontName = keyof typeof FONTS;
const FONT_NAMES = Object.keys(FONTS) as FontName[];
export const fontIndex = (font: FontName): number => FONT_NAMES.indexOf(font);

/** The layout of the texture, which the shader needs too. */
export const ATLAS = {
  cell: 96, fontSize: 60, columns: 20, characters: 95,
  rows: Math.ceil(FONT_NAMES.length * 95 / 20),
  /** The baseline is this far down each cell, as a part of its height. */
  baseline: 0.7,
} as const;
/** Of the font size: the Dart version's outline is 0.7 pixels around 12-pixel letters. */
export const HALO = 0.7 / 12;

/** As SVG's dominant-baseline: which line of the text goes through the given point. */
export type Baseline = 'alphabetic' | 'middle' | 'central' | 'hanging' | 'ideographic' | 'text-before-edge';

/** Sizes as a part of the font size. */
export interface FontMetrics {
  /** Of each character from code 32 to 126. */
  readonly advances: readonly number[];
  /** How far below the given line the alphabetic baseline is. */
  readonly baselines: Readonly<Record<Baseline, number>>;
}

export interface Atlas {
  readonly width: number;
  readonly height: number;
  /** The letters' coverage in red and their outlines' in green. */
  readonly pixels: Uint8Array;
  readonly metrics: Readonly<Record<FontName, FontMetrics>>;
}

let made: Atlas | undefined;

/** Made once, the first time it is needed. Needs the DOM. */
export function atlas(): Atlas {
  if (made) return made;
  const { cell, fontSize, columns, rows, characters, baseline } = ATLAS;
  const width = cell * columns, height = cell * rows;
  const canvas = (): CanvasRenderingContext2D => {
    const c = Object.assign(document.createElement('canvas'), { width, height }).getContext('2d', { willReadFrequently: true })!;
    c.textAlign = 'center'; c.textBaseline = 'alphabetic';
    return c;
  };
  const fill = canvas(), halo = canvas();
  halo.lineWidth = 2 * HALO * fontSize; halo.lineJoin = 'round';
  const metrics = {} as Record<FontName, FontMetrics>;
  FONT_NAMES.forEach((name, f) => {
    const css = FONTS[name].replace(/^(bold )?/, `$1${fontSize}px `);
    fill.font = halo.font = css;
    const advances: number[] = [];
    for (let i = 0; i < characters; i++) {
      const ch = String.fromCharCode(32 + i), at = f * characters + i;
      const x = (at % columns + 0.5) * cell, y = (Math.floor(at / columns) + baseline) * cell;
      fill.fillText(ch, x, y);
      halo.strokeText(ch, x, y); halo.fillText(ch, x, y);
      advances.push(fill.measureText(ch).width / fontSize);
    }
    const m = fill.measureText('Hxg'), x = fill.measureText('x');
    const ascent = m.fontBoundingBoxAscent / fontSize, descent = m.fontBoundingBoxDescent / fontSize;
    // Browsers that don't measure the hanging baseline put it at 80% of the ascent, as Chrome does.
    const hanging = Math.abs(m.hangingBaseline - m.alphabeticBaseline) / fontSize || 0.8 * ascent;
    metrics[name] = {
      advances,
      baselines: {
        alphabetic: 0, hanging, ideographic: -descent, 'text-before-edge': ascent,
        central: (ascent - descent) / 2, middle: x.actualBoundingBoxAscent / fontSize / 2,
      },
    };
  });
  const a = fill.getImageData(0, 0, width, height).data, b = halo.getImageData(0, 0, width, height).data;
  const pixels = new Uint8Array(width * height * 4);
  for (let i = 0; i < pixels.length; i += 4) { pixels[i] = a[i + 3]!; pixels[i + 1] = b[i + 3]!; pixels[i + 3] = 255; }
  return made = { width, height, pixels, metrics };
}

/** Width of a text, as a part of the font size, with letter-spacing (also a part of the font size) after each letter. */
export function textWidth(metrics: FontMetrics, text: string, letterSpacing = 0): number {
  let w = 0;
  for (let i = 0; i < text.length; i++) w += advance(metrics, text.charCodeAt(i)) + letterSpacing;
  return w;
}
export const advance = (metrics: FontMetrics, code: number): number => metrics.advances[code - 32] ?? metrics.advances[31]!;
