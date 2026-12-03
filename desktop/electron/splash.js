const get = id => document.getElementById(id);
const bridge = window.forteacherStartup;
const phases = {
  preparing: '앱 준비 중',
  workspace: '작업실 화면 서버를 시작하는 중',
  connecting: '작업실에 연결하는 중',
  opening: '작업실 화면을 여는 중'
};
let state = { phase: 'preparing', startedAt: Date.now() };

function renderTime() {
  if (state.phase === 'error') return;
  const seconds = Math.max(0, Math.floor((Date.now() - state.startedAt) / 1000));
  get('elapsed').textContent = seconds + '초';
  if (seconds >= 30) {
    get('description').textContent = '시작 시간이 조금 길어지고 있습니다. 창을 닫지 말고 기다려 주세요.';
  }
}

function render(nextState) {
  state = nextState;
  const failed = state.phase === 'error';
  get('heading').textContent = failed ? '작업실을 시작하지 못했습니다' : '작업실을 준비하고 있어요';
  get('description').textContent = failed
    ? '다시 시도해 보세요. 계속 안 열리면 시작 로그를 확인해 주세요.'
    : '설치 후 처음 실행할 때는 시간이 더 걸릴 수 있습니다.';
  get('phase').textContent = phases[state.phase] || '';
  get('loading').hidden = failed;
  get('actions').hidden = !failed;
  get('log').hidden = !state.hasLog;
  get('log-note').hidden = true;
  get('retry').disabled = false;
  renderTime();
}

bridge.onState(render);
void bridge.getState().then(render);
get('retry').onclick = async () => {
  get('retry').disabled = true;
  try { await bridge.retry(); }
  finally { get('retry').disabled = false; }
};
get('log').onclick = async () => { get('log-note').hidden = await bridge.openLog(); };
setInterval(renderTime, 1000);
