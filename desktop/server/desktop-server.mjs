import http from 'node:http';
import { withDefaultChoice, resolveSelection } from '../native/model-catalog.mjs';
import net from 'node:net';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { spawn } from 'node:child_process';
import {
  checkAccountDetail,
  isCliInstalled,
  launchProviderLogin,
  listModels
} from '../native/providers.mjs';
import {
  closeLocalDb,
  exportEncryptedBackup,
  getLocalDbStats,
  handleLocalApiRequest,
  handlePostgrestRequest,
  importCloudRecordsToLocal,
  importEncryptedBackup,
  LocalDbError,
  verifyUserToken
} from '../native/local-db.mjs';
import {
  LOCAL_PROVIDERS,
  readDesktopConfig,
  writeDesktopConfig
} from './config.mjs';
import { POST as generate } from '../../app/api/generate/route.ts';
import { POST as standard } from '../../app/api/generate/standard/route.ts';
import { POST as polish } from '../../app/api/polish/route.ts';
import { POST as overlap } from '../../app/api/polish/subject-overlap/route.ts';
import { POST as parse } from '../../app/api/subject-plan/parse/route.ts';

const aiRouteHandlers = new Map(Object.entries({
  '/api/generate': generate,
  '/api/generate/standard': standard,
  '/api/polish': polish,
  '/api/polish/subject-overlap': overlap,
  '/api/subject-plan/parse': parse
}));

const REMOTE_APP_ORIGIN = (process.env.FORTEACHER_REMOTE_ORIGIN || 'https://for-teacher-ai.vercel.app').replace(/\/+$/, '');
const DESKTOP_VERSION = process.env.FORTEACHER_DESKTOP_VERSION || '0.3.5';
const MAX_BODY_BYTES = 22 * 1024 * 1024;

function findFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close(() => resolve(port));
    });
  });
}

function readRawBody(req, maxBytes = MAX_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new LocalDbError('요청 데이터가 너무 큽니다.', 413, 'PAYLOAD_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function sendJson(res, status, data, extraHeaders = {}) {
  const payload = Buffer.from(JSON.stringify(data ?? {}), 'utf8');
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': String(payload.length),
    ...extraHeaders
  });
  res.end(payload);
}

function sendError(res, error) {
  if (error instanceof LocalDbError) {
    sendJson(res, error.status, { error: error.message, code: error.code });
    return;
  }
  sendJson(res, 400, {
    error: error instanceof Error ? error.message : '요청을 처리하지 못했습니다.'
  });
}

function isLocalWorkLogApi(pathname) {
  return pathname === '/api/work-logs'
    || pathname.startsWith('/api/work-logs/')
    || pathname === '/api/extension/work-logs';
}

function isRemoteProxyApi(pathname) {
  return pathname === '/api/credits'
    || pathname.startsWith('/api/credits/')
    || pathname === '/api/admin/credits'
    || pathname === '/api/contact';
}

function parseJsonBuffer(buf) {
  if (!buf || buf.length === 0) return null;
  try {
    return JSON.parse(buf.toString('utf8'));
  } catch {
    throw new LocalDbError('JSON 요청 형식이 올바르지 않습니다.', 400, 'INVALID_JSON');
  }
}

async function proxyToRemote(req, res, pathname, search, bodyBuf, remoteOrigin = REMOTE_APP_ORIGIN) {
  const targetUrl = `${remoteOrigin}${pathname}${search}`;
  const headers = new Headers();
  for (const name of ['authorization', 'content-type', 'accept', 'idempotency-key']) {
    const value = req.headers[name];
    if (typeof value === 'string' && value) headers.set(name, value);
  }
  const ac = new AbortController();
  const onClose = () => ac.abort();
  res.on('close', onClose);
  try {
    const response = await fetch(targetUrl, {
      method: req.method,
      headers,
      body: req.method === 'GET' || req.method === 'HEAD' || !bodyBuf?.length ? undefined : bodyBuf,
      signal: ac.signal
    });
    const arrayBuf = await response.arrayBuffer();
    const outBuf = Buffer.from(arrayBuf);
    const outHeaders = {
      'Content-Type': response.headers.get('content-type') || 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'Content-Length': String(outBuf.length)
    };
    res.writeHead(response.status, outHeaders);
    res.end(outBuf);
  } catch (error) {
    if (ac.signal.aborted) return;
    sendJson(res, 502, {
      error: '포티처AI 웹 서버에 연결하지 못했습니다. 인터넷 연결을 확인하거나 개인 AI 계정으로 전환해주세요.',
      code: 'REMOTE_UPSTREAM_UNAVAILABLE'
    });
  } finally {
    res.off('close', onClose);
  }
}

function proxyToNext(req, res, nextOrigin) {
  const upstream = new URL(req.url || '/', nextOrigin);
  const proxyReq = http.request(
    {
      hostname: upstream.hostname,
      port: upstream.port,
      path: upstream.pathname + upstream.search,
      method: req.method,
      headers: {
        ...req.headers,
        host: upstream.host
      }
    },
    (proxyRes) => {
      res.writeHead(proxyRes.statusCode || 502, proxyRes.headers);
      proxyRes.pipe(res);
    }
  );
  proxyReq.on('error', () => {
    if (!res.headersSent) {
      res.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('로컬 앱 화면 서버가 준비되지 않았습니다.');
    }
  });
  req.pipe(proxyReq);
}

async function waitForHttpReady(url, timeoutMs = 25000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url, { method: 'HEAD' });
      if (response.status < 500) return;
    } catch { /* Retry until ready. */ }
    await new Promise(resolve => setTimeout(resolve, 200));
  }
  throw new Error(`로컬 Next.js 서버가 ${timeoutMs}ms 안에 시작되지 않았습니다.`);
}

export function createDesktopGatewayServer({
  nextOrigin,
  desktopToken = '',
  remoteOrigin = REMOTE_APP_ORIGIN,
  verifyTokenFn = verifyUserToken,
  providersOverride = null
} = {}) {
  const providers = providersOverride || {
    checkAccountDetail,
    isCliInstalled,
    launchProviderLogin,
    listModels
  };

  function validateOriginAndToken(req, pathname) {
    const host = String(req.headers.host || '');
    if (!/^127\.0\.0\.1:\d+$/.test(host) && !/^localhost:\d+$/.test(host)) {
      return { ok: false, status: 403, error: '허용되지 않은 호스트 요청입니다.' };
    }
    const origin = req.headers.origin;
    if (origin && origin !== `http://${host}`) {
      return { ok: false, status: 403, error: '교차 출처 요청은 허용되지 않습니다.' };
    }
    if (desktopToken && pathname !== '/__desktop/health') {
      const tokenHeader = req.headers['x-forteacher-desktop-token'];
      if (tokenHeader !== desktopToken) {
        return { ok: false, status: 403, error: '데스크톱 앱 내부 인증 토큰이 유효하지 않습니다.' };
      }
    }
    return { ok: true };
  }

  return http.createServer(async (req, res) => {
    const parsedUrl = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`);
    const { pathname, search } = parsedUrl;

    const guard = validateOriginAndToken(req, pathname);
    if (!guard.ok) {
      sendJson(res, guard.status, { error: guard.error, code: 'FORBIDDEN' });
      return;
    }

    if (pathname === '/__desktop/health') {
      sendJson(res, 200, {
        ok: true,
        mode: 'desktop',
        version: DESKTOP_VERSION,
        platform: process.platform
      });
      return;
    }

    // 1. Desktop Native Settings & AI Account Management API
    if (pathname.startsWith('/api/desktop/')) {
      try {
        if (pathname === '/api/desktop/config' && req.method === 'GET') {
          const config = readDesktopConfig();
          sendJson(res, 200, {
            ok: true,
            config,
            version: DESKTOP_VERSION,
            installedCli: {
              codex: providers.isCliInstalled('codex'),
              agy: providers.isCliInstalled('agy'),
              claude: providers.isCliInstalled('claude')
            }
          });
          return;
        }

        if (pathname === '/api/desktop/config' && req.method === 'POST') {
          const body = parseJsonBuffer(await readRawBody(req, 64 * 1024));
          let patch = body;
          if (body?.modelSelection) {
            const {provider, model, effort} = body.modelSelection;
            if (!LOCAL_PROVIDERS.includes(provider)) { sendJson(res, 400, {error:'계정을 선택하세요.'}); return; }
            const choices = withDefaultChoice(await providers.listModels(provider));
            if (!resolveSelection(choices, model, effort)) {
              sendJson(res, 400, {error:'이 계정에서 지원하는 모델과 추론 강도를 다시 선택하세요.'}); return;
            }
            patch = { models: { [provider]: model }, efforts: { [provider]: effort } };
          } else if (body?.efforts) {
            sendJson(res, 400, {error:'모델 선택에서 추론 강도를 변경하세요.'}); return;
          }
          const config = writeDesktopConfig(patch);
          sendJson(res, 200, { ok: true, config });
          return;
        }

        if (pathname === '/api/desktop/ai/login' && req.method === 'POST') {
          const body = parseJsonBuffer(await readRawBody(req, 16 * 1024));
          const provider = body?.provider;
          if (!LOCAL_PROVIDERS.includes(provider)) {
            sendJson(res, 400, { error: '로그인할 AI 계정을 선택해주세요.' });
            return;
          }
          await providers.launchProviderLogin(provider);
          sendJson(res, 200, { ok: true, provider });
          return;
        }

        if (pathname === '/api/desktop/ai/status' && req.method === 'POST') {
          const body = parseJsonBuffer(await readRawBody(req, 16 * 1024));
          const provider = body?.provider;
          if (!LOCAL_PROVIDERS.includes(provider)) {
            sendJson(res, 400, { error: '확인할 AI 계정을 선택해주세요.' });
            return;
          }
          const ac = new AbortController();
          res.on('close', () => ac.abort());
          const detail = await providers.checkAccountDetail(provider, ac.signal);
          sendJson(res, 200, { ok: true, provider, ...detail });
          return;
        }

        if (pathname === '/api/desktop/ai/models' && req.method === 'GET') {
          const provider = parsedUrl.searchParams.get('provider') || '';
          if (!LOCAL_PROVIDERS.includes(provider)) {
            sendJson(res, 400, { error: '지원하지 않는 AI 계정입니다.' });
            return;
          }
          try {
            const choices = withDefaultChoice(await providers.listModels(provider));
            const models = choices.flatMap(choice => choice.variants ? Object.values(choice.variants) : [choice.id]).filter(Boolean);
            sendJson(res, 200, { ok: true, provider, models, choices });
          } catch (error) {
            sendJson(res, 200, {
              ok: false,
              provider,
              models: [],
              error: error instanceof Error ? error.message : '모델 목록을 불러오지 못했습니다.'
            });
          }
          return;
        }

        // Local Encrypted SQLite DB management endpoints (require Supabase user token)
        if (pathname === '/api/desktop/local-postgrest' && req.method === 'POST') {
          const { user } = await verifyTokenFn(req.headers.authorization);
          const body = parseJsonBuffer(await readRawBody(req));
          const result = handlePostgrestRequest(user.id, {
            method: body?.method || 'GET',
            path: body?.path || '',
            search: body?.search || '',
            accept: body?.accept || '',
            body: body?.body ?? null
          });
          sendJson(res, result.status ?? 200, result.data ?? {});
          return;
        }

        if (pathname === '/api/desktop/db/stats' && req.method === 'GET') {
          const { user } = await verifyTokenFn(req.headers.authorization);
          const stats = getLocalDbStats(user.id);
          sendJson(res, 200, { ok: true, email: user.email || '', ...stats });
          return;
        }

        if (pathname === '/api/desktop/db/import-cloud' && req.method === 'POST') {
          const { user, token } = await verifyTokenFn(req.headers.authorization);
          const summary = await importCloudRecordsToLocal(user.id, token);
          sendJson(res, 200, { ok: true, ...summary });
          return;
        }

        if (pathname === '/api/desktop/db/export-backup' && req.method === 'POST') {
          const { user } = await verifyTokenFn(req.headers.authorization);
          const body = parseJsonBuffer(await readRawBody(req, 64 * 1024));
          const backup = exportEncryptedBackup(user.id, body?.passphrase);
          sendJson(res, 200, { ok: true, backup });
          return;
        }

        if (pathname === '/api/desktop/db/import-backup' && req.method === 'POST') {
          const { user } = await verifyTokenFn(req.headers.authorization);
          const body = parseJsonBuffer(await readRawBody(req));
          const summary = importEncryptedBackup(user.id, body?.backup, body?.passphrase);
          sendJson(res, 200, { ok: true, ...summary });
          return;
        }

        sendJson(res, 404, { error: '알 수 없는 데스크톱 API 요청입니다.' });
      } catch (error) {
        sendError(res, error);
      }
      return;
    }

    // 2. Student Records REST API -> Always local encrypted SQLite DB (Fail-Closed!)
    if (isLocalWorkLogApi(pathname)) {
      try {
        const { user } = await verifyTokenFn(req.headers.authorization);
        const body = req.method === 'GET' || req.method === 'HEAD'
          ? null
          : parseJsonBuffer(await readRawBody(req));
        const result = handleLocalApiRequest(user.id, {
          method: req.method,
          path: pathname,
          search,
          body
        });
        sendJson(res, result.status ?? 200, result.data ?? {});
      } catch (error) {
        sendError(res, error);
      }
      return;
    }

    // 3. AI Generation Routes -> Local CLI provider (user's own subscription) OR Remote Web Credits API
    if (req.method === 'POST' && aiRouteHandlers.has(pathname)) {
      let bodyBuf;
      try {
        bodyBuf = await readRawBody(req);
      } catch (error) {
        sendError(res, error);
        return;
      }

      const config = readDesktopConfig();
      const requestedProvider = typeof req.headers['x-local-provider'] === 'string' && LOCAL_PROVIDERS.includes(req.headers['x-local-provider'])
        ? req.headers['x-local-provider']
        : config.provider;
      const requestedModel = typeof req.headers['x-local-model'] === 'string'
        ? req.headers['x-local-model']
        : (LOCAL_PROVIDERS.includes(requestedProvider) ? config.models[requestedProvider] || '' : '');

      if (!LOCAL_PROVIDERS.includes(requestedProvider)) {
        // Use 포티처AI free/paid credits via remote API
        await proxyToRemote(req, res, pathname, search, bodyBuf, remoteOrigin);
        return;
      }

      // Run bundled local AI route handler with the user's personal AI CLI account & selected model
      const routeHandler = aiRouteHandlers.get(pathname);
      const ac = new AbortController();
      res.on('close', () => ac.abort());
      try {
        const headers = new Headers();
        if (typeof req.headers['content-type'] === 'string') headers.set('content-type', req.headers['content-type']);
        if (typeof req.headers.authorization === 'string') headers.set('authorization', req.headers.authorization);
        headers.set('x-local-provider', requestedProvider);
        headers.set('x-local-model', requestedModel);
        if (requestedModel === config.models[requestedProvider]) headers.set('x-local-effort', config.efforts[requestedProvider] || '');

        const webReq = new Request(`http://127.0.0.1${pathname}${search}`, {
          method: 'POST',
          headers,
          body: bodyBuf,
          signal: ac.signal
        });
        const response = await routeHandler(webReq);
        const outBuf = Buffer.from(await response.arrayBuffer());
        res.writeHead(response.status, {
          'Content-Type': response.headers.get('content-type') || 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
          'Content-Length': String(outBuf.length)
        });
        res.end(outBuf);
      } catch (error) {
        if (ac.signal.aborted) return;
        sendError(res, error);
      }
      return;
    }

    // 4. Credits & Contact API -> Remote 포티처AI API
    if (isRemoteProxyApi(pathname)) {
      let bodyBuf = Buffer.alloc(0);
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        try {
          bodyBuf = await readRawBody(req);
        } catch (error) {
          sendError(res, error);
          return;
        }
      }
      await proxyToRemote(req, res, pathname, search, bodyBuf, remoteOrigin);
      return;
    }

    // 5. All App Pages & Static Assets -> Bundled Local Next.js Standalone Server
    if (!nextOrigin) {
      sendJson(res, 503, { error: '로컬 앱 UI 서버가 연결되지 않았습니다.' });
      return;
    }
    proxyToNext(req, res, nextOrigin);
  });
}

async function main() {
  const installDir = path.resolve(process.env.FORTEACHER_INSTALL_DIR || process.cwd());
  process.env.FORTEACHER_INSTALL_DIR = installDir;
  let nextOrigin = process.env.FORTEACHER_NEXT_ORIGIN || '';
  let nextChild = null;

  const cleanup = () => {
    closeLocalDb();
    if (nextChild && !nextChild.killed) {
      try { nextChild.kill('SIGTERM'); } catch { /* Ignore. */ }
    }
  };
  process.on('exit', cleanup);
  process.on('SIGTERM', () => { cleanup(); process.exit(0); });
  process.on('SIGINT', () => { cleanup(); process.exit(0); });

  if (!nextOrigin) {
    const nextServerPath = path.join(installDir, 'app', 'server.js');
    if (!existsSync(nextServerPath)) {
      throw new Error(`내장 웹앱 서버를 찾을 수 없습니다: ${nextServerPath}`);
    }
    const nextPort = await findFreePort();
    nextOrigin = `http://127.0.0.1:${nextPort}`;
    nextChild = spawn(process.execPath, ['--no-warnings', nextServerPath], {
      cwd: path.join(installDir, 'app'),
      env: {
        ...process.env,
        NODE_ENV: 'production',
        HOSTNAME: '127.0.0.1',
        PORT: String(nextPort),
        NEXT_TELEMETRY_DISABLED: '1'
      },
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true
    });
    nextChild.stderr?.on('data', (chunk) => {
      process.stderr.write(`[next] ${chunk}`);
    });
    nextChild.on('exit', (code) => {
      if (code && code !== 0) {
        process.stderr.write(`[next] exited unexpectedly with code ${code}\n`);
      }
    });
    await waitForHttpReady(`${nextOrigin}/login`, 30000);
  }

  const desiredPort = Number(process.env.FORTEACHER_PORT || 0);
  const desktopToken = process.env.FORTEACHER_DESKTOP_TOKEN || '';
  const server = createDesktopGatewayServer({ nextOrigin, desktopToken });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(desiredPort, '127.0.0.1', resolve);
  });
  const addr = server.address();
  const actualPort = typeof addr === 'object' && addr ? addr.port : desiredPort;
  process.stdout.write(JSON.stringify({
    event: 'ready',
    port: actualPort,
    url: `http://127.0.0.1:${actualPort}`
  }) + '\n');
}

const isEntrypoint = process.argv[1] && (
  process.argv[1].endsWith('desktop-server.mjs')
  || process.argv[1].endsWith('desktop-server.cjs')
);
if (isEntrypoint) {
  main().catch((error) => {
    process.stderr.write((error instanceof Error ? error.stack || error.message : String(error)) + '\n');
    process.exit(1);
  });
}
