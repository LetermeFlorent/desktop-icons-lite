# desktop-icons-lite

A GNOME Shell extension that draws desktop icons inside the Shell itself, with no extra process.

![Desktop icons and the New submenu of the right-click menu](docs/screenshot.png)

## Features

What the extension does once enabled:

- Icons for the files and folders of your Desktop folder (the XDG Desktop folder). Double-click opens them.
- Right-click on the desktop: a Paste icon button on top (greyed out when the clipboard holds no files), then:
  - View: Large, Medium or Small icons, Auto Arrange Icons, Show Desktop Icons.
  - Sort By: Name, Size, Type or Date Modified. Refresh.
  - New: Folder, Text Document, then one entry per file of your Templates folder (`~/Modèles` on French systems). Subfolders become labelled sections.
  - Open in Terminal, Open in Files, Display Settings, Change Background and Desktop Icons Settings.
- Right-click on an icon: a row of icon buttons on top (Cut, Copy, Rename, Move to Trash, Copy as Path), then Open, Open With, Open in Terminal (folders), Compress to ZIP File (needs `zip`), Show in Files and Properties. Actions apply to every selected icon.
- Selection: drag on an empty spot of the desktop to draw a selection rectangle; hold Ctrl to add to the selection. Ctrl+click selects several icons; F2 renames and Delete moves to the Trash.
- Drag icons to the grid cells; their positions are kept.
- Home, Trash and mounted drives as icons. The Trash offers Empty Trash (with a confirmation); drives offer Eject or Unmount.
- Settings: icon size, and switches for the Home, Trash and drive icons.

Limit: dropping files from the Files app onto the desktop is not supported (a GNOME Shell limitation). Copy and paste instead.

The interface is in English, with a French translation used on French desktops.

## Install

From this repository:

```sh
git clone https://github.com/LetermeFlorent/desktop-icons-lite.git \
  ~/.local/share/gnome-shell/extensions/desktop-icons-lite@letermeflorent.github.io
gnome-extensions enable desktop-icons-lite@letermeflorent.github.io
```

On Wayland, GNOME only loads a new extension after logging out.

## Translations

After changing a user-facing string, regenerate the template, update the French file, then compile it:

```sh
xgettext --from-code=UTF-8 --language=JavaScript --keyword=_ \
  --package-name=desktop-icons-lite -f po/POTFILES -o po/desktop-icons-lite.pot
msgmerge -U po/fr.po po/desktop-icons-lite.pot
msgfmt --check -o locale/fr/LC_MESSAGES/desktop-icons-lite.mo po/fr.po
```

## Tests

```sh
gjs -m tests/fileops.test.js
gjs -m tests/layout.test.js
gjs -m tests/templates.test.js
```

Works with GNOME Shell 51. License GPL-2.0-or-later.
