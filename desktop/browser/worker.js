importScripts('panel-session.js');
const localProviders = ['codex','agy','claude'];
let running = 0;
chrome.runtime.onConnectExternal.addListener(port => {
  if (port.name !== 'desktop-generation' || port.sender.frameId !== 0 ||
      port.sender.origin !== FORTEACHER_EXTENSION_CONFIG.appOrigin) return port.disconnect();
  let native, closed = false;
  port.onDisconnect.addListener(() => { closed = true; native?.disconnect(); });
  chrome.storage.local.get({desktopProvider:'web'}).then(({desktopProvider}) => {
    if (closed) return;
    if (desktopProvider === 'web') return port.postMessage({mode:'web'});
    if (!localProviders.includes(desktopProvider) || running >= 3)
      return port.postMessage({status:429,data:{error:'진행 중인 AI 작업을 확인하고 다시 시도해주세요.'}});
    running++;
    port.onDisconnect.addListener(() => { running--; });
    let started = false;
    port.onMessage.addListener(message => {
      if (started) return;
      started = true;
      native = chrome.runtime.connectNative('kr.forteacher.desktop');
      native.onMessage.addListener(result => { if (!closed) port.postMessage(result); });
      native.onDisconnect.addListener(() => {
        void chrome.runtime.lastError;
        if (!closed) port.postMessage({status:503,data:{error:'로컬 AI 실행기가 종료되었습니다. 설치 상태를 확인해주세요.'}});
      });
      native.postMessage({path:message.path,body:message.body,contentType:message.contentType,authorization:message.authorization,provider:desktopProvider});
    });
    port.postMessage({mode:'local'});
  }).catch(() => { if (!closed) port.disconnect(); });
});

// Only the packaged settings page can open a login shortcut.
chrome.runtime.onMessage.addListener((message,sender,respond) => {
  if (sender.url !== chrome.runtime.getURL('settings.html') || message.type !== 'open-login' || !localProviders.includes(message.provider)) return;
  chrome.runtime.sendNativeMessage('kr.forteacher.desktop',{action:'login',provider:message.provider})
    .then(respond,()=>respond({status:503}));
  return true;
});
