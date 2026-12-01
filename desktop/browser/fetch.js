// Bundled only in the installed desktop profile.
(() => {
  const original = window.fetch.bind(window);
  const routes = new Set(['/api/generate','/api/generate/standard','/api/polish','/api/polish/subject-overlap','/api/subject-plan/parse']);
  window.fetch = async function(input, init) {
    const url = new URL(input instanceof Request ? input.url : input, location.href);
    const method = init?.method ?? (input instanceof Request ? input.method : 'GET');
    if (method.toUpperCase() !== 'POST' || url.origin !== location.origin || !routes.has(url.pathname)) return original(input, init);
    const req = new Request(input,init);
    try {
      const port = chrome.runtime.connect('__EXTENSION_ID__',{name:'desktop-generation'});
      const packet = await new Promise((resolve,reject) => {
        const abort = () => { port.disconnect(); reject(new DOMException('취소했습니다.','AbortError')); };
        const cleanup = () => req.signal.removeEventListener('abort',abort);
        port.onDisconnect.addListener(() => { cleanup(); reject(Error('설치판 AI 연결이 종료되었습니다.')); });
        port.onMessage.addListener(async message => {
          if (message.mode === 'local') {
            try {
              const bytes = new Uint8Array(await req.arrayBuffer());
              if (bytes.length > 21*1024*1024) throw Error('입력 파일이 너무 큽니다.');
              const chunks = [];
              for (let i=0;i<bytes.length;i+=24576) chunks.push(btoa(String.fromCharCode(...bytes.subarray(i,i+24576))));
              port.postMessage({path:url.pathname,body:chunks.join(''),contentType:req.headers.get('content-type'),authorization:req.headers.get('authorization') || ''});
            } catch (error) { cleanup(); reject(error); port.disconnect(); }
          } else { cleanup(); resolve(message); port.disconnect(); }
        });
        req.signal.addEventListener('abort',abort,{once:true});
        if (req.signal.aborted) abort();
      });
      if (packet.mode === 'web') return original(input,init);
      return Response.json(packet.data,{status:packet.status});
    } catch (error) {
      if (req.signal.aborted) throw error;
      return Response.json({error:error.message || '설치판 AI에 연결하지 못했습니다.'},{status:503});
    }
  };
})();
