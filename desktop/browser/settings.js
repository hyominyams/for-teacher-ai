const modes = {
  web: ['기존 포티처AI 계정의 무료·지급 크레딧으로 생성합니다. 크레딧이 소진되면 아래 개인 AI 계정으로 전환해 이어서 쓸 수 있습니다.', ''],
  codex: ['Codex CLI 설치 후 시작 메뉴의 ‘포티처AI GPT 로그인’에서 ChatGPT로 로그인하세요. 생성할 때 선택한 기록을 이 계정으로 보냅니다.', 'https://developers.openai.com/codex/cli/'],
  agy: ['Antigravity CLI 설치 후 시작 메뉴의 ‘포티처AI Antigravity 로그인’에서 Google 계정에 로그인하세요. 생성할 때 선택한 기록을 agy 인쇄 모드로 보냅니다.', 'https://antigravity.google/docs/cli/'],
  claude: ['Claude Code 설치 후 시작 메뉴의 ‘포티처AI Claude Code’에서 로그인하세요. 생성할 때 뜨는 창에서 요청을 복사하고 Claude의 답변을 붙여넣으세요.', 'https://code.claude.com/docs/en/setup']
};

const select = document.querySelector('#provider');
function render() {
  const [text, url] = modes[select.value];
  document.querySelector('#help').textContent = text;
  const link = document.querySelector('#install');
  const check = document.querySelector('#accountCheck');
  check.hidden = !url;
  check.disabled = false;
  check.textContent = select.value === 'agy' ? '시험 생성으로 연결 확인 (계정 사용량 사용)' : '로그인 상태 확인';
  link.hidden = !url;
  document.querySelector('#login').hidden = !url;
  link.href = url;
}

chrome.storage.local.get({ desktopProvider: 'web' }).then(({ desktopProvider }) => {
  select.value = Object.hasOwn(modes, desktopProvider) ? desktopProvider : 'web';
  render();
});

select.onchange = async () => {
  await chrome.storage.local.set({ desktopProvider: select.value });
  render();
  document.querySelector('#status').textContent = '저장했습니다. 다음 생성부터 적용합니다.';
};

document.querySelector('#login').onclick = async () => {
  const provider = select.value;
  const result = await chrome.runtime.sendMessage({ type: 'open-login', provider }).catch(() => null);
  if (provider !== select.value) return;
  document.querySelector('#status').textContent = result?.status === 200 ? '로그인 또는 설치 안내를 열었습니다.' : '시작 메뉴의 포티처AI에서 로그인 창을 열어주세요.';
};

const check = document.querySelector('#accountCheck');
let latestCheck = 0;
select.addEventListener('change', () => { latestCheck++; });
check.onclick = async () => {
  const current = ++latestCheck;
  check.disabled = true;
  const status = document.querySelector('#status');
  status.textContent = '연결을 확인하고 있습니다.';
  const result = await chrome.runtime.sendMessage({ type: 'account-status', provider: select.value }).catch(() => null);
  if (current !== latestCheck) return;
  status.textContent = result?.message || result?.data?.error || '설치판 실행기에 연결하지 못했습니다.';
  check.disabled = false;
};

// Local Encrypted DB Management
const dbEmail = document.querySelector('#dbEmail');
const dbEncryption = document.querySelector('#dbEncryption');
const dbPath = document.querySelector('#dbPath');
const dbCounts = document.querySelector('#dbCounts');
const dbStatus = document.querySelector('#dbStatus');
const backupStatus = document.querySelector('#backupStatus');
const backupPassphrase = document.querySelector('#backupPassphrase');
const backupFileInput = document.querySelector('#backupFileInput');

async function loadDbStats() {
  dbStatus.textContent = '';
  const res = await chrome.runtime.sendMessage({ type: 'db-stats' }).catch(() => null);
  if (!res?.ok) {
    dbEmail.textContent = '로그인 필요';
    dbEncryption.textContent = '—';
    dbPath.textContent = '—';
    dbCounts.textContent = '—';
    dbStatus.textContent = res?.data?.error || '포티처AI 웹앱에 먼저 로그인한 뒤 새로고침하세요.';
    return;
  }
  const d = res.data;
  dbEmail.textContent = res.email || '로그인됨';
  dbEncryption.textContent = d.encryptionMode || 'AES-256-GCM';
  dbPath.textContent = d.dbPath || '—';
  dbCounts.textContent = `저장본 ${d.savedCount}건 · 보관본 ${d.archivedCount}건 · 임시 작업 ${d.draftCount}건 · 교과 프로젝트 ${d.projectCount}건`;
}

document.querySelector('#refreshDbBtn').onclick = () => void loadDbStats();

document.querySelector('#importCloudBtn').onclick = async () => {
  const btn = document.querySelector('#importCloudBtn');
  btn.disabled = true;
  dbStatus.textContent = '기존 웹(클라우드) 저장본을 로컬 보안 DB로 가져오는 중…';
  try {
    const res = await chrome.runtime.sendMessage({ type: 'db-import-cloud' });
    if (!res?.ok) {
      dbStatus.textContent = res?.data?.error || '가져오지 못했습니다. 로그인 상태를 확인하세요.';
      return;
    }
    const { importedSaved, importedDrafts, importedProjects } = res.data;
    dbStatus.textContent = `가져오기 완료: 저장본 ${importedSaved}건, 임시 작업 ${importedDrafts}건, 프로젝트 ${importedProjects}건을 로컬 보안 DB에 반영했습니다.`;
    await loadDbStats();
  } finally {
    btn.disabled = false;
  }
};

document.querySelector('#exportBackupBtn').onclick = async () => {
  const passphrase = backupPassphrase.value;
  if (passphrase.length < 4) {
    backupStatus.textContent = '백업 비밀번호를 4자 이상 입력해주세요.';
    return;
  }
  const btn = document.querySelector('#exportBackupBtn');
  btn.disabled = true;
  backupStatus.textContent = '암호화 백업 파일을 생성하는 중…';
  try {
    const res = await chrome.runtime.sendMessage({ type: 'db-export-backup', passphrase });
    if (!res?.ok || !res.data?.backup) {
      backupStatus.textContent = res?.data?.error || '백업 생성에 실패했습니다.';
      return;
    }
    const blob = new Blob([JSON.stringify(res.data.backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const date = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `forteacher-local-backup-${date}.ftbackup`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    backupStatus.textContent = '암호화 백업 파일(.ftbackup)을 내려받았습니다. 비밀번호를 꼭 기억해 두세요.';
  } finally {
    btn.disabled = false;
  }
};

document.querySelector('#importBackupBtn').onclick = () => {
  if (backupPassphrase.value.length < 4) {
    backupStatus.textContent = '복원할 백업 파일의 비밀번호(4자 이상)를 먼저 입력해주세요.';
    return;
  }
  backupFileInput.value = '';
  backupFileInput.click();
};

backupFileInput.onchange = async () => {
  const file = backupFileInput.files?.[0];
  if (!file) return;
  backupStatus.textContent = '백업 파일을 복호화해 복원하는 중…';
  try {
    const backup = JSON.parse(await file.text());
    const res = await chrome.runtime.sendMessage({
      type: 'db-import-backup',
      backup,
      passphrase: backupPassphrase.value
    });
    if (!res?.ok) {
      backupStatus.textContent = res?.data?.error || '백업을 복원하지 못했습니다.';
      return;
    }
    const { importedSaved, importedDrafts, importedProjects } = res.data;
    backupStatus.textContent = `복원 완료: 저장본 ${importedSaved}건, 임시 작업 ${importedDrafts}건, 프로젝트 ${importedProjects}건을 로컬 보안 DB에 추가했습니다.`;
    await loadDbStats();
  } catch {
    backupStatus.textContent = '백업 파일 형식을 읽을 수 없습니다.';
  }
};

document.querySelector('#openNeisFromSettings').onclick = () => {
  chrome.runtime.sendMessage({ type: 'desktop-open-neis-workspace' }).catch(() => {});
};

function showSection(moveFocus = false) {
  const name = location.hash.slice(1);
  if (name === 'content') return;
  const current = ['account', 'local-db', 'neis'].includes(name) ? name : 'account';
  for (const section of document.querySelectorAll('main > section')) section.hidden = section.id !== current;
  for (const link of document.querySelectorAll('nav a')) {
    if (link.hash === '#' + current) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  document.title = document.querySelector('#' + current + ' h1').textContent + ' · 포티처AI';
  if (current === 'local-db') void loadDbStats();
  if (moveFocus) document.querySelector('main').focus();
}

showSection();
window.addEventListener('hashchange', () => showSection(true));
