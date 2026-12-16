# Nook roadmap

Where Nook is going next. Each minor version (0.6, 0.7, …) is one big feature; fixes and polish ship in between as patch releases (0.5.2, 0.5.3, …) through the in-app updater.

Plans can shift. Ideas and requests are welcome in [Issues](https://github.com/daniayden21/nook/issues/new/choose).

| Version | Theme | Status |
| --- | --- | --- |
| 0.5.x | Game settings, playtime, achievements, new look | ✅ Released |
| **0.6** | **Mod manager** | 🛠️ 0.6.0 released, more steps coming |
| **0.7** | **Emulation: Nintendo Switch & PlayStation 3** | Planned |
| **0.8** | **macOS & Linux** | Planned |
| 1.0 | Stable release | Planned |

---

## ✅ 0.5: game settings, playtime, new look

- Performance tab with in-game options as dropdowns, and an Experimental tab for every raw setting
- Accurate playtime from the moment a game starts until it closes, including after a crash
- Achievements with unlock pop-ups in-game
- 0.5.2: new logo and a smoother, sharper interface

## 🛠️ 0.6: Mod manager

Turn mods on and off from Nook, without digging through folders. Built step by step: each step works on its own and the next one builds on it. How it works today is in [docs/MODS.md](docs/MODS.md).

| Step | What | Status |
| --- | --- | --- |
| **0.6.0** | Mods tab, drag & drop install with a preview, on/off, conflicts, restore vanilla, Unreal `.pak` mods | ✅ Released |
| 0.6.1 | Mods install without asking when their folders match the game | 🔜 Next |
| 0.6.2 | Mod loaders and recipes for popular games (Cyberpunk 2077 first) | Planned |
| 0.6.3 | FOMOD installers and mod profiles | Planned |
| 0.6.x | Browse and install from Thunderstore, then Nexus Mods | Planned |

### ✅ 0.6.0: the base (works for every game)

- **Mods tab** on every installed game, with an on/off switch per mod, file count, size and where it's installed
- **Drop a `.zip`, `.7z` or `.rar`** (or a folder) on the tab. Nook shows exactly where each file goes before anything is copied, and you can pick another folder
- **Unreal Engine `.pak` mods** go to `Content\Paks\~mods` (or `LogicMods`) by themselves
- **Wrapper folders and readmes** are left out automatically
- **Backups:** game files a mod replaces are saved first and put back when the mod is turned off
- **Conflicts:** the preview warns when two mods change the same file; the mod turned on last wins, and turning it off hands the file back
- **Restore vanilla** turns every mod off at once, putting the game back exactly as it was
- **Safe by design:** Nook only removes files it placed, never overwrites a file a game update changed, can't install outside the game folder, and warns for games with EasyAntiCheat or BattlEye

### 0.6.1: automatic placement

- Recognise more mod layouts and install them without asking: archives that contain the game's own folders deeper inside, `Data\` / `bin\` / `natives\` style mods, mods packed with the game's folder name on top
- Remember the folder you picked for a game, and suggest it for the next mod

### 0.6.2: mod loaders and game recipes

Many games need a mod loader before mods work: BepInEx or MelonLoader (Unity), UE4SS (Unreal), REFramework (RE Engine), RED4ext / redscript / Cyber Engine Tweaks / ArchiveXL / TweakXL (Cyberpunk 2077), SKSE (Skyrim).

- **Detect what a mod needs** from its folders (for example `r6\scripts` needs redscript, `red4ext\plugins` needs RED4ext) and tell you when the loader is missing, with a link
- **Recipes** for popular games: their mod folders, the loaders people use and how to spot them. Cyberpunk 2077 first, then Skyrim, Elden Ring, Baldur's Gate 3 and the Resident Evil games. Recipes are small files anyone can add to on GitHub
- **Launch through the loader** when a game needs it (like `skse64_loader.exe`)
- **Warn before a loader replaces an emulator's file** (both sometimes use `version.dll` or `winmm.dll`)
- BepInEx and MelonLoader plugins into `BepInEx\plugins\<mod>` and `Mods\`

### 0.6.3: FOMOD installers and profiles

- **FOMOD installers** (the option pages many Nexus Mods mods have, like "pick your texture size") shown as a simple picker
- **Profiles:** save sets of mods ("Vanilla", "Graphics overhaul", "Co-op") and switch with one click

### 0.6.x: browsing mods

- **Thunderstore:** browse, install and update mods for supported games
- **Nexus Mods:** "Mod manager download" buttons open in Nook, plus update checks. Needs Nook to be registered with Nexus Mods first, and your own account
- **Bethesda load order** (`plugins.txt`) for Skyrim and Fallout, last because it's the largest piece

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
