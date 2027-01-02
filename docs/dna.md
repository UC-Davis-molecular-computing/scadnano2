# DNA sequences and modifications

A strand can have a DNA sequence, but does not need one. It is often best to finish the strands first, and to assign DNA at the end.

The items on this page are in the menu that opens when you right-click a strand. Unless noted otherwise, they change the clicked strand and all selected strands.

**View → DNA → DNA sequences** shows or hides the bases; see [Display options](display.md#dna).

## Assigning a DNA sequence

In a DNA origami, you typically assign the sequence of M13 to the scaffold, and let scadnano give each staple the complement of the scaffold where it binds.

Right-click the strand and choose **edit DNA → assign DNA…**. The title of the dialog says how many bases the strand has. This item changes only the clicked strand, and the strands bound to it.

```{image} images/dna-dialog.png
:alt: The dialog for assigning DNA, with the sequence of M13 chosen
:width: 560px
```

- **sequence:** The DNA sequence, from the 5' end to the 3' end. It can have the letters A, C, G and T, in upper or lower case, and the wildcard `?` for bases that are not known. Spaces and line breaks are left out. If it is longer than the strand, the rest is not used. If it is shorter, the other bases, at the 3' end, get the wildcard `?`.
- **sequence of a scaffold:** Uses the sequence of a common scaffold instead of the one typed above. See [Sequences of scaffolds](#sequences-of-scaffolds).
- **rotation:** At which base the sequence of the scaffold starts. Only for the sequence of a scaffold.
- **assign the complement to the strands bound to it:** If checked, which is the default, all strands bound to this one get the complement of the sequence where they are bound. If not, only this strand changes. That lets you design mismatches on purpose, for instance.
- **refuse to change DNA that the bound strands already have:** If checked, which is the default, the sequence is not assigned if it would change a base that a bound strand already has. See [Strands that already have DNA](#strands-that-already-have-dna). Only available with the option above.

The dialog remembers the last two choices until the page is reloaded.

### Sequences of scaffolds

These sequences can be chosen:

| Name | Bases |
|---|---|
| M13 (p7249, standard variant) | 7249 |
| M13 (p7560) | 7560 |
| M13 (p8064) | 8064 |
| M13 (p8634) | 8634 |
| Tilibit CS3-L | 7559 |
| Tilibit CS4 | 7557 |

The standard variant of M13 is also known as M13mp18. "Information about sequence variants" in the dialog opens the description of the variants in the [documentation of the Python package](https://scadnano.readthedocs.io/projects/python/en/latest/#scadnano.M13Variant).

M13 is circular, so its sequence can start at any base. [GenBank](https://www.ncbi.nlm.nih.gov/nuccore/X02513.1) lists the bases of the standard variant from a particular point, called 0 here. The rotation is how many bases after that point the sequence starts. For example, for the circular sequence AACCGGTT:

- rotation 0: AACCGGTT
- rotation 1: ACCGGTTA
- rotation 2: CCGGTTAA
- rotation 3: CGGTTAAC

Choosing the standard variant sets the rotation to 5587, which Rothemund recommends in Supplemental Note S8 of the [original paper on DNA origami](https://doi.org/10.1038/nature04586). It is called 5588 there, because that paper counts from 1. For the other sequences, the rotation starts at 0.

If the scaffold strand in the design is shorter than the chosen sequence, only as many bases as the strand has are used. The real scaffold still has the others, as a loop between the 5' and 3' ends of the strand.

### How bound strands get the complement

Two strands are bound where they have domains on the same helix, at the same offsets, in opposite directions. Each base of a bound strand that lies across from a base of the assigned strand gets its complement. Other bases of the bound strand keep their DNA, or get `?` if the strand had none. A `?` in the assigned sequence changes nothing on the bound strand.

For example, suppose that a staple binds to two scaffolds. Assigning DNA to the first scaffold gives the staple its complement where the two are bound, and `?` elsewhere. Assigning DNA to the second scaffold then replaces those `?`.

If a strand binds to itself, as in a hairpin, its bases are those of the sequence you assign. The complement is only used for its bases that are `?`.

Insertions and deletions must match where the strands are bound. If only one of two bound strands has an insertion or deletion at an offset, or their insertions have different lengths, the dialog says at which helix and offset, and nothing is assigned. See [Insertions and deletions](strands.md#insertions-and-deletions) for how to find and fix these places.

### Strands that already have DNA

You can assign DNA to a strand that already has some. The new sequence replaces the old one.

On the strands bound to it, "refuse to change DNA that the bound strands already have" protects known bases. If a base A, C, G or T of a bound strand would become a different one, the dialog says where, and nothing is assigned. A `?` can always be replaced. This is useful if only some of the strands have DNA, and you believe that the new sequence is compatible with them, and want scadnano to check that.

If you do want to replace everything, for instance to try another rotation of M13, uncheck that option, or remove the DNA first.

### Getting the complement from bound strands

**edit DNA → assign DNA complement from bound strands** goes the other way: the clicked and selected strands get the complement of the strands bound to them that already have DNA. Use it for strands that were added or moved after the DNA was assigned.

Where these strands are bound, their known bases are replaced. If two of these strands are bound to each other and have mismatches, the bases of one of them are kept and the other is changed.

## DNA when strands are edited

When strands are moved, cut or joined, every base keeps its DNA. Bases that are added to a strand with DNA, for instance by making a domain longer, get `?`. The strands bound to it are not updated by themselves. To update the staples after such a change, assign the DNA of the scaffold again, or choose "assign DNA complement from bound strands" for the staples.

## Removing DNA

**edit DNA → remove DNA…** is only there if the clicked strand or a selected one has DNA. It has two options:

- **also from the strands bound to them** also removes the DNA of all strands bound to the clicked and selected ones. It is checked at first.
- **from all strands** removes all DNA from the design.

## Wildcards

The wildcard `?` stands for a base that is not known. A strand has DNA for all of its bases or for none, so where only some are known, the others are `?`.

In files of [DNA sequences](exporting.md#dna-sequences), wildcards are written as `?`, so replace them before ordering strands. In files for oxDNA and oxView, they are T.

## Mismatches

A red star marks each base that is not complementary to the base across from it, if both strands have DNA. A known base across from a `?` is marked too, as is an offset where an insertion or deletion is on only one of the strands. **View → Warnings → Show DNA base mismatches** turns the stars on and off.

Mismatches can be there on purpose. To put some in a design, assign DNA to a strand with "assign the complement to the strands bound to it" unchecked.

## Names of domains that bind

Some designs are described by names of domains instead of DNA sequences: a domain named `a*` binds to a domain named `a`. See [how to name domains](strands.md#names-and-labels).

**edit name → assign domain name complement from bound strands** names all domains of the clicked and selected strands after the domains bound to them: `a*` if the other is named `a`, and `a` if the other is named `a*`. It only uses bound domains that have a name and the same start and end.

To do this for single domains instead of all domains of a strand, turn on the select mode "domain". Then only the clicked and selected domains are named. If two of them are bound to each other, one is named after the other.

A magenta star marks two named domains that overlap on a helix in opposite directions and don't match. Domains match if their names are the same except that one ends in `*`, and if they have the same start and end. Domains that overlap only partially do not match. Hover over a star to see the two names. **View → Warnings → Show domain name mismatches** turns these stars on and off.

## Modifications

A modification is a molecule attached to a strand, such as a biotin or a fluorophore. It can be at the 5' end, at the 3' end, or internal, which means at a base inside the strand.

![A strand with a biotin at the 5' end, another inside, and Cy3 at the 3' end](images/modifications.png)

The main view shows each modification as a short text. **View → Modifications** has options for how they are drawn; see [Display options](display.md#modifications).

### Adding a modification

Right-click a strand, or one of its ends, and choose **add modification…**.

- **where:** 3', 5' or internal. It starts as the end that was clicked, or as internal if the click was elsewhere. A circular strand can only get internal modifications.
- **display text:** The text that shows the modification in the main view, such as B for biotin.
- **vendor code:** The code of the modification at the company that makes the strand, such as `/5Biosg/` for a 5' biotin from IDT. It is written into the [exported DNA sequences](exporting.md#formats).
- **connector length:** The number of lines in the "connector" that separates the text from the strand, 4 at first. Use different lengths to keep texts from covering each other.
- **index of the base:** Only for internal modifications. The base at which to attach it, counted from 0 at the 5' end of the strand. It starts as the base that was clicked.
- **attached to a base:** Only for internal modifications. Check it if the modification is attached to a base, such as the internal biotin `/iBiodT/`. In exported sequences, the vendor code then replaces the letter of the base. Uncheck it if the modification goes between bases, such as the carbon linker `/iSp9/`. The vendor code is then written after the base with the given index.
- **allowed bases:** Only for internal modifications attached to a base. The bases to which it can be attached, as letters without spaces. For instance, IDT can attach `/iBiodT/` only to a T, so type T. Another base, or a `?`, is not refused here, but [exporting the DNA sequences](exporting.md#dna-sequences) fails until the base or the modification is changed.

The next time, the dialog starts with the modification that was last added at the same kind of place.

An internal modification is added only to the clicked strand. To add a 5' or 3' modification to many strands at once, turn on the select mode "5' strand" or "3' strand", select the ends, and right-click one of them. The modification is added to the clicked strand and to all strands whose ends of that kind are selected. If both 5' and 3' ends are selected, a 5' modification is added only to the 5' ends.

An end or a base has at most one modification of a kind. Adding another replaces it.

### Modifications with the same vendor code

All modifications of the same kind (5', 3' or internal) with the same vendor code are one modification, used in several places. If you add or edit one, all others of that kind with its vendor code in the design get the same text, connector length and allowed bases.

### Editing and removing modifications

Right-click the text of a modification:

- **edit modification…** changes its fields, and those of the selected modifications of the same kind. Its place can't be changed; remove the modification and add it elsewhere.
- **remove modification** removes it and all selected modifications, of any kind.

Use the select mode "modification" to select several. The Delete key also removes the selected ones.

An internal modification stays on its base when the strand is edited, and is removed with it. Internal modifications on the bases of loopouts and extensions are kept and exported, but not shown in the main view.
