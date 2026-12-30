<script lang="ts">
  // The X, Y and Z axes, in the bottom left corner of a view, as the Dart version draws them. In the main view Z points
  // right and X out of the screen; in the side view X points right and Z into the screen.
  let { view }: { view: 'main' | 'side' } = $props();

  const mag = 50 * 0.93, radius = 10, x = radius * 0.632, fontWidth = 12, fontHeight = 17;
  const arrow = `M 0 0 v ${-mag} m ${mag / 6} ${mag / 4} L 0 ${-mag} m ${-mag / 6} ${mag / 4} L 0 ${-mag}`;
  const cross = `M ${-x} ${-x} L ${x} ${x} M ${x} ${-x} L ${-x} ${x}`;
</script>

<svg width="85" height="85">
  <g transform="translate(20, 20)">
    {#if view === 'main'}
      <title>⊙ - Out of the screen</title>
      <path d={arrow} transform="rotate(90)" stroke="blue" />
      <path d={arrow} transform="rotate(180)" stroke="green" />
      <circle r="2" stroke="red" fill="red" />
      <circle r={radius} stroke="red" />
      <text x={radius} y={radius + fontHeight} fill="red">X</text>
      <text x={-fontWidth / 2} y={mag + fontHeight - 2} fill="green">Y</text>
      <text x={mag + 2} y={fontHeight / 2 - 2} fill="blue">Z</text>
    {:else}
      <title>⦻ - Into the screen</title>
      <path d={cross} stroke="blue" />
      <circle r={radius} stroke="blue" />
      <path d={arrow} transform="rotate(90)" stroke="red" />
      <path d={arrow} transform="rotate(180)" stroke="green" />
      <text x={mag + 2} y={fontHeight / 2 - 2} fill="red">X</text>
      <text x={-fontWidth / 2} y={mag + fontHeight - 2} fill="green">Y</text>
      <text x={radius} y={radius + fontHeight} fill="blue">Z</text>
    {/if}
  </g>
</svg>

<style>
  svg { position: absolute; left: 0; bottom: 0; pointer-events: none; filter: drop-shadow(0 0 5px white); font: 16px sans-serif; }
  g { pointer-events: bounding-box; cursor: default; }
  path, circle { stroke-width: 3; stroke-linecap: round; fill: none; }
  circle[fill='red'] { fill: red; }
</style>
