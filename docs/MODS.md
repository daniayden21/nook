# Mods in Nook

Nook 0.6 adds a **Mods** tab to every installed game. You install a mod by dropping it on that tab, and turn it on or off with a switch. Nook keeps track of every file it changes, so the game can always go back to exactly how it was.

<img src="screenshots/mods.png" alt="The Mods tab with three mods">

## Installing a mod

1. Open a game and go to the **Mods** tab.
2. Drop the mod on it: a `.zip`, `.7z` or `.rar` file, or a folder. You can also use **Add mod…** or **Add folder…**.
3. Nook shows where the files will go. Check it, rename the mod if you like, and click **Install and turn on**.

Nothing in the game folder changes until you click Install.

<img src="screenshots/mods-install.png" alt="The install preview">

### Where do the files go?

Nook works it out in this order:

| What's in the mod | Where it goes | Your input |
| --- | --- | --- |
| Unreal Engine `.pak` files (with `.utoc` / `.ucas`) | `<Game>\Content\Paks\~mods\` (or `LogicMods\` if the mod uses that folder) | None |
| Folders that also exist in the game (`bin\`, `Data\`, `natives\`, `Binaries\`…) | Into the game folder, matching those folders | None, just confirm |
| Anything else | Nook suggests the game folder and tells you it couldn't match the folders | Check the mod's instructions and pick another folder if needed |

A few things Nook does for you:

- **Wrapper folders are removed.** Mods often come as `MyMod v1.2\MyMod\Data\...`. Nook skips the extra folders until it reaches the part that belongs in the game.
- **Readmes stay out of the game folder.** Files like `readme.txt`, `changelog.md` or `.url` shortcuts at the top of the mod are left out (you can still find them in the mods folder).
- **An archive inside an archive** (a `.zip` that only contains a `.7z`) is opened automatically.

If the suggestion is wrong, click **Choose another folder…** in the preview and pick a folder inside the game. The mod's instructions usually say where it goes, for example "put the files next to the game's .exe".

## Turning mods on and off

Use the switch next to a mod.

- **Off** removes the mod's files from the game and puts back any game files it replaced.
- **On** copies them in again.
- Mods are stored in Nook's own folder, so turning one off never deletes it.

**Restore vanilla** turns every mod for the game off at once. Your mods stay in the list, ready to turn back on.

**Remove** turns the mod off and deletes it from Nook (click twice to confirm).

Mods can't be changed while the game is running: the game has its files open, and some games rewrite them when they close.

## When two mods change the same file

The preview tells you before you install: *"Also changed by Neon Ships (1 file). This mod will win while both are on."*

The rule is simple: **the mod you turned on last wins**. The other mod shows a note saying which of its files are replaced. Turn the newer mod off and the file goes back to the older mod's version, or to the game's own file if no other mod has it.

To make a different mod win, turn it off and on again.

## Is it safe?

Nook is careful with your game folder:

- **Backups of game files.** Before a mod replaces a game file for the first time, Nook saves a copy. Turning the mod off puts the original back, byte for byte.
- **Only its own files.** Nook removes only files it put there itself, and only the folders it created (when they're empty again).
- **Game updates win.** If a game update (or another tool) changes a file after Nook placed it, Nook won't overwrite or delete that newer version when you turn the mod off.
- **Nothing leaves the game folder.** Files can only be installed inside the game's own folder.
- **Anti-cheat warning.** Games with EasyAntiCheat or BattlEye show a warning on the Mods tab. Mods in online games with anti-cheat can get your account banned.

## Where Nook keeps things

| What | Where |
| --- | --- |
| Installed mods (one folder per mod) | `%APPDATA%\Nook\mods\<game>\<mod>\` |
| Backups of replaced game files | `%APPDATA%\Nook\mods\<game>\_backup\` |
| The list of mods and which files they placed | `%APPDATA%\Nook\library.json` |

**Open mods folder** at the bottom of the Mods tab takes you there.

Nook copies mod files into the game, so a mod uses disk space twice: once in Nook's folder and once in the game.

## What's not in 0.6.0 yet

This is the first step. Coming in the next updates (see the [roadmap](../ROADMAP.md)):

- **Mod loaders** such as BepInEx, MelonLoader, UE4SS, REFramework and Cyberpunk's RED4ext / redscript / Cyber Engine Tweaks: Nook will recognise when a mod needs one and tell you.
- **Recipes for popular games**, so more mods install without asking.
- **FOMOD installers** (the option pickers many Nexus Mods mods have) and **profiles**.
- **Browsing Thunderstore and Nexus Mods** from inside Nook.

Until then, a mod that needs a loader still works if you install the loader first. Install the loader itself as a mod with Nook (drop its archive and pick the folder its instructions say, usually next to the game's `.exe`), then install the mods that need it.

## Something went wrong?

- **"Close the game first"**: the game (or its launcher) is still running. Close it and try again.
- **A .rar won't open**: Nook uses Windows' own archive support for `.rar`. Extract it yourself (for example with 7-Zip) and drop the folder.
- **"couldn't be changed (in use or read-only?)"**: another program has the file open, or the game folder is read-only (for example under `C:\Program Files`). Close other programs, or run Nook as administrator once.
- **The mod doesn't show up in the game**: check the mod's page for where its files go, remove the mod and install it again with **Choose another folder…**. Some games also need a mod loader (see above).

Found a bug? [Report it](https://github.com/daniayden21/nook/issues/new/choose) with the game's name and the mod you tried.
