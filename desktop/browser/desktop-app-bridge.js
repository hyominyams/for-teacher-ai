// Bundled only in the installed desktop profile (ISOLATED world on app origin).
(() => {
  let lastToken = null;

  function readSupabaseSession() {
    try {
      for (let i = 0; i < localStorage.length; i += 1) {
        const key = localStorage.key(i);
        if (!key || !/^sb-[a-z0-9-]+-auth-token$/i.test(key)) continue;
        const raw = localStorage.getItem(key);
        if (!raw) continue;
        const parsed = JSON.parse(raw);
        const session = parsed?.access_token ? parsed : parsed?.currentSession?.access_token ? parsed.currentSession : null;
        if (session?.access_token && session?.user?.id) return session;
      }
    } catch { /* Ignore storage access errors. */ }
    return null;
  }

  function syncSession() {
    const session = readSupabaseSession();
    const token = session?.access_token || '';
    if (token === lastToken) return;
    lastToken = token;
    if (session) {
      chrome.runtime.sendMessage({ type: 'desktop-sync-session', session }).catch(() => {});
    } else {
      chrome.runtime.sendMessage({ type: 'desktop-sync-session', clear: true }).catch(() => {});
    }
  }

  syncSession();
  window.addEventListener('storage', syncSession);
  setInterval(syncSession, 4000);

  // Credit exhaustion -> one-click switch to personal AI subscription
  function showCreditSwitchBanner() {
    if (document.getElementById('ft-desktop-credit-banner')) return;
    const banner = document.createElement('aside');
    banner.id = 'ft-desktop-credit-banner';
    banner.setAttribute('role', 'alert');
    banner.style.cssText = [
      'position:fixed;right:20px;bottom:20px;z-index:2147483640;width:min(380px,calc(100vw - 32px))',
      'background:#ffffff;color:#0f172a;border:1px solid #bae6fd;border-radius:18px;padding:16px 18px',
      'box-shadow:0 18px 42px rgba(15,23,42,0.18);font-family:system-ui,-apple-system,"Malgun Gothic",sans-serif'
    ].join(';');
    banner.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px">
        <div>
          <p style="margin:0;font-size:12px;font-weight:800;color:#0369a1">포티처AI 설치판</p>
          <h3 style="margin:4px 0 0;font-size:15px;font-weight:800;line-height:1.35">무료 크레딧을 모두 사용했습니다</h3>
          <p style="margin:6px 0 0;font-size:12.5px;line-height:1.5;color:#475569">
            본인 AI 구독 계정으로 전환하면 지금 작성 중인 기록에서 바로 이어서 생성할 수 있습니다.
          </p>
        </div>
        <button type="button" data-close aria-label="닫기" style="border:0;background:transparent;font-size:18px;cursor:pointer;color:#64748b;line-height:1;padding:2px">×</button>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px;margin-top:12px">
        <button type="button" data-provider="codex" style="height:34px;border-radius:10px;border:1px solid #cbd5e1;background:#f8fafc;font-size:12px;font-weight:700;cursor:pointer;color:#0f172a">ChatGPT</button>
        <button type="button" data-provider="agy" style="height:34px;border-radius:10px;border:1px solid #cbd5e1;background:#f8fafc;font-size:12px;font-weight:700;cursor:pointer;color:#0f172a">Antigravity</button>
        <button type="button" data-provider="claude" style="height:34px;border-radius:10px;border:1px solid #cbd5e1;background:#f8fafc;font-size:12px;font-weight:700;cursor:pointer;color:#0f172a">Claude</button>
      </div>
      <div style="display:flex;align-items:center;justify-content:space-between;margin-top:10px;gap:8px">
        <span data-msg style="font-size:11.5px;color:#0f766e;font-weight:700"></span>
        <button type="button" data-settings style="border:0;background:#164259;color:#fff;border-radius:10px;padding:7px 12px;font-size:12px;font-weight:700;cursor:pointer">AI 계정 설정 열기</button>
      </div>
    `;
    banner.querySelector('[data-close]').onclick = () => banner.remove();
    banner.querySelector('[data-settings]').onclick = () => {
      chrome.runtime.sendMessage({ type: 'open-desktop-settings', section: 'account' }).catch(() => {});
    };
    const msgEl = banner.querySelector('[data-msg]');
    for (const btn of banner.querySelectorAll('[data-provider]')) {
      btn.onclick = async () => {
        const provider = btn.getAttribute('data-provider');
        const label = btn.textContent;
        const res = await chrome.runtime.sendMessage({ type: 'desktop-set-provider', provider }).catch(() => null);
        if (res?.ok) {
          msgEl.textContent = `${label} 계정으로 전환했습니다. 생성을 다시 눌러주세요.`;
        }
      };
    }
    document.body.appendChild(banner);
  }

  window.addEventListener('message', (event) => {
    if (event.origin !== location.origin || event.source !== window) return;
    if (event.data?.type === 'FORTEACHER_CREDIT_EXHAUSTED') {
      showCreditSwitchBanner();
    }
  });

  // Compact desktop security status & quick NEIS launch pill inside /app pages
  function mountDesktopDock() {
    if (!location.pathname.startsWith('/app')) {
      document.getElementById('ft-desktop-dock')?.remove();
      return;
    }
    if (document.getElementById('ft-desktop-dock')) return;
    const dock = document.createElement('div');
    dock.id = 'ft-desktop-dock';
    dock.style.cssText = [
      'position:fixed;left:16px;bottom:16px;z-index:2147483000;display:flex;align-items:center;gap:6px',
      'background:rgba(255,255,255,0.94);backdrop-filter:blur(10px);border:1px solid #bae6fd;border-radius:999px',
      'padding:5px 8px 5px 12px;box-shadow:0 8px 24px rgba(22,66,89,0.12);font-family:system-ui,-apple-system,"Malgun Gothic",sans-serif'
    ].join(';');
    dock.innerHTML = `
      <span style="display:inline-flex;align-items:center;gap:6px;font-size:11.5px;font-weight:750;color:#164259">
        <span style="width:7px;height:7px;border-radius:999px;background:#0f766e;display:inline-block"></span>
        로컬 암호화 DB 보호 중
      </span>
      <button type="button" data-neis style="border:0;background:#0f766e;color:#fff;border-radius:999px;padding:5px 11px;font-size:11.5px;font-weight:750;cursor:pointer">나이스 붙여넣기</button>
      <button type="button" data-db style="border:1px solid #cbd5e1;background:#fff;color:#334155;border-radius:999px;padding:4px 10px;font-size:11.5px;font-weight:700;cursor:pointer">설정·백업</button>
    `;
    dock.querySelector('[data-neis]').onclick = () => {
      const params = new URLSearchParams(location.search);
      const logId = params.get('log') || '';
      const match = location.pathname.match(/^\/app\/workspace\/(behavior|subject|creative)/);
      const category = match ? match[1] : 'behavior';
      chrome.runtime.sendMessage({ type: 'desktop-open-neis-workspace', logId, category }).catch(() => {});
    };
    dock.querySelector('[data-db]').onclick = () => {
      chrome.runtime.sendMessage({ type: 'open-desktop-settings', section: 'local-db' }).catch(() => {});
    };
    document.body.appendChild(dock);
  }

  new MutationObserver(() => {
    syncSession();
    mountDesktopDock();
  }).observe(document.documentElement, { childList: true, subtree: true });
  mountDesktopDock();
})();
