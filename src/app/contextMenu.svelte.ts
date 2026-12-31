// The items of menus, and the menu that a right click in a view opens.

export interface MenuItem {
  readonly label: string;
  readonly title?: string;
  readonly shortcut?: string;
  readonly disabled?: boolean;
  /** Whether there is a line above it. */
  readonly separated?: boolean;
  /** Those of its submenu, if it has one. */
  readonly items?: readonly MenuItem[];
  readonly run?: () => unknown;
  /** Of a checkbox. `run` turns it on or off, and the menu stays open. */
  readonly checked?: boolean;
  /** Of one of several that exclude each other: whether it is the one chosen now, and so can't be chosen. */
  readonly current?: boolean;
  /** Of a box for a number, instead of `run`. */
  readonly number?: { readonly value: number; readonly min: number; readonly max?: number; readonly step?: number; readonly set: (value: number) => void };
}

class ContextMenu {
  /** Where it is in the window. */
  open: { readonly x: number; readonly y: number; readonly items: readonly MenuItem[] } | undefined = $state.raw();
}
export const contextMenu = new ContextMenu();
