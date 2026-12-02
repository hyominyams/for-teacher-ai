importScripts('panel-session.js');

const localProviders = ['codex', 'agy', 'claude'];
let running = 0;

// ---------------------------------------------------------------------------
// Persistent Native Messaging Channel for Local Encrypted SQLite DB
// ---------------------------------------------------------------------------
let dbPort = null;
let dbReqSeq = 0;
const dbPending = new Map();
const dbChunkBuffers = new Map();

function rejectAllDbPending(message) {
  for (const [, entry] of dbPending) {
    clearTimeout(entry.timer);
    entry.reject(new Error(message));
  }
  dbPending.clear();
  dbChunkBuffers.clear();
}

function getDbNativePort() {
  if (dbPort) return dbPort;
  const port = chrome.runtime.connectNative('kr.forteacher.desktop');
  port.onMessage.addListener((msg) => {
    const id = msg?.id;
    if (id === undefined) return;
    const entry = dbPending.get(id);
    if (!entry) return;

    if (Number.isInteger(msg.chunk) && Number.isInteger(msg.total) && typeof msg.payload === 'string') {
      let buf = dbChunkBuffers.get(id);
      if (!buf) {
        buf = new Array(msg.total);
        dbChunkBuffers.set(id, buf);
      }
      buf[msg.chunk] = msg.payload;
      if (buf.filter(Boolean).length === msg.total) {
        dbChunkBuffers.delete(id);
        clearTimeout(entry.timer);
        dbPending.delete(id);
        try {
          const b64 = buf.join('');
          const binary = atob(b64);
          const bytes = new Uint8Array(binary.length);
          for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
          const decoded = JSON.parse(new TextDecoder().decode(bytes));
          entry.resolve(decoded);
        } catch (error) {
          entry.reject(new Error('로컬 DB 응답을 해석하지 못했습니다.'));
        }
      }
      return;
    }

    clearTimeout(entry.timer);
    dbPending.delete(id);
    entry.resolve(msg);
  });
  port.onDisconnect.addListener(() => {
    void chrome.runtime.lastError;
    if (dbPort === port) dbPort = null;
    rejectAllDbPending('로컬 보안 DB 실행기가 종료되었습니다. 다시 시도해주세요.');
  });
  dbPort = port;
  return port;
}

function callLocalDbHost(payload, timeoutMs = 30000) {
  return new Promise((resolve, reject) => {
    let port;
    try {
      port = getDbNativePort();
    } catch (error) {
      reject(new Error('로컬 보안 DB에 연결할 수 없습니다.'));
      return;
    }
    const id = ++dbReqSeq;
    const timer = setTimeout(() => {
      dbPending.delete(id);
      dbChunkBuffers.delete(id);
      reject(new Error('로컬 보안 DB 응답 시간이 초과되었습니다.'));
    }, timeoutMs);
    dbPending.set(id, { resolve, reject, timer });
    try {
      port.postMessage({ ...payload, id, persistent: true });
    } catch (error) {
      clearTimeout(timer);
      dbPending.delete(id);
      dbPort = null;
      reject(new Error('로컬 보안 DB 요청을 보내지 못했습니다.'));
    }
  });
}

// Expose local DB reader to panel-session.js so NEIS built-in panel reads local SQLite directly.
globalThis.__forTeacherDesktopLocalDb = callLocalDbHost;

// ---------------------------------------------------------------------------
// External Ports from Web App MAIN World (fetch.js)
// ---------------------------------------------------------------------------
chrome.runtime.onConnectExternal.addListener((port) => {
  if (port.sender.frameId !== 0 || port.sender.origin !== FORTEACHER_EXTENSION_CONFIG.appOrigin) {
    return port.disconnect();
  }

  if (port.name === 'desktop-local-db') {
    let closed = false;
    port.onDisconnect.addListener(() => { closed = true; });
    port.onMessage.addListener(async (message) => {
      const allowedActions = new Set(['local-api', 'local-postgrest', 'assert-editable-work-log']);
      if (!allowedActions.has(message?.action)) {
        if (!closed) port.postMessage({ status: 400, data: { error: '허용되지 않은 로컬 DB 요청입니다.' } });
        return;
      }
      try {
        const result = await callLocalDbHost(message);
        if (!closed) port.postMessage({ status: result.status ?? 200, data: result.data });
      } catch (error) {
        if (!closed) port.postMessage({ status: 503, data: { error: error.message || '로컬 보안 DB 오류' } });
      }
    });
    return;
  }

  if (port.name !== 'desktop-generation') return port.disconnect();

  let native, closed = false;
  port.onDisconnect.addListener(() => { closed = true; native?.disconnect(); });
  chrome.storage.local.get({ desktopProvider: 'web', desktopModel_agy: '', desktopModel_codex: '', desktopModel_claude: '' }).then((preferences) => {
    const { desktopProvider } = preferences;
    if (closed) return;
    if (desktopProvider === 'web') return port.postMessage({ mode: 'web' });
    if (!localProviders.includes(desktopProvider) || running >= 3) {
      return port.postMessage({ status: 429, data: { error: '진행 중인 AI 작업을 확인하고 다시 시도해주세요.' } });
    }
    running++;
    port.onDisconnect.addListener(() => { running--; });
    let started = false;
    port.onMessage.addListener((message) => {
      if (started) return;
      started = true;
      native = chrome.runtime.connectNative('kr.forteacher.desktop');
      native.onMessage.addListener((result) => { if (!closed) port.postMessage(result); });
      native.onDisconnect.addListener(() => {
        void chrome.runtime.lastError;
        if (!closed) port.postMessage({ status: 503, data: { error: '로컬 AI 실행기가 종료되었습니다. 설치 상태를 확인해주세요.' } });
      });
      native.postMessage({
        path: message.path,
        body: message.body,
        contentType: message.contentType,
        authorization: message.authorization,
        provider: desktopProvider,
        model: preferences['desktopModel_' + desktopProvider]
      });
    });
    port.postMessage({ mode: 'local' });
  }).catch(() => { if (!closed) port.disconnect(); });
});

// ---------------------------------------------------------------------------
// Internal Messages (settings page, model picker, session sync, built-in NEIS)
// ---------------------------------------------------------------------------
async function getStoredAuthHeader() {
  const { forteacherSession } = await chrome.storage.local.get(['forteacherSession']);
  if (!forteacherSession?.access_token) throw new Error('포티처AI에 먼저 로그인해주세요.');
  return {
    authorization: `Bearer ${forteacherSession.access_token}`,
    session: forteacherSession
  };
}

function toBase64Json(obj) {
  const bytes = new TextEncoder().encode(JSON.stringify(obj));
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  const isAppOrigin = sender.frameId === 0 && sender.origin === FORTEACHER_EXTENSION_CONFIG.appOrigin;
  const isSettingsPage = sender.url?.split('#')[0] === chrome.runtime.getURL('settings.html');
  const isExtensionPage = sender.id === chrome.runtime.id && Boolean(sender.url?.startsWith(chrome.runtime.getURL('')));

  // Sync Supabase auth session from web app into extension storage automatically
  if (message?.type === 'desktop-sync-session' && isAppOrigin) {
    (async () => {
      if (message.session?.access_token && message.session?.user?.id) {
        await chrome.storage.local.set({
          forteacherSession: {
            access_token: message.session.access_token,
            refresh_token: message.session.refresh_token || '',
            expires_at: message.session.expires_at || 0,
            user: {
              id: message.session.user.id,
              email: message.session.user.email || '',
              full_name: message.session.user.user_metadata?.full_name || message.session.user.full_name || ''
            }
          },
          forteacherAppOrigin: FORTEACHER_EXTENSION_CONFIG.appOrigin
        });
      } else if (message.clear === true) {
        await chrome.storage.local.remove(['forteacherSession']);
      }
      respond({ ok: true });
    })().catch(() => respond({ ok: false }));
    return true;
  }

  // Open desktop AI account settings tab (e.g. when free credits are exhausted)
  if (message?.type === 'open-desktop-settings' && isAppOrigin) {
    const hash = message.section === 'local-db' ? '#local-db' : message.section === 'neis' ? '#neis' : '#account';
    chrome.tabs.create({ url: chrome.runtime.getURL('settings.html' + hash) })
      .then(() => respond({ ok: true }), () => respond({ ok: false }));
    return true;
  }

  // Quick provider switch from credit exhaustion banner
  if (message?.type === 'desktop-set-provider' && isAppOrigin && ['web', ...localProviders].includes(message.provider)) {
    chrome.storage.local.set({ desktopProvider: message.provider })
      .then(() => respond({ ok: true }), () => respond({ ok: false }));
    return true;
  }

  // Model list for workspace picker
  if (message?.type === 'list-models' && isAppOrigin && localProviders.includes(message.provider)) {
    chrome.runtime.sendNativeMessage('kr.forteacher.desktop', { action: 'list-models', provider: message.provider })
      .then(respond, () => respond({ status: 503 }));
    return true;
  }

  // Local DB API proxy for extension popup & built-in NEIS launcher
  if (message?.type === 'desktop-local-api' && (isExtensionPage || sender.id === chrome.runtime.id)) {
    (async () => {
      const { authorization } = await getStoredAuthHeader();
      const result = await callLocalDbHost({
        action: 'local-api',
        method: message.method || 'GET',
        path: message.path,
        search: message.search || '',
        authorization,
        body: message.body ? toBase64Json(message.body) : ''
      });
      respond({ ok: (result.status || 500) < 400, status: result.status || 500, data: result.data });
    })().catch((error) => respond({ ok: false, status: 503, data: { error: error.message } }));
    return true;
  }

  // Built-in NEIS quick launch from workspace or NEIS page
  if (message?.type === 'desktop-open-neis-workspace' && (isAppOrigin || isExtensionPage)) {
    (async () => {
      const { session } = await getStoredAuthHeader();
      const tabs = await chrome.tabs.query({});
      const neisTab = tabs.find(t => t.url && /^https?:\/\/[^/]*\.neis\.go\.kr\//i.test(t.url));
      const targetTab = neisTab
        ? await chrome.tabs.update(neisTab.id, { active: true })
        : await chrome.tabs.create({ url: 'https://www.neis.go.kr/' });
      if (targetTab?.windowId) {
        await chrome.windows.update(targetTab.windowId, { focused: true }).catch(() => {});
      }
      if (message.logId && neisTab?.id) {
        // Store pending auto-open selection for the built-in NEIS launcher
        await chrome.storage.session.set({
          neisPendingLaunch: {
            owner: session.user.id,
            logId: message.logId,
            category: message.category || 'behavior',
            createdAt: Date.now()
          }
        });
        await chrome.tabs.sendMessage(neisTab.id, { type: 'FORTEACHER_NEIS_AUTO_LAUNCH', logId: message.logId, category: message.category }).catch(() => {});
      }
      respond({ ok: true, foundExistingTab: Boolean(neisTab) });
    })().catch((error) => respond({ ok: false, error: error.message }));
    return true;
  }

  // Settings page: login & account status & local DB management
  if (isSettingsPage) {
    if (['open-login', 'account-status'].includes(message?.type) && localProviders.includes(message.provider)) {
      chrome.runtime.sendNativeMessage('kr.forteacher.desktop', {
        action: message.type === 'open-login' ? 'login' : 'account-status',
        provider: message.provider
      }).then(respond, () => respond({ status: 503 }));
      return true;
    }

    if (['db-stats', 'db-export-backup', 'db-import-backup', 'db-import-cloud'].includes(message?.type)) {
      (async () => {
        const { authorization, session } = await getStoredAuthHeader();
        const result = await callLocalDbHost({
          action: message.type,
          authorization,
          passphrase: message.passphrase,
          backup: message.backup
        }, message.type === 'db-import-cloud' ? 60000 : 30000);
        respond({
          ok: (result.status || 500) < 400,
          status: result.status || 500,
          data: result.data,
          email: session.user?.email || ''
        });
      })().catch((error) => respond({ ok: false, status: 503, data: { error: error.message } }));
      return true;
    }
  }
});
