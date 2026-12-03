const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('forTeacherDesktop', {
  isDesktop: true,
  version: '0.3.6',
  platform: process.platform,
  openNeisWindow: source => ipcRenderer.invoke('desktop:open-neis', source),
  openExternal: (url) => ipcRenderer.invoke('desktop:open-external', url),
  syncAuthSession: (session) => ipcRenderer.invoke('desktop:sync-auth-session', session)
});

if (location.protocol === 'file:' && location.pathname.endsWith('/splash.html')) {
  contextBridge.exposeInMainWorld('forteacherStartup', {
    getState: () => ipcRenderer.invoke('desktop:startup:get'),
    retry: () => ipcRenderer.invoke('desktop:startup:retry'),
    openLog: () => ipcRenderer.invoke('desktop:startup:log'),
    onState: listener => ipcRenderer.on('desktop:startup-state', (_event, state) => listener(state))
  });
}
