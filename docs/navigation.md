# Navigating and selecting

A design is shown in two views. The *side view*, on the left, shows the helices of one [helix group](helices.md#helix-groups) end on, as circles. The *main view*, in the middle, shows all helices from the side, with the strands on them. Drag the gray bar between the two views to make one of them wider.

The buttons on the right are the [edit modes](edit-modes.md) and, in the select and rope select modes, the [select modes](#select-modes). The small arrow button next to them hides them and shows them again.

Keys are written as on Windows and Linux. On a Mac, Ctrl is Cmd and Alt is Option.

## Zooming and panning

Both views zoom and pan in the same way, each on its own.

| To | Mouse or touchpad | Touch screen |
|---|---|---|
| zoom | turn the mouse wheel, or scroll with two fingers on a touchpad | pinch with two fingers; double tap to zoom in |
| pan | drag the background | drag the background with one finger, or anything with two |

Zooming keeps the point under the pointer where it is. The wheel also zooms while you are dragging something in the design, such as a strand.

In some edit modes, dragging an object moves the object instead of the view. Dragging with the middle mouse button always pans, whatever is under the pointer. On Windows, dragging with the right button does too.

### Zoom settings

These are in the menu View → Zoom, and apply to both views.

- **Zoom speed**: how fast the mouse wheel or two-finger scroll zooms in and out. The default is 0.3. Larger is faster, and 0 turns zooming by wheel off.
- **Minimum zoom**: how far the views can zoom out, in pixels per unit of the design's coordinates. One base is about 10 units wide. At the default of 0.01 a base is a tenth of a pixel wide, so that a helix of 10,000 bases takes 1,000 pixels. Make the number smaller to zoom out further.
- **Maximum zoom**: how far the views can zoom in, in the same unit. At the default of 20, a base is about 200 pixels wide. Make the number larger to zoom in further.
- **Restore the zoom limits**: puts the minimum and maximum back to 0.01 and 20.

If a view is outside a limit that you change, it zooms to the new limit.

### Fitting the design in the window

- View → Autofit → **Auto-fit current design** moves and zooms the side view and the main view, and oxView if it is shown, so that the whole design fits. Use it when you have lost sight of the design.
- View → Autofit → **Auto-fit on loading new design** does the same whenever a design is loaded. It is on by default. If it is off, the design you load may be outside the part that the views show. Turn it off when you repeatedly run a Python script and load the design it writes: then the views stay where they were, and you see the same part of the design as before.

The side view also fits its helices whenever you show another helix group in it.

## What is under the pointer

In the select and rope select modes, the object that a click would select glows. Resting the pointer on a domain or one of its ends, a loopout, an extension, or a helix in the side view shows a tooltip with its properties, such as its length, name and position. The tooltip of a domain or extension also describes the whole strand. Crossovers, insertions, deletions and modifications have no tooltip.

Right-click a strand, a part of a strand or a helix for a menu of what you can do with it. This works in every edit mode, whatever the select modes are. On a touch screen, press and hold. To get the browser's own menu instead, hold Shift while right-clicking.

## Selecting

Objects in the main view are selected in the [select mode](edit-modes.md#select-s) (key S) and the [rope select mode](edit-modes.md#rope-select-r) (key R). Selected objects can be moved, copied, deleted, or changed all at once through the right-click menu of one of them. They are drawn in pink, unless View → Retain strand color on selection is checked.

### Select modes

The select modes say which kinds of objects can be selected. Their buttons are shown only in the select and rope select modes, and their keys work only there. Changing the select modes deselects all strands and parts of strands.

| Select mode | Key | What it selects |
|---|---|---|
| strand | Alt+S | Whole strands. They can be moved, copied and pasted. |
| domain | Alt+O or Alt+D | Single bound domains. They can be moved without the rest of their strand. |
| all ends | Alt+E | Turns on the four modes below at once. |
| 5' strand | | The 5' end of a strand, drawn as a square. |
| 3' strand | | The 3' end of a strand, drawn as a triangle. |
| 5' domain, 3' domain | | The ends of bound domains that are not ends of the whole strand. They are not normally visible, but in these modes they appear when the pointer is over them. |
| crossover | Alt+C | Crossovers. |
| loopout | Alt+L | Loopouts. |
| extension | Alt+X | Extensions. |
| insertion | Alt+I | Insertions. |
| deletion | Alt+N | Deletions. |
| modification | Alt+M | Modifications. |
| scaffold | | Scaffold strands and their parts. Only shown in an origami. |
| staple | | All other strands and their parts. Only shown in an origami. |

The [terminology](terminology.md) page explains these kinds of objects.

Some select modes can be on together: the four kinds of ends; crossover and loopout; insertion and deletion. Turning on any other mode turns off those that it does not go with.

Scaffold and staple go with every other mode. An *origami* is a design in which at least one strand is marked as a scaffold; all its other strands are called staples. To select only staples, for example, turn off scaffold. If both are off, nothing can be selected in an origami.

What selected objects can do depends on their kind:

- **Strands and domains** can be moved to other offsets, helices and helix groups, but only if all that are selected are in the same helix group. The same holds for copying strands.
- **Ends** can only be moved back and forth along their own helix, which makes their domain longer or shorter. Deleting an end deletes the whole domain. The end of a strand with an extension is the free end of the extension: it can be moved anywhere, and deleting it deletes the extension. Domains of a circular strand have no ends that can be clicked.
- **5' and 3' ends of strands** can all be given a modification by right-clicking one of them and choosing "add modification…". Only ends of the type you choose get it: a 5' modification is added to the strand you clicked and to those whose 5' ends are selected, but not to those of which only the 3' end is selected.
- **Crossovers and loopouts** can be converted into each other by right-clicking one of them and choosing "convert to loopout…" or "change loopout length…". A loopout of length 0 becomes a crossover.
- **Insertions** can all be given another length with "change insertion length…".
- **Modifications** of the same type (5', 3' or internal) can be changed together with "edit modification…", and removed with "remove modification" or the Delete key.

See [editing strands](strands.md) and [modifications](dna.md#modifications) for more about these.

### Clicking

- **Click** selects the object under the pointer and deselects all others.
- **Shift+click** adds it to the selection.
- **Ctrl+click** adds it if it is not selected, and removes it if it is.

A click on the background deselects nothing, so you can pan the view without losing the selection. Press Esc to deselect everything.

If several objects are under the pointer, the top one that the select modes allow is selected.

On a touch screen without a keyboard, a tap selects one object. To select more, use the commands under [selecting many objects at once](#selecting-many-objects-at-once).

### Warning before deselecting many objects

One click on an object can deselect many others. If a click would deselect at least 5 objects, the program therefore asks first. In the menu Edit → Copy/Paste/Select:

- **Warn before deselecting** turns this question on or off. It is on by default.
- **Objects selected before warning** is how many objects a click has to deselect for the question to appear, 5 by default. It is in the menu only while the question is on.

Hold Shift or Ctrl while clicking to keep the selection, in which case there is no question. Dragging an object that is not selected also deselects the others, without a question.

### Selection box

In the select mode, hold Shift or Ctrl and drag to draw a rectangle. With Shift, the objects in it are added to the selection. With Ctrl, those that were not selected are selected, and those that were are deselected. Release the mouse button before the key: if you release the key first, nothing is selected.

### Rope select

In the rope select mode, you draw a polygon instead of a rectangle. This helps with objects along a diagonal, where a rectangle around them would contain many others.

1. Hold Shift (to add to the selection) or Ctrl (to toggle).
2. Click the corners of the polygon, one after another.
3. Release the key. The objects in the polygon are selected.

While you draw, a dark polygon shows the corners clicked so far, and a lighter one shows what it would be if you clicked where the pointer is. No two edges of the polygon can cross. Where a corner would make them cross, the lighter polygon is red, and a click adds no corner.

![A dark triangle with the three corners clicked so far, and a lighter shape that also goes to the pointer](images/rope.png)

Releasing the key uses only the corners clicked, which is the dark polygon. Press Esc to drop the polygon, which also deselects everything.

With fewer than three corners there is no polygon, and the clicks count as ordinary Shift+clicks or Ctrl+clicks. To add several objects one by one in this mode, release the key after every one or two clicks. You can pan only without the key, but the wheel also zooms while you hold it.

### Objects partly inside

Normally a selection box or polygon selects only objects that are entirely inside it. For a strand, this means all of it: its domains, crossovers and loopouts, and also the names, labels and modifications shown with it. If a strand is not selected although it seems to be inside, look for a loopout or a label that sticks out.

Check Edit → Copy/Paste/Select → **Selection box intersection** to also select objects that are only partly inside. A selection box then selects every object whose bounding rectangle it touches, which for a strand on several helices can be much larger than the strand. A polygon selects only objects of which some part is really inside it.

### Selecting helices

Helices are selected independently of strands, and the select modes do not matter for them.

- **Shift+click** the circle of a helix, in the side view or at the left end of the helix in the main view, to add it to the selected helices. **Ctrl+click** toggles it. This works in every edit mode, except in the side view in the pencil mode, where a click removes the helix.
- In the select mode, hold Shift or Ctrl and drag a box in the side view to select the helices whose circles are entirely inside it. "Selection box intersection" does not change this.

A click without Shift or Ctrl does not select a helix.

Esc deselects helices too. Editing the design does not. Loading another design does not either, unless File → Clear helix selection when loading new design is checked: otherwise the helices with the same indices are selected in the new design.

The selected helices are the ones shown if View → Helices → Display only selected helices is checked. See [the context menu of a helix](helices.md#the-context-menu-of-a-helix) for what else can be done with them.

### Selecting many objects at once

These are in the menu Edit → Copy/Paste/Select. They add to what is already selected.

- **Select all** (Ctrl+A) selects everything in the design that the select modes allow. It works only in the select and rope select modes.
- **Select all in helix group** (Ctrl+Shift+A) does the same, but only for strands that are entirely in the helix group shown in the side view.
- **Select all with same…** (Alt+Shift+A) selects all strands that share traits with the strands selected now. Select at least one strand first.

In the last one, you choose one or more traits: name, label, color, 5' modification, 3' modification, internal modification, DNA sequence, vendor fields, circular, or helices.

- If you choose several traits, a strand must share all of them, but it can share each with a different selected strand.
- A strand shares "helices" if it has a domain on any helix that a selected strand is on.
- Not having something also counts as a trait, except for internal modifications. If a selected strand has no name, for example, choosing "name" selects all strands without a name.
- **(Exclude scaffold(s))** leaves out scaffolds, but those that are already selected stay selected.

### When the selection is lost

Strands and their parts are deselected when the design changes, also by undo and redo, and when the select modes change. Exceptions are strands that were just pasted, and objects that were moved together: if you move more than one, they stay selected, so that you can move them again. A single object that you moved is not selected afterwards.

Clicking the button of an edit mode also deselects strands and their parts. Pressing its key does not.

### Deleting

Press Delete (on a Mac, also the delete key that is Backspace elsewhere) to delete the selected strands or parts of strands. If none are selected, it deletes the selected helices, and the domains on them. The program asks first if there are any domains on them.

## Keyboard shortcuts

Most shortcuts do nothing while you are typing in a text field, or while a dialog or a menu is open. If you have clicked in the embedded oxView, keys go to oxView until you click elsewhere in scadnano.

### Files and editing

| Key | What it does |
|---|---|
| Ctrl+O | Open a design |
| Ctrl+S | Save |
| Ctrl+Shift+S | Save as another file |
| Ctrl+Z | Undo |
| Ctrl+Shift+Z or Ctrl+Y | Redo |
| Ctrl+C | Copy the selected strands |
| Ctrl+V | Paste strands: they follow the pointer, and a click puts them there |
| Ctrl+Shift+V | Autopaste: paste strands at a place chosen automatically |
| Ctrl+I | Copy an image of the selected strands |
| Delete | Delete the selected objects, or if there are none, the selected helices |
| Esc | Stop what is in progress, and deselect everything |

Esc stops dragging an object, drawing a polygon or a crossover, and pasting. Only when it stops pasting does the selection stay. It does not stop a selection box; for that, release Shift or Ctrl before the mouse button. In an open menu or dialog, Esc closes that.

See [opening and saving](files.md), and [copying and pasting](strands.md#copying-and-pasting).

### Selection

These work only in the select and rope select modes, except for Alt+Shift+A, which always works.

| Key | What it does |
|---|---|
| Ctrl+A | Select all |
| Ctrl+Shift+A | Select all in the helix group shown in the side view |
| Alt+Shift+A | Select all with same… |
| Alt+S | Toggle the select mode strand |
| Alt+O or Alt+D | Toggle domain |
| Alt+E | Turn on all ends |
| Alt+C | Toggle crossover |
| Alt+L | Toggle loopout |
| Alt+X | Toggle extension |
| Alt+I | Toggle insertion |
| Alt+N | Toggle deletion |
| Alt+M | Toggle modification |

### Edit modes

Each key turns its [edit mode](edit-modes.md) on, or off if it is on.

| Key | Edit mode |
|---|---|
| S | select |
| R | rope select |
| P | pencil |
| N | nick |
| L | ligate |
| I | insertion |
| D | deletion |
| M | move group |

### Keys held while using the mouse

| Keys and mouse | Where | What it does |
|---|---|---|
| Shift+click, Ctrl+click | select and rope select modes | Add an object to the selection, or toggle it |
| Shift+drag, Ctrl+drag | select mode | Draw a selection box, in either view |
| Shift or Ctrl held, and clicks | rope select mode, main view | Draw a polygon |
| Shift+click, Ctrl+click on a helix circle | any edit mode, except in the side view in pencil mode | Add a helix to the selected helices, or toggle it |
| Ctrl+click on a domain | insertion and deletion modes | Add insertions or deletions on all helices of the group |
| Shift+drag, Ctrl+drag | move group mode, main view | Move the helix group |
| Shift+right-click | any edit mode | Open the browser's own menu |
