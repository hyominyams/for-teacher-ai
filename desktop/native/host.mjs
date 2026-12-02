import { checkAccount, listModels } from './providers.mjs';
import {
  assertEditableLocalWorkLog,
  closeLocalDb,
  exportEncryptedBackup,
  getLocalDbStats,
  handleLocalApiRequest,
  handlePostgrestRequest,
  importCloudRecordsToLocal,
  importEncryptedBackup,
  LocalDbError,
  verifyUserToken
} from './local-db.mjs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { POST as generate } from '../../app/api/generate/route.ts';
import { POST as standard } from '../../app/api/generate/standard/route.ts';
import { POST as polish } from '../../app/api/polish/route.ts';
import { POST as overlap } from '../../app/api/polish/subject-overlap/route.ts';
import { POST as parse } from '../../app/api/subject-plan/parse/route.ts';

const aiRoutes = new Map(Object.entries({
  '/api/generate': generate,
  '/api/generate/standard': standard,
  '/api/polish': polish,
  '/api/polish/subject-overlap': overlap,
  '/api/subject-plan/parse': parse
}));

const controller = new AbortController();
const MAX_FRAME_BYTES = 700 * 1024;
let writeChain = Promise.resolve();

function writeFrame(obj) {
  const payload = Buffer.from(JSON.stringify(obj), 'utf8');
  const header = Buffer.alloc(4);
  header.writeUInt32LE(payload.length);
  return new Promise((resolve) => {
    process.stdout.write(Buffer.concat([header, payload]), resolve);
  });
}

function sendResponse(value, requestId, exitAfter) {
  writeChain = writeChain.then(async () => {
    const wrapped = requestId !== undefined ? { ...value, id: requestId } : value;
    const serialized = Buffer.from(JSON.stringify(wrapped), 'utf8');
    if (serialized.length <= MAX_FRAME_BYTES) {
      await writeFrame(wrapped);
    } else if (requestId !== undefined) {
      const b64 = serialized.toString('base64');
      const chunkSize = 512 * 1024;
      const total = Math.ceil(b64.length / chunkSize);
      for (let i = 0; i < total; i += 1) {
        await writeFrame({
          id: requestId,
          chunk: i,
          total,
          payload: b64.slice(i * chunkSize, (i + 1) * chunkSize)
        });
      }
    } else {
      await writeFrame({ status: 413, data: { error: '결과가 너무 큽니다. 학생을 나눠 선택해주세요.' } });
    }
    if (exitAfter) {
      closeLocalDb();
      process.exit(0);
    }
  });
}

function errorResponse(error) {
  if (error instanceof LocalDbError) {
    return { status: error.status, data: { error: error.message, code: error.code } };
  }
  return { status: 400, data: { error: error instanceof Error ? error.message : '요청을 처리하지 못했습니다.' } };
}

async function handle(m) {
  if (m.action === 'list-models') return { status: 200, models: (await listModels(m.provider)).flatMap(item => item.variants ? Object.values(item.variants) : [item.id]).filter(Boolean) };
  if (m.action === 'account-status') return { status: 200, message: await checkAccount(m.provider, controller.signal) };
  if (m.action === 'login') {
    const shortcuts = new Map([
      ['codex', '포티처AI GPT 로그인'],
      ['agy', '포티처AI Antigravity 로그인'],
      ['claude', '포티처AI Claude Code']
    ]);
    if (!shortcuts.has(m.provider) || process.platform !== 'win32') throw Error('로그인 메뉴를 확인해주세요.');
    const shortcut = path.join(process.env.APPDATA, 'Microsoft', 'Windows', 'Start Menu', 'Programs', '포티처AI', shortcuts.get(m.provider) + '.lnk');
    const child = spawn(path.join(process.env.SystemRoot, 'explorer.exe'), [shortcut], { stdio: 'ignore', detached: true });
    await new Promise((ok, fail) => { child.once('spawn', ok); child.once('error', fail); });
    child.unref();
    return { status: 200 };
  }

  // Local encrypted DB routes
  if (m.action === 'local-api') {
    const { user } = await verifyUserToken(m.authorization);
    const parsedBody = m.body ? JSON.parse(Buffer.from(m.body, 'base64').toString('utf8')) : null;
    return handleLocalApiRequest(user.id, {
      method: m.method,
      path: m.path,
      search: m.search,
      body: parsedBody
    });
  }

  if (m.action === 'local-postgrest') {
    const { user } = await verifyUserToken(m.authorization);
    const parsedBody = m.body ? JSON.parse(Buffer.from(m.body, 'base64').toString('utf8')) : null;
    return handlePostgrestRequest(user.id, {
      method: m.method,
      path: m.path,
      search: m.search,
      accept: m.accept,
      body: parsedBody
    });
  }

  if (m.action === 'assert-editable-work-log') {
    const { user } = await verifyUserToken(m.authorization);
    assertEditableLocalWorkLog(user.id, m.workLogId);
    return { status: 200, data: { ok: true } };
  }

  if (m.action === 'db-stats') {
    const { user } = await verifyUserToken(m.authorization);
    return { status: 200, data: getLocalDbStats(user.id) };
  }

  if (m.action === 'db-export-backup') {
    const { user } = await verifyUserToken(m.authorization);
    const backup = exportEncryptedBackup(user.id, m.passphrase);
    return { status: 200, data: { backup } };
  }

  if (m.action === 'db-import-backup') {
    const { user } = await verifyUserToken(m.authorization);
    const summary = importEncryptedBackup(user.id, m.backup, m.passphrase);
    return { status: 200, data: summary };
  }

  if (m.action === 'db-import-cloud') {
    const { user, token } = await verifyUserToken(m.authorization);
    const summary = await importCloudRecordsToLocal(user.id, token);
    return { status: 200, data: summary };
  }

  // Local AI CLI generation routes
  if (!aiRoutes.has(m.path) || !['codex', 'agy', 'claude'].includes(m.provider)) {
    throw Error('지원하지 않는 작업입니다.');
  }
  const body = Buffer.from(m.body, 'base64');
  if (body.length > (m.path === '/api/subject-plan/parse' ? 21 * 1024 * 1024 : 400000)) {
    throw Error('입력 크기를 확인해주세요.');
  }
  const model = m.model ?? '';
  if (typeof model !== 'string' || (model && !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,99}$/.test(model))) {
    throw Error('모델 선택을 확인해주세요.');
  }
  const headers = {
    'content-type': m.contentType,
    'authorization': m.authorization,
    'x-local-provider': m.provider,
    'x-local-model': model
  };
  const req = new Request('https://for-teacher-ai.vercel.app' + m.path, {
    method: 'POST',
    headers,
    body,
    signal: controller.signal
  });
  const response = await aiRoutes.get(m.path)(req);
  return { status: response.status, data: await response.json() };
}

let buffer = Buffer.alloc(0);
process.stdin.on('end', () => {
  controller.abort();
  writeChain.finally(() => {
    closeLocalDb();
    process.exit(0);
  });
});

process.stdin.on('data', (chunk) => {
  buffer = Buffer.concat([buffer, chunk]);
  while (buffer.length >= 4) {
    const size = buffer.readUInt32LE(0);
    if (!size || size > 30 * 1024 * 1024) {
      closeLocalDb();
      process.exit(1);
    }
    if (buffer.length < size + 4) break;
    const raw = buffer.subarray(4, size + 4);
    buffer = buffer.subarray(size + 4);
    let message;
    try {
      message = JSON.parse(raw.toString('utf8'));
    } catch {
      sendResponse({ status: 400, data: { error: '요청 형식을 읽지 못했습니다.' } }, undefined, true);
      return;
    }
    const persistent = message.persistent === true;
    const requestId = message.id;
    Promise.resolve()
      .then(() => handle(message))
      .then(
        res => sendResponse(res, requestId, !persistent),
        err => sendResponse(errorResponse(err), requestId, !persistent)
      );
  }
});
