<p align="center"><img src="build/icon.png" width="96" alt="Nook icon"></p>

<h1 align="center">Nook</h1>

<p align="center">A calm, simple launcher for the games installed in your own folders.<br>
Point it at a folder, and every game in it gets its cover art, description, playtime and stats.</p>

<p align="center">
  <a href="https://github.com/daniayden21/nook/releases/latest"><b>Download for Windows</b></a> ·
  <a href="https://daniayden21.github.io/nook/">Website</a> ·
  <a href="https://github.com/daniayden21/nook/issues/new/choose">Report a bug</a> ·
  <a href="https://github.com/daniayden21/nook/releases">All releases</a>
</p>

---

## What it does

- **Finds your games by itself.** Add a folder in Settings; every sub-folder is treated as one game. Nook picks the right `.exe`, skips installers, redistributables and crash reporters, and cleans up messy folder names (`Hollow.Knight.v1.5.78` → *Hollow Knight*).
- **Fills in the details.** Cover art, banner, description, screenshots, developer, release date and genres come from the public Steam store. A `steam_appid.txt` in the game folder gives an exact match.
- **Tracks real playtime.** A session runs from the moment Nook starts the game until the game is closed, and the time counts up live while you play. Games with their own launcher, and games that run as administrator, are measured correctly. If Nook is closed or crashes mid-game, it picks the session back up when it reopens.
- **Change game settings before you play.** Each game page has a **Performance** tab with the options from the game's own menu (resolution, display mode, V-Sync, frame rate limit, graphics quality, effects) as simple dropdowns, so you can change them without starting the game. An **Experimental** tab gives full access to every raw setting. Nook keeps a backup of the original and can restore it with one click. You can also add launch options such as `-windowed` or `-dx11`.
- **Achievements.** Each game's full achievement list with icons and rarity, which ones you've unlocked and when, and a pop-up the moment you unlock one while playing. See [Achievements](#achievements).
- **Five themes:** Midnight, Graphite, Abyss, Ember and Paper.
- **Updates itself.** New versions download in the background and install when you restart Nook. Your library and playtime are kept.
- **Emulation (planned):** groundwork for Nintendo Switch, Nintendo Switch 2 and PlayStation 3 is in place; scanning and launching comes in a later version.

Nook does not include or download any games. It only organises and launches what is already on your PC.

## Install

1. Download `Nook-Setup-x.y.z.exe` from the [latest release](https://github.com/daniayden21/nook/releases/latest).
2. Run it. Windows SmartScreen may say *"Windows protected your PC"* because the installer isn't code-signed: click **More info → Run anyway**.
3. Open Nook, go to **Settings → Game folders → Add folder**, and pick the folder that holds your games.

After that, Nook keeps itself up to date.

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

While a game started from Nook is running, Nook watches those files and shows the pop-up within a fraction of a second of the unlock. Unlocks from games started outside Nook are picked up the next time you open Nook (without a pop-up).

You can turn the pop-up and its sound off, pick its corner, and preview it in **Settings → Achievements**. An optional Steam Web API key (<https://steamcommunity.com/dev/apikey>) is a backup for games whose list can't be loaded otherwise; it stays on your PC.

The unlock pop-up shows on top of games running in **windowed or borderless** mode. Games in exclusive fullscreen draw over everything, so the pop-up can't appear there; the unlock is still recorded.

## Reporting bugs

Use the [bug report form](https://github.com/daniayden21/nook/issues/new/choose). Include your Nook version (Settings → Updates) and what you did right before the problem. Screenshots help a lot.

## Building from source

Requires Node.js 20 or newer on Windows.

```bash
npm install
npm start
```

Build an installer (output in `dist/`):

```bash
npm run release -- 0.3.1
```

Then create a GitHub release tagged `v0.3.1` and attach `Nook-Setup-0.3.1.exe`, `Nook-Setup-0.3.1.exe.blockmap` and `latest.yml`. Installed copies of Nook will find it automatically.

## Project layout

| Path | What it is |
|---|---|
| `src/main.js` | App window, launching, playtime tracking, settings storage |
| `src/library.js` | Folder scanning, `.exe` detection, Steam store info |
| `src/platforms.js` | Platform definitions (PC, Switch, Switch 2, PS3) |
| `src/updater.js` | In-app updates from GitHub Releases |
| `src/gameconfig.js` | Finding, reading and safely editing game settings files |
| `src/achievements.js` | Achievement lists and reading unlocks from save files |
| `src/overlay.js` | The in-game unlock pop-up window |
| `src/renderer/` | The interface (plain HTML, CSS and JavaScript) |
| `docs/` | The download website (GitHub Pages) |
| `tools/` | Icon and release scripts |
