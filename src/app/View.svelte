<script lang="ts" generics="Layer extends string">
  // A WebGL canvas showing the drawings that `draw` makes. Re-drawn when what they read changes.
  import { onDestroy, onMount } from 'svelte';
  import { LayerCanvas } from '../view/canvas.svelte.ts';
  import type { Style } from '../view/gpu.ts';

  let { styles, draw, fitWhen }: {
    styles: Record<Layer, Style>;
    /** Calls `show` once per drawing; each is re-drawn on its own. */
    draw: (canvas: LayerCanvas<Layer>) => void;
    /** Fits everything into the view whenever this changes. */
    fitWhen: unknown;
  } = $props();

  let element: HTMLDivElement;
  let canvas: LayerCanvas<Layer> | undefined = $state();

  onMount(() => { canvas = new LayerCanvas(element, styles); });
  onDestroy(() => canvas?.destroy());

  $effect(() => { if (canvas) draw(canvas); });
  $effect(() => {
    void fitWhen;
    // after the drawings of the same change are made
    if (canvas) requestAnimationFrame(() => canvas!.fit());
  });
</script>

<div class="view" bind:this={element}></div>

<style>
  .view { position: relative; width: 100%; height: 100%; overflow: hidden; }
</style>
