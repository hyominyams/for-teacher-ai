const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { Readable, Transform } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const { spawn } = require('node:child_process');

const FEED = 'https://for-teacher-ai.vercel.app/api/download/windows?format=json';
const ASSET_ROOT = 'https://github.com/hyominyams/for-teacher-ai/releases/download/windows-installer-v';
const VERSION = /^\d+\.\d+\.\d+$/;

function validateRelease(release) {
  if (!release || !VERSION.test(release.version) || release.url !== ASSET_ROOT + release.version + '/ForTeacherAI-Setup-x64.exe'
      || !/^[a-f0-9]{64}$/.test(release.sha256) || !Number.isSafeInteger(release.size) || release.size <= 0) {
    throw Error('릴리스 정보를 확인할 수 없습니다.');
  }
  return release;
}

async function verifyFile(filename, release) {
  if ((await fs.promises.stat(filename)).size !== release.size) return false;
  const hash = createHash('sha256');
  for await (const bytes of fs.createReadStream(filename)) hash.update(bytes);
  return hash.digest('hex') === release.sha256;
}

async function downloadRelease(release, directory, fetcher, progress) {
  validateRelease(release);
  await fs.promises.mkdir(directory, { recursive: true });
  const filename = path.join(directory, 'ForTeacherAI-' + release.version + '.exe');
  if (await verifyFile(filename, release).catch(() => false)) return filename;
  const part = filename + '.part';
  try {
    const response = await fetcher(release.url, { signal: AbortSignal.timeout(15 * 60_000) });
    if (!response.ok || !response.body) throw Error('설치 파일을 받지 못했습니다.');
    let bytes = 0;
    const hash = createHash('sha256');
    const monitor = new Transform({ transform(chunk, _encoding, callback) {
      bytes += chunk.length;
      if (bytes > release.size) return callback(Error('설치 파일 크기가 일치하지 않습니다.'));
      hash.update(chunk);
      progress(bytes / release.size);
      callback(null, chunk);
    } });
    await pipeline(Readable.fromWeb(response.body), monitor, fs.createWriteStream(part, { mode: 0o600 }));
    if (bytes !== release.size || hash.digest('hex') !== release.sha256) throw Error('설치 파일 검증에 실패했습니다. 다시 확인해 주세요.');
    await fs.promises.rename(part, filename);
    return filename;
  } finally {
    await fs.promises.rm(part, { force: true });
  }
}

function createUpdater({ app, dialog, net, window, version }) {
  const directory = path.join(app.getPath('userData'), 'updates');
  let busy = false;
  let notifiedVersion = '';
  const prompt = options => {
    const owner = window();
    return owner && !owner.isDestroyed() ? dialog.showMessageBox(owner, options) : dialog.showMessageBox(options);
  };

  async function check(manual = false) {
    if (busy) return;
    busy = true;
    let downloading = false;
    try {
      const response = await net.fetch(FEED, { signal: AbortSignal.timeout(15000), cache: 'no-store' });
      if (!response.ok) throw Error('서버에 연결할 수 없습니다.');
      const release = validateRelease(await response.json());
      if (release.version.localeCompare(version, 'en', { numeric: true }) <= 0) {
        if (manual) await prompt({ type: 'info', message: '현재 최신 버전입니다.', detail: '설치 버전 v' + version });
        return;
      }
      if (!manual && notifiedVersion === release.version) return;
      notifiedVersion = release.version;
      const update = await prompt({ type: 'info', title: '포티처AI 업데이트',
        message: '새 버전 v' + release.version + '을 사용할 수 있습니다.',
        detail: ('현재 버전 v' + version + '\n\n' + (release.notes || '')).slice(0, 1400),
        buttons: ['업데이트 다운로드', '나중에'], cancelId: 1, defaultId: 0 });
      if (update.response !== 0) return;
      downloading = true;
      const installer = await downloadRelease(release, directory, (url, init) => net.fetch(url, init), progress => window()?.setProgressBar(progress));
      window()?.setProgressBar(-1);
      const ready = await prompt({ type: 'info', title: '업데이트 준비 완료',
        message: '포티처AI를 종료하고 업데이트를 설치할까요?',
        detail: '열린 작업실과 나이스에서 작성한 내용을 먼저 저장해 주세요. 설치 후 다시 실행할 수 있습니다.',
        buttons: ['종료 후 설치', '나중에'], defaultId: 1, cancelId: 1 });
      if (ready.response !== 0) return;
      const child = spawn(installer, ['/WAITPID=' + process.pid], { detached: true, stdio: 'ignore' });
      await new Promise((resolve, reject) => { child.once('spawn', resolve); child.once('error', reject); });
      child.unref();
      app.quit();
    } catch (error) {
      if (manual || downloading) await prompt({ type: 'warning', message: '업데이트를 완료하지 못했습니다.', detail: error.message + '\n앱 메뉴에서 업데이트를 다시 확인할 수 있습니다.' });
    } finally {
      window()?.setProgressBar(-1);
      busy = false;
    }
  }

  async function cleanInstalled() {
    const files = await fs.promises.readdir(directory).catch(() => []);
    for (const file of files) {
      const match = /^ForTeacherAI-(\d+\.\d+\.\d+)\.exe(\.part)?$/.exec(file);
      if (match && (match[2] || match[1].localeCompare(version, 'en', { numeric: true }) <= 0)) {
        await fs.promises.rm(path.join(directory, file), { force: true }).catch(() => {});
      }
    }
  }
  return { check, cleanInstalled };
}
module.exports = { createUpdater, validateRelease, downloadRelease };
