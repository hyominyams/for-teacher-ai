(() => {
  const bridge = window.__ftExtensionBridge;
  const listeners = new Set();
  const runtime = { lastError: null };
  // Main seeds storage before resolving; popup init must wait for this handshake.
  const ready = bridge.getInitialSession();
  function call(promise, callback) {
    if (typeof callback !== 'function') return promise;
    promise.then(value => callback(value), error => {
      runtime.lastError = { message: error.message };
      try { callback(); } finally { runtime.lastError = null; }
    });
  }
  bridge.onStorageChanged((changes, area) => {
    for (const listener of listeners) listener(changes, area);
  });
  runtime.sendMessage = (message, callback) => call(bridge.sendRuntimeMessage(message), callback);
  runtime.getURL = resource => new URL(resource, new URL('./', location.href)).href;
  window.chrome = {
    storage: {
      local: {
        get: (keys, callback) => call(ready.then(() => bridge.storageGet(keys)), callback),
        set: (values, callback) => call(ready.then(() => bridge.storageSet(values)), callback),
        remove: (keys, callback) => call(ready.then(() => bridge.storageRemove(keys)), callback)
      },
      onChanged: { addListener: fn => listeners.add(fn), removeListener: fn => listeners.delete(fn) }
    },
    runtime,
    tabs: {
      query: (query, callback) => call(bridge.tabsQuery(query), callback),
      create: (options, callback) => call(bridge.tabsCreate(options), callback)
    },
    scripting: {
      executeScript: (details, callback) => {
        const { func, ...rest } = details;
        return call(bridge.executeScript({ ...rest, func: func.toString() }), callback);
      }
    }
  };
  const originalFetch = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input, location.href);
    const origin = window.FORTEACHER_EXTENSION_CONFIG?.appOrigin;
    if (url.origin !== origin || !(url.pathname === '/api/work-logs' || url.pathname.startsWith('/api/work-logs/') || url.pathname === '/api/extension/work-logs')) {
      return originalFetch(input, init);
    }
    const request = new Request(input, init);
    if (request.signal.aborted) throw new DOMException('Aborted', 'AbortError');
    const result = await bridge.localApiFetch({
      path: url.pathname, search: url.search, method: request.method,
      body: ['GET', 'HEAD'].includes(request.method) ? undefined : await request.text()
    });
    if (request.signal.aborted) throw new DOMException('Aborted', 'AbortError');
    return new Response(result.status === 204 ? null : JSON.stringify(result.data), {
      status: result.status, headers: { 'Content-Type': 'application/json' }
    });
  };
})();
