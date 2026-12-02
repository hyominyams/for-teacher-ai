const { contextBridge, ipcRenderer } = require('electron');
if (location.protocol === 'https:' && /(^|\.)neis\.go\.kr$/.test(location.hostname)) {
  contextBridge.exposeInMainWorld('__forTeacherElectronNeis', {
    sendRuntimeMessage: message => ipcRenderer.invoke('ext:runtime-message', message)
  });
  ipcRenderer.on('ext:clear-selection', () => window.dispatchEvent(new Event('forteacher-tab-left')));
  window.addEventListener('DOMContentLoaded', () => {
    let previous;
    let pending = false;
    function report() {
      pending = false;
      const ready = [...document.querySelectorAll('.cl-grid-cell .cl-textarea:not(.cl-disabled)')]
        .some(element => element.checkVisibility() && element.getClientRects().length);
      if (ready !== previous) ipcRenderer.send('ext:grid-ready', ready);
      previous = ready;
    }
    new MutationObserver(() => {
      if (!pending) {
        pending = true;
        setTimeout(report, 100);
      }
    }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden', 'class', 'style'] });
    report();
  });
}
