# Comparison with the Dart version

`compare.ts` loads and saves every example design with both the Dart code and the TypeScript port, then applies the same random edits in both and compares the saved files after every edit. `intendedDifferences.ts` lists the differences that are on purpose.

## Build the reference

This compiles the Dart code to one JavaScript file. Do it in a copy of the Dart repository, because it needs generated files and an extra source file. In that copy:

1. Generate the `.g.dart` files with `dart run melos run generate`.
2. Copy `reference.dart` from this folder to `reference_main.dart` in the root of the copy.
3. Compile it with `dart compile js -O1 -o reference.js reference_main.dart`.

## Run the comparison

In the root of this repository:

```
node test/compare/compare.ts <reference.js> <Dart repository> [edits per design] [seed]
```

It takes about a minute. A different seed gives different edits.

`autostaple.ts` does the same for autostaple, on the example designs and on random scaffolds:

```
node test/compare/autostaple.ts <reference.js> [number of random scaffolds] [seed]
```
