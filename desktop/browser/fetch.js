// Bundled only in the installed desktop profile.
(() => {
  const original = window.fetch.bind(window);
  const EXT_ID = '__EXTENSION_ID__';
  const SUPABASE_ORIGIN = '__SUPABASE_ORIGIN__';
  const aiRoutes = new Set([
    '/api/generate',
    '/api/generate/standard',
    '/api/polish',
    '/api/polish/subject-overlap',
    '/api/subject-plan/parse'
  ]);
  const localPostgrestPaths = new Set([
    '/rest/v1/work_logs',
    '/rest/v1/saved_work_logs',
    '/rest/v1/subject_projects',
    '/rest/v1/subject_project_saved_logs',
    '/rest/v1/rpc/import_subject_plan_project',
    '/rest/v1/rpc/copy_subject_work_logs',
    '/rest/v1/rpc/save_subject_project'
  ]);

  function bytesToBase64(bytes) {
    const chunks = [];
    for (let i = 0; i < bytes.length; i += 24576) {
      chunks.push(btoa(String.fromCharCode(...bytes.subarray(i, i + 24576))));
    }
    return chunks.join('');
  }

  function isLocalApiRoute(url) {
    if (url.origin !== location.origin) return false;
    return url.pathname === '/api/work-logs'
      || url.pathname.startsWith('/api/work-logs/')
      || url.pathname === '/api/extension/work-logs';
  }

  function isLocalPostgrestRoute(url) {
    if (!SUPABASE_ORIGIN || url.origin !== SUPABASE_ORIGIN) return false;
    return localPostgrestPaths.has(url.pathname);
  }

  function callDesktopDb(payload, signal) {
    return new Promise((resolve, reject) => {
      const port = chrome.runtime.connect(EXT_ID, { name: 'desktop-local-db' });
      const abort = () => {
        port.disconnect();
        reject(new DOMException('취소했습니다.', 'AbortError'));
      };
      const cleanup = () => signal?.removeEventListener('abort', abort);
      port.onDisconnect.addListener(() => {
        cleanup();
        reject(new Error('로컬 보안 DB 연결이 종료되었습니다.'));
      });
      port.onMessage.addListener((message) => {
        cleanup();
        resolve(message);
        port.disconnect();
      });
      if (signal) {
        signal.addEventListener('abort', abort, { once: true });
        if (signal.aborted) { abort(); return; }
      }
      port.postMessage(payload);
    });
  }

  window.fetch = async function (input, init) {
    const url = new URL(input instanceof Request ? input.url : input, location.href);
    const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();

    // 1. Student records API & PostgREST -> always local encrypted SQLite (fail-closed)
    if (isLocalApiRoute(url) || isLocalPostgrestRoute(url)) {
      const req = new Request(input, init);
      try {
        let body = '';
        if (method !== 'GET' && method !== 'HEAD') {
          const bytes = new Uint8Array(await req.arrayBuffer());
          if (bytes.length > 15 * 1024 * 1024) throw new Error('저장 데이터 크기가 너무 큽니다.');
          if (bytes.length > 0) body = bytesToBase64(bytes);
        }
        const packet = await callDesktopDb({
          action: isLocalApiRoute(url) ? 'local-api' : 'local-postgrest',
          method,
          path: url.pathname,
          search: url.search,
          accept: req.headers.get('accept') || '',
          authorization: req.headers.get('authorization') || '',
          body
        }, req.signal);
        return Response.json(packet.data ?? {}, {
          status: packet.status || 500,
          headers: { 'Cache-Control': 'no-store' }
        });
      } catch (error) {
        if (req.signal.aborted) throw error;
        return Response.json(
          { error: error?.message || '로컬 보안 DB에 연결하지 못했습니다. 클라우드로 전송하지 않고 중단했습니다.', code: 'LOCAL_DB_UNAVAILABLE' },
          { status: 503 }
        );
      }
    }

    // 2. AI generation routes -> local CLI provider OR web free-credit API
    if (method !== 'POST' || url.origin !== location.origin || !aiRoutes.has(url.pathname)) {
      return original(input, init);
    }

    const req = new Request(input, init);
    try {
      const port = chrome.runtime.connect(EXT_ID, { name: 'desktop-generation' });
      const packet = await new Promise((resolve, reject) => {
        const abort = () => { port.disconnect(); reject(new DOMException('취소했습니다.', 'AbortError')); };
        const cleanup = () => req.signal.removeEventListener('abort', abort);
        port.onDisconnect.addListener(() => { cleanup(); reject(Error('설치판 AI 연결이 종료되었습니다.')); });
        port.onMessage.addListener(async (message) => {
          if (message.mode === 'local') {
            try {
              const bytes = new Uint8Array(await req.clone().arrayBuffer());
              if (bytes.length > 21 * 1024 * 1024) throw Error('입력 파일이 너무 큽니다.');
              port.postMessage({
                path: url.pathname,
                body: bytesToBase64(bytes),
                contentType: req.headers.get('content-type'),
                authorization: req.headers.get('authorization') || ''
              });
            } catch (error) { cleanup(); reject(error); port.disconnect(); }
          } else { cleanup(); resolve(message); port.disconnect(); }
        });
        req.signal.addEventListener('abort', abort, { once: true });
        if (req.signal.aborted) abort();
      });

      if (packet.mode === 'web') {
        // Free-credit server API call: validate archived lock locally, then strip local workLogId
        let forwardInput = input;
        let forwardInit = init;
        const contentType = req.headers.get('content-type') || '';
        if (contentType.includes('application/json') && url.pathname !== '/api/subject-plan/parse') {
          const text = await req.clone().text();
          try {
            const parsed = JSON.parse(text);
            if (parsed && typeof parsed === 'object' && parsed.workLogId) {
              const check = await callDesktopDb({
                action: 'assert-editable-work-log',
                workLogId: parsed.workLogId,
                authorization: req.headers.get('authorization') || ''
              }, req.signal);
              if (check.status && check.status >= 400) {
                return Response.json(check.data || { error: '보관된 작업은 수정할 수 없습니다.' }, { status: check.status });
              }
              delete parsed.workLogId;
              const nextHeaders = new Headers(req.headers);
              nextHeaders.delete('content-length');
              forwardInput = url.toString();
              forwardInit = {
                method: 'POST',
                headers: nextHeaders,
                body: JSON.stringify(parsed),
                signal: req.signal
              };
            }
          } catch { /* Non-JSON or unchanged body. */ }
        }
        const webResponse = await original(forwardInput, forwardInit);
        if (webResponse.status === 402) {
          try {
            const cloned = await webResponse.clone().json();
            if (cloned?.code === 'CREDIT_INSUFFICIENT') {
              window.postMessage({ type: 'FORTEACHER_CREDIT_EXHAUSTED' }, location.origin);
            }
          } catch { /* Ignore parse error. */ }
        }
        return webResponse;
      }

      return Response.json(packet.data, { status: packet.status });
    } catch (error) {
      if (req.signal.aborted) throw error;
      return Response.json({ error: error.message || '설치판 AI에 연결하지 못했습니다.' }, { status: 503 });
    }
  };
})();
