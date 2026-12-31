<script lang="ts" generics="Layer extends string">
  // A WebGL canvas showing the drawings that `draw` makes. Re-drawn when what they read changes.
  import { onDestroy, onMount, untrack } from 'svelte';
  import { LayerCanvas, type PointerHandler } from '../view/canvas.svelte.ts';
  import type { Style } from '../view/gpu.ts';
  import { settings } from '../view/settings.svelte.ts';

  let { styles, draw, fitWhen, hoverWhen, pointer }: {
    /** Their widths and opacities may change. */
    styles: Record<Layer, Style>;
    /** Calls `show` once per drawing; each is re-drawn on its own. */
    draw: (canvas: LayerCanvas<Layer>) => void;
    /** Fits everything into the view whenever this changes. */
    fitWhen: unknown;
    /** The pointer hovers again, where it is, whenever this changes. */
    hoverWhen: unknown;
    /** What clicks and selection boxes do. */
    pointer?: PointerHandler;
  } = $props();

  let element: HTMLDivElement;
  let canvas: LayerCanvas<Layer> | undefined = $state();
  let hasFailed = $state(false);

  onMount(() => {
    try {
      canvas = new LayerCanvas(element, styles);
    } catch (error) {
      console.error(error);
      hasFailed = true;
    }
  });
  onDestroy(() => canvas?.destroy());

  $effect(() => canvas?.restyle(styles));
  $effect(() => { if (canvas) draw(canvas); });
  $effect(() => { if (canvas) canvas.pointer = pointer ?? {}; });
  $effect(() => {
    void hoverWhen;
    if (canvas) untrack(canvas.rehover);
  });
  $effect(() => {
    // changing the limits in the menu zooms the view to the nearer one if it is outside them
    void settings.minZoom; void settings.maxZoom;
    if (canvas) untrack(() => canvas!.clampZoom());
  });
  $effect(() => {
    void fitWhen;
    // after the drawings of the same change are made
    if (canvas) requestAnimationFrame(() => canvas!.fit());
  });
</script>

<div class="view" bind:this={element}>
  {#if hasFailed}
    <p>The design can't be shown, because this browser has no WebGL 2, or it is turned off. Try another browser, or turn on hardware acceleration in the
      browser's settings. The <a href="https://scadnano.org">older version of scadnano</a> works without it.</p>
  {:else if canvas?.isLost}
    <p>The browser stopped drawing the design, probably because of a problem with the graphics card. The design is still there: save it, and then reload the page.</p>
  {/if}
</div>

<style>
  .view { position: relative; width: 100%; height: 100%; overflow: hidden; }
  p { position: relative; z-index: 1; margin: 0; padding: 10px; background: white; color: darkred; }
</style>
