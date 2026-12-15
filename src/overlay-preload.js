const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('overlay', {
  onToast: (cb) => ipcRenderer.on('toast', (_e, t) => cb(t)),
  done: () => ipcRenderer.send('overlay-idle'),
});
