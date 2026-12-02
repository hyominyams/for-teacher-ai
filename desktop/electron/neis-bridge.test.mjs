import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const createStorage = require('./neis-storage.cjs');
const createPanelSession = require('./neis-panel-session.cjs');
const read = name => fs.readFileSync(new URL(name, import.meta.url), 'utf8');
const origin = 'https://for-teacher-ai.vercel.app';

function shim() {
  let changed, release;
  const requests = [], scripts = [], remote = [];
  const storage = createStorage(undefined, changes => changed?.(changes, 'local'));
  const initial = new Promise(resolve => { release = async () => {
    await storage.set({ forteacherSession: { user: { id: 'owner' }, access_token: 'token' }, forteacherAppOrigin: origin }); resolve();
  }; });
  const context = vm.createContext({ URL, Request, Response, DOMException, location: { href: 'file:///app/extension/popup.html' },
    fetch: async (...args) => { remote.push(args); return Response.json({ remote: true }); },
    FORTEACHER_EXTENSION_CONFIG: { appOrigin: origin },
    __ftExtensionBridge: {
      getInitialSession: () => initial, storageGet: storage.get, storageSet: storage.set, storageRemove: storage.remove,
      onStorageChanged: fn => { changed = fn; },
      sendRuntimeMessage: async message => ({ ok: true, ...message }),
      tabsQuery: async () => [{ id: 3, url: 'https://school.neis.go.kr' }], tabsCreate: async options => options,
      executeScript: async details => { scripts.push(details); return [{ frameId: 0, result: 42 }]; },
      localApiFetch: async request => { requests.push(request); return { status: 200, data: { logs: [], revision: 7 } }; }
    }
  });
  context.window = context;
  vm.runInContext(read('neis-extension-bridge.js'), context);
  return { context, release, requests, scripts, remote };
}

test('chrome shim waits for synced auth, supports defaults, events/removal, callbacks and serialized functions', async () => {
  const { context: c, release, scripts } = shim();
  let settled = false;
  const pending = c.chrome.storage.local.get(null).then(value => { settled = true; return value; });
  await Promise.resolve(); assert.equal(settled, false);
  await release(); assert.equal((await pending).forteacherSession.user.id, 'owner');
  const events = []; const listener = (changes, area) => events.push({ changes, area });
  c.chrome.storage.onChanged.addListener(listener);
  await c.chrome.storage.local.set({ delayMs: 450, records: [{ text: '학생 기록' }] });
  assert.equal(events[0].area, 'local');
  assert.equal(events[0].changes.delayMs.newValue, 450);
  c.chrome.storage.onChanged.removeListener(listener);
  await c.chrome.storage.local.remove('delayMs'); assert.equal(events.length, 1);
  assert.equal((await c.chrome.storage.local.get({ delayMs: 300 })).delayMs, 300);
  await new Promise(resolve => c.chrome.storage.local.get('records', value => { assert.equal(value.records[0].text, '학생 기록'); resolve(); }));
  const results = await c.chrome.scripting.executeScript({ target: { tabId: 3, allFrames: true }, func: function run(x) { return x; }, args: [42] });
  assert.match(scripts[0].func, /function run/); assert.equal(scripts[0].target.allFrames, true); assert.equal(results[0].result, 42);
  assert.equal(c.chrome.runtime.getURL('icons/icon16.png'), 'file:///app/extension/icons/icon16.png');
  assert.equal((await c.chrome.tabs.query({ active: true }))[0].id, 3);
  assert.equal((await c.chrome.tabs.create({ url: origin })).url, origin);
  assert.equal((await c.chrome.runtime.sendMessage({ type: 'neis-panel-reset' })).ok, true);
});

test('fetch intercepts work-log routes with query/body and preserves other requests', async () => {
  const { context: c, release, requests, remote } = shim(); await release();
  const response = await c.fetch(`${origin}/api/work-logs?category=subject&page=2`);
  assert.equal((await response.json()).revision, 7);
  assert.equal(requests[0].search, '?category=subject&page=2');
  await c.fetch(new Request(`${origin}/api/work-logs/id`, { method: 'PATCH', body: '{"revision":7}' }));
  assert.equal(requests[1].body, '{"revision":7}'); assert.equal(requests[1].method, 'PATCH');
  await c.fetch(`${origin}/api/extension/work-logs`);
  await c.fetch(`${origin}/api/work-logs-other`);
  await c.fetch('https://example.com/api/work-logs');
  assert.equal(requests.length, 3); assert.equal(remote.length, 2);
});

const logId = '11111111-1111-4111-8111-111111111111';
const otherId = '22222222-2222-4222-8222-222222222222';
const projectId = '33333333-3333-4333-8333-333333333333';
function panel() {
  const local = createStorage(), session = createStorage();
  let account = { owner: 'owner', token: 'token', origin };
  let log = { id: logId, category: 'subject', project: { id: projectId }, revision: 1, data: { students: [{ id: 2, aiResult: '기록' }] } };
  let status = 200, duringRead = async () => {};
  const recordContext = vm.createContext({});
  vm.runInContext(read('../../extension/work-log-records.js'), recordContext);
  const service = createPanelSession({ storage: { local, session }, getAccount: async () => account,
    fetchLocalWorkLogApi: async () => { await duringRead(); return { status, data: log }; },
    toRecords: recordContext.ForTeacherWorkLogs.toRecords
  });
  const sender = { trusted: true, tab: { id: 9 } };
  const open = (extra = {}) => service.handleMessage({ type: 'neis-panel-open', tabId: 9, logId, category: 'subject', projectId, subjectIds: [logId, otherId], owner: 'owner', page: 2, ...extra }, sender);
  const readRecords = (id, extra = {}) => service.handleMessage({ type: 'neis-panel-read', id, logId, ...extra }, { tab: { id: 9 } });
  return { service, local, session, open, readRecords, setLog: value => { log = { ...log, ...value }; },
    setOwner: owner => { account = { ...account, owner }; }, setStatus: value => { status = value; }, duringRead: fn => { duringRead = fn; } };
}

test('panel keeps latest revision, subject switching and remembered page/detail', async () => {
  const p = panel(); const { id } = await p.open();
  assert.equal((await p.readRecords(id)).revision, 1);
  p.setLog({ id: otherId, revision: 8 });
  const result = await p.readRecords(id, { logId: otherId, remember: true });
  assert.equal(result.revision, 8); assert.equal(result.records[0].text, '기록');
  const selection = Object.values(await p.local.get(null))[0];
  assert.equal(selection.detailId, otherId); assert.equal(selection.page, 2); assert.equal(selection.key, `project:${projectId}`);
});

test('panel rejects invalid ownership, IDs, categories and unauthorized subjects', async () => {
  const p = panel();
  await assert.rejects(p.open({ owner: 'someone' }));
  await assert.rejects(p.open({ category: 'invalid' }));
  await assert.rejects(p.open({ subjectIds: [otherId] }));
  await assert.rejects(p.open({ logId: 'invalid' }));
  const { id } = await p.open();
  await assert.rejects(p.readRecords(id, { logId: projectId }));
  p.setOwner('someone'); await assert.rejects(p.readRecords(id));
});

test('panel rejects archived, deleted, moved, reclassified and mismatched logs', async () => {
  for (const changes of [{ archived_at: 'now' }, { project: null }, { category: 'behavior' }, { id: otherId }, { data: {} }]) {
    const p = panel(); const { id } = await p.open(); p.setLog(changes); await assert.rejects(p.readRecords(id));
  }
  for (const status of [401, 404, 500]) {
    const p = panel(); const { id } = await p.open(); p.setStatus(status); await assert.rejects(p.readRecords(id));
  }
});

test('panel rechecks expiry, reset and account/session replacement after asynchronous DB reads', async () => {
  for (const action of ['owner', 'reset', 'replace', 'expire']) {
    const p = panel(); const { id } = await p.open();
    p.duringRead(async () => {
      if (action === 'owner') p.setOwner('other');
      if (action === 'reset') await p.service.reset();
      if (action === 'replace') await p.open();
      if (action === 'expire') {
        const values = await p.session.get(null); values['neisPanel:9'].expiresAt = 0; await p.session.set(values);
      }
    });
    await assert.rejects(p.readRecords(id, { remember: true }));
    assert.deepEqual(await p.local.get(null), {});
  }
});

test('storage persists imported buckets and removes keys atomically', async () => {
  const tempRoot = path.resolve('desktop/electron/.local');
  fs.mkdirSync(tempRoot, { recursive: true });
  const dir = fs.mkdtempSync(path.join(tempRoot, 'storage-test-'));
  try {
    const filename = path.join(dir, 'storage.json');
    const store = createStorage(filename); await store.set({ bucket: { subject: [{ text: '수학' }] }, delay: 500 });
    await store.remove('delay');
    assert.deepEqual(await createStorage(filename).get(null), { bucket: { subject: [{ text: '수학' }] } });
    assert.equal(fs.existsSync(filename + '.tmp'), false);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); if (!fs.readdirSync(tempRoot).length) fs.rmdirSync(tempRoot); }
});

test('main IPC executes in every NEIS frame and rejects other renderers/targets', async () => {
  const handlers = new Map();
  const electron = {
    app: { setAppUserModelId() {}, requestSingleInstanceLock: () => false, quit() {}, getPath: () => '/unused' },
    ipcMain: { on() {}, handle: (name, handler) => handlers.set(name, handler) }
  };
  const messages = [];
  const frames = [0, 1, 2].map(routingId => {
    const ctx = vm.createContext({ __forTeacherElectronNeis: { sendRuntimeMessage: async message => { messages.push(message); return { ok: true }; } } }); ctx.window = ctx;
    return { routingId, url: 'https://school.neis.go.kr/page', executeJavaScript: source => routingId === 1 ? Promise.reject(Error('detached')) : vm.runInContext(source, ctx) };
  });
  frames[0].framesInSubtree = frames;
  const wc = { id: 9, isDestroyed: () => false, mainFrame: frames[0], getURL: () => 'https://school.neis.go.kr/page' };
  const panelWc = { mainFrame: {}, isDestroyed: () => false, send() {} };
  const context = vm.createContext({
    require: name => name === 'electron' ? electron : name === './neis-storage.cjs' ? () => createStorage() : require(name),
    __dirname: path.dirname(new URL(import.meta.url).pathname), process, URL, fetch, structuredClone,
    wc, panelWc
  });
  vm.runInContext(read('main.cjs') + '\nneisWindow = { id: 1 }; neisView = { webContents: wc }; panelView = { webContents: panelWc }; tabs.set(wc.id, { view: neisView, ready: new Set(wc.mainFrame.framesInSubtree) }); registerExtensionIpc();', context);
  const event = { sender: panelWc, senderFrame: panelWc.mainFrame };
  const execute = handlers.get('ext:execute-script');
  const result = await execute(event, { target: { tabId: 9, allFrames: true }, func: 'async function(action, payload) { return { action, payload, read: await chrome.runtime.sendMessage({type:"neis-panel-read"}) }; }', args: ['showOverlay', { delayMs: 500 }] });
  assert.equal(result.length, 2); assert.equal(messages.length, 2);
  assert.equal(result[0].result.payload.delayMs, 500); assert.equal(result[1].frameId, 2);
  assert.equal(result[1].result.read.ok, true);
  assert.throws(() => execute({ sender: {} }, {}), /Untrusted/);
  await assert.rejects(execute(event, { target: { tabId: 10 }, func: '() => 1' }), /target/);
  const runtime = handlers.get('ext:runtime-message');
  assert.equal((await runtime({ sender: wc }, { type: 'neis-panel-reset' })).ok, false);
  assert.equal((await runtime(event, { type: 'neis-panel-reset' })).ok, true);
  assert.equal((await handlers.get('ext:tabs-query')(event, { url: `${origin}/extension/bridge*` })).length, 0);
  assert.equal((await handlers.get('ext:tabs-query')(event, { active: true }))[0].id, 9);
});

test('build staging copies the entire extension byte-for-byte except the one HTML bridge insertion', async () => {
  const tempRoot = path.resolve('desktop/electron/.local'); fs.mkdirSync(tempRoot, { recursive: true });
  const dir = fs.mkdtempSync(path.join(tempRoot, 'stage-test-'));
  try {
    const buildSource = read('../build.mjs');
    const staging = buildSource.slice(buildSource.indexOf('// 1. Copy'), buildSource.indexOf('// 2. Build'));
    // Stage outside the source being recursively copied.
    const electronAppDir = path.join(dir, 'app');
    const promises = await import('node:fs/promises');
    const context = vm.createContext({ ...promises, path, electronAppDir });
    // Electron copy is already exercised by packaging; avoid recursing into this test's temporary directory.
    await vm.runInContext('(async () => {' + staging.replace("await cp('desktop/electron', electronAppDir, { recursive: true });", "await mkdir(electronAppDir, { recursive: true });") + '})()', context);
    function compare(relative = '') {
      for (const entry of fs.readdirSync(path.join('extension', relative), { withFileTypes: true })) {
        const name = path.join(relative, entry.name);
        if (entry.isDirectory()) { compare(name); continue; }
        const source = fs.readFileSync(path.join('extension', name));
        const staged = fs.readFileSync(path.join(electronAppDir, 'extension', name));
        if (name === 'popup.html') {
          assert.equal(staged.toString(), source.toString().replace('<script src="config.js"></script>', '<script src="../neis-extension-bridge.js"></script>\n    <script src="config.js"></script>'));
        } else assert.deepEqual(staged, source, name);
      }
    }
    compare();
  } finally { fs.rmSync(dir, { recursive: true, force: true }); if (!fs.readdirSync(tempRoot).length) fs.rmdirSync(tempRoot); }
});

test('workspace paste opens the saved project without preselecting a subject and scopes the handoff to its owner', async () => {
  const handlers = new Map();
  const electron = {
    app: { setAppUserModelId() {}, requestSingleInstanceLock: () => false, quit() {}, getPath: () => '/unused' },
    ipcMain: { handle: (name, fn) => handlers.set(name, fn), on() {} }
  };
  const sender = { mainFrame: { url: 'http://127.0.0.1:3999/app/workspace/subject' } };
  const log = { id: '00000000-0000-4000-8000-000000000001', category: 'subject', project: { id: 'project-one' } };
  const store = createStorage();
  const ctx = vm.createContext({
    require: name => name === 'electron' ? electron : name === './neis-storage.cjs' ? () => store : require(name),
    __dirname: path.dirname(new URL(import.meta.url).pathname), process, URL, log, sender
  });
  vm.runInContext(read('main.cjs') + `
    mainWindow = { webContents: sender }; serverUrl = 'http://127.0.0.1:3999';
    currentAuthSession = {user:{id:'teacher'}, access_token:'test'};
    callLocalApi = async () => ({status:200,data:log});
    openNeisWindow = () => ({ok:true});
    registerIpc();`, ctx);
  const open = handlers.get('desktop:open-neis');
  const event = { sender, senderFrame: sender.mainFrame };
  const key = 'neisUploadLastWorkLog:' + JSON.stringify([origin, 'teacher', 'subject']);
  assert.equal((await open(event, undefined, { category: 'subject', logId: log.id })).ok, true);
  const stored = (await store.get(key))[key];
  assert.equal(stored.key, 'project:project-one');
  assert.equal(stored.detailId, '');
  assert.equal((await store.get('neisUploadCategory')).neisUploadCategory, 'subject');
  log.archived_at = '2026-01-01';
  assert.equal((await open(event, undefined, { category: 'subject', logId: log.id })).ok, false);
  await assert.rejects(open({ sender: {}, senderFrame: {} }, undefined, { category: 'subject' }), /Untrusted/);
});
