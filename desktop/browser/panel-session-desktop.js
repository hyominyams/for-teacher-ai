importScripts("config.js", "work-log-records.js");

const PANEL_PREFIX = "neisPanel:";
const SELECTION_PREFIX = "neisUploadLastWorkLog";
const PANEL_LIFETIME = 30 * 60 * 1000;
const EXPIRED = "패널 연결이 끝났습니다. 나이스 입력 패널을 다시 여세요.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const CATEGORIES = new Set(["behavior", "creative", "subject"]);

const DEFAULT_SELECTORS = {
  behavior: [
    ".cl-grid-cell[data-cellindex='3'][aria-label*='행동특성'] .cl-textarea:not(.cl-disabled)",
    ".cl-grid-cell[data-cellindex='3'][aria-label*='종합의견'] .cl-textarea:not(.cl-disabled)",
    ".cl-grid-cell[data-cellindex='3'] .cl-textarea:not(.cl-disabled)"
  ].join(", "),
  creative: [
    ".cl-grid-cell[data-cellindex='3'][aria-label*='특기사항']:not([aria-label*='행동특성']):not([aria-label*='종합의견']) .cl-textarea:not(.cl-disabled)",
    ".cl-grid-cell[data-cellindex='3']:not([aria-label*='행동특성']):not([aria-label*='종합의견']) .cl-textarea:not(.cl-disabled)"
  ].join(", "),
  subject: ".cl-grid-cell[data-cellindex='4'][aria-label*='학기말 종합의견'] .cl-textarea:not(.cl-disabled), .cl-grid-cell[data-cellindex='4'] .cl-textarea:not(.cl-disabled)"
};
const CATEGORY_LABELS = { behavior: "행동특성", subject: "학기말 종합의견", creative: "창의적 체험활동" };

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (sender.id !== chrome.runtime.id) return;
  const handled = [
    "neis-panel-open",
    "neis-panel-read",
    "neis-panel-reset",
    "neis-builtin-list",
    "neis-builtin-open-overlay"
  ];
  if (!handled.includes(message?.type)) return;
  handleMessage(message, sender).then(
    data => reply({ ok: true, ...data }),
    error => reply({ ok: false, error: error.message })
  );
  return true;
});

chrome.tabs.onRemoved.addListener(tabId => {
  void chrome.storage.session.remove(PANEL_PREFIX + tabId).catch(() => {});
});

async function getAccount() {
  const { forteacherSession, forteacherAppOrigin } = await chrome.storage.local.get(["forteacherSession", "forteacherAppOrigin"]);
  const origin = FORTEACHER_EXTENSION_CONFIG.appOrigin;
  if (!forteacherSession?.user?.id || !forteacherSession.access_token || (forteacherAppOrigin && forteacherAppOrigin !== origin)) {
    throw new Error("포티처AI에 먼저 로그인하세요.");
  }
  return { owner: forteacherSession.user.id, token: forteacherSession.access_token, origin, email: forteacherSession.user.email || "" };
}

async function fetchLocalWorkLogApi(account, reqPath, search = "") {
  if (typeof globalThis.__forTeacherDesktopLocalDb !== "function") {
    throw new Error("로컬 보안 DB가 준비되지 않았습니다.");
  }
  const result = await globalThis.__forTeacherDesktopLocalDb({
    action: "local-api",
    method: "GET",
    path: reqPath,
    search,
    authorization: `Bearer ${account.token}`,
    body: ""
  });
  return { status: result.status || 500, data: result.data };
}

function isTrustedPanelOpener(sender) {
  if (sender.url === chrome.runtime.getURL("popup.html")) return true;
  if (sender.tab?.url && /^https?:\/\/([^/]+\.neis\.go\.kr|localhost|127\.0\.0\.1)(:\d+)?\//i.test(sender.tab.url)) return true;
  return false;
}

async function handleMessage(message, sender) {
  if (message.type === "neis-panel-read") return readRecords(message, sender.tab?.id);
  if (!isTrustedPanelOpener(sender)) throw new Error(EXPIRED);

  if (message.type === "neis-panel-reset") {
    const entries = await chrome.storage.session.get(null);
    await chrome.storage.session.remove(Object.keys(entries).filter(key => key.startsWith(PANEL_PREFIX)));
    return {};
  }

  if (message.type === "neis-builtin-list") {
    return listForBuiltinPanel(message);
  }

  if (message.type === "neis-builtin-open-overlay") {
    return openBuiltinOverlay(message, sender.tab?.id);
  }

  const { tabId, logId, projectId, category, subjectIds, page } = message;
  const targetTabId = tabId || sender.tab?.id;
  if (!Number.isInteger(targetTabId) || targetTabId < 1 || !UUID.test(logId) || !CATEGORIES.has(category)
      || (projectId && (category !== "subject" || !UUID.test(projectId) || !Array.isArray(subjectIds)
        || subjectIds.length > 3030 || !subjectIds.includes(logId) || !subjectIds.every(id => UUID.test(id))))) {
    throw new Error("패널에 표시할 작업로그를 다시 선택하세요.");
  }
  const account = await getAccount();
  if (message.owner && message.owner !== account.owner) throw new Error("연결된 계정이 바뀌었습니다. 다시 불러오세요.");
  const key = PANEL_PREFIX + targetTabId;
  const session = {
    id: crypto.randomUUID(), owner: account.owner, category, logId, projectId: projectId || "",
    allowed: projectId ? [...new Set(subjectIds)] : [logId], page: Number.isInteger(page) ? page : 0,
    expiresAt: Date.now() + PANEL_LIFETIME
  };
  await chrome.storage.session.set({ [key]: session });
  return { id: session.id, expiresAt: session.expiresAt };
}

async function listForBuiltinPanel(message) {
  const account = await getAccount();
  const category = CATEGORIES.has(message.category) ? message.category : "behavior";
  const page = Number.isInteger(message.page) && message.page >= 0 ? message.page : 0;
  const res = await fetchLocalWorkLogApi(account, "/api/work-logs", `?category=${encodeURIComponent(category)}&state=editable&page=${page}`);
  if (res.status === 401) throw new Error("포티처AI 로그인이 만료되었습니다. 포티처AI 탭에서 다시 로그인하세요.");
  if (res.status >= 400) throw new Error(res.data?.error || "로컬 저장본 목록을 불러오지 못했습니다.");

  const logs = Array.isArray(res.data?.logs) ? res.data.logs : [];
  const projects = new Map();
  const entries = [];
  for (const log of logs) {
    if (category === "subject" && log.project?.id) {
      let group = projects.get(log.project.id);
      if (!group) {
        group = { type: "project", key: `project:${log.project.id}`, projectId: log.project.id, title: log.project.title, logs: [] };
        projects.set(log.project.id, group);
        entries.push(group);
      }
      group.logs.push(log);
    } else {
      entries.push({ type: "log", key: log.id, log });
    }
  }

  // Also fetch pending launch if workspace sent one recently
  const { neisPendingLaunch } = await chrome.storage.session.get(["neisPendingLaunch"]);
  let pending = null;
  if (neisPendingLaunch && neisPendingLaunch.owner === account.owner && Date.now() - neisPendingLaunch.createdAt < 5 * 60 * 1000) {
    pending = neisPendingLaunch;
    await chrome.storage.session.remove(["neisPendingLaunch"]);
  }

  return { email: account.email, owner: account.owner, category, entries, total: Number(res.data?.total || 0), pending };
}

async function openBuiltinOverlay(message, tabId) {
  if (!Number.isInteger(tabId) || tabId < 1) throw new Error("현재 나이스 탭을 확인할 수 없습니다.");
  const account = await getAccount();
  const category = CATEGORIES.has(message.category) ? message.category : "behavior";
  const logId = message.logId;
  if (!UUID.test(logId)) throw new Error("불러올 기록을 선택하세요.");

  const detailRes = await fetchLocalWorkLogApi(account, `/api/work-logs/${encodeURIComponent(logId)}`);
  if (detailRes.status === 401) throw new Error("포티처AI 로그인이 만료되었습니다.");
  if (detailRes.status >= 400) throw new Error(detailRes.data?.error || "로컬 기록을 불러오지 못했습니다.");
  const log = detailRes.data;
  if (!Array.isArray(log?.data?.students)) throw new Error("학생 기록이 비어 있습니다.");

  const records = ForTeacherWorkLogs.toRecords(log.category, log.data, log.title);
  if (!records.length) throw new Error("완성된 학생 기록이 없습니다. 작업실에서 생성·저장 후 다시 시도하세요.");

  let subjects = [];
  let projectId = "";
  let subjectIds = [logId];
  if (category === "subject" && log.project?.id) {
    projectId = log.project.id;
    const projRes = await fetchLocalWorkLogApi(account, "/api/work-logs", `?project=${encodeURIComponent(projectId)}&category=subject&state=editable&page=0`);
    const projLogs = Array.isArray(projRes.data?.logs) ? projRes.data.logs : [];
    subjects = projLogs.map(item => ({ id: item.id, label: item.subject_name || item.title }));
    if (!subjects.some(s => s.id === logId)) {
      subjects.unshift({ id: logId, label: log.data?.globalConfig?.subjectName || log.title });
    }
    subjectIds = subjects.map(s => s.id);
  }

  const key = PANEL_PREFIX + tabId;
  const session = {
    id: crypto.randomUUID(),
    owner: account.owner,
    category,
    logId,
    projectId,
    allowed: [...new Set(subjectIds)],
    page: 0,
    expiresAt: Date.now() + PANEL_LIFETIME
  };
  await chrome.storage.session.set({ [key]: session });

  const payload = {
    records,
    selector: DEFAULT_SELECTORS[category] || ".cl-textarea:not(.cl-disabled)",
    fallbackSelector: ".cl-textarea:not(.cl-disabled)",
    delayMs: Number.isFinite(Number(message.delayMs)) ? Math.min(2000, Math.max(0, Number(message.delayMs))) : 300,
    category,
    categoryLabel: log.title || CATEGORY_LABELS[category] || "ForTeacher AI",
    matchStudentNumber: category === "behavior" || category === "creative",
    web: {
      sessionId: session.id,
      logId,
      revision: log.revision,
      expiresAt: session.expiresAt,
      subjects
    }
  };

  await chrome.scripting.executeScript({
    target: { tabId, allFrames: true },
    files: ["neis-overlay-runner.js"]
  });
  const results = await chrome.scripting.executeScript({
    target: { tabId, allFrames: true },
    func: (p) => (typeof window.__forTeacherRunUploaderInPage === "function"
      ? window.__forTeacherRunUploaderInPage("showOverlay", p)
      : { ok: false, message: "패널 스크립트를 초기화하지 못했습니다." }),
    args: [payload]
  });

  const matched = results.find(r => r.result?.ok);
  if (!matched) {
    throw new Error("이 화면에서 나이스 입력칸을 찾지 못했습니다. 나이스의 행동특성·창체·교과 입력 화면으로 이동한 뒤 다시 눌러주세요.");
  }
  return { count: records.length, message: matched.result.message };
}

async function readRecords({ id, logId, remember }, tabId) {
  const key = PANEL_PREFIX + tabId;
  const session = (await chrome.storage.session.get(key))[key];
  if (!session || session.id !== id || session.expiresAt <= Date.now() || !session.allowed.includes(logId)) throw new Error(EXPIRED);
  const account = await getAccount();
  if (session.owner !== account.owner) throw new Error(EXPIRED);

  const response = await fetchLocalWorkLogApi(account, `/api/work-logs/${encodeURIComponent(logId)}`);
  if (response.status === 401) throw new Error("로그인이 만료됐습니다. 포티처AI에서 다시 로그인하세요.");
  if (response.status === 404) throw new Error("로컬 DB에서 작업로그를 찾을 수 없습니다.");
  if (response.status >= 400) throw new Error(response.data?.error || "로컬 작업로그를 확인하지 못했습니다.");

  const log = response.data;
  if (log.id !== logId || log.category !== session.category || !Array.isArray(log.data?.students)
      || (log.project?.id || "") !== session.projectId) {
    throw new Error("작업로그가 바뀌었습니다. 나이스 입력 패널에서 다시 선택하세요.");
  }
  if (log.archived_at) throw new Error("보관함으로 이동한 작업로그입니다.");

  const latest = (await chrome.storage.session.get(key))[key];
  const current = await getAccount();
  if (current.owner !== session.owner || latest?.id !== id || latest.expiresAt <= Date.now()) throw new Error(EXPIRED);

  if (remember) {
    const selectionKey = `${SELECTION_PREFIX}:${JSON.stringify([account.origin, account.owner, session.category])}`;
    await chrome.storage.local.set({
      [selectionKey]: { key: session.projectId ? `project:${session.projectId}` : session.logId, detailId: logId, page: session.page }
    });
  }
  return { records: ForTeacherWorkLogs.toRecords(log.category, log.data, log.title), revision: log.revision };
}
