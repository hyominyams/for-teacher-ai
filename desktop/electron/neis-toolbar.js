const urlInput = document.getElementById('url');
const tabs = document.querySelector('nav');
let renderedTabs = '';
let firstState = true;
for (const action of ['back', 'forward', 'reload', 'toggle']) {
  document.getElementById(action).onclick = () => window.neisNavigation.command(action);
}
document.querySelector('form').onsubmit = async event => {
  event.preventDefault();
  const result = await window.neisNavigation.command('navigate', urlInput.value);
  urlInput.setCustomValidity(result.ok ? '' : '올바른 HTTPS 주소를 입력하세요.');
  urlInput.reportValidity();
  if (result.ok) urlInput.blur();
};
urlInput.oninput = () => urlInput.setCustomValidity('');
window.neisNavigation.onState(state => {
  const blank = !state.url || state.url === 'about:blank';
  if (document.activeElement !== urlInput) urlInput.value = blank ? '' : state.url;
  if (firstState && blank) urlInput.focus();
  firstState = false;
  document.getElementById('back').disabled = !state.back;
  document.getElementById('forward').disabled = !state.forward;
  document.getElementById('status').textContent = state.error;
  const toggle = document.getElementById('toggle');
  toggle.title = state.panel ? '붙여넣기 닫기' : '붙여넣기 열기';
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
