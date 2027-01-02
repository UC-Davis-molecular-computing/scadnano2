# Plan: rewrite scadnano in TypeScript with a WebGL main view

Status, December 2026: Phases 0 to 3 are done, and Phase 4, the beta, has begun. A review compared 642 features and details of the Dart version with this one; what it found missing under "Keep" has been added, except for what is under "To decide" in Phase 4.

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
| **Core** | State, actions and reducers, undo, file formats, geometry, picking | React or Svelte, graphics library, DOM |
| **Renderer** | One class that turns state into WebGL drawing | Menus and dialogs, design-editing logic |
| **Interface** | Svelte menus, dialogs, side panels, context menus | Per-strand components for the main view, because one component per domain was too slow in Phase 0 |

- **Picking** uses geometry from the core: a grid index finds the few shapes near the mouse, then an exact test picks one. In a test with 1,000,000 shapes this took about 0.001 ms per lookup. Box and rope select use the same index.
- **Mouse events** go through one listener, which finds what is under the mouse once and passes it to a small handler for the current tool.
- **Updates** rely on immutable state: if a strand object is unchanged, its cached shapes are reused.
- **SVG export** is written from the same shape data, so it doesn't depend on what is on screen.

### State management

- **The store** is our own small module, `src/app/store.svelte.ts`: one Svelte `$state.raw` variable holds the current state, so code can read `app.state.design.helices`, and `$derived` picks out the parts that a drawing depends on.
- **Reducers** are plain functions, `(state, action) => state`, with readonly types and spread, instead of `rebuild` in `built_value`.
- **Redux Toolkit and Immer** were planned at first, but turned out not to be needed.
- **Actions** are plain objects with a string `type`, listed in one TypeScript union so that a misspelled type is a compile error.
- **State** is plain readonly objects and arrays. Large lookup maps, such as strand ID to strand, are built from it and kept outside it, because changing one entry copies the whole map.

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

Plain three.js, three.js with Preact Signals, and Svelte with Threlte were compared by adding six real features: modifications; names and labels; "only show selected helices"; the side view; base pairs and mismatches; and insertions and deletions. AI agents wrote five complete versions of each. The code is in `growth/` of scadnano-prototypes, a local repository that is not published.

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
- Replace `built_value` with plain readonly TypeScript types. This removes about 61,000 lines of generated code.

**Done when** ported tests pass and comparison tests agree on all example designs.

**So far:** design data, reading and writing `.sc` files, nick, ligate, crossovers, moving crossovers and loopouts to other strands, selecting, moving, copying, pasting and deleting strands, deleting parts of strands, insertions, deletions, loopouts and extensions, moving domains and their ends, assigning and removing DNA, naming domains after bound domains, modifications, names, labels and colors, scaffolds, vendor fields, converting extensions to domains, drawing new strands, joining ends by several crossovers at once, mirroring strands, adding and removing helices, helix offsets, major ticks, rolls (also fitted to crossovers), indices and positions, adding, changing and removing groups, grids, moving helices to other groups, geometry, undo and redo, with their tests. Loading, saving and random edits agree with the Dart version on all example designs, except where the Dart version has a bug; `test/compare/intendedDifferences.ts` lists these.

Autostaple (`src/reducers/autostaple.ts`) follows cadnano2, and `test/compare/autostaple.ts` compares it with Dart's. Its staples get the complement of the scaffold's DNA, and its insertions, which Dart's do not. The other differences are listed at the top of that file.

## Phase 2: usable editor

- Main view with three.js, side view, and all edit and select modes.
- Core editing: create, move, copy, paste, delete, nick, ligate, crossovers, loopouts, extensions, insertions and deletions.
- Open, save, undo, redo, keyboard shortcuts and saving in the browser.
- Browser tests for mouse behavior. The current view has little test coverage, so expected behavior must come from using the old app.

**Done when** you can create and edit a typical origami without going back to the old app.

**Done.** The app shows a design, in Svelte with three.js:
- the main view: helices, strands, crossovers, loopouts, extensions, insertions, deletions, DNA, modifications, names and labels of strands and their parts, lengths of loopouts and extensions, base pairs as lines or rectangles, the stars for DNA mismatches, domain name mismatches and unpaired insertions and deletions, widths between major ticks, and the slice bar;
- the selection, as the Dart version shows it: selected strands and parts pink and wider, or in their own color, and selected helices pink in both views;
- the side view, with grid coordinates and the backbone angles at the slice bar;
- the axis arrows of both views;
- File → Open, examples, dropping a file, panning and zooming, and a View menu with the display settings, at the Dart version's defaults, except that DNA sequences, DNA mismatches and domain name mismatches are shown from the start.

It was compared by eye with the Dart app on the examples. Known differences:
- **Drawing order.** Parts of strands are drawn in layers for the whole design (lines, then crossovers, then ends, ...), while the Dart version draws strand by strand. Where two strands overlap, a part of the earlier one can therefore be on top, for example its crossover over a later strand's line. December 2026, David: mention it in the documentation, and make it an option. The default should draw the domain lines after the crossovers and extensions, because a design can have very long ones, and there is usually enough background left to select them by. Done: see below, and `docs/version-1.md`.
- **Large text.** Letters came from a texture of 60-pixel letters, so text that is much larger on screen was soft. Done with distance-field letters: see below.
- **Zoom limits.** They are 0.01 to 20 pixels per SVG unit (a base is about 10 of them, 10 exactly at the default rise of 0.332 nm). The Dart version gives `svg-pan-zoom` the same two numbers, and although the library takes them as multiples of the scale the drawing had when the page set the view up, that scale is 1 there (`fit: false` in web/index.html), so the two versions stop at the same sizes. December 2026, David: the limits are good; make them settings, in a new View → Zoom submenu with the zoom speed. Done: see below.
- **Selection.** Selected parts are drawn again on top of the others, so that selecting redraws only them. A selected crossover therefore shows a little of its strand's color under the pink. A selected modification's text turns pink; the Dart version's wide pink outline covers the letters.

**Editing with the mouse:**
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
- Insertions and deletions can be added at the first and last base of a domain, also by clicking the square or triangle of a strand's end. The Dart version leaves such a domain out, so a deletion in a scaffold did not get to a staple that ends there. An end that moves onto an insertion or deletion keeps it.

- the pencil: dragging along an empty row draws a strand; a click on a strand end, then on one of the other kind, adds a crossover; a click on the end of a domain next to a crossover or loopout, then on a strand end, moves it there; a click on a faint crossover between helices next to each other adds it; in the side view, a click adds a helix at the free grid position or removes the helix under it. The differences from the Dart version are listed at the top of src/app/pencil.svelte.ts.

- rope select: with Shift or Ctrl held, clicks add the corners of a polygon, and releasing the key selects what is inside. "Selection box intersection" in the Edit menu makes boxes and ropes select also what is only partly inside. The differences from the Dart version are listed at the top of src/app/rope.svelte.ts.

- moving helix groups: Shift or Ctrl and a drag in the main view moves the group shown in the side view.

- the right-click menus of strands, their parts and helices, with their dialogs. `ask` in `src/app/dialog.svelte.ts` shows any form, so a new dialog is only its list of fields and what to do with the answers.
- what is under the pointer: what a click would select glows, as selected parts do, there is an arrow over anything that can be clicked, and tooltips in the views, menus, dialogs and mode buttons say what the Dart version's do. The differences are listed at the top of src/app/hover.svelte.ts. The View menu has the Dart version's submenus. Inverting the y-axis also inverts the positions and pitches of helix groups, which the Dart version leaves as they are. Menus are lists of items (`src/app/barMenus.ts`, `src/app/menus.ts`), drawn by one component.

- saving the design, the modes, the settings and the selected helices in the browser (`src/app/storage.svelte.ts`), so that they come back on reload, with the Dart version's options for when. The differences are listed at the top of that file.
- copying and pasting strands, with the mouse and automatically (`src/app/clipboard.svelte.ts`), and the Edit menu.

- saving files with Ctrl+S, as downloads, with a `*` in the title and a warning on exit while there are unsaved changes.

Files of cadnano version 2 can be opened too (`src/state/readCadnano.ts`), and keep the insertions and deletions that the Dart version loses (https://github.com/UC-Davis-molecular-computing/scadnano/issues/1246).

The Export menu has cadnano version 2 (`src/state/writeCadnano.ts`), without the wrong links that the Dart version writes (https://github.com/UC-Davis-molecular-computing/scadnano/issues/1248). It also has the DNA sequences (`src/state/exportDna.ts`), as text or as Excel files for IDT's plates.

Relaxing rolls counts an insertion or deletion at the last offset of a domain, next to a crossover, so that inlining it changes no roll (https://github.com/UC-Davis-molecular-computing/scadnano-python-package/issues/385).

The views and the selected strands can be exported as SVG files (`src/app/exportSvg.ts`), and the selected strands copied as an image. `src/view/svg.ts` turns the same lists of shapes that the views draw into SVG, one group per layer, so what is hidden is not in the file (https://github.com/UC-Davis-molecular-computing/scadnano/issues/178).

The embedded oxView (`src/app/oxview.svelte.ts`) shows the design again after every edit. It replaces the design by running a script in oxView, which the Dart version no longer can (https://github.com/UC-Davis-molecular-computing/scadnano/issues/1265). Asking the oxView developers for messages that replace the design and select a base would make this less fragile.

### Saving to the opened file

Done in `src/app/openedFile.svelte.ts` and `src/app/fileHandles.ts`, following the suggestions below for the open questions, which David can still change. With the browser's [File System API](https://developer.mozilla.org/en-US/docs/Web/API/File_System_API), scadnano saves and reloads files as desktop programs do. This is for https://github.com/UC-Davis-molecular-computing/scadnano/issues/619 and https://github.com/UC-Davis-molecular-computing/scadnano/issues/292. "The file" below is the local file that belongs to the design, or none.

**What David decided:**

- *Save* (Ctrl+S) writes to the file without a dialog. If there is none, it shows the file dialog, and the chosen file becomes the design's file. *Save As* in the File menu always shows the dialog.
- Opening a file or dropping one on the page makes it the design's file. Loading an example leaves the design without one.
- If something else overwrites the file, such as a Python script, the new design is loaded automatically, where the browser can tell.
- If the file is deleted while scadnano is open, the design no longer has a file.
- The `*` in the title means unsaved changes: there is no file, or there are edits since the last save to it.
- The design is still written to localStorage on every edit, as now. (It is written to the browser's database instead since December 2026, as
  "Done, December 2026" below says; the rest of these decisions is unchanged.)
- When the page opens:
  - the file is not found: load the design from localStorage, say in a dialog that the file could not be found and that the most recently edited design was loaded, and forget the file;
  - the file is there but differs from localStorage: use localStorage and forget the file, without a message;
  - they are the same: keep the file.
- An option in the File menu, on by default, turns this behavior off, for downloads as before. In browsers without the API it is off, and turning it on shows a dialog that says that the browser doesn't support it and suggests one that does, such as Chrome or Edge.

**What the browsers allow** (from the documentation, and some of it tried in Chrome 159 on Windows, December 2026):

- Chrome and Edge have the file dialogs since version 86. Firefox and Safari don't, but they have other parts of the API, so look for `showOpenFilePicker` and `showSaveFilePicker`. The dialogs need https or localhost.
- A page never learns the path of a file. It gets a `FileSystemFileHandle`, which has only the name, but can read and write the file, also after it was changed. So the design's file is a nullable handle rather than a string with a path. Handles can't be stored in localStorage, only in IndexedDB. The handle goes next to `loaded.filename` in `src/app/files.svelte.ts`, not in the state that undo changes.
- Handles come from `showOpenFilePicker`, `showSaveFilePicker`, and for dropped files `DataTransferItem.getAsFileSystemHandle`, which must be called before any `await` in the drop event.
- Writing to a file that was opened or dropped asks the user for permission the first time.
- Reloading the page keeps the permission to read only while another scadnano tab is open (tried with a dropped file in Chrome 159 without a window). It is gone a little after the last scadnano tab was closed, and may be taken back when all of them were in the background for many hours. The browser can ask again only after a click or key press, and then offers "Allow on every visit" (Chrome 122 and later). Without permission, scadnano can't tell whether the file is there or has changed: reading gives `NotAllowedError`, and for a missing file `NotFoundError`.
- `FileSystemObserver` tells of changes to a file, in Chrome and Edge on desktops since version 133. It isn't a standard yet. It missed a change now and then, so `getFile().lastModified` is also checked every two seconds, and when the window gets the focus.
- A renamed or moved file looks like a deleted one, and the page doesn't learn the new name.

**Details to get right:**

- Keep the text of the file as last read or written, or a hash of it, and compare the file with that, not with the design in localStorage: writing a design made by the Python package or the Dart version gives another text even without edits. The same comparison tells scadnano's own saves from changes by others.
- When saving:
  - Make the text before showing the dialog, because choosing an existing file there empties it at once. If writing then fails, say that the file may be empty now. The chosen file becomes the design's file only after writing succeeded.
  - Ask for permission first, while the click or key press still counts.
  - Mark as saved the design that was written, not the one at the end, since there may have been edits meanwhile. Run saves one after another, and warn when the page is closed during one.
  - Closing the dialog is not a save: the `*` stays. If permission is refused or writing fails, say so, keep the `*`, and offer Save As or a download. After "Block", the browser doesn't ask again.
  - Store the design in localStorage at once too, so that it is never older than the file.
- When the file changes:
  - Take a report only as a hint to read the file. One overwrite gives several. A script may write in pieces, or delete the file and make it again, so wait until it stops changing, and take an empty file as one that is still being written. Forget a deleted file only if it is still missing after a moment, and only at `NotFoundError`.
  - After the file was deleted and made again, the observer reports nothing more until `observe()` is called again.
  - If the file isn't a legal design, keep the design, say so in the footer, and ask before a save replaces that file.
- Several tabs share localStorage and IndexedDB. Store each handle under its own random id, and that id in localStorage together with the design, so that a design never comes back with the file of another one. "Reset local storage" also removes the handles.

**Open questions**, with a suggestion for each, which is what scadnano does now. The first three change a decision above.

1. *The page opens.* Forgetting the file whenever it differs from localStorage means that every reload with unsaved edits loses the connection, and that an older design in localStorage hides a newer file. Suggestion:
   - only the design in localStorage has changed since the file was last read or written: show it with a `*`, and keep the file;
   - only the file has changed, because a script ran while scadnano was closed: load the file;
   - both have changed: ask which one to use.
2. *The file changes on disk while the design has unsaved edits.* Loading it would lose them. Suggestion: ask which one to keep, and load it without asking only if there are none.
3. *Saving when the file has changed on disk* and scadnano has not noticed yet. Suggestion: compare before every save, and if it has changed, ask whether to overwrite it, load it, or save under another name.
4. *Loading an example or opening a file while there are unsaved edits* replaces the design without a question, now already. Only dropping a file asks. Suggestion: ask in every case, but not for an example without edits, although it shows the `*`.
5. *An automatic reload* should not disturb. Suggestion: keep the zoom and the selection where possible, make it a step that can be undone, and wait until no drag or dialog is active.
6. *The page opens without permission to read the file.* Suggestion: load the design from localStorage, keep the handle, and ask at the next save, or with a "Reconnect" button. Then go on as in question 1.
7. *An imported cadnano file.* Saving to it would replace the cadnano file by a scadnano design. Suggestion: no file, as for an example, so that the first save asks for a name that ends in `.sc`.
8. *The option is off.* Without a file the `*` would never go away. Suggestion: a download then clears it, as now. Turning the option off forgets the file, and turning it on starts without one.
9. *localStorage has no design*, because of the choice in the File menu. Suggestion: load the file.

## Phase 3: remaining features

Work through the feature list below. Each item is marked keep, drop or later before anyone builds it.

## Phase 4: beta and switch

- The beta is also a program that works without a network, for Windows, macOS and Linux, as with the Dart version. [`standalone`](standalone/README.md) has it, and a push to `main` builds it again. When switching: ask whether it should take over the name scadnano, and sign it.
- The beta is an alternative at https://scadnano.org/2/, while the Dart version stays at https://scadnano.org. A push to `main` that passes the tests is deployed there; README.md says how. Each version links to the other under Help → Other versions.
- Invite a few colleagues with large designs.
- Switch when every "keep" feature is done and no data-loss bugs are open. Then scadnano2 is deployed to https://scadnano.org/, the Dart version gets its own address, and this repository gets a `dev` branch, deployed to an address of its own.

**To decide**

- **Release notes** still describe version 1. (The tutorial is in `docs/tutorial.md` since January 2027. It makes the same design as version 1's, which `docs/tutorial.mjs` does step by step to take its pictures.) Nothing should be documented in a tooltip alone; the tooltips stay, because people who know cadnano or scadnano can use the web interface by right-clicking and hovering.

**Decided, December 2026**

- **An unknown base across from a known one is a mismatch** (January 2027). `?` across from a known base gets a red star, as in the Dart version. David: keep it.
- **Where the documentation is published** (January 2027). At https://scadnano.readthedocs.io, built from `docs/` here, so that a change to the program and to its documentation can be one commit. The documentation of the Python package is a [subproject](https://docs.readthedocs.com/platform/stable/subprojects.html) of it, at `/projects/python/`: it is still built from its own repository, with its own versions, and its old addresses redirect. The search here also covers it. Read the Docs turns off "Enable search indexing" in the settings of a project that nobody searches, as it had for that one. The sidebar is not shared, so the two should link to each other.
- **No warning in Safari.** The Dart version warns users of Safari that it does not support their browser. This version gives no such warning, only a message if WebGL 2 is missing. David: leave it so, and wait to see whether serious use by someone reveals a problem. All browser tests pass in Safari's engine (WebKit), where `very_large_origami` also draws and pans smoothly, and David confirmed on his iPad, in Safari and in Chrome, that a long press opens the context menus and that pinch zoom works. The rest has not been tried in Safari itself. What is different there: Safari has no File System Access API, so the app downloads files instead of saving to them, and says so; it sends no event for a long press, so `canvas.svelte.ts` opens the context menus itself; and it sends no paste for Cmd+Shift+V, so autopaste reads the clipboard instead, which asks the user the first time. The tests of the opened file are left out there (`vitest.config.ts`).

**TODO**

- **Compare more whole tasks with the Dart version.** This was done in December 2026 for designing an origami, DNA and exports, moving and copying, view options and files, designs of the size of a real origami, also with several helix groups, parts of strands and modifications, many changes at once in large designs, assigning DNA, inverted and hidden helices, and most edits by emulated touch. On a real touchscreen only the long press was tried (see Safari below); the other edits by touch were tried with an emulated one. The exported files were opened in oxView and in cadnano in December 2026: see below.

**Done, December 2026**

- **Plates and wells assigned to strands.** The export to IDT plates can use them, as the Python package does with `use_default_plates=False`: a sheet for each plate, named after it, with its strands down the columns by their wells. The Dart version always fills the wells in order, which is [issue 1293](https://github.com/UC-Davis-molecular-computing/scadnano/issues/1293).

- **The design is kept in the browser's database.** localStorage holds about 5 MB for a site (10 MB in Chrome, which counts two bytes a letter),
  which a design of a few hundred thousand bases is larger than; the Dart version then loses every edit without a word (Dart issue
  [#1304](https://github.com/UC-Davis-molecular-computing/scadnano/issues/1304)). Version 2 writes the design to IndexedDB instead, where the same
  browser offers 10.7 GB (measured on scadnano.org), and leaves only the number of its record, the file name and the small settings in localStorage.
  A design that an older version of the beta saved in localStorage is still read, and the next save moves it into the database. The menu keeps the
  wording of version 1, since users know it.

- **Autobreak can be thermodynamically optimized.** This is the default in its dialog where there is a scaffold; the other choice is by length, as in cadnano2, which has no name for anything like this. The staples bind to the scaffold as strongly as possible, by the energy model of [pyOrigamiBreak](https://github.com/douglaslab/pyOrigamiBreak) (MIT license; [paper](https://doi.org/10.1073/pnas.2406769121)), with its temperature of 50 °C and its concentrations. The energies agree with those that its own code computes. Where the scaffold has no DNA sequence, the average over all bases is used, and the dialog says so; pyOrigamiBreak makes up a random sequence. As before, no nick is put at a crossover, which pyOrigamiBreak also allows, so the best solution for each staple is exact. After autostaple on five of the examples, with staples of 21 to 60 bases, the paper's score per base pair (the logarithm of the probability that all staples are bound) was 32 to 58% nearer to 0 than with the best of the target lengths 32, 40 and 49. This is what the model says; the paper compares it with experiments, but not with choosing by length. `very_large_origami` takes about 1.5 seconds. The documentation should name the paper, as the tooltip does.
- **A warning before a click clears a large selection.** A click on another object selects only it, so a large selection can be lost by one click. David: in Edit → Copy/Paste/Select, a checkbox and a number, 5 by default, and when at least that many objects are selected, a dialog warns that they will be deselected, says that Ctrl or Shift adds to the selection, and points at the menu where the number can be changed or the warning turned off. Unchecking the box hides the number.
- **Large letters are sharp.** Letters larger on the screen than the 60 pixels of the texture were soft: DNA from a zoom of 5, helix numbers from 1.4, and half of that on a screen with two pixels per CSS pixel. The texture now also holds the distances to the edges of the letters, in a channel that was unused, made by [TinySDF](https://github.com/mapbox/tiny-sdf) from the fonts of the computer, and the shader uses them for the larger letters and their white outlines. Smaller letters are drawn from their coverage as before. TinySDF draws the letters at 120 pixels, because at 60 the curves were visibly uneven; making the texture takes about 0.13 seconds longer, once when the page opens. Zooming `very_large_origami` stays at 60 frames per second. Corners are slightly rounded in very large letters, which can't be avoided without the outlines of the fonts, which browsers don't give.
- **Strands of one base can be drawn.** Everything else already took domains of one base: a nick can leave one, an end can be dragged until one base
  is left, the deletion that would empty one is refused, and the view draws both the 5' square and the 3' triangle at that base, over the short line
  under them. Only the pencil refused to make one, as version 1 does. Dragging out of the first base and back to it now draws a strand of one base; a
  plain click still draws nothing, since a drag begins only once the pointer has moved a few pixels. Dragging such a strand moves it, as any other; to
  make it longer, select its 5' or 3' end and drag that.

- **The domain lines are drawn over the crossovers.** They go over the crossovers, loopouts and extensions, which a design can have very long ones of,
  and under the ends of strands, which stay on top. View → Strands → “Domain lines over crossovers” turns it off, and then the lines are under them, as
  before. Changing it reorders what is already drawn, without drawing it again, and the SVG export writes the layers in the same order. Version 1 draws
  strand by strand and so has neither order: there a crossover of one strand covers the domains of the strands before it.

- **View → Zoom.** A submenu holds the zoom speed, which was loose in the View menu, and the two limits, which version 1 keeps to itself: the smallest
  and largest number of pixels that one unit of the design's coordinates may take, where one base is about 10 units wide. The defaults are version 1's
  own limits, 0.01 and 20, and an item puts them back. A limit changed while a view is outside it zooms that view to the limit, about the middle of the
  window; the side and main views share the settings.

- **The exports were opened in the programs they are for.** The sixteen example and test designs were exported to oxDNA, oxView and cadnano v2 by
  version 2 and by the Python package, which is a port of the same Dart code, and the files were compared. The oxDNA topology files are identical,
  the configurations agree to 3e-14, and the cadnano files are identical except where version 2 differs on purpose. Every oxView file and every
  oxDNA pair was then loaded in the real [oxView](https://oxview.org), which drew them with the right number of strands and bases, up to
  `very_large_origami` with its 801 strands and 51200 bases; every cadnano file was read by [cadnano 2](https://github.com/douglaslab/cadnano2)
  itself, with the right helices, oligos and bases. Two differences were worth acting on:
  - For a design with no bases at all the Dart version writes an oxDNA box of 1, and version 2 wrote 7.5. Version 2 now writes 1 as well.
  - `very_large_origami` is on the square grid with 672 bases a helix, and 672 is a multiple of both 21 and 32, so cadnano cannot tell which grid
    its file is on: it asks, and the file the Dart version and the Python package write becomes a honeycomb design. Version 2 pads such a helix to
    704 bases, which is unambiguous, and cadnano reads it as square. Filed as Dart issue
    [#1250](https://github.com/UC-Davis-molecular-computing/scadnano/issues/1250) and Python issue
    [#375](https://github.com/UC-Davis-molecular-computing/scadnano-python-package/issues/375).

  The other differences are the ones the export files already describe: the a3 of loopout and 3' extension bases, where the Dart version and the
  Python package disagree with oxDNA's own convention (Dart [#1283](https://github.com/UC-Davis-molecular-computing/scadnano/issues/1283), Python
  [#397](https://github.com/UC-Davis-molecular-computing/scadnano-python-package/issues/397)), and hairpins, where the Python package raises
  `ZeroDivisionError` and the Dart version writes NaN through the whole file (Dart
  [#1257](https://github.com/UC-Davis-molecular-computing/scadnano/issues/1257), Python
  [#383](https://github.com/UC-Davis-molecular-computing/scadnano-python-package/issues/383)). Worth knowing, though not a bug of either side:
  since September 2026 cadnano asks "Is this a SQ100 file?" about any square design whose helices are all in column 0, which scadnano's are.

---

## Feature list (first pass)

Taken from the current menus, actions and middleware. It needs your review.

**Keep**

- All edit modes: select, rope select, pencil, nick, ligate, insertion, deletion, move group
- All select modes
- Helix groups, grids, helix rolls and geometry settings
- DNA assignment, vendor fields and modifications
- Names, labels, colors, mismatches and base pair display
- cadnano v2 import and export; oxDNA, oxView, DNA sequence (also for CanDo) and SVG export (also with separate letters, for PowerPoint)
  - When porting the oxDNA and oxView export, avoid the bugs of both versions: insertions and deletions summed by `offset` instead of `offset - min_offset`, and the roll applied at offset 0 instead of at `min_offset`, also for inserted bases and extensions (scadnano#1175, scadnano-python-package#360); and circular strands exported as linear (scadnano-python-package#351). Use the helix group's geometry where it has one, as relaxing rolls does (scadnano-python-package#361).
- Embedded oxView window
- Setting helix rolls and helix coordinates based on crossovers
- Autostaple and autobreak, with the algorithms of [cadnano2](https://github.com/douglaslab/cadnano2)
- Copy image, context menus, slice bar, warnings and browser storage

**Decide**

- Separate font size settings for each kind of label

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
| Two apps to maintain | Only fix serious bugs in the old app once Phase 1 starts |
| WebGL missing, or its context lost | Detect it, show a clear message and redraw when it returns |

## Questions to settle

1. Is 20x (about 1 million bases) the right target, or do colleagues need more?
2. Which browsers must work? Safari support is [an open issue](https://github.com/UC-Davis-molecular-computing/scadnano/issues/135).
3. Where do the prototypes live? Decided: in their own local git repository, `scadnano-prototypes`, beside this one, so that cloning this repository doesn't fetch them.
4. Which "Decide" features do people actually use?

## References

- [Issue 933: use Canvas instead of SVG for main view](https://github.com/UC-Davis-molecular-computing/scadnano/issues/933)
- [Issue 191: profile rendering bottleneck](https://github.com/UC-Davis-molecular-computing/scadnano/issues/191)
- [deck.gl performance guide](https://deck.gl/docs/developer-guide/performance)
- [PixiJS performance tips](https://pixijs.com/8.x/guides/concepts/performance-tips)
- [Threlte](https://threlte.xyz) and its [`<InstancedMesh>` docs](https://threlte.xyz/docs/reference/extras/instanced-mesh)
- [solid-three](https://github.com/solidjs-community/solid-three)
