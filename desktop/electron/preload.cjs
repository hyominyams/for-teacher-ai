const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('forTeacherDesktop', {
  isDesktop: true,
  version: '0.3.5',
  platform: process.platform,
  openNeisWindow: source => ipcRenderer.invoke('desktop:open-neis', source),
  openExternal: (url) => ipcRenderer.invoke('desktop:open-external', url),
  syncAuthSession: (session) => ipcRenderer.invoke('desktop:sync-auth-session', session)
});
