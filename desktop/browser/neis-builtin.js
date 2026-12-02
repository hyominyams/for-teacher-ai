// Built-in NEIS launcher injected automatically on *.neis.go.kr in the installed desktop app.
(() => {
  if (window !== window.top || window.__forTeacherDesktopNeisLauncherLoaded) return;
  window.__forTeacherDesktopNeisLauncherLoaded = true;

  let currentCategory = 'behavior';
  let entries = [];
  let selectedEntryKey = '';
  let selectedLogId = '';
  let drawerOpen = false;
  let busy = false;

  const host = document.createElement('div');
  host.id = 'forteacher-desktop-neis-root';
  host.style.cssText = 'position:fixed;right:20px;bottom:20px;z-index:2147483645;font-family:"Pretendard","Malgun Gothic",system-ui,sans-serif';
  const shadow = host.attachShadow({ mode: 'open' });
  shadow.innerHTML = `
    <style>
      * { box-sizing: border-box; }
      .fab {
        display: inline-flex; align-items: center; gap: 8px;
        height: 44px; padding: 0 16px; border: 1px solid #0e7490; border-radius: 999px;
        background: #164259; color: #fff; font: 700 13px/1 inherit; cursor: pointer;
        box-shadow: 0 12px 30px rgba(22, 66, 89, 0.28);
      }
      .fab:hover { background: #1d536f; }
      .dot { width: 8px; height: 8px; border-radius: 999px; background: #38bdf8; }
      .drawer {
        width: min(370px, calc(100vw - 32px)); background: #ffffff; color: #0f172a;
        border: 1px solid #cbd5e1; border-radius: 16px; overflow: hidden;
        box-shadow: 0 22px 54px rgba(15, 23, 42, 0.22);
      }
      .head {
        display: flex; align-items: center; justify-content: space-between;
        padding: 13px 16px; background: #164259; color: #fff;
      }
      .head h2 { margin: 0; font-size: 14px; font-weight: 800; letter-spacing: -0.02em; }
      .head small { display: block; margin-top: 2px; font-size: 11px; color: #bae6fd; font-weight: 600; }
      .icon-btn {
        border: 0; background: transparent; color: #fff; font-size: 20px;
        line-height: 1; cursor: pointer; padding: 2px 6px;
      }
      .body { padding: 14px 16px 16px; display: grid; gap: 12px; }
      .tabs { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
      .tab {
        height: 34px; border-radius: 10px; border: 1px solid #cbd5e1; background: #f8fafc;
        color: #334155; font: 700 12px/1 inherit; cursor: pointer;
      }
      .tab.active { border-color: #164259; background: #e0f2fe; color: #0c4a6e; }
      .field { display: grid; gap: 5px; }
      .field label { font-size: 11.5px; font-weight: 700; color: #475569; }
      select, input {
        width: 100%; height: 38px; padding: 0 10px; border-radius: 10px;
        border: 1px solid #cbd5e1; background: #fff; color: #0f172a; font: 600 12.5px/1 inherit;
      }
      .subject-chips { display: flex; flex-wrap: wrap; gap: 6px; }
      .chip {
        padding: 6px 10px; border-radius: 999px; border: 1px solid #cbd5e1; background: #f8fafc;
        color: #334155; font: 700 11.5px/1 inherit; cursor: pointer;
      }
      .chip.active { border-color: #0f766e; background: #0f766e; color: #fff; }
      .status { margin: 0; font-size: 12px; line-height: 1.45; color: #475569; min-height: 18px; }
      .status.error { color: #b91c1c; }
      .actions { display: grid; grid-template-columns: 1fr auto; gap: 8px; }
      .btn {
        height: 40px; padding: 0 14px; border-radius: 10px; border: 1px solid #cbd5e1;
        background: #fff; color: #0f172a; font: 800 13px/1 inherit; cursor: pointer;
      }
      .btn.primary { border-color: #0f766e; background: #0f766e; color: #fff; }
      .btn:disabled { opacity: 0.55; cursor: not-allowed; }
      [hidden] { display: none !important; }
    </style>
    <button type="button" class="fab" id="fab">
      <span class="dot" aria-hidden="true"></span>
      <span>포티처AI 나이스 입력</span>
    </button>
    <section class="drawer" id="drawer" hidden>
      <div class="head">
        <div>
          <h2>포티처AI 나이스 입력</h2>
          <small id="accountInfo">내 PC 로컬 보안 DB 연동</small>
        </div>
        <button type="button" class="icon-btn" id="closeBtn" aria-label="접기">×</button>
      </div>
      <div class="body">
        <div class="tabs" role="tablist">
          <button type="button" class="tab active" data-cat="behavior">행동특성</button>
          <button type="button" class="tab" data-cat="subject">교과세특</button>
          <button type="button" class="tab" data-cat="creative">창체활동</button>
        </div>
        <div class="field">
          <label for="logSelect">내 PC 저장본 선택</label>
          <select id="logSelect"></select>
        </div>
        <div class="field" id="subjectWrap" hidden>
          <label>과목 선택</label>
          <div class="subject-chips" id="subjectChips"></div>
        </div>
        <div class="field">
          <label for="delayInput">입력 간격 (ms)</label>
          <input id="delayInput" type="number" min="0" max="2000" step="50" value="300" />
        </div>
        <p class="status" id="status" role="status"></p>
        <div class="actions">
          <button type="button" class="btn primary" id="openPanelBtn">나이스 붙여넣기 패널 열기</button>
          <button type="button" class="btn" id="refreshBtn">새로고침</button>
        </div>
      </div>
    </section>
  `;

  const fab = shadow.getElementById('fab');
  const drawer = shadow.getElementById('drawer');
  const closeBtn = shadow.getElementById('closeBtn');
  const accountInfo = shadow.getElementById('accountInfo');
  const logSelect = shadow.getElementById('logSelect');
  const subjectWrap = shadow.getElementById('subjectWrap');
  const subjectChips = shadow.getElementById('subjectChips');
  const delayInput = shadow.getElementById('delayInput');
  const statusEl = shadow.getElementById('status');
  const openPanelBtn = shadow.getElementById('openPanelBtn');
  const refreshBtn = shadow.getElementById('refreshBtn');
  const tabs = [...shadow.querySelectorAll('.tab')];

  function setStatus(text, isError = false) {
    statusEl.textContent = text;
    statusEl.classList.toggle('error', isError);
  }

  function setOpen(open) {
    drawerOpen = open;
    drawer.hidden = !open;
    fab.hidden = open;
    if (open) void loadLogs();
  }

  function renderSubjects() {
    const entry = entries.find(e => e.key === selectedEntryKey);
    if (entry?.type === 'project' && entry.logs?.length) {
      subjectWrap.hidden = false;
      if (!entry.logs.some(l => l.id === selectedLogId)) selectedLogId = entry.logs[0].id;
      subjectChips.replaceChildren(...entry.logs.map((log) => {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'chip' + (log.id === selectedLogId ? ' active' : '');
        chip.textContent = `${log.subject_name || log.title} (${log.completed_count || 0}명)`;
        chip.onclick = () => { selectedLogId = log.id; renderSubjects(); };
        return chip;
      }));
    } else {
      subjectWrap.hidden = true;
      subjectChips.replaceChildren();
      selectedLogId = entry?.type === 'log' ? entry.log.id : '';
    }
    openPanelBtn.disabled = busy || !selectedLogId;
  }

  async function loadLogs(preferredLogId = '') {
    busy = true;
    openPanelBtn.disabled = true;
    setStatus('로컬 보안 DB에서 저장본을 불러오는 중…');
    try {
      const res = await chrome.runtime.sendMessage({
        type: 'neis-builtin-list',
        category: currentCategory,
        page: 0
      });
      if (!res?.ok) {
        entries = [];
        logSelect.replaceChildren(new Option('불러올 수 없습니다', ''));
        renderSubjects();
        setStatus(res?.error || '포티처AI 탭에서 먼저 로그인해주세요.', true);
        return;
      }
      accountInfo.textContent = res.email ? `${res.email} · 로컬 암호화 DB` : '내 PC 로컬 보안 DB 연동';
      entries = res.entries || [];
      if (!entries.length) {
        logSelect.replaceChildren(new Option('저장된 기록이 없습니다', ''));
        selectedEntryKey = '';
        selectedLogId = '';
        renderSubjects();
        setStatus('이 영역에 저장된 기록이 없습니다. 작업실에서 [저장] 후 새로고침하세요.');
        return;
      }

      logSelect.replaceChildren(...entries.map((entry) => {
        const label = entry.type === 'project'
          ? `${entry.title} (${entry.logs.length}과목)`
          : `${entry.log.title} (${entry.log.completed_count || 0}명 작성)`;
        return new Option(label, entry.key);
      }));

      const targetLogId = preferredLogId || res.pending?.logId || selectedLogId;
      let matchedEntry = null;
      if (targetLogId) {
        matchedEntry = entries.find(e => (e.type === 'log' ? e.log.id === targetLogId : e.logs.some(l => l.id === targetLogId)));
      }
      selectedEntryKey = matchedEntry ? matchedEntry.key : entries[0].key;
      selectedLogId = matchedEntry ? targetLogId : '';
      logSelect.value = selectedEntryKey;
      renderSubjects();
      setStatus('기록을 선택한 뒤 [나이스 붙여넣기 패널 열기]를 누르세요.');
    } catch (error) {
      setStatus(error?.message || '로컬 DB 조회 중 오류가 발생했습니다.', true);
    } finally {
      busy = false;
      openPanelBtn.disabled = !selectedLogId;
    }
  }

  async function launchOverlay() {
    if (!selectedLogId || busy) return;
    busy = true;
    openPanelBtn.disabled = true;
    setStatus('나이스 입력칸을 확인하는 중…');
    try {
      const res = await chrome.runtime.sendMessage({
        type: 'neis-builtin-open-overlay',
        category: currentCategory,
        logId: selectedLogId,
        delayMs: Number(delayInput.value) || 300
      });
      if (!res?.ok) {
        setStatus(res?.error || '나이스 패널을 열지 못했습니다.', true);
        return;
      }
      setStatus(res.message || '나이스 패널을 열었습니다.');
      // Collapse launcher drawer so the NEIS autofill overlay takes the bottom-right spot cleanly
      setOpen(false);
    } catch (error) {
      setStatus(error?.message || '나이스 패널을 열지 못했습니다.', true);
    } finally {
      busy = false;
      openPanelBtn.disabled = !selectedLogId;
    }
  }

  fab.onclick = () => setOpen(true);
  closeBtn.onclick = () => setOpen(false);
  refreshBtn.onclick = () => void loadLogs();
  openPanelBtn.onclick = () => void launchOverlay();
  logSelect.onchange = () => {
    selectedEntryKey = logSelect.value;
    selectedLogId = '';
    renderSubjects();
  };
  for (const tab of tabs) {
    tab.onclick = () => {
      currentCategory = tab.dataset.cat;
      for (const t of tabs) t.classList.toggle('active', t === tab);
      selectedEntryKey = '';
      selectedLogId = '';
      void loadLogs();
    };
  }

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg?.type === 'FORTEACHER_NEIS_AUTO_LAUNCH') {
      if (['behavior', 'subject', 'creative'].includes(msg.category)) {
        currentCategory = msg.category;
        for (const t of tabs) t.classList.toggle('active', t.dataset.cat === currentCategory);
      }
      setOpen(true);
      void loadLogs(msg.logId || '');
    }
  });

  document.documentElement.appendChild(host);
})();
