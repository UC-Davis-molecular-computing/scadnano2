# Autostaple and autobreak

Autostaple and autobreak design the staples of a DNA origami in two steps. Autostaple puts long "precursor" staples everywhere the scaffold is, and chooses where the crossovers go. Autobreak then cuts them with nicks into staples of useful lengths. You can use each without the other: autobreak also works on staples that you have drawn yourself.

After autostaple, the staples are long:

![A design of six helices after autostaple](images/autostaple.png)

After autobreak, they have from 15 to 60 bases:

![The same design after autobreak, with more and shorter staples](images/autobreak.png)

Both are in the Edit menu. Both are **experimental**: they may be modified or removed, and do not work on all designs. Each is a single edit, which Ctrl+Z undoes (Cmd+Z on a Mac).

Autostaple and the search for nicks follow [cadnano2](https://github.com/douglaslab/cadnano2), by Shawn Douglas, Nick Conway, Jonathan deWerd and others. The choice of nicks by binding energy follows pyOrigamiBreak; see [below](#thermodynamically-optimized).

## Autostaple

Edit → Autostaple (experimental) **removes all staples** of the design, that is, all strands that are not scaffolds. It then adds new ones along the whole scaffold. To make a strand a scaffold, right-click it and choose [set as scaffold](strands.md#scaffold).

The new staples go in the direction opposite to the scaffold. They have the same insertions and deletions, and the complement of the scaffold's DNA if it has any. Many of them are very long, and some are circular, which is why they need nicks.

### Where crossovers go

Crossovers go between two helices that are neighbors in the grid, in the same helix group, and have the scaffold in opposite directions. Their positions are those where the backbones of the two staples are near each other. For each pair of neighbors, these repeat every 32 bases on the square grid and every 21 bases on the honeycomb grid. The positions are measured from offset 0, and do not depend on the [rolls](helices.md#rolls) of the helices.

At such a position, the staples cross over if there is scaffold on both helices, except if the position is

- so near an end of the scaffold on either helix that only one base of the staple would be left there,
- 4 or 5 bases from a crossover or loopout of the scaffold, or
- so near an end of the scaffold with a crossover or loopout that only two bases would be left there, or three at a left end.

The last two rules look only at the helix on which the staples go forward.

Where the scaffold ends on both helices just at such a position, the staples are joined there.

### What the design needs

- at least one scaffold
- a square or honeycomb grid, in every helix group that has scaffold
- scaffold in only one direction on each helix
- on a honeycomb grid, scaffold that goes forward on helices whose two grid coordinates have an even sum, and in reverse on the others

Otherwise, a message says what is wrong, and the design does not change.

## Autobreak

Edit → Autobreak… (experimental) opens a dialog and then puts nicks in strands.

If no strands are selected, it nicks all staples. If some are selected, it nicks only those, and the title of the dialog says how many. A scaffold is nicked only if it is selected and no staple is selected with it, so that selecting everything does not cut the scaffold.

### Options

The dialog starts with your last choices, until you leave or reload the page. All lengths are in bases. Insertions and deletions count: a staple's length is its real number of bases.

```{image} images/autobreak-dialog.png
:alt: The autobreak dialog with its default values
:width: 380px
```

| Option | Default | What it does |
| --- | --- | --- |
| method | thermodynamically optimized | How the best nicks are chosen. See [the two methods](#the-two-methods). |
| target length | 49 | Staples get as near to this length as possible. With "thermodynamically optimized", it is used only for strands that don't bind to a scaffold, and can be changed only if there are any. |
| min length | 15 | No staple is made shorter than this. |
| max length | 60 | No nicked staple is longer than this. |
| min distance to xover | 3 | There are at least this many bases between a nick and the nearest crossover, loopout or extension of the same strand. |

The lengths and the distance must be at least 1. The min length can't be more than the max length, and if the target length is used, it must be between the min length and the max length.

### Where nicks can go

A nick goes inside a domain, between two bases next to each other. It is never put at a crossover, in a loopout or in an extension, nor next to an insertion or deletion. The min distance to xover keeps it away from crossovers, loopouts and extensions.

Both methods look at all combinations of the allowed nicks for which every piece has an allowed length, and take the best one for each strand. A linear strand that already has an allowed length stays whole if nicks would not improve it. A circular strand always gets at least one nick, if that is possible.

Some strands can't be cut into pieces of allowed lengths. They stay as they are, and a message says how many of them are circular or longer than the max length, and where the first five are. To cut them, allow a larger range of lengths or a smaller distance to crossovers, or move crossovers. You can also [add nicks yourself](edit-modes.md#nick-n).

## The two methods

### Nearest to target length

This is the method of cadnano2. It makes the sum of the differences between the staples' lengths and the target length as small as possible. Of several solutions with the same sum, it takes the one with more even lengths. The DNA does not matter.

The dialog starts with this method if the design has no scaffold, or if only scaffolds are selected, because the other one needs staples that bind to a scaffold.

### Thermodynamically optimized

This method makes the staples bind to the scaffold as strongly as possible, as predicted by an energy model. The model and its numbers are those of the program [pyOrigamiBreak](https://github.com/douglaslab/pyOrigamiBreak) and of the paper that describes it:

> Tural Aksel, Erik J. Navarro, Nicholas Fong and Shawn M. Douglas. "Design principles for accurate folding of DNA origami". *PNAS*, 2024. <https://doi.org/10.1073/pnas.2406769121>

pyOrigamiBreak makes staples of 21 to 60 bases; to do the same, set min length to 21.

A staple of an origami usually binds to several parts of the scaffold, which are near each other in the folded structure but can be thousands of bases apart along the scaffold. Short staples bind weakly because they have few base pairs. Long ones have more, but often have to hold more parts of the scaffold together, which costs energy. The model weighs the two against each other.

#### The energy of a staple

For each possible staple, the model adds up the free energy Δ*G* of binding to a scaffold that is otherwise free. The more negative it is, the more strongly the staple binds. It has three parts.

**Finding the scaffold.** To bind, a staple has to leave the solution, which costs more the lower its concentration is. The cost is the same for every staple, about +10.4 kcal/mol. A staple needs enough base pairs to make up for it, which is a disadvantage of short staples.

**Base pairs.** The staple is divided into segments that bind to consecutive bases of the scaffold, without a crossover of either strand. An insertion or deletion that only one of the two strands has also ends a segment. For each segment, the nearest-neighbor model gives the energy of the double helix, as the sum of

- an energy for each two base pairs next to each other, which depends on their bases: with the salt assumed here, from about −0.2 kcal/mol for TA to −1.8 kcal/mol for GC, and −1.0 on average
- about +2.0 kcal/mol for starting the helix
- a very small term for each end of the segment with A or T

So segments with more base pairs, and with more G and C, bind more strongly, and a very short segment can cost more than it gains. The numbers are from SantaLucia and Hicks, [2004](https://doi.org/10.1146/annurev.biophys.32.110601.141800).

**Closing loops of the scaffold.** When a staple binds two segments one after the other, it has to bring two places of the scaffold together, which closes a loop of the scaffold. The model treats this loop as a flexible chain of single-stranded DNA. The longer it is, the less likely its ends are to meet. The length is that between the middles of the two segments along the scaffold, and on a circular scaffold, the shorter way around. Some examples:

| Loop (bases) | Cost (kcal/mol) |
| --- | --- |
| 16 | 3.0 |
| 100 | 4.9 |
| 1000 | 7.1 |

This part, and the correction for salt, follow Dunn and others, [2015](https://doi.org/10.1038/nature14860). If a staple goes from one scaffold to another, binding to the second one costs as much as finding the first.

#### From energy to the choice of nicks

The energy gives the probability that the staple is bound:

*P* = *e*<sup>−Δ*G*/*RT*</sup> / (1 + *e*<sup>−Δ*G*/*RT*</sup>)

where *R* is the gas constant and *T* the temperature. Autobreak chooses the nicks for which the product of the probabilities of all staples is as large as possible. If the staples bind independently, as the model assumes, this product is the probability that all of them are bound. One staple that binds badly makes the whole product small, so the method avoids weak staples rather than making strong ones even stronger.

#### Conditions

The conditions are fixed:

| Condition | Value |
| --- | --- |
| Temperature | 50 °C, near which origamis fold |
| Scaffold | 10 nM |
| Each staple | 100 nM |
| Magnesium | 12.5 mM |
| Tris | 40 mM |

#### Without a scaffold sequence

The energies depend on the DNA of the scaffold, so [assign its sequence](dna.md#assigning-a-dna-sequence) before you use autobreak. The staples do not need sequences.

Where the scaffold has no sequence, or bases that are not A, C, G or T, the average over all four bases is used, and the dialog says so if this is the case. The result then depends only on the lengths of the segments and the loops. With the real sequence, other nicks may be better.

A strand that does not bind to any scaffold has no binding energy. It is cut as with "nearest to target length".

#### What the result means

The result is the best one according to the model, for the nicks that are allowed. It is a prediction and not a guarantee that the origami folds well. The model looks at each staple alone, binding to a scaffold without other staples. It leaves out, among other things, that staples already bound bring parts of the scaffold nearer to each other, that staples can bind to themselves, to each other or to wrong places, and how fast they bind.

It differs from pyOrigamiBreak in these points:

- pyOrigamiBreak can also cut staples at crossovers, and autobreak does not.
- Where the scaffold has no sequence, pyOrigamiBreak makes up a random one instead of using the average.
- Autobreak also works with several scaffolds.
