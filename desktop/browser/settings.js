const modes = {
  web:['기존 포티처AI 계정의 크레딧으로 생성합니다.',''],
  codex:['Codex CLI 설치 후 시작 메뉴의 ‘포티처AI GPT 로그인’에서 ChatGPT로 로그인하세요. 생성할 때 선택한 기록을 이 계정으로 보냅니다.','https://developers.openai.com/codex/cli/'],
  agy:['Antigravity CLI 설치 후 시작 메뉴의 ‘포티처AI Antigravity 로그인’에서 Google 계정에 로그인하세요. 생성할 때 선택한 기록을 agy 인쇄 모드로 보냅니다.','https://antigravity.google/docs/cli/'],
  claude:['Claude Code 설치 후 시작 메뉴의 ‘포티처AI Claude Code’에서 로그인하세요. 생성할 때 뜨는 창에서 요청을 복사하고 Claude의 답변을 붙여넣으세요.','https://code.claude.com/docs/en/setup']
};
const select = document.querySelector('#provider');
function render() {
  const [text,url] = modes[select.value];
  document.querySelector('#help').textContent = text;
  const link = document.querySelector('#install');
  link.hidden = !url;
  document.querySelector('#login').hidden = !url;
  link.href = url;
}
chrome.storage.local.get({desktopProvider:'web'}).then(({desktopProvider}) => {
  select.value = Object.hasOwn(modes,desktopProvider) ? desktopProvider : 'web';
  render();
});
select.onchange = async () => {
  await chrome.storage.local.set({desktopProvider:select.value});
  render();
  document.querySelector('#status').textContent = '저장했습니다. 다음 생성부터 적용합니다.';
};

document.querySelector('#login').onclick = async () => {
  const result = await chrome.runtime.sendMessage({type:'open-login',provider:select.value}).catch(()=>null);
  document.querySelector('#status').textContent = result?.status === 200 ? '로그인 또는 설치 안내를 열었습니다.' : '시작 메뉴의 포티처AI에서 로그인 창을 열어주세요.';
};
