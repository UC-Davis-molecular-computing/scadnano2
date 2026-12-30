<script lang="ts">
  // The X, Y and Z axes, in the bottom left corner of a view, as the Dart version draws them. In the main view Z points
  // right and X out of the screen; in the side view X points right and Z into the screen. Inverting the y-axis turns both
  // by 180 degrees about Z.
  let { view, invertY }: { view: 'main' | 'side'; invertY: boolean } = $props();

  const mag = 50 * 0.93, radius = 10, x = radius * 0.632, fontWidth = 12, fontHeight = 17;
  const arrow = `M 0 0 v ${-mag} m ${mag / 6} ${mag / 4} L 0 ${-mag} m ${-mag / 6} ${mag / 4} L 0 ${-mag}`;
  const cross = `M ${-x} ${-x} L ${x} ${x} M ${x} ${-x} L ${-x} ${x}`;
  // the longer side needs the room
  const middleX = $derived(invertY && view === 'side' ? 65 : 20), middleY = $derived(invertY ? 65 : 20);
  const yTurn = $derived(invertY ? 0 : 180), yLabel = $derived(invertY ? -mag - 2 : mag + fontHeight - 2);
  const middleLabelY = $derived(invertY ? -radius : radius + fontHeight);
</script>

<svg width="85" height="85">
  <g transform="translate({middleX}, {middleY})">
    {#if view === 'main'}
      <title>{invertY ? '⦻ - Into the screen' : '⊙ - Out of the screen'}</title>
      <path d={arrow} transform="rotate(90)" stroke="blue" />
      <path d={arrow} transform="rotate({yTurn})" stroke="green" />
      {#if invertY}<path d={cross} stroke="red" />{:else}<circle r="2" stroke="red" fill="red" />{/if}
      <circle r={radius} stroke="red" />
      <text x={radius} y={middleLabelY} fill="red">X</text>
      <text x={-fontWidth / 2} y={yLabel} fill="green">Y</text>
      <text x={mag + 2} y={fontHeight / 2 - 2} fill="blue">Z</text>
    {:else}
      <title>⦻ - Into the screen</title>
      <path d={cross} stroke="blue" />
      <circle r={radius} stroke="blue" />
      <path d={arrow} transform="rotate({invertY ? 270 : 90})" stroke="red" />
      <path d={arrow} transform="rotate({yTurn})" stroke="green" />
      <text x={invertY ? -mag - fontWidth - 2 : mag + 2} y={fontHeight / 2 - 2} fill="red">X</text>
      <text x={-fontWidth / 2} y={yLabel} fill="green">Y</text>
      <text x={invertY ? -radius - fontWidth : radius} y={middleLabelY} fill="blue">Z</text>
    {/if}
  </g>
</svg>

<style>
  svg { position: absolute; left: 0; bottom: 0; pointer-events: none; filter: drop-shadow(0 0 5px white); font: 16px sans-serif; }
  g { pointer-events: bounding-box; cursor: default; }
  path, circle { stroke-width: 3; stroke-linecap: round; fill: none; }
  circle[fill='red'] { fill: red; }
</style>
