# Editing strands and their parts

Strands are drawn, cut and joined in the [edit modes](edit-modes.md) pencil, nick and ligate, and insertions and deletions are added in the modes with those names. This page is about everything else: dragging, copying and deleting, the menus that open with a right click, and the Edit menu.

On a Mac, use Cmd where this page says Ctrl.

## Which objects an edit changes

Dragging, copying and deleting work on what is [selected](navigation.md#selecting). The [select modes](navigation.md#select-modes) determine whether a click selects a whole strand, a domain, an end, a crossover and so on.

A right click opens a menu for the object under the pointer, in every edit mode and whatever the select modes are. On a touchscreen, a long press does the same. Most items of the menu change the clicked object **and all selected objects of the same kind**, and the title of the dialog says how many: "set color of 12 strands". The clicked object does not have to be selected itself.

Some items make no sense for several objects, and change only the one that was clicked:

- assigning a DNA sequence, or an internal modification
- assigning a well of a plate
- adding an extension
- the length and angle at which an extension is drawn (but dragging changes those of all selected free ends)
- "unstrain backbone here" on a crossover

Every item, however many objects it changes, is one step to undo.

## Undo and redo

Ctrl+Z undoes the latest change, and Ctrl+Shift+Z or Ctrl+Y redoes the change that was undone last. **Edit → Undo** and **Edit → Redo** list the changes by name, the most recent first. Choosing one further down goes back (or forward) several changes at once.

Undo and redo cover changes of the design. They do not restore what was selected, or the settings in the View menu.

## Dragging

In the select mode or the rope select mode, drag an object to move it. If it is selected, all selected objects of its kind move with it. If it is not, it becomes the only selected one and moves alone.

A preview follows the pointer. It is gray where the objects can't go because something else is there; releasing the button there changes nothing. Escape cancels a drag. Don't hold Shift or Ctrl, which draw a selection box or a rope instead.

If a strand has a DNA sequence, its bases keep their DNA when they move, and the strands they come to lie next to are not changed. So moving can create [mismatches](dna.md#mismatches).

### Strands

With the select mode "strand", drag strands to other offsets, to other helices, or to another helix group. All selected strands must be in one helix group, though it does not have to be the one you drag them to.

Dragging from the top half of a helix to the bottom half, or back, reverses the direction of every domain, so the 5' and 3' ends swap places.

Strands can't be dragged past the ends of a helix unless **Edit → Dynamically update helices** is checked. Then helices get longer when strands are moved, pasted or drawn past their ends.

### Domains

With the select mode "domain", a domain moves the same way, but the rest of its strand stays where it is. Crossovers and loopouts stretch to follow it. Domains can't be dragged past the ends of a helix, also with "Dynamically update helices" checked.

### Ends

With the select modes for ends, drag the 5' or 3' end of a domain along its helix to make the domain longer or shorter. An end stops before the next domain that goes in the same direction and at the end of the helix, and a domain keeps at least one base. When several ends are selected, they all move by the same number of offsets, except those that are stopped.

- If the strand has a DNA sequence, new bases get the wildcard `?`.
- Insertions and deletions that the end passes over are removed, also those on the strand in the other direction, so that the two strands still match.

### Free ends of extensions

Dragging the free end of an [extension](#extensions) changes the length and angle at which it is drawn, not its number of bases.

## Copying and pasting

Select strands with the select mode "strand", and press Ctrl+C or choose **Edit → Copy/Paste/Select → Copy**. They must all be in one helix group. Their DNA sequences, names, labels, modifications and other fields are copied too.

Press Ctrl+V or choose **Paste**. The strands follow the pointer, and a click puts them there. They are gray where they can't go, and a click there does nothing. Dragging pans the view meanwhile. Escape stops pasting. The pasted strands are selected afterwards, so they can be copied or dragged right away.

Strands can be pasted into another helix group, and into another design that is open in another tab, window or browser. What is on the clipboard is text, a description of the strands in the format of `.sc` files, which you can see by pasting it into a text editor.

As with dragging, pasting strands on the other half of a helix reverses the direction of every domain: 5' and 3' ends swap places.

**Paste** and **Autopaste** in the menu have to read the clipboard, for which the browser can ask for permission. Ctrl+V does not need it.

### Autopaste

Autopaste makes many copies of strands without choosing each place:

1. Copy some strands.
2. Paste them once with Ctrl+V.
3. Press Ctrl+Shift+V, or choose **Autopaste**, as often as you need.

Each autopaste puts another copy as far from the latest one, and in the same direction, as the first paste was from the original. For example, if the first paste was one helix down and 10 offsets to the right, the next copy is again one helix down and 10 offsets to the right. Places where the strands don't fit are skipped. If the original strands are no longer where they were copied from, the first copy goes there.

You can also autopaste right after copying, without step 2. Then the first copy goes to the nearest helices below where the strands fit, or if there are none, to the right on the same helices, and the next ones continue in that direction. If no free place is found, a message says so.

### Color of pasted strands

If **Pasted strands keep original color** is checked, which is the default, pasted strands have the color of the original. If it is not checked, each pasted staple gets a new color, as a newly drawn strand does. Scaffolds keep their color in any case.

### Copying an image

**Copy image** (Ctrl+I) copies a picture of the selected strands to the clipboard, in the PNG format, to be pasted into programs such as PowerPoint or Inkscape. This picture is made of pixels, which become visible when it is enlarged. For a picture that stays sharp, use [**Export → SVG of selected strands**](exporting.md#svg-images).

## Deleting

The Delete key deletes what is selected. On a Mac, so does the key labeled "delete".

| Selected | What is deleted |
|---|---|
| strand | the whole strand |
| domain | the domain, and the loopouts and extensions next to it |
| 5' or 3' end | the domain with that end; the extension, if it is the free end of one |
| crossover, loopout | only the connection |
| extension | the extension |
| insertion, deletion | only the one on this strand; one at the same offset on the other strand stays |
| modification | the modification |

If nothing in the main view is selected, Delete deletes the [helices](helices.md#adding-removing-and-selecting-helices) selected in the side view, and asks first if there are domains on them.

Deleting a domain, crossover or loopout in the middle of a strand leaves two strands. In a circular strand, it leaves one linear strand.

### What stays when strands are cut or joined

When a strand is cut, by deleting a part of it or in the nick mode, every piece keeps its bases with their DNA and internal modifications, and the name of the strand. Modifications of the 5' and 3' ends stay with those ends. Pieces left by deleting keep the color; in the nick mode, the piece with the 3' end of a staple gets a new color. Vendor fields stay only with the first piece, the one nearest the 5' end. The label of the strand is lost. The domain that is cut in the nick mode also loses its own name, label and color.

When two strands are joined, the new strand has the color, name, vendor fields and scaffold status of the scaffold, if only one of them is a scaffold, and otherwise of the strand that was clicked first. ([Connect selected ends by crossovers](#connecting-many-ends-by-crossovers) takes the strand whose 3' end is joined.) If that strand has no name, the name of the other is used. The labels of both are lost, and so are modifications on the two ends that are joined. If only one strand has a DNA sequence, the bases of the other get `?`. The ligate mode makes one domain of two, which does not keep their names, labels and colors.

A strand that is made circular, or a circular strand that is opened by a nick or by deleting a crossover, keeps its color, name, label, vendor fields and DNA.

## Menu of a strand

Right-clicking a domain, an end, a deletion, or the name of a strand opens the menu of the strand. Items about DNA and modifications are explained in [DNA sequences and modifications](dna.md).

| Item | What it is for |
|---|---|
| edit DNA | [DNA sequences](dna.md#assigning-a-dna-sequence) |
| add modification… | [Modifications](dna.md#adding-a-modification) |
| focus in oxView | Only while [oxView](exporting.md#the-oxview-window) is shown: selects this base in the oxView window, and moves its camera there |
| edit vendor fields | [Vendor fields](#vendor-fields) |
| set as scaffold, set as non-scaffold | [Scaffold](#scaffold) |
| color | [Colors](#colors) |
| edit name, edit label | [Names and labels](#names-and-labels) |
| reflect | [Reflecting strands](#reflecting-strands) |
| add extension… | [Extensions](#extensions) |

### Scaffold

"set as scaffold" marks strands as scaffolds and gives them the scaffold color, blue. "set as non-scaffold" makes them ordinary strands, each with a new color. Selected strands become what the clicked strand becomes.

A design with at least one scaffold is an origami, and its other strands are called staples. Then there are two more select modes, "scaffold" and "staple", with which only one of the two kinds can be selected. [Autostaple and autobreak](autostaple-autobreak.md) need to know the scaffold, and the export of DNA sequences leaves scaffolds out unless told otherwise. A design can have several scaffolds, and a scaffold can go in either direction on any helix.

### Colors

"set strand color…" sets the color of a whole strand.

"set domain color…" sets the color of a domain, which then no longer follows the color of its strand. Loopouts and extensions can have their own colors too, with "set loopout color…" and "set extension color…" in their menus. "remove domain color" (loopout, extension) gives the part the color of the strand again.

### Names and labels

Strands, domains, loopouts and extensions can each have a name and a label. Both are text that you choose. Names of strands are also used when DNA sequences are [exported](exporting.md#formats). A label can have several lines, and scadnano does nothing with it except show it.

"set strand name…", "set strand label…", "set domain name…" and "set domain label…" are in the menu of a strand, under "edit name" and "edit label". Those of a loopout or an extension are in its own menu. To remove a name or label, choose the item "remove …", or set it to an empty text.

To see names and labels in the main view, check them in [**View → Strand/domain names/labels**](display.md#stranddomain-nameslabels). The names of domains can also describe [which domains bind to each other](dna.md#names-of-domains-that-bind).

### Vendor fields

Vendor fields are what a company that makes DNA needs to know to make a strand. The codes offered are those of the company IDT. They are saved in the design, and the [export of DNA sequences](exporting.md#dna-sequences) can use them.

**assign scale/purification…** sets how much of the strand to make, and how to purify it. Choose "other" to type a code that is not in the list. If the selected strands have different values, "(as it is)" leaves each strand its own.

| Scale | Meaning |
|---|---|
| 25nm | 25 nmole |
| 100nm | 100 nmole |
| 250nm | 250 nmole |
| 1um | 1 µmole |
| 2um | 2 µmole |
| 5um | 5 µmole |
| 10um | 10 µmole |
| 4nmU | 4 nmole Ultramer™ |
| 20nmU | 20 nmole Ultramer™ |
| PU | PAGE Ultramer™ |
| 25nmS | 25 nmole Sameday |

| Purification | Meaning |
|---|---|
| STD | Standard Desalting |
| PAGE | PAGE |
| HPLC | HPLC |
| IEHPLC | IE HPLC |
| RNASE | RNase Free HPLC |
| DUALHPLC | Dual HPLC |
| PAGEHPLC | Dual PAGE & HPLC |

**assign plate/well…** sets the name of the plate and the well, such as A1, in which the strand is ordered. It needs a scale and purification first. Several strands can get the same plate at once, but only one strand at a time can get a well.

**remove plate/well** removes the plate and the well, and **remove all vendor fields** also the scale and purification.

### Reflecting strands

The items under "reflect" replace strands by their mirror image. All strands that are changed are mirrored together, within the smallest box around them, and must be in one helix group. If the mirror image would overlap other strands, a message says so and nothing changes. If it goes past the end of a helix, the helix gets longer.

| Item | Effect |
|---|---|
| reflect horizontally | Mirrors left to right. If the 5' end was on helix 0 and the 3' end on helix 1, they still are. |
| reflect horizontally (reverse vertical polarity) | Mirrors left to right, and swaps the helices of the ends: the 5' end is then on helix 1, and the 3' end on helix 0. |
| reflect vertically | Mirrors top to bottom. If the 5' end was on a helix below that of the 3' end, it still is. |
| reflect vertically (reverse vertical polarity) | Mirrors top to bottom. If the 5' end was on a helix below that of the 3' end, it is now on a helix above. |

Top and bottom are by the order of the helices in the main view. Each domain, loopout and extension keeps its DNA. Where the order of these parts in the strand is reversed, the sequence of the whole strand therefore changes.

## Crossovers

A crossover joins two consecutive domains of a strand, without any bases in between. Crossovers are added with the [pencil](edit-modes.md#adding-a-crossover), or many at once with [Connect selected ends by crossovers](#connecting-many-ends-by-crossovers). The menu of a crossover has these items:

- **convert to loopout…** asks for a number of bases, and makes a loopout of that length. A circular strand must keep at least one crossover.
- **unstrain backbone here** turns the two helices, by changing their rolls, so that their backbones point at each other at this crossover. It is not available for a crossover between domains on the same helix. See [Rolls](helices.md#rolls).

### Connecting many ends by crossovers

**Edit → Connect selected ends by crossovers** is a quick way to add all the crossovers of a design. Select ends of strands, and it connects those that lie one above the other at the same offset.

In each helix group, it goes through the selected ends by helix from top to bottom, then forward before reverse, then by offset. It joins each end to the first one after it that

1. has the same offset, which makes the crossover "vertical",
2. is on a helix further down,
3. is on a strand in the opposite direction (one is forward and the other reverse), and
4. is the opposite end (one is 5' and the other 3').

An end that was joined is not used again. Only ends of whole strands are joined, not ends of domains inside a strand or of extensions.

## Loopouts

A loopout is a single-stranded part of a strand between two domains. It has at least one base and is on no helix. To make one, convert a [crossover](#crossovers).

**change loopout length…** in its menu sets the number of bases. With length 0, the loopout becomes a crossover. Bases are added and removed at its 3' end. The menu also has items for the name, label and color of the loopout.

**View → Loopout/extension lengths** shows the number of bases next to each loopout and extension.

## Extensions

An extension is a single-stranded part at the 5' or 3' end of a strand, on no helix. It is useful for toeholds for DNA strand displacement, for instance.

![A strand with a 5' extension of 5 bases at 60 degrees and a 3' extension of 7 bases at 30 degrees](images/extensions.png)

**add extension…** in the menu of a strand asks for the end of the strand, 5' or 3', and the number of bases, 5 at first. Each end can have one extension. A circular strand has no ends and so no extensions.

The menu of an extension has these items, besides its name, label and color:

- **convert extension to domain on new helix** puts the extension on a helix of its own, in a new helix group that lies where the extension was drawn. With two extensions, it is called **convert extensions to bound domains on new helix**, and puts both on one new helix in opposite directions, so that they bind to each other. It is not available for more than two.
- **change extension display length/angle…** sets how the extension is drawn: its length in nanometers, and its angle in degrees. At 0 degrees the extension continues in the direction of the helix, and larger angles turn it away from the helix. A new extension has the length 1.5 and the angle 35. This has no effect on the number of bases. You can also drag the free end.
- **change extension number of bases…** adds or removes bases at the free end.

If the strand has a DNA sequence, the bases that are added to a loopout or an extension get the wildcard `?`.

## Insertions and deletions

Insertions and deletions let a domain have more or fewer bases than the offsets it covers. They are called loops and skips in cadnano. Click in the insertion or deletion [edit mode](edit-modes.md#insertion-i-and-deletion-d) to add and remove them.

- At a deletion, the strand has no base.
- At an insertion, the strand has its usual base and extra ones. The length of an insertion is the number of **extra** bases: an insertion of length 1 stands for 2 bases in total.

**change insertion length…** in the menu of an insertion sets its length, also for the insertion at the same offset on the strand in the other direction, so that the two strands still match.

Insertions and deletions belong to a domain, and move with it. In cadnano they belong to a place on a helix.

If two strands bind and only one of them has an insertion or deletion at an offset, or the lengths of the insertions are different, a green star is drawn there. This can be what you want, but it prevents the DNA of one strand from being [assigned as the complement](dna.md#how-bound-strands-get-the-complement) of the other. To remove an insertion or deletion from only one strand, select it and press Delete. **View → Warnings → Show unpaired insertions/deletions** turns the stars on and off. There is no star where there is no other strand.

### Inlining insertions and deletions

**Edit → Inline insertions/deletions** removes all insertions and deletions of the design, and makes the domains longer or shorter instead, so that they have as many offsets as they have bases. Domains further right on the helix move along, as do the major tick marks, so that they are next to the same bases as before, and the end of the helix.

For example, with major tick marks at 0, 8, 16 and 24, and a deletion between 0 and 8, the domain gets shorter by 1, the tick marks go to 0, 7, 15 and 23, and the helix gets shorter by 1.

Each direction of a helix moves by its own insertions and deletions. Where only one of two bound strands has one, the two are therefore shifted against each other afterwards.

## Circular strands

A strand becomes circular when its 5' and 3' ends are joined, by a crossover with the pencil or in the ligate mode. It must have at least one crossover. To open it again, delete a crossover or loopout, or cut it in the nick mode.

Circular strands are useful as an intermediate step: autostaple makes some, for instance. Most should eventually become linear, because the main view does not show where the DNA sequence of a circular strand starts. (The tooltip of the strand does, as its 5' end.) To control where a sequence starts, assign it while the strand is linear, and join the ends afterwards. The bases keep their DNA. This works for a circular scaffold such as M13.

## The other items of the Edit menu

Autostaple and autobreak have [a page of their own](autostaple-autobreak.md). The items in **Helix rolls** are described in [Rolls](helices.md#setting-rolls-from-crossovers) and [Setting coordinates from crossovers](helices.md#setting-coordinates-from-crossovers), and **Set geometric parameters…** in [Geometric parameters](helices.md#geometric-parameters).

The rest of the menu **Copy/Paste/Select** is about selecting: [Select all and Select all in helix group](navigation.md#selecting-many-objects-at-once), [Selection box intersection](navigation.md#objects-partly-inside), and [Warn before deselecting](navigation.md#warning-before-deselecting-many-objects). **Select all with same…** is described here.

### Selecting similar strands

**Select all with same…** (Alt+Shift+A) selects all strands that have something in common with the selected strands. Choose one or more traits:

| Trait | Strands that are selected |
|---|---|
| name, label, color | have the same one |
| 5' modification, 3' modification | have a modification with the same vendor code at that end |
| internal modification | share the vendor code of at least one internal modification |
| DNA sequence | have the same sequence over the whole strand |
| vendor fields | have the same scale, purification, plate and well |
| circular | are circular, if the selected strand is; otherwise, are linear |
| helices | have a domain on one of the same helices |

A strand must match in all the traits you choose. If several strands are selected, it must match at least one of them in each trait. A trait that a selected strand lacks counts as well: if it has no name, the trait "name" selects the strands without a name. Only internal modifications are different, and never match a strand without them.

Check **(Exclude scaffold(s))** to select only strands that are not scaffolds. Scaffolds that are already selected stay selected.
