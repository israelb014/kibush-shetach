const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('desktop', {
  platform: process.platform,
  openExternal: (url) => ipcRenderer.send('open-external', url),
  onUpdate: (cb) => ipcRenderer.on('update', (_e, state, version) => cb(state, version)),
  installUpdate: () => ipcRenderer.send('install-update'),
  toggleFullscreen: () => ipcRenderer.send('toggle-fullscreen'),
  quit: () => ipcRenderer.send('quit'),
});
