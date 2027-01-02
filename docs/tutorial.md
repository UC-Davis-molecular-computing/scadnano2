# Tutorial: a DNA origami rectangle

This tutorial makes a DNA origami rectangle of 24 helices by hand: one scaffold, 216 staples, "twist correction", the sequence of M13, and a file to order the staples with.
Almost everything in such a design is a copy of something else, so most of the work is done by copying and pasting.

![The finished design: a blue scaffold on 24 helices, with staples in many colors](images/tutorial-finished.png)

You can download [the finished design](24_helix_rectangle.sc) and open it with **File → Open…** to compare.
To make the same design with a script, see the [Python tutorial](https://github.com/UC-Davis-molecular-computing/scadnano-python-package/blob/main/tutorial/tutorial.md).

If you have never used scadnano, do the [first design by hand](getting-started.md#a-first-design-by-hand) first.
It is much smaller, and explains the parts of the window.

Three things to know:

- If something goes wrong, press Ctrl+Z to undo it. On a Mac, use Cmd instead of Ctrl.
- "From 0 to 15" means that both the offsets 0 and 15 are included. The numbers above the top helix are offsets, and there is a thicker line every 8 offsets. The offset 16 is just right of the line at 16, and 15 is just left of it.
- Zoom in with the mouse wheel where you need to hit a certain offset. **View → Autofit → Auto-fit current design** shows everything again. To see the numbers on every helix, check **View → Major ticks → … offsets on all helices**. The menu stays open when you check something; press Esc to close it.

## Helices

1. Choose **File → Load example → empty**.
2. Press P for the pencil mode, and click in the side view, on the left. This adds helix 0.
3. Zoom out in the side view with the mouse wheel, and drag its background to move helix 0 to the top, so that there is room for 23 more helices below it.
4. Click directly below helix 0 to add helix 1, below that to add helix 2, and so on up to helix 23. They must be in one column, without gaps.
5. In the main view, right-click an empty part of any helix, and choose **set max offset…**. Enter 288 as the **maximum**, choose **all helices** under **change**, and click **OK**.
6. Press S for the select mode, and choose **View → Autofit → Auto-fit current design**.

```{image} images/tutorial-max-offset.png
:alt: The dialog for the maximum offset, with 288 for all helices
:width: 400px
```

Each helix now has the offsets 0 to 287.
The scaffold will use all of them: 24 · 288 = 6912 bases, which is most of the 7249 bases of M13.

![24 empty helices in both views](images/tutorial-helices.png)

Press Ctrl+S now, and save the design as `24_helix_rectangle.sc`.
Save it again from time to time.
In Firefox and Safari, the file goes to the downloads as `empty.sc` instead, and each save makes a new file, which you can rename.

## Scaffold

The scaffold goes back and forth between the helices.
In the left half it goes up, and in the right half down.
The line in the middle where the halves meet, at offset 144, is called the *seam*.

First, draw the scaffold on all helices, cut at the seam:

1. Press P, and drag along the **top** row of helix 0 from offset 0 to 287. This draws a strand that points to the right. If it is too short, press S, then Alt+E to be able to select ends, and drag its end.
2. Press S, right-click the strand, and choose **set as scaffold**. It turns blue.
3. Press N for the nick mode, and click the strand at offset 144. This cuts it in two.
4. Press S. The select mode **strand**, the topmost button next to those of the edit modes, must be on. It is at first. If it isn't, press Alt+S.
5. Press Ctrl+A to select both strands, Ctrl+C to copy them, and Ctrl+V to paste. Move the pointer to offset 0 in the **bottom** row of helix 1, and click. The copies point to the left, and are now selected, which is shown in pink.

   ![Two strands on helix 0, and their selected copies on helix 1](images/tutorial-paste.png)

6. Press Ctrl+A and Ctrl+C again, which copies all four strands. Press Ctrl+V, and click offset 0 in the **top** row of helix 2.
7. Press Ctrl+Shift+V ten times. This is [autopaste](strands.md#autopaste): each time, it puts another copy as far below the last one as you put the first. All 24 helices now have two strands.
8. Press L for the ligate mode, and click helix 0 at the nick, on either of the two ends. This joins the two strands on helix 0 again, where the scaffold goes from the left half to the right.

![The strands of the scaffold on all helices, without crossovers](images/tutorial-scaffold-domains.png)

Now add all crossovers at once:

1. Press S, then Alt+E, which makes all ends selectable instead of strands.
2. Press Ctrl+A to select all ends.
3. Choose **Edit → Connect selected ends by crossovers**.
4. Press Esc to deselect everything.

This command goes from top to bottom, and [connects each end to the next one below it](strands.md#connecting-many-ends-by-crossovers) where a crossover can go.
Helix 0 has ends only at the left and right, so helix 0 is connected to helix 1 there, helix 2 to helix 3, and so on.
At the seam, the first ends are those on helix 1, so helix 1 is connected to helix 2, helix 3 to helix 4, and so on.
Helix 23 is left with a nick at the seam, which is where the scaffold starts and ends.

![The scaffold, with crossovers at both edges and at the seam](images/tutorial-scaffold.png)

The real M13 is circular, and has no ends.
scadnano can also draw [circular strands](strands.md#circular-strands), but it is best to leave the scaffold linear: then it is clear where the DNA sequence starts.

## Staples

Draw one staple of each kind, and paste the rest.

To tell the staples apart, uncheck **Edit → Copy/Paste/Select → Pasted strands keep original color**, and press Esc to close the menu.
Pasted staples then get different colors.
Otherwise, each copy has the color of its original.

In the steps below, *select* means: turn on the select mode with S, if it is not on already (S would turn it off), and the select mode **strand** with Alt+S, if it is not on; press Esc to deselect everything; then hold Shift and drag a box around the strands.
Only strands that are [completely inside the box](navigation.md#selection-box) are selected, so the scaffold is not.
Make the box about 4 bases wider on each side than the offsets given here, because the crossovers stick out a little.
What is selected turns pink. Check this before you copy: if nothing is selected, Ctrl+C does nothing, and Ctrl+V pastes what you copied before.

### At the edges

1. Press P. In the **bottom** row of helix 0, drag from 15 to 0. In the **top** row of helix 1, also drag from 15 to 0.
2. Move the pointer between the two strands at offset 15 until a faint crossover appears, and click it.

   ![A staple at the left edge of helices 0 and 1, with a crossover at offset 15](images/tutorial-edge-staple.png)

3. Make the mirror image at the right edge: drag from 272 to 287 in the same two rows, and add the crossover at 272.
4. Select both staples, with one box from the left edge to the right around helices 0 and 1. Press Ctrl+C, and press Ctrl+Shift+V eleven times.

You can autopaste without pasting once before, as here: the first copy then goes to the nearest helices below where it fits.
That did not work for the scaffold, because its strands would also have fit one helix further down, on the rows meant for staples.

Draw these staples from the inside to the edge.
The crossovers of the scaffold cross the rows at offsets 0 and 287, and a drag that starts on one of them draws nothing.

![Staples at both edges of all helices](images/tutorial-edges.png)

### At the seam

1. Press P, and zoom in on the seam between helices 1 and 2.
2. Draw the left staple: 128 to 135 in the top row of helix 1, and 128 to 151 in the bottom row of helix 2. Add the crossover at 128.
3. Draw the right staple: 136 to 159 in the top row of helix 1, and 152 to 159 in the bottom row of helix 2. Add the crossover at 159.

   ![Two staples around the seam between helices 1 and 2](images/tutorial-seam-staples.png)

4. Select both, press Ctrl+C, and press Ctrl+Shift+V ten times.

### Between the edges and the seam

Most staples look like this one, which is on three helices:

1. Press P. Draw 16 to 23 in the bottom row of helix 0, 16 to 31 in the top row of helix 1, and 24 to 31 in the bottom row of helix 2.
2. Add the crossovers at 16, between helices 0 and 1, and at 31, between helices 1 and 2.

   ![A staple on helices 0, 1 and 2, next to the one at the left edge](images/tutorial-inner-staple.png)

3. Select it, press Ctrl+C, and press Ctrl+Shift+V ten times. This makes a column of 11 staples.

The next column is the same, but one helix further down and with the other direction:

4. Select the column, with a box from offset 16 to 31 and from helix 0 to 22. This selects 11 staples. Press Ctrl+C and Ctrl+V, and click offset 32 in the **top** row of helix 1.

This leaves gaps at the top and bottom, for two staples that are on only two helices:

5. Press P. At the top, draw 24 to 47 in the bottom row of helix 0 and 40 to 47 in the top row of helix 1, and add the crossover at 47.
6. At the bottom, draw 16 to 23 in the bottom row of helix 22 and 16 to 39 in the top row of helix 23, and add the crossover at 16.

![Two complete columns of staples next to the left edge](images/tutorial-two-columns.png)

These 24 staples are a block, 32 offsets wide, that repeats across the design:

7. Select the block, with a box from offset 16 to 47 and from helix 0 to 23. This selects all 24. Press Ctrl+C and Ctrl+V, and click offset 48 in the **bottom** row of helix 0.
8. Press Ctrl+Shift+V four times. Autopaste skips the places where a block doesn't fit, so after the second copy it jumps over the seam.

![Blocks of staples on both sides of the seam, with a gap next to it on each side](images/tutorial-blocks.png)

Half a block is missing on each side of the seam:

9. Left of the seam: select the staples from offset 80 to 103, which are a column and the staple at the bottom, 12 in all. Copy and paste them, and click offset 112 in the bottom row of helix 0.
10. Right of the seam: select the staples from offset 184 to 207, which are a column and the staple at the top, also 12. Copy and paste them, and click offset 152 in the bottom row of helix 0.
11. Press P, and draw the last two staples, which have no crossovers: 120 to 151 in the bottom row of helix 0, and 136 to 167 in the top row of helix 23.

Now all bases of the scaffold are bound to staples.

## Twist correction

On a square grid, the crossovers between the same two helices are 32 bases apart, for 3 turns of the helix, which is 10.67 bases in each turn.
DNA has about 10.5, so the whole rectangle would twist.
Leaving out a base every 48 offsets corrects this; see [Woo and Rothemund, 2011](https://doi.org/10.1038/nchem.1070).

1. Press P to turn the pencil off, and D for the deletion mode.
2. Hold Ctrl, and click a strand on any helix at offset 19. This adds a [deletion](edit-modes.md#insertion-i-and-deletion-d) at that offset to all strands on all helices.
3. Do the same at 67, 115, 163, 211 and 259.

![The design with six columns of deletions](images/tutorial-deletions.png)

## DNA sequence

1. Press S, right-click the scaffold, and choose **edit DNA → assign DNA…**.
2. Under **sequence of a scaffold**, choose **M13 (p7249, standard variant)**. Leave the rest as it is, and click **OK**.

The scaffold gets the sequence of M13, and each staple the complement of the bases that it binds to.
Zoom in to see them.

![The DNA sequences near the start of the scaffold, on helix 23](images/tutorial-dna.png)

The sequence starts at the 5' end of the scaffold, on helix 23 at the seam, with TTCCCTTCCTTTC.
This is the [usual place](dna.md#sequences-of-scaffolds) to start in M13.
The scaffold has 6912 − 24 · 6 = 6768 bases, so the other 481 of the 7249 bases of M13 are not in the design.
In the real origami, they form a loop that connects the two ends.

Press Ctrl+S to save the design.

It is best to assign the DNA last.
If you [change strands afterwards](dna.md#dna-when-strands-are-edited), assign it again, and uncheck **refuse to change DNA that the bound strands already have** in the dialog, since the staples still have their old DNA.

## Ordering the staples

1. Choose **Export → DNA sequences…**.
2. Under **export format**, choose **IDT 96-well plate(s) (.xlsx)**.
3. Check **sort strands**, so that staples that are near each other in the design are also near each other on the plates.
4. Click **OK**.

```{image} images/tutorial-export.png
:alt: The dialog for exporting DNA sequences, with the options above
:width: 560px
```

This makes an Excel file, `sequences.xlsx`, with three sheets, one for each plate, for 96 + 96 + 24 = 216 staples.
It has the columns that the company IDT needs for an order of plates.
See [Exporting](exporting.md#dna-sequences) for the other formats and options.

## What next

- [Autostaple and autobreak](autostaple-autobreak.md) can make a first set of staples from a scaffold without drawing any.
- [Strands and their parts](strands.md) describes loopouts, extensions, names, colors and the other ways to edit strands.
- [Modifications](dna.md#modifications), such as biotins and fluorophores, can be attached to staples.
- The [oxView window](exporting.md#the-oxview-window) shows the design in 3D.
