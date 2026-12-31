<script lang="ts">
  // The select modes and edit modes, right of the main view, as in the Dart version.
  import { isOrigami } from '../state/queries.ts';
  import { EDIT_MODES, isSelecting, type EditMode } from '../state/editModes.ts';
  import { END_MODES, type SelectMode } from '../state/parts.ts';
  import { settings } from '../view/settings.svelte.ts';
  import { app } from './store.svelte.ts';

  type Button = { icon: string; tip: string; mode: SelectMode | 'allEnds' };
  // the explanations are the Dart version's, except where this version differs
  const SELECT: Button[] = [
    { mode: 'strand', icon: 'strand', tip: 'strand: The whole strand can be selected. Groups of strands can be copy/pasted or moved, but only if they are all in the same helix group. (Though they can be copied/moved to a different helix group.)\n[Alt+S]' },
    { mode: 'domain', icon: 'domain', tip: 'domain: A single bound domain can be selected. Groups of domains can be moved, but only if they are all in the same helix group. (Though they can be moved to a different helix group.)\n[Alt+O or Alt+D]' },
    { mode: 'allEnds', icon: 'allends', tip: "all ends: Selects all of 5' strand, 3' strand, 5' domain, 3' domain.\n[Alt+E]" },
    { mode: 'strandEnd5p', icon: '5pstrand', tip: "5' strand: Allows one to select the 5' end (square) of a whole strand. If many 5' ends are selected, then one can add a 5' modification to all of them by right-clicking and selecting “add modification”. This will add only to the type of end picked. For example, if both 5' and 3' ends are selected, and a 5' modification is added, then only the 5' ends are modified." },
    { mode: 'strandEnd3p', icon: '3pstrand', tip: "3' strand: Allows one to select the 3' end (triangle) of a whole strand. If many 3' ends are selected, then one can add a 3' modification to all of them by right-clicking and selecting “add modification”. This will add only to the type of end picked. For example, if both 5' and 3' ends are selected, and a 3' modification is added, then only the 3' ends are modified." },
    { mode: 'domainEnd5p', icon: '5pdomain', tip: "5' domain: Each strand is composed of one or more bound domains, defined to be a portion of a strand that exists on a single helix. A 5' end of a bound domain that is not the 5' end of the whole strand is one of these. They are not normally visible, but when these select modes are enabled, they become visible on mouseover and can be selected and dragged. Deleting a 5' end of a bound domain deletes the whole bound domain. Ends can be moved, but unlike strands and domains, they can only be moved back and forth along their current helix." },
    { mode: 'domainEnd3p', icon: '3pdomain', tip: "3' domain: Each strand is composed of one or more bound domains, defined to be a portion of a strand that exists on a single helix. A 3' end of a bound domain that is not the 3' end of the whole strand is one of these. They are not normally visible, but when these select modes are enabled, they become visible on mouseover and can be selected and dragged. Deleting a 3' end of a bound domain deletes the whole bound domain. Ends can be moved, but unlike strands and domains, they can only be moved back and forth along their current helix." },
    { mode: 'crossover', icon: 'crossover', tip: 'crossover: Two consecutive bound domains on a strand can be joined by a crossover, which consists of no DNA bases. (Technically bound domains do not have to be bound to another strand, but the idea is that generally in a finished design, most of the bound domains will actually be bound to another.)\n\nIf many are selected, all the crossovers can be converted to loopouts (or vice versa) by right-clicking on one of them and picking “convert to loopout” (or “change loopout length” if a loopout; changing to length 0 converts it to a crossover).\n[Alt+C]' },
    { mode: 'loopout', icon: 'loopout', tip: 'loopout: Two consecutive bound domains on a strand can be joined by a loopout, which is a single-stranded portion of the strand with one or more DNA bases. (Technically bound domains do not have to be bound to another strand, but the idea is that generally in a finished design, most of the bound domains will actually be bound to another.)\n\nIf many are selected, all the crossovers can be converted to loopouts (or vice versa) by right-clicking on one of them and picking “convert to loopout” (or “change loopout length” if a loopout; changing to length 0 converts it to a crossover).\n[Alt+L]' },
    { mode: 'extension', icon: 'extension', tip: 'extension: An extension is a single-stranded portion of a strand that is not on a helix (like a domain) and does not connect two domains. It is like a loopout but on the end of a strand, useful for modeling toeholds for DNA strand displacement, for instance.\n[Alt+X]' },
    { mode: 'insertion', icon: 'inser', tip: 'insertion: Insertions can be selected and deleted in batch by pressing the Delete key. Also, one can change the length of all selected insertions by right-clicking on one of them and selecting the option to change insertion length.\n[Alt+I]' },
    { mode: 'deletion', icon: 'del', tip: 'deletion: Deletions can be selected and deleted in batch by pressing the Delete key.\n[Alt+N]' },
    { mode: 'modification', icon: 'mod', tip: "modification: If many modifications are selected, they can be deleted at once by pressing the Delete key (or right-clicking and selecting “remove modification”). Those of a similar type (5', 3', or internal) can be modified in batch by right-clicking on one of them and selecting “edit modification”.\n[Alt+M]" },
  ];
  const ORIGAMI: Button[] = [
    { mode: 'scaffold', icon: 'scaffold', tip: 'scaffold: This option allows one to select scaffold strands. The option is not shown in a non-origami design.' },
    { mode: 'staple', icon: 'staple', tip: 'staple: All non-scaffold strands are called staples. This option allows one to select staples. The option is not shown in a non-origami design.' },
  ];
  const EDIT: Readonly<Record<EditMode, [icon: string, key: string, tip: string]>> = {
    select: ['select', 's', '(s)elect: This is similar to the Select edit mode in cadnano. It allows one to select one or more items and delete, move, or copy/paste them. Which are allowed to be selected depends on the “select modes”, shown when in select edit mode or rope select edit mode. By holding Shift or Ctrl and dragging, a rectangular box can be drawn that will select everything in the box.'],
    ropeSelect: ['rope_select', 'r', '(r)ope select: This is similar to select mode, but when holding Shift or Ctrl, it allows one to draw a general polygon (a “rope”) by clicking its corners, rather than just a rectangle. Releasing the key selects what is in it. This is useful, for example, for selecting many objects along a diagonal, where a rectangle containing all of them would also contain many objects off the diagonal that are not intended to be selected.'],
    pencil: ['pencil', 'p', '(p)encil: Allows one to add new strands (with a single domain) by clicking and dragging, and crossovers by clicking the ends of two strands. In the side view, clicking adds a helix, or removes the one clicked.'],
    nick: ['nick', 'n', '(n)ick: Clicking on a bound domain will split it into two at that position.'],
    ligate: ['ligate', 'l', "(l)igate: If two bound domains point in the same direction and have abutting 5'/3' ends, then clicking on either of those ends will join them into a single strand."],
    insertion: ['insertion', 'i', '(i)nsertion: Clicking on a bound domain adds an insertion at that offset. Clicking an existing insertion removes it.\n\nCtrl+click will add an insertion to strands in every helix of the group at the same offset.'],
    deletion: ['deletion', 'd', '(d)eletion: Clicking on a bound domain adds a deletion at that offset. Clicking an existing deletion removes it.\n\nCtrl+click will add a deletion to strands in every helix of the group at the same offset. This can be useful for adding “columns” of deletions for twist correction in DNA origami. (See https://www.nature.com/articles/nchem.1070 for an explanation of twist correction in DNA origami.)'],
    moveGroup: ['move_group', 'm', '(m)ove group: This mode allows one to translate the helix group shown in the side view, by dragging in the main view with Ctrl (Cmd on Mac) or Shift held. (Without them, the normal panning of the view will occur, without changing the position of any helix group.)'],
  };

  const shown = $derived(settings.showModes);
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
  <button class="toggle" title={shown ? 'Hide the modes' : 'Show the modes'} onclick={() => { settings.showModes = !shown; }}>{shown ? '▸' : '◂'}</button>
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
