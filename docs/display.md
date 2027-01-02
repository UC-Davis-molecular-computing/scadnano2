# Display options

The View menu sets what the side view and the main view show. Its options do not change the design, only how it is shown, also in [exported images](exporting.md#svg-images). The browser remembers the options and uses them for all designs. [File → Reset local storage](files.md#resetting-everything) sets them back to their defaults, but also removes the design that is stored in the browser, so save it first.

Some options are in the menu only while they have an effect. For example, the font size of strand names is there only while strand names are shown. In the tables below, these are marked with the option they need.

An option with a number has a box to type in. Font sizes are in the units of the design, in which a base is about 10 wide, so that text grows and shrinks with everything else when you zoom. Text that would be smaller than 3 pixels on the screen is not drawn. Zoom in to see it.

## Autofit

**Auto-fit current design** moves and zooms the side view, the main view, and [oxView](exporting.md#the-oxview-window) if it is shown, so that the whole design is in the window. Use it if you have lost sight of the design.

**Auto-fit on loading new design** (default: on) does the same whenever a design is loaded. If it is off, the views stay where they were, and a newly loaded design may be out of sight. The first design that is loaded into an empty window is always fitted.

Turn it off when you work on a design with the [Python package](https://scadnano.readthedocs.io/projects/python/) and load it again after each run of your script. You then keep looking at the same part of the design.

## Warnings

The first three options draw stars in the main view, next to the bases they are about.

| Option | Default | Star |
| --- | --- | --- |
| Show DNA base mismatches | on | red |
| Show domain name mismatches | on | magenta |
| Show unpaired insertions/deletions | on | green |

![A red star at a G across from a T, a magenta star in the middle of two domains whose names do not match, and a red and a green star at a deletion on only one strand](images/stars.png)

**Show DNA base mismatches** marks the bases whose DNA is not complementary to the base across from it, that is, the one at the same offset of the same helix on the strand in the opposite direction. Both strands need a DNA sequence. An offset where only one of the two strands has a deletion, or where they have insertions of different lengths, is also a mismatch. So is an unknown base, `?`, across from a known one, and an uppercase letter across from a lowercase one. Mismatches arise when sequences are assigned to strands independently, which can be intended; see [Mismatches](dna.md#mismatches).

**Show domain name mismatches** marks pairs of domains across from each other that both have a name, if the names do not match. Names match if they are the same except that one ends in `*`, such as `a` and `a*`, and the domains have the same start and end on the helix they share. If they overlap only partially, they do not match. Hold the pointer over a star to see the two names.

**Show unpaired insertions/deletions** marks an insertion or deletion if there is another strand at the same helix and offset in the opposite direction which lacks it, or has an insertion of another length. There is no star if there is no other strand there.

The other two options are about messages. oxView and oxDNA need a base at every position, so bases without an assigned DNA sequence are shown or exported as T. The message names the strands concerned.

| Option | Default | The message appears |
| --- | --- | --- |
| Unassigned DNA if oxView open | on | when you open the oxView window |
| Unassigned DNA on oxView/oxDNA export | on | when you export to [oxView or oxDNA](exporting.md#oxdna-and-oxview) |

## Strand/domain names/labels

Strands, domains, loopouts and extensions can each have a name and a label. Names and labels are both free text.

| Option | Default | What it does |
| --- | --- | --- |
| Show strand names | off | Shows the name of each strand at the domain nearest its 5' end. |
| strand name font size | 16 | Only while strand names are shown. |
| Show strand labels | off | Shows the label of each strand at the domain nearest its 5' end. |
| strand label font size | 16 | Only while strand labels are shown. |
| Show domain names | off | Shows the names of domains, loopouts and extensions. |
| Show domain labels | off | Shows the labels of domains, loopouts and extensions. |
| domain name and label font size | 10 | For both names and labels of domains, loopouts and extensions. Only while either is shown. |

## Strands

| Option | Default | What it does |
| --- | --- | --- |
| Stroke width | 5 | The width of the lines of strands: domains, crossovers, loopouts and extensions. |
| Crossover opacity | 0.5 | From 0 (invisible) to 1 (opaque), for crossovers between different helices, and those on one helix between domains in opposite directions. |
| Crossover opacity (same helix) | 0.5 | The same for crossovers between two domains on the same helix in the same direction. |
| Domain lines over crossovers | on | Draws the lines of domains above crossovers, loopouts and extensions. If off, they are below them. |

A design can have long crossovers, loopouts and extensions that cross the domains of many helices. With **Domain lines over crossovers**, they do not cover those domains, and enough of each is still visible to see it and to point at it. The 5' and 3' ends of strands are above both in either case.

## Modifications

See [Modifications](dna.md#modifications) for adding them.

| Option | Default | What it does |
| --- | --- | --- |
| Show modifications | on | Shows DNA modifications, such as biotins and fluorophores, by their display text. |
| Display modification connectors | on | Draws a short zigzag line from the modified end or base to the text. Only while modifications are shown. |
| modification font size | 12 | Only while modifications are shown. |

With connectors, the text is above the strand, or below it if the domain goes in reverse, and so does not cover it. Without them, the text is directly on the modified end or base. That shows the exact positions of the modifications, for example to see where a pattern of biotins will appear on the surface of a DNA origami.

## Helices

**Display only selected helices** (default: off) shows in the main view only the [selected helices](navigation.md#selecting-helices), and closes the gaps between them. Crossovers and loopouts are shown only if both of their helices are. If no helix is selected, the main view is empty, and a message there says why.

This helps with 3D designs, which have many crossovers between helices that are neighbors in space but far apart in the main view. A crossover is only the bond between two consecutive bases, but the main view has to stretch it from one helix to the other.

**Show main view helices** (default: on) shows the helices themselves in the main view: the grid lines for the offsets, the circles with the helix index, and the major ticks with their numbers. Strands are shown either way. While the helices are hidden, the pencil can't draw strands on them.

**Show main view helix circles/idx** (default: on) shows the circles with the helix index in the main view. Hide them in designs with overlapping helices that are not parallel. The option is there only while the main view shows helices.

**Show helix coordinates in side view** (default: off) writes the position of each helix below its index in the side view: its grid position, or *x* and *y* in nanometers if the grid of the helix group is *none*.

## Major ticks

Major ticks are the thick lines across a helix. They often mark the boundaries of interesting parts of strands, but are not tied to the domains of the design.

| Option | Default | What it does |
| --- | --- | --- |
| Display major tick offsets | on | Shows the offset of the base to the right of each major tick, above the top helix of each group. |
| … offsets on all helices | off | Shows them for all helices. Only while the offsets are shown. |
| major tick offset font size | 12 | Only while the offsets are shown. |
| Display major tick widths | off | Shows the number of offsets between each two adjacent major ticks, below the top helix of each group. |
| … widths on all helices | off | Shows them for all helices. Only while the widths are shown. |
| major tick width font size | 8 | Only while the widths are shown. |

If View → Helices → Display only selected helices hides the top helix of a group, no helix of the group has these numbers, unless they are shown on all helices.

The widths are a quick way to see the lengths of domains that start and end at major ticks. Insertions and deletions do not change them.

## Base pairs

A base pair is a base of a forward domain and one of a reverse domain at the same offset of the same helix. Base pairs are not shown by default. Choose at most one of the first two options; choosing it again hides the base pairs.

| Option | Default | What it does |
| --- | --- | --- |
| Display as lines | off | Draws a line between the two bases of each base pair. |
| Display as rectangles | off | Fills the space between base pairs next to each other with gray rectangles. |
| … even if bases mismatch | off | Also shows pairs of bases whose DNA is not complementary. |
| Export base pairs if other strand not selected | off | For images of selected strands; see below. |

The last two options are there only while base pairs are displayed.

Without **… even if bases mismatch**, a pair is left out only where the DNA of both bases is known and they are not complementary. Where a sequence has not been assigned, the bases count as paired. No pair is shown at a deletion.

**Export base pairs if other strand not selected** matters when you make an image of selected strands, by Edit → Copy/Paste/Select → Copy image (Ctrl+I, or Cmd+I on a Mac) or by Export → SVG of selected strands. A selected strand can be bound to one that is not selected and so is not in the image. If this option is on, the image shows their base pairs anyway. If it is off, it shows only base pairs between two selected strands.

## DNA

| Option | Default | What it does |
| --- | --- | --- |
| DNA sequences | on | Shows the DNA sequences that have been assigned to strands. |
| Display reverse DNA right-side up | off | Only while DNA sequences are shown. |

The DNA of reverse strands is normally upside down. If you turn the page so that it is upright, it reads from 5' to 3' from left to right, as that of forward strands does. With **Display reverse DNA right-side up**, the letters of reverse strands are upright, and their DNA reads from 3' to 5' from left to right.

## Show oxView

Opens a window with the 3D structure of the design to the right of the main view (default: off). See [the oxView window](exporting.md#the-oxview-window).

## Zoom

| Option | Default | What it does |
| --- | --- | --- |
| Zoom speed | 0.3 | How fast the mouse wheel or a two-finger scroll zooms the side and main views. At 0, it does not zoom. |
| Minimum zoom | 0.01 | How far the views can zoom out. |
| Maximum zoom | 20 | How far the views can zoom in. |
| Restore the zoom limits | | Sets the minimum and maximum back to their defaults. |

The two limits are in pixels per unit of the design's coordinates, of which a base is about 10 wide. At the minimum of 0.01, a base is a tenth of a pixel wide, so that a design of a few hundred thousand bases fits in the window. At the maximum of 20, a base is about 200 pixels wide. Make the minimum smaller to zoom out further, and the maximum larger to zoom in further. If a view is already zoomed past a new limit, it zooms back to it.

## Other options

These are at the bottom of the menu.

### Invert y-axis

Default: off. Without it, the views use screen coordinates, in which *y* increases downward. With it, they use Cartesian coordinates, in which *y* increases upward.

Both views are rotated by 180 degrees about the *z*-axis, so that *x* is inverted too. Inverting *y* alone would show a mirror image of the design, with helices of the wrong handedness. In the side view, *x* then points to the left. In the main view, *z* still points to the right, and the order of the helices from top to bottom is reversed. Show the axis arrows to see how the axes change. See [Inverting the y-axis](helices.md#inverting-the-y-axis).

### Axis arrows

Default: on. Shows the directions of the axes in the bottom left corner of the side and main views: *x* in red, *y* in green and *z* in blue. A circle with a dot is an axis that points out of the screen, and a circle with a cross is one that points into it.

### Loopout/extension lengths

Default: off. Shows the number of bases of each loopout and extension next to it.

### Slice bar

Default: off. Shows a bar across the helices of the group that is shown in the side view, at one offset, whose number is above it. Drag the bar to another offset.

For each helix, the side view then has two arrows, which show where the phosphate backbones of the forward and the reverse strand point at that offset. Each has the color of the strand there, or is black if there is none. Hold the pointer over a helix in the side view to see the angles as numbers.

The slice bar helps to place crossovers between helices where the backbone is strained least. Most interesting crossovers are between two helices that touch each other in the side view, and ideally the backbones point at each other there.

This is not a predictive model based on molecular kinetics, and is not meant to be meaningful over the whole length of a helix. Instead, set the roll of a helix so that it is right at one offset, where the backbones of two helices point directly at each other, and then look at nearby offsets to pick positions for other crossovers. For setting the roll, see [Rolls](helices.md#rolls).

### Strand and helix details in footer

Default: off. The line at the bottom of the window shows details about what the pointer is on in the main view. On a helix, these are its index and the offset. On a strand, they are also the index of the base in the DNA of the strand, the lengths of the domain and the strand, and their names and labels if they have any. Otherwise, the footer shows the name of the file.

### Retain strand color on selection

Default: off. Selected strands and parts of strands are normally hot pink. With this option, they keep their own color. They still glow and get a little wider.
