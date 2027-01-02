# Getting started

Open [https://scadnano.org/2/](https://scadnano.org/2/) in a [browser](#browsers).
There is no account and nothing to install.
Designs are not sent to a server: they stay in your browser and in the files that you save.

Keys are written here as on Windows and Linux.
On a Mac, use Cmd instead of Ctrl.

## Load an example

Before a design is loaded, the window shows only some text and the menus.
Choose one of the designs in **File → Load example**:

| Example | What it is |
| --- | --- |
| `empty` | no helices and no strands, to start a design of your own |
| `2_staple_2_helix_origami_deletions_insertions_mods` | a tiny design with one of almost everything: insertions, deletions, a loopout, a modification and DNA |
| `6_helix_origami_rectangle` | a small flat origami |
| `6_helix_bundle_honeycomb` | a 3D origami on the honeycomb grid |
| `16_helix_origami_rectangle_no_twist` | a flat origami with deletions that correct its twist |
| `16_helix_origami_rectangle` | the same kind of origami without that correction |
| `16_helix_origami_rectangle_idt` | the same with the fields needed to order the staples from IDT |
| `very_large_origami` | 40 helices and 801 strands |

To open your own file, use **File → Open…** (Ctrl+O), or drag the file into the window.
See [Opening and saving](files.md).

A web address can also open an example, for instance [https://scadnano.org/2/?example=6_helix_origami_rectangle](https://scadnano.org/2/?example=6_helix_origami_rectangle).

## The parts of the window

![The window of scadnano, with the names of its parts](images/window.png)

**Menu bar** (top): the menus File, Edit, View, Export and Help.
Next to an item is its shortcut, if it has one.

**[Side view](terminology.md#the-side-view-and-the-main-view)** (left): the helices seen head on, as circles.
It shows one helix group at a time, which is chosen in the **Group** menu above it.
Most designs have only one group.

**Main view** (center): the helices from the side, with the strands on them.
Moving to the right in the main view is like moving into the screen in the side view.
Each small square is a place for one DNA base.
A helix has two rows of them: strands in the top row point to the right, and those in the bottom row to the left.
The square at one end of a strand is its 5' end, and the triangle at the other is its 3' end.

**Mode buttons** (right): the outer column has the [edit modes](edit-modes.md), which decide what clicking and dragging do.
In the two select modes, a second column has the [select modes](navigation.md#select-modes), which say what can be selected.
The small button ▸ below them hides both columns, and ◂ brings them back.

**oxView** (right, after **View → Show oxView**): the design in 3D.

**Footer** (bottom): the name of the file, and messages about saving.
With **View → Strand and helix details in footer**, it shows instead what is under the pointer.

Drag the gray bars between the views to make them wider or narrower.

Zoom with the mouse wheel or by scrolling with two fingers, and drag the background to pan.
Right-click a strand, a part of a strand or a helix for a menu of what can be done with it.
Ctrl+Z undoes the last change to the design.
See [Navigating and selecting](navigation.md).

## A first design by hand

This makes a design with two helices, one scaffold strand and two staples.
It takes a few minutes and uses most of the basic tools.

1. **Start.** Choose **File → Load example → empty**.
2. **Add two helices.** Press p for the pencil mode. Click in the side view to add helix 0, and click directly below it to add helix 1. The place where a click would add a helix is shown under the pointer. Each new helix has the offsets 0 to 63, which are places for 64 bases.
3. **Fit the view.** Choose **View → Autofit → Auto-fit current design**.
4. **Draw the scaffold.** Still with the pencil, press in the top row of helix 0 just right of the thick line labeled 8, and drag to just left of the one labeled 40. This draws a strand that points to the right. Draw another at the same offsets in the *bottom* row of helix 1; it points to the left.
5. **Connect its halves.** At the right, the 3' end of one strand is above the 5' end of the other. Move the pointer between them until a faint crossover appears, and click it. The two strands are now one. (Or click one end and then the other.)
6. **Draw two staples.** In the bottom row of helix 0, drag from just left of 24 to just right of 8. Do the same in the top row of helix 1. Then, in the same two rows, drag from just right of 24 to just left of 40.
7. **Connect them.** Click the faint crossovers on both sides of 24.
8. **Mark the scaffold.** Press s for the select mode, right-click the long strand, and choose **set as scaffold**. It turns blue.
9. **Assign DNA.** Right-click the scaffold again, and choose **edit DNA → assign DNA…**. Under **sequence of a scaffold**, choose **M13 (p7249, standard variant)**, leave the rest as it is, and click **OK**. The scaffold gets 64 bases of that sequence, starting at the [usual place](dna.md#sequences-of-scaffolds), and the staples get the complement.
10. **Save.** Press Ctrl+S, and choose a name that ends in `.sc`. In some browsers the file goes to the downloads instead.

![The finished design: two helices with a blue scaffold from 8 to 40 and two staples](images/first-design.png)

If something goes wrong, press Ctrl+Z, or press Esc to stop what you have begun.
To delete a strand, click it in the select mode and press Delete.

In step 6, start the drags at 24 and not at 8.
At 8 the two ends of the scaffold are above each other, so a faint crossover appears there too, and clicking it would close the scaffold into a circle.

## Designing larger structures

A full DNA origami with a standard 7249-base M13mp18 scaffold uses about 200 staples, which would be tedious to draw one by one.
But there are fewer than a dozen different *types* of staples: once one of each type is there, all others are copies.

Copying and pasting speeds this up even further.
For instance, to create a vertical "column" of staples in a 32-helix rectangle:

1. Draw one staple, select it, and copy it with Ctrl+C.
2. Paste it with Ctrl+V: a copy follows the pointer, and a click puts it below the first.
3. Press Ctrl+Shift+V (*Autopaste*) again and again. Each time, another copy is added in the same direction.
4. Select the entire column, and copy, paste and autopaste it in the same way to fill in the rest of the design.

See [Copying and pasting](strands.md#copying-and-pasting) for the details.
With some practice, a standard DNA origami rectangle takes about 10 minutes this way.
The [tutorial](https://github.com/UC-Davis-molecular-computing/scadnano/blob/main/tutorial/tutorial.md) goes through the whole process for a 24-helix rectangle.

If you don't know yet where staples ought to go, look at the examples to learn what good staples look like.
[Autostaple and autobreak](autostaple-autobreak.md) can also make a first set of staples from a scaffold.
Designs with much repetition are often easier to make with the [Python package](https://scadnano.readthedocs.io/projects/python/), and then to view and adjust here.

## Browsers

scadnano works in current versions of Chrome, Edge, Firefox and Safari.
It needs WebGL 2, which nearly all of them have.
If a message says that it is missing or turned off, try another browser, or turn on hardware acceleration in the browser's settings.

Chrome and Edge are the best choice for one reason: they let scadnano [save to the file that you opened](files.md#what-your-browser-allows), and notice when a script changes it.
In Firefox and Safari, saving downloads a new file each time.

## Touchscreens

On a phone or tablet:

| Gesture | What it does |
| --- | --- |
| drag with one finger on the background | pans |
| pinch with two fingers | zooms, and pans along with the fingers |
| double tap | zooms in a little |
| tap | does what a click does in the edit mode |
| drag with one finger on a strand or its parts, or with the pencil | moves it, or draws a strand |
| long press | opens the menu of a right-click |

What needs Shift or Ctrl held needs a keyboard: selection boxes, the rope select mode's polygon, adding single objects to the selection, and moving helix groups.

## Working without a network

scadnano is also a program for Windows, macOS and Linux.
It is the same as the web page, but only the embedded oxView and the links in the menus need a network.

| System | Download |
| --- | --- |
| Windows | [`scadnano2-win-x64.exe`](https://github.com/UC-Davis-molecular-computing/scadnano2/releases/download/beta/scadnano2-win-x64.exe), or with an ARM processor [`scadnano2-win-arm64.exe`](https://github.com/UC-Davis-molecular-computing/scadnano2/releases/download/beta/scadnano2-win-arm64.exe) |
| macOS | [`scadnano2-mac.dmg`](https://github.com/UC-Davis-molecular-computing/scadnano2/releases/download/beta/scadnano2-mac.dmg), for Apple Silicon and Intel |
| Linux, any distribution | [`scadnano2-linux-x86_64.AppImage`](https://github.com/UC-Davis-molecular-computing/scadnano2/releases/download/beta/scadnano2-linux-x86_64.AppImage), or for ARM [`scadnano2-linux-arm64.AppImage`](https://github.com/UC-Davis-molecular-computing/scadnano2/releases/download/beta/scadnano2-linux-arm64.AppImage) |

There are also `.deb` and `.rpm` packages.
[The instructions for installing](https://github.com/UC-Davis-molecular-computing/scadnano2/blob/main/standalone/README.md), which **File → Download scadnano executable** opens, have the steps for each system.

The programs are not signed, so Windows and macOS warn about them at first:

- **Windows:** in the message that Windows protected your PC, click **More info** and then **Run anyway**. There is nothing to install, but the program can take 10 seconds or more to appear.
- **macOS:** drag `scadnano2` into **Applications** and open it. If macOS refuses, click **Done**, open **System Settings → Privacy & Security**, and click **Open Anyway**.
- **Linux:** make the AppImage executable with `chmod +x`, and run it.

Some things differ from the web page:

- Ctrl+N opens another window. On Windows and Linux, starting the program again does too.
- Exports, and designs that are not saved to the opened file, go to the Downloads folder.
- The program does not update itself. **Help → About** says from which day it is. To update, download it again.
- The program and your browser don't share the design and settings they keep. To take a design from one to the other, save it to a file.

## Large designs

Designs of tens of thousands of bases, such as `very_large_origami`, should need no special care.
If editing a much larger design is slow, these leave the program less to do after each edit:

- Close the embedded oxView (**View → Show oxView**). It loads the whole design again after every edit.
- Hide the DNA (**View → DNA → DNA sequences**) and the mismatches (**View → Warnings**). Mismatches are searched for after each edit, even if there are none.
- Save the copy in the browser less often, with [**File → Local storage design save options**](files.md#the-copy-in-the-browser).
- Show only the helices that you work on, with **View → Helices → Display only selected helices**.

If everything is slow, also with small designs, check that hardware acceleration is turned on in the browser's settings.
