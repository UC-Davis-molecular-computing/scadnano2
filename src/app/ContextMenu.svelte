<script lang="ts">
  // The menu that a right click in a view opens.
  import { DropdownMenu } from 'bits-ui';
  import { contextMenu, type MenuItem } from './contextMenu.svelte.ts';

  let { menu }: { menu: NonNullable<typeof contextMenu.open> } = $props();
  // The menu goes to the right of this point, which lets it move up to stay in the window.
  const anchor = { getBoundingClientRect: () => new DOMRect(menu.x, menu.y, 0, 0) };
  // unless another right click has already opened the next one
  const close = () => { if (contextMenu.open === menu) contextMenu.open = undefined; };
</script>

{#snippet entries(items: readonly MenuItem[])}
  {#each items as { label, title, disabled = false, run, items: inner }}
    {#if inner}
      <DropdownMenu.Sub>
        <DropdownMenu.SubTrigger class="menu-item" {title} {disabled}><span>{label}</span><span class="shortcut">▸</span></DropdownMenu.SubTrigger>
        <DropdownMenu.SubContent class="menu">{@render entries(inner)}</DropdownMenu.SubContent>
      </DropdownMenu.Sub>
    {:else}
      <DropdownMenu.Item class="menu-item" {title} {disabled} onSelect={() => { close(); run?.(); }}>{label}</DropdownMenu.Item>
    {/if}
  {/each}
{/snippet}

<DropdownMenu.Root open onOpenChange={(open) => { if (!open) close(); }}>
  <DropdownMenu.Portal>
    <DropdownMenu.Content class="menu" customAnchor={anchor} side="right" align="start" sideOffset={0} preventScroll={false}
      oncontextmenu={(e) => e.preventDefault()}
      onkeydown={(e) => { if (e.key === 'Tab') { e.preventDefault(); close(); } }}>
      {@render entries(menu.items)}
    </DropdownMenu.Content>
  </DropdownMenu.Portal>
</DropdownMenu.Root>
