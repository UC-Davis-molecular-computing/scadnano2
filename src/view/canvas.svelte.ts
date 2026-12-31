// A WebGL canvas whose drawings follow the reactive state they read, with panning and zooming.

import { Mesh, OrthographicCamera, Scene } from 'three';
import type { Point } from '../geometry/layout.ts';
import { settings } from './settings.svelte.ts';
import { atlas } from './fonts.ts';
import { aimCamera, buildGeometry, createMaterials, createRenderer, ITEM_SIZE, type Kind, type RGB, type Style, type View } from './gpu.ts';
import { reportDrawingError } from './reportDrawingError.ts';

/** Text with a font size of fewer pixels is not drawn. It is unreadable, and there can be a million letters of it. */
const MIN_TEXT = 3;

/** With the default zoom speed of 0.3, this power gives 1.235 for each notch. */
const NOTCH = Math.log(1.235) / Math.log(1.3);

/** A box on the page, or on the screen. */
export interface Box { left: number; top: number; right: number; bottom: number }
/**
 * What a mesh covers: `cull` generously, so that render() can leave out the meshes that can't be seen, and `fit` about
 * as tightly as the SVG bounding box that the Dart version fits to the window.
 */
interface Extent { cull: Box; fit: Box; /** pixels per world unit from which it is drawn */ minZoom: number }

/** How many points each item has. A curve lies within its control points. */
const POINTS: Record<Kind, number> = { lines: 2, curves: 4, boxes: 1, triangles: 3, glyphs: 1 };

export function extentOf({ kind, width = 0, glow = 0 }: Style, items: Float32Array): Extent {
  const size = ITEM_SIZE[kind], points = POINTS[kind];
  const fit: Box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
  let font = 0;
  const grow = (x: number, y: number, rx: number, ry: number) => {
    fit.left = Math.min(fit.left, x - rx); fit.right = Math.max(fit.right, x + rx);
    fit.top = Math.min(fit.top, y - ry); fit.bottom = Math.max(fit.bottom, y + ry);
  };
  for (let i = 0; i < items.length; i += size) {
    if (kind === 'boxes') {
      const [x, y, w, h, angle, radius] = items.subarray(i, i + 6) as unknown as [number, number, number, number, number, number];
      const isCircle = w === h && radius >= w / 2, cos = isCircle ? 1 : Math.abs(Math.cos(angle)), sin = isCircle ? 0 : Math.abs(Math.sin(angle));
      grow(x, y, (w * cos + h * sin) / 2, (w * sin + h * cos) / 2);
      continue;
    }
    if (kind === 'glyphs') {
      const s = items[i + 3]!;
      font = Math.max(font, s);
      grow(items[i]!, items[i + 1]! - 0.35 * s, 0.3 * s, 0.4 * s); // a letter, above its baseline
      continue;
    }
    if (kind === 'curves') {
      // points on the curve, which can be far inside its control points
      const [x0, y0, x1, y1, x2, y2, x3, y3] = items.subarray(i, i + 8) as unknown as number[];
      for (let k = 0; k <= 16; k++) {
        const t = k / 16, u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
        grow(a * x0! + b * x1! + c * x2! + d * x3!, a * y0! + b * y1! + c * y2! + d * y3!, width / 2, width / 2);
      }
      continue;
    }
    for (let p = i; p < i + points * 2; p += 2) grow(items[p]!, items[p + 1]!, width / 2, width / 2);
  }
  // twice the width for the mitres of curves; a letter's cell is larger than its font size
  const reach = Math.max(width * 2, font * 1.6, width / 2 + 3 * glow);
  // a curve stays within its control points, which are further out than the points of `fit`
  const hull = { ...fit };
  if (kind === 'curves') {
    for (let i = 0; i < items.length; i += 2) {
      hull.left = Math.min(hull.left, items[i]!); hull.right = Math.max(hull.right, items[i]!);
      hull.top = Math.min(hull.top, items[i + 1]!); hull.bottom = Math.max(hull.bottom, items[i + 1]!);
    }
  }
  return {
    fit, minZoom: font ? MIN_TEXT / font : 0,
    cull: { left: hull.left - reach, top: hull.top - reach, right: hull.right + reach, bottom: hull.bottom + reach },
  };
}

/** Collects the items of some layers, and the color of each item in layers that don't have one color. */
export class Drawing<Layer extends string> {
  readonly layers = new Map<Layer, { items: number[]; colors: number[] }>();
  private styles: Record<Layer, Style>;
  constructor(styles: Record<Layer, Style>) { this.styles = styles; }
  private layer(name: Layer) {
    let l = this.layers.get(name);
    if (!l) this.layers.set(name, l = { items: [], colors: [] });
    return l;
  }
  /** For layers with one color. */
  items(name: Layer): number[] { return this.layer(name).items; }
  /** For layers without one color. `shape` appends one or more items. */
  add(name: Layer, color: RGB, shape: (out: number[]) => void) {
    const { items, colors } = this.layer(name), before = items.length;
    shape(items);
    for (let i = before; i < items.length; i += ITEM_SIZE[this.styles[name].kind]) colors.push(color[0], color[1], color[2], 255);
  }
}

export type Keys = Pick<MouseEvent, 'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey'>;

/** Something dragged with the left button, from a press on it. */
export interface Drag {
  /**
   * Once the pointer is a few pixels from the press, at each move, and when the view zooms under it: the point under it
   * on the page.
   */
  move(at: Point): void;
  /** Released after moving. */
  drop(): void;
  /** Escape, leaving the window, or releasing without moving, which then clicks. */
  cancel(): void;
  /** Whether releasing without moving clicks. Yes if left out. */
  readonly clicks?: boolean;
}

/** What clicks and drags with the left button do, besides panning. */
export interface PointerHandler {
  /** A press, at a point on the page, that may start dragging what is under it. Otherwise dragging pans. */
  press?(event: PointerEvent, at: Point, slop: number): Drag | undefined;
  /** A press and release that hardly moved, at a point on the page. `slop` is a few pixels, on the page. */
  click?(event: PointerEvent, at: Point, slop: number): void;
  /** Whether dragging with these keys held draws a selection box instead of panning. */
  boxes?(keys: Keys): boolean;
  /** Whether the cursor is a crosshair with these keys held, as it also is where `boxes` says so. */
  crosshair?(keys: Keys): boolean;
  /** A right click or long press at `at` on the page. Returns whether it opened a menu; if not, the browser opens its own. */
  menu?(event: MouseEvent, at: Point, slop: number): boolean;
  /** No Shift, Ctrl or Cmd is held any more, or the window lost the focus. */
  keysReleased?(): void;
  /** A selection box released, on the page, with the keys held when it started. It is dropped if they are released first. */
  box?(box: Box, keys: Keys): void;
  /**
   * The point on the page under the pointer while no button is pressed, also when the view zooms under it, and undefined
   * once it leaves the canvas. `slop` is a few pixels, on the page. Returns how to show what is there, if anything.
   */
  hover?(at: Point | undefined, slop: number): Hovered | undefined | void;
}

/** How something under the pointer is shown: the cursor over it, unless a key makes it a crosshair, and its tooltip. */
export interface Hovered { readonly cursor: string; readonly title?: string | undefined }

/** How far the pointer can move, in CSS pixels, and still click, as the Dart version's drags start. */
const CLICK_DISTANCE = 4;
/** How long a finger rests to open a menu, in milliseconds. Longer than the browsers that open menus so themselves take. */
const LONG_PRESS = 600;
/** How far it can move meanwhile, in CSS pixels. Fingers do not keep as still as a mouse. */
const LONG_PRESS_DISTANCE = 10;
/** How near a line counts as on it, in CSS pixels. */
const SLOP = 2;

/**
 * Keeps a zoom, in CSS pixels per world unit, within the limits of the settings, whose defaults are the Dart version's
 * own limits. Only the settings can put the view outside them, and `clampZoom` brings it back.
 */
const clamped = (zoom: number) => Math.min(Math.max(settings.maxZoom, settings.minZoom), Math.max(settings.minZoom, zoom));

/**
 * A canvas filling `parent`, drawn again whenever a drawing or the view changes, at most once per frame.
 * Dragging with any button pans, and the wheel zooms about the mouse, as svg-pan-zoom does in the Dart version.
 */
export class LayerCanvas<Layer extends string> {
  private scene = new Scene();
  private camera = new OrthographicCamera();
  private renderer;
  private gpu;
  private extents = new Map<Mesh, Extent>();
  private view: View = { x: 0, y: 0, zoom: 1 };
  private width = 1;
  private height = 1;
  private frame = 0;
  /** Calls hover() again where the pointer is, after the view moved or something changed under it. */
  readonly rehover: () => void;
  private destroyed = false;
  /** Whether the browser took the WebGL context away and has not given it back, so that nothing is drawn. */
  isLost = $state(false);
  private stop: () => void;
  pointer: PointerHandler = {};
  /** The extent of everything drawn, for fit(). */
  get bounds(): Box | undefined {
    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
    for (const { fit: e } of this.extents.values()) {
      left = Math.min(left, e.left); top = Math.min(top, e.top); right = Math.max(right, e.right); bottom = Math.max(bottom, e.bottom);
    }
    return left < right ? { left, top, right, bottom } : undefined;
  }

  private parent: HTMLElement;
  private styles: Record<Layer, Style> = $state.raw()!;
  constructor(parent: HTMLElement, styles: Record<Layer, Style>) {
    this.parent = parent;
    this.styles = styles;
    this.renderer = createRenderer();
    this.gpu = createMaterials(styles, atlas());
    const canvas = this.renderer.domElement;
    Object.assign(canvas.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', cursor: 'grab', touchAction: 'none', userSelect: 'none', webkitUserSelect: 'none' });
    parent.append(canvas);
    let losing: ReturnType<typeof setTimeout> | undefined;
    canvas.addEventListener('webglcontextlost', () => {
      // usually the browser gives it back at once
      if (!this.destroyed) losing = setTimeout(() => { this.isLost = !this.destroyed; }, 3000);
    });
    canvas.addEventListener('webglcontextrestored', () => {
      clearTimeout(losing);
      this.isLost = false;
      // it comes back empty
      this.requestRender();
    });
    const resize = new ResizeObserver(() => this.resize());
    resize.observe(parent);

    const toPage = (e: Pick<MouseEvent, 'clientX' | 'clientY'>): Point => {
      const rect = canvas.getBoundingClientRect(), { view } = this;
      return [view.x + (e.clientX - rect.left) / view.zoom, view.y + (e.clientY - rect.top) / view.zoom];
    };
    // the selection box, drawn over the canvas as the Dart version's: gray, half transparent
    const boxElement = Object.assign(document.createElement('div'), { className: 'selection-box' });
    Object.assign(boxElement.style, {
      position: 'absolute', display: 'none', pointerEvents: 'none', border: '2px solid dimgray', background: 'rgb(128 128 128 / 0.5)', boxSizing: 'border-box',
    });
    parent.append(boxElement);

    /**
     * A press of a button, until it is released. `box` is set once a selection box is being drawn, `handler` if it drags
     * something.
     */
    let drag: {
      x: number; y: number; view: View; id: number; pans: boolean; moved: boolean; box?: Box; boxes: boolean; handler?: Drag;
      /** Where the pointer is. */
      clientX: number; clientY: number;
      /** The keys held at the press. */
      keys: Keys;
      /** After a selection box is dropped, releasing the button does nothing. */
      cancelled?: boolean;
      button: number;
    } | undefined;
    let over: Hovered | undefined;
    /** Where the pointer is while no button is pressed, for hover(). */
    let hovering: { clientX: number; clientY: number } | undefined;
    const cursor = (keys?: Keys) => {
      const { pointer } = this, crosshair = (k: Keys) => pointer.boxes?.(k) || pointer.crosshair?.(k);
      canvas.style.cursor = drag?.pans ? 'grabbing' : drag?.handler ? crosshair(drag.keys) ? 'crosshair' : 'default'
        : keys && crosshair(keys) ? 'crosshair' : over?.cursor ?? 'grab';
    };
    /** Calls hover() with the point under the pointer, and shows what it returns. */
    const hover = (e: { clientX: number; clientY: number } | undefined, keys?: Keys) => {
      hovering = e && { clientX: e.clientX, clientY: e.clientY };
      over = this.pointer.hover?.(e && toPage(e), SLOP / this.view.zoom) ?? undefined;
      // the browser shows it once the pointer rests, as the tooltips of the Dart version
      if (canvas.title !== (over?.title ?? '')) canvas.title = over?.title ?? '';
      cursor(keys);
    };
    const endBox = () => { boxElement.style.display = 'none'; };
    /** Whether a key that `keysReleased` is about was held at the last event. */
    let held = false;
    /** The keys held at the last event. */
    let lastKeys: Keys | undefined;
    const watchKeys = (e: Keys) => {
      lastKeys = { ctrlKey: e.ctrlKey, metaKey: e.metaKey, shiftKey: e.shiftKey, altKey: e.altKey };
      const holds = e.shiftKey || e.ctrlKey || e.metaKey;
      if (held && !holds) this.pointer.keysReleased?.();
      held = holds;
    };
    /** Where the fingers on the canvas are, by the ids of their pointers. */
    const fingers = new Map<number, { clientX: number; clientY: number }>();
    /** What two fingers began with: the view, and their middle on the canvas and distance. */
    let pinch: { view: View; middle: Point; distance: number } | undefined;
    const twoFingers = () => {
      const rect = canvas.getBoundingClientRect(), [a, b] = [...fingers.values()];
      const middle: Point = [(a!.clientX + b!.clientX) / 2 - rect.left, (a!.clientY + b!.clientY) / 2 - rect.top];
      return { middle, distance: Math.max(1, Math.hypot(a!.clientX - b!.clientX, a!.clientY - b!.clientY)) };
    };
    /** Keeps what was between the fingers between them, unlike the Dart version. */
    const movePinch = () => {
      const { view, middle: [x0, y0], distance: before } = pinch!, { middle: [x, y], distance } = twoFingers();
      const zoom = clamped(view.zoom * distance / before);
      this.setView({ zoom, x: view.x + x0 / view.zoom - x / zoom, y: view.y + y0 / view.zoom - y / zoom });
    };
    /** Where and when the last tap of a finger was, for double taps. */
    let lastTap: { clientX: number; clientY: number; timeStamp: number } | undefined;
    /**
     * Safari on iPads and iPhones sends no contextmenu event for a long press (https://bugs.webkit.org/show_bug.cgi?id=213953),
     * so this opens the menu there.
     */
    let resting: ReturnType<typeof setTimeout> | undefined;
    /** Whether the finger that is down has opened a menu. */
    let hasOpenedMenu = false;
    const longPress = () => {
      // rope corners and boxes have no menus
      if (!drag || drag.boxes || drag.cancelled || this.pointer.crosshair?.(drag.keys)) return;
      // while panning, the finger is still on the same point of the page
      const at = drag.pans ? drag : { clientX: drag.x, clientY: drag.y };
      const event = new MouseEvent('contextmenu', { clientX: at.clientX, clientY: at.clientY });
      if (!this.pointer.menu?.(event, toPage(event), SLOP / this.view.zoom)) return;
      hasOpenedMenu = true;
      cancelDrag();
      drag = undefined;
      hover(undefined);
    };
    // Lifting the finger would otherwise click what is under it, which can be the menu.
    const touchend = (e: TouchEvent) => { if (hasOpenedMenu) e.preventDefault(); };
    const down = (e: PointerEvent) => {
      watchKeys(e);
      clearTimeout(resting);
      if (e.isPrimary) hasOpenedMenu = false;
      if (e.pointerType === 'touch') {
        // the first finger; the release of an earlier one was missed
        if (e.isPrimary) { fingers.clear(); pinch = undefined; }
        fingers.set(e.pointerId, { clientX: e.clientX, clientY: e.clientY });
        if (pinch) return;
        if (fingers.size === 2 && (!drag || fingers.has(drag.id))) {
          // the first finger was not meant to drag, draw or click
          cancelDrag();
          endBox();
          drag = undefined;
          hover(undefined);
          lastTap = undefined;
          try { canvas.setPointerCapture(e.pointerId); } catch { /* the pinch still works inside the canvas */ }
          pinch = { view: this.view, ...twoFingers() };
          return;
        }
      }
      if (drag) return;
      const boxes = e.button === 0 && !!this.pointer.boxes?.(e);
      const keys = { ctrlKey: e.ctrlKey, metaKey: e.metaKey, shiftKey: e.shiftKey, altKey: e.altKey };
      const handler = e.button === 0 && !boxes ? this.pointer.press?.(e, toPage(e), SLOP / this.view.zoom) : undefined;
      drag = {
        x: e.clientX, y: e.clientY, clientX: e.clientX, clientY: e.clientY, view: this.view, id: e.pointerId,
        pans: !boxes && !handler, moved: false, boxes, keys, handler, button: e.button,
      };
      if (e.pointerType !== 'mouse' && e.button === 0) resting = setTimeout(longPress, LONG_PRESS);
      // fails for a pointer that is already gone
      try { canvas.setPointerCapture(e.pointerId); } catch { /* the drag still works inside the canvas */ }
      cursor(e);
    };
    const move = (e: PointerEvent) => {
      // the release of a key can be missed, e.g. in the browser's context menu
      watchKeys(e);
      if (fingers.has(e.pointerId)) fingers.set(e.pointerId, { clientX: e.clientX, clientY: e.clientY });
      if (pinch) return movePinch();
      if (!drag) {
        // the main button pressed outside the canvas and still held: no hovering
        hover((e.buttons & 1) === 0 ? e : undefined, e);
        return;
      }
      if (e.pointerId !== drag.id) return;
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) >= CLICK_DISTANCE) drag.moved = true;
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) >= LONG_PRESS_DISTANCE) clearTimeout(resting);
      Object.assign(drag, { clientX: e.clientX, clientY: e.clientY });
      const { view } = drag;
      if (drag.handler) {
        if (drag.moved && !drag.cancelled) drag.handler.move(toPage(e));
      } else if (drag.pans) {
        this.setView({ ...view, x: view.x - (e.clientX - drag.x) / view.zoom, y: view.y - (e.clientY - drag.y) / view.zoom });
      } else if (drag.boxes && drag.moved) {
        const rect = canvas.getBoundingClientRect(), x0 = drag.x - rect.left, y0 = drag.y - rect.top;
        const x1 = e.clientX - rect.left, y1 = e.clientY - rect.top;
        const left = Math.min(x0, x1), top = Math.min(y0, y1), width = Math.abs(x1 - x0), height = Math.abs(y1 - y0);
        Object.assign(boxElement.style, { display: 'block', left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` });
        const z = this.view.zoom;
        drag.box = { left: this.view.x + left / z, top: this.view.y + top / z, right: this.view.x + (left + width) / z, bottom: this.view.y + (top + height) / z };
      }
    };
    const allowMenus = () => {
      window.removeEventListener('contextmenu', noMenu, true);
      window.removeEventListener('pointerdown', allowMenus, true);
    };
    const noMenu = (e: MouseEvent) => { e.preventDefault(); e.stopPropagation(); allowMenus(); };
    const up = (e: PointerEvent) => {
      if (e.pointerId === drag?.id) clearTimeout(resting);
      if (fingers.delete(e.pointerId) && pinch) {
        const [rest] = fingers;
        pinch = fingers.size >= 2 ? { view: this.view, ...twoFingers() } : undefined;
        // the finger that is left pans on, and does not click
        if (!pinch && rest) {
          const [id, { clientX, clientY }] = rest;
          drag = { x: clientX, y: clientY, clientX, clientY, view: this.view, id, pans: true, moved: true, boxes: false, keys: e, button: 0 };
        }
        return;
      }
      if (!drag || e.pointerId !== drag.id) return;
      const ended = drag;
      drag = undefined;
      // Windows then opens a menu, wherever the button is released
      if (e.type === 'pointerup' && ended.button === 2 && ended.pans && ended.moved) {
        window.addEventListener('contextmenu', noMenu, true);
        window.addEventListener('pointerdown', allowMenus, true);
      }
      endBox();
      cursor(e);
      if (ended.cancelled) {
        // nothing
      } else if (e.type !== 'pointerup' || e.button !== 0) {
        ended.handler?.cancel();
      } else if (ended.handler && ended.moved) {
        ended.handler.drop();
      } else if (ended.handler) {
        ended.handler.cancel();
        if (ended.handler.clicks !== false) this.pointer.click?.(e, toPage(e), SLOP / this.view.zoom);
      } else if (ended.box) {
        this.pointer.box?.(ended.box, ended.keys);
      } else if (!ended.moved) {
        this.pointer.click?.(e, toPage(e), SLOP / this.view.zoom);
      }
      if (e.pointerType === 'touch') {
        const isTap = e.type === 'pointerup' && !ended.moved && !ended.cancelled;
        const isDouble = isTap && lastTap && e.timeStamp - lastTap.timeStamp < 300 && Math.hypot(e.clientX - lastTap.clientX, e.clientY - lastTap.clientY) < 20;
        lastTap = isTap && !isDouble ? { clientX: e.clientX, clientY: e.clientY, timeStamp: e.timeStamp } : undefined;
        const rect = canvas.getBoundingClientRect();
        // as in the Dart version, but around the finger instead of the middle of the view
        if (isDouble) this.zoomAt(e.clientX - rect.left, e.clientY - rect.top, 1.3);
      }
      // the pointer hovers again, after what the click did
      if (e.type === 'pointerup') hover(e, e);
    };
    // Releasing the keys of a selection box, or leaving the window, drops it, as in the Dart version.
    const dropBox = () => {
      if (!drag?.boxes) return;
      Object.assign(drag, { boxes: false, box: undefined, cancelled: true });
      endBox();
    };
    // Escape, or leaving the window, stops dragging something, and releasing the button then does nothing.
    const cancelDrag = () => {
      if (!drag?.handler || drag.cancelled) return;
      drag.cancelled = true;
      drag.handler.cancel();
    };
    const keys = (e: KeyboardEvent) => {
      if (drag?.boxes && !this.pointer.boxes?.(e)) dropBox();
      if (e.type === 'keydown' && e.key === 'Escape') cancelDrag();
      watchKeys(e);
      cursor(e);
    };
    const blur = () => { dropBox(); cancelDrag(); held = false; lastKeys = undefined; this.pointer.keysReleased?.(); cursor(); };
    window.addEventListener('keydown', keys);
    window.addEventListener('keyup', keys);
    window.addEventListener('blur', blur);
    // At the default speed about 1.235 times per notch of a mouse wheel (100 pixels), as svg-pan-zoom in the Dart version, and smoothly for touchpads.
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      watchKeys(e);
      // not while panning or drawing a box, but while dragging something, as in the Dart version
      if (pinch || drag && !drag.handler) return;
      // Chrome turns the wheel sideways while Shift is held, as for a rope
      const pixels = (e.deltaY || (e.shiftKey ? e.deltaX : 0)) * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? this.height : 1);
      const rect = canvas.getBoundingClientRect();
      this.zoomAt(e.clientX - rect.left, e.clientY - rect.top, (1 + settings.zoomSpeed) ** (-NOTCH * pixels / 100));
      // what is dragged follows the point now under the pointer
      if (drag?.handler && drag.moved && !drag.cancelled) drag.handler.move(toPage({ clientX: drag.clientX, clientY: drag.clientY }));
    };
    // after a zoom, a fit or a new design shown, the pointer is over another point
    this.rehover = () => { if (!drag && hovering) hover(hovering, lastKeys); };
    const menu = (e: MouseEvent) => {
      clearTimeout(resting);
      // on a Mac, Ctrl+click is a right click too, but here it draws a box or a rope
      if (drag?.button === 0 && !drag.pans && (this.pointer.boxes?.(e) || this.pointer.crosshair?.(e))) return e.preventDefault();
      // with Shift the browser's own menu opens, as in the Dart version
      if (!e.shiftKey && this.pointer.menu?.(e, toPage(e), SLOP / this.view.zoom)) e.preventDefault();
      // Macs and Linux open menus at the press, and the menu, also the browser's, then gets the release
      cancelDrag();
      drag = undefined;
      cursor();
    };
    canvas.addEventListener('contextmenu', menu);
    canvas.addEventListener('pointerdown', down);
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('touchend', touchend, { passive: false });
    const leave = () => {
      if (!drag) hover(undefined);
    };
    canvas.addEventListener('pointerleave', leave);
    // if all of the page is selected, the browser would drag that instead
    canvas.addEventListener('dragstart', (e) => e.preventDefault());
    canvas.addEventListener('wheel', wheel, { passive: false });
    // Moving the window to a screen with another pixel ratio changes no CSS size, so the observer doesn't see it.
    let ratio: MediaQueryList | undefined;
    const watchRatio = () => {
      ratio?.removeEventListener('change', onRatio);
      ratio = matchMedia(`(resolution: ${devicePixelRatio}dppx)`);
      ratio.addEventListener('change', onRatio);
    };
    const onRatio = () => { watchRatio(); this.resize(); };
    watchRatio();
    this.resize();
    this.stop = () => {
      resize.disconnect(); ratio?.removeEventListener('change', onRatio); boxElement.remove();
      allowMenus();
      clearTimeout(resting);
      window.removeEventListener('keydown', keys); window.removeEventListener('keyup', keys); window.removeEventListener('blur', blur);
    };
  }

  private resize() {
    if (this.destroyed) return;
    const { clientWidth, clientHeight } = this.parent;
    this.width = Math.max(1, clientWidth); this.height = Math.max(1, clientHeight);
    this.renderer.setPixelRatio(devicePixelRatio);
    this.renderer.setSize(this.width, this.height, false);
    this.setView(this.view);
    // Setting the size cleared the canvas, and a frame requested now would come after the next paint.
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.render();
  }

  setView(view: View) {
    if (this.destroyed) return;
    this.view = view;
    aimCamera(this.camera, this.gpu, view, this.width, this.height, this.renderer.getPixelRatio());
    this.requestRender();
    this.rehover();
  }

  /** Zooms by `factor` keeping the world point under the canvas point (x, y) in place. */
  zoomAt(x: number, y: number, factor: number) {
    const { view } = this, zoom = clamped(view.zoom * factor);
    this.setView({ zoom, x: view.x + x / view.zoom - x / zoom, y: view.y + y / view.zoom - y / zoom });
  }

  /** Brings the view within the zoom limits, which the settings can change while it is shown, keeping its middle in place. */
  clampZoom() {
    const zoom = clamped(this.view.zoom);
    if (zoom !== this.view.zoom) this.zoomAt(this.width / 2, this.height / 2, zoom / this.view.zoom);
  }

  /** Shows everything drawn, as large as fits, in the middle. If there is nothing, leaves room around the first helix to come. */
  fit() {
    const b = this.bounds;
    if (this.destroyed) return;
    // what changed the drawing may have changed the size too, which the observer tells only later
    if (this.width !== Math.max(1, this.parent.clientWidth) || this.height !== Math.max(1, this.parent.clientHeight)) this.resize();
    if (!b) return this.setView({ zoom: 1, x: -Math.min(100, this.width / 2), y: -this.height / 3 });
    const w = b.right - b.left, h = b.bottom - b.top;
    const zoom = clamped(Math.min(this.width / w, this.height / h));
    this.setView({ zoom, x: (b.left + b.right) / 2 - this.width / 2 / zoom, y: (b.top + b.bottom) / 2 - this.height / 2 / zoom });
  }

  /** Changes the widths and opacities of the layers. Nothing else of their styles can change. */
  restyle(styles: Record<Layer, Style>) {
    this.styles = styles;
    // the layers may also be in another order now, which the meshes drawn before don't know
    const names = Object.keys(styles) as Layer[];
    for (const mesh of this.extents.keys()) {
      const { layer, halo } = mesh.userData as { layer: Layer; halo: boolean };
      mesh.renderOrder = names.indexOf(layer) - (halo ? 0.5 : 0);
    }
    for (const name of Object.keys(styles) as Layer[]) {
      const { width = 1, opacity = 1 } = styles[name];
      for (const material of [this.gpu.materials[name], this.gpu.halos[name]]) {
        if (!material) continue;
        material.uniforms.width!.value = width;
        material.uniforms.opacity!.value = opacity;
      }
    }
    this.requestRender();
  }

  /**
   * Calls `draw` now, inside the surrounding $effect or $effect.root, and again whenever something reactive that it read
   * has changed. Each time, its meshes are replaced. They are removed when the effect is destroyed.
   */
  show(draw: (d: Drawing<Layer>) => void) {
    $effect(() => {
      const d = new Drawing(this.styles);
      // An error would also cancel the other drawings, even those of other views.
      try { draw(d); } catch (error) { reportDrawingError(error, 'Could not draw:'); return; }
      const meshes = [...d.layers].filter(([, { items }]) => items.length).flatMap(([name, { items, colors }]) => {
        const style = this.styles[name], data = new Float32Array(items), extent = extentOf(style, data);
        const geometry = buildGeometry(style.kind, data, style.color ? undefined : new Uint8Array(colors));
        const order = Object.keys(this.styles).indexOf(name), halo = this.gpu.halos[name];
        // the halos of a text layer go just under its letters, from the same geometry
        return [...halo ? [[halo, order - 0.5] as const] : [], [this.gpu.materials[name], order] as const].map(([material, renderOrder]) => {
          const mesh = new Mesh(geometry, material);
          mesh.renderOrder = renderOrder;
          mesh.userData = { layer: name, halo: material === halo }; // so that restyle() can put it in another order
          mesh.frustumCulled = false; // three.js can't compute bounds, because only the shaders know the positions. See render().
          this.scene.add(mesh);
          this.extents.set(mesh, extent);
          return mesh;
        });
      });
      this.requestRender();
      return () => {
        for (const m of meshes) { m.geometry.dispose(); this.scene.remove(m); this.extents.delete(m); }
        this.requestRender();
      };
    });
  }

  requestRender() {
    if (!this.frame && !this.destroyed) this.frame = requestAnimationFrame(() => { this.frame = 0; this.render(); });
  }

  private render() {
    const { x, y, zoom } = this.view, margin = 2 / zoom; // lines are at least one pixel wide, so thin ones reach further than their width
    const left = x - margin, top = y - margin, right = x + this.width / zoom + margin, bottom = y + this.height / zoom + margin;
    for (const [mesh, { cull: e, minZoom }] of this.extents) mesh.visible = zoom >= minZoom && e.left < right && e.right > left && e.top < bottom && e.bottom > top;
    this.renderer.render(this.scene, this.camera);
  }

  /** Stop the drawings first, or their removal is ignored. */
  destroy() {
    this.destroyed = true;
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.stop();
    this.gpu.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }
}
