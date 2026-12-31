// three.js geometry and materials for the items that the drawing code makes. One geometry holds many items of one kind,
// one instance per item. The shaders place each corner using gl_VertexID, so nothing else is stored per vertex.
//
// Numbers per item, in world units (y down, angles in radians, clockwise on screen):
//   lines      x1, y1, x2, y2                              width and caps come from the layer
//   curves     x, y of the 4 control points of a cubic Bézier curve, which the shader evaluates; width from the layer
//   boxes      center x, y, width, height, angle, corner radius   (a circle is a box with radius = width / 2)
//   triangles  x1, y1, x2, y2, x3, y3
//   glyphs     x, y of the glyph's middle on its alphabetic baseline, angle, font size, character code, font

import {
  BufferAttribute, ColorManagement, CustomBlending, DataTexture, DoubleSide, GLSL3, InstancedBufferAttribute, InstancedBufferGeometry,
  InstancedInterleavedBuffer, InterleavedBufferAttribute, LinearMipmapLinearFilter, LinearFilter, LinearSRGBColorSpace, MinEquation,
  NoToneMapping, type OrthographicCamera, RawShaderMaterial, RGBAFormat, UnsignedByteType, WebGLRenderer, type IUniform,
} from 'three';
import { ATLAS, DISTANCES, HALO, type Atlas } from './fonts.ts';

export type Kind = 'lines' | 'curves' | 'boxes' | 'triangles' | 'glyphs';
export const ITEM_SIZE: Record<Kind, number> = { lines: 4, curves: 8, boxes: 6, triangles: 6, glyphs: 6 };
/** Straight pieces per curve: smooth at the largest zoom, even for a loop of an insertion. */
const CURVE_STEPS = 48;
const STEPS: Record<Kind, number> = { lines: 1, curves: CURVE_STEPS, boxes: 1, triangles: 1, glyphs: 1 };

export type RGB = readonly [number, number, number];
/** How lines end, as SVG's stroke-linecap. */
export type Cap = 'butt' | 'round' | 'square';

/** Without `color`, every item has its own color. `width` is the thickness of lines and curves. */
export interface Style {
  readonly kind: Kind;
  readonly width?: number;
  /** Lines only: `width` is in CSS pixels, the same at every zoom. */
  readonly widthOnScreen?: boolean;
  readonly opacity?: number;
  readonly color?: RGB;
  readonly cap?: Cap;
  /** Text only: a thin white outline, as the Dart version's text-shadow. */
  readonly halo?: boolean;
  /**
   * Lines and curves only: blurred by a Gaussian of this standard deviation, as SVG's feGaussianBlur. It is drawn as the
   * darker of itself and what is under it, so that pieces that overlap don't add up.
   */
  readonly glow?: number;
}

/** Two triangles per step along a strip whose vertices are numbered (step * 2 + side). */
const stripIndex = (steps: number) => Uint16Array.from({ length: steps * 6 }, (_, i) => (i / 6 | 0) * 2 + [0, 1, 2, 2, 1, 3][i % 6]!);

/**
 * `colors` has r, g, b, a (0-255) for every item. Leave it out for a layer with one color.
 * Meshes need frustumCulled = false, because only the shaders know the positions. Call dispose() on a geometry you replace.
 */
export function buildGeometry(kind: Kind, items: Float32Array, colors?: Uint8Array): InstancedBufferGeometry {
  const g = new InstancedBufferGeometry(), size = ITEM_SIZE[kind];
  g.instanceCount = items.length / size;
  g.setIndex(new BufferAttribute(kind === 'triangles' ? Uint16Array.of(0, 1, 2) : stripIndex(STEPS[kind]), 1));
  const buffer = new InstancedInterleavedBuffer(items, size);
  for (let i = 0; i < size; i += 4) g.setAttribute('p' + i / 4, new InterleavedBufferAttribute(buffer, Math.min(4, size - i), i));
  if (colors) g.setAttribute('color', new InstancedBufferAttribute(colors, 4, true));
  return g;
}

const HEAD = /* glsl */`precision highp float;
uniform mat4 modelViewMatrix, projectionMatrix;
uniform float width, opacity, glow, pixel, cssPixel; // pixel = world units per screen pixel, cssPixel = per CSS pixel
#ifdef COLOR // one color for the whole layer
#define color COLOR
#else
in vec4 color;
#endif
out vec4 vColor;
void place(vec2 p) { gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 0, 1); }
`;

/** How far a glow reaches past the edge, in standard deviations. */
const GLOW_REACH = 3;

/** The color of a glow, at a distance from the middle of a line, or from its end. */
const GLOW = /* glsl */`
uniform float width, glow;
float erf(float x) { return sign(x) * sqrt(1.0 - exp(-1.2732 * x * x)); } // within 0.7%
vec4 glowing(vec4 c, float distance) {
  float s = 1.4142 * glow, h = width / 2.0;
  return vec4(mix(vec3(1), c.rgb, c.a * 0.5 * (erf((h - distance) / s) + erf((h + distance) / s))), 1);
}`;

// A quad around the line, one pixel larger on every side, and the distance to the line's edge in the fragment shader:
// smooth edges, and round, square or flat ends.
const LINES = HEAD + /* glsl */`
in vec4 p0;
out vec2 vLocal; // along the line from its start, and across it
flat out float vLength, vHalf;
void main() {
  vec2 d = p0.zw - p0.xy;
  float len = length(d);
  d = len > 0.0 ? d / len : vec2(1, 0);
#ifdef ON_SCREEN
  float wanted = width * cssPixel;
#else
  float wanted = width;
#endif
  // Lines thinner than a pixel are drawn one pixel wide but fainter.
  float w = max(wanted, pixel);
  vHalf = w / 2.0; vLength = len;
  vColor = vec4(color.rgb, opacity * wanted / w);
  float reach = vHalf + pixel + ${GLOW_REACH}.0 * glow;
  vec2 local = vec2((gl_VertexID >> 1) == 0 ? -reach : len + reach, (gl_VertexID & 1) == 0 ? -reach : reach);
  vLocal = local;
  place(p0.xy + d * local.x + vec2(-d.y, d.x) * local.y);
}`;
const LINES_FRAGMENT = /* glsl */`precision highp float;
${GLOW}
uniform float pixel;
in vec4 vColor; in vec2 vLocal; flat in float vLength, vHalf;
out vec4 result;
void main() {
  float beyond = max(-vLocal.x, vLocal.x - vLength); // past an end, if positive
#ifdef GLOW
  result = glowing(vColor, length(vec2(max(beyond, 0.0), vLocal.y)));
  return;
#endif
#if CAP == 1
  float distance = length(vec2(max(beyond, 0.0), vLocal.y)) - vHalf;
#elif CAP == 2
  float distance = max(beyond - vHalf, abs(vLocal.y) - vHalf);
#else
  float distance = max(beyond, abs(vLocal.y) - vHalf);
#endif
  float coverage = clamp(0.5 - distance / pixel, 0.0, 1.0);
  if (coverage <= 0.0) discard;
  result = vec4(vColor.rgb, vColor.a * coverage);
}`;

const CURVES = HEAD + /* glsl */`
in vec4 p0, p1; // start, first control point; second control point, end
out float vAcross;
vec2 at(float t) { float u = 1.0 - t; return u * u * u * p0.xy + 3.0 * u * u * t * p0.zw + 3.0 * u * t * t * p1.xy + t * t * t * p1.zw; }
void main() {
  float t = float(gl_VertexID >> 1) / ${CURVE_STEPS}.0, e = 0.5 / ${CURVE_STEPS}.0;
  // the direction from nearby points, which works even where a control point is on an end
  vec2 d = at(min(t + e, 1.0)) - at(max(t - e, 0.0));
  d = length(d) > 0.0 ? normalize(d) : vec2(1, 0);
  float w = max(width, pixel);
  vColor = vec4(color.rgb, opacity * width / w);
  vAcross = (w / 2.0 + ${GLOW_REACH}.0 * glow) * float((gl_VertexID & 1) * 2 - 1);
  place(at(t) + vec2(-d.y, d.x) * vAcross);
}`;
const CURVES_FRAGMENT = /* glsl */`precision highp float;
${GLOW}
in vec4 vColor; in float vAcross; out vec4 result;
void main() {
  result = vColor;
#ifdef GLOW
  result = glowing(vColor, abs(vAcross));
#endif
}`;

const BOXES = HEAD + /* glsl */`
in vec4 p0; in vec2 p1; // center, size; angle, corner radius
out vec2 vLocal;
flat out vec3 vBox; // half width, half height, corner radius
void main() {
  vec2 half_ = p0.zw / 2.0, c = vec2(gl_VertexID >> 1, gl_VertexID & 1) * 2.0 - 1.0;
  vec2 local = c * (half_ + pixel);
  vLocal = local; vBox = vec3(half_, p1.y);
  vColor = vec4(color.rgb, opacity);
  float s = sin(p1.x), r = cos(p1.x);
  place(p0.xy + vec2(local.x * r - local.y * s, local.x * s + local.y * r));
}`;
const BOXES_FRAGMENT = /* glsl */`precision highp float;
uniform float pixel;
in vec4 vColor; in vec2 vLocal; flat in vec3 vBox;
out vec4 result;
void main() {
  vec2 q = abs(vLocal) - vBox.xy + vBox.z;
  float distance = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - vBox.z;
  float coverage = clamp(0.5 - distance / pixel, 0.0, 1.0);
  if (coverage <= 0.0) discard;
  result = vec4(vColor.rgb, vColor.a * coverage);
}`;

const TRIANGLES = HEAD + /* glsl */`
in vec4 p0; in vec2 p1;
void main() {
  vColor = vec4(color.rgb, opacity);
  place(gl_VertexID == 0 ? p0.xy : gl_VertexID == 1 ? p0.zw : p1);
}`;

const GLYPHS = HEAD + /* glsl */`
in vec4 p0; in vec2 p1; // x, y, angle, size; code, font
out vec2 vUv;
flat out float vScale; // screen pixels per pixel of the texture
void main() {
  vec2 c = vec2(gl_VertexID >> 1, gl_VertexID & 1);
  vScale = p0.w / ${ATLAS.fontSize}.0 / pixel;
  int code = int(p1.x), cell = int(p1.y) * ${ATLAS.characters} + (code < 32 || code > 126 ? 63 : code) - 32; // '?' for others, as fonts.ts measures them
  vUv = (c + vec2(cell % ${ATLAS.columns}, cell / ${ATLAS.columns})) / vec2(${ATLAS.columns}, ${ATLAS.rows});
  vColor = vec4(color.rgb, opacity);
  // the glyph's baseline is at ${ATLAS.baseline} of the cell's height, and its middle in the middle of the cell
  vec2 local = (c - vec2(0.5, ${ATLAS.baseline})) * p0.w / ${ATLAS.fontSize}.0 * ${ATLAS.cell}.0;
  float s = sin(p0.z), r = cos(p0.z);
  place(p0.xy + vec2(local.x * r - local.y * s, local.x * s + local.y * r));
}`;
const GLYPHS_FRAGMENT = /* glsl */`precision highp float;
uniform sampler2D atlas;
in vec4 vColor; in vec2 vUv; flat in float vScale;
out vec4 result;
void main() {
  vec3 texel = texture(atlas, vUv, -0.5).rgb;
  // Letters larger than in the texture get their edges from the distances, so that they stay sharp. Up to twice the size
  // the two are mixed, so that zooming doesn't switch from one to the other at once.
  float inside = (texel.b - ${1 - DISTANCES.inside}) * ${DISTANCES.radius.toFixed(1)};
  vec2 sharp = clamp((inside + vec2(0, ${HALO * ATLAS.fontSize})) * vScale + 0.5, 0.0, 1.0);
  vec2 coverage = mix(texel.rg, sharp, clamp(vScale - 1.0, 0.0, 1.0));
#ifdef HALO // the outline, drawn in white in its own pass under all the letters, as CSS text-shadow is
  if (coverage.g <= 0.0) discard;
  result = vec4(1, 1, 1, vColor.a * coverage.g);
#else
  if (coverage.r <= 0.0) discard;
  result = vec4(vColor.rgb, vColor.a * coverage.r);
#endif
}`;

const SIMPLE_FRAGMENT = /* glsl */`precision highp float;
in vec4 vColor; out vec4 result;
void main() { result = vColor; }`;

const SHADERS: Record<Kind, [string, string]> = {
  lines: [LINES, LINES_FRAGMENT], curves: [CURVES, CURVES_FRAGMENT], boxes: [BOXES, BOXES_FRAGMENT],
  triangles: [TRIANGLES, SIMPLE_FRAGMENT], glyphs: [GLYPHS, GLYPHS_FRAGMENT],
};

function atlasTexture(atlas: Atlas): DataTexture {
  const t = new DataTexture(atlas.pixels, atlas.width, atlas.height, RGBAFormat, UnsignedByteType);
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

/**
 * One material for each given style, e.g. createMaterials(MAIN_LAYERS), and in `halos` one more for each style with a
 * halo, to draw just before it. Use one set per canvas. They share the uniforms `pixel` and `cssPixel`, which
 * aimCamera() sets.
 */
export function createMaterials<K extends string>(styles: Record<K, Style>, atlas: Atlas) {
  const pixel: IUniform<number> = { value: 1 }, cssPixel: IUniform<number> = { value: 1 }, texture = atlasTexture(atlas);
  const make = ({ kind, width = 1, opacity = 1, color, cap = 'butt', halo = false, widthOnScreen = false, glow = 0 }: Style) => new RawShaderMaterial({
    glslVersion: GLSL3, vertexShader: SHADERS[kind][0], fragmentShader: SHADERS[kind][1],
    defines: {
      ...(kind === 'lines' && { CAP: { butt: 0, round: 1, square: 2 }[cap] }),
      ...(widthOnScreen && { ON_SCREEN: 1 }),
      ...(halo && { HALO: 1 }),
      ...(glow > 0 && { GLOW: 1 }),
      ...(color && { COLOR: `vec4(${color.map((v) => (v / 255).toFixed(4)).join(', ')}, 1)` }),
    },
    uniforms: { pixel, cssPixel, width: { value: width }, opacity: { value: opacity }, glow: { value: glow }, atlas: { value: texture } },
    transparent: true, depthTest: false, depthWrite: false, side: DoubleSide, // y points down, which flips the winding
    ...(glow > 0 && { blending: CustomBlending, blendEquation: MinEquation }),
  });
  const entries = Object.entries<Style>(styles);
  const materials = Object.fromEntries(entries.map(([k, s]) => [k, make({ ...s, halo: false })])) as Record<K, RawShaderMaterial>;
  const halos = Object.fromEntries(entries.filter(([, s]) => s.halo).map(([k, s]) => [k, make(s)])) as Partial<Record<K, RawShaderMaterial>>;
  return {
    materials, halos, pixel, cssPixel,
    dispose() {
      texture.dispose();
      for (const m of [...Object.values<RawShaderMaterial>(materials), ...Object.values(halos) as RawShaderMaterial[]]) m.dispose();
    },
  };
}

export function createRenderer(canvas?: HTMLCanvasElement): WebGLRenderer {
  ColorManagement.enabled = false; // colors are plain sRGB bytes everywhere
  const r = new WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: true });
  r.outputColorSpace = LinearSRGBColorSpace;
  r.toneMapping = NoToneMapping;
  const makeWhite = () => r.setClearColor(0xffffff);
  makeWhite();
  // when the browser takes the WebGL context away and gives it back, three.js loads everything again, but forgets this
  r.domElement.addEventListener('webglcontextrestored', makeWhite);
  return r;
}

/** World point (x, y) is at the top left; zoom is CSS pixels per world unit. */
export interface View { readonly x: number; readonly y: number; readonly zoom: number }

/** Sizes are in CSS pixels. */
export function aimCamera(
  camera: OrthographicCamera, { pixel, cssPixel }: Record<'pixel' | 'cssPixel', IUniform<number>>, view: View, width: number, height: number, pixelRatio: number,
) {
  // top < bottom, so y points down
  Object.assign(camera, { left: view.x, right: view.x + width / view.zoom, top: view.y, bottom: view.y + height / view.zoom, near: -1, far: 1 });
  camera.updateProjectionMatrix();
  pixel.value = 1 / (view.zoom * pixelRatio);
  cssPixel.value = 1 / view.zoom;
}
