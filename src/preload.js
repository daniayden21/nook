const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('nook', {
  getState: () => ipcRenderer.invoke('getState'),
  addFolder: () => ipcRenderer.invoke('addFolder'),
  removeFolder: (f) => ipcRenderer.invoke('removeFolder', f),
  rescan: () => ipcRenderer.invoke('rescan'),
  refetch: (id) => ipcRenderer.invoke('refetch', id),
  setTheme: (t) => ipcRenderer.invoke('setTheme', t),
  launch: (id) => ipcRenderer.invoke('launch', id),
  openFolder: (id) => ipcRenderer.invoke('openFolder', id),
  setMatch: (id, q) => ipcRenderer.invoke('setMatch', id, q),
  pickExe: (id) => ipcRenderer.invoke('pickExe', id),
  setEmulator: (p) => ipcRenderer.invoke('setEmulator', p),
  addRomFolder: (p) => ipcRenderer.invoke('addRomFolder', p),
  clearEmulation: (p) => ipcRenderer.invoke('clearEmulation', p),
  checkUpdates: () => ipcRenderer.invoke('checkUpdates'),
  installUpdate: () => ipcRenderer.invoke('installUpdate'),
  setApiKey: (k) => ipcRenderer.invoke('setApiKey', k),
  setOverlay: (p) => ipcRenderer.invoke('setOverlay', p),
  testOverlay: () => ipcRenderer.invoke('testOverlay'),
  refreshAch: (id) => ipcRenderer.invoke('refreshAch', id),
  onState: (cb) => ipcRenderer.on('state', (_e, s) => cb(s)),
});
