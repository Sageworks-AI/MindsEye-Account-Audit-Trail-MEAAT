// The only bridge between the pages and the main process. contextIsolation
// is on and nodeIntegration off; the pages get exactly two calls.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('meaat', Object.freeze({
  skipSplash: () => ipcRenderer.send('meaat:skip-splash'),
  getCppReport: () => ipcRenderer.invoke('meaat:cpp-report'),
}));
