# Nook roadmap

Where Nook is going next. Each minor version (0.6, 0.7, …) is one big feature; fixes and polish ship in between as patch releases (0.5.2, 0.5.3, …) through the in-app updater.

Plans can shift. Ideas and requests are welcome in [Issues](https://github.com/daniayden21/nook/issues/new/choose).

| Version | Theme | Status |
| --- | --- | --- |
| 0.5.x | Game settings, playtime, new look | ✅ Released |
| **0.6** | **Mod manager** | 🔜 Next |
| **0.7** | **Emulation: Nintendo Switch & PlayStation 3** | Planned |
| **0.8** | **macOS & Linux** | Planned |
| 1.0 | Stable release | Planned |

---

## ✅ 0.5: game settings, playtime, new look

- Performance tab with in-game options as dropdowns, and an Experimental tab for every raw setting
- Accurate playtime from the moment a game starts until it closes, including after a crash
- Achievements with unlock pop-ups in-game
- 0.5.2: new logo and a smoother, sharper interface

## 🔜 0.6: Mod manager

Turn mods on and off from Nook, without digging through folders.

- **Mods tab** on every game page, listing the installed mods with name, version, size and an on/off switch
- **Install by drag & drop**: drop a `.zip`, `.7z` or `.rar` on the game page and Nook puts the files where they belong
- **Recognises common mod setups:**
  - Unreal Engine `.pak` mods (`~mods` / `LogicMods`)
  - Unity mod loaders: BepInEx and MelonLoader (plugins and their configs)
  - Loose-file mods that replace game files, with the originals kept safe
  - Bethesda-style plugin lists (`plugins.txt`, load order)
- **Turning a mod off never deletes it.** Nook moves it to its own storage, so it can be turned back on anytime
- **Profiles**: save sets of mods ("Vanilla", "Graphics overhaul", "Co-op") and switch with one click
- **Conflict warnings** when two mods change the same file, with a choice of which one wins
- **Restore vanilla** puts the game back exactly as it was before any mods
- Later in 0.6.x: browse and update mods from Nexus Mods and Thunderstore (with your own account and API key)

## 0.7: Emulation, Nintendo Switch & PlayStation 3

The settings for this are already in Nook (Settings → Emulation). 0.7 makes those games work like PC games in your library.

- **Point Nook at your emulator and game folders.** Nook finds the games itself:
  - Nintendo Switch: `.nsp`, `.xci`, `.nsz`, `.xcz` with Ryujinx (and forks) or yuzu-based emulators (Eden, Citron, Sudachi)
  - PlayStation 3: RPCS3 game folders (`PS3_GAME`, `EBOOT.BIN`) and installed `.pkg` titles
- **Real titles, covers and details** read from the game files (title ID) and matched to a game database
- **Play** starts the game straight in the emulator, fullscreen, with no menus in between
- **Playtime and sessions** tracked the same way as PC games
- **Per-game emulator settings** in the Performance tab: resolution scale, frame limit, shader cache and similar, the same as the emulator's own per-game options
- **Platform filters** in the library: PC, Switch, PS3
- Nintendo Switch 2: a slot is ready and fills in once a usable emulator exists

Nook will never include or download games, firmware, keys or BIOS files. You use your own.

## 0.8: macOS & Linux

Nook on every desktop.

- **Linux:** AppImage and `.deb` (Flatpak later), working on desktop distros and Steam Deck desktop mode
  - Windows games through Proton or Wine, picked per game, with Proton versions found automatically
  - Native Linux games, and settings files in `~/.config` and `~/.local/share`
- **macOS:** signed `.dmg` for Apple Silicon and Intel
  - Native Mac games, plus Windows games through CrossOver or Whisky
- Playtime, achievements, Performance settings and the updater working the same on all three systems
- One library format, so moving between PCs keeps your playtime

## 1.0: Stable

- Code-signed Windows installer (no more SmartScreen warning)
- Controller support and a full-screen "couch" mode
- Optional backup and sync of playtime and settings between PCs
- Everything from 0.6–0.8 hardened from your bug reports

---

Like where this is going? You can support development on [Ko-fi](https://ko-fi.com/daniayden21) ☕
