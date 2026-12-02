import assert from 'node:assert/strict';
import http from 'node:http';
import { Readable } from 'node:stream';
import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { closeLocalDb, LocalDbError } from '../native/local-db.mjs';
import { resetMasterKeyCache } from '../native/crypto-key.mjs';
import { defaultConfig, getConfigDir, getConfigPath, normalizeConfig, readDesktopConfig, writeDesktopConfig } from './config.mjs';

// Only replace the bundled Next.js handlers: this suite exercises the real gateway,
// config and SQLite modules without importing Next's aliases or calling AI services.
const gatewayUrl = new URL('./desktop-server.mjs', import.meta.url).href;
const routeImports = new Set([
  '../../app/api/generate/route.ts', '../../app/api/generate/standard/route.ts',
  '../../app/api/polish/route.ts', '../../app/api/polish/subject-overlap/route.ts',
  '../../app/api/subject-plan/parse/route.ts'
]);
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (context.parentURL === gatewayUrl && routeImports.has(specifier)) {
      return { url: 'data:text/javascript,export async function POST() { throw new Error("Unexpected local AI invocation"); }', shortCircuit: true };
    }
    return nextResolve(specifier, context);
  }
});
let createDesktopGatewayServer;
try {
  ({ createDesktopGatewayServer } = await import('./desktop-server.mjs'));
} finally {
  hooks.deregister();
}

const TOKEN = 'test-desktop-token';
const USER_A = '11111111-1111-4111-8111-111111111111';
const USER_B = '22222222-2222-4222-8222-222222222222';
const providers = ['codex', 'agy', 'claude'];
const tempRoot = fileURLToPath(new URL('./.local/', import.meta.url));
let dir, servers, calls, remoteRequests, providerMock, oldEnv;
let memoryServers, originalFetch;
let reportedSocketRestriction = false;

// Sandboxed runners may forbid all listening sockets. Keep real HTTP as the
// default; in that case exercise the same Server request listeners in process.
async function dispatch(server, url, { method = 'GET', headers = {}, payload } = {}) {
  const target = new URL(url);
  const req = Readable.from(payload === undefined ? [] : [Buffer.from(payload)]);
  req.method = method;
  req.url = target.pathname + target.search;
  req.headers = { host: target.host, ...Object.fromEntries(Object.entries(headers).map(([key, value]) => [key.toLowerCase(), value])) };
  return new Promise((resolve, reject) => {
    const res = new EventEmitter();
    res.writeHead = (status, outHeaders) => {
      res.statusCode = status;
      res.headers = Object.fromEntries(Object.entries(outHeaders).map(([key, value]) => [key.toLowerCase(), value]));
    };
    res.end = chunk => {
      const text = chunk?.toString() || '';
      resolve({ status: res.statusCode, headers: res.headers, text, data: JSON.parse(text) });
      res.emit('close');
    };
    Promise.resolve(server.listeners('request')[0](req, res)).catch(reject);
  });
}

async function listen(server) {
  servers.push(server);
  try {
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });
    return `http://127.0.0.1:${server.address().port}`;
  } catch (error) {
    if (error.code !== 'EPERM') throw error;
    if (!reportedSocketRestriction) {
      console.warn('Socket listening denied (EPERM); testing HTTP handlers with in-process transport.');
      reportedSocketRestriction = true;
    }
    const origin = `http://127.0.0.1:${20000 + memoryServers.size}`;
    memoryServers.set(origin, server);
    server.close = callback => { memoryServers.set(origin, null); callback?.(); };
    globalThis.fetch = async (url, options = {}) => {
      const target = new URL(url);
      const upstream = memoryServers.get(target.origin);
      if (!upstream) throw new Error('Mock upstream unavailable');
      const result = await dispatch(upstream, target, {
        method: options.method,
        headers: Object.fromEntries(new Headers(options.headers)),
        payload: options.body
      });
      return new Response(result.text, { status: result.status, headers: result.headers });
    };
    return origin;
  }
}

async function gateway(options = {}) {
  return listen(createDesktopGatewayServer({
    desktopToken: TOKEN,
    providersOverride: providerMock,
    verifyTokenFn: async authorization => {
      calls.push(['verify', authorization]);
      if (!['Bearer user-a', 'Bearer user-b'].includes(authorization)) {
        throw new LocalDbError('Authentication required', 401, 'UNAUTHORIZED');
      }
      return { user: { id: authorization === 'Bearer user-a' ? USER_A : USER_B, email: 'teacher@example.test' }, token: authorization.slice(7) };
    },
    ...options
  }));
}

// http.request allows explicit Host and missing-token tests without fetch defaults.
async function request(origin, route, { method = 'GET', body, headers = {}, token = TOKEN } = {}) {
  const payload = body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body);
  if (memoryServers.has(origin)) {
    return dispatch(memoryServers.get(origin), new URL(route, origin), {
      method, payload,
      headers: { ...(token === null ? {} : { 'X-ForTeacher-Desktop-Token': token }), ...(payload === undefined ? {} : { 'Content-Type': 'application/json' }), ...headers }
    });
  }
  return new Promise((resolve, reject) => {
    const req = http.request(new URL(route, origin), {
      method,
      headers: {
        ...(token === null ? {} : { 'X-ForTeacher-Desktop-Token': token }),
        ...(payload === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...headers
      }
    }, res => {
      const chunks = [];
      res.on('data', chunk => chunks.push(chunk));
      res.on('error', reject);
      res.on('end', () => {
        try {
          const text = Buffer.concat(chunks).toString();
          resolve({ status: res.statusCode, headers: res.headers, text, data: JSON.parse(text) });
        } catch (error) { reject(error); }
      });
    });
    req.on('error', reject);
    req.setTimeout(5000, () => req.destroy(new Error('Test HTTP request timed out')));
    req.end(payload);
  });
}

async function remote() {
  return listen(http.createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    remoteRequests.push({ url: req.url, method: req.method, headers: req.headers, body: Buffer.concat(chunks).toString() });
    res.writeHead(req.url.includes('insufficient') ? 402 : 200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(req.url.includes('insufficient')
      ? { error: 'Not enough credits', code: 'CREDIT_INSUFFICIENT', balance: 0 }
      : { ok: true, source: 'mock-remote' }));
  }));
}

beforeEach(() => {
  mkdirSync(tempRoot, { recursive: true });
  dir = mkdtempSync(path.join(tempRoot, 'gateway-test-'));
  oldEnv = Object.fromEntries(['FORTEACHER_CONFIG_DIR', 'FORTEACHER_LOCAL_DB_DIR'].map(key => [key, process.env[key]]));
  process.env.FORTEACHER_CONFIG_DIR = path.join(dir, 'config');
  process.env.FORTEACHER_LOCAL_DB_DIR = path.join(dir, 'db');
  closeLocalDb();
  resetMasterKeyCache();
  servers = [];
  memoryServers = new Map();
  originalFetch = globalThis.fetch;
  calls = [];
  remoteRequests = [];
  providerMock = {
    isCliInstalled: provider => { calls.push(['installed', provider]); return provider !== 'agy'; },
    launchProviderLogin: async provider => { calls.push(['login', provider]); },
    checkAccountDetail: async (provider, signal) => {
      assert.ok(signal instanceof AbortSignal);
      assert.equal(signal.aborted, false);
      calls.push(['status', provider]);
      return { loggedIn: true, account: `${provider}@example.test` };
    },
    listModels: async provider => { calls.push(['models', provider]); return [{ id: `${provider}-model`, label: 'Test model', efforts: ['low', 'high'] }]; }
  };
});

afterEach(async () => {
  await Promise.all(servers.map(server => new Promise((resolve, reject) => {
    server.close(error => error ? reject(error) : resolve());
    server.closeAllConnections();
  })));
  globalThis.fetch = originalFetch;
  closeLocalDb();
  resetMasterKeyCache();
  for (const [key, value] of Object.entries(oldEnv)) {
    if (value === undefined) delete process.env[key]; else process.env[key] = value;
  }
  rmSync(dir, { recursive: true, force: true });
});

describe('desktop HTTP security guards', () => {
  it('allows token-free health checks but still enforces Host and Origin', async () => {
    const url = await gateway();
    const health = await request(url, '/__desktop/health', { token: null });
    assert.equal(health.status, 200);
    assert.equal(health.data.ok, true);
    assert.equal(health.data.mode, 'desktop');
    assert.equal(health.data.platform, process.platform);
    assert.equal(typeof health.data.version, 'string');
    for (const headers of [{ Host: 'evil.example:1234' }, { Origin: 'https://evil.example' }]) {
      const result = await request(url, '/__desktop/health', { headers, token: null });
      assert.equal(result.status, 403);
      assert.equal(result.data.code, 'FORBIDDEN');
    }
  });

  it('rejects bad hosts, cross-origin requests, and missing or wrong desktop tokens before dispatch', async () => {
    const url = await gateway();
    const host = new URL(url).host;
    for (const options of [
      { headers: { Host: 'evil.example:1234' } }, { headers: { Host: '127.0.0.1.evil:1234' } },
      { headers: { Host: 'localhost' } }, { headers: { Origin: 'null' } },
      { headers: { Origin: `https://${host}` } }, { headers: { Origin: 'http://localhost:1' } },
      { token: null }, { token: 'incorrect' }
    ]) {
      const result = await request(url, '/api/desktop/config', options);
      assert.equal(result.status, 403, JSON.stringify(options));
      assert.equal(result.data.code, 'FORBIDDEN');
    }
    assert.deepEqual(calls, []);
    for (const allowedHost of [host, `localhost:${new URL(url).port}`]) {
      assert.equal((await request(url, '/api/desktop/config', { headers: { Host: allowedHost, Origin: `http://${allowedHost}` } })).status, 200);
    }
  });
});

describe('desktop config persistence and validation', () => {
  it('defaults safely for missing/corrupt files and normalizes invalid models/providers', () => {
    assert.equal(getConfigDir(), process.env.FORTEACHER_CONFIG_DIR);
    assert.equal(getConfigPath(), path.join(getConfigDir(), 'desktop-config.json'));
    assert.deepEqual(readDesktopConfig(), defaultConfig());
    writeDesktopConfig({ provider: 'codex' });
    writeFileSync(getConfigPath(), '{broken');
    assert.deepEqual(readDesktopConfig(), defaultConfig());
    for (const value of [null, false, 'bad']) assert.deepEqual(normalizeConfig(value), defaultConfig());
    const result = normalizeConfig({ provider: 'unknown', models: { codex: ' valid-model_1.2 ', agy: '../bad', claude: 'x'.repeat(101) }, extra: true });
    assert.deepEqual(result, { ...defaultConfig(), models: { codex: 'valid-model_1.2', agy: '', claude: '' } });
  });

  it('persists per-provider model selection and preserves other models across patches and server instances', async () => {
    const url = await gateway();
    const initial = await request(url, '/api/desktop/config');
    assert.equal(initial.status, 200);
    assert.deepEqual(initial.data.config, defaultConfig());
    assert.deepEqual(initial.data.installedCli, { codex: true, agy: false, claude: true });
    for (const provider of providers) {
      const saved = await request(url, '/api/desktop/config', { method: 'POST', body: { provider, model: ` ${provider}-selected ` } });
      assert.equal(saved.status, 200);
      assert.equal(saved.data.config.provider, provider);
      assert.equal(saved.data.config.models[provider], `${provider}-selected`);
    }
    const expected = { ...defaultConfig(), provider: 'claude', models: { codex: 'codex-selected', agy: 'agy-selected', claude: 'claude-selected' }, neisUrl: 'https://neis.go.kr/' };
    assert.deepEqual(JSON.parse(readFileSync(getConfigPath(), 'utf8')), expected);
    assert.deepEqual((await request(await gateway(), '/api/desktop/config')).data.config, expected);
    const patched = writeDesktopConfig({ provider: 'web', model: 'ignored', models: { agy: 'agy-new' } });
    assert.deepEqual(patched.models, { ...expected.models, agy: 'agy-new' });
    assert.deepEqual(readdirSync(getConfigDir()), ['desktop-config.json']);
  });

  it('accepts NEIS hosts and rejects unrelated or deceptive domains by reverting to the safe default', async () => {
    const url = await gateway();
    for (const neisUrl of ['https://neis.go.kr/', 'https://sen.neis.go.kr/login', 'https://jne.eduptl.kr/portal']) {
      const result = await request(url, '/api/desktop/config', { method: 'POST', body: { neisUrl } });
      assert.equal(result.status, 200);
      assert.equal(result.data.config.neisUrl, neisUrl);
    }
    for (const neisUrl of ['https://example.com', 'https://evilneis.go.kr', 'https://neis.go.kr.evil.com', 'https://neis.go.kr@evil.com', 'http://sen.neis.go.kr', 'http://neis.go.kr', 'https://eduptl.kr.evil.com', 'not a URL']) {
      const result = await request(url, '/api/desktop/config', { method: 'POST', body: { neisUrl } });
      assert.equal(result.status, 200);
      assert.equal(result.data.config.neisUrl, defaultConfig().neisUrl, neisUrl);
      assert.equal(readDesktopConfig().neisUrl, new URL(defaultConfig().neisUrl).href);
    }
  });

  it('rejects malformed JSON without changing persisted config', async () => {
    const expected = writeDesktopConfig({ provider: 'agy' });
    const result = await request(await gateway(), '/api/desktop/config', { method: 'POST', body: '{' });
    assert.equal(result.status, 400);
    assert.equal(result.data.code, 'INVALID_JSON');
    assert.deepEqual(readDesktopConfig(), expected);
  });
});

describe('mocked AI account endpoints', () => {
  it('dispatches login, status and model listing for each local provider', async () => {
    const url = await gateway();
    for (const provider of providers) {
      const login = await request(url, '/api/desktop/ai/login', { method: 'POST', body: { provider } });
      assert.equal(login.status, 200);
      assert.deepEqual(login.data, { ok: true, provider });
      const status = await request(url, '/api/desktop/ai/status', { method: 'POST', body: { provider } });
      assert.equal(status.status, 200);
      assert.deepEqual(status.data, { ok: true, provider, loggedIn: true, account: `${provider}@example.test` });
      const models = await request(url, `/api/desktop/ai/models?provider=${provider}`);
      assert.equal(models.status, 200);
      assert.deepEqual(models.data.models, [`${provider}-model`]);
      assert.deepEqual(models.data.choices[1], { id: `${provider}-model`, label: 'Test model', efforts: ['low','high'] });
    }
    assert.deepEqual(calls, providers.flatMap(p => [['login', p], ['status', p], ['models', p]]));
  });

  it('saves an advertised model and effort together, rejects unavailable options and clears stale effort on legacy model change', async () => {
    const url = await gateway();
    const save = (model,effort) => request(url, '/api/desktop/config', {method:'POST',body:{modelSelection:{provider:'codex',model,effort}}});
    assert.equal((await save('codex-model','high')).status,200);
    assert.equal((await save('codex-model','ultra')).status,400);
    assert.equal((await save('unlisted-model','low')).status,400);
    assert.equal(readDesktopConfig().efforts.codex,'high');
    assert.equal(writeDesktopConfig({models:{codex:'legacy-new'}}).efforts.codex,'');
  });

  it('rejects missing, web, and unknown providers without invoking a provider', async () => {
    const url = await gateway();
    for (const provider of [undefined, 'web', 'unknown']) {
      for (const action of ['login', 'status']) {
        assert.equal((await request(url, `/api/desktop/ai/${action}`, { method: 'POST', body: { provider } })).status, 400);
      }
      assert.equal((await request(url, `/api/desktop/ai/models${provider ? `?provider=${provider}` : ''}`)).status, 400);
    }
    assert.deepEqual(calls, []);
  });

  it('returns provider failures and an explicit empty-model fallback', async () => {
    for (const name of ['launchProviderLogin', 'checkAccountDetail', 'listModels']) {
      providerMock[name] = async () => { throw new Error('mock provider unavailable'); };
    }
    const url = await gateway();
    for (const action of ['login', 'status']) {
      const result = await request(url, `/api/desktop/ai/${action}`, { method: 'POST', body: { provider: 'codex' } });
      assert.equal(result.status, 400);
      assert.equal(result.data.error, 'mock provider unavailable');
    }
    const result = await request(url, '/api/desktop/ai/models?provider=codex');
    assert.equal(result.status, 200);
    assert.deepEqual(result.data, { ok: false, provider: 'codex', models: [], error: 'mock provider unavailable' });
  });
});

const dbRoutes = [
  ['/api/work-logs', 'GET'], ['/api/desktop/local-postgrest', 'POST'],
  ['/api/desktop/db/stats', 'GET'], ['/api/desktop/db/export-backup', 'POST'],
  ['/api/desktop/db/import-backup', 'POST']
];
const auth = { Authorization: 'Bearer user-a' };

describe('fail-closed encrypted local database routes', () => {
  it('requires verified user authentication on every DB route without forwarding to remote or Next', async () => {
    const upstream = await remote();
    const url = await gateway({ remoteOrigin: upstream, nextOrigin: upstream });
    for (const [route, method] of dbRoutes) {
      for (const headers of [{}, { Authorization: 'Bearer invalid' }]) {
        const result = await request(url, route, { method, headers, ...(method === 'POST' ? { body: {} } : {}) });
        assert.equal(result.status, 401, route);
        assert.equal(result.data.code, 'UNAUTHORIZED');
      }
    }
    assert.equal(calls.filter(([name]) => name === 'verify').length, dbRoutes.length * 2);
    assert.deepEqual(remoteRequests, []);
  });

  it('fails closed on verifier outages and local storage failures', async () => {
    const upstream = await remote();
    const unavailable = await gateway({ remoteOrigin: upstream, nextOrigin: upstream, verifyTokenFn: async () => { throw new LocalDbError('Verifier offline', 503, 'AUTH_UNAVAILABLE'); } });
    for (const [route, method] of dbRoutes) {
      const result = await request(unavailable, route, { method, headers: auth, ...(method === 'POST' ? { body: {} } : {}) });
      assert.equal(result.status, 503, route);
      assert.equal(result.data.code, 'AUTH_UNAVAILABLE');
    }
    // A file at the DB directory path forces actual SQLite setup to fail.
    writeFileSync(process.env.FORTEACHER_LOCAL_DB_DIR, 'not a directory');
    const brokenDb = await gateway({ remoteOrigin: upstream, nextOrigin: upstream });
    for (const route of ['/api/work-logs', '/api/desktop/db/stats']) {
      const result = await request(brokenDb, route, { headers: auth });
      assert.equal(result.status, 400);
      assert.equal(typeof result.data.error, 'string');
    }
    assert.deepEqual(remoteRequests, []);
  });

  it('round-trips saved records, PostgREST drafts, stats and encrypted backups with user isolation', async () => {
    const upstream = await remote();
    const url = await gateway({ remoteOrigin: upstream, nextOrigin: upstream });
    const data = { studentCount: 1, charLimits: { behavior: 300, subject: 300, creative: 300, docs: 500 }, students: [{ id: 1, name: '비밀학생_123', aiResult: '비밀기록_456', selectedKeywords: [], customKeywords: [], participatedEvents: [], officerRole: '임원아님', officerPeriod: '', subjectData: { assessments: [], individualNote: '' }, isGenerating: false, isEditable: true, selected: false }] };
    const draft = { user_id: USER_A, category: 'behavior', scope_key: 'default', data, schema_version: 2 };
    assert.equal((await request(url, '/api/desktop/local-postgrest', { method: 'POST', headers: auth, body: { method: 'POST', path: '/rest/v1/work_logs', body: draft } })).status, 201);
    const id = randomUUID();
    const saved = await request(url, '/api/work-logs/current', { method: 'PUT', headers: auth, body: { id, category: 'behavior', title: 'Test class', source_scope_key: 'default', data, revision: null, expectedTarget: null } });
    assert.equal(saved.status, 200);
    assert.equal(saved.data.revision, 1);
    const listed = await request(url, '/api/work-logs?category=behavior&state=editable', { headers: auth });
    assert.equal(listed.status, 200);
    assert.equal(listed.data.total, 1);
    const detail = await request(url, `/api/work-logs/${id}`, { headers: auth });
    assert.equal(detail.status, 200);
    assert.deepEqual(detail.data.data, data);

    const drafts = await request(url, '/api/desktop/local-postgrest', { method: 'POST', headers: auth, body: { path: '/rest/v1/work_logs', search: '?category=eq.behavior' } });
    assert.equal(drafts.status, 200);
    assert.equal(drafts.data.length, 1);
    assert.deepEqual(drafts.data[0].data, data);
    const stats = await request(url, '/api/desktop/db/stats', { headers: auth });
    assert.equal(stats.status, 200);
    assert.equal(stats.data.savedCount, 1);
    assert.equal(stats.data.draftCount, 1);
    assert.equal(stats.data.email, 'teacher@example.test');
    assert.equal(stats.data.dbPath, path.join(process.env.FORTEACHER_LOCAL_DB_DIR, 'records.db'));
    assert.match(stats.data.encryptionMode, /AES-256-GCM/);
    const otherAuth = { Authorization: 'Bearer user-b' };
    assert.equal((await request(url, `/api/work-logs/${id}`, { headers: otherAuth })).status, 404);
    assert.equal((await request(url, '/api/work-logs', { headers: otherAuth })).data.total, 0);
    const passphrase = 'test-backup-password';
    const exported = await request(url, '/api/desktop/db/export-backup', { method: 'POST', headers: auth, body: { passphrase } });
    assert.equal(exported.status, 200);
    const { backup } = exported.data;
    assert.equal(backup.format, 'forteacher-local-backup-v1');
    for (const secret of ['비밀학생_123', '비밀기록_456']) assert.equal(JSON.stringify(backup).includes(secret), false);
    const wrong = await request(url, '/api/desktop/db/import-backup', { method: 'POST', headers: otherAuth, body: { backup, passphrase: 'wrong-password' } });
    assert.equal(wrong.status, 400);
    assert.equal((await request(url, '/api/desktop/db/stats', { headers: otherAuth })).data.savedCount, 0);
    const restored = await request(url, '/api/desktop/db/import-backup', { method: 'POST', headers: otherAuth, body: { backup, passphrase } });
    assert.equal(restored.status, 200);
    assert.equal(restored.data.importedSaved, 1);
    assert.equal(restored.data.importedDrafts, 1);
    assert.equal((await request(url, '/api/work-logs', { headers: otherAuth })).data.total, 1);
    closeLocalDb();
    const bytes = readFileSync(stats.data.dbPath);
    for (const secret of ['비밀학생_123', '비밀기록_456']) assert.equal(bytes.includes(Buffer.from(secret)), false);
    assert.deepEqual(remoteRequests, []);
  });
});

describe('web AI and credit proxies', () => {
  it('proxies every web AI route with exact body/query and only approved headers', async () => {
    const url = await gateway({ remoteOrigin: await remote() });
    writeDesktopConfig({ provider: 'web' });
    const routes = ['/api/generate', '/api/generate/standard', '/api/polish', '/api/polish/subject-overlap', '/api/subject-plan/parse'];
    const body = '{ "text": "수업 기록", "nested": [1, 2] }';
    for (const route of routes) {
      const result = await request(url, `${route}?mode=test`, { method: 'POST', body, headers: { ...auth, Accept: 'application/json', 'Idempotency-Key': 'job-123', Cookie: 'private=secret', 'X-Local-Provider': 'unknown', 'X-Local-Model': 'private-model' } });
      assert.equal(result.status, 200);
      assert.deepEqual(result.data, { ok: true, source: 'mock-remote' });
      assert.equal(result.headers['cache-control'], 'no-store');
      assert.match(result.headers['content-type'], /application\/json/);
      const received = remoteRequests.at(-1);
      assert.equal(received.url, `${route}?mode=test`);
      assert.equal(received.method, 'POST');
      assert.equal(received.body, body);
      for (const [key, value] of Object.entries({ authorization: 'Bearer user-a', accept: 'application/json', 'content-type': 'application/json', 'idempotency-key': 'job-123' })) assert.equal(received.headers[key], value);
      for (const key of ['x-forteacher-desktop-token', 'cookie', 'x-local-provider', 'x-local-model']) assert.equal(received.headers[key], undefined);
    }
    assert.equal(remoteRequests.length, routes.length);
    assert.deepEqual(calls, []);
  });

  it('preserves 402 CREDIT_INSUFFICIENT status and body', async () => {
    const url = await gateway({ remoteOrigin: await remote() });
    const result = await request(url, '/api/generate?insufficient=1', { method: 'POST', body: { text: 'test' } });
    assert.equal(result.status, 402);
    assert.deepEqual(result.data, { error: 'Not enough credits', code: 'CREDIT_INSUFFICIENT', balance: 0 });
  });

  it('proxies credit reads and writes even with a local provider selected', async () => {
    writeDesktopConfig({ provider: 'claude' });
    const url = await gateway({ remoteOrigin: await remote() });
    for (const [route, method, body] of [['/api/credits?view=balance', 'GET', undefined], ['/api/credits/purchase', 'POST', { amount: 10 }]]) {
      const result = await request(url, route, { method, body, headers: auth });
      assert.equal(result.status, 200);
      assert.equal(result.data.source, 'mock-remote');
      const received = remoteRequests.at(-1);
      assert.equal(received.url, route);
      assert.equal(received.method, method);
      assert.equal(received.body, body ? JSON.stringify(body) : '');
      assert.equal(received.headers.authorization, 'Bearer user-a');
    }
    assert.deepEqual(calls, []);
  });

  it('returns an explicit 502 when the remote server is unavailable', async () => {
    const upstream = await remote();
    await new Promise(resolve => servers.at(-1).close(resolve));
    servers.pop();
    const url = await gateway({ remoteOrigin: upstream });
    for (const [route, options] of [['/api/credits', {}], ['/api/generate', { method: 'POST', body: {} }]]) {
      const result = await request(url, route, options);
      assert.equal(result.status, 502);
      assert.equal(result.data.code, 'REMOTE_UPSTREAM_UNAVAILABLE');
    }
  });
});
