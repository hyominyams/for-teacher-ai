const urlInput = document.getElementById('url');
const tabs = document.querySelector('nav');
let renderedTabs = '';
for (const action of ['back', 'forward', 'reload', 'toggle']) {
  document.getElementById(action).onclick = () => window.neisNavigation.command(action);
}
document.querySelector('form').onsubmit = async event => {
  event.preventDefault();
  const result = await window.neisNavigation.command('navigate', urlInput.value);
  urlInput.setCustomValidity(result.ok ? '' : '교육청 업무포털 또는 나이스 HTTPS 주소를 입력하세요.');
  urlInput.reportValidity();
  if (result.ok) urlInput.blur();
};
urlInput.oninput = () => urlInput.setCustomValidity('');
window.neisNavigation.onState(state => {
  if (document.activeElement !== urlInput) urlInput.value = state.url;
  document.getElementById('back').disabled = !state.back;
  document.getElementById('forward').disabled = !state.forward;
  document.getElementById('status').textContent = state.error;
  const toggle = document.getElementById('toggle');
  toggle.disabled = !state.canPaste;
  toggle.title = state.canPaste ? '나이스 붙여넣기 패널 열기 또는 닫기' : '나이스 업무 탭에서 사용할 수 있습니다';
  toggle.setAttribute('aria-pressed', String(state.panel));
  const signature = JSON.stringify(state.tabs);
  if (signature === renderedTabs) return;
  renderedTabs = signature;
  tabs.replaceChildren();
  for (const tab of state.tabs) {
    const button = document.createElement('button');
    button.textContent = tab.title;
    button.title = tab.title;
    button.setAttribute('aria-current', String(tab.active));
    button.onclick = () => window.neisNavigation.command('select', tab.id);
    tabs.append(button);
    if (state.tabs.length > 1) {
      const close = document.createElement('button');
      close.textContent = '×';
      close.setAttribute('aria-label', tab.title + ' 탭 닫기');
      close.onclick = () => window.neisNavigation.command('close', tab.id);
      tabs.append(close);
    }
  }
});
