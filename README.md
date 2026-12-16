<p align="center"><img src="docs/logo.png" width="420" alt="Nook"></p>

<h3 align="center">Your own Steam, minus the store.</h3>

<p align="center">Nook turns your games folder into a real library. Covers, playtime, achievements that pop up while you play,<br>
and settings you can change before you launch. It doesn't care where your games came from.</p>

<p align="center"><sub><b>Works with</b> GOG · DRM-free · Repacks · Goldberg / GSE · CODEX · RUNE · EMPRESS · OnlineFix · Switch &amp; PS3 soon</sub></p>

<p align="center">
  <a href="https://github.com/daniayden21/nook/releases/latest"><b>Download for Windows</b></a> ·
  <a href="https://daniayden21.github.io/nook/">Website</a> ·
  <a href="ROADMAP.md">Roadmap</a> ·
  <a href="https://github.com/daniayden21/nook/issues/new/choose">Report a bug</a> ·
  <a href="https://github.com/daniayden21/nook/releases">All releases</a>
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/github/license/daniayden21/nook?color=a98bff" alt="MIT license"></a>
  <a href="https://github.com/daniayden21/nook/releases/latest"><img src="https://img.shields.io/github/v/release/daniayden21/nook?color=a98bff" alt="Latest release"></a>
  <a href="https://github.com/daniayden21/nook/releases"><img src="https://img.shields.io/github/downloads/daniayden21/nook/total?color=a98bff" alt="Downloads"></a>
  <a href="https://github.com/daniayden21/nook/actions/workflows/release.yml"><img src="https://img.shields.io/github/actions/workflow/status/daniayden21/nook/release.yml?label=build" alt="Build"></a>
</p>

<p align="center"><a href="https://ko-fi.com/daniayden21"><img src="https://ko-fi.com/img/githubbutton_sm.svg" alt="Support me on Ko-fi"></a></p>

<p align="center"><img src="docs/screenshots/game.png" alt="A game page in Nook with playtime, achievements and details"></p>

---

## Why Nook

**Achievements, even outside Steam.** Most games lose their achievements once they're not running through Steam. Nook brings them back: the full list with icons and how rare each one is, plus a pop-up the second you unlock one.

**Change settings without starting the game.** Resolution, display mode, FPS cap, shadows, textures. You pick from the same options the game's own menu has, save, and play. Turning mods on and off is coming next.

**Everything in one place.** Your whole collection in one library, with playtime that's actually tracked, from launch until you quit. Switch and PS3 games are next, then Mac and Linux.

No account, nothing to sign into, and your library never leaves your PC.

## What it does

- **Finds your games by itself.** Add a folder in Settings; every sub-folder is treated as one game. Nook picks the right `.exe`, skips installers, redistributables and crash reporters, and cleans up messy folder names (`Hollow.Knight.v1.5.78` → *Hollow Knight*).
- **Never lose track of a game.** Uninstalled games stay in your library under *Not installed*, with their playtime and achievements. Reinstall one (even in another folder) and it moves back up with all its history.
- **Collections are split up.** A folder like *GTA: The Trilogy* with three games inside shows as three games, each with its own art, playtime and achievements.
- **Fills in the details.** Cover art, banner, description, screenshots, developer, release date and genres come from the public Steam store. A `steam_appid.txt` or an emulator config with an App ID (`steam_emu.ini`, `ColdClientLoader.ini`, `cream_api.ini`...) gives an exact match.
- **Tracks real playtime.** A session runs from the moment Nook starts the game until the game is closed, and the time counts up live while you play. Games with their own launcher, and games that run as administrator, are measured correctly. If Nook is closed or crashes mid-game, it picks the session back up when it reopens.
- **Change game settings before you play.** Each game page has a **Performance** tab with the options from the game's own menu (resolution, display mode, V-Sync, frame rate limit, graphics quality, effects) as simple dropdowns, so you can change them without starting the game. An **Experimental** tab gives full access to every raw setting. Nook keeps a backup of the original and can restore it with one click. You can also add launch options such as `-windowed` or `-dx11`.
- **Mods.** Drop a `.zip`, `.7z` or `.rar` on a game's **Mods** tab, check where the files go, and install. Turn mods on and off with a switch, see conflicts, and put the game back to normal with **Restore vanilla**. Unreal Engine `.pak` mods go to the right folder by themselves. See [Mods](#mods).
- **Achievements.** Each game's full achievement list with icons and rarity, which ones you've unlocked and when, and a pop-up the moment you unlock one while playing. See [Achievements](#achievements).
- **Five themes:** Midnight (purple), Graphite, Abyss, Ember and Paper, with a smooth, modern interface.
- **Updates itself.** New versions download in the background and install when you restart Nook. Your library and playtime are kept.
- **Emulation (planned for 0.7):** groundwork for Nintendo Switch, Nintendo Switch 2 and PlayStation 3 is in place. See the [roadmap](ROADMAP.md).

Nook does not include or download any games. It only organises and launches what is already on your PC.

## Screenshots

| Library | Game page |
| --- | --- |
| <img src="docs/screenshots/library.png" alt="Library"> | <img src="docs/screenshots/game.png" alt="Game page"> |
| **Performance tab** | **Settings** |
| <img src="docs/screenshots/performance.png" alt="Performance tab with in-game options as dropdowns"> | <img src="docs/screenshots/settings.png" alt="Settings with themes and achievements"> |
| **Mods tab** | **Installing a mod** |
| <img src="docs/screenshots/mods.png" alt="Mods tab with on/off switches"> | <img src="docs/screenshots/mods-install.png" alt="Install preview showing where files go"> |

The achievement pop-up, as it appears over a game:

<img src="docs/screenshots/achievement-popup.png" width="380" alt="Achievement pop-up">

## Roadmap

- **0.6: Mod manager**, step by step. **0.6.0 is out:** Mods tab, drag & drop install with a preview, on/off switches, conflict warnings, restore vanilla, Unreal `.pak` mods. Next: automatic placement (0.6.1), mod loaders and game recipes like Cyberpunk 2077 (0.6.2), FOMOD and profiles (0.6.3), then Thunderstore and Nexus Mods.
- **0.7: Emulation.** Nintendo Switch and PlayStation 3 games in your library, with covers, playtime and one-click play.
- **0.8: macOS & Linux.** Native builds, Proton/Wine on Linux and Steam Deck.
- **1.0: Stable.** Signed installer, controller mode, and more.

The full plan is in [ROADMAP.md](ROADMAP.md).

## Support

Nook is free and made in spare time. If you enjoy it, you can buy me a coffee on **[Ko-fi](https://ko-fi.com/daniayden21)** ☕. It helps keep new features coming.

## Install

1. Download `Nook-Setup-x.y.z.exe` from the [latest release](https://github.com/daniayden21/nook/releases/latest).
2. Run it. Windows SmartScreen may say *"Windows protected your PC"* because the installer isn't code-signed: click **More info → Run anyway**.
3. Open Nook, go to **Settings → Game folders → Add folder**, and pick the folder that holds your games.

After that, Nook keeps itself up to date.

### Is it safe?

- **Open source.** All the code is in this repository under the [MIT license](LICENSE).
- **Built in public.** Every installer is built by [GitHub Actions](https://github.com/daniayden21/nook/actions/workflows/release.yml) from this code, not on someone's PC.
- **Checksums.** Each release has a `SHA256SUMS.txt`. To check your download, run this in PowerShell and compare the result:

  ```powershell
  Get-FileHash .\Nook-Setup-0.5.2.exe
  ```

The SmartScreen warning shows for any app without a paid code-signing certificate. A signed installer is planned for 1.0.

## Questions and ideas

Ask questions, share ideas or show off your library in [Discussions](https://github.com/daniayden21/nook/discussions). Bugs go in [Issues](https://github.com/daniayden21/nook/issues/new/choose).

## Game settings (Performance and Experimental tabs)

Nook looks for each game's settings in the places games usually keep them: `Documents\My Games`, `Documents`, `Saved Games`, `AppData\Local`, `AppData\Roaming`, `AppData\LocalLow`, the game folder, and, for Unity games, the Windows registry. It reads `.ini`, `.cfg`, `.json`, `.xml` and similar files, including Unreal Engine's `GameUserSettings.ini`.

**Performance** shows only the options you would also find in the game's own menu, each as a dropdown: resolution, display mode, V-Sync, frame rate limit, render resolution, field of view, quality levels (Unreal and Unity games) and effects such as motion blur. Settings Nook can't match to a menu option are not shown here.

**Experimental** lists every raw setting in every file, with search. It is behind a warning: wrong values can make a game crash or refuse to start.

- Only the values you change are rewritten; the rest of the file stays exactly as it was.
- Before the first change to a file, Nook saves a copy of the original. **Restore original settings** puts it back.
- Close the game before saving: many games write their settings again when they exit.

If Nook doesn't find a game's settings, start the game once and change any setting in its own menu so it creates the file, or use **Add a file** in the Experimental tab.
## Achievements

Nook gets each game's achievement list (names, descriptions, icons, how many players have each) from Steam's public pages. Your progress comes from the achievement files games save on your PC: Goldberg / GSE, CODEX, RUNE, EMPRESS, OnlineFix and anadius formats, plus saves kept inside the game folder. Hidden achievements stay hidden until you unlock them.

For games using the Goldberg / GSE emulator, Nook also writes the achievement list into the game's `steam_settings` folder when it's missing. Without it the emulator can't save any unlocks.

For CODEX and RUNE games, Nook fills in the emulator's `achievements.ini` with every achievement (locked) while the game is closed. Some games, mostly Unreal Engine ones, refuse to unlock anything while that list is empty. Unlocks you already have are never changed, and the original file is kept as `achievements.ini.nook-backup`.

While a game started from Nook is running, Nook watches those files and shows the pop-up within a fraction of a second of the unlock. Unlocks from games started outside Nook are picked up the next time you open Nook (without a pop-up).

You can turn the pop-up and its sound off, pick its corner, and preview it in **Settings → Achievements**. An optional Steam Web API key (<https://steamcommunity.com/dev/apikey>) is a backup for games whose list can't be loaded otherwise; it stays on your PC.

The unlock pop-up shows on top of games running in **windowed or borderless** mode. Games in exclusive fullscreen draw over everything, so the pop-up can't appear there; the unlock is still recorded.

## Mods

Every installed game has a **Mods** tab.

1. Drop a mod on it (`.zip`, `.7z`, `.rar` or a folder), or use **Add mod…**.
2. Nook shows where each file will go. Unreal Engine `.pak` mods go to `Content\Paks\~mods` by themselves; other mods go into the game folder, with wrapper folders and readmes left out. If Nook can't match the mod's folders to the game, it says so, and you can pick another folder.
3. Click **Install and turn on**.

Turning a mod off removes its files and puts back any game files it replaced (Nook backs them up first). When two mods change the same file, the one turned on last wins. **Restore vanilla** turns all mods off at once. Nook only ever removes files it placed itself, and leaves files alone that a game update changed.

Mods are stored in `%APPDATA%\Nook\mods`. The full guide, including what's coming next, is in [docs/MODS.md](docs/MODS.md).

## Reporting bugs

Use the [bug report form](https://github.com/daniayden21/nook/issues/new/choose). For questions, use [Discussions](https://github.com/daniayden21/nook/discussions) instead. Include your Nook version (Settings → Updates) and what you did right before the problem. Screenshots help a lot.

## Building from source

Requires Node.js 20 or newer on Windows.

```bash
npm install
npm start
```

Build an installer locally (output in `dist/`):

```bash
npm run release -- 0.5.3
```

### Publishing a release

Releases are built by GitHub Actions from the code in this repository ([`.github/workflows/release.yml`](.github/workflows/release.yml)), so every installer can be traced back to the exact source it came from.

1. Set `"version"` in `package.json` (for example `0.5.3`).
2. Write the release notes in `src/release-notes/v0.5.3.md`.
3. Commit, then push a tag: `git tag v0.5.3 && git push origin main v0.5.3`.

GitHub builds the installer and publishes the release with `Nook-Setup-0.5.3.exe`, its `.blockmap`, `latest.yml` (for the in-app updater) and `SHA256SUMS.txt`. Installed copies of Nook pick it up automatically.

## Project layout

| Path | What it is |
|---|---|
| `src/main.js` | App window, launching, playtime tracking, settings storage |
| `src/library.js` | Folder scanning, `.exe` detection, Steam store info |
| `src/platforms.js` | Platform definitions (PC, Switch, Switch 2, PS3) |
| `src/updater.js` | In-app updates from GitHub Releases |
| `src/gameconfig.js` | Finding, reading and safely editing game settings files |
| `src/achievements.js` | Achievement lists and reading unlocks from save files |
| `src/mods.js` | Mod manager: unpacking, where files go, turning mods on and off, backups |
| `src/overlay.js` | The in-game unlock pop-up window |
| `src/renderer/` | The interface (plain HTML, CSS and JavaScript) |
| `build/mark.svg`, `build/logo.svg` | The logo (app icon, and icon with the NOOK wordmark) |
| `docs/` | The download website (GitHub Pages) and screenshots |
| `tools/` | Icon (`npm run icon`) and local build scripts |
| `.github/workflows/` | Automatic release builds |
| `ROADMAP.md` | What's coming next |

## Third-party software

Nook ships `7za.exe` from [7-Zip](https://www.7-zip.org/) (via [7zip-bin](https://github.com/develar/7zip-bin)) to open `.zip` and `.7z` mods. 7-Zip is licensed under the GNU LGPL. `.rar` files are opened with Windows' own `tar.exe`.
