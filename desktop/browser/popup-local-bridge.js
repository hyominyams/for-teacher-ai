// Loaded before popup.js in the installed desktop profile so the popup also uses the encrypted local DB.
(() => {
  const original = window.fetch.bind(window);
  window.fetch = async function (input, init) {
    const url = new URL(input instanceof Request ? input.url : input, location.href);
    const appOrigin = globalThis.FORTEACHER_EXTENSION_CONFIG?.appOrigin || '';
    if (
      appOrigin &&
      url.origin === appOrigin &&
      (url.pathname === '/api/work-logs' || url.pathname.startsWith('/api/work-logs/') || url.pathname === '/api/extension/work-logs')
    ) {
      const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
      let body = null;
      if (init?.body && typeof init.body === 'string') {
        try { body = JSON.parse(init.body); } catch { body = null; }
      }
      const res = await chrome.runtime.sendMessage({
        type: 'desktop-local-api',
        method,
        path: url.pathname,
        search: url.search,
        body
      }).catch(() => ({ ok: false, status: 503, data: { error: '로컬 보안 DB에 연결하지 못했습니다.' } }));
      return Response.json(res?.data ?? {}, { status: res?.status || 503 });
    }
    return original(input, init);
  };
})();
