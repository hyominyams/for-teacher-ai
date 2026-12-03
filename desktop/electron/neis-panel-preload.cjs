const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('__ftExtensionBridge', {
  storageGet: keys => ipcRenderer.invoke('ext:storage-get', keys),
  storageSet: values => ipcRenderer.invoke('ext:storage-set', values),
  storageRemove: keys => ipcRenderer.invoke('ext:storage-remove', keys),
  sendRuntimeMessage: message => ipcRenderer.invoke('ext:runtime-message', message),
  tabsQuery: query => ipcRenderer.invoke('ext:tabs-query', query),
  tabsCreate: options => ipcRenderer.invoke('ext:tabs-create', options),
  executeScript: details => ipcRenderer.invoke('ext:execute-script', details),
  localApiFetch: request => ipcRenderer.invoke('ext:local-api', request),
  getInitialSession: () => ipcRenderer.invoke('ext:initial-session'),
  onInputState: listener => ipcRenderer.on('ext:input-state', (_event, state) => listener(state)),
  focusMain: () => ipcRenderer.invoke('ext:focus-main'),
  onStorageChanged: listener => {
    const handler = (_event, changes) => listener(changes, 'local');
    ipcRenderer.on('ext:storage-changed', handler);
    return () => ipcRenderer.removeListener('ext:storage-changed', handler);
  }
});
