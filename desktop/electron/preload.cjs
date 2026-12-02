const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('forTeacherDesktop', {
  isDesktop: true,
  version: '0.3.1',
  platform: process.platform,
  openNeisWindow: (url) => ipcRenderer.invoke('desktop:open-neis', url),
  openExternal: (url) => ipcRenderer.invoke('desktop:open-external', url),
  syncAuthSession: (session) => ipcRenderer.invoke('desktop:sync-auth-session', session)
});
