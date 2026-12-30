// The menu that a right click in a view opens.

/** An item, with a submenu if it has `items`. */
export interface MenuItem {
  readonly label: string;
  readonly title?: string;
  readonly disabled?: boolean;
  readonly run?: () => unknown;
  readonly items?: readonly MenuItem[];
}

class ContextMenu {
  /** Where it is in the window. */
  open: { readonly x: number; readonly y: number; readonly items: readonly MenuItem[] } | undefined = $state.raw();
}
export const contextMenu = new ContextMenu();
