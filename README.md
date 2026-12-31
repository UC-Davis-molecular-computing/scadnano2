# scadnano2

A rewrite of [scadnano](https://github.com/UC-Davis-molecular-computing/scadnano) in TypeScript with a WebGL main view.

It is not finished, and not published yet; see [the plan](REWRITE_PLAN.md). It has nearly all features of the Dart version: open a `.sc` file, drop one on the page, or load an example from the File menu.

```
npm install
npm test
npm run check
npm run dev
```

`npm run dev` serves the app at http://localhost:5173. Add `?example=` and the name of an example, such as `?example=6_helix_origami_rectangle`, to open it at once.

`npm run check` checks the types. [`test/compare`](test/compare/README.md) compares the port with the Dart version.

The libraries were chosen (three.js, Svelte and Bits UI) with prototypes that are kept in their own local repository, scadnano-prototypes, beside this one.

## Credits

Autostaple and autobreak follow the algorithms of [cadnano2](https://github.com/douglaslab/cadnano2), by Shawn Douglas, Nick Conway, Jonathan deWerd and others, which is available under the [MIT license](public/LICENSE-cadnano2.txt).
