const { app, session } = require('electron');
const fs = require('fs');
const path = require('path');
const Module = require('module');
const assert = require('assert/strict');
// Run from the installer worktree with an Electron executable of the packaged version.
const qa = path.resolve('.local/portal-qa');
fs.mkdirSync(qa, { recursive: true });
app.setPath('userData', fs.mkdtempSync(path.join(qa, 'profile-')));
const source = path.resolve('desktop/electron');
const fixtureApp = path.join(qa, 'app');
fs.cpSync(source, fixtureApp, { recursive: true });
fs.cpSync(path.resolve('extension'), path.join(fixtureApp, 'extension'), { recursive: true });
const popup = path.join(fixtureApp, 'extension/popup.html');
fs.writeFileSync(popup, fs.readFileSync(popup,'utf8').replace('<script src="config.js">','<script src="../neis-extension-bridge.js"></script><script src="config.js">'));
const filename = path.join(fixtureApp, 'main.cjs');
const isolated = new Module(filename, module);
isolated.filename = filename;
isolated.paths = module.paths;
isolated._compile(fs.readFileSync(filename,'utf8').split('app.setAppUserModelId')[0] + '\nmodule.exports={registerExtensionIpc,openNeisWindow,get:()=>({tabs,neisView,toolbarView,panelView,neisWindow}),eligibleFrames};', filename);
const host = isolated.exports;
const sleep = n => new Promise(r => setTimeout(r,n));
async function until(fn, label) { for(let i=0;i<160;i++){if(await fn()) return; await sleep(50);} throw Error(label); }
app.whenReady().then(async () => {
  host.registerExtensionIpc();
  let postBody = '';
  const sess = session.fromPartition('persist:neis');
  sess.protocol.handle('https', async req => {
    const url = new URL(req.url);
    let html;
    if (url.pathname === '/portal') html = '<form method="POST" target="auth" action="https://auth.example.org/login"><input name="fixture" value="yes"><button>Login</button></form>';
    else if (url.pathname === '/login') {
      postBody = await req.text();
      html = '<button id="finish" onclick="opener.postMessage(123,\'https://jne.eduptl.kr\');window.close()">OK</button>';
    } else {
      const rows = [1, 2, 3].map(id => `<div class="cl-grid-row" aria-label="${id}행">
        <span aria-label="${id}행 번호 ${id}">${id}</span>
        <div class="cl-grid-cell" data-cellindex="4" aria-label="${id}행 학기말 종합의견">
          <textarea class="cl-textarea" aria-label="${id}번">기존</textarea>
        </div></div>`);
      html = '<div aria-label="교과, 수학" role="combobox">수학</div><div class="cl-grid">' + rows.join('') + '</div>';
    }
    return new Response(html,{headers:{'content-type':'text/html;charset=utf-8'}});
  });
  host.openNeisWindow();
  function wc(){return host.get().neisView.webContents;}
  const toolbar = host.get().toolbarView.webContents;
  const panel = host.get().panelView.webContents;
  await until(() => panel.getURL().endsWith('panel/popup.html') && !panel.isLoading(), 'paste panel on startup');
  assert.equal(wc().getURL(), 'about:blank');
  assert(host.get().panelView.getVisible());
  await until(() => toolbar.executeJavaScript("document.activeElement?.id === 'url'"), 'blank address focused');
  assert.equal(await toolbar.executeJavaScript("document.getElementById('url').value"), '');
  assert.equal(await panel.executeJavaScript("document.getElementById('openOverlay').disabled"), true);
  assert.equal((await toolbar.executeJavaScript("neisNavigation.command('navigate', 'file:///private/test')")).ok, false);
  await toolbar.executeJavaScript(`document.getElementById('url').value = 'outside.example.org/sample'; document.querySelector('form').requestSubmit();`);
  await until(() => wc().getURL() === 'https://outside.example.org/sample' && !wc().isLoading(), 'typed external address');
  assert(host.get().panelView.getVisible());
  assert.equal(host.eligibleFrames(wc()).length, 0);
  assert.equal(await panel.executeJavaScript("document.getElementById('openOverlay').disabled"), true);
  await toolbar.executeJavaScript(`document.getElementById('url').value = 'jne.eduptl.kr/portal'; document.querySelector('form').requestSubmit();`);
  await until(()=>wc().getURL().endsWith('/portal') && !wc().isLoading(),'portal');
  const portal=wc();
  await portal.executeJavaScript("window.addEventListener('message',e=>window.confirmed=e.origin==='https://auth.example.org'&&e.data===123); document.querySelector('form').submit()");
  await until(()=>wc()!==portal && postBody && !wc().isLoading(),'child received POST');
  assert.equal(postBody,'fixture=yes');assert.equal(await wc().executeJavaScript('!!opener'),true);
  await wc().executeJavaScript("document.getElementById('finish').click()");
  await until(()=>wc()===portal && host.get().tabs.size===1,'return to parent');
  assert.equal(await portal.executeJavaScript('window.confirmed'),true);
  await portal.executeJavaScript("window.open('https://jne.neis.go.kr/work','work');void 0",true);
  await until(()=>wc()!==portal && host.eligibleFrames(wc()).length,'ready for paste');
  const work = wc();
  assert.equal(host.get().panelView.webContents, panel);
  const code=fs.readFileSync('extension/popup.js','utf8');
  const fn=code.slice(code.indexOf('async function runUploaderInPage('));
  async function show(subject) {
    const payload={records:[{id:1,text:'새 기록'}],category:'subject',subjectName:subject,selector:'.cl-textarea',delayMs:0};
    await panel.executeJavaScript('window.chrome.scripting.executeScript({target:{tabId:'+work.id+',allFrames:true},func:'+fn+',args:'+JSON.stringify(['showOverlay',payload])+'})');
    await work.executeJavaScript("document.querySelector('textarea').dispatchEvent(new MouseEvent('mousedown',{bubbles:true}));document.querySelector('textarea').focus();document.querySelector('.ft-start').click()");
  }
  await show('국어');
  await until(()=>work.executeJavaScript("document.querySelector('.ft-status')?.textContent.includes('일치')"),'mismatch refusal');
  assert.equal(await work.executeJavaScript("document.querySelector('textarea').value"),'기존');
  await show('수학');
  await until(()=>work.executeJavaScript("document.querySelector('.ft-status')?.textContent.includes('완료')"),'append');
  assert.equal(await work.executeJavaScript("document.querySelector('textarea').value"),'기존 새 기록');
  // Exercise the shipped popup through its file picker, open-panel and overwrite controls.
  await panel.executeJavaScript(`(() => { document.querySelector('[value="csv"]').click();
    const category = document.getElementById('category');
    category.value = 'subject'; category.dispatchEvent(new Event('change')); })()`);
  await sleep(100);
  await panel.executeJavaScript(`const dt = new DataTransfer();
    dt.items.add(new File(['번호,이름,내용\\n1,가상,파일 문장\\n3,가상,셋째 문장'], 'records.csv', {type:'text/csv'}));
    const picker=document.getElementById('csvFile'); picker.files=dt.files; picker.dispatchEvent(new Event('change'));`);
  await until(()=>panel.executeJavaScript("!document.getElementById('openOverlay').disabled"),'file imported');
  assert.equal(await panel.executeJavaScript("document.querySelector('.record-name')"), null);
  assert.equal(await panel.executeJavaScript("document.querySelector('.record-id').textContent"), "1번");
  await panel.executeJavaScript("document.getElementById('openOverlay').click()");
  await until(()=>work.executeJavaScript("!!document.querySelector('#ft-expected-subject')"),'file overlay opened');
  await work.executeJavaScript(`document.querySelector('#ft-expected-subject').value='수학';
    document.querySelector('[name="ft-write-mode"][value="replace"]').click();
    document.querySelector('textarea').focus(); document.querySelector('.ft-start').click();`);
  await until(()=>work.executeJavaScript("document.querySelector('.ft-status')?.textContent.includes('완료')"),'file overwrite');
  assert.equal(await work.executeJavaScript("document.querySelector('textarea').value"),'파일 문장');
  assert.deepEqual(await work.executeJavaScript("[...document.querySelectorAll('textarea')].map(el=>el.value)"),
    ['파일 문장', '기존', '셋째 문장']);
  await toolbar.executeJavaScript("window.neisNavigation.command('select',"+portal.id+")");
  assert.equal(host.get().neisView.webContents,portal);
  await until(()=>work.executeJavaScript("!document.querySelector('#forteacher-neis-overlay')"),'inactive tab cancelled');
  assert.equal(await panel.executeJavaScript("document.getElementById('openOverlay').disabled"), true);
  assert(host.get().panelView.getVisible());
  console.log('PASS: blank startup with panel, typed HTTPS navigation, non-NEIS input blocked, POST child, opener callback, self-close, parent restoration, NEIS task tab, right panel, cross-subject refusal, matched append, CSV panel import and overwrite, tab invalidation');
}).catch(e=>{console.error(e);process.exitCode=1}).finally(()=>app.exit(process.exitCode||0));
