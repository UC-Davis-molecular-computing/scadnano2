# Plan: rewrite scadnano in TypeScript with a WebGL main view

Status: draft, December 2026. The Phase 0 prototypes are built and measured on one laptop. Phase 1 has ported every edit except autostaple, and Phase 2 shows designs as the Dart version does; selecting and simple edits with the mouse work, and drags are next.

## Goal

Make scadnano smooth on designs about 20 times larger than `very_large_origami` (about 1 million bases), without losing the features people rely on or changing the `.sc` file format.

**Proposed approach:** a new TypeScript app that ports the existing state logic and tests, uses Svelte for menus, dialogs and side panels and to track what must be redrawn, and draws the design with three.js. The current app stays live until the new one can replace it.

**First step, mostly done:** small prototypes, to choose the WebGL library and confirm the speed before committing to the rest. See "Results" under Phase 0.

## Why

Measured on v0.22.0 with `very_large_origami` (801 strands, 51,200 bases) and a copy 4 times larger. These are single runs on one laptop (Intel Arc graphics, headless Chrome). The canvas and WebGL rows are simplified drawings of the same design, not scadnano itself.

| Fully zoomed out | Original | 4x larger |
|---|---|---|
| Current SVG, panning, no DNA (95th percentile frame) | 67 ms | 183 ms |
| Current SVG, panning, DNA as live text (95th percentile frame) | about 1,400 ms | not run |
| Canvas 2D, DNA shown (median frame) | 217 ms | 1,150 ms |
| WebGL, DNA letters only (median frame) | 17 ms | 17 ms |

- Rendering is the main problem. A 40-step pan with DNA shown used about 12 ms of JavaScript in total.
- Rendering is not the only problem. The first click on a strand used about 205 ms of JavaScript, or 685 ms at 4x. How much of that is React and how much is reducer and state code is unknown.
- WebGL also drew 1,000,000 plain rectangles at 60 fps.

## Architecture

| Part | Contents | Must not contain |
|---|---|---|
| **Core** | State, actions and reducers (Redux and Immer), undo, file formats, geometry, picking | React or Svelte, graphics library, DOM |
| **Renderer** | One class that turns state into WebGL drawing | Menus and dialogs, design-editing logic |
| **Interface** | Svelte menus, dialogs, side panels, context menus | Per-strand components for the main view, because one component per domain was too slow in Phase 0 |

- **Picking** uses geometry from the core: a grid index finds the few shapes near the mouse, then an exact test picks one. In a test with 1,000,000 shapes this took about 0.001 ms per lookup. Box and rope select use the same index.
- **Mouse events** go through one listener, which finds what is under the mouse once and passes it to a small handler for the current tool.
- **Updates** rely on immutable state: if a strand object is unchanged, its cached shapes are reused.
- **SVG export** is written from the same shape data, so it doesn't depend on what is on screen.

### State management: Redux and Immer

- **Redux Toolkit** provides the store, middleware and DevTools. It works without React. One Svelte `$state.raw` variable always holds the current state, so code can read `app.state.design.helices`, and `$derived` picks out the parts that a drawing depends on.
- **Immer**, which Redux Toolkit includes, writes the reducers. It plays the role of `rebuild` in `built_value`, but works on plain TypeScript objects.
- **To avoid lock-in:**
  - Reducers are plain functions, `(state, action) => state`, that don't depend on Redux.
  - The interface and renderer use our own small module to read state and dispatch actions, and never import Redux directly. Replacing Redux would then mostly mean changing that module and the middleware.
- **Actions** are plain objects with a string `type`, listed in one TypeScript union so that a misspelled type is a compile error.
- **State** is plain readonly objects and arrays. Large lookup maps, such as strand ID to strand, are built from it and kept outside it, because changing one entry copies the whole map.
- **To keep it fast on large designs:**
  - Limit or turn off Redux Toolkit's development-only checks for mutated and non-serializable state, which walk through the whole state.
  - Keep DevTools off by default for large designs, because it sends a copy of the state to the browser extension.
  - Measure Immer on edits to thousands of strands and on loading (it freezes new state). If needed, write those few reducers by hand or turn freezing off.

---

## Phase 0: prototypes

### Libraries

npm figures were checked in December 2026.

| Library | What it offers | Main concern | Plan |
|---|---|---|---|
| **deck.gl** 10.0 | Layers drawn from data arrays; thick paths, text and picking included; documented as smooth up to about 1M items for basic layers | By default, changing a layer's data recalculates all of that layer's buffers. Partial updates use `_dataDiff`, which is marked experimental. Curves must be split into segments | **Prototype A** |
| **PixiJS** 8.24 | 2D library with Bézier curves, bitmap text and fast particle containers | It manages a tree of objects, so batching at our scale is up to us | **Prototype B** |
| **Threlte** 8.7 (Svelte + three.js) | Describes a WebGL scene with Svelte components, with no virtual DOM; about 170,000 weekly downloads; latest release November 2026. Its `<Instance>` component draws many similar shapes together | 3D-oriented. Unknown how it copes with tens of thousands of components. Thick lines and text need extra pieces | **Prototype C** |
| **react-three-fiber** 9.8 | The same idea for React, and the most widely used: about 9.5M weekly downloads | React's virtual DOM cost for each component | Don't prototype; Threlte tests the idea without that cost |
| **solid-three** 0.2 | The same idea for SolidJS | Latest stable release is from May 2023, the newest prerelease is from August 2025, and it has about 150 weekly downloads | Don't prototype |
| **@pixi/react** 9.0 | PixiJS objects as React components | One component per strand may bring back the React overhead | Optional variant of B |
| Konva, Two.js, Leafer | Friendly 2D object models | Konva draws with Canvas 2D, which was too slow in our test when every letter was drawn. Two.js and Leafer were not evaluated | Don't prototype |
| regl | Thin wrapper over WebGL | We would be writing our own framework | Fallback for one custom layer |

Prototype C answers a different question from A and B: can a reactive framework with no virtual DOM manage one component per domain and still be fast? `solid-three` would test the same idea for SolidJS, but it is too inactive to depend on.

Prototype C tries two versions:

1. One `<Instance>` component per domain, so an edit should update only the shapes that changed.
2. One component per kind of shape, fed by arrays, if the first version is too slow.

### What each prototype does

All prototypes share one test harness, one scene generator, one state store and one `pick` function. Only the renderer differs, so the comparison is fair and the shared code can seed the real core.

**Included:**

1. Load a `.sc` file.
2. Draw helices with tick marks, domains, 5'/3' ends, crossovers, loopouts and DNA letters.
3. Pan and zoom.
4. Click to select a strand, with a highlight. Box select.
5. Drag selected strands to another helix, with a live preview.
6. Nick a strand, then undo and redo.
7. Draw one rotated helix group, since groups can have their own rotation.

**Left out:** menus, dialogs, side view, modifications, exports, insertions and deletions.

### Test designs

| Size | Strands | Domains | Crossovers | Bases |
|---|---|---|---|---|
| 1x (`very_large_origami`) | 801 | 2,361 | 1,560 | 51,200 |
| 4x | 3,204 | 9,444 | 6,240 | 204,800 |
| 20x | 16,020 | 47,220 | 31,200 | 1,024,000 |

`very_large_origami` has no loopouts, so the generator adds some. Copies of one origami are realistic: large files are usually several variants of a design in one file.

### Measurements and proposed targets

| Measurement | Target at 4x | Target at 20x |
|---|---|---|
| Pan and zoom, DNA shown, 95th percentile frame | 20 ms | 20 ms |
| Dragging one strand, 95th percentile frame | 20 ms | 33 ms |
| Click to visible highlight | 50 ms | 100 ms |
| Nick or undo to visible result | 50 ms | 100 ms |
| Dragging 1,000 selected strands, 95th percentile frame | 33 ms | 50 ms |
| File load to first drawing | 2 s | 5 s |

For comparison, the current app took about 11 s to load the 4x design.

Also record memory use, download size, renderer code size, sharpness of text and curves at several zoom levels, and any workarounds needed.

Each timing is repeated at least 5 times, one run at a time, on:

- the laptop used above, and an older machine with basic integrated graphics
- Chrome and Firefox, plus Safari if a Mac is available

JavaScript time is reported separately for reducers, scene building and the library, to answer the open question about the 205 ms click.

### Order of work

1. Shared harness, scene generator, store and `pick`.
2. Prototypes A and B at all three sizes.
3. Prototype C. Build it even if A or B meets every target, because it also informs the choice between React and Svelte.
4. A short results table, with all prototypes available to try by hand.

### Decision

- **One meets the targets:** use it.
- **Several do:** choose the one with the simplest renderer code and fewest workarounds, not the fastest.
- **One fails only on letters or edits:** try a single custom layer for that part before rejecting the library.
- **Threlte is chosen:** use Svelte instead of React for the menus, dialogs and side panels too, so the app has one framework. Bits UI was tried for the menus and works well (see "Menus" below).
- **None do:** stop and reconsider. The cost so far is only the prototypes.

### Results (December 2026)

**Recommendation: three.js as the graphics library.** three.js and both PixiJS versions met all the targets in the median. PixiJS with curves in the shader was about as fast and slightly smaller (179 lines of renderer and shader code, against 213), so it is a sound fallback. three.js is preferred because it was the fastest or nearly so at most edits, and because all the larger feature tests below were built on it. The framework is decided below.

Medians of 5 rounds at 20x, in Chrome on the laptop above. deck.gl and `<Instance>` were timed in a separate, slower session, so compare them only roughly with the others.

| | three.js | Threlte, arrays | PixiJS, curves in the shader | PixiJS, first version | deck.gl | Threlte, one `<Instance>` per domain |
|---|---|---|---|---|---|---|
| Full frame, zoomed out | 13 ms | 16 ms | 19 ms | 20 ms | 19 ms | 19 ms |
| Click to highlight | 14 ms | 15 ms | 19 ms | 23 ms | 23 ms | 22 ms |
| Nick | 16 ms | 17 ms | 22 ms | 27 ms | 51 ms | 28 ms |
| Drop 1,000 strands | 79 ms | 84 ms | 73 ms | 234 ms | 358 ms | 241 ms |
| First load | 0.9 s | 0.9 s | 0.9 s | 1.0 s | 2.4 s | 4.8 s |
| JavaScript memory | 105 MB | 110 MB | 105 MB | 219 MB | 324 MB | 693 MB |
| Download, compressed | 144 KB | about 224 KB | 120 KB | 142 KB | 580 KB | 418 KB |

- **deck.gl** missed one target: first load at 4x took 2.3 s, against 2 s.
- **Threlte with arrays** met every target except in one of two sessions, when panning close up at 20x took 33 ms per frame, against 20 ms.
- **One component per domain** is not worth it: panning at 20x took 33 ms per frame, and it used the most memory. Components should each draw a large batch.
- 20x is close to this laptop's limit: some rounds had slow panning in every version.

**Not tested yet:** Safari and an older machine. Firefox was tested later, with the chosen design (see below).

#### Which way to track changes

Plain three.js, three.js with Preact Signals, and Svelte with Threlte were compared by adding six real features: modifications; names and labels; "only show selected helices"; the side view; base pairs and mismatches; and insertions and deletions. AI agents wrote five complete versions of each. The code is in `growth/` of the scadnano-prototypes repository.

| Median of five versions, 4x | Plain three.js | Signals | Threlte |
|---|---|---|---|
| Lines of code (range) | 356 (321-524) | 365 (312-408) | 436 (407-516) |
| Nick | 24 ms | 25 ms | 26 ms |
| Select one strand | 15 ms | 19 ms | 16 ms |
| Move 100 strands | 130 ms | 119 ms | 141 ms |
| Pan, per frame | 18 ms | 19 ms | 20 ms |

- **Speed and bugs don't decide it.** The timing differences are small compared with the variation between versions. A test comparing 5,250 random actions with a full redraw found no stale drawings in any version. That doesn't prove the approaches are equally safe: the features were few, and the developers had an exact specification.
- **Immutable state helped all three**, because each could find what changed with `===`.
- **Redrawing everything** after each action took about 160 ms for a nick at 4x. That is too slow for edits, but fine for changing a setting.

**Decision: Svelte for the whole app, without Threlte.** Svelte's `$state`, `$derived` and `$effect` do the same job as Signals, so one library covers both the menus and the main view. Our own code creates the three.js meshes. With large batches that is little work, so Threlte adds little.

This combination was then built with all six features (`growth/variants/svelte-a/` in scadnano-prototypes): 371 lines, no stale drawings in 10,500 random actions, and about as fast at 4x as the other approaches, timed again in the same session.

| All six features at 20x, all text shown | Time | Target |
|---|---|---|
| Nick | 35-38 ms | 100 ms |
| Select one strand | 16-18 ms | 100 ms |
| Load, without reading the file | 1.1-1.4 s | 5 s |
| Pan, per frame, fully zoomed out | 11-16 ms | 20 ms |
| Pan, per frame, closer up | 7-10 ms | 20 ms |

Panning was too slow at first (21-41 ms zoomed out, depending on the run) whichever way changes were tracked. Two changes in the renderer fixed it:

- **Hide what is too small to see:** text smaller than 3 pixels, and base pairs, mismatches, deletions and modification connectors when a base is smaller than 2 pixels. The zoomed-out picture is also clearer without them.
- **Skip GPU buffers that are entirely off screen.**

Hidden buffers are only sent to the GPU when they first appear, which took one frame of about 50 ms when zooming in to where text appears. Larger edits still take a while at 20x: moving 100 strands 0.6-0.8 s, and turning on DNA 0.4-0.5 s.

**Firefox** (162, December 2026) passes the same tests: all 17 pictures, 4,500 random actions, and the edge case, mouse and menu tests, with no changes to the drawing or menu code. Timed in turn with Chrome at 20x:

| 20x | Chrome | Firefox |
|---|---|---|
| Load, without reading the file | 0.8-1.2 s | 1.3-1.6 s |
| Nick | 29-41 ms | 33-40 ms |
| Select one strand | 12-26 ms | 14-17 ms |
| Move 100 strands | 0.4-0.5 s | 0.4 s |
| Pan, fully zoomed out | 9-15 ms | **17-23 ms (target 20 ms)** |
| Pan, DNA letters 2 pixels high or more | 5-15 ms | 8-14 ms |

An independent review found no memory leaks, and some problems where Svelte meets the code around it. These rules avoid them, and belong in one small shared helper:

- Create `$derived` values inside the renderer's own `$effect.root`. Otherwise they stop updating when the component that created the renderer is removed.
- Draw only from the store or an animation frame, never from inside an effect or component. Svelte 6 is announced to change how `flushSync()` works there.
- Catch and report errors in each drawing function. Otherwise one bad strand also stops unrelated drawings from updating.

`growth/svelte-edges.mjs` in scadnano-prototypes tests the first and third.

### Menus: Svelte with Bits UI

`menus/` in scadnano-prototypes has parts of the real Edit and View menus, a right-click menu for strands, and two dialogs, connected to the same store as the WebGL drawing. **Bits UI works well for this, and is the recommended library.** It provides submenus, checkboxes, arrow keys, finding an item by typing, and keeping menus on screen.

- **Speed at 20x:** opening the View menu takes about 10 ms (up to 48 ms the first time) and a list of 100 undo steps about 30 ms. Having menus adds under 0.5 ms to an action.
- **Code:** the Modifications submenu is 13 lines (36 in Dart) and the DNA submenu 8 (30 in Dart).
- **Download size:** Bits UI adds about 40 KB compressed.
- **Tests:** 57 checks with a real mouse and keyboard pass. An independent review found six problems, all now fixed and checked.

Rules that came out of it:

- **Number boxes inside menus need care.** Bits UI moves the focus to whatever the mouse is over, so keys meant for the box could reach the drawing, and Delete then deleted strands. One small shared function (`typing.ts`) prevents it.
- **Decide about keyboard shortcuts in one place.** At each key press, ignore shortcuts if the user is in a text box, menu or dialog. The current app must instead turn shortcuts off around every dialog.
- **Create a dialog's form anew each time it opens,** so that changes to the design can't overwrite half-typed text.
- **Describe each command once** (label, shortcut, when it is possible, action), for both the menu and the keyboard.

Not tried yet: opening files from a menu, dialogs with many dependent fields, the side panel, and screen readers.

#### Designs to keep

- Give each GPU buffer about 250 strands, chosen by strand ID, so that adding or deleting a strand doesn't move others between buffers.
- Divide base pairs and mismatches by helix, not by strand, so both strands of a pair are in the same group.
- Compute curves in the shader. This made PixiJS about 3 times faster at dropping 1,000 strands.
- Hide text and marks too small to see, and skip GPU buffers that are off screen (see above).
- Keep the random-action test against a full redraw (`growth/acceptance/` in scadnano-prototypes) for the real renderer.
- `tsc` doesn't check `.svelte` files, so run `svelte-check` too.

---

## Phase 1: core

- Port state, actions and reducers to TypeScript: about 27,000 handwritten lines, currently in `scadnano_state_actions` and `scadnano_reducers`.
- Port the tests first where practical. There are 496 cases, most covering this logic.
- Add comparison tests: apply the same actions in the old and new apps and compare the resulting `.sc` files.
- Check that every example design loads and saves equivalently, and that files still work with the Python package.
- Replace `built_value` with plain readonly TypeScript types and Immer. This removes about 61,000 lines of generated code.

**Done when** ported tests pass and comparison tests agree on all example designs.

**So far:** design data, reading and writing `.sc` files, nick, ligate, crossovers, moving crossovers and loopouts to other strands, selecting, moving, copying, pasting and deleting strands, deleting parts of strands, insertions, deletions, loopouts and extensions, moving domains and their ends, assigning and removing DNA, naming domains after bound domains, modifications, names, labels and colors, scaffolds, vendor fields, converting extensions to domains, drawing new strands, joining ends by several crossovers at once, mirroring strands, adding and removing helices, helix offsets, major ticks, rolls (also fitted to crossovers), indices and positions, adding, changing and removing groups, grids, moving helices to other groups, geometry, undo and redo, with their tests. Loading, saving and random edits agree with the Dart version on all example designs, except where the Dart version has a bug; `test/compare/intendedDifferences.ts` lists these. Edits use readonly types and spread. Immer and Redux Toolkit are not added yet.

**Still to port:** autostaple, from the Dart version's `Design.autostaple()` (itself translated from cadnano2, and also in the Python package), compared with Dart like the other edits. It comes after the read-only view.

**Next:** settings, then the first page with the WebGL view. Dragging helix groups and the free ends of extensions comes with the view.

## Phase 2: usable editor

- Main view with three.js, side view, and all edit and select modes.
- Core editing: create, move, copy, paste, delete, nick, ligate, crossovers, loopouts, extensions, insertions and deletions.
- Open, save, undo, redo, keyboard shortcuts and saving in the browser.
- Browser tests for mouse behavior. The current view has little test coverage, so expected behavior must come from using the old app.

**Done when** you can create and edit a typical origami without going back to the old app.

**Progress.** The app shows a loaded design read-only, in Svelte with three.js:
- the main view: helices, strands, crossovers, loopouts, extensions, insertions, deletions, DNA, modifications, names and labels of strands and their parts, lengths of loopouts and extensions, base pairs as lines or rectangles, the stars for DNA mismatches, domain name mismatches and unpaired insertions and deletions, widths between major ticks, and the slice bar;
- the selection, as the Dart version shows it: selected strands and parts pink and wider, or in their own color, and selected helices pink in both views;
- the side view, with grid coordinates and the backbone angles at the slice bar;
- the axis arrows of both views;
- File → Open, examples, dropping a file, panning and zooming, and a View menu with the display settings, at the Dart version's defaults.

It was compared by eye with the Dart app on the examples. Known differences:
- **Drawing order.** Parts of strands are drawn in layers for the whole design (lines, then crossovers, then ends, ...), while the Dart version draws strand by strand. Where two strands overlap, a part of the earlier one can therefore be on top, for example its crossover over a later strand's line.
- **Large text.** Letters come from a texture of 60-pixel letters, so text that is much larger on screen is soft. Distance-field letters would fix that if it matters.
- **Zoom limits.** They are 0.01 to 20 pixels per unit. svg-pan-zoom's limits are relative to the zoom before the last fit.
- **Selection.** Selected parts are drawn again on top of the others, so that selecting redraws only them. A selected crossover therefore shows a little of its strand's color under the pink. A selected modification's text turns pink; the Dart version's wide pink outline covers the letters.

**Editing with the mouse** has started:
- the select-mode and edit-mode buttons right of the main view, with the Dart version's icons, and their keys (s, r, p, n, l, i, d, m, and Alt with a letter for select modes);
- clicking selects the top part under the pointer that the select modes allow: alone, or added with Shift, or toggled with Ctrl or Cmd. Shift or Ctrl and a drag draw a selection box, which selects what is entirely inside it, or helices in the side view. Shift or Ctrl and a click on a helix circle select the helix, in both views;
- nick, ligate, insertion and deletion by clicking, Ctrl+click adding an insertion or deletion on all helices of the group;
- Esc, Delete, undo and redo (Ctrl+Z, Ctrl+Shift+Z, Ctrl+Y), and select all (Ctrl+A, with Shift only in the group shown in the side view);
- dragging, in the select modes, the selected strands (to other offsets, helices, groups, or the other direction), domains, ends of domains, and free ends of extensions, with a preview that is gray where they can't go; dragging the slice bar in any mode. An Edit menu has undo, redo and "Dynamically update helices". The differences from the Dart version are listed at the top of src/app/drags.svelte.ts: mainly, pressing a part that is not selected selects only it, a drag starts after 4 pixels, nothing jumps to the pointer, and Escape stops every drag.

Tests: Vitest runs the design and edit tests in Node, and the view tests in headless Chrome through Playwright, with the installed Chrome (`npm test` runs both, in about 8 seconds). The view tests check what the drawing functions draw, picking of text, the canvas's clicks, pans, selection boxes and wheel, the mode buttons, and the whole app with real clicks and keys. The mouse and key handlers are also tested in Node. Each set was checked by breaking the code on purpose and seeing a test fail.

Picking tests every shape of every strand, which takes well under a millisecond for the examples; the grid index from Phase 0 can come in if large designs need it. Differences from the Dart version, where it has bugs:
- A plain click on a strand or domain selects only it. The Dart version adds it to the selection, though its code means to select only it.
- Shift or Ctrl and a click on a helix circle works in the select mode too, where in the Dart version the selection box takes the click.
- A click selects the top part that can be selected, so in the domain mode a click on a domain's first or last base selects the domain; in the Dart version the end, hidden there, takes the click.

- the pencil: dragging along an empty row draws a strand; a click on a strand end, then on one of the other kind, adds a crossover; a click on the end of a domain next to a crossover or loopout, then on a strand end, moves it there; a click on a faint crossover between helices next to each other adds it; in the side view, a click adds a helix at the free grid position or removes the helix under it. The differences from the Dart version are listed at the top of src/app/pencil.svelte.ts.

- rope select: with Shift or Ctrl held, clicks add the corners of a polygon, and releasing the key selects what is inside. "Selection box intersection" in the Edit menu makes boxes and ropes select also what is only partly inside. The differences from the Dart version are listed at the top of src/app/rope.svelte.ts.

- moving helix groups: Shift or Ctrl and a drag in the main view moves the group shown in the side view.

- the right-click menus of strands, their parts and helices, with their dialogs. `ask` in `src/app/dialog.svelte.ts` shows any form, so a new dialog is only its list of fields and what to do with the answers.
- what is under the pointer: what a click would select glows, as selected parts do, there is an arrow over anything that can be clicked, and tooltips in the views, menus, dialogs and mode buttons say what the Dart version's do. The differences are listed at the top of src/app/hover.svelte.ts. The View menu has the Dart version's submenus; still missing is oxView. Inverting the y-axis also inverts the positions and pitches of helix groups, which the Dart version leaves as they are. Menus are lists of items (`src/app/barMenus.ts`, `src/app/menus.ts`), drawn by one component.

- saving the design, the modes, the settings and the selected helices in the browser (`src/app/storage.svelte.ts`), so that they come back on reload, with the Dart version's options for when. The differences are listed at the top of that file.
- copying and pasting strands, with the mouse and automatically (`src/app/clipboard.svelte.ts`), and the Edit menu, except copying an image, autostaple, autobreak, and setting helix coordinates based on crossovers (see "Decide").

- saving files with Ctrl+S, as downloads, with a `*` in the title and a warning on exit while there are unsaved changes.

Files of cadnano version 2 can be opened too (`src/state/readCadnano.ts`), and keep the insertions and deletions that the Dart version loses (https://github.com/UC-Davis-molecular-computing/scadnano/issues/1246).

The Export menu has cadnano version 2 (`src/state/writeCadnano.ts`), without the wrong links that the Dart version writes (https://github.com/UC-Davis-molecular-computing/scadnano/issues/1248). It also has the DNA sequences (`src/state/exportDna.ts`), as text or as Excel files for IDT's plates.

Next: exporting SVG, oxDNA and oxView files. Saving could write to the opened file itself with the browser's File System Access API where there is one, which also says when the user cancels (https://github.com/UC-Davis-molecular-computing/scadnano/issues/619 and https://github.com/UC-Davis-molecular-computing/scadnano/issues/292).

## Phase 3: remaining features

Work through the feature list below. Each item is marked keep, drop or later before anyone builds it.

## Phase 4: beta and switch

- Publish at a separate address beside the current app, and invite a few colleagues with large designs.
- Switch when every "keep" feature is done and no data-loss bugs are open.
- Keep the old version available at its own address.

---

## Feature list (first pass)

Taken from the current menus, actions and middleware. It needs your review.

**Keep**

- All edit modes: select, rope select, pencil, nick, ligate, insertion, deletion, move group
- All select modes
- Helix groups, grids, helix rolls and geometry settings
- DNA assignment, vendor fields and modifications
- Names, labels, colors, mismatches and base pair display
- cadnano v2 import and export; oxDNA, oxView, DNA sequence and SVG export
  - When porting the oxDNA and oxView export, avoid the bugs of both versions: insertions and deletions summed by `offset` instead of `offset - min_offset`, and the roll applied at offset 0 instead of at `min_offset`, also for inserted bases and extensions (scadnano#1175, scadnano-python-package#360); and circular strands exported as linear (scadnano-python-package#351). Use the helix group's geometry where it has one, as relaxing rolls does (scadnano-python-package#361).
- Copy image, context menus, slice bar, warnings and browser storage

**Decide**

- Autobreak: the Dart app still sends the design to a server running cadnano2. Write our own instead (scadnano#1063), perhaps from a newer algorithm such as https://www.biorxiv.org/content/10.1101/2024.03.18.585609
- Embedded oxView window
- CanDo export
- Separate font size settings for each kind of label
- Exporting SVG text as separate letters for PowerPoint
- The two "set helix rolls/coordinates based on crossovers" tools

**Drop, because the new design makes them unnecessary**

- PNG caching of DNA sequences, its menu option and its export workaround
- `svg-pan-zoom` and its coordinate workarounds
- Box and rope select through the DOM
- Separate Redux stores for fast drags, unless measurements show they are needed
- The codenano export action, which no menu item or middleware uses today

## Risks

| Risk | Response |
|---|---|
| Small behaviors get lost | Comparison tests, browser tests, and a beta period with both apps available |
| Editing is slow even though drawing is fast | Edit targets are part of Phase 0 |
| Graphics library changes or is abandoned | Only the renderer knows about it |
| Redux or Immer is too slow, or no longer suits us | Reducers are plain functions, and only one module and the middleware know about Redux |
| Two apps to maintain | Only fix serious bugs in the old app once Phase 1 starts |
| WebGL missing, or its context lost | Detect it, show a clear message and redraw when it returns |

## Questions to settle

1. Is 20x (about 1 million bases) the right target, or do colleagues need more?
2. Which browsers must work? Safari support is [an open issue](https://github.com/UC-Davis-molecular-computing/scadnano/issues/135).
3. Where do the prototypes live? Decided: in their own local git repository, `scadnano-prototypes` (C:\Dropbox\git\scadnano-prototypes), beside this one, so that cloning this repository doesn't fetch them.
4. Which "Decide" features do people actually use?

## References

- [Issue 933: use Canvas instead of SVG for main view](https://github.com/UC-Davis-molecular-computing/scadnano/issues/933)
- [Issue 191: profile rendering bottleneck](https://github.com/UC-Davis-molecular-computing/scadnano/issues/191)
- [deck.gl performance guide](https://deck.gl/docs/developer-guide/performance)
- [PixiJS performance tips](https://pixijs.com/8.x/guides/concepts/performance-tips)
- [Threlte](https://threlte.xyz) and its [`<InstancedMesh>` docs](https://threlte.xyz/docs/reference/extras/instanced-mesh)
- [solid-three](https://github.com/solidjs-community/solid-three)
