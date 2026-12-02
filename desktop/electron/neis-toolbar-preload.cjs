const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('neisNavigation', {
  command: (action, url) => ipcRenderer.invoke('ext:navigate', action, url),
  onState: listener => ipcRenderer.on('ext:navigation-state', (_event, state) => listener(state))
});
