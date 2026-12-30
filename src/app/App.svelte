<script lang="ts">
  import { Menubar } from 'bits-ui';
  import { placeHelices } from '../geometry/layout.ts';
  import type { LayerCanvas } from '../view/canvas.svelte.ts';
  import {
    drawBasePairs, drawDna, drawDomainNameMismatches, drawHelices, drawLengths, drawMismatches, drawModifications, drawNames,
    drawPreview, drawSelection, drawSliceBar, drawStrands, drawUnpairedInsertionsDeletions, type MainScene,
  } from '../view/drawMain.ts';
  import { drawRope } from '../view/drawRope.ts';
  import { drawSide, drawSidePencil } from '../view/drawSide.ts';
  import { settings, type BasePairDisplay, type ViewSettings } from '../view/settings.svelte.ts';
  import AxisArrows from './AxisArrows.svelte';
  import ContextMenu from './ContextMenu.svelte';
  import { contextMenu } from './contextMenu.svelte.ts';
  import Dialog from './Dialog.svelte';
  import { dialogs } from './dialog.svelte.ts';
  import { handleKey } from './keys.ts';
  import ModeButtons from './ModeButtons.svelte';
  import { mainPointer, sidePointer } from './mouse.ts';
  import { dragging } from './drags.svelte.ts';
  import { pencil, pencilPreview } from './pencil.svelte.ts';
  import { rope } from './rope.svelte.ts';
  import { MAIN_LAYERS, SIDE_LAYERS, type MainLayer, type SideLayer } from '../view/style.ts';
  import { chooseFile, EXAMPLES, loaded, loadExample, loadFile } from './files.svelte.ts';
  import { app } from './store.svelte.ts';
  import View from './View.svelte';

  const design = $derived(app.state.design);
  /** The group shown in the side view. */
  let shownGroup = $state('');
  $effect(() => {
    if (design && !design.groups.has(shownGroup)) shownGroup = design.groups.keys().next().value ?? '';
  });

  // apart from the state, which changes with every edit, so that what they show is drawn again only when they change
  const selectedHelices = $derived(app.state.selectedHelices);
  const selection = $derived(app.state.selection);
  const scene: MainScene | undefined = $derived(design ? { design, places: placeHelices(design, settings.onlyDisplaySelectedHelices ? selectedHelices : undefined), settings } : undefined);

  const mainClicks = mainPointer(() => scene, () => shownGroup);
  const sideClicks = sidePointer(() => shownGroup);

  /** Strands are drawn in batches, so that the GPU gets fewer, larger buffers. */
  const BATCH = 250;
  function drawMain(canvas: LayerCanvas<MainLayer>) {
    const s = scene;
    if (!s) return;
    canvas.show((d) => drawHelices(d, s, selectedHelices));
    canvas.show((d) => { drawMismatches(d, s); drawDomainNameMismatches(d, s); drawUnpairedInsertionsDeletions(d, s); });
    canvas.show((d) => drawBasePairs(d, s));
    for (let start = 0; start < s.design.strands.length; start += BATCH) {
      const strands = s.design.strands.slice(start, start + BATCH);
      // apart, so that changing what else is shown doesn't draw the strands again
      canvas.show((d) => drawStrands(d, s, strands));
      canvas.show((d) => drawModifications(d, s, strands));
      canvas.show((d) => drawNames(d, s, strands));
    }
    canvas.show((d) => drawSelection(d, s, selection));
    // above all strands, as in the Dart version
    canvas.show((d) => drawDna(d, s, s.design.strands));
    canvas.show((d) => drawLengths(d, s, s.design.strands));
    canvas.show((d) => drawSliceBar(d, s, shownGroup));
    canvas.show((d) => { if (dragging.preview) drawPreview(d, s, dragging.preview); });
    canvas.show((d) => { const preview = pencilPreview(s); if (preview) drawPreview(d, s, preview); });
    canvas.show((d) => drawRope(d, rope.corners, rope.pointer));
  }
  function drawSideView(canvas: LayerCanvas<SideLayer>) {
    if (!design) return;
    const d0 = design, g = shownGroup;
    canvas.show((d) => drawSide(d, d0, g, selectedHelices, settings));
    canvas.show((d) => { if (app.state.editModes.has('pencil') && pencil.side) drawSidePencil(d, d0, g, pencil.side); });
  }

  $effect(() => { document.title = loaded.filename ?? 'scadnano'; });

  type Flag = { [K in keyof ViewSettings]: ViewSettings[K] extends boolean ? K : never }[keyof ViewSettings];
  /** The View menu's checkboxes, in groups between separators. */
  const VIEW_OPTIONS: [Flag, string][][] = [
    [
      ['showDna', 'Show DNA'],
      ['displayReverseDnaRightSideUp', 'Show reverse DNA right side up'],
      ['showStrandNames', 'Show strand names'],
      ['showStrandLabels', 'Show strand labels'],
      ['showDomainNames', 'Show domain names'],
      ['showDomainLabels', 'Show domain labels'],
      ['showLoopoutExtensionLengths', 'Show loopout and extension lengths'],
    ],
    [
      ['showModifications', 'Show modifications'],
      ['showModificationConnectors', 'Show modification connectors'],
    ],
    [
      ['showMismatches', 'Show DNA mismatches'],
      ['showDomainNameMismatches', 'Show domain name mismatches'],
      ['showUnpairedInsertionDeletions', 'Show unpaired insertions and deletions'],
      ['showBasePairsWithMismatches', 'Show base pairs that mismatch'],
    ],
    [
      ['displayMajorTickOffsets', 'Show offsets of major ticks'],
      ['displayMajorTickOffsetsOnlyFirstHelix', '… only on the first helix'],
      ['displayMajorTickWidths', 'Show widths between major ticks'],
      ['displayMajorTickWidthsAllHelices', '… on all helices'],
    ],
    [
      ['showHelixCircles', 'Show helix circles in the main view'],
      ['onlyDisplaySelectedHelices', 'Show only the selected helices'],
      ['showGridCoordinatesSideView', 'Show grid coordinates in the side view'],
      ['showAxisArrows', 'Show axis arrows'],
      ['showSliceBar', 'Show slice bar'],
      ['retainStrandColorOnSelection', 'Keep the color of selected strands'],
    ],
  ];
  const BASE_PAIRS: [BasePairDisplay, string][] = [['none', 'none'], ['lines', 'lines'], ['rectangle', 'rectangles']];

  /** Text dragged into a field, which the browser puts there. */
  const isTextForField = (event: DragEvent) =>
    event.target instanceof Element && !!event.target.closest('input, textarea') && !event.dataTransfer?.types.includes('Files');
  function ondragover(event: DragEvent) {
    if (isTextForField(event)) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
  }
  function ondrop(event: DragEvent) {
    if (isTextForField(event)) return;
    event.preventDefault();
    const files = event.dataTransfer?.files;
    if (!files || files.length === 0) return;
    if (files.length > 1) { alert('More than one file dropped! Please drop only one .sc, .dna, or .json file.'); return; }
    const file = files[0]!;
    if (!/\.(sc|dna|json)$/i.test(file.name)) { alert(`${file.name} is not a .sc, .dna, or .json file.`); return; }
    if (design && !confirm('Are you sure you want to replace the current design?')) return;
    void loadFile(file);
  }
  function onkeydown(event: KeyboardEvent) {
    const isBusy = dialogs.open || contextMenu.open;
    if ((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 'o') {
      // always, because the browser would open the file in place of the app
      event.preventDefault();
      if (!isBusy) chooseFile();
    } else if (!isBusy && design && handleKey(event, shownGroup)) {
      event.preventDefault();
    }
  }

  /** Side pane width, as a part of the window, as the Dart version's separator. */
  let sideWidth = $state(10);
  function dragSeparator(event: PointerEvent) {
    const separator = event.currentTarget as HTMLElement, parent = separator.parentElement!;
    separator.setPointerCapture(event.pointerId);
    const move = (e: PointerEvent) => {
      const rect = parent.getBoundingClientRect();
      sideWidth = Math.min(90, Math.max(2, (e.clientX - rect.left) / rect.width * 100));
    };
    separator.addEventListener('pointermove', move);
    // also when the drag is cancelled, e.g. by switching to another window
    separator.addEventListener('lostpointercapture', () => separator.removeEventListener('pointermove', move), { once: true });
  }
</script>

<svelte:window {onkeydown} {ondragover} {ondrop} />

<Menubar.Root class="menu-bar">
  <b>scadnano</b>
  <Menubar.Menu>
    <Menubar.Trigger class="menu-title">File</Menubar.Trigger>
    <Menubar.Content class="menu" align="start">
      <Menubar.Item class="menu-item" onSelect={chooseFile}><span>📂 Open…</span><span class="shortcut">Ctrl+O</span></Menubar.Item>
      <Menubar.Sub>
        <Menubar.SubTrigger class="menu-item"><span>📄 Load example</span><span class="shortcut">▸</span></Menubar.SubTrigger>
        <Menubar.SubContent class="menu">
          {#each EXAMPLES as name}
            <Menubar.Item class="menu-item" onSelect={() => loadExample(name)}>{name}</Menubar.Item>
          {/each}
        </Menubar.SubContent>
      </Menubar.Sub>
    </Menubar.Content>
  </Menubar.Menu>
  <Menubar.Menu>
    <Menubar.Trigger class="menu-title">Edit</Menubar.Trigger>
    <Menubar.Content class="menu" align="start">
      <Menubar.Item class="menu-item" disabled={app.state.undoRedo.undo.length === 0} onSelect={() => app.dispatch({ type: 'undo', times: 1 })}>
        <span>Undo</span><span class="shortcut">Ctrl+Z</span>
      </Menubar.Item>
      <Menubar.Item class="menu-item" disabled={app.state.undoRedo.redo.length === 0} onSelect={() => app.dispatch({ type: 'redo', times: 1 })}>
        <span>Redo</span><span class="shortcut">Ctrl+Shift+Z</span>
      </Menubar.Item>
      <Menubar.Separator class="menu-separator" />
      <Menubar.CheckboxItem class="menu-item" closeOnSelect={false}
        bind:checked={() => settings.dynamicallyUpdateHelices, (value) => { settings.dynamicallyUpdateHelices = value; }}
        title="Dropping strands past the ends of helices makes the helices longer.">
        {#snippet children({ checked })}<span><span class="check">{checked ? '✓' : ''}</span>Dynamically update helices</span>{/snippet}
      </Menubar.CheckboxItem>
      <Menubar.CheckboxItem class="menu-item" closeOnSelect={false}
        bind:checked={() => settings.selectionBoxIntersection, (value) => { settings.selectionBoxIntersection = value; }}
        title="Selection boxes and ropes select also what is only partly inside them, not just what is entirely inside.">
        {#snippet children({ checked })}<span><span class="check">{checked ? '✓' : ''}</span>Selection box intersection</span>{/snippet}
      </Menubar.CheckboxItem>
    </Menubar.Content>
  </Menubar.Menu>
  <Menubar.Menu>
    <Menubar.Trigger class="menu-title">View</Menubar.Trigger>
    <Menubar.Content class="menu" align="start">
      {#each VIEW_OPTIONS as options, i}
        {#if i > 0}<Menubar.Separator class="menu-separator" />{/if}
        {#each options as [key, label]}
          <Menubar.CheckboxItem class="menu-item" closeOnSelect={false}
            bind:checked={() => settings[key], (value) => { settings[key] = value; }}>
            {#snippet children({ checked })}<span><span class="check">{checked ? '✓' : ''}</span>{label}</span>{/snippet}
          </Menubar.CheckboxItem>
        {/each}
        {#if i === 0}
          <Menubar.Sub>
            <Menubar.SubTrigger class="menu-item"><span><span class="check"></span>Base pairs</span><span class="shortcut">▸</span></Menubar.SubTrigger>
            <Menubar.SubContent class="menu">
              <Menubar.RadioGroup bind:value={() => settings.basePairDisplay, (value) => { settings.basePairDisplay = value as BasePairDisplay; }}>
                {#each BASE_PAIRS as [value, label]}
                  <Menubar.RadioItem class="menu-item" {value} closeOnSelect={false}>
                    {#snippet children({ checked })}<span><span class="check">{checked ? '●' : ''}</span>{label}</span>{/snippet}
                  </Menubar.RadioItem>
                {/each}
              </Menubar.RadioGroup>
            </Menubar.SubContent>
          </Menubar.Sub>
        {/if}
      {/each}
    </Menubar.Content>
  </Menubar.Menu>
</Menubar.Root>

{#if !design || loaded.error}
  <div class="message">
    {#if loaded.error}<pre>{loaded.error}</pre>
    {:else}<p>No design loaded. Open a .sc file (File → Open, Ctrl+O), drop one here, or load an example from the File menu.</p>{/if}
  </div>
{:else}
  <div class="panes">
    <div class="side" style:width="{sideWidth}%">
      {#if design.groups.size > 1}
        <select class="group" bind:value={shownGroup} title="Group shown in the side view">
          {#each [...design.groups.keys()] as name}<option>{name}</option>{/each}
        </select>
      {/if}
      <View styles={SIDE_LAYERS} draw={drawSideView} fitWhen={[loaded.count, shownGroup]} pointer={sideClicks} />
      {#if settings.showAxisArrows}<AxisArrows view="side" />{/if}
    </div>
    <div class="separator" role="separator" onpointerdown={dragSeparator}></div>
    <div class="main">
      <View styles={MAIN_LAYERS} draw={drawMain} fitWhen={loaded.count} pointer={mainClicks} />
      {#if settings.showAxisArrows}<AxisArrows view="main" />{/if}
    </div>
    <ModeButtons />
  </div>
  <footer>{loaded.filename}</footer>
{/if}

{#key contextMenu.open}{#if contextMenu.open}<ContextMenu menu={contextMenu.open} />{/if}{/key}
{#key dialogs.open}{#if dialogs.open}<Dialog dialog={dialogs.open} />{/if}{/key}

<style>
  .panes { display: flex; flex: 1; min-height: 0; }
  .side { position: relative; min-width: 0; }
  .main { position: relative; flex: 1; min-width: 0; }
  .separator { width: 15px; background: gray; cursor: col-resize; flex: none; }
  .group { position: absolute; top: 4px; left: 4px; z-index: 1; max-width: calc(100% - 8px); }
  footer { height: 24px; padding: 0 5px; line-height: 24px; background: #eee; white-space: nowrap; overflow: hidden; }
  .message { flex: 1; padding: 10px; background: #eee; color: darkred; overflow: auto; }
  .message pre { white-space: pre-wrap; }
</style>
