<script lang="ts">
  // The menu that a right click in a view opens.
  import { DropdownMenu } from 'bits-ui';
  import { contextMenu } from './contextMenu.svelte.ts';
  import MenuItems from './MenuItems.svelte';

  let { menu }: { menu: NonNullable<typeof contextMenu.open> } = $props();
  // The menu goes to the right of this point, which lets it move up to stay in the window.
  const anchor = { getBoundingClientRect: () => new DOMRect(menu.x, menu.y, 0, 0) };
  // unless another right click has already opened the next one
  const close = () => { if (contextMenu.open === menu) contextMenu.open = undefined; };
</script>

<DropdownMenu.Root open onOpenChange={(open) => { if (!open) close(); }}>
  <DropdownMenu.Portal>
    <DropdownMenu.Content class="menu" customAnchor={anchor} side="right" align="start" sideOffset={0} preventScroll={false}
      oncontextmenu={(e) => e.preventDefault()}
      onkeydown={(e) => { if (e.key === 'Tab') { e.preventDefault(); close(); } }}>
      <MenuItems items={menu.items} {close} />
    </DropdownMenu.Content>
  </DropdownMenu.Portal>
</DropdownMenu.Root>
