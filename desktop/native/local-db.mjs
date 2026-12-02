import { createHash, randomUUID } from 'node:crypto';
import { chmodSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createClient } from '@supabase/supabase-js';
import {
  isUuid,
  isWorkCategory,
  normalizeWorkData,
  parseSavedLogInput,
  stableWorkJson
} from '../../lib/work-logs.ts';
import {
  decryptBackupEnvelope,
  decryptValue,
  encryptBackupEnvelope,
  encryptValue,
  getLocalDbDir,
  getMasterKeyInfo
} from './crypto-key.mjs';

export class LocalDbError extends Error {
  constructor(message, status = 400, code = 'SAVE_FAILED') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

let dbInstance = null;
let dbPathCurrent = '';
const authCache = new Map();

function ensureDb() {
  const dir = getLocalDbDir();
  const dbPath = path.join(dir, 'records.db');
  if (dbInstance && dbPathCurrent === dbPath) return dbInstance;
  if (dbInstance) {
    try { dbInstance.close(); } catch { /* Ignore close errors on re-init. */ }
    dbInstance = null;
  }
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  getMasterKeyInfo();
  const db = new DatabaseSync(dbPath);
  if (process.platform !== 'win32') {
    try { chmodSync(dbPath, 0o600); } catch { /* Best effort. */ }
  }
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;

    CREATE TABLE IF NOT EXISTS subject_projects (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      title_enc TEXT NOT NULL,
      source_project_id TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_subject_projects_user ON subject_projects(user_id);

    CREATE TABLE IF NOT EXISTS work_logs (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      category TEXT NOT NULL,
      scope_key TEXT NOT NULL DEFAULT 'default',
      scope_label_enc TEXT,
      subject_project_id TEXT,
      save_target_enc TEXT,
      data_enc TEXT NOT NULL,
      schema_version INTEGER NOT NULL DEFAULT 2,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(user_id, category, scope_key)
    );
    CREATE INDEX IF NOT EXISTS idx_work_logs_user_cat ON work_logs(user_id, category, updated_at DESC);
    CREATE INDEX IF NOT EXISTS idx_work_logs_project ON work_logs(user_id, subject_project_id);

    CREATE TABLE IF NOT EXISTS saved_work_logs (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      category TEXT NOT NULL,
      title_enc TEXT NOT NULL,
      data_enc TEXT NOT NULL,
      source_scope_key TEXT NOT NULL DEFAULT 'default',
      legacy_work_log_id TEXT UNIQUE,
      revision INTEGER NOT NULL DEFAULT 1,
      student_count INTEGER NOT NULL DEFAULT 0,
      completed_count INTEGER NOT NULL DEFAULT 0,
      archived_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_saved_work_logs_owner ON saved_work_logs(user_id, updated_at DESC, id DESC);
    CREATE INDEX IF NOT EXISTS idx_saved_work_logs_archive ON saved_work_logs(user_id, archived_at, category);

    CREATE TABLE IF NOT EXISTS subject_project_saved_logs (
      saved_log_id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      FOREIGN KEY (saved_log_id) REFERENCES saved_work_logs(id) ON DELETE CASCADE,
      FOREIGN KEY (project_id) REFERENCES subject_projects(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_subject_project_saved_logs_project ON subject_project_saved_logs(user_id, project_id);
  `);
  dbInstance = db;
  dbPathCurrent = dbPath;
  return db;
}

export function closeLocalDb() {
  if (dbInstance) {
    try { dbInstance.close(); } catch { /* Ignore. */ }
    dbInstance = null;
    dbPathCurrent = '';
  }
}

function inTransaction(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    try { db.exec('ROLLBACK'); } catch { /* Ignore rollback error. */ }
    throw error;
  }
}

function countStats(data) {
  const students = Array.isArray(data?.students) ? data.students : [];
  const completed = students.filter(s => typeof s?.aiResult === 'string' && s.aiResult.trim() !== '').length;
  return { studentCount: students.length, completedCount: completed };
}

function decodeSavedRow(row, projectMap, includeData = true) {
  const title = decryptValue(row.title_enc);
  const data = decryptValue(row.data_enc);
  const base = {
    id: row.id,
    user_id: row.user_id,
    category: row.category,
    title,
    revision: row.revision,
    source_scope_key: row.source_scope_key,
    legacy_work_log_id: row.legacy_work_log_id ?? null,
    student_count: row.student_count,
    completed_count: row.completed_count,
    archived_at: row.archived_at ?? null,
    created_at: row.created_at,
    updated_at: row.updated_at
  };
  if (includeData) {
    base.data = data;
  } else {
    base.subject_name = data?.globalConfig?.subjectName ?? null;
  }
  if (projectMap && projectMap.has(row.id)) {
    base.project = projectMap.get(row.id);
  }
  return base;
}

function decodeDraftRow(row, projectById) {
  const project = row.subject_project_id && projectById?.get(row.subject_project_id) || null;
  return {
    id: row.id,
    user_id: row.user_id,
    category: row.category,
    scope_key: row.scope_key,
    scope_label: row.scope_label_enc ? decryptValue(row.scope_label_enc) : null,
    subject_project_id: row.subject_project_id ?? null,
    save_target: row.save_target_enc ? decryptValue(row.save_target_enc) : null,
    data: decryptValue(row.data_enc),
    schema_version: row.schema_version,
    created_at: row.created_at,
    updated_at: row.updated_at,
    project
  };
}

function loadProjectMap(db, userId, savedLogIds, includeSource = false) {
  const map = new Map();
  if (!savedLogIds.length) return map;
  const placeholders = savedLogIds.map(() => '?').join(',');
  const rows = db.prepare(`
    SELECT link.saved_log_id, p.id, p.title_enc, p.source_project_id
    FROM subject_project_saved_logs link
    JOIN subject_projects p ON p.id = link.project_id AND p.user_id = link.user_id
    WHERE link.user_id = ? AND link.saved_log_id IN (${placeholders})
  `).all(userId, ...savedLogIds);
  for (const r of rows) {
    const title = decryptValue(r.title_enc);
    map.set(r.saved_log_id, includeSource ? { id: r.id, title, source_project_id: r.source_project_id ?? null } : { id: r.id, title });
  }
  return map;
}

function loadProjectsById(db, userId) {
  const rows = db.prepare('SELECT id, title_enc, source_project_id FROM subject_projects WHERE user_id = ?').all(userId);
  const map = new Map();
  for (const r of rows) {
    map.set(r.id, { id: r.id, title: decryptValue(r.title_enc), source_project_id: r.source_project_id ?? null });
  }
  return map;
}

function extractJwtExpMs(token) {
  try {
    const payload = JSON.parse(Buffer.from(token.split('.')[1] || '', 'base64url').toString('utf8'));
    if (typeof payload?.exp === 'number') return payload.exp * 1000;
  } catch { /* Ignore malformed JWT; Supabase will reject it. */ }
  return Date.now() + 60_000;
}

export async function verifyUserToken(authorization, fetcher) {
  const token = String(authorization || '').match(/^Bearer\s+(\S+)$/i)?.[1];
  if (!token) throw new LocalDbError('로그인 후 이용해주세요.', 401, 'AUTH_REQUIRED');

  const key = createHash('sha256').update(token).digest('hex');
  const cached = authCache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return { user: cached.user, token };
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) throw new LocalDbError('로그인 설정을 확인할 수 없습니다.', 503, 'UNAVAILABLE');

  const client = createClient(url, anonKey, {
    global: {
      headers: { Authorization: `Bearer ${token}` },
      ...(fetcher ? { fetch: fetcher } : {})
    },
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const { data, error } = await client.auth.getUser(token);
  if (error || !data?.user) {
    authCache.delete(key);
    throw new LocalDbError('로그인이 만료되었습니다. 다시 로그인해주세요.', 401, 'AUTH_REQUIRED');
  }
  const ttl = Math.min(Date.now() + 5 * 60_000, extractJwtExpMs(token) - 5_000);
  if (ttl > Date.now()) {
    if (authCache.size > 32) authCache.clear();
    authCache.set(key, { user: data.user, expiresAt: ttl });
  }
  return { user: data.user, token };
}

export function clearAuthCache() {
  authCache.clear();
}

// ---------------------------------------------------------------------------
// Saved Work Logs API
// ---------------------------------------------------------------------------

export function listSavedWorkLogs(userId, query = {}) {
  const db = ensureDb();
  const page = Math.min(100, Math.max(0, Math.floor(Number(query.page) || 0)));
  const state = query.state || 'editable';
  const category = query.category || null;
  const search = String(query.q || '').trim().slice(0, 100).toLowerCase();
  const projectId = query.project ?? null;
  const sourceScope = query.sourceScope ?? null;

  if (projectId !== null && !isUuid(projectId)) {
    throw new LocalDbError('프로젝트를 다시 선택해주세요.', 400, 'INVALID_PROJECT');
  }
  if (sourceScope !== null && (!String(sourceScope).trim() || String(sourceScope).length > 100)) {
    throw new LocalDbError('저장할 교과를 다시 선택해주세요.', 400, 'INVALID_SCOPE');
  }

  const where = ['s.user_id = ?'];
  const params = [userId];
  let joinSql = '';
  if (projectId || sourceScope) {
    joinSql = 'INNER JOIN subject_project_saved_logs link ON link.saved_log_id = s.id AND link.user_id = s.user_id';
  }
  if (state === 'archived') where.push('s.archived_at IS NOT NULL');
  else where.push('s.archived_at IS NULL');

  if (projectId) {
    where.push("s.category = 'subject'", 'link.project_id = ?');
    params.push(projectId);
  } else if (isWorkCategory(category)) {
    where.push('s.category = ?');
    params.push(category);
  }
  if (sourceScope) {
    where.push("s.category = 'subject'", 's.source_scope_key = ?');
    params.push(sourceScope);
  }

  const rows = db.prepare(`
    SELECT s.* FROM saved_work_logs s
    ${joinSql}
    WHERE ${where.join(' AND ')}
    ORDER BY s.updated_at DESC, s.id DESC
  `).all(...params);

  const projectMap = loadProjectMap(
    db,
    userId,
    rows.filter(r => r.category === 'subject').map(r => r.id),
    Boolean(sourceScope)
  );

  let decoded = rows.map(r => decodeSavedRow(r, projectMap, false));
  if (search) {
    decoded = decoded.filter(item => item.title.toLowerCase().includes(search));
  }
  const total = decoded.length;
  const logs = decoded.slice(page * 30, page * 30 + 30);
  return { logs, total };
}

export function getSavedWorkLog(userId, id) {
  if (!isUuid(id)) throw new LocalDbError('작업로그 번호를 확인해주세요.', 400, 'INVALID_ID');
  const db = ensureDb();
  const row = db.prepare('SELECT * FROM saved_work_logs WHERE id = ? AND user_id = ?').get(id, userId);
  if (!row) throw new LocalDbError('작업로그를 찾을 수 없습니다.', 404, 'WORK_LOG_NOT_FOUND');
  const projectMap = row.category === 'subject' ? loadProjectMap(db, userId, [row.id], false) : null;
  return decodeSavedRow(row, projectMap, true);
}

export function assertEditableLocalWorkLog(userId, id) {
  if (id === undefined || id === null || id === '') return;
  if (!isUuid(id)) throw new LocalDbError('작업로그 번호를 확인해주세요.', 400, 'INVALID_ID');
  const db = ensureDb();
  const row = db.prepare('SELECT id, archived_at FROM saved_work_logs WHERE id = ? AND user_id = ?').get(id, userId);
  if (!row) throw new LocalDbError('작업로그를 찾을 수 없습니다.', 404, 'WORK_LOG_NOT_FOUND');
  if (row.archived_at) {
    throw new LocalDbError('보관된 작업은 수정하거나 AI를 재생성할 수 없습니다.', 409, 'WORK_LOG_ARCHIVED');
  }
}

function createSavedWorkLogInternal(db, userId, input) {
  const existing = db.prepare('SELECT * FROM saved_work_logs WHERE id = ?').get(input.id);
  if (existing) {
    if (existing.user_id !== userId) {
      throw new LocalDbError('작업로그를 찾을 수 없습니다.', 404, 'WORK_LOG_NOT_FOUND');
    }
    const existingTitle = decryptValue(existing.title_enc);
    const existingData = decryptValue(existing.data_enc);
    if (
      existing.category !== input.category ||
      existingTitle !== input.title ||
      stableWorkJson(existingData) !== stableWorkJson(input.data)
    ) {
      throw new LocalDbError('다른 창에서 이 기록이 변경되었습니다. 현재 수정 내용은 유지됩니다. 최신 저장본을 확인해주세요.', 409, 'WORK_LOG_CONFLICT');
    }
    return decodeSavedRow(existing, null, true);
  }
  const now = new Date().toISOString();
  const { studentCount, completedCount } = countStats(input.data);
  db.prepare(`
    INSERT INTO saved_work_logs (
      id, user_id, category, title_enc, data_enc, source_scope_key,
      legacy_work_log_id, revision, student_count, completed_count, archived_at, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, NULL, 1, ?, ?, NULL, ?, ?)
  `).run(
    input.id,
    userId,
    input.category,
    encryptValue(input.title),
    encryptValue(input.data),
    input.source_scope_key,
    studentCount,
    completedCount,
    now,
    now
  );
  const created = db.prepare('SELECT * FROM saved_work_logs WHERE id = ?').get(input.id);
  return decodeSavedRow(created, null, true);
}

export function createSavedWorkLog(userId, rawBody) {
  let input;
  try { input = parseSavedLogInput(rawBody, false); }
  catch (e) { throw new LocalDbError(e instanceof Error ? e.message : '입력을 확인해주세요.', 400, 'INVALID_INPUT'); }
  const db = ensureDb();
  return inTransaction(db, () => createSavedWorkLogInternal(db, userId, input));
}

function updateSavedWorkLogInternal(db, userId, id, revision, title, data) {
  const row = db.prepare('SELECT * FROM saved_work_logs WHERE id = ? AND user_id = ?').get(id, userId);
  if (!row) throw new LocalDbError('작업로그를 찾을 수 없습니다.', 404, 'WORK_LOG_NOT_FOUND');
  if (row.archived_at) {
    throw new LocalDbError('보관된 작업은 수정하거나 AI를 재생성할 수 없습니다.', 409, 'WORK_LOG_ARCHIVED');
  }
  if (row.revision !== revision) {
    throw new LocalDbError('다른 창에서 이 기록이 변경되었습니다. 현재 수정 내용은 유지됩니다. 최신 저장본을 확인해주세요.', 409, 'WORK_LOG_CONFLICT');
  }
  const now = new Date().toISOString();
  const { studentCount, completedCount } = countStats(data);
  const result = db.prepare(`
    UPDATE saved_work_logs
    SET title_enc = ?, data_enc = ?, revision = ?, student_count = ?, completed_count = ?, updated_at = ?
    WHERE id = ? AND user_id = ? AND revision = ? AND archived_at IS NULL
  `).run(
    encryptValue(title),
    encryptValue(data),
    revision + 1,
    studentCount,
    completedCount,
    now,
    id,
    userId,
    revision
  );
  if (result.changes !== 1) {
    throw new LocalDbError('다른 창에서 이 기록이 변경되었습니다. 현재 수정 내용은 유지됩니다. 최신 저장본을 확인해주세요.', 409, 'WORK_LOG_CONFLICT');
  }
  const updated = db.prepare('SELECT * FROM saved_work_logs WHERE id = ?').get(id);
  return decodeSavedRow(updated, null, true);
}

export function updateSavedWorkLog(userId, id, rawBody) {
  let input;
  try { input = parseSavedLogInput({ ...rawBody, id }, true); }
  catch (e) { throw new LocalDbError(e instanceof Error ? e.message : '입력을 확인해주세요.', 400, 'INVALID_INPUT'); }
  const db = ensureDb();
  return inTransaction(db, () => updateSavedWorkLogInternal(db, userId, id, input.revision, input.title, input.data));
}

export function archiveSavedWorkLog(userId, id, rawBody) {
  const body = rawBody || {};
  if (!isUuid(id) || body.action !== 'archive' || !Number.isInteger(body.revision) || body.revision < 1) {
    throw new LocalDbError('보관 요청을 확인해주세요.', 400, 'INVALID_INPUT');
  }
  const db = ensureDb();
  return inTransaction(db, () => {
    const row = db.prepare('SELECT * FROM saved_work_logs WHERE id = ? AND user_id = ?').get(id, userId);
    if (!row) throw new LocalDbError('작업로그를 찾을 수 없습니다.', 404, 'WORK_LOG_NOT_FOUND');
    if (row.archived_at) return decodeSavedRow(row, null, true);
    if (row.revision !== body.revision) {
      throw new LocalDbError('다른 창에서 이 기록이 변경되었습니다. 현재 수정 내용은 유지됩니다. 최신 저장본을 확인해주세요.', 409, 'WORK_LOG_CONFLICT');
    }
    const now = new Date().toISOString();
    db.prepare(`
      UPDATE saved_work_logs SET archived_at = ?, revision = ?, updated_at = ?
      WHERE id = ? AND user_id = ? AND revision = ? AND archived_at IS NULL
    `).run(now, body.revision + 1, now, id, userId, body.revision);
    const updated = db.prepare('SELECT * FROM saved_work_logs WHERE id = ?').get(id);
    return decodeSavedRow(updated, null, true);
  });
}

export function deleteSavedWorkLog(userId, id, rawBody) {
  const body = rawBody || {};
  if (!isUuid(id) || !Number.isInteger(body.revision) || body.revision < 1 || body.revision > 2147483647) {
    throw new LocalDbError('삭제할 작업로그와 버전을 확인해주세요.', 400, 'INVALID_INPUT');
  }
  const db = ensureDb();
  return inTransaction(db, () => {
    const row = db.prepare('SELECT revision, archived_at FROM saved_work_logs WHERE id = ? AND user_id = ?').get(id, userId);
    if (!row) throw new LocalDbError('작업로그를 찾을 수 없습니다.', 404, 'WORK_LOG_NOT_FOUND');
    if (row.archived_at) {
      throw new LocalDbError('보관된 작업은 수정하거나 AI를 재생성할 수 없습니다.', 409, 'WORK_LOG_ARCHIVED');
    }
    if (row.revision !== body.revision) {
      throw new LocalDbError('다른 창에서 이 기록이 변경되었습니다. 현재 수정 내용은 유지됩니다. 최신 저장본을 확인해주세요.', 409, 'WORK_LOG_CONFLICT');
    }
    db.prepare('DELETE FROM saved_work_logs WHERE id = ? AND user_id = ?').run(id, userId);
    return { id };
  });
}

export function saveWorkspaceWorkLog(userId, rawBody) {
  const body = rawBody || {};
  let input;
  try {
    input = parseSavedLogInput(body, body?.revision != null);
    const target = body.expectedTarget;
    if (
      target !== null &&
      !isUuid(target?.detached) &&
      (!isUuid(target?.id) || !Number.isInteger(target.revision) || target.revision < 1 || typeof target.title !== 'string')
    ) {
      throw new Error('현재 작업로그를 다시 불러와 주세요.');
    }
  } catch (error) {
    throw new LocalDbError(error instanceof Error ? error.message : '입력을 확인해주세요.', 400, 'INVALID_INPUT');
  }

  const db = ensureDb();
  return inTransaction(db, () => {
    const draft = db.prepare(
      'SELECT * FROM work_logs WHERE user_id = ? AND category = ? AND scope_key = ?'
    ).get(userId, input.category, input.source_scope_key);
    if (!draft) throw new LocalDbError('작업로그를 찾을 수 없습니다.', 404, 'WORK_LOG_NOT_FOUND');

    const currentTarget = draft.save_target_enc ? decryptValue(draft.save_target_enc) : null;
    const expectedTarget = body.expectedTarget ?? null;

    if (stableWorkJson(currentTarget) !== stableWorkJson(expectedTarget)) {
      if (currentTarget && typeof currentTarget === 'object' && currentTarget.id === input.id) {
        const retryRow = db.prepare(
          'SELECT * FROM saved_work_logs WHERE id = ? AND user_id = ? AND category = ? AND source_scope_key = ? AND archived_at IS NULL'
        ).get(input.id, userId, input.category, input.source_scope_key);
        if (
          retryRow &&
          String(retryRow.revision) === String(currentTarget.revision) &&
          decryptValue(retryRow.title_enc) === input.title &&
          stableWorkJson(decryptValue(retryRow.data_enc)) === stableWorkJson(input.data)
        ) {
          return decodeSavedRow(retryRow, null, true);
        }
      }
      throw new LocalDbError('다른 창에서 이 기록이 변경되었습니다. 현재 수정 내용은 유지됩니다. 최신 저장본을 확인해주세요.', 409, 'WORK_LOG_CONFLICT');
    }

    if (currentTarget && typeof currentTarget === 'object' && 'id' in currentTarget && currentTarget.id !== input.id) {
      throw new LocalDbError('다른 창에서 이 기록이 변경되었습니다. 현재 수정 내용은 유지됩니다. 최신 저장본을 확인해주세요.', 409, 'WORK_LOG_CONFLICT');
    }

    let saved;
    if (body.revision == null) {
      if (currentTarget && typeof currentTarget === 'object' && 'id' in currentTarget) {
        throw new LocalDbError('다른 창에서 이 기록이 변경되었습니다. 현재 수정 내용은 유지됩니다. 최신 저장본을 확인해주세요.', 409, 'WORK_LOG_CONFLICT');
      }
      saved = createSavedWorkLogInternal(db, userId, input);
    } else {
      const existing = db.prepare(
        'SELECT * FROM saved_work_logs WHERE id = ? AND user_id = ? AND category = ? AND source_scope_key = ?'
      ).get(input.id, userId, input.category, input.source_scope_key);
      if (!existing) throw new LocalDbError('작업로그를 찾을 수 없습니다.', 404, 'WORK_LOG_NOT_FOUND');
      if (existing.archived_at) {
        throw new LocalDbError('보관된 작업은 수정하거나 AI를 재생성할 수 없습니다.', 409, 'WORK_LOG_ARCHIVED');
      }
      if (existing.revision !== body.revision) {
        throw new LocalDbError('다른 창에서 이 기록이 변경되었습니다. 현재 수정 내용은 유지됩니다. 최신 저장본을 확인해주세요.', 409, 'WORK_LOG_CONFLICT');
      }
      const existingTitle = decryptValue(existing.title_enc);
      const existingData = decryptValue(existing.data_enc);
      if (existingTitle !== input.title || stableWorkJson(existingData) !== stableWorkJson(input.data)) {
        saved = updateSavedWorkLogInternal(db, userId, input.id, body.revision, input.title, input.data);
      } else {
        saved = decodeSavedRow(existing, null, true);
      }
    }

    const nextTarget = { id: saved.id, revision: saved.revision, title: saved.title };
    db.prepare('UPDATE work_logs SET save_target_enc = ? WHERE id = ?').run(encryptValue(nextTarget), draft.id);
    return saved;
  });
}

// ---------------------------------------------------------------------------
// Draft Work Logs (work_logs) & Subject Project RPCs
// ---------------------------------------------------------------------------

export function listDraftWorkLogs(userId, options = {}) {
  const db = ensureDb();
  const where = ['user_id = ?'];
  const params = [userId];
  if (options.category) {
    where.push('category = ?');
    params.push(options.category);
  } else if (Array.isArray(options.categories) && options.categories.length) {
    where.push(`category IN (${options.categories.map(() => '?').join(',')})`);
    params.push(...options.categories);
  }
  if (options.scopeKey !== undefined && options.scopeKey !== null) {
    where.push('scope_key = ?');
    params.push(options.scopeKey);
  }
  const orderCol = options.orderBy === 'created_at' ? 'created_at' : 'updated_at';
  const orderDir = options.ascending ? 'ASC' : 'DESC';
  const limitSql = Number.isInteger(options.limit) && options.limit > 0 ? ` LIMIT ${options.limit}` : '';
  const rows = db.prepare(`
    SELECT * FROM work_logs
    WHERE ${where.join(' AND ')}
    ORDER BY ${orderCol} ${orderDir}${limitSql}
  `).all(...params);
  const projectById = loadProjectsById(db, userId);
  return rows.map(row => decodeDraftRow(row, projectById));
}

export function upsertDraftWorkLogs(userId, payload) {
  const db = ensureDb();
  const items = Array.isArray(payload) ? payload : [payload];
  return inTransaction(db, () => {
    const results = [];
    for (const item of items) {
      if (!item || !isWorkCategory(item.category)) {
        throw new LocalDbError('영역을 확인해주세요.', 400, 'INVALID_INPUT');
      }
      const scopeKey = typeof item.scope_key === 'string' && item.scope_key ? item.scope_key.slice(0, 100) : 'default';
      const now = typeof item.updated_at === 'string' && item.updated_at ? item.updated_at : new Date().toISOString();
      const existing = db.prepare(
        'SELECT * FROM work_logs WHERE user_id = ? AND category = ? AND scope_key = ?'
      ).get(userId, item.category, scopeKey);

      const dataEnc = encryptValue(item.data);
      const scopeLabelEnc = item.scope_label !== undefined
        ? (item.scope_label === null ? null : encryptValue(String(item.scope_label)))
        : (existing?.scope_label_enc ?? null);
      const subjectProjectId = item.subject_project_id !== undefined
        ? (item.subject_project_id ?? null)
        : (existing?.subject_project_id ?? null);
      const saveTargetEnc = item.save_target !== undefined
        ? (item.save_target === null ? null : encryptValue(item.save_target))
        : (existing?.save_target_enc ?? null);
      const schemaVersion = Number.isInteger(item.schema_version) ? item.schema_version : 2;

      if (existing) {
        db.prepare(`
          UPDATE work_logs
          SET scope_label_enc = ?, subject_project_id = ?, save_target_enc = ?, data_enc = ?, schema_version = ?, updated_at = ?
          WHERE id = ?
        `).run(scopeLabelEnc, subjectProjectId, saveTargetEnc, dataEnc, schemaVersion, now, existing.id);
        results.push(db.prepare('SELECT * FROM work_logs WHERE id = ?').get(existing.id));
      } else {
        const id = isUuid(item.id) ? item.id : randomUUID();
        const createdAt = typeof item.created_at === 'string' && item.created_at ? item.created_at : now;
        db.prepare(`
          INSERT INTO work_logs (
            id, user_id, category, scope_key, scope_label_enc, subject_project_id,
            save_target_enc, data_enc, schema_version, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(id, userId, item.category, scopeKey, scopeLabelEnc, subjectProjectId, saveTargetEnc, dataEnc, schemaVersion, createdAt, now);
        results.push(db.prepare('SELECT * FROM work_logs WHERE id = ?').get(id));
      }
    }
    const projectById = loadProjectsById(db, userId);
    return results.map(row => decodeDraftRow(row, projectById));
  });
}

export function deleteDraftWorkLogs(userId, { category, scopeKey }) {
  const db = ensureDb();
  const where = ['user_id = ?'];
  const params = [userId];
  if (category) {
    where.push('category = ?');
    params.push(category);
  }
  if (scopeKey !== undefined && scopeKey !== null) {
    where.push('scope_key = ?');
    params.push(scopeKey);
  }
  db.prepare(`DELETE FROM work_logs WHERE ${where.join(' AND ')}`).run(...params);
  return { deleted: true };
}

export function importSubjectPlanProject(userId, args) {
  const { p_id, p_title, p_drafts } = args || {};
  const title = typeof p_title === 'string' ? p_title.trim() : '';
  if (!isUuid(p_id) || !title || title.length > 120 || !Array.isArray(p_drafts) || p_drafts.length < 1 || p_drafts.length > 100) {
    throw new LocalDbError('평가계획 데이터를 확인해주세요.', 400, 'INVALID_SUBJECT_PLAN');
  }
  const db = ensureDb();
  return inTransaction(db, () => {
    const existingProject = db.prepare('SELECT * FROM subject_projects WHERE id = ?').get(p_id);
    if (existingProject) {
      if (
        existingProject.user_id !== userId ||
        decryptValue(existingProject.title_enc) !== title ||
        existingProject.source_project_id !== null
      ) {
        throw new LocalDbError('WORK_LOG_CONFLICT', 409, 'WORK_LOG_CONFLICT');
      }
    } else {
      db.prepare(
        'INSERT INTO subject_projects (id, user_id, title_enc, source_project_id, created_at) VALUES (?, ?, ?, NULL, ?)'
      ).run(p_id, userId, encryptValue(title), new Date().toISOString());
    }

    for (const draft of p_drafts) {
      const scopeKey = typeof draft?.scope_key === 'string' ? draft.scope_key.trim() : '';
      const students = draft?.data?.students;
      const assessments = draft?.data?.globalConfig?.assessments;
      if (
        !scopeKey ||
        !Array.isArray(students) || students.length < 1 || students.length > 40 ||
        !Array.isArray(assessments) || assessments.length === 0
      ) {
        throw new LocalDbError('평가계획 형식을 확인해주세요.', 400, 'INVALID_SUBJECT_PLAN');
      }
      const existingDraft = db.prepare(
        "SELECT * FROM work_logs WHERE user_id = ? AND category = 'subject' AND scope_key = ?"
      ).get(userId, scopeKey);
      if (existingDraft) {
        if (existingDraft.subject_project_id !== p_id) {
          throw new LocalDbError('WORK_LOG_CONFLICT', 409, 'WORK_LOG_CONFLICT');
        }
      } else {
        const now = new Date().toISOString();
        db.prepare(`
          INSERT INTO work_logs (
            id, user_id, category, scope_key, scope_label_enc, subject_project_id,
            save_target_enc, data_enc, schema_version, created_at, updated_at
          ) VALUES (?, ?, 'subject', ?, ?, ?, NULL, ?, 2, ?, ?)
        `).run(
          randomUUID(),
          userId,
          scopeKey,
          draft.scope_label ? encryptValue(String(draft.scope_label)) : null,
          p_id,
          encryptValue(draft.data),
          now,
          now
        );
      }
    }
    return p_id;
  });
}

export function saveSubjectProject(userId, args) {
  const { p_source_id, p_id, p_title } = args || {};
  const title = typeof p_title === 'string' ? p_title.trim() : '';
  if (!isUuid(p_source_id) || !isUuid(p_id) || !title || title.length > 120) {
    throw new LocalDbError('프로젝트 저장 정보를 확인해주세요.', 400, 'INVALID_INPUT');
  }
  const db = ensureDb();
  return inTransaction(db, () => {
    const source = db.prepare(
      'SELECT * FROM subject_projects WHERE id = ? AND user_id = ? AND source_project_id IS NULL'
    ).get(p_source_id, userId);
    if (!source) throw new LocalDbError('WORK_LOG_NOT_FOUND', 404, 'WORK_LOG_NOT_FOUND');

    const existing = db.prepare('SELECT * FROM subject_projects WHERE id = ?').get(p_id);
    if (existing) {
      if (
        existing.user_id !== userId ||
        decryptValue(existing.title_enc) !== title ||
        existing.source_project_id !== p_source_id
      ) {
        throw new LocalDbError('WORK_LOG_CONFLICT', 409, 'WORK_LOG_CONFLICT');
      }
      const row = db.prepare(
        'SELECT COUNT(*) AS cnt FROM subject_project_saved_logs WHERE project_id = ? AND user_id = ?'
      ).get(p_id, userId);
      return Number(row?.cnt || 0);
    }

    const now = new Date().toISOString();
    db.prepare(
      'INSERT INTO subject_projects (id, user_id, title_enc, source_project_id, created_at) VALUES (?, ?, ?, ?, ?)'
    ).run(p_id, userId, encryptValue(title), p_source_id, now);

    const drafts = db.prepare(
      "SELECT * FROM work_logs WHERE user_id = ? AND category = 'subject' AND subject_project_id = ? ORDER BY created_at ASC, scope_key ASC"
    ).all(userId, p_source_id);
    if (!drafts.length) throw new LocalDbError('WORK_LOG_NOT_FOUND', 404, 'WORK_LOG_NOT_FOUND');

    let count = 0;
    for (const draft of drafts) {
      const label = (draft.scope_label_enc ? String(decryptValue(draft.scope_label_enc)).trim() : '') || '교과';
      const data = normalizeWorkData(decryptValue(draft.data_enc), 'subject');
      const savedId = randomUUID();
      createSavedWorkLogInternal(db, userId, {
        id: savedId,
        category: 'subject',
        title: label.slice(0, 120),
        data,
        source_scope_key: draft.scope_key
      });
      db.prepare(
        'INSERT INTO subject_project_saved_logs (saved_log_id, project_id, user_id) VALUES (?, ?, ?)'
      ).run(savedId, p_id, userId);
      count += 1;
    }
    return count;
  });
}

export function copySubjectWorkLogs(userId, args) {
  const {
    p_id, p_current_id, p_title, p_scope_key,
    p_source_project_id, p_source_log_id, p_current_data, p_current_title
  } = args || {};
  const title = typeof p_title === 'string' ? p_title.trim() : '';
  if (!isUuid(p_id) || !isUuid(p_current_id) || !title || title.length > 120) {
    throw new LocalDbError('사본 저장 정보를 확인해주세요.', 400, 'INVALID_INPUT');
  }
  const db = ensureDb();
  return inTransaction(db, () => {
    let sourceId = p_source_project_id ?? null;
    if (p_source_log_id) {
      const link = db.prepare(`
        SELECT link.project_id
        FROM subject_project_saved_logs link
        JOIN saved_work_logs log ON log.id = link.saved_log_id AND log.user_id = link.user_id
        WHERE link.saved_log_id = ? AND link.user_id = ? AND log.category = 'subject'
      `).get(p_source_log_id, userId);
      if (!link) throw new LocalDbError('WORK_LOG_NOT_FOUND', 404, 'WORK_LOG_NOT_FOUND');
      sourceId = link.project_id;
    }

    const existing = db.prepare('SELECT * FROM subject_projects WHERE id = ?').get(p_id);
    if (existing) {
      const hasLink = db.prepare(
        'SELECT 1 FROM subject_project_saved_logs WHERE project_id = ? AND user_id = ? AND saved_log_id = ?'
      ).get(p_id, userId, p_current_id);
      if (
        existing.user_id !== userId ||
        decryptValue(existing.title_enc) !== title ||
        (existing.source_project_id ?? null) !== (sourceId ?? null) ||
        !hasLink
      ) {
        throw new LocalDbError('WORK_LOG_CONFLICT', 409, 'WORK_LOG_CONFLICT');
      }
      const row = db.prepare(
        'SELECT COUNT(*) AS cnt FROM subject_project_saved_logs WHERE project_id = ? AND user_id = ?'
      ).get(p_id, userId);
      return Number(row?.cnt || 0);
    }

    const now = new Date().toISOString();
    db.prepare(
      'INSERT INTO subject_projects (id, user_id, title_enc, source_project_id, created_at) VALUES (?, ?, ?, ?, ?)'
    ).run(p_id, userId, encryptValue(title), sourceId, now);

    let entries;
    if (!p_source_log_id) {
      const rows = sourceId === null
        ? db.prepare("SELECT * FROM work_logs WHERE user_id = ? AND category = 'subject' AND subject_project_id IS NULL ORDER BY created_at ASC, scope_key ASC").all(userId)
        : db.prepare("SELECT * FROM work_logs WHERE user_id = ? AND category = 'subject' AND subject_project_id = ? ORDER BY created_at ASC, scope_key ASC").all(userId, sourceId);
      entries = rows.map(row => ({
        scopeKey: row.scope_key,
        title: row.scope_label_enc ? String(decryptValue(row.scope_label_enc)) : '',
        data: decryptValue(row.data_enc),
        isCurrent: row.scope_key === p_scope_key
      }));
    } else {
      const rows = db.prepare(`
        SELECT log.* FROM saved_work_logs log
        JOIN subject_project_saved_logs link ON link.saved_log_id = log.id AND link.user_id = log.user_id
        WHERE log.user_id = ? AND log.category = 'subject' AND log.archived_at IS NULL AND link.project_id = ?
        ORDER BY log.created_at ASC, log.source_scope_key ASC
      `).all(userId, sourceId);
      entries = rows.map(row => ({
        scopeKey: row.source_scope_key,
        title: decryptValue(row.title_enc),
        data: decryptValue(row.data_enc),
        isCurrent: row.id === p_source_log_id
      }));
    }

    let copiedCurrent = false;
    let copiedCount = 0;
    for (const entry of entries) {
      const copiedId = entry.isCurrent ? p_current_id : randomUUID();
      const entryTitle = ((entry.isCurrent && typeof p_current_title === 'string' && p_current_title.trim()) || (entry.title && entry.title.trim()) || '교과').slice(0, 120);
      const entryData = normalizeWorkData(entry.isCurrent ? p_current_data : entry.data, 'subject');
      createSavedWorkLogInternal(db, userId, {
        id: copiedId,
        category: 'subject',
        title: entryTitle,
        data: entryData,
        source_scope_key: entry.scopeKey
      });
      db.prepare(
        'INSERT INTO subject_project_saved_logs (saved_log_id, project_id, user_id) VALUES (?, ?, ?)'
      ).run(copiedId, p_id, userId);
      if (entry.isCurrent) copiedCurrent = true;
      copiedCount += 1;
    }

    if (!copiedCurrent) throw new LocalDbError('WORK_LOG_NOT_FOUND', 404, 'WORK_LOG_NOT_FOUND');
    return copiedCount;
  });
}

// ---------------------------------------------------------------------------
// Extension / Built-in NEIS Work Logs
// ---------------------------------------------------------------------------

export function listExtensionWorkLogs(userId) {
  const db = ensureDb();
  const savedRows = db.prepare(`
    SELECT * FROM saved_work_logs
    WHERE user_id = ? AND completed_count > 0 AND archived_at IS NULL
    ORDER BY updated_at DESC
    LIMIT 100
  `).all(userId);

  const seen = new Set();
  const logs = [];
  for (const row of savedRows) {
    if (row.category !== 'subject') {
      if (seen.has(row.category)) continue;
      seen.add(row.category);
    }
    const decoded = decodeSavedRow(row, null, true);
    logs.push({
      category: decoded.category,
      scope_key: decoded.legacy_work_log_id ? decoded.source_scope_key : decoded.id,
      scope_label: decoded.title,
      data: decoded.data,
      updated_at: decoded.updated_at
    });
  }

  const drafts = listDraftWorkLogs(userId, { orderBy: 'updated_at', ascending: false });
  const savedCategories = new Set(logs.map(l => l.category));
  for (const draft of drafts) {
    if (!savedCategories.has(draft.category)) {
      logs.push({
        category: draft.category,
        scope_key: draft.scope_key,
        scope_label: draft.scope_label,
        data: draft.data,
        updated_at: draft.updated_at
      });
      if (draft.category !== 'subject') savedCategories.add(draft.category);
    }
  }
  return { logs };
}

// ---------------------------------------------------------------------------
// Local DB Security Stats, Encrypted Backup/Restore & 1-Time Cloud Migration
// ---------------------------------------------------------------------------

export function getLocalDbStats(userId) {
  const db = ensureDb();
  const { dir, mode } = getMasterKeyInfo();
  const savedCount = db.prepare('SELECT COUNT(*) AS cnt FROM saved_work_logs WHERE user_id = ? AND archived_at IS NULL').get(userId)?.cnt || 0;
  const archivedCount = db.prepare('SELECT COUNT(*) AS cnt FROM saved_work_logs WHERE user_id = ? AND archived_at IS NOT NULL').get(userId)?.cnt || 0;
  const draftCount = db.prepare('SELECT COUNT(*) AS cnt FROM work_logs WHERE user_id = ?').get(userId)?.cnt || 0;
  const projectCount = db.prepare('SELECT COUNT(*) AS cnt FROM subject_projects WHERE user_id = ?').get(userId)?.cnt || 0;
  return {
    dbPath: path.join(dir, 'records.db'),
    encryptionMode: mode,
    savedCount: Number(savedCount),
    archivedCount: Number(archivedCount),
    draftCount: Number(draftCount),
    projectCount: Number(projectCount)
  };
}

export function exportEncryptedBackup(userId, passphrase) {
  const db = ensureDb();
  const projects = db.prepare('SELECT * FROM subject_projects WHERE user_id = ?').all(userId).map(r => ({
    id: r.id,
    title: decryptValue(r.title_enc),
    source_project_id: r.source_project_id ?? null,
    created_at: r.created_at
  }));
  const projectById = new Map(projects.map(p => [p.id, p]));
  const drafts = db.prepare('SELECT * FROM work_logs WHERE user_id = ?').all(userId).map(r => {
    const d = decodeDraftRow(r, projectById);
    delete d.project;
    return d;
  });
  const savedLogs = db.prepare('SELECT * FROM saved_work_logs WHERE user_id = ?').all(userId).map(r => decodeSavedRow(r, null, true));
  const links = db.prepare('SELECT saved_log_id, project_id FROM subject_project_saved_logs WHERE user_id = ?').all(userId);
  return encryptBackupEnvelope({ ownerId: userId, projects, drafts, savedLogs, links }, passphrase);
}

export function importEncryptedBackup(userId, envelope, passphrase) {
  const payload = decryptBackupEnvelope(envelope, passphrase);
  const db = ensureDb();
  return inTransaction(db, () => {
    let importedProjects = 0;
    let importedSaved = 0;
    let importedDrafts = 0;

    // Insert root projects first, then child projects referencing source_project_id
    const projects = Array.isArray(payload.projects) ? payload.projects : [];
    const sortedProjects = [...projects].sort((a, b) => (a.source_project_id ? 1 : 0) - (b.source_project_id ? 1 : 0));
    const projectIdMap = new Map();
    for (const p of sortedProjects) {
      if (!isUuid(p?.id) || typeof p.title !== 'string') continue;
      const existing = db.prepare('SELECT id, user_id FROM subject_projects WHERE id = ?').get(p.id);
      if (existing && existing.user_id === userId) {
        projectIdMap.set(p.id, p.id);
        continue;
      }
      const nextId = existing ? randomUUID() : p.id;
      const mappedSource = p.source_project_id ? (projectIdMap.get(p.source_project_id) ?? null) : null;
      db.prepare(
        'INSERT INTO subject_projects (id, user_id, title_enc, source_project_id, created_at) VALUES (?, ?, ?, ?, ?)'
      ).run(nextId, userId, encryptValue(p.title.trim().slice(0, 120) || '교과'), mappedSource, p.created_at || new Date().toISOString());
      projectIdMap.set(p.id, nextId);
      importedProjects += 1;
    }

    const savedLogs = Array.isArray(payload.savedLogs) ? payload.savedLogs : [];
    const savedIdMap = new Map();
    for (const log of savedLogs) {
      if (!isUuid(log?.id) || !isWorkCategory(log.category) || typeof log.title !== 'string' || !log.data) continue;
      const existing = db.prepare('SELECT id, user_id FROM saved_work_logs WHERE id = ?').get(log.id);
      if (existing && existing.user_id === userId) {
        savedIdMap.set(log.id, log.id);
        continue;
      }
      const nextId = existing ? randomUUID() : log.id;
      const data = normalizeWorkData(log.data, log.category);
      const { studentCount, completedCount } = countStats(data);
      db.prepare(`
        INSERT INTO saved_work_logs (
          id, user_id, category, title_enc, data_enc, source_scope_key,
          legacy_work_log_id, revision, student_count, completed_count, archived_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        nextId,
        userId,
        log.category,
        encryptValue(log.title.trim().slice(0, 120) || '작업로그'),
        encryptValue(data),
        typeof log.source_scope_key === 'string' ? log.source_scope_key.slice(0, 100) : 'default',
        null,
        Number.isInteger(log.revision) && log.revision > 0 ? log.revision : 1,
        studentCount,
        completedCount,
        log.archived_at ?? null,
        log.created_at || new Date().toISOString(),
        log.updated_at || new Date().toISOString()
      );
      savedIdMap.set(log.id, nextId);
      importedSaved += 1;
    }

    const links = Array.isArray(payload.links) ? payload.links : [];
    for (const link of links) {
      if (!isUuid(link?.saved_log_id) || !isUuid(link?.project_id)) continue;
      const mappedLogId = savedIdMap.get(link.saved_log_id) || link.saved_log_id;
      const mappedProjId = projectIdMap.get(link.project_id) || link.project_id;
      const hasLog = db.prepare('SELECT 1 FROM saved_work_logs WHERE id = ? AND user_id = ?').get(mappedLogId, userId);
      const hasProj = db.prepare('SELECT 1 FROM subject_projects WHERE id = ? AND user_id = ?').get(mappedProjId, userId);
      if (!hasLog || !hasProj) continue;
      db.prepare(
        'INSERT OR IGNORE INTO subject_project_saved_logs (saved_log_id, project_id, user_id) VALUES (?, ?, ?)'
      ).run(mappedLogId, mappedProjId, userId);
    }

    const drafts = Array.isArray(payload.drafts) ? payload.drafts : [];
    for (const draft of drafts) {
      if (!isWorkCategory(draft?.category) || !draft.data) continue;
      const scopeKey = typeof draft.scope_key === 'string' && draft.scope_key ? draft.scope_key.slice(0, 100) : 'default';
      const exists = db.prepare('SELECT id FROM work_logs WHERE user_id = ? AND category = ? AND scope_key = ?').get(userId, draft.category, scopeKey);
      if (exists) continue;
      const idTaken = isUuid(draft.id) && db.prepare('SELECT id FROM work_logs WHERE id = ?').get(draft.id);
      const nextDraftId = isUuid(draft.id) && !idTaken ? draft.id : randomUUID();
      const mappedProjId = draft.subject_project_id ? (projectIdMap.get(draft.subject_project_id) ?? null) : null;
      const mappedSaveTarget = draft.save_target && typeof draft.save_target === 'object' && draft.save_target.id
        ? { ...draft.save_target, id: savedIdMap.get(draft.save_target.id) || draft.save_target.id }
        : (draft.save_target ?? null);
      const now = new Date().toISOString();
      db.prepare(`
        INSERT INTO work_logs (
          id, user_id, category, scope_key, scope_label_enc, subject_project_id,
          save_target_enc, data_enc, schema_version, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        nextDraftId,
        userId,
        draft.category,
        scopeKey,
        draft.scope_label ? encryptValue(String(draft.scope_label)) : null,
        mappedProjId,
        mappedSaveTarget ? encryptValue(mappedSaveTarget) : null,
        encryptValue(draft.data),
        2,
        draft.created_at || now,
        draft.updated_at || now
      );
      importedDrafts += 1;
    }

    return { importedProjects, importedSaved, importedDrafts };
  });
}

export async function importCloudRecordsToLocal(userId, token, fetcher) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) throw new LocalDbError('클라우드 연결 설정을 확인할 수 없습니다.', 503, 'UNAVAILABLE');
  const client = createClient(url, anonKey, {
    global: {
      headers: { Authorization: `Bearer ${token}` },
      ...(fetcher ? { fetch: fetcher } : {})
    },
    auth: { persistSession: false, autoRefreshToken: false }
  });

  const [projectsRes, savedRes, linksRes, draftsRes] = await Promise.all([
    client.from('subject_projects').select('id,title,source_project_id,created_at').eq('user_id', userId),
    client.from('saved_work_logs').select('*').eq('user_id', userId).order('updated_at', { ascending: false }).limit(500),
    client.from('subject_project_saved_logs').select('saved_log_id,project_id').eq('user_id', userId),
    client.from('work_logs').select('*').eq('user_id', userId)
  ]);

  if (savedRes.error) throw new LocalDbError('기존 웹 저장본을 불러오지 못했습니다.', 502, 'CLOUD_IMPORT_FAILED');
  const envelope = encryptBackupEnvelope({
    ownerId: userId,
    projects: projectsRes.data || [],
    savedLogs: savedRes.data || [],
    links: linksRes.data || [],
    drafts: draftsRes.data || []
  }, 'internal-cloud-transfer-key');
  return importEncryptedBackup(userId, envelope, 'internal-cloud-transfer-key');
}

// ---------------------------------------------------------------------------
// HTTP Route Adapter (Next.js /api/work-logs* & /api/extension/work-logs)
// ---------------------------------------------------------------------------

export function handleLocalApiRequest(userId, { method, path: reqPath, search, body }) {
  const upperMethod = String(method || 'GET').toUpperCase();
  const params = new URLSearchParams(search || '');

  if (reqPath === '/api/extension/work-logs' && upperMethod === 'GET') {
    return { status: 200, data: listExtensionWorkLogs(userId) };
  }

  if (reqPath === '/api/work-logs') {
    if (upperMethod === 'GET') {
      return {
        status: 200,
        data: listSavedWorkLogs(userId, {
          page: params.get('page'),
          state: params.get('state'),
          category: params.get('category'),
          q: params.get('q'),
          project: params.get('project'),
          sourceScope: params.get('sourceScope')
        })
      };
    }
    if (upperMethod === 'POST') {
      return { status: 201, data: createSavedWorkLog(userId, body) };
    }
  }

  if (reqPath === '/api/work-logs/current' && upperMethod === 'PUT') {
    return { status: 200, data: saveWorkspaceWorkLog(userId, body) };
  }

  const idMatch = reqPath.match(/^\/api\/work-logs\/([^/]+)$/);
  if (idMatch) {
    const id = decodeURIComponent(idMatch[1]);
    if (upperMethod === 'GET') return { status: 200, data: getSavedWorkLog(userId, id) };
    if (upperMethod === 'PUT') return { status: 200, data: updateSavedWorkLog(userId, id, body) };
    if (upperMethod === 'PATCH') return { status: 200, data: archiveSavedWorkLog(userId, id, body) };
    if (upperMethod === 'DELETE') return { status: 200, data: deleteSavedWorkLog(userId, id, body) };
  }

  throw new LocalDbError('지원하지 않는 로컬 저장 요청입니다.', 404, 'NOT_FOUND');
}

// ---------------------------------------------------------------------------
// PostgREST Compatibility Adapter (intercepts direct supabase.from('work_logs') / rpc)
// ---------------------------------------------------------------------------

function parseEqFilter(value) {
  if (!value) return undefined;
  if (value.startsWith('eq.')) return value.slice(3);
  return undefined;
}

function parseInFilter(value) {
  if (!value || !value.startsWith('in.(') || !value.endsWith(')')) return undefined;
  return value.slice(4, -1).split(',').map(v => v.trim().replace(/^"|"$/g, '')).filter(Boolean);
}

export function handlePostgrestRequest(userId, { method, path: reqPath, search, accept, body }) {
  const upperMethod = String(method || 'GET').toUpperCase();
  const params = new URLSearchParams(search || '');
  const wantsObject = String(accept || '').includes('application/vnd.pgrst.object+json');

  if (reqPath === '/rest/v1/work_logs') {
    if (upperMethod === 'GET') {
      const category = parseEqFilter(params.get('category'));
      const categories = parseInFilter(params.get('category'));
      const scopeKey = parseEqFilter(params.get('scope_key'));
      const orderParam = params.get('order') || '';
      const orderBy = orderParam.startsWith('created_at') ? 'created_at' : 'updated_at';
      const ascending = orderParam.includes('.asc');
      const limit = params.has('limit') ? Number(params.get('limit')) : undefined;
      const rows = listDraftWorkLogs(userId, { category, categories, scopeKey, orderBy, ascending, limit });
      if (wantsObject) {
        if (rows.length === 0) {
          return { status: 406, data: { code: 'PGRST116', message: 'The result contains 0 rows', details: '0 rows' } };
        }
        return { status: 200, data: rows[0] };
      }
      return { status: 200, data: rows };
    }
    if (upperMethod === 'POST' || upperMethod === 'PATCH') {
      const rows = upsertDraftWorkLogs(userId, body);
      return { status: 201, data: wantsObject ? (rows[0] || null) : rows };
    }
    if (upperMethod === 'DELETE') {
      const category = parseEqFilter(params.get('category'));
      const scopeKey = parseEqFilter(params.get('scope_key'));
      deleteDraftWorkLogs(userId, { category, scopeKey });
      return { status: 200, data: [] };
    }
  }

  if (reqPath === '/rest/v1/rpc/import_subject_plan_project' && upperMethod === 'POST') {
    return { status: 200, data: importSubjectPlanProject(userId, body) };
  }
  if (reqPath === '/rest/v1/rpc/save_subject_project' && upperMethod === 'POST') {
    return { status: 200, data: saveSubjectProject(userId, body) };
  }
  if (reqPath === '/rest/v1/rpc/copy_subject_work_logs' && upperMethod === 'POST') {
    return { status: 200, data: copySubjectWorkLogs(userId, body) };
  }

  throw new LocalDbError('지원하지 않는 로컬 DB 요청입니다.', 404, 'NOT_FOUND');
}
