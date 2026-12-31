# scadnano 2 as a program

The beta of version 2 as a program for Windows, macOS and Linux. It is the same as https://scadnano.org/2/, but works without a network. Only the embedded oxView and the links in the menus need one.

It can be installed next to version 1. Each has its own settings, and both open the same `.sc` files.

## Installing

The programs have no certificate, so Windows and macOS warn about them at first.

### Windows

1. Download [`scadnano2-win-x64.exe`](https://github.com/UC-Davis-molecular-computing/scadnano2/releases/download/beta/scadnano2-win-x64.exe), or for a PC with an ARM processor, [`scadnano2-win-arm64.exe`](https://github.com/UC-Davis-molecular-computing/scadnano2/releases/download/beta/scadnano2-win-arm64.exe).
2. Double-click it. There is nothing to install. It can take 10 seconds or more to appear, because it unpacks itself every time.
3. If Windows says that it protected your PC, click **More info** and then **Run anyway**.

### macOS

1. Download [`scadnano2-mac.dmg`](https://github.com/UC-Davis-molecular-computing/scadnano2/releases/download/beta/scadnano2-mac.dmg), which works on both Apple Silicon and Intel Macs.
2. Open it, and drag `scadnano2` into **Applications**.
3. Open `scadnano2`. If macOS refuses, click **Done**, open **System Settings → Privacy & Security**, and click **Open Anyway** next to the message about scadnano2.
4. If macOS says that it is damaged, run this in the Terminal, and open it again:
   ```shell
   xattr -dr com.apple.quarantine /Applications/scadnano2.app
   ```

### Linux

- **Any distribution, without installing:** download [`scadnano2-linux-x86_64.AppImage`](https://github.com/UC-Davis-molecular-computing/scadnano2/releases/download/beta/scadnano2-linux-x86_64.AppImage) (or [`scadnano2-linux-arm64.AppImage`](https://github.com/UC-Davis-molecular-computing/scadnano2/releases/download/beta/scadnano2-linux-arm64.AppImage) for ARM), and run
  ```shell
  chmod +x scadnano2-linux-x86_64.AppImage
  ./scadnano2-linux-x86_64.AppImage
  ```
  If it misses `libfuse.so.2`, install `libfuse2` (Debian, Ubuntu) or `fuse-libs` (Fedora).
- **Debian, Ubuntu and others with `.deb` packages:** download [`scadnano2-linux-amd64.deb`](https://github.com/UC-Davis-molecular-computing/scadnano2/releases/download/beta/scadnano2-linux-amd64.deb) (or [`scadnano2-linux-arm64.deb`](https://github.com/UC-Davis-molecular-computing/scadnano2/releases/download/beta/scadnano2-linux-arm64.deb)), and run `sudo apt install ./scadnano2-linux-amd64.deb`.
- **Fedora, openSUSE and others with `.rpm` packages:** download [`scadnano2-linux-x86_64.rpm`](https://github.com/UC-Davis-molecular-computing/scadnano2/releases/download/beta/scadnano2-linux-x86_64.rpm) (or [`scadnano2-linux-aarch64.rpm`](https://github.com/UC-Davis-molecular-computing/scadnano2/releases/download/beta/scadnano2-linux-aarch64.rpm)), and run `sudo dnf install ./scadnano2-linux-x86_64.rpm` on Fedora, or `sudo zypper install --allow-unsigned-rpm ./scadnano2-linux-x86_64.rpm` on openSUSE.

## Using

- To open another window, press Ctrl+N (Cmd+N on a Mac). On Windows and Linux, starting the program again does the same.
- Exports, and designs that are not saved to the opened file, go to the Downloads folder.
- It does not update itself. Help → About says from which day it is. To update, download it again.
- Designs and settings are kept in `%APPDATA%\scadnano2` on Windows, `~/Library/Application Support/scadnano2` on macOS, and `~/.config/scadnano2` on Linux. They stay there when you remove the program, until you delete that folder.
- Browsers and the program don't share the design and settings they keep. To take a design from one to the other, save it to a file.

## Building

This needs Node 24 or newer. In the folder above this one, build the web app:

```shell
npm install
npm run build
```

Then in this folder,

```shell
npm install
npm start
```

starts it without packaging, and `npm run build` makes the programs for the system you are on, in `dist`. For only some of them, add for example `-- --win portable --x64`.

`node test.js <path of a packaged program>`, such as `dist/win-unpacked/scadnano2.exe`, starts it without a network, and checks that it works and keeps the design.

[A GitHub action](../.github/workflows/test-and-deploy.yml) does all this after every push to `main`, and puts the programs into the release [`beta`](https://github.com/UC-Davis-molecular-computing/scadnano2/releases/tag/beta).
