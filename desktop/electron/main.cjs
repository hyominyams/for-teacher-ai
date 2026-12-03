const { app, BrowserWindow, WebContentsView, Menu, dialog, ipcMain, net, session, shell } = require('electron');
const { spawn, execFile } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const APP_VERSION = require('./package.json').version;
const { createUpdater } = require('./updates.cjs');
let updater;
let panelOpen = true;
let navigationRevision = 0;
const REMOTE_ORIGIN = 'https://for-teacher-ai.vercel.app';
const createStorage = require('./neis-storage.cjs');
const createPanelSession = require('./neis-panel-session.cjs');
let neisView, panelView, toolbarView, extensionStorage, panelSessions;
const { isNeisUrl: isAllowedNeisUrl, browserAddress } = require('./neis-urls.cjs');
const tabs = new Map();
let mainWindow = null;
let neisWindow = null;
let serverChild = null;
let serverUrl = '';
let startupInFlight = false;
let startupState = { phase: 'preparing', startedAt: Date.now() };
const splashFile = path.join(__dirname, 'splash.html');

function setStartupState(phase, extra) {
  startupState = { phase, startedAt: startupState.startedAt, ...extra };
  if (mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents.getURL() === pathToFileURL(splashFile).href) {
    mainWindow.webContents.send('desktop:startup-state', startupState);
  }
}
const desktopToken = crypto.randomBytes(32).toString('hex');
let currentAuthSession = null;


function getInstallDir() {
  if (process.env.FORTEACHER_INSTALL_DIR) return path.resolve(process.env.FORTEACHER_INSTALL_DIR);
  if (app.isPackaged) return path.dirname(process.execPath);
  return path.resolve(__dirname, '../..');
}

function getAppIconPath() {
  const candidate = path.join(getInstallDir(), 'app.ico');
  return fs.existsSync(candidate) ? candidate : undefined;
}

function toNeisRecords(category, data, scopeLabel = '') {
  return (data?.students || [])
    .map((student, index) => ({
      id: student.id || String(index + 1),
      category,
      scopeLabel,
      text: student.aiResult || ''
    }))
    .filter(record => typeof record.text === 'string' && record.text.trim())
    .sort((a, b) => {
      const aNumber = Number(a.id);
      const bNumber = Number(b.id);
      return Number.isFinite(aNumber) && Number.isFinite(bNumber)
        ? aNumber - bNumber
        : String(a.id || '').localeCompare(String(b.id || ''), 'ko');
    });
}

async function killServerProcess() {
  const child = serverChild;
  serverChild = null;
  if (!child?.pid || child.exitCode != null || child.signalCode != null) return;
  if (process.platform === 'win32') {
    await new Promise(resolve => execFile(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'taskkill.exe'),
      ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, timeout: 5000 }, error => {
        if (error && child.exitCode == null && child.signalCode == null) child.kill();
        resolve();
      }));
  } else {
    child.kill('SIGTERM');
  }
}

function startLocalServer() {
  return new Promise((resolve, reject) => {
    const installDir = getInstallDir();
    const nodeExe = process.platform === 'win32'
      ? path.join(installDir, 'node.exe')
      : (process.env.FORTEACHER_NODE_BIN || 'node');
    const serverScript = path.join(installDir, 'desktop-server.cjs');
    const hostExe = path.join(installDir, 'host.exe');

    if (!fs.existsSync(serverScript)) {
      reject(new Error(`로컬 서버 파일을 찾을 수 없습니다: ${serverScript}`));
      return;
    }

    const child = spawn(nodeExe, ['--no-warnings', serverScript], {
      cwd: installDir,
      env: {
        ...process.env,
        FORTEACHER_INSTALL_DIR: installDir,
        FORTEACHER_HOST_EXE: fs.existsSync(hostExe) ? hostExe : '',
        FORTEACHER_DESKTOP_TOKEN: desktopToken,
        FORTEACHER_REMOTE_ORIGIN: REMOTE_ORIGIN,
        FORTEACHER_DESKTOP_VERSION: APP_VERSION
      },
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true
    });

    serverChild = child;
    let settled = false;
    let stdoutBuffer = '';
    let stderrTail = '';

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        reject(new Error(`로컬 서버 시작 시간이 초과되었습니다.\n${stderrTail}`));
      }
    }, 140000);

    child.stdout.on('data', (chunk) => {
      stdoutBuffer += chunk.toString('utf8');
      const lines = stdoutBuffer.split(/\r?\n/);
      stdoutBuffer = lines.pop() || '';
      for (const line of lines) {
        if (!line.trim()) continue;
        try {
          const msg = JSON.parse(line);
          if (msg.event === 'startup' && !settled && ['workspace', 'connecting'].includes(msg.phase)) {
            setStartupState(msg.phase);
          }
          if (msg.event === 'ready' && msg.url && !settled) {
            settled = true;
            clearTimeout(timer);
            resolve(msg.url);
          }
        } catch { /* Ignore non-JSON startup logs. */ }
      }
    });

    child.stderr.on('data', (chunk) => {
      stderrTail = (stderrTail + chunk.toString('utf8')).slice(-2000);
    });

    child.on('error', (error) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        reject(error);
      }
    });

    child.on('exit', (code, signal) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        reject(new Error(`로컬 서버가 종료되었습니다 (코드 ${code ?? signal}).\n${stderrTail}`));
      }
    });
  });
}

async function callLocalApi(reqPath, search = '', options = {}) {
  if (!serverUrl) throw new Error('로컬 서버가 준비되지 않았습니다.');
  const token = options.token || currentAuthSession?.access_token;
  if (!token) throw new Error('포티처AI 메인 창에서 먼저 로그인해주세요.');
  if (!(reqPath === '/api/work-logs' || reqPath.startsWith('/api/work-logs/') || reqPath === '/api/extension/work-logs')) throw Error('Unsupported local API');
  const url = new URL(reqPath + search, serverUrl);
  if (url.origin !== new URL(serverUrl).origin || !(url.pathname === '/api/work-logs' || url.pathname.startsWith('/api/work-logs/') || url.pathname === '/api/extension/work-logs')) throw Error('Invalid local API URL');
  const res = await fetch(url, {
    method: options.method || 'GET', body: options.body,
    headers: { Authorization: `Bearer ${token}`, 'X-ForTeacher-Desktop-Token': desktopToken, 'Content-Type': 'application/json' }
  });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}

function focusMain() {
  if (mainWindow && !mainWindow.isDestroyed()) { mainWindow.show(); mainWindow.focus(); }
}

function eligibleFrames(wc) {
  if (!wc || wc.isDestroyed() || !isAllowedNeisUrl(wc.getURL())) return [];
  const tab = tabs.get(wc.id);
  return wc.mainFrame.framesInSubtree.filter(frame =>
    isAllowedNeisUrl(frame.url) && tab?.ready.has(frame));
}

function currentTab() {
  return neisView && tabs.get(neisView.webContents.id);
}

function updateNavigation() {
  const tab = currentTab();
  if (!tab || !toolbarView || toolbarView.webContents.isDestroyed()) return;
  const wc = tab.view.webContents;
  const ready = eligibleFrames(wc).length > 0;
  if (panelView && !panelView.webContents.isDestroyed()) {
    panelView.webContents.send('ext:input-state', { ready, revision: navigationRevision });
  }
  toolbarView.webContents.send('ext:navigation-state', {
    url: wc.getURL(), back: wc.navigationHistory.canGoBack(), forward: wc.navigationHistory.canGoForward(),
    panel: panelOpen, error: tab.error,
    tabs: [...tabs].map(([id, entry]) => ({ id, active: tab === entry,
      title: entry.view.webContents.getTitle() || entry.view.webContents.getURL().split('/')[2] || '새 창' }))
  });
}

function layoutNeis() {
  const tab = currentTab();
  if (!tab || !neisWindow) return;
  const [width, height] = neisWindow.getContentSize();
  const show = panelOpen;
  const panelWidth = show ? Math.min(400, Math.floor(width / 2)) : 0;
  toolbarView.setBounds({ x: 0, y: 0, width, height: 80 });
  tab.view.setBounds({ x: 0, y: 80, width: width - panelWidth, height: Math.max(0, height - 80) });
  if (panelView) {
    panelView.setVisible(show);
    panelView.setBounds({ x: width - panelWidth, y: 80, width: Math.max(1, panelWidth), height: Math.max(0, height - 80) });
  }
  updateNavigation();
}

function selectTab(tab) {
  if (!tab || neisView === tab.view) return;
  if (neisView && !neisView.webContents.isDestroyed()) {
    for (const frame of eligibleFrames(neisView.webContents)) frame.send('ext:clear-selection');
    neisView.setVisible(false);
  }
  neisView = tab.view;
  navigationRevision++;
  neisView.setVisible(true);
  layoutNeis();
  neisView.webContents.focus();
}

function createPanel() {
  const view = new WebContentsView({ webPreferences: {
    preload: path.join(__dirname, 'neis-panel-preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true
  } });
  panelView = view;
  neisWindow.contentView.addChildView(view);
  view.webContents.on('will-navigate', event => event.preventDefault());
  view.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  view.webContents.on('did-finish-load', updateNavigation);
  void view.webContents.loadFile(path.join(__dirname, 'panel', 'popup.html'));
}

function registerTab(view, parentId) {
  const wc = view.webContents;
  const id = wc.id;
  const tab = { view, parentId, ready: new Set(), error: '' };
  tabs.set(id, tab);
  neisWindow.contentView.addChildView(view);
  // Chromium creates the child WebContents for window.open, including POST data and window.opener.
  wc.setWindowOpenHandler(({ url }) => {
    if (url !== 'about:blank' && !/^https:\/\//i.test(url)) return { action: 'deny' };
    return { action: 'allow', createWindow: options => {
      const child = new WebContentsView({ ...options, webPreferences: { ...options.webPreferences,
        partition: 'persist:neis', preload: path.join(__dirname, 'neis-preload.cjs'),
        contextIsolation: true, sandbox: true, nodeIntegration: false, nodeIntegrationInSubFrames: true
      } });
      registerTab(child, id);
      return child.webContents;
    } };
  });
  const checkNavigation = (event, url) => {
    const target = event.url || url;
    if (target !== 'about:blank' && !/^https:\/\//i.test(target)) event.preventDefault();
  };
  wc.on('will-navigate', checkNavigation);
  wc.on('will-redirect', checkNavigation);
  wc.on('did-start-navigation', (event, url, sameDocument, mainFrame) => {
    if ((event.isMainFrame ?? mainFrame) && !(event.isSameDocument ?? sameDocument)) {
      tab.ready.clear();
      if (tab === currentTab()) navigationRevision++;
      tab.error = '';
      layoutNeis();
    }
  });
  wc.on('did-fail-load', (_event, code, _description, _url, mainFrame) => {
    if (mainFrame && code !== -3) {
      tab.error = '페이지를 열 수 없습니다. 교내망과 주소를 확인하세요. (' + code + ')';
      updateNavigation();
    }
  });
  for (const event of ['did-navigate', 'did-navigate-in-page', 'page-title-updated', 'did-finish-load']) wc.on(event, layoutNeis);
  wc.on('destroyed', () => {
    if (!tabs.delete(id)) return;
    void panelSessions?.forgetTab(id);
    if (!neisWindow || neisWindow.isDestroyed()) return;
    if (!tabs.size) { neisWindow.close(); return; }
    if (neisView === view) {
      neisView = null;
      selectTab(tabs.get(parentId) || [...tabs.values()].at(-1));
    } else layoutNeis();
  });
  selectTab(tab);
  return tab;
}

function openNeisWindow() {
  if (neisWindow && !neisWindow.isDestroyed()) {
    if (neisWindow.isMinimized()) neisWindow.restore();
    neisWindow.show(); neisWindow.focus(); return { ok: true };
  }
  panelOpen = true;
  const neisSession = session.fromPartition('persist:neis');
  neisSession.setUserAgent(neisSession.getUserAgent().replace(/\s*Electron\/[^\s]+/gi, ''));
  neisWindow = new BrowserWindow({ width: 1400, height: 860, minWidth: 800, minHeight: 600,
    title: '포티처AI · 나이스', icon: getAppIconPath(), autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
  toolbarView = new WebContentsView({ webPreferences: {
    preload: path.join(__dirname, 'neis-toolbar-preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true
  } });
  neisWindow.contentView.addChildView(toolbarView);
  toolbarView.webContents.on('will-navigate', event => event.preventDefault());
  toolbarView.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  toolbarView.webContents.on('did-finish-load', updateNavigation);
  neisWindow.on('resize', layoutNeis);
  neisWindow.on('closed', () => {
    const views = [toolbarView, panelView, ...[...tabs.values()].map(tab => tab.view)];
    tabs.clear();
    neisWindow = neisView = panelView = toolbarView = null;
    for (const view of views) if (view && !view.webContents.isDestroyed()) view.webContents.close();
    void panelSessions.reset();
  });
  openStartTab();
  createPanel();
  layoutNeis();
  void toolbarView.webContents.loadFile(path.join(__dirname, 'neis-toolbar.html'));
  return { ok: true };
}

function openStartTab() {
  const view = new WebContentsView({ webPreferences: {
    partition: 'persist:neis', preload: path.join(__dirname, 'neis-preload.cjs'),
    contextIsolation: true, nodeIntegration: false, nodeIntegrationInSubFrames: true, sandbox: true
  } });
  registerTab(view);
  void view.webContents.loadURL('about:blank').catch(() => {});
}

function buildAppMenu() {
  const template = [
    {
      label: '포티처AI',
      submenu: [
        {
          label: '작업 공간 홈',
          click: () => { if (mainWindow && serverUrl) void mainWindow.loadURL(`${serverUrl}/app`); }
        },
        {
          label: 'AI 계정 · 모델 · 로컬 보안 DB 설정',
          click: () => { if (mainWindow && serverUrl) void mainWindow.loadURL(`${serverUrl}/app/desktop-settings`); }
        },
        {
          label: '업데이트 확인…',
          enabled: Boolean(updater),
          click: () => { void updater?.check(true); }
        },
        {
          label: '나이스 자동 입력 창 열기',
          click: () => openNeisWindow()
        },
        { type: 'separator' },
        { label: '종료', role: 'quit' }
      ]
    },
    {
      label: '편집',
      submenu: [
        { label: '실행 취소', role: 'undo' },
        { label: '다시 실행', role: 'redo' },
        { type: 'separator' },
        { label: '잘라내기', role: 'cut' },
        { label: '복사', role: 'copy' },
        { label: '붙여넣기', role: 'paste' },
        { label: '모두 선택', role: 'selectAll' }
      ]
    },
    {
      label: '보기',
      submenu: [
        { label: '새로고침', role: 'reload' },
        { label: '확대', role: 'zoomIn' },
        { label: '축소', role: 'zoomOut' },
        { label: '원래 크기', role: 'resetZoom' },
        { type: 'separator' },
        { label: '전체 화면', role: 'togglefullscreen' }
      ]
    }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function registerIpc() {
  ipcMain.handle('desktop:sync-auth-session', async (event, authSession) => {
    if (event.sender !== mainWindow?.webContents || event.senderFrame !== event.sender.mainFrame || !serverUrl || new URL(event.senderFrame.url).origin !== new URL(serverUrl).origin) throw Error('Untrusted auth sender');
    const previousOwner = currentAuthSession?.user?.id;
    if (authSession?.access_token && authSession?.user?.id) {
      currentAuthSession = authSession;
    } else {
      currentAuthSession = null;

    }
    if (previousOwner !== currentAuthSession?.user?.id) await panelSessions.reset();
    await seedExtensionSession();
  });

  ipcMain.handle('desktop:open-neis', async (event, source) => {
    if (event.sender !== mainWindow?.webContents || event.senderFrame !== event.sender.mainFrame ||
        !serverUrl || new URL(event.senderFrame.url).origin !== new URL(serverUrl).origin) throw Error('Untrusted workspace');
    if (!source) return openNeisWindow();
    try {
      const owner = currentAuthSession?.user?.id;
      if (!owner || !['behavior', 'creative', 'subject'].includes(source.category)) throw Error('작업실 계정과 저장 영역을 확인해 주세요.');
      const selection = { neisUploadSource: 'web', neisUploadCategory: source.category };
      const key = 'neisUploadLastWorkLog:' + JSON.stringify([REMOTE_ORIGIN, owner, source.category]);
      if (source.logId) {
        if (!/^[a-f0-9-]{36}$/i.test(source.logId)) throw Error('저장본을 다시 선택해 주세요.');
        const { status, data } = await callLocalApi('/api/work-logs/' + source.logId);
        if (status !== 200 || data?.id !== source.logId || data.category !== source.category || data.archived_at ||
            currentAuthSession?.user?.id !== owner) throw Error('이 계정에서 사용할 수 있는 저장본을 다시 선택해 주세요.');
        selection[key] = data.project?.id
          ? { key: 'project:' + data.project.id, detailId: '', page: 0 }
          : { key: data.id, detailId: data.id, page: 0 };
      } else if (source.category === 'subject') {
        const remembered = (await extensionStorage.get(key))[key];
        if (remembered) selection[key] = { ...remembered, detailId: '' };
      }
      if (currentAuthSession?.user?.id !== owner) throw Error('계정이 변경되었습니다. 다시 시도해 주세요.');
      await extensionStorage.set(selection);
      const reload = Boolean(panelView && !panelView.webContents.isDestroyed());
      const result = openNeisWindow();
      if (reload) {
        navigationRevision++;
        for (const frame of eligibleFrames(neisView?.webContents)) frame.send('ext:clear-selection');
        panelView.webContents.reload();
      }
      panelOpen = true;
      layoutNeis();
      return result;
    } catch (error) { return { ok: false, error: error.message }; }
  });

  ipcMain.handle('desktop:open-external', async (_event, url) => {
    try {
      const parsed = new URL(String(url || ''));
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        await shell.openExternal(parsed.toString());
        return { ok: true };
      }
    } catch { /* Ignore invalid URL. */ }
    return { ok: false };
  });

  const isSplash = event => event.sender === mainWindow?.webContents &&
    event.senderFrame === event.sender.mainFrame && event.senderFrame.url === pathToFileURL(splashFile).href;
  ipcMain.handle('desktop:startup:get', event => {
    if (!isSplash(event)) throw Error('Untrusted startup sender');
    return startupState;
  });
  ipcMain.handle('desktop:startup:retry', event => {
    if (!isSplash(event) || startupState.phase !== 'error') return;
    void launchWorkspace(mainWindow);
  });
  ipcMain.handle('desktop:startup:log', async event => {
    if (!isSplash(event) || startupState.phase !== 'error' || !startupState.hasLog) return false;
    return !(await shell.openPath(path.join(app.getPath('userData'), 'startup.log')));
  });

  registerExtensionIpc();
}


async function seedExtensionSession() {
  await extensionStorage.set({ forteacherSession: currentAuthSession, forteacherAppOrigin: REMOTE_ORIGIN });
  return currentAuthSession;
}
function registerExtensionIpc() {
  extensionStorage = createStorage(path.join(app.getPath('userData'), 'neis-extension-storage.json'), changes => {
    if (panelView && !panelView.webContents.isDestroyed()) panelView.webContents.send('ext:storage-changed', changes);
  });
  const sessionStorage = createStorage();
  panelSessions = createPanelSession({
    storage: { local: extensionStorage, session: sessionStorage },
    getAccount: async () => {
      const saved = (await extensionStorage.get('forteacherSession')).forteacherSession;
      if (!saved?.user?.id || !currentAuthSession?.access_token || saved.user.id !== currentAuthSession.user.id) throw Error('포티처AI에 먼저 로그인하세요.');
      return { owner: currentAuthSession.user.id, token: currentAuthSession.access_token, origin: REMOTE_ORIGIN };
    },
    fetchLocalWorkLogApi: (account, reqPath, search) => callLocalApi(reqPath, search, { token: account.token }),
    toRecords: toNeisRecords
  });
  // Never reuse an auth session persisted by a previous process.
  void seedExtensionSession();
  ipcMain.on('ext:grid-ready', (event, ready) => {
    const tab = tabs.get(event.sender.id);
    const frame = event.senderFrame;
    if (!tab || !frame || !isAllowedNeisUrl(frame.url)) return;
    if (ready === true) tab.ready.add(frame);
    else tab.ready.delete(frame);
    if (tab === currentTab()) layoutNeis();
  });
  const isPanel = event => event.sender === panelView?.webContents && event.senderFrame === event.sender.mainFrame;
  function panelHandler(channel, handler) {
    ipcMain.handle(channel, (event, ...args) => {
      if (!isPanel(event)) throw Error('Untrusted extension sender');
      return handler(...args);
    });
  }
  panelHandler('ext:storage-get', keys => extensionStorage.get(keys));
  panelHandler('ext:storage-set', values => extensionStorage.set(values));
  panelHandler('ext:storage-remove', async keys => {
    await extensionStorage.remove(keys);
    if ([keys].flat().includes('forteacherSession')) await panelSessions.reset();
  });
  panelHandler('ext:initial-session', seedExtensionSession);
  panelHandler('ext:focus-main', focusMain);
  panelHandler('ext:local-api', request => callLocalApi(request.path, request.search || '', request));
  panelHandler('ext:tabs-query', query => {
    if (!eligibleFrames(neisView?.webContents).length) return [];
    const tab = { id: neisView.webContents.id, url: neisView.webContents.getURL(), active: true, windowId: neisWindow.id, revision: navigationRevision };
    if (query?.url) {
      const patterns = [query.url].flat();
      if (!patterns.some(pattern => new RegExp('^' + pattern.split('*').map(part => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$').test(tab.url))) return [];
    }
    return [tab];
  });
  panelHandler('ext:tabs-create', async ({ url }) => {
    const parsed = new URL(url);
    if (isAllowedNeisUrl(url)) await neisView.webContents.loadURL(url);
    else if ([REMOTE_ORIGIN, serverUrl && new URL(serverUrl).origin].includes(parsed.origin) && parsed.pathname === '/extension/bridge') {
      await seedExtensionSession(); focusMain();
    } else if (['https:', 'http:'].includes(parsed.protocol)) await shell.openExternal(url);
    else throw Error('Unsupported URL');
    return { id: neisView.webContents.id, url: neisView.webContents.getURL() };
  });
  panelHandler('ext:execute-script', async details => {
    const wc = neisView?.webContents;
    if (details.target?.revision !== undefined && details.target.revision !== navigationRevision) {
      throw Error('나이스 화면이 바뀌었습니다. 입력칸을 다시 선택해 주세요.');
    }
    if (!wc || details.target?.tabId !== wc.id || !isAllowedNeisUrl(wc.getURL()) || typeof details.func !== 'string') throw Error('Invalid NEIS script target');
    const frames = eligibleFrames(wc).filter(frame => details.target.allFrames || frame === wc.mainFrame);
    if (!frames.length) throw Error('나이스 업무 화면에서 입력칸을 열어 주세요.');
    const source = `(() => {
      window.chrome = window.chrome || {};
      window.chrome.runtime = window.chrome.runtime || {};
      window.chrome.runtime.sendMessage = message => window.__forTeacherElectronNeis.sendRuntimeMessage(message);
      return (${details.func})(...${JSON.stringify(details.args || [])});
    })()`;
    return (await Promise.all(frames.map(async frame => {
      try { return { frameId: frame === wc.mainFrame ? 0 : frame.routingId, result: await frame.executeJavaScript(source, true) }; }
      catch { return null; } // Detached/inaccessible frames must not prevent another frame from matching.
    }))).filter(Boolean);
  });
  ipcMain.handle('ext:runtime-message', async (event, message) => {
    try {
      const trusted = isPanel(event);
      const fromNeis = event.sender === neisView?.webContents && eligibleFrames(event.sender).includes(event.senderFrame);
      if (!trusted && !(fromNeis && message?.type === 'neis-panel-read')) throw Error('Untrusted runtime sender');
      if (!['neis-panel-open', 'neis-panel-read', 'neis-panel-reset'].includes(message?.type)) throw Error('Unsupported runtime message');
      if (message.type === 'neis-panel-open' && (message.tabId !== neisView?.webContents.id || !eligibleFrames(neisView?.webContents).length ||
          (message.revision !== undefined && message.revision !== navigationRevision))) throw Error('Invalid NEIS tab');
      return { ok: true, ...await panelSessions.handleMessage(message, { trusted, tab: { id: neisView?.webContents.id } }) };
    } catch (error) { return { ok: false, error: error.message }; }
  });
  ipcMain.handle('ext:navigate', (event, action, input) => {
    if (event.sender !== toolbarView?.webContents || event.senderFrame !== event.sender.mainFrame) throw Error('Untrusted toolbar sender');
    const wc = neisView.webContents;
    if (action === 'select') selectTab(tabs.get(input));
    else if (action === 'close') tabs.get(input)?.view.webContents.close({ waitForBeforeUnload: true });
    else if (action === 'toggle') {
      panelOpen = !panelOpen;
      layoutNeis();
    }
    else if (action === 'back' && wc.navigationHistory.canGoBack()) wc.navigationHistory.goBack();
    else if (action === 'forward' && wc.navigationHistory.canGoForward()) wc.navigationHistory.goForward();
    else if (action === 'reload') wc.reload();
    else if (action === 'navigate') {
      const url = browserAddress(input);
      if (!url) return { ok: false };
      void wc.loadURL(url).catch(() => {});
    }
    return { ok: true };
  });
}

async function createMainWindow() {
  const defaultUa = session.defaultSession.getUserAgent().replace(/\s*Electron\/[^\s]+/gi, '');
  session.defaultSession.setUserAgent(defaultUa);

  mainWindow = new BrowserWindow({
    width: 1360,
    height: 880,
    minWidth: 960,
    minHeight: 640,
    title: '포티처AI',
    icon: getAppIconPath(),
    backgroundColor: '#f8fafc',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    try {
      const parsed = new URL(url);
      if (serverUrl && parsed.origin === new URL(serverUrl).origin) {
        return { action: 'allow' };
      }
      if (parsed.hostname.endsWith('.supabase.co') || parsed.hostname === 'accounts.google.com') {
        return {
          action: 'allow',
          overrideBrowserWindowOptions: {
            width: 520,
            height: 680,
            autoHideMenuBar: true,
            icon: getAppIconPath()
          }
        };
      }
    } catch { /* Fall through to openExternal. */ }
    void shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  await mainWindow.loadFile(splashFile);
  await launchWorkspace(mainWindow);
}

async function launchWorkspace(win) {
  if (startupInFlight || !win || win.isDestroyed()) return;
  startupInFlight = true;
  serverUrl = '';
  setStartupState('preparing', { startedAt: Date.now() });
  try {
    serverUrl = await startLocalServer();
    if (win.isDestroyed()) return;
    const serverOrigin = new URL(serverUrl).origin;
    session.defaultSession.webRequest.onBeforeSendHeaders(
      { urls: [`${serverOrigin}/*`] },
      (details, callback) => {
        details.requestHeaders['X-ForTeacher-Desktop-Token'] = desktopToken;
        callback({ requestHeaders: details.requestHeaders });
      }
    );
    setStartupState('opening');
    await win.loadURL(`${serverUrl}/app`);
  } catch (error) {
    await killServerProcess();
    serverUrl = '';
    if (win.isDestroyed()) return;
    let hasLog = false;
    try {
      const userData = app.getPath('userData');
      fs.mkdirSync(userData, { recursive: true });
      fs.writeFileSync(path.join(userData, 'startup.log'),
        `${new Date().toISOString()}  포티처AI v${APP_VERSION}  ${process.platform}/${process.arch}\n${error.message}\n`);
      hasLog = true;
    } catch { /* Retry remains available if the file cannot be written. */ }

    if (win.webContents.getURL() !== pathToFileURL(splashFile).href) await win.loadFile(splashFile);
    setStartupState('error', { hasLog });
  } finally {
    startupInFlight = false;
  }
}

app.setAppUserModelId('kr.forteacher.desktop');

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    if (process.platform === 'win32' && app.isPackaged) {
      updater = createUpdater({ app, dialog, net, window: () => mainWindow, version: APP_VERSION });
      await updater.cleanInstalled();
    }
    buildAppMenu();
    registerIpc();
    const workspace = createMainWindow();
    if (updater) {
      // Update availability does not depend on the local workspace starting successfully.
      void updater.check();
      setInterval(() => void updater.check(), 12 * 60 * 60 * 1000).unref();
    }
    await workspace;
  });

  app.on('before-quit', () => {
    void killServerProcess();
  });

  app.on('window-all-closed', () => {
    void killServerProcess();
    app.quit();
  });
}
