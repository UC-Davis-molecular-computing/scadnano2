# Differences from version 1

This page is for those who know version 1 of scadnano, the one at [https://scadnano.org](https://scadnano.org).
Version 2 has the same views, edit modes and shortcuts, and nearly the same menus.

Both versions open the same `.sc` files.
Each keeps its own design and settings in the browser, so to take a design from one to the other, save it to a file.
In both, **Help → Other versions** has links to the other.

## Large designs

The main view is drawn in another way, so that designs of hundreds of thousands of bases can be panned, zoomed and edited smoothly, also with the DNA shown.
The option "Disable PNG caching of DNA sequences" is gone, because DNA is always drawn as letters.
Text that would be too small to read is not drawn until you zoom in.

## Files

- **Saving writes to the opened file**, in browsers that allow it, such as Chrome and Edge. **Save As…** is new. In version 1, and in other browsers, each save downloads a new file.
- **Changed files are loaded by themselves**, for example after a Python script has written them again.
- To have the old behavior back, uncheck **File → Save to the opened file**.
- The `*` in the title is also there for a design that is in no file yet.
- The copy of the design in the browser can be much larger. Version 1 can't keep designs of more than a few megabytes, and loses their edits when you leave the page. The options in **File → Local storage design save options** have kept their names, although the copy is no longer in localStorage.

See [Opening and saving](files.md).

## What is drawn on top

Version 1 draws one strand after the other, in the order in which they are in the design.
Where strands overlap, all of a later strand covers all of an earlier one, so a crossover can cover the domains of the strands before it.

Version 2 draws one kind of thing after the other, for the whole design.
At first, the crossovers, loopouts and extensions of all strands are at the bottom, the lines of all domains are above them, and the 5' and 3' ends of strands are above both.
So very long crossovers don't cover the domains of the helices that they pass.
Enough of them stays visible between the helices to see and click them.

To have the crossovers, loopouts and extensions above the lines of the domains, uncheck **View → Strands → Domain lines over crossovers**.
This also changes the order in exported SVG files.
Neither setting is the order of version 1.

| checked | unchecked |
| --- | --- |
| ![The crossover goes under the domains of two other helices](images/domains-over.png) | ![The crossover goes over the domains of two other helices](images/crossovers-over.png) |

Selected strands and parts are drawn above the others.

## What is shown at first

- DNA sequences, DNA base mismatches and domain name mismatches are shown. In version 1 they are hidden until you turn them on. To hide them, use **View → DNA** and **View → Warnings**.
- **View → Zoom** has the zoom speed, and also how far the views can zoom out and in, which can't be changed in version 1.

## Selecting and moving

- A click that would deselect 5 objects or more asks first. Under **Edit → Copy/Paste/Select**, **Warn before deselecting** turns the question off, and **Objects selected before warning** changes the number.
- A click on a strand or a domain selects only that one. In version 1, it is added to the selection.
- Dragging something that is not selected selects and moves only that. In version 1, it is added to the selection, and everything selected moves. To move several things, select them first, and then drag one of them.
- Nothing moves until the pointer has moved a few pixels, and ends don't jump to the pointer.
- Esc stops every kind of drag.
- Shift+click and Ctrl+click on the circle of a helix select the helix in the select mode too, in both views.
- The rope selects what is inside the lines you drew. In version 1, the whole rectangle around a strand has to be inside. The selection box still goes by that rectangle.
- With **Edit → Dynamically update helices**, helices get longer when you drop the strands, not while you drag them, and undo makes them shorter again.
- Ctrl+Y redoes, as Ctrl+Shift+Z does.

## Editing

- The pencil can draw a strand of a single base: drag a few pixels within the base.
- A new strand stops at the strands next to it. In version 1 it can jump over them.
- Insertions and deletions can be at the first and the last base of a domain too. In version 1, adding deletions on all helices with Ctrl+click leaves out the domains that start or end there.
- Most items in the right-click menus of strands and their parts change what you clicked and everything of the same kind that is selected, and their dialogs say how many that is. In version 1, some leave out what you clicked, or change only that. See [which objects an edit changes](strands.md#which-objects-an-edit-changes).
- If something in a dialog is wrong, the dialog says what, and stays open so that you can correct it.
- The commands that [set rolls](helices.md#setting-rolls-from-crossovers) and [helix coordinates](helices.md#setting-coordinates-from-crossovers) from crossovers can give other results than in version 1. Rolls are counted from the smallest offset of the helix, with insertions and deletions, and coordinates use the minor groove angle of the design and not always 150 degrees.
- **Set helix coordinates based on crossovers** also works in a design with several helix groups, on the one shown in the side view.
- **View → Invert y-axis** also inverts the positions and the pitch of helix groups.

## Autostaple and autobreak

- Autobreak can choose nicks so that the staples bind as strongly as possible. This is the choice at first if there is a scaffold. For the method of version 1, choose **nearest to target length**.
- Autobreak runs on your computer. Version 1 sends the design to a server for it, so it needs a network.
- Staples made by autostaple get the complement of the scaffold's DNA, and its insertions.

See [Autostaple and autobreak](autostaple-autobreak.md).

## Exporting

- DNA sequences can be exported to the [plates and wells](exporting.md#plates) that are assigned to the strands. Version 1 always fills the plates in order.
- SVG files don't contain what is hidden. Those of version 1 have hidden objects in them, which get in the way when you edit the file.

See [Exporting](exporting.md).

## Browsers and touch

- There is no warning in Safari. Version 1 supports only Chrome, Firefox and Edge.
- A browser without WebGL 2 can't show designs. Version 1 works there.
- On touchscreens, a long press opens the right-click menus, also on iPads and iPhones.
