import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { resetMasterKeyCache } from './crypto-key.mjs';
import {
  assertEditableLocalWorkLog,
  closeLocalDb,
  exportEncryptedBackup,
  getLocalDbStats,
  handleLocalApiRequest,
  handlePostgrestRequest,
  importEncryptedBackup,
  LocalDbError
} from './local-db.mjs';

const USER_A = '11111111-1111-4111-8111-111111111111';
const USER_B = '22222222-2222-4222-8222-222222222222';

function makeBehaviorData(text = '수업에 성실하게 참여함.') {
  return {
    studentCount: 2,
    charLimits: { behavior: 300, subject: 300, creative: 300, docs: 500 },
    students: [
      { id: 1, name: '홍길동', selectedKeywords: ['성실함'], customKeywords: [], participatedEvents: [], officerRole: '임원아님', officerPeriod: '', subjectData: { assessments: [], individualNote: '' }, aiResult: text, isGenerating: false, isEditable: true, selected: false },
      { id: 2, name: '김영희', selectedKeywords: ['배려'], customKeywords: [], participatedEvents: [], officerRole: '임원아님', officerPeriod: '', subjectData: { assessments: [], individualNote: '' }, aiResult: '', isGenerating: false, isEditable: false, selected: false }
    ]
  };
}

function makeSubjectData(subjectName, text = '핵심 개념을 정확히 이해함.') {
  return {
    studentCount: 1,
    charLimits: { behavior: 300, subject: 300, creative: 300, docs: 500 },
    globalConfig: {
      schoolLevel: 'elementary',
      grade: '5',
      subjectName,
      assessments: [{ id: 'a1', area: '읽기', standard: '글의 중심 내용을 파악한다.', competency: '의사소통', criteriaHigh: '잘함', criteriaMid: '보통', criteriaLow: '노력' }]
    },
    students: [
      { id: 1, name: '이철수', selectedKeywords: [], customKeywords: [], participatedEvents: [], officerRole: '임원아님', officerPeriod: '', subjectData: { assessments: [{ assessmentId: 'a1', level: '상' }], individualNote: '발표 우수' }, aiResult: text, isGenerating: false, isEditable: true, selected: false }
    ]
  };
}

describe('Desktop Encrypted Local SQLite DB', () => {
  let tempDir;

  before(() => {
    tempDir = mkdtempSync(path.join(tmpdir(), 'ftai-local-db-test-'));
    process.env.FORTEACHER_LOCAL_DB_DIR = tempDir;
    resetMasterKeyCache();
    closeLocalDb();
  });

  after(() => {
    closeLocalDb();
    resetMasterKeyCache();
    delete process.env.FORTEACHER_LOCAL_DB_DIR;
    rmSync(tempDir, { recursive: true, force: true });
  });

  it('encrypts student names and records at rest inside records.db', () => {
    const upsertRes = handlePostgrestRequest(USER_A, {
      method: 'POST',
      path: '/rest/v1/work_logs',
      search: '?on_conflict=user_id,category,scope_key',
      body: {
        user_id: USER_A,
        category: 'behavior',
        scope_key: 'default',
        scope_label: null,
        data: makeBehaviorData('암호화테스트문장_비밀기록_9988'),
        schema_version: 2
      }
    });
    assert.equal(upsertRes.status, 201);

    const dbBytes = readFileSync(path.join(tempDir, 'records.db'));
    assert.equal(dbBytes.includes(Buffer.from('홍길동')), false, 'Student name must never appear in plaintext');
    assert.equal(dbBytes.includes(Buffer.from('암호화테스트문장_비밀기록_9988')), false, 'Record text must never appear in plaintext');
  });

  it('handles maybeSingle PostgREST semantics and unified workspace save/conflict/archive lifecycle', () => {
    const missing = handlePostgrestRequest(USER_A, {
      method: 'GET',
      path: '/rest/v1/work_logs',
      search: '?category=eq.creative&scope_key=eq.default',
      accept: 'application/vnd.pgrst.object+json'
    });
    assert.equal(missing.status, 406);
    assert.equal(missing.data.code, 'PGRST116');

    const logId = randomUUID();
    const firstSave = handleLocalApiRequest(USER_A, {
      method: 'PUT',
      path: '/api/work-logs/current',
      body: {
        id: logId,
        category: 'behavior',
        title: '1학기 행동특성',
        source_scope_key: 'default',
        data: makeBehaviorData('첫 번째 저장 문장'),
        revision: null,
        expectedTarget: null
      }
    });
    assert.equal(firstSave.status, 200);
    assert.equal(firstSave.data.revision, 1);
    assert.equal(firstSave.data.completed_count, 1);

    // Retry same write with old expectedTarget=null is idempotent
    const retrySave = handleLocalApiRequest(USER_A, {
      method: 'PUT',
      path: '/api/work-logs/current',
      body: {
        id: logId,
        category: 'behavior',
        title: '1학기 행동특성',
        source_scope_key: 'default',
        data: makeBehaviorData('첫 번째 저장 문장'),
        revision: null,
        expectedTarget: null
      }
    });
    assert.equal(retrySave.status, 200);
    assert.equal(retrySave.data.revision, 1);

    // Update existing saved log via current endpoint
    const secondSave = handleLocalApiRequest(USER_A, {
      method: 'PUT',
      path: '/api/work-logs/current',
      body: {
        id: logId,
        category: 'behavior',
        title: '1학기 행동특성 최종',
        source_scope_key: 'default',
        data: makeBehaviorData('수정된 저장 문장'),
        revision: 1,
        expectedTarget: { id: logId, revision: 1, title: '1학기 행동특성' }
      }
    });
    assert.equal(secondSave.status, 200);
    assert.equal(secondSave.data.revision, 2);

    // Extension / built-in NEIS API reads the latest local saved log
    const extRes = handleLocalApiRequest(USER_A, {
      method: 'GET',
      path: '/api/extension/work-logs'
    });
    assert.equal(extRes.status, 200);
    assert.equal(extRes.data.logs[0].scope_label, '1학기 행동특성 최종');
    assert.equal(extRes.data.logs[0].data.students[0].aiResult, '수정된 저장 문장');

    // User isolation: User B cannot read or modify User A's record
    assert.throws(
      () => handleLocalApiRequest(USER_B, { method: 'GET', path: `/api/work-logs/${logId}` }),
      (err) => err instanceof LocalDbError && err.status === 404
    );

    // Archive locks further edits and AI regeneration
    const archived = handleLocalApiRequest(USER_A, {
      method: 'PATCH',
      path: `/api/work-logs/${logId}`,
      body: { action: 'archive', revision: 2 }
    });
    assert.equal(archived.status, 200);
    assert.ok(archived.data.archived_at);

    assert.throws(
      () => assertEditableLocalWorkLog(USER_A, logId),
      (err) => err instanceof LocalDbError && err.status === 409 && err.code === 'WORK_LOG_ARCHIVED'
    );
  });

  it('supports subject plan import, project copy, and encrypted backup/restore', () => {
    const projectId = randomUUID();
    const importRes = handlePostgrestRequest(USER_A, {
      method: 'POST',
      path: '/rest/v1/rpc/import_subject_plan_project',
      body: {
        p_id: projectId,
        p_title: '5학년 1학기 평가계획',
        p_drafts: [
          { scope_key: 'kor', scope_label: '국어', data: makeSubjectData('국어', '국어 독해력이 뛰어남.') },
          { scope_key: 'math', scope_label: '수학', data: makeSubjectData('수학', '수학 문제 해결력이 우수함.') }
        ]
      }
    });
    assert.equal(importRes.status, 200);
    assert.equal(importRes.data, projectId);

    const copyProjectId = randomUUID();
    const currentId = randomUUID();
    const copyRes = handlePostgrestRequest(USER_A, {
      method: 'POST',
      path: '/rest/v1/rpc/copy_subject_work_logs',
      body: {
        p_id: copyProjectId,
        p_current_id: currentId,
        p_title: '5학년 1학기 제출본',
        p_scope_key: 'kor',
        p_source_project_id: projectId,
        p_source_log_id: null,
        p_current_data: makeSubjectData('국어', '국어 최종 문장.'),
        p_current_title: '국어 최종'
      }
    });
    assert.equal(copyRes.status, 200);
    assert.equal(copyRes.data, 2);

    const listProj = handleLocalApiRequest(USER_A, {
      method: 'GET',
      path: '/api/work-logs',
      search: `?project=${copyProjectId}&category=subject&state=editable`
    });
    assert.equal(listProj.data.total, 2);
    assert.equal(listProj.data.logs[0].project.title, '5학년 1학기 제출본');

    // Encrypted backup & restore into another user/clean state
    const backup = exportEncryptedBackup(USER_A, 'secret-pass-2026');
    assert.equal(backup.format, 'forteacher-local-backup-v1');
    assert.throws(() => importEncryptedBackup(USER_B, backup, 'wrong-pass'), /비밀번호/);

    const restored = importEncryptedBackup(USER_B, backup, 'secret-pass-2026');
    assert.ok(restored.importedSaved >= 2);
    assert.ok(restored.importedProjects >= 2);

    const stats = getLocalDbStats(USER_A);
    assert.ok(stats.savedCount >= 2);
    assert.ok(stats.archivedCount >= 1);
  });
});
