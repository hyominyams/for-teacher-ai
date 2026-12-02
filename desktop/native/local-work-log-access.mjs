import { assertEditableLocalWorkLog, LocalDbError, verifyUserToken } from './local-db.mjs';

export class WorkLogAccessError extends Error {
  constructor(message, status, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function workLogUser(req) {
  const { user } = await verifyUserToken(req.headers.get('authorization'));
  return { client: null, user };
}

export function workLogFailure(error, fallback = '저장 요청을 처리하지 못했습니다. 현재 내용을 유지한 채 다시 시도해주세요.') {
  if (error instanceof LocalDbError || error instanceof WorkLogAccessError) {
    return Response.json({ error: error.message, code: error.code }, { status: error.status });
  }
  const message = error && typeof error === 'object' && 'message' in error ? String(error.message) : '';
  if (message.includes('WORK_LOG_ARCHIVED')) return Response.json({ error: '보관된 작업은 수정하거나 AI를 재생성할 수 없습니다.', code: 'WORK_LOG_ARCHIVED' }, { status: 409 });
  if (message.includes('WORK_LOG_CONFLICT')) return Response.json({ error: '다른 창에서 이 기록이 변경되었습니다. 현재 수정 내용은 유지됩니다. 최신 저장본을 확인해주세요.', code: 'WORK_LOG_CONFLICT' }, { status: 409 });
  if (message.includes('WORK_LOG_NOT_FOUND')) return Response.json({ error: '작업로그를 찾을 수 없습니다.', code: 'WORK_LOG_NOT_FOUND' }, { status: 404 });
  return Response.json({ error: fallback, code: 'SAVE_FAILED' }, { status: 500 });
}

export async function assertEditableWorkLog(req, id) {
  if (id === undefined || id === null || id === '') return;
  const { user } = await verifyUserToken(req.headers.get('authorization'));
  assertEditableLocalWorkLog(user.id, id);
}
