# Helices, grids and groups

This page covers where helices are, how the two views show them, and how to change them.
For the words used here, see [Terminology](terminology.md).

## Adding, removing and selecting helices

To add a helix, turn on the pencil mode (press P) and click in the [side view](terminology.md#the-side-view-and-the-main-view).
A pale circle shows where the helix will go, and its tooltip gives the position.
On a grid, this is the grid position nearest to the pointer; without a grid, it is the place you click.
The new helix gets the next free index after the largest one, goes last in the order of its group, and covers the offsets of all the other helices: from the smallest minimum to the largest maximum.
The first helix of a design has the offsets 0 to 63.

To remove a helix, click on its circle in the side view in pencil mode, or select helices and press Delete (on a Mac, also Backspace).
Delete removes the selected helices only if no strands or parts of strands are selected.
If there are domains on the helices, they are removed too, and you are asked first.

To select a helix, hold Shift or Ctrl (Cmd on a Mac) and click on its circle in either view.
In the side view, this does not work in pencil mode, where a click removes the helix.
Shift adds the helix to those selected, and Ctrl adds it, or unselects it if it was selected.
To select several, draw a box around their circles in the side view, by dragging with Shift or Ctrl held in select mode (press S).
It selects the helices whose circles are entirely inside.
Escape unselects everything.
See also [Selecting helices](navigation.md#selecting-helices).

Helices can't be dragged.
To move one, [set its position](#position-of-a-helix).

## Grids

The grid of a group is the set of places where its helices can be.
Each place on a grid has two whole-number coordinates, (*h*, *v*).
In all grids, *h* increases to the right in the side view and *v* increases downward.

| Grid | Neighbors of a helix | Coordinates |
| --- | --- | --- |
| `square` | 4 | Column *h*, row *v*. |
| `honeycomb` | 3 | Those that cadnano uses for its honeycomb grid. |
| `hex` | 6 | Column *h*, and place *v* in that column. Odd columns are half a place lower than even ones. This is called ["odd-q"](https://www.redblobgames.com/grids/hexagons/). |
| `none` | | No grid: each helix has a position of real numbers, in nanometers. |

| square | honeycomb | hex |
| --- | --- | --- |
| ![Helices at h from 0 to 3 and v from 0 to 2 on the square grid](images/grid-square.png) | ![Helices at h from 0 to 3 and v from 0 to 2 on the honeycomb grid](images/grid-honeycomb.png) | ![Helices at h from 0 to 3 and v from 0 to 2 on the hex grid](images/grid-hex.png) |

The honeycomb grid is a part of the hex grid, but the two number their places differently, so the same coordinates are usually different places.

The centers of helices next to each other on a grid are as far apart as two helix radii and the gap between helices, which is 3 nm unless you change the [geometric parameters](#geometric-parameters).

### Changing the grid

Group → Grid, above the side view, changes the grid of the group shown there.

- **From one grid to another**, each helix keeps its numbers (*h*, *v*). They mean different places on the two grids, so the helices move.
- **From a grid to `none`**, each helix stays where it is, and its grid position is replaced by the position in nanometers.
- **From `none` to a grid**, each helix moves to the nearest grid position, and its *z* coordinate is dropped. If two helices would get the same grid position, the grid is not changed, and a message names the two helices.

## How positions appear in the two views

Both views are two-dimensional pictures of a three-dimensional object.
Each helix has a position (*x*, *y*, *z*); a grid position is a short way to give *x* and *y*.

The **side view** shows *x* to the right and *y* downward.
These are the usual coordinates of a computer screen, rather than those of mathematics, where *y* points up; see [Inverting the y-axis](#inverting-the-y-axis).

The **main view** shows *z*, the direction along the helices, to the right.
Its vertical direction is not exactly *y*: helices with nearly the same *y*, which are common in a three-dimensional design, would then lie on top of each other.
Instead, the helices of a group are listed from top to bottom in the *view order* of the group, which is by increasing index unless you [change it](#changing-a-group).
The first helix is at its own *y*.
The distance from each helix to the next is their distance in the side view, that is, the distance between their *x* and *y* coordinates.

So each two helices that are next to each other in the list are drawn at the right distance.
If all helices lie in one plane, in order, as in a flat origami whose helices all have the same *h*, the whole design is to scale.
Otherwise, helices that are not next to each other in the list can look farther apart than they are.

The *z* coordinate of a helix in a group without a grid is not shown in the main view, where the same offsets of all helices of a group are always above each other.
It is used when [exporting to oxDNA or oxView](exporting.md#oxdna-and-oxview).

View → Helices → Show helix coordinates in side view writes the coordinates in the circles.
Hovering over a circle in the side view shows its index, position and roll.

## Helix groups

Helices that are parallel belong in one *helix group*.
For a design with helices at different angles, make a group for each angle.

The main view shows all groups at once.
The side view shows one group at a time.
The Group menu above the side view is about that group.
If the design has several groups, the name of the one shown is next to the menu.

### The Group menu

| Item | What it does |
| --- | --- |
| *names of the groups* | Shows that group in the side view. |
| Grid | [Changes the grid](#changing-the-grid) of this group. |
| adjust current group… | [Changes](#changing-a-group) the name, position and angles of this group, and the order of its helices in the main view. |
| new group… | Asks for a name and a grid, and makes a group without helices. The side view then shows the new group, so that you can add helices with the pencil. |
| remove current group | Removes this group with its helices and the parts of strands on them. If it has helices, you are asked first. The only group of a design can't be removed. |
| adjust helix indices… | [Changes the indices](#indices) of all helices of this group at once. |
| adjust current group geometry… | Changes the [geometric parameters](#geometric-parameters) of this group only. |

### Changing a group

Group → adjust current group… has these fields:

- **name**: the name of the group. Two groups can't have the same name.
- **x (nm)**, **y (nm)**, **z (nm)**: the position of the group, which is added to the positions of its helices. The main view shows *z* to the right and *y* downward. A new group is at (0, 0, 0), where it can overlap another group, so you often need to move it. *x* is not visible in either view.
- **pitch (degrees)**: the group is turned clockwise by this angle in the main view, about the group's own position.
- **roll (degrees)** and **yaw (degrees)**: the two other angles. They are not visible in either view.
- **helices view order (space separated)**: the indices of the helices of the group in the order of the main view, from top to bottom. Each helix of the group must be there once.

The side view never shows the position or angles of a group.
All of them, also those not visible here, are used when exporting to oxDNA or oxView.
The Python package's documentation of [HelixGroup](https://scadnano.readthedocs.io/projects/python/en/latest/#scadnano.HelixGroup) explains the angles in more detail.

To move a group with the mouse, use the [move group mode](edit-modes.md#move-group-m) (press M): hold Shift or Ctrl and drag in the main view.
This moves the group shown in the side view, wherever you start dragging.

### Moving helices to another group

Right-click a helix and choose **set group…**.
This moves that helix and all selected helices to the group you choose, after the helices already there.
It needs a second group, and is not possible if only one of the two groups has a grid, or if two helices would get the same grid position.

## The context menu of a helix

Right-click the circle of a helix in either view, or an empty part of the helix in the main view.

| Item | What it changes |
| --- | --- |
| set min offset… | the [smallest offset](#offsets) |
| set max offset… | the [largest offset](#offsets) |
| set index… | the [index](#indices) |
| set tick marks… | the [major ticks](#major-ticks) |
| set roll… | the [roll](#rolls), in degrees |
| set position… or set grid position… | the [position](#position-of-a-helix), without or with a grid |
| set group… | the [group](#moving-helices-to-another-group) of this and the selected helices |

### Offsets

**set min offset…** sets the smallest offset of the helix, which can be negative.
**set max offset…** sets the *maximum offset*, which is one more than the largest offset of the helix: with 64, the last offset is 63.
The offsets can't be changed so that a domain would be outside its helix.

The dialogs have these options:

- **set the minimum by the domains on the helix**, or **set the maximum by the domains on the helix**: makes the helix just long enough for its domains on that side. A helix without domains stays as it is.
- **change**: which helices to change: *this helix*, *this and the selected helices* (if any are selected), or *all helices*.
- **give all helices the same maximum**: with the maximum set by the domains and *all helices* chosen, every helix gets the largest maximum that any of them needs, including helices without domains.

Helices can also get longer by themselves.
With **Edit → Dynamically update helices** checked, a helix gets longer when strands are moved, pasted or drawn past its ends.
It is off at first, and then strands can't go past the ends.
[Reflecting strands](strands.md#reflecting-strands) makes helices longer if needed, whatever this option says.

### Indices

**set index…** gives one helix another index, which no other helix may have.
To change many at once, for example to swap two, use Group → adjust helix indices…, which lists all helices of the group.
The strands stay on their helices.
If the view order of the group was by increasing index, it stays so, which means that the helices can change places in the main view.

### Major ticks

**set tick marks…** sets where the major ticks are.
The field **spacing** has three choices:

- **one distance**: the ticks are all as far apart as **distance** says.
- **repeated distances**: **distances** is a list such as `10 11`, which is used again from its start after the last one. This gives ticks that are 10, 11, 10, 11, … apart.
- **exact distances**: **distances** is the whole list. The first number is the offset of the first tick, and each other one is the distance from the tick before. So `0 10 11 10` puts ticks at 0, 10, 21 and 31, and nowhere else.

With the first two, **first tick mark** is the offset of the first tick.
It can't be before the smallest offset of the helix.

**change** chooses the helices: those [listed above](#offsets), or *the helices listed below*, whose indices you then type in the field **helices**.

Until you set them, the ticks are 8 apart on the square grid and without a grid, and 7 apart on the honeycomb and hex grids, starting at the smallest offset.
View → [Major ticks](display.md#major-ticks) shows the offsets of the ticks and the distances between them.

### Position of a helix

In a group with a grid, **set grid position…** asks for *h* and *v*.
Two helices of a group can't be at the same grid position.
In a group without a grid, **set position…** asks for *x*, *y* and *z* in nanometers.
Both are relative to the position of the group.

Moving a helix in the side view changes its distance to its neighbors in the main view, but not the order of the helices there.

## Rolls

The *roll* of a helix turns it about its axis.
With roll 0, the backbone of the forward strand points straight up in the side view at the smallest offset of the helix.
A positive roll turns it clockwise.
The roll is in degrees, and is kept between 0 and 360.

From each offset to the next, the backbone turns clockwise by 360 degrees divided by the *bases per turn*, which is 10.5 unless you change it.
Insertions and deletions are counted.
The backbone of the reverse strand is the *minor groove angle* clockwise from that of the forward strand at the same offset, 150 degrees unless you change it.

To see these angles, check View → [Slice bar](edit-modes.md#the-slice-bar), and drag the bar in the main view to an offset.
The side view then has two arrows in each helix, in the colors of the strands at that offset, or black where there is no strand.
The tooltip of the helix gives the two angles in degrees.

### Setting rolls from crossovers

In a real structure, a crossover is where the backbone of a strand passes from one helix to the other, so there it should point to the other helix.
The *strain* of a crossover is the angle between where its backbone points and the direction of the helix it goes to.
These commands choose the rolls that fit the crossovers:

- **Edit → Helix rolls → Set helix rolls to unstrain crossovers** changes the rolls of all helices. For each helix, it makes the sum of the squares of the strains as small as possible. If crossovers are thought of as springs that resist turning, this is the roll with the least total energy. You can thus first place crossovers at reasonable offsets, and then fit the rolls to them as well as possible.
- **Edit → Helix rolls → Set \*selected\* helix rolls to unstrain crossovers** does the same only for the selected helices.
- **unstrain backbone here**, in the context menu of a crossover, turns the two helices of this crossover so that their backbones point at each other there. Other crossovers are ignored, and can get more strain.

The first two use only crossovers between different helices of the same group.
Loopouts do not count.
A helix without such crossovers keeps its roll.

## Setting coordinates from crossovers

The commands above turn helices that stay in place.
**Edit → Helix rolls → Set helix coordinates based on crossovers** also moves them, so that at one crossover between each two consecutive helices, the backbones point exactly at each other.
This is useful for shapes that are on no grid, such as a tube with any number of helices.

It works on the group shown in the side view, whose grid must be `none`; otherwise the item is disabled.

1. Select the helices to move, or none to use all helices of the group. At least two are needed.
2. Optionally, select a crossover between two consecutive helices, at most one for each pair. To select crossovers, turn on the crossover select mode (Alt+C). *Consecutive* means in the view order of the group.
3. Choose the command.

The first helix keeps its position and roll.
Each next one is put where the backbone of the helix before it points at their crossover, at the distance of two helix radii and the gap between helices, and is turned so that its own backbone points back.
Its *z* does not change.

There must be a crossover between each two consecutive helices.
For two helices between which you selected none, the leftmost one is used.
Two options in the same menu say which kinds count for this:

- **Default to leftmost scaffold crossover**
- **Default to leftmost staple crossover**

If only one is checked, the leftmost crossover of that kind is used.
If both are checked, as they are at first, the leftmost of either kind is used.
They can't both be unchecked.
They are ignored in a design without a scaffold.

## Geometric parameters

**Edit → Set geometric parameters…** sets the measures of DNA that the program assumes:

| Parameter | Default | Meaning |
| --- | --- | --- |
| rise per base pair (nm) | 0.332 | The length of a helix that one base pair takes up, which is the width of a base in the main view. |
| helix radius (nm) | 1 | The radius of a helix. |
| inter helix gap (nm) | 1 | The gap between two helices next to each other. Twice the radius plus this gap is the distance between their centers. |
| bases per turn | 10.5 | The number of bases in one full turn of DNA. |
| minor groove angle (degrees) | 150 | The angle of the minor groove, looking along the axis of the helix. |

They affect how the design is drawn, the angles of the backbones and the commands that use them, and the exports to oxDNA and oxView.

They apply to every group that has no parameters of its own.
To give a group its own, for example for an RNA helix next to DNA helices, use **Group → adjust current group geometry…**, which has the same fields and starts with the values used so far.
From then on, changes to the parameters of the design no longer affect that group.

## Inverting the y-axis

Normally both views use *screen coordinates*, where *y* increases downward.
With **View → Invert y-axis** checked, they use Cartesian coordinates, where *y* increases upward.

This looks at the same design from another side, turned by 180 degrees about the *z* axis, and does not change the design:

- In the side view, *y* points up and *x* points to the left. The arrows of the backbones turn along, so an angle of 0 points down.
- In the main view, *z* still points to the right, but the helices are listed from bottom to top, and a positive pitch turns a group counterclockwise. The forward strand is still on the top half of each helix.

**View → Axis arrows**, on at first, draws the axes in the corner of each view: *x* in red, *y* in green and *z* in blue.
