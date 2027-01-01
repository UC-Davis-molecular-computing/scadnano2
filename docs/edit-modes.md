# Edit modes

The edit mode decides what clicks and drags in the two views do. The buttons for the edit modes are at the right edge of the window, each with its key in parentheses.

| Key | Edit mode | Use it to |
|---|---|---|
| S | [select](#select-s) | select, move, copy and delete objects |
| R | [rope select](#rope-select-r) | the same, selecting many objects with a polygon |
| P | [pencil](#pencil-p) | draw strands and crossovers, add and remove helices |
| N | [nick](#nick-n) | split a strand in two |
| L | [ligate](#ligate-l) | join two strands that touch |
| I | [insertion](#insertion-i-and-deletion-d) | add and remove insertions |
| D | [deletion](#insertion-i-and-deletion-d) | add and remove deletions |
| M | [move group](#move-group-m) | move a helix group in the main view |

Pressing the key or clicking the button turns a mode on, or off if it is on already. Turning on a mode turns off the others, with one exception: pencil can be on together with nick, insertion or deletion. Clicks on ends and on faint crossovers then go to the pencil, and clicks elsewhere on a strand to the other mode. If no mode is on, clicks on strands do nothing.

Some things work in every mode:

- zooming, and panning by dragging the background, as described in [navigating](navigation.md#zooming-and-panning)
- the menus that open when you right-click a strand, a part of a strand or a helix
- dragging the [slice bar](#the-slice-bar)
- undo and redo, copying and pasting, and the Delete key.

Keys are written as on Windows and Linux. On a Mac, Ctrl is Cmd. A press and release that moves less than 4 pixels is a click; anything further is a drag. Press Esc during a drag to stop it without changing anything, which also deselects everything.

## Select (S)

Click an object in the main view to select it. Which kinds of objects can be selected depends on the select modes, whose buttons appear next to those of the edit modes. [Navigating and selecting](navigation.md#selecting) describes them, and the ways to select many objects at once.

In the side view, hold Shift or Ctrl and click a helix, or drag a box around several, to select helices.

### Moving objects

Drag a selected object in the main view to move it and everything else that is selected. Dragging an object that is not selected selects only that one and moves it. A preview shows where the objects will go. It is gray where something else is in the way, and dropping them there changes nothing. Where they would go past the end of a helix, the preview stays at the last place it could be, and dropping puts them there.

- **Strands** go to the helix and offset under the pointer, which can be in another helix group. Dragging from the top row of a helix to the bottom row, or the other way, turns the strands around, so that they point in the opposite direction. If Edit → **Dynamically update helices** is checked (it is not by default), helices get longer when strands are moved, pasted or drawn with the pencil past their ends. If it is not checked, strands cannot go past the ends of helices.
- **Domains** move in the same way, but the rest of their strand stays where it is, and the crossovers stretch to follow. They can never go past the ends of a helix.
- **Ends** of domains move only along their helix, and make the domain longer or shorter. They stop before the next domain and at the end of the helix, and a domain keeps at least one base. If an end moves past insertions or deletions, they are removed, also on a strand that goes the other way there.
- The **free end of an extension** can be dragged anywhere. This changes the length and angle at which the extension is displayed, not its number of bases.

Selected strands or domains can be moved only if they are all in the same helix group. If they are not, a message says so when you release the button.

Crossovers, loopouts, insertions, deletions and modifications cannot be dragged, and of an extension only its free end. To move a crossover or loopout to another strand, use the [pencil](#moving-a-crossover-or-loopout).

## Rope select (R)

This is like the select mode, and moves objects in the same way. The difference is that while you hold Shift or Ctrl, clicks in the main view draw a polygon, and releasing the key selects what is inside it. See [rope select](navigation.md#rope-select) for the details.

There is no selection box in this mode, in either view. In the side view you can still Shift+click or Ctrl+click helices.

## Pencil (P)

### Drawing a strand

In the main view, drag along an empty row of a helix to draw a new strand with one domain. In the top row it points to the right (forward), and in the bottom row to the left (reverse): the 5' end is the square, and the 3' end is the triangle. The strand gets the next color for staples.

The strand stops before other domains in the same row. It also stops at the ends of the helix, unless Edit → Dynamically update helices is checked, which makes the helix longer. To draw a strand of a single base, drag a few pixels within the base, or out of it and back. A click alone draws nothing.

### Adding a crossover

There are two ways to join two strands by a crossover:

- **Click the two ends.** Click the 5' or 3' end of a strand. A line then follows the pointer. Click an end of the other kind, 3' or 5', on another strand. Press Esc to stop instead. If you click the other end of the same strand, the strand becomes circular.
- **Click a faint crossover.** Point between two ends that are across from each other, and a faint crossover appears. Click it to add it. This is offered where a 5' and a 3' end of strands are at the same offset, on helices whose indices differ by 1 and that are in the same helix group, and the strands point in opposite directions.

![A faint crossover at offset 23 between the end of an orange strand on helix 0 and that of a green one on helix 1](images/crossover.png)

If one of the strands is a scaffold, the joined strand is a scaffold, with its color. Otherwise it gets the color of the strand whose end you clicked first. For a faint crossover, that is the strand on the helix with the smaller index.

The free end of an extension cannot get a crossover. To remove a crossover, select it in the select mode and press Delete. To add crossovers between many ends at once, see [connecting many ends by crossovers](strands.md#connecting-many-ends-by-crossovers).

### Moving a crossover or loopout

Click an end of a domain where a crossover or loopout is attached. A line follows the pointer from the other side of the crossover, which stays where it is. Then click an end of the same kind (5' or 3') of another strand. The crossover or loopout now goes there, and the part that it was attached to before becomes a strand of its own.

This does not work on circular strands. It also cannot move a crossover to the other end of the same strand, which would make the strand circular. To do that, delete the crossover and add a new one.

### Adding and removing helices

In the side view, the pencil adds and removes helices in the helix group shown.

- Click an empty place to add a helix. In a group with a grid (square, honeycomb or hex), a circle shows the grid position nearest to the pointer, if no helix is there yet, and a click in the circle puts a helix there. In a group with the grid "none", the center of the helix goes where you click.
- Click a helix to remove it. If there are domains on it, they are removed too, and the program asks first.

[Helices, grids and groups](helices.md#adding-removing-and-selecting-helices) describes other ways to remove and change helices.

## Nick (N)

Click a domain to split its strand in two there. The cut is at the left side of the base you click.

- Both pieces of the domain cover at least two offsets, so clicks on the two leftmost offsets of a domain and on the rightmost one do nothing. Clicks on an insertion or a deletion do nothing either.
- The piece with the 5' end keeps the color of the strand, and the other gets the next color for staples. Both pieces of a scaffold are scaffolds and keep its color.
- A circular strand is not split by a nick, but becomes linear.

See [what stays when strands are cut or joined](strands.md#what-stays-when-strands-are-cut-or-joined) for names, DNA and modifications.

## Ligate (L)

This is the opposite of a nick. If two domains on a helix point in the same direction, and the 3' end of one strand is right next to the 5' end of the other, click either of those ends to join the strands. The two domains become one.

If both ends belong to the same strand, it becomes circular. This needs at least one crossover in the strand.

As with the pencil, a strand joined to a scaffold becomes part of the scaffold. Otherwise the joined strand gets the color of the one you click.

Nick and ligate are not strictly necessary, since the same can be done by drawing strands, moving their ends and deleting them, but they are often faster. A common way to start a large design is to draw two strands along the whole length of each helix, one in each direction. Then add nicks with the nick mode, and crossovers with the pencil.

## Insertion (I) and deletion (D)

Insertions and deletions make a domain have more or fewer bases than the number of offsets it covers. cadnano calls them *loops* and *skips*. An offset with a deletion has no base. An offset with an insertion of length 1 has 2 bases: the length is the number of *extra* bases.

- **Click a domain** to add an insertion or deletion at that offset. New insertions have length 1. To change the length, right-click the insertion and choose "change insertion length…".
- **Click an existing insertion** in the insertion mode, or **an existing deletion** in the deletion mode, to remove it.

If there is a strand in the other direction at the same offset, it gets or loses the insertion or deletion too, so that the two strands still match. To have it on only one of the two strands, add it to both, then select the unwanted one in the select mode, with the select mode insertion or deletion, and press Delete.

Nothing is added where the domain you click already has the other kind at that offset, or where a deletion would leave a domain without bases.

**Ctrl+click** a domain to add insertions or deletions at the same offset on every helix of the helix group, on the strands in both directions. Domains that already have an insertion or deletion there stay as they are. This is useful for twist correction in DNA origami, for example, which needs "columns" of deletions at the same offset on all helices (see [Woo and Rothemund, 2011](https://doi.org/10.1038/nchem.1070)).

For cadnano users: in cadnano, a loop or skip belongs to a position on a helix, and can be there without a strand. In scadnano, insertions and deletions belong to a domain, and move with it.

## Move group (M)

This mode moves a whole helix group in the main view. It moves the group that is shown in the side view. Choose that group in the Group menu above the side view.

Hold Shift or Ctrl and drag anywhere in the main view. The helices follow the pointer as a preview, and the strands on them move when you release the button. Without Shift or Ctrl, dragging pans the view as usual.

The drag changes the position of the group: z from left to right, and y up and down. To type exact numbers, use "adjust current group…" in the Group menu; see [changing a group](helices.md#changing-a-group). The offsets of the strands on their helices stay the same. A group without helices cannot be moved.

## The slice bar

The slice bar shows in which direction the backbones of the strands point at one offset, which helps to find good places for crossovers. It is not an edit mode: check View → **Slice bar** to show it, and use it in any mode.

It is a bar in the main view, across the helices of the group shown in the side view, with its offset written above it. Drag it left or right to another offset. It starts at the smallest offset of the group.

In the side view, each helix that has this offset then shows two arrows from its center. They point to where the backbones of the forward and the reverse strand are. Each arrow has the color of the strand there, or is black if there is none. A crossover between two helices has the least strain where the arrows of its strands point at each other's helix. The tooltip of a helix in the side view gives the two angles in degrees.

![The slice bar at offset 27 across six helices in the main view, and two arrows in each helix circle of the side view](images/slice-bar.png)

Clicks on the bar do not reach the strands under it, so move it away to edit there. Undo does not move the bar. The directions depend on the [roll](helices.md#rolls) of each helix.
