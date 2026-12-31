<script lang="ts">
  // The form of an open dialog. Made anew for each one.
  import { onMount } from 'svelte';
  import { problemOf, type dialogs, type FieldValue } from './dialog.svelte.ts';

  let { dialog }: { dialog: NonNullable<typeof dialogs.open> } = $props();
  // svelte-ignore state_referenced_locally
  const { question, answer } = dialog;
  const { title, text, link, fields, buttons } = question;
  const values: Record<string, FieldValue> = $state(Object.fromEntries(Object.entries(fields).map(([key, field]) => [key, field.value])));
  const disabled = $derived(question.disabled?.(values) ?? []);
  let problem: string | undefined = $state();

  let element: HTMLDialogElement;
  onMount(() => {
    element.showModal();
    const first = element.querySelector<HTMLElement>('input:enabled, textarea:enabled, select:enabled');
    first?.focus();
    if (first instanceof HTMLInputElement || first instanceof HTMLTextAreaElement) first.select();
  });

  function changed(key: string) {
    problem = undefined;
    Object.assign(values, question.update?.(values, key));
  }
  function submit(event: SubmitEvent) {
    event.preventDefault();
    const now = $state.snapshot(values);
    problem = problemOf(question, now);
    if (!problem) answer(now);
  }
</script>

<dialog bind:this={element} class="dialog" aria-labelledby="dialog-title" oncancel={(e) => { e.preventDefault(); answer(undefined); }}>
  <form onsubmit={submit} novalidate>
    <h2 id="dialog-title">{title}</h2>
    {#if text}<p class="text">{text}</p>{/if}
    {#each Object.entries(fields) as [key, field]}
      <label title={field.title} class={{ off: disabled.includes(key), tick: field.input === 'checkbox' }}>
        {#if field.input === 'checkbox'}
          <input type="checkbox" bind:checked={values[key] as boolean} disabled={disabled.includes(key)} onchange={() => changed(key)} />
        {/if}
        <span>{field.label}</span>
        {#if field.input === 'text' && field.rows}
          <textarea rows={field.rows} bind:value={values[key]} disabled={disabled.includes(key)} oninput={() => changed(key)} spellcheck="false"></textarea>
        {:else if field.input === 'text'}
          <input type="text" bind:value={values[key]} disabled={disabled.includes(key)} oninput={() => changed(key)} spellcheck="false" autocomplete="off" />
        {:else if field.input === 'number'}
          <input type="number" step={field.isInteger ? 1 : 'any'} min={field.min} bind:value={values[key]} disabled={disabled.includes(key)} oninput={() => changed(key)} />
        {:else if field.input === 'choice'}
          <select bind:value={values[key]} disabled={disabled.includes(key)} onchange={() => changed(key)}>
            {#each field.options as option}<option>{option}</option>{/each}
          </select>
        {:else if field.input === 'color'}
          <input type="color" bind:value={values[key]} disabled={disabled.includes(key)} oninput={() => changed(key)} />
        {/if}
      </label>
    {/each}
    {#if link}<a href={link.url} target="_blank" rel="noopener">{link.label}</a>{/if}
    <div class="end">
      {#if problem}<p class="problem" role="alert">{problem}</p>{/if}
      <div class="buttons">
        {#each buttons ?? [] as button}
          <button type="button" onclick={() => answer({ button })}>{button}</button>
        {:else}
          <button type="submit">OK</button>
          <button type="button" onclick={() => answer(undefined)}>Cancel</button>
        {/each}
      </div>
    </div>
  </form>
</dialog>

<style>
  /* scroll-padding: a field that gets the focus is not left behind the buttons */
  .dialog { scroll-padding-bottom: 64px; min-width: 340px; max-width: min(720px, 92vw); max-height: 90vh; padding: 18px 22px; border: 1px solid #aaa; border-radius: 8px; box-shadow: 0 8px 30px #0004; }
  .dialog::backdrop { background: #0003; }
  form { display: flex; flex-direction: column; gap: 10px; }
  h2 { margin: 0 0 4px; font-size: 16px; font-weight: 600; }
  label { display: grid; grid-template-columns: minmax(120px, auto) 1fr; gap: 10px; align-items: center; }
  label.tick { grid-template-columns: auto 1fr; justify-content: start; }
  label.off { color: #999; }
  input:not([type=checkbox]):not([type=color]), select, textarea { font: inherit; padding: 4px 6px; min-width: 0; }
  textarea { font-family: ui-monospace, monospace; width: 420px; max-width: 100%; box-sizing: border-box; }
  .text { margin: 0; max-width: 60ch; }
  .problem { margin: 0; max-width: 60ch; color: darkred; }
  /* in sight also if the fields don't fit into the window */
  .end { position: sticky; bottom: -18px; margin-bottom: -18px; padding: 6px 0 18px; background: white; }
  .buttons { display: flex; justify-content: flex-end; gap: 8px; margin-top: 6px; }
  .buttons button { font: inherit; padding: 5px 16px; }
</style>
