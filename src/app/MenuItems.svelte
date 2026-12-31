<script lang="ts">
  // The items of a menu, with their submenus. For the menu bar and for right-click menus, whose parts are the same in Bits UI.
  import { DropdownMenu as Menu } from 'bits-ui';
  import type { MenuItem } from './contextMenu.svelte.ts';
  import MenuItems from './MenuItems.svelte';

  /** `close` is called before an item runs that closes the menu. */
  let { items, close }: { items: readonly MenuItem[]; close?: () => void } = $props();
  const hasChecks = $derived(items.some((item) => item.checked !== undefined || item.current !== undefined));

  // The number boxes are not changed while typing in them: “0.” counts as 0, and writing that back would lose the point.

  /** The menu would take letters, digits and arrows as its own keys. */
  function onkeydown(event: KeyboardEvent) {
    // the menu doesn't take these, and the window has to get Ctrl+O
    if ((event.ctrlKey || event.metaKey) && event.key.length === 1) return;
    if (event.key !== 'Escape' && event.key !== 'Tab') event.stopPropagation();
  }
</script>

{#snippet labelOf(label: string, right?: string, checked?: boolean)}
  <span>{#if hasChecks}<span class="check">{checked ? '✓' : ''}</span>{/if}{label}</span>
  {#if right}<span class="shortcut">{right}</span>{/if}
{/snippet}

{#each items as { label, title, shortcut, disabled = false, separated, run, items: inner, checked, current, number }}
  {#if separated}<Menu.Separator class="menu-separator" />{/if}
  {#if inner}
    <Menu.Sub>
      <Menu.SubTrigger class="menu-item" {title} {disabled}>{@render labelOf(label, `${shortcut ?? ''} ▸`)}</Menu.SubTrigger>
      <Menu.SubContent class="menu"><MenuItems items={inner} {close} /></Menu.SubContent>
    </Menu.Sub>
  {:else if number}
    <label class="menu-item" {title}>
      {@render labelOf(label)}
      <input type="number" step={number.step ?? 'any'} min={number.min} max={number.max} {onkeydown}
        {@attach (input) => { const value = String(number.value); if (document.activeElement !== input) input.value = value; }}
        onblur={(e) => { e.currentTarget.value = String(number.value); }}
        oninput={(e) => { const value = e.currentTarget.valueAsNumber; if (value >= number.min && value <= (number.max ?? Infinity)) number.set(value); }} />
    </label>
  {:else if checked !== undefined}
    <Menu.CheckboxItem class="menu-item" {title} {disabled} closeOnSelect={false} bind:checked={() => checked, () => run?.()}>
      {@render labelOf(label, shortcut, checked)}
    </Menu.CheckboxItem>
  {:else}
    <Menu.Item class="menu-item" {title} disabled={disabled || current} onSelect={() => { close?.(); run?.(); }}>{@render labelOf(label, shortcut, current)}</Menu.Item>
  {/if}
{/each}
