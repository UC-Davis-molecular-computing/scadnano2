# scadnano web interface

scadnano ("scriptable cadnano") is a program for designing synthetic DNA structures such as DNA origami.
It runs in a web browser at [https://scadnano.org/2/](https://scadnano.org/2/), with nothing to install.
There is also [a program for Windows, macOS and Linux](getting-started.md#working-without-a-network) that works without a network.

The design of scadnano is similar to that of [cadnano](https://cadnano.org), specifically [version 2](https://github.com/douglaslab/cadnano2), with three main differences:

1. scadnano runs entirely in the browser.
2. Designs can be edited by hand in scadnano, but also created and edited by programs, with a [Python package](https://scadnano.readthedocs.io/projects/python/) that helps to automate tedious tasks.
3. The [file format](files.md#the-sc-file-format) is easy for people to read, which helps when debugging scripts or working with other software.

These pages explain how to view and edit designs in the web interface.
They don't assume that you know cadnano, but point out some differences for those who do.
Most menu items, buttons and things in a design also have a tooltip, which appears when the pointer rests on them.

- New to scadnano: [Getting started](getting-started.md), then [Terminology](terminology.md)
- Coming from the version at [https://scadnano.org](https://scadnano.org): [Differences from version 1](version-1.md)
- Writing scripts: the [documentation of the Python package](https://scadnano.readthedocs.io/projects/python/)

The Help menu has links to the tutorials and to the documentation of the Python package.

This is version 2 of scadnano, which is a beta version.
Keep copies of your designs, and please [report problems](#reporting-issues).

## Tutorials

- The [web interface tutorial](https://github.com/UC-Davis-molecular-computing/scadnano/blob/main/tutorial/tutorial.md) shows how to create a "standard" 24-helix DNA origami rectangle by hand. It was written for version 1, so some menus and dialogs look different, but the steps are the same.
- The [Python tutorial](https://github.com/UC-Davis-molecular-computing/scadnano-python-package/blob/main/tutorial/tutorial.md) creates the same kind of design with a script.

## Citing scadnano

If you find scadnano useful in a scientific project, please cite its associated paper:

> scadnano: A browser-based, scriptable tool for designing DNA nanostructures.\
> David Doty, Benjamin L Lee, and Tristan Stérin.\
> DNA 2020: *Proceedings of the 26th International Conference on DNA Computing and Molecular Programming*\
> [ [paper](https://doi.org/10.4230/LIPIcs.DNA.2020.9) | [BibTeX](https://web.cs.ucdavis.edu/~doty/papers/scadnano.bib) ]

## Reporting issues

Please report bugs and request features as GitHub issues:

- [issues of the web interface](https://github.com/UC-Davis-molecular-computing/scadnano2/issues), also in the menu as **Help → Bug report/feature request (web interface)**
- [issues of the Python package](https://github.com/UC-Davis-molecular-computing/scadnano-python-package/issues)

For a bug, describe the exact steps that lead to it, and add screenshots if they help, and the `.sc` file with which it happens.
GitHub does not accept `.sc` files, but it does accept a `.zip` file with the `.sc` file in it.
**Help → About** shows the version, the commit and the day from which your scadnano is; please include them.

If you find an existing issue that you would like to see handled, "vote" for it with a thumbs up on its first comment.

## Version numbers

The version numbers of the web interface and of the Python package are independent of each other.
The same number does not mean that they support the same features.
**Help → Recent changes (web interface)** lists the changes to the web interface, and **Help → Release notes (Python scripting)** those to the Python package.

## Credits

scadnano is developed and maintained by the UC Davis Molecular Computing group.
It is a project separate from cadnano, which is developed and maintained by the [Douglas lab](https://bionano.ucsf.edu/) at UCSF.

- [Autostaple and autobreak](autostaple-autobreak.md) follow the algorithms of [cadnano2](https://github.com/douglaslab/cadnano2), by Shawn Douglas, Nick Conway, Jonathan deWerd and others.
- [Thermodynamically optimized](autostaple-autobreak.md#thermodynamically-optimized) autobreak uses the energy model of [pyOrigamiBreak](https://github.com/douglaslab/pyOrigamiBreak), by Tural Aksel, Erik Navarro, Nicholas Fong and Shawn Douglas, which is described in their paper [Design principles for accurate folding of DNA origami](https://doi.org/10.1073/pnas.2406769121) (PNAS 2024).

scadnano, cadnano2 and pyOrigamiBreak are all available under the MIT license.
The Help menu shows the licenses of cadnano2, pyOrigamiBreak and the libraries that scadnano uses.
The [source code](https://github.com/UC-Davis-molecular-computing/scadnano2) is on GitHub.

## Contents

```{toctree}
:maxdepth: 2

getting-started
terminology
helices
navigation
edit-modes
strands
dna
autostaple-autobreak
files
display
exporting
version-1
```
