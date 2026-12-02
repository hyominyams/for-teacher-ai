// Installed profile only. Keep the choice beside the workspace's generation settings.
(() => {
  const field = document.createElement('label');
  field.style.cssText = 'display:grid;gap:4px;font-size:12px;font-weight:650;min-width:0;max-width:260px';
  const title = document.createElement('span');
  const select = document.createElement('select');
  select.style.cssText = 'width:100%;min-height:40px;border:1px solid #96bfdc;border-radius:10px;padding:0 8px;background:Canvas;color:CanvasText;font:inherit';
  field.append(title, select);
  const names = {codex:'ChatGPT', agy:'Antigravity', claude:'Claude Code'};
  let provider, choices = [], selected = '', version = 0;
  function mount() {
    const target = document.querySelector('[data-desktop-generation-model]') || document.getElementById('work-log-title') && document.querySelector('fieldset[aria-label="작성 설정과 가져오기"]');
    if (target && names[provider]) {
      if (field.parentNode !== target) target.append(field);
    } else if (field.isConnected) field.remove();
  }
  function render() {
    title.textContent = names[provider] + ' 생성 모델';
    const ids = [...new Set([...choices, selected].filter(Boolean))];
    select.replaceChildren(new Option('계정 기본 모델', ''), ...ids.map(id => new Option(id, id)));
    select.value = selected;
  }
  async function load() {
    const revision = ++version;
    const data = await chrome.storage.local.get({desktopProvider:'web', desktopModel_codex:'', desktopModel_agy:'', desktopModel_claude:''});
    if (revision !== version) return;
    provider = data.desktopProvider;
    selected = data['desktopModel_' + provider] || '';
    choices = [];
    mount();
    if (!names[provider]) return;
    render();
    const result = await chrome.runtime.sendMessage({type:'list-models', provider}).catch(() => null);
    if (revision !== version) return;
    choices = result?.models || [];
    render();
  }
  select.onchange = () => {
    selected = select.value;
    void chrome.storage.local.set({['desktopModel_' + provider]: selected});
  };
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes.desktopProvider) void load();
    else if (changes['desktopModel_' + provider]) {
      selected = changes['desktopModel_' + provider].newValue || '';
      render();
    }
  });
  new MutationObserver(mount).observe(document.body, {childList:true, subtree:true});
  void load();
})();
