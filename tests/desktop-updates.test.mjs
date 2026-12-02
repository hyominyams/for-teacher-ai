import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import updates from '../desktop/electron/updates.cjs';
const data = Buffer.from('test installer');
const release = {
  version: '0.4.0', url: 'https://github.com/hyominyams/for-teacher-ai/releases/download/windows-installer-v0.4.0/ForTeacherAI-Setup-x64.exe',
  sha256: createHash('sha256').update(data).digest('hex'), size: data.length
};

test('accepts only the canonical versioned release asset with a SHA-256 digest', () => {
  assert.equal(updates.validateRelease(release), release);
  for (const patch of [{ url: 'https://example.com/update.exe' }, { version: '1.0.0-beta' }, { sha256: '' }, { size: -1 }]) {
    assert.throws(() => updates.validateRelease({ ...release, ...patch }));
  }
});

test('rejects modified and partial downloads and can retry and reuse a verified installer', async t => {
  await fs.mkdir('.local', { recursive: true });
  const dir = await fs.mkdtemp(path.resolve('.local/update-fixture-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const download = body => updates.downloadRelease(release, dir, async () => new Response(body), () => {});
  for (const invalid of [Buffer.alloc(data.length), data.subarray(1)]) {
    await assert.rejects(download(invalid));
    assert.deepEqual(await fs.readdir(dir), []);
  }
  const filename = await download(data);
  assert.deepEqual(await fs.readFile(filename), data);
  assert.equal(await updates.downloadRelease(release, dir, () => assert.fail(), () => {}), filename);
});

test('prompts once automatically about a newer release and reports current version on manual checks', async () => {
  const prompts = [];
  let latest = release;
  const updater = updates.createUpdater({
    app: { getPath: () => '.local' }, version: '0.3.1', window: () => null,
    dialog: { showMessageBox: async options => { prompts.push(options); return { response: 1 }; } },
    net: { fetch: async () => Response.json(latest) },
  });
  await updater.check(); await updater.check(); assert.equal(prompts.length, 1);
  await updater.check(true); assert.equal(prompts.length, 2);
  latest = { ...release, version: '0.3.1', url: release.url.replace('v0.4.0', 'v0.3.1') };
  await updater.check(true); assert.match(prompts.at(-1).message, /최신/);
});
