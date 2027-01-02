# Opening and saving

```{warning}
Save your work to a file often, with **File → Save** or Ctrl+S.
The browser keeps a copy of your design, but only for convenience: it can lose that copy, and then your work is gone.
```

Nothing is stored on a server.
A design is in the `.sc` files that you save on your computer, and the browser keeps [a copy](#the-copy-in-the-browser) of the one you worked on last.
On a Mac, use Cmd instead of Ctrl for the shortcuts on this page.

## Opening a design

- **File → Open…** (Ctrl+O) opens a `.sc` file. Files that end in `.dna` or `.json` can be opened too, if a design is in them.
- Dragging a file into the window does the same.
- **File → Load example** loads one of the designs that come with scadnano. To start a new design, load `empty`.
- **File → Import cadnano v2…** opens a `.json` file of cadnano version 2. **File → Open…** and dragging recognize such files as well. See [Importing from cadnano v2](exporting.md#importing-from-cadnano-v2). Files in the newer format of cadnano 2.5 can't be read, but cadnano 2.5 can export to the format of version 2.

If the design you have open has edits that are not saved, scadnano asks before it opens or loads another. Dragging a file has an option of its own for this, the first of the two below.

Two options in the File menu are about replacing the design:

- **Confirm before replacing current design on drag-and-drop**, on at first: if it is checked, dragging a file into the window always asks whether to replace the current design, also if it has no edits. If not, dragging never asks, even if there are unsaved edits.
- **Clear helix selection when loading new design**, off at first: if it is checked, no helices are selected after another design is loaded. If not, the helices with the same indices are selected in the new design. The latter is useful if you show only selected helices and load a new version of the same design.

Whether the views zoom to a newly loaded design is set with **View → Autofit → Auto-fit on loading new design**.

## Saving

**File → Save** (Ctrl+S) writes the design to the file that it was opened from, or that it was last saved to.
If it has no file yet, scadnano asks for one.
That is so for an example and for a design imported from cadnano, whose own file is never overwritten by saving.

**File → Save As…** (Ctrl+Shift+S) always asks for a file.
Later saves then go to that file.

The browser may ask whether scadnano is allowed to change the file.
If you refuse, nothing is saved, and you can use **Save As…** instead.

Saving works like this only in [browsers that allow it](#what-your-browser-allows), and if **Save to the opened file** is checked.
Otherwise **Save** downloads the design, **Save As…** is not available, and Ctrl+Shift+S does the same as Ctrl+S.

### Unsaved changes

A `*` before the name in the title of the browser tab means that the design is not saved as it is now: it has edits since it was opened or last saved, or it has no file.
So the `*` is also there just after you load an example.
If saving downloads the design, scadnano has no file to compare with, and the `*` is only about edits.
Undoing all edits since the design was opened or last saved also removes the `*`, unless it has no file.

**File → Warn on exit if unsaved**, on at first, makes the browser ask before you close or reload the page with unsaved edits.
It does not ask if you have made no edits since you opened the page and the browser keeps a copy of the design.

### When the file changes on disk

If another program changes the file, scadnano loads the new design by itself, usually within a few seconds, or when you come back to its tab.
So you can keep a design open while you run a Python script again and again that writes the file, and see each new result.
The views stay where they are, and Ctrl+Z goes back to the design from before.

| What happened | What scadnano does |
| --- | --- |
| The file changed, and your design has no unsaved edits | loads the file |
| The file changed, and your design has unsaved edits | asks: **Keep my edits** or **Load the changed file**. If you keep your edits, saving overwrites the file. |
| You save, and the file has changed without scadnano having noticed, or without you having decided | asks: **Save As…**, **Overwrite it**, **Load the changed file** or **Cancel** |
| The file is not a legal design now | keeps the design from before, and says so in the footer |
| The file was deleted, moved or renamed | says so in the footer. The design stays open, but is in no file, so the next save asks for one. |

It waits while you drag, paste or draw something, or while a dialog or a right-click menu is open.

When you open scadnano again, it remembers the file, and looks whether it has changed in the meantime.
Then it does what the table says, and if the file is gone, it tells you so and shows the design as you edited it last.
Often the browser wants your permission again first: then click **Reconnect to** *name of the file* in the footer.
Until you do, scadnano can't see whether the file has changed.

## What your browser allows

Only some browsers let a web page write to a file that you opened, for example Chrome and Edge.
Firefox and Safari don't.
There, and wherever **File → Save to the opened file** is not checked:

- Saving downloads the design as a new file.
- If a file with that name is already in the folder for downloads, the browser usually adds a number, such as `design(1).sc`. Look for the one with the highest number.
- Changes to the file by other programs are not noticed. Open the file again to see them.

**Save to the opened file** is on at first where the browser supports it.
Turning it off or on makes scadnano forget the file of the current design, so the next save asks for a file, or downloads one.

If Chrome refuses to download a design, try setting **Safe Browsing** from "Enhanced protection" to "Standard protection", in Chrome's settings under "Security".

## The copy in the browser

The browser keeps a copy of your design, so that it is there when you open scadnano again.
It also keeps the edit modes, the select modes, the selected helices, and everything you set in the menus.

**This is not a safe way to store your work.**
The copy is lost if you clear the data of the site, and the browser may delete it on its own, for example when the disk is nearly full.
It is only in this browser on this computer, and not in a private window after you close it.

When the copy is made is set in **File → Local storage design save options**:

| Option | The design is saved in the browser |
| --- | --- |
| **Save design in localStorage on every edit** | a moment after each edit. This is the setting at first, and the safest. |
| **Save design in localStorage before exiting** | when you leave or hide the page. For large designs this is faster, but if the browser crashes, the edits since then are lost. |
| **Save design in localStorage periodically** | every so many seconds, set as **period (seconds)** (30 at first; only in the menu while this option is chosen), and when you leave or hide the page. If the browser crashes, only the edits since the last time are lost. |
| **Do not save design in localStorage** | never, and the copy that is there is removed. A design that is not in a file is lost when you close or reload the tab. |

Despite the names of these options, the design is not limited to the few megabytes of what browsers call localStorage.
Large designs fit too.
If the browser can't save the copy, the footer says so.

None of these options saves to your file.
Only **Save** and **Save As…** do.

### Several tabs

Each tab has its own design, and you can copy strands from one to the other.
But the browser keeps only *one* copy of a design, for all tabs together: that of the tab which saved it, or was left, last.

- A new tab opens with that design.
- Reloading a tab brings back the design of that tab.
- After you close the browser with several designs open, only one of them comes back. Save the others to files.

The settings are shared in the same way: a new tab starts with those of the tab where something was changed last.

If the same file is open in two tabs, saving it in one of them updates the other, as with any other change of the file.

### Resetting everything

**File → Reset local storage** deletes the copy of the design, sets all settings back to what they were at first, and reloads the page.
It asks first.
Files on your computer are not touched, but edits that you have not saved to one are lost.

This can help if a stored design causes a problem each time you open scadnano.
If the menus don't work either, open [https://scadnano.org/2/?example=empty](https://scadnano.org/2/?example=empty), which does not load the stored design, and use the menu there.

## The .sc file format

A `.sc` file is text, in a format called [JSON](https://en.wikipedia.org/wiki/JSON).
It is the format that the [Python package](https://scadnano.readthedocs.io/projects/python/) reads and writes.
You need not know it to use scadnano, but it can be read and changed in any text editor.
[Terminology](terminology.md#an-example-design) has an example and explains the words.

The main fields are:

| Field | Contents |
| --- | --- |
| `version` | the version of the file format |
| `grid` | `square`, `honeycomb`, `hex` or `none` |
| `geometry` | the geometric parameters that differ from the usual ones |
| `helices` | a list of helices, each with its place, offsets, roll and major ticks |
| `helices_view_order` | the order of the helices in the main view, if they are not in the order of their indices |
| `groups` | the [helix groups](terminology.md#helix-groups). In a design with this field, each group has its own `grid` and `helices_view_order`. |
| `modifications_5p_in_design`, `modifications_3p_in_design`, `modifications_int_in_design` | the modifications that the strands use |
| `strands` | a list of strands, each with its `domains`, and where they exist, its color, DNA `sequence`, name, label, modifications and fields for ordering it |

Most things that have their usual value are left out when scadnano writes a file.
Fields that scadnano does not know are kept, so your own scripts can store something extra in a file.
Files written by older versions of scadnano and of the Python package can be opened.
