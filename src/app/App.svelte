<script lang="ts">
  import { Menubar } from 'bits-ui';
  import { untrack } from 'svelte';
  import { placeHelices } from '../geometry/layout.ts';
  import { DEFAULT_GROUP_NAME } from '../state/design.ts';
  import type { LayerCanvas } from '../view/canvas.svelte.ts';
  import {
    drawBasePairs, drawDna, drawDomainNameMismatches, drawHelices, drawLengths, drawMismatches, drawModifications, drawNames,
    drawHovered, drawPreview, drawSelection, drawSliceBar, drawStrands, drawUnpairedInsertionsDeletions, type MainScene,
  } from '../view/drawMain.ts';
  import { drawRope } from '../view/drawRope.ts';
  import { drawSide, drawSidePencil } from '../view/drawSide.ts';
  import { settings } from '../view/settings.svelte.ts';
  import AxisArrows from './AxisArrows.svelte';
  import { editMenu, exportMenu, fileMenu, viewMenu } from './barMenus.ts';
  import { clipboard, hoverPaste, pasteFromClipboard, pasteText } from './clipboard.svelte.ts';
  import ContextMenu from './ContextMenu.svelte';
  import { contextMenu } from './contextMenu.svelte.ts';
  import Dialog from './Dialog.svelte';
  import { dialogs } from './dialog.svelte.ts';
  import { groupMenu } from './groupMenu.ts';
  import { helpMenu, ISSUES } from './helpMenu.ts';
  import { footerDetails, hovering } from './hover.svelte.ts';
  import { handleKey, letterOf } from './keys.ts';
  import MenuItems from './MenuItems.svelte';
  import ModeButtons from './ModeButtons.svelte';
  import NoDesign from './NoDesign.svelte';
  import Oxview from './Oxview.svelte';
  import { takeKeyboardBack } from './oxview.svelte.ts';
  import { mainPointer, sidePointer } from './mouse.ts';
  import { dragging } from './drags.svelte.ts';
  import { pencil, pencilPreview } from './pencil.svelte.ts';
  import { rope } from './rope.svelte.ts';
  import { mainLayers, SIDE_LAYERS, type MainLayer, type SideLayer } from '../view/style.ts';
  import { chooseFile, hasEdits, isUnsaved, loaded, loadFile, opened, savesToFile } from './files.svelte.ts';
  import { isWriting, reconnect, saveFile, saveFileAs, watchFile } from './openedFile.svelte.ts';
  import { storage } from './storage.svelte.ts';
  import { app } from './store.svelte.ts';
  import View from './View.svelte';

  const design = $derived(app.state.design);
  /** Whether an error covers the design. Nothing should edit it then, because that would not be seen. */
  const isCovered = $derived(!!design && loaded.error !== null);
  /** The open menu of the bar. */
  let barMenu = $state('');
  $effect(() => {
    if (!isCovered) return;
    // what was open before can still edit the design; not what opens later, such as questions about files
    untrack(() => {
      barMenu = '';
      contextMenu.open = undefined;
      dialogs.open?.answer(undefined);
    });
  });
  /** The groups before the last edit. */
  let oldGroups: readonly string[] = [];
  $effect(() => {
    if (!design) return;
    const names = [...design.groups.keys()], at = oldGroups.indexOf(settings.shownGroup);
    if (!design.groups.has(settings.shownGroup)) {
      // undoing or redoing the renaming of the group shown
      const isRenamed = at >= 0 && names.length === oldGroups.length && names.every((name, i) => i === at || name === oldGroups[i]);
      settings.shownGroup = names[isRenamed ? at : 0] ?? '';
    }
    oldGroups = names;
  });
  const shownGroup = $derived(settings.shownGroup);

  // apart from the state, which changes with every edit, so that what they show is drawn again only when they change
  const selectedHelices = $derived(app.state.selectedHelices);
  const selection = $derived(app.state.selection);
  const scene: MainScene | undefined = $derived(design ? { design, places: placeHelices(design, settings.onlyDisplaySelectedHelices ? selectedHelices : undefined, settings.invertY), settings } : undefined);

  const styles = $derived(mainLayers(settings));
  const details = $derived(settings.showDetailsInFooter && design && hovering.address ? footerDetails(design, hovering.address) : undefined);

  /** What decides which things are under the pointer, and what a click on them does. */
  const underPointer = $derived([scene, shownGroup, app.state.editModes, app.state.selectModes, pencil.pending, clipboard.pasting?.text, { ...settings }]);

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
    canvas.show((d) => { if (hovering.part && !dragging.preview) drawHovered(d, s, hovering.part, selection); });
    // above all strands, as in the Dart version
    canvas.show((d) => drawDna(d, s, s.design.strands));
    canvas.show((d) => drawLengths(d, s, s.design.strands));
    canvas.show((d) => drawSliceBar(d, s, shownGroup));
    canvas.show((d) => { if (dragging.preview) drawPreview(d, s, dragging.preview); });
    canvas.show((d) => { const preview = clipboard.pasting?.place?.preview; if (preview) drawPreview(d, s, preview); });
    canvas.show((d) => { const preview = pencilPreview(s); if (preview) drawPreview(d, s, preview); });
    canvas.show((d) => drawRope(d, rope.corners, rope.pointer));
  }
  function drawSideView(canvas: LayerCanvas<SideLayer>) {
    if (!design) return;
    const d0 = design, g = shownGroup;
    canvas.show((d) => drawSide(d, d0, g, selectedHelices, settings));
    canvas.show((d) => { if (app.state.editModes.has('pencil') && pencil.side) drawSidePencil(d, d0, g, pencil.side, settings.invertY); });
  }

  // where the pasted strands are until the pointer is in the main view
  $effect(() => hoverPaste(scene));

  $effect(() => { document.title = `${isUnsaved() ? '*' : ''}${loaded.filename ?? 'scadnano 2'}`; });

  const handle = $derived(opened.file?.handle);
  $effect(() => handle && watchFile(handle));

  /** Text dragged into a field, which the browser puts there. */
  const isTextForField = (event: DragEvent) =>
    event.target instanceof Element && !!event.target.closest('input, textarea') && !event.dataTransfer?.types.includes('Files');
  function ondragover(event: DragEvent) {
    if (isTextForField(event)) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
  }
  async function ondrop(event: DragEvent) {
    if (isTextForField(event)) return;
    event.preventDefault();
    const files = event.dataTransfer?.files;
    if (!files || files.length === 0) return;
    if (files.length > 1) { alert('More than one file dropped! Please drop only one .sc, .dna, or .json file.'); return; }
    const file = files[0]!;
    // before anything else, because the browser forgets what was dropped once this function pauses
    const item = [...event.dataTransfer!.items].find(({ kind }) => kind === 'file'), dropped = savesToFile() ? item?.getAsFileSystemHandle?.() : undefined;
    if (!/\.(sc|dna|json)$/i.test(file.name)) { alert(`${file.name} is not a .sc, .dna, or .json file.`); return; }
    const found = await dropped?.catch(() => null);
    await loadFile(file, found?.kind === 'file' ? found as FileSystemFileHandle : undefined,
      () => !design || !settings.confirmBeforeReplacingDesign || confirm('Are you sure you want to replace the current design?'));
  }
  const isInField = ({ target }: Event) => target instanceof Element && !!target.closest('input, textarea');
  /** Whether the paste that comes next is by Ctrl+Shift+V. The paste itself doesn't say. */
  let isAutopaste = false;
  /** Safari sends no paste for Ctrl+Shift+V, so the clipboard is read if none comes. */
  let noPaste: ReturnType<typeof setTimeout> | undefined;
  /** When the middle button was released last. On Linux that pastes too, though here it ends panning. */
  let middleReleased = -Infinity;
  function onpointerup(event: PointerEvent) { if (event.button === 1) middleReleased = event.timeStamp; }
  function onpaste(event: ClipboardEvent) {
    const automatic = isAutopaste;
    isAutopaste = false;
    if (dialogs.open || contextMenu.open || !design || isCovered || isInField(event)) return;
    event.preventDefault();
    if (event.timeStamp - middleReleased > 200) pasteText(event.clipboardData?.getData('text/plain') ?? '', automatic);
  }
  function onkeydown(event: KeyboardEvent) {
    const isBusy = dialogs.open || contextMenu.open;
    const isPaste = (event.ctrlKey || event.metaKey) && letterOf(event) === 'v';
    isAutopaste = isPaste && event.shiftKey;
    clearTimeout(noPaste);
    if (isAutopaste && !isBusy && design && !isCovered && !event.repeat && !isInField(event)) {
      noPaste = setTimeout(() => { if (isAutopaste && design) { isAutopaste = false; void pasteFromClipboard(true); } }, 100);
    }
    // holding the keys pastes once
    if (isPaste && event.repeat && !isBusy && !isInField(event)) event.preventDefault();
    else if ((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && letterOf(event) === 'o') {
      // always, because the browser would open the file in place of the app
      event.preventDefault();
      if (!isBusy) void chooseFile();
    } else if ((event.ctrlKey || event.metaKey) && !event.altKey && letterOf(event) === 's') {
      // the browser would save the page
      event.preventDefault();
      if (!isBusy && !event.repeat) void (event.shiftKey && savesToFile() ? saveFileAs() : saveFile());
    } else if (!isBusy && design && !isCovered && handleKey(event, shownGroup)) {
      event.preventDefault();
    } else if (design && !isCovered && !dialogs.open && (event.ctrlKey || event.metaKey) && letterOf(event) === 'a' && !isInField(event)) {
      // where it selects nothing in the design, the browser would select all text of the page
      event.preventDefault();
    }
  }

  function onbeforeunload(event: BeforeUnloadEvent) {
    const { undo, redo } = app.state.undoRedo;
    // not only because of edits before the page was opened, if the browser keeps them
    const isKept = undo.length + redo.length === 0 && settings.saveDesign !== 'never' && !storage.problem;
    if (isWriting()) event.preventDefault();
    if (settings.warnOnExitIfUnsaved && hasEdits() && !isKept && !storage.isReset) event.preventDefault();
  }

  /** Tells `resize` where the pointer is while dragging a separator, in percent of the width of what it separates. */
  const dragSeparator = (resize: (percent: number) => void) => (event: PointerEvent) => {
    const separator = event.currentTarget as HTMLElement, parent = separator.parentElement!;
    separator.setPointerCapture(event.pointerId);
    const move = (e: PointerEvent) => {
      const rect = parent.getBoundingClientRect();
      resize(Math.min(90, Math.max(2, (e.clientX - rect.left) / rect.width * 100)));
    };
    separator.addEventListener('pointermove', move);
    // also when the drag is cancelled, e.g. by switching to another window
    separator.addEventListener('lostpointercapture', () => separator.removeEventListener('pointermove', move), { once: true });
  };

  /** An error that nothing expected, which means a bug. */
  let bug: string | undefined = $state();
  function onerror(event: Event) {
    const { message, filename, error } = event as ErrorEvent;
    // harmless: something changed its size while others were told about theirs
    if (message.startsWith('ResizeObserver loop')) return;
    // of a browser extension; the message is all there is about a script from elsewhere
    if (message === 'Script error.' || filename && !filename.startsWith(location.origin) || isFromExtension(error)) return;
    bug = message;
  }
  const isFromExtension = (error: unknown) => error instanceof Error && !!error.stack?.includes('-extension://');
  const onunhandledrejection = ({ reason }: PromiseRejectionEvent) => { if (!isFromExtension(reason)) bug = `${reason}`; };
</script>

<svelte:window {onerror} {onunhandledrejection} onpointerdowncapture={takeKeyboardBack} {onbeforeunload} {onkeydown} {onpaste} {onpointerup} {ondragover} {ondrop} />

<Menubar.Root class="menu-bar" bind:value={barMenu}>
  <b title="This is a beta version, so please keep copies of your designs, and report problems with Help → Bug report.">scadnano 2 <small>beta</small></b>
  {#each [['File', fileMenu], ['Edit', editMenu], ['View', viewMenu], ['Export', exportMenu], ['Help', helpMenu]] as const as [name, items]}
    <Menubar.Menu>
      <Menubar.Trigger class="menu-title" disabled={name === 'Edit' && isCovered}>{name}</Menubar.Trigger>
      <!-- a disabled menu would still open when the pointer comes from another open one -->
      {#if name !== 'Edit' || !isCovered}<Menubar.Content class="menu" align="start"><MenuItems items={items()} /></Menubar.Content>{/if}
    </Menubar.Menu>
  {/each}
</Menubar.Root>

{#snippet fileProblem()}
  {#if opened.isLocked}
    <button class="reconnect" onclick={reconnect} title="The browser needs your permission to look at the design's file again.">Reconnect to {handle?.name}</button>
  {/if}{#if opened.problem}<span class="problem">{opened.problem}</span>{/if}
{/snippet}

{#snippet message()}
  <div class="message">
    {@render fileProblem()}
    {#if loaded.error}
      <pre>{loaded.error}</pre>
      {#if design}<button onclick={() => { loaded.error = null; }}>Back to the design</button>{/if}
    {:else}<NoDesign />{/if}
  </div>
{/snippet}

{#if !design}
  {@render message()}
{:else}
  <!-- an error covers the views, which stay where they are for the next design -->
  <div class="area">
  {#if loaded.error}{@render message()}{/if}
  <div class="panes" inert={isCovered}>
  <div class="design">
    <div class="side" style:width="{settings.sideWidthPercent}%">
      <Menubar.Root class="group-bar">
        {#if design.groups.size > 1 || shownGroup !== DEFAULT_GROUP_NAME}<b title="Helix group shown in the side view">{shownGroup}</b>{/if}
        <Menubar.Menu>
          <Menubar.Trigger class="menu-title">Group</Menubar.Trigger>
          <Menubar.Content class="menu below" align="start"><MenuItems items={groupMenu(shownGroup)} /></Menubar.Content>
        </Menubar.Menu>
      </Menubar.Root>
      <div class="view">
        <View styles={SIDE_LAYERS} draw={drawSideView} fitWhen={[loaded.fits, shownGroup, settings.invertY]} hoverWhen={underPointer} pointer={sideClicks} />
        {#if settings.showAxisArrows}<AxisArrows view="side" invertY={settings.invertY} />{/if}
      </div>
    </div>
    <div class="separator" role="separator" onpointerdown={dragSeparator((percent) => { settings.sideWidthPercent = percent; })}></div>
    <div class="main">
      <View {styles} draw={drawMain} fitWhen={[loaded.fits, settings.invertY]} hoverWhen={underPointer} pointer={mainClicks} />
      {#if settings.onlyDisplaySelectedHelices && selectedHelices.size === 0 && design.helices.size > 0}
        <p class="hidden">No helices are displayed here, because none are selected, and the option “Display only selected helices” is enabled. To display them, either
          select some helices in the side view, or disable the option in View → Helices.</p>
      {/if}
      {#if settings.showAxisArrows}<AxisArrows view="main" invertY={settings.invertY} />{/if}
    </div>
    <ModeButtons />
  </div>
  {#if settings.showOxview}
    <div class="separator" role="separator" onpointerdown={dragSeparator((percent) => { settings.oxviewWidthPercent = 100 - percent; })}></div>
    <div class="oxview" style:width="{settings.oxviewWidthPercent}%"><Oxview {design} /></div>
  {/if}
  </div>
  </div>
  <footer>{details ?? loaded.filename}{@render fileProblem()}{#if storage.problem}<span class="problem">{storage.problem}</span>{/if}</footer>
{/if}

{#if bug}
  <div class="bug">
    Something went wrong: {bug} <a href="{ISSUES}/new" target="_blank" rel="noopener">Report this problem</a>
    <button onclick={() => { bug = undefined; }}>Close</button>
  </div>
{/if}

{#key contextMenu.open}{#if contextMenu.open}<ContextMenu menu={contextMenu.open} />{/if}{/key}
{#key dialogs.open}{#if dialogs.open}<Dialog dialog={dialogs.open} />{/if}{/key}

<style>
  .area { position: relative; display: flex; flex: 1; min-height: 0; }
  .area > .message { position: absolute; inset: 0; z-index: 2; }
  .panes { display: flex; flex: 1; min-width: 0; }
  .design { display: flex; flex: 1; min-width: 0; }
  .side { display: flex; flex-direction: column; min-width: 0; }
  .view { position: relative; flex: 1; min-height: 0; }
  .hidden { position: absolute; top: 0; margin: 0; padding: 10px; max-width: 60ch; color: darkred; pointer-events: none; }
  .oxview { position: relative; }
  .main { position: relative; flex: 1; min-width: 0; }
  /* Not mid gray: Windows draws this cursor by inverting the colors under it, so that it would vanish. */
  .separator { width: 15px; background: #bbb; cursor: col-resize; flex: none; touch-action: none; }
  footer { height: 24px; padding: 0 5px; line-height: 24px; background: #eee; white-space: nowrap; overflow: hidden; }
  .reconnect { margin-left: 1em; }
  .problem { margin-left: 2em; color: darkred; }
  .bug { padding: 4px 10px; background: #fdd; color: darkred; }
  .message { flex: 1; padding: 10px; background: #eee; color: darkred; overflow: auto; }
  .message pre { white-space: pre-wrap; }
</style>
