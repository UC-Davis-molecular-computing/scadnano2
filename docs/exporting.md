# Exporting and importing

The Export menu writes a design, its DNA sequences or pictures of it to files for other programs. To save a design so that you can continue editing it, use File → Save instead; see [](files.md). None of the exports contains all of the design, and exporting does not count as saving.

The exported file goes to the download folder of the browser. It has the name of the design's file with another extension. SVG files also have `_side`, `_main` or `_selected` added to the name. Files with DNA sequences have the fixed names given [below](#formats).

## SVG images

SVG is a format of vector graphics, which stay sharp at any size. It is good for figures in papers and slides.

| Menu entry | What is in the picture |
| --- | --- |
| SVG side view | The cross-section of the helices, for the helix group shown in the side view. |
| SVG main view | All of the main view, also the parts that are outside of the window. |
| SVG of selected strands | Only the selected strands, without helices. Select whole strands, with the [select mode](navigation.md#select-modes) "strand", not only parts of them. |

The pictures follow the options of the [View menu](display.md): what is hidden on the screen is not in the file. Selected strands and helices look as if they were not selected, and the axis arrows are left out. Whether the picture of selected strands has the base pairs with other strands is an [option of its own](display.md#base-pairs).

Three options in the Export menu change the pictures:

| Option | Default | What it does |
| --- | --- | --- |
| export svg text separately (PPT) | off | Writes every letter as a text element of its own, without the white outlines around letters. Use it if you will import the file into PowerPoint, which supports less of SVG and can show the text strangely. |
| export 5' end squares | on | If off, the squares at the 5' ends of strands are left out. |
| export 3' end arrowhead | on | If off, the arrowheads at the 3' ends of strands are left out. |

In the file, the things of one kind, such as crossovers or DNA letters, are in one group with a name. In a program such as [Inkscape](https://inkscape.org), a free SVG editor, you can hide or remove them together.

Programs differ in how they show SVG files. If a picture looks wrong, open it in Inkscape or a browser before you [report a problem](https://github.com/UC-Davis-molecular-computing/scadnano2/issues).

## Images on the clipboard

Edit → Copy/Paste/Select → Copy image, or Ctrl+I (Cmd+I on a Mac), copies a PNG image of the selected strands to the clipboard. You can paste it into programs such as PowerPoint or Inkscape. It shows the same as SVG of selected strands, and follows the two options about 5' and 3' ends.

A PNG image consists of pixels, which become visible when you zoom in. Use SVG of selected strands for a picture that stays sharp.

## DNA sequences

**DNA sequences…** opens a dialog and writes the sequences of the strands to a file, for ordering them or for use in other programs. For more control than the dialog gives, use the [Python package](https://scadnano-python-package.readthedocs.io). How strands get their sequences is described in [](dna.md#assigning-a-dna-sequence).

The dialog starts with your last choices, until you leave or reload the page.

### Which strands

| Option | Default | What it does |
| --- | --- | --- |
| include scaffold | off | Also exports strands that are scaffolds. |
| include only selected strands | off | Leaves out all strands that are not selected. |
| exclude selected strands | off | Leaves out the selected strands. |

The last two can't be combined. A selected scaffold is exported only with **include scaffold**.

### Formats

| export format | File | What it is for |
| --- | --- | --- |
| IDT Bulk (.txt) | `sequences.txt` | The "bulk input" web page of [IDT](https://www.idtdna.com), for strands in individual tubes. This is the default. |
| IDT 96-well plate(s) (.xlsx) | `sequences.xlsx` | The plate upload web page of IDT, for 96-well plates. |
| IDT 384-well plate(s) (.xlsx) | `sequences.xlsx` | The same for 384-well plates. |
| CSV (.csv) | `sequences.csv` | A name and a sequence in each line, separated by a comma. No company uses this format; it is for spreadsheets and your own programs. |

In all formats:

- A strand without a name gets one made of its two ends, as in cadnano. `ST2[10]3[7]` is a strand that starts at offset 10 of helix 2 and ends at offset 7 of helix 3. Scaffolds start with `SCAF` instead of `ST`.
- A strand without a sequence has `*****NONE*****` in place of it.
- Modifications are written as their vendor codes, such as `/5Biosg/`. An internal modification that is attached to a base replaces its letter. One that goes between bases comes after the letter.

**Bulk.** Each line has the name, the sequence, the scale and the purification of a strand, such as

```text
strand_name,AAAAACCCCCGGGGG,25nm,STD
```

Scale and purification come from the strand's vendor fields. To set them, right-click the strand and choose [edit vendor fields → assign scale/purification…](strands.md#vendor-fields). Strands without them get `25nm` (25 nmole) and `STD` (standard desalting).

### Delimiters

**delimiter between IDT fields** (default: a comma) separates the name, sequence, scale and purification in the bulk format. With `;`, the line above is `strand_name;AAAAACCCCCGGGGG;25nm;STD`. It must not occur in a field, for example in the name of a strand. If it does, the export is refused with a message that says where.

**delimiter between DNA sequences of domains** (default: none) goes between the sequences of the domains, loopouts and extensions of a strand, and after and before the codes of modifications at its ends. With a space, a strand of three domains of length 5 is `AAAAA CCCCC GGGGG`. It applies to all formats.

### Plates

An Excel file for plates has one sheet for each plate, with the columns Well position, Name and Sequence.

By default, the strands fill the wells in order, and the sheets are called plate1, plate2 and so on. A new plate is started when one is full. If that would leave too few strands for the last plate, the one before it is not filled, so that the last one has at least 24 strands, or 96 on a 384-well plate. IDT charges extra for plates with fewer. A design with fewer strands in total gets one plate with all of them.

**column-major well order (uncheck for row-major order)** (default: on) fills the wells in the order A1, B1, C1, and so on. If it is off, the order is row-major: A1, A2, A3, and so on. This is the order of the wells, not of the strands, which you can [sort](#order-of-the-strands) separately.

**use the plates and wells assigned to the strands** (default: off) puts each strand into the plate and well in its vendor fields. There is a sheet for each plate, named after it, with the strands in column-major order of their wells. Assign the plates and wells with [edit vendor fields → assign plate/well…](strands.md#vendor-fields) in the context menu of a strand, after giving it a scale and purification, or with the Python package. This is possible only if

- every exported strand has a plate and a well,
- each well is a letter and a number, such as A1,
- no two strands are in the same well of a plate, and
- the names of the plates have at most 31 letters, which is the limit of Excel for the name of a sheet.

It is not checked whether a plate has such a well: P24, for example, exists only on a 384-well plate.

If you export plates, and strands have plates or wells assigned but this option is off, a message says that they are not used.

### Order of the strands

Strands are normally exported in the order in which they are stored in the `.sc` file. Check **sort strands** (default: off) to sort them by the position of one of their parts.

**column-major strand order (uncheck for row-major order)** (default: on) sorts first by offset and then by helix index. If it is off, the order is row-major: first by helix index, then by offset. For strands that start at offsets 5 and 10 of helices 0 and 1, written as (helix, offset):

- column-major order is (0,5), (1,5), (0,10), (1,10)
- row-major order is (0,5), (0,10), (1,5), (1,10)

**strand part to sort by** says which position counts:

| Choice | Position |
| --- | --- |
| 5' | The 5' end. This is the default. |
| 3' | The 3' end. |
| 5' or 3' | The end that comes first in the chosen order. |
| top left domain | The start of the domain with the smallest helix index, and of those, the one with the smallest offset, wherever it is in the strand. |

## DNA sequences (cadnano v2 format)

Writes the staples to `cando_sequences.csv`, a CSV file like the one that cadnano v2 exports. It is useful, for example, for the atomic model generator of CanDo. The columns are Start, End, Sequence, Length and Color. Start and End are written as `helix[offset]`. Bases without DNA are question marks. Modifications, names and scaffolds are not in the file.

## cadnano v2

**cadnano v2** writes a `.json` file for [cadnano version 2](https://github.com/douglaslab/cadnano2).

**cadnano v2 no whitespace** writes the same without spaces and line breaks, also in the name of the design. Use this file with CanDo, which otherwise gives a confusing error: "Bad .json file format is detected in 'structure.json'. Or no dsDNA or strand crossovers exist."

**cadnano v2 export instructions** opens the page of the Python package about exporting to cadnano.

### Conditions for the design

The format of cadnano can't express every design. If a design does not meet these conditions, a message says what is wrong, and nothing is exported.

- It has at least one helix, and all helix groups are on the square grid, or all are on the honeycomb grid.
- There are no loopouts or extensions.
- Scaffolds go forward on helices with even numbers and in reverse on helices with odd numbers. Staples go the other way.
- Helices with even numbers are at grid positions whose two coordinates have an even sum, and those with odd numbers where the sum is odd. On the square grid, it is also fine if it is the other way around for all helices of a group.
- No domain is at a negative offset.
- Where there are two strands at an offset of a helix, both have the same insertion or deletion there, or none.
- A domain of only one offset is at the end of a linear strand, next to a crossover to another helix.

### What changes

The file keeps the helices with their numbers, grid positions and order, the strands with their colors, and the insertions and deletions. It has no DNA sequences, modifications, names, labels, vendor fields, rolls, geometric parameters, smallest offsets of helices or helix groups. So keep the `.sc` file too.

All helices get the same length, which is a multiple of 32 on the square grid and of 21 on the honeycomb grid, and large enough for the longest helix. A length that is a multiple of both is avoided, since it does not tell which grid the design is on.

Helices are moved in the grid only if cadnano could not have them where they are. This happens if a row or column is negative, if all even helices are at odd positions, or if the helices of two groups are in the same place.

## Importing from cadnano v2

File → Import cadnano v2… opens a `.json` file of cadnano version 2. Dragging the file into the window, or File → Open…, does the same, because such files are recognized by their content. Saving the design then writes a `.sc` file. The cadnano file is not changed.

- All helices must have the same length. cadnano files do not say which grid they use, so it is taken from this length: honeycomb if it is a multiple of 21, and otherwise square. A design on the square grid whose length is a multiple of both 21 and 32, such as 672, is therefore imported on the honeycomb grid. [Change the grid](helices.md#changing-the-grid) afterwards.
- cadnano files have no DNA sequences. [Assign them](dna.md#assigning-a-dna-sequence) after importing.
- Files in the newer format of cadnano 2.5 can't be read. cadnano 2.5 can export the format of version 2.

There is no import from oxDNA, oxView or SVG files.

## oxDNA and oxView

[oxDNA](https://oxdna.org) simulates DNA with a coarse-grained model, and [oxView](https://oxview.org) shows and edits 3D structures in the browser. Both formats give the position of every base in space.

| Menu entry | Files |
| --- | --- |
| oxView | One `.oxview` file, which can be loaded in oxView. It also has the colors of the strands and the base pairs. |
| oxDNA | A `.dat` file with the positions and a `.top` file with the strands. They can be loaded together in oxDNA or oxView. |

The positions are calculated as if every helix were a perfect double helix with the geometric parameters of the design: the rise per base pair, the helix radius, the gap between helices, the bases per turn and the minor groove angle. The rolls of the helices, and the positions and angles of helix groups, count as well. Crossovers between helices that are far apart are therefore stretched, and a structure usually has to be relaxed before it is simulated. oxDNA does not store the base pairs, which form in the simulation.

Bases without DNA are exported as T. A message names the strands concerned, because this can lead to unexpected behavior in simulations. For best results, assign DNA to every strand first. You can turn the message off in the [View menu](display.md#warnings).

**export only selected strands** (default: off) leaves all other strands out of both formats.

A design can't be exported if a domain next to a loopout or extension has no bases, because all are deleted: the loopout or extension then has no place to start from. Nor can a strand without any bases be exported.

## The oxView window

View → Show oxView shows the design in 3D in oxView, to the right of the main view. Drag the border between them to change the widths. It needs an internet connection.

The window follows the design: it is updated after every edit. Edits you make in oxView are not brought back to the design, and are lost at the next edit in scadnano.

At first, the window shows only the structure. Click in it and press M to show the controls of oxView.

After a click in the oxView window, keyboard shortcuts go to oxView, such as Ctrl+Z to undo or Delete to delete. Click anywhere in scadnano to use its own shortcuts again.

To find a base in the 3D structure, right-click it in the main view and choose **focus in oxView**. This selects the base in the oxView window and moves the camera there. To see the whole design again, use View → Autofit → Auto-fit current design.

When you open the window, a message warns of strands without complete DNA, whose unknown bases are shown as T. You can turn it off in the [View menu](display.md#warnings).
