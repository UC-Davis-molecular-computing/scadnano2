# Terminology

This page explains the parts of a scadnano design and the words used for them in the menus, in the rest of this documentation, and in the [Python package](https://scadnano.readthedocs.io/projects/python/).

## The side view and the main view

The *side view* on the left shows the DNA helices head on, as circles.
The *main view* in the center shows them from the side, as rows of bases with the strands on them.
Moving to the right in the main view is like moving into the screen in the side view.

The side view assumes that all helices it shows are parallel.
A design whose helices are not all parallel uses several [helix groups](#helix-groups): the helices of one group are parallel, and different groups can have different angles.
The side view shows one group at a time; the main view shows all of them.
Most designs have a single group.

## An example design

A design is saved in a `.sc` file, which is text in the [JSON format](https://en.wikipedia.org/wiki/JSON).
You never have to read or write one, but it shows what a design consists of, and the Python package uses the same model.
This design has two helices, a scaffold with a loopout, and two staples, with some insertions, deletions and a modification:

```json
{
  "grid": "square",
  "helices": [
    { "max_offset": 48, "grid_position": [0,0] },
    { "max_offset": 48, "grid_position": [0,1] }
  ],
  "modifications_5p_in_design": {
    "/5Biosg/": {
      "display_text": "B",
      "vendor_code": "/5Biosg/",
      "location": "5'"
    }
  },
  "strands": [
    {
      "color": "#0066cc",
      "sequence": "AACGTAACGTAACGTAACGTAACGTAACGTAACGTAACGTAACGTAACGTAACGTAACGTAACGTAACG",
      "domains": [
        { "helix": 1, "forward": false, "start": 8, "end": 24, "deletions": [20] },
        { "helix": 0, "forward": true, "start": 8, "end": 40, "insertions": [[14,1], [26,2]] },
        { "loopout": 3 },
        { "helix": 1, "forward": false, "start": 24, "end": 40 }
      ],
      "is_scaffold": true
    },
    {
      "color": "#f74308",
      "sequence": "ACGTTACGTTACGTTTTACGTTACGTTACGTT",
      "domains": [
        { "helix": 1, "forward": true, "start": 8, "end": 24, "deletions": [20] },
        { "helix": 0, "forward": false, "start": 8, "end": 24, "insertions": [[14,1]] }
      ]
    },
    {
      "color": "#57bb00",
      "sequence": "ACGTTACGTTACGTTACGCGTTACGTTACGTTAC",
      "domains": [
        { "helix": 0, "forward": false, "start": 24, "end": 40, "insertions": [[26,2]] },
        { "helix": 1, "forward": true, "start": 24, "end": 40 }
      ],
      "5prime_modification": "/5Biosg/"
    }
  ]
}
```

This is how the main view shows it:

![The example design, with names for a scaffold, a staple, both ends, a crossover, a loopout, an insertion, a deletion and a modification](images/example-design.png)

To see it, save this text in a file whose name ends in `.sc` and open the file in scadnano.

## Helices and offsets

A design consists of a list of *helices* and a list of *strands*.

Each helix has an *index*, a whole number shown in its circle in both views.
In the file it is the field `idx`.
Without that field, the helices are numbered 0, 1, 2, … in the order of the list.

Each helix has a range of whole-number *offsets*.
An offset is a place along the helix where a base of a strand can go, and there are two such places at each offset, one for each direction.
The *minimum offset* is the first one, and the *maximum offset* is one more than the last.
In the example, the minimum is 0 and the maximum is 48, so each helix has the 48 offsets 0 to 47.

Every 7 or 8 offsets, or at other distances that you choose, a thicker line called a *major tick* crosses the helix.
Major ticks only help with counting and with lining up crossovers.

The *roll* of a helix is the angle, in degrees, by which it is turned about its own axis.
It says where the backbones of the strands point at each offset.
See [Rolls](helices.md#rolls).

## Grids and positions

A *grid*, also called a lattice, is one of `square`, `honeycomb`, `hex` and `none`.
On one of the first three, each helix has a *grid position* of two whole numbers.
With the grid `none`, each helix has a *position* instead: its *x*, *y* and *z* coordinates in nanometers.
See [Grids](helices.md#grids).

Strictly, the grid belongs to a helix group, not to the whole design.
A design with one ordinary group can have the grid at the top of the file, as in the example.

## Helix groups

Each helix belongs to a *helix group*.
Unless you make others, this is the one named `default_group`.
A group has a grid, a position, three angles (*pitch*, *roll* and *yaw*), and the order in which its helices are listed in the main view.
It can also have [geometric parameters](helices.md#geometric-parameters) of its own.

In the file, `groups` gives these for each group name, and the field `group` of a helix names its group.
See [Helix groups](helices.md#helix-groups).

## Strands and domains

A strand is a list of *domains* in order from its 5' end to its 3' end.
Most of them are *bound domains*: each is a stretch of the strand that is contiguous on a single helix.
The name is a bit misleading, since a bound domain does not have to be bound to another strand, but most are meant to be.
In the menus, and in most of this documentation, "domain" alone means a bound domain.

A bound domain has four properties:

| Field | Meaning |
| --- | --- |
| `helix` | the index of its helix |
| `forward` | its direction: `true` for *forward*, `false` for *reverse* |
| `start` | its smallest offset |
| `end` | one more than its largest offset |

As with indexes in many programming languages, the start is included and the end is not.
So a domain with `end` 8 is right next to one with `start` 8.

A forward domain is drawn on the top half of the helix, with its 5' end on the left.
A reverse domain is drawn on the bottom half, with its 5' end on the right.
Two domains in the same direction on the same helix can't overlap.

The 5' end of a strand is drawn as a square, and the 3' end as a triangle.

## Crossovers, loopouts and extensions

Two bound domains that follow each other in a strand are joined by a *crossover*.
It has no bases, and the file does not mention it: it is implied by the two domains.

A *loopout* is a single-stranded part of a strand between two bound domains, and is on no helix.
It is drawn much like a crossover, but has one or more bases, and is listed in the file between the two domains.
In the example, `{ "loopout": 3 }` is a loopout of 3 bases.

An *extension* is a single-stranded part at the 5' or 3' end of a strand, also on no helix.
It can model, for example, a toehold for strand displacement.
See [Loopouts](strands.md#loopouts) and [Extensions](strands.md#extensions).

Loopouts and extensions can't be next to each other, a strand can't start or end with a loopout, and every strand has at least one bound domain.

## Insertions and deletions

A *deletion* (a *skip* in cadnano) is an offset of a bound domain where the strand has no base.
An *insertion* (a *loop* in cadnano) is an offset where the strand has extra bases.
In the example, `"deletions": [20]` leaves out the base at offset 20, and `"insertions": [[14,1], [26,2]]` adds 1 base at offset 14 and 2 bases at offset 26.
With them, the length of a domain differs from the number of offsets it covers.
See [Insertions and deletions](strands.md#insertions-and-deletions).

## Scaffold and staples

Each strand has a *color*, and can be marked as a *scaffold*.
A DNA origami has at least one scaffold, and can have more.
All other strands in such a design are called *staples*.
A scaffold can have either direction on any helix.

The idea of DNA origami is that every staple binds only to the scaffold, never to another staple, and that the scaffold does not bind to itself or to another scaffold.
scadnano does not enforce this, and there are good reasons for strands other than the scaffold to bind to each other, for example for DNA [walkers](https://doi.org/10.1038/nature09026) or [circuits](https://doi.org/10.1038/nnano.2017.127) on the surface of an origami.
The [original paper](https://doi.org/10.1038/nature04586) explains how to design DNA origami.

## DNA sequences and modifications

A strand can have a DNA sequence, but does not need one.
It is often best to finish most of the design before assigning DNA, because it is not always clear what should happen to the sequence when a strand changes: when a strand of 5 bases gets longer, what are the new bases?
A base that is not known is written as `?`.

A *modification* is something attached to a strand, such as a biotin or a fluorophore, at its 5' end, its 3' end or a base between them.
See [DNA sequences and modifications](dna.md).

## Circular strands

A *circular* strand has no 5' or 3' end: its last domain is joined to its first.
There are two ways to make one from a strand:

- Add a crossover between its own 5' and 3' ends.
- Ligate its 5' and 3' ends, if they are next to each other on the same helix, and the strand has at least one crossover.

In the file, a circular strand has the field `circular`, and the crossover from the last domain in the list to the first is implied:

```json
{
  "circular": true,
  "color": "#0066cc",
  "domains": [
    {"helix": 0, "forward": true, "start": 0, "end": 16},
    {"helix": 1, "forward": false, "start": 0, "end": 16}
  ]
}
```

See also [Circular strands](strands.md#circular-strands) in Editing strands.

Circular strands are mostly useful as intermediate steps while editing.
Make them linear in the end, by a nick or by deleting a crossover, unless you really mean to have a circular strand.

- A DNA sequence still has to begin somewhere on the circle: at the 5' end of the first domain in the list. Hover over the strand to see where that is; the tooltip gives it as the 5' end. There is no direct way to choose another place.
- A circular strand can't have extensions, and it must keep at least one crossover, so the last one can't be converted to a loopout.
- The pencil does not move the crossovers and loopouts of a circular strand.
- A list of DNA sequences to order says nothing about a strand being circular: its sequence is written like that of a linear one.
