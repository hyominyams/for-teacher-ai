import http from 'node:http';
import { setTimeout as delay } from 'node:timers/promises';

export const NEXT_STARTUP_TIMEOUT_MS = 120_000;

function probeLocalPage(url, timeout, signal) {
  return new Promise(resolve => {
    // This readiness probe goes directly to loopback, including on PCs using a proxy.
    const req = http.get(url, { agent: false, signal, timeout }, res => {
      res.destroy();
      resolve(res.statusCode >= 200 && res.statusCode < 300);
    });
    req.on('timeout', () => req.destroy());
    req.on('error', () => resolve(false));
  });
}

export async function waitForNextStartup(child, url, { timeoutMs = NEXT_STARTUP_TIMEOUT_MS, retryMs = 350 } = {}) {
  const deadline = Date.now() + timeoutMs;
  const abort = new AbortController();
  let failure;
  const onError = error => { failure = error; abort.abort(); };
  const onExit = (code, signal) => onError(new Error(`작업실 화면 서버가 종료되었습니다 (코드 ${code ?? signal}).`));
  child.once('error', onError);
  child.once('exit', onExit);
  try {
    if (child.exitCode != null || child.signalCode != null) onExit(child.exitCode, child.signalCode);
    while (!failure && Date.now() < deadline) {
      if (await probeLocalPage(url, Math.max(1, Math.min(2000, deadline - Date.now())), abort.signal) && !failure) return;
      if (!failure) await delay(Math.min(retryMs, Math.max(0, deadline - Date.now())), undefined, { signal: abort.signal });
    }
    throw failure || new Error('작업실 화면 서버가 제한 시간 안에 응답하지 않았습니다.');
  } catch (error) {
    throw failure || error;
  } finally {
    child.removeListener('error', onError);
    child.removeListener('exit', onExit);
  }
}
