// Platform registry: groundwork for emulated systems next to native PC games.
// Nothing here launches emulators yet. It describes each platform so the scanner,
// settings and launcher can grow into it without reshaping the data model.
//
// Each game record already carries `platform` (default 'pc'). Emulated games will add:
//   rom:       path to the game file or folder the emulator opens
//   titleId:   console title ID when it can be read (Switch: 16 hex chars, PS3: e.g. BLUS30443)
//   emulator:  id of the emulator profile used to launch it

const PLATFORMS = {
  pc: {
    id: 'pc',
    name: 'PC',
    status: 'ready',
    // PC games are folders with an .exe, handled by library.js.
  },

  switch: {
    id: 'switch',
    name: 'Nintendo Switch',
    status: 'planned',
    romExtensions: ['.nsp', '.xci', '.nsz', '.xcz'],
    // Emulator profiles the user can point Nook at. {exe} and {rom} are filled in at launch.
    emulators: [
      { id: 'ryujinx', name: 'Ryujinx (and forks)', exeHints: ['ryujinx.exe'], args: ['{rom}'], fullscreenArg: '--fullscreen' },
      { id: 'yuzu-family', name: 'yuzu-based (Eden, Citron, Sudachi…)', exeHints: ['eden.exe', 'citron.exe', 'sudachi.exe', 'yuzu.exe'], args: ['-g', '{rom}'], fullscreenArg: '-f' },
    ],
    // Metadata will come from the title ID (read from the file header) or a cleaned file name.
    metadata: 'titleId-or-name',
  },

  switch2: {
    id: 'switch2',
    name: 'Nintendo Switch 2',
    status: 'placeholder',
    // No usable emulator exists yet. Kept as a slot so the UI, data model and settings
    // already know about it; extensions and emulator profiles get filled in when one does.
    romExtensions: [],
    emulators: [],
    metadata: 'name',
  },

  ps3: {
    id: 'ps3',
    name: 'PlayStation 3',
    status: 'planned',
    // PS3 games come as a disc folder (PS3_GAME/USRDIR/EBOOT.BIN), an .iso, or an
    // installed package inside RPCS3's dev_hdd0/game folder.
    romExtensions: ['.iso'],
    folderMarkers: ['PS3_GAME/USRDIR/EBOOT.BIN', 'USRDIR/EBOOT.BIN'],
    emulators: [
      { id: 'rpcs3', name: 'RPCS3', exeHints: ['rpcs3.exe'], args: ['--no-gui', '{rom}'], fullscreenArg: null },
    ],
    // Title IDs live in PARAM.SFO next to EBOOT.BIN; metadata will be looked up by title ID or name.
    metadata: 'titleId-or-name',
  },
};

// Fill a launch template: returns { exe, args } for spawn().
function buildLaunch(profile, emulatorExe, romPath, { fullscreen = false } = {}) {
  const args = profile.args.map((a) => a.replace('{rom}', romPath));
  if (fullscreen && profile.fullscreenArg) args.unshift(profile.fullscreenArg);
  return { exe: emulatorExe, args };
}

const list = () => Object.values(PLATFORMS);

module.exports = { PLATFORMS, list, buildLaunch };
