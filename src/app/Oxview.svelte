<!-- The embedded oxView, which shows the design. See oxview.svelte.ts. -->
<script lang="ts">
  import type { Design } from '../state/design.ts';
  import { loaded } from './files.svelte.ts';
  import { oxview, showInOxview } from './oxview.svelte.ts';

  const { design }: { design: Design } = $props();
  let problem = $state<string>();
  /** How many times oxView has loaded; it is empty each time. */
  let loads = $state(0);
  let online = $state(true);
  let fitted: number | undefined;

  function onload(event: Event) {
    fitted = undefined;
    oxview.frame = event.currentTarget as HTMLIFrameElement;
    loads++;
  }
  $effect(() => () => { oxview.frame = undefined; });

  $effect(() => {
    if (loads === 0) return;
    const shown = design, { fits } = loaded;
    const timer = setTimeout(() => {
      try {
        showInOxview(shown, fits !== fitted);
        fitted = fits;
        problem = undefined;
      } catch (error) {
        problem = `Could not show the design in oxView: ${(error as Error).message}`;
      }
    }, 100);
    return () => clearTimeout(timer);
  });
</script>

<svelte:window bind:online />

{#if problem}<p>{problem}</p>{/if}
{#if online || loads > 0}<iframe src={oxview.url} title="oxView" {onload}></iframe>
{:else}<p>oxView is a web page, so it can only be shown with an internet connection.</p>{/if}

<style>
  iframe { display: block; width: 100%; height: 100%; border: 0; }
  /* so that a click there closes an open menu, as anywhere else */
  :global(body:has(.menu)) iframe { pointer-events: none; }
  p { position: absolute; inset: 0 0 auto; margin: 0; padding: 5px; background: #eee; color: darkred; }
</style>
