<script lang="ts">
  // The select modes and edit modes, right of the main view, as in the Dart version.
  import { isOrigami } from '../state/queries.ts';
  import { EDIT_MODES, isSelecting, type EditMode } from '../state/editModes.ts';
  import { END_MODES, type SelectMode } from '../state/parts.ts';
  import { app } from './store.svelte.ts';

  type Button = { icon: string; tip: string; mode: SelectMode | 'allEnds' };
  const SELECT: Button[] = [
    { mode: 'strand', icon: 'strand', tip: 'strand: selects whole strands. [Alt+S]' },
    { mode: 'domain', icon: 'domain', tip: 'domain: selects the part of a strand on one helix. [Alt+O or Alt+D]' },
    { mode: 'allEnds', icon: 'allends', tip: "all ends: turns on all four kinds of ends below. [Alt+E]" },
    { mode: 'strandEnd5p', icon: '5pstrand', tip: "5' strand: selects the 5' end (square) of a strand." },
    { mode: 'strandEnd3p', icon: '3pstrand', tip: "3' strand: selects the 3' end (triangle) of a strand." },
    { mode: 'domainEnd5p', icon: '5pdomain', tip: "5' domain: selects the 5' end of a domain that is not the 5' end of its strand. They show when selected." },
    { mode: 'domainEnd3p', icon: '3pdomain', tip: "3' domain: selects the 3' end of a domain that is not the 3' end of its strand. They show when selected." },
    { mode: 'crossover', icon: 'crossover', tip: 'crossover: selects crossovers. [Alt+C]' },
    { mode: 'loopout', icon: 'loopout', tip: 'loopout: selects loopouts. [Alt+L]' },
    { mode: 'extension', icon: 'extension', tip: 'extension: selects extensions, the single-stranded ends of strands that are not on a helix. [Alt+X]' },
    { mode: 'insertion', icon: 'inser', tip: 'insertion: selects insertions. [Alt+I]' },
    { mode: 'deletion', icon: 'del', tip: 'deletion: selects deletions. [Alt+N]' },
    { mode: 'modification', icon: 'mod', tip: 'modification: selects modifications. [Alt+M]' },
  ];
  const ORIGAMI: Button[] = [
    { mode: 'scaffold', icon: 'scaffold', tip: 'scaffold: whether scaffolds can be selected. Only shown for origami.' },
    { mode: 'staple', icon: 'staple', tip: 'staple: whether strands that are not scaffolds can be selected. Only shown for origami.' },
  ];
  const EDIT: Readonly<Record<EditMode, [icon: string, key: string, tip: string]>> = {
    select: ['select', 's', 'select: click to select, and Shift+drag or Ctrl+drag to select with a box.'],
    ropeSelect: ['rope_select', 'r', 'rope select: hold Shift or Ctrl and click the corners of a polygon, then release the key to select what is inside it.'],
    pencil: ['pencil', 'p', 'pencil: drag along a helix to draw a strand, click two ends to add a crossover, and click in the side view to add or remove a helix.'],
    nick: ['nick', 'n', 'nick: click a domain to split it there.'],
    ligate: ['ligate', 'l', 'ligate: click an end of a strand to join it to the strand whose end is next to it.'],
    insertion: ['insertion', 'i', 'insertion: click a domain to add an insertion, Ctrl+click to add one on all helices of the group, and click an insertion to remove it.'],
    deletion: ['deletion', 'd', 'deletion: click a domain to add a deletion, Ctrl+click to add one on all helices of the group, and click a deletion to remove it.'],
    moveGroup: ['move_group', 'm', 'move group: Shift+drag or Ctrl+drag in the main view to move the helix group shown in the side view.'],
  };

  let shown = $state(true);
  const current = $derived(app.state);
  const buttons = $derived(current.design && isOrigami(current.design) ? [...SELECT, ...ORIGAMI] : SELECT);
  const isOn = (mode: Button['mode']) => mode === 'allEnds' ? END_MODES.every((m) => current.selectModes.has(m)) : current.selectModes.has(mode);
  function selectMode(mode: Button['mode']) {
    app.dispatch(mode === 'allEnds' ? { type: 'addSelectModes', modes: END_MODES } : { type: 'toggleSelectMode', mode });
  }
  function editMode(mode: EditMode) {
    app.dispatch({ type: 'toggleEditMode', mode });
    // the Dart version's buttons also unselect strands and their parts, though its keys don't
    app.dispatch({ type: 'clearSelection', partsOnly: true });
  }
</script>

<div class="modes">
  <button class="toggle" title={shown ? 'Hide the modes' : 'Show the modes'} onclick={() => { shown = !shown; }}>{shown ? '▸' : '◂'}</button>
  {#if shown}
    {#if isSelecting(current.editModes)}
      <div class="column">
        {#each buttons as { mode, icon, tip }}
          <button class={["mode", { on: isOn(mode) }]} title={tip} onclick={() => selectMode(mode)}>
            <img src="images/select_mode_icons/{icon}.svg" alt={mode} width="25" />
          </button>
        {/each}
      </div>
      <div class="separator"></div>
    {/if}
    <div class="column">
      {#each EDIT_MODES.map((mode) => [mode, ...EDIT[mode]] as const) as [mode, icon, key, tip]}
        <button class={["mode edit", { on: current.editModes.has(mode) }]} title={tip} onclick={() => editMode(mode)}>
          <img src="images/edit_mode_icons/{icon}.svg" alt={mode} width="25" />
          <span>({key})</span>
        </button>
      {/each}
    </div>
  {/if}
</div>

<style>
  .modes { display: flex; flex: none; background: white; overflow-y: auto; }
  .column { display: flex; flex-direction: column; }
  .separator { width: 3px; background: black; flex: none; }
  .mode { display: flex; flex-direction: column; align-items: center; padding: 5px 10px; border: none; border-top: 1px solid black; background: lightgray; cursor: pointer; }
  .mode.on { background: #abc0ef; }
  .mode.edit.on { background: mediumseagreen; }
  .mode span { font-size: 12px; }
  .toggle { align-self: flex-end; margin-bottom: 24px; width: 20px; padding: 2px 0; }
</style>
