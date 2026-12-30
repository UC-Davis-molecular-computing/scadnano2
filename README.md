# scadnano2

A rewrite of [scadnano](https://github.com/UC-Davis-molecular-computing/scadnano) in TypeScript with a WebGL main view.

The app cannot be used yet; see [the plan](REWRITE_PLAN.md). So far, `src` has the design data, reading and writing `.sc` files, and the first edits: nick, ligate, crossovers, moving crossovers and loopouts to other strands, selecting, moving, copying, pasting and deleting strands, deleting parts of strands, insertions, deletions, loopouts and extensions, moving domains and their ends, assigning and removing DNA, naming domains after bound domains, modifications, names, labels and colors, scaffolds, vendor fields, converting extensions to domains, drawing new strands, joining ends by several crossovers at once, mirroring strands, adding and removing helices, helix offsets, major ticks, rolls (also fitted to crossovers), indices and positions, adding, changing and removing groups, grids, moving helices to other groups, geometry, undo and redo.

The app shows a design read-only: open a `.sc` file, drop one on the page, or load an example from the File menu. Drag to pan and use the wheel to zoom. The edits are not connected to the screen yet.

```
npm install
npm test
npm run check
npm run dev
```

`npm run dev` serves the app at http://localhost:5173. Add `?example=` and the name of an example, such as `?example=6_helix_origami_rectangle`, to open it at once.

`npm run check` checks the types. [`test/compare`](test/compare/README.md) compares the port with the Dart version.

The libraries were chosen (three.js, Svelte and Bits UI) with prototypes that are kept in their own local repository, scadnano-prototypes, beside this one.
