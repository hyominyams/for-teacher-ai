import { build } from 'esbuild';
import { readFile, writeFile, mkdir, cp, rm } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
process.chdir(root);
const stage = '.local/build/stage', ext = stage + '/extension';
await mkdir(stage, { recursive: true });
await rm(ext, { recursive: true, force: true });
await cp('extension', ext, { recursive: true });
await cp('desktop/browser', ext, { recursive: true });

// Replace web panel-session.js with local-DB-backed desktop panel-session
await cp('desktop/browser/panel-session-desktop.js', ext + '/panel-session.js');
await rm(ext + '/panel-session-desktop.js', { force: true });

// Extract verified NEIS overlay runner directly from extension/popup.js (zero duplication)
const popupJs = await readFile('extension/popup.js', 'utf8');
const runnerStart = popupJs.indexOf('async function runUploaderInPage(');
if (runnerStart < 0) throw Error('runUploaderInPage not found in extension/popup.js');
await writeFile(
  ext + '/neis-overlay-runner.js',
  '(() => {\n' + popupJs.slice(runnerStart) + '\nwindow.__forTeacherRunUploaderInPage = runUploaderInPage;\n})();\n'
);

const key = (await readFile('desktop/public-key.txt', 'utf8')).trim();
const id = createHash('sha256')
  .update(Buffer.from(key, 'base64'))
  .digest('hex')
  .slice(0, 32)
  .replace(/[0-9a-f]/g, c => String.fromCharCode(97 + parseInt(c, 16)));

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
if (!supabaseUrl || !supabaseAnonKey) throw Error('NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are required');
const supabaseOrigin = new URL(supabaseUrl).origin;

const manifest = JSON.parse(await readFile(ext + '/manifest.json', 'utf8'));
manifest.key = key;
manifest.background.service_worker = 'worker.js';
manifest.permissions = [...new Set([...(manifest.permissions || []), 'nativeMessaging'])];
manifest.host_permissions = [...new Set([...(manifest.host_permissions || []), 'https://*.neis.go.kr/*'])];

const matches = ['https://for-teacher-ai.vercel.app/*'];
manifest.externally_connectable = { matches };
manifest.content_scripts.push({ matches, js: ['fetch.js'], world: 'MAIN', run_at: 'document_start' });
manifest.content_scripts.push({ matches, js: ['desktop-app-bridge.js'], run_at: 'document_idle' });
manifest.content_scripts.push({ matches, js: ['model-picker.js'], run_at: 'document_idle' });
manifest.content_scripts.push({ matches: ['https://*.neis.go.kr/*'], js: ['neis-builtin.js'], run_at: 'document_idle' });
manifest.options_page = 'settings.html';
await writeFile(ext + '/manifest.json', JSON.stringify(manifest, null, 2));

const fetchScript = await readFile(ext + '/fetch.js', 'utf8');
await writeFile(
  ext + '/fetch.js',
  fetchScript.replace('__EXTENSION_ID__', id).replace('__SUPABASE_ORIGIN__', supabaseOrigin)
);

const popup = await readFile(ext + '/popup.html', 'utf8');
const patchedPopup = popup
  .replace('<script src="popup.js"></script>', '<script src="popup-local-bridge.js"></script>\n  <script src="popup.js"></script>')
  .replace('</footer>', '<a class="settings-link" href="settings.html#account" target="_blank">설치판 AI 계정 · 로컬 보안 DB 설정</a></footer>');
await writeFile(ext + '/popup.html', patchedPopup);

await writeFile(stage + '/native.json', JSON.stringify({
  name: 'kr.forteacher.desktop',
  description: 'ForTeacher AI',
  path: 'host.exe',
  type: 'stdio',
  allowed_origins: ['chrome-extension://' + id + '/']
}));
await writeFile('.local/build/id.nsh', '!define EXTID ' + id + '\n');
await writeFile(stage + '/login.cmd', (await readFile('desktop/windows/login.cmd', 'utf8')).replace(/\r?\n/g, '\r\n'));
await cp('prompts', stage + '/prompts', { recursive: true });
await writeFile(
  ext + '/popup.css',
  (await readFile(ext + '/popup.css', 'utf8')) +
  '\n.settings-link {display:block;width:fit-content;margin:4px auto 0;padding:5px 10px;color:#155d88;font-weight:650;text-underline-offset:3px}\n'
);
await mkdir(stage + '/public', { recursive: true });
await cp('public/all_subjects.md', stage + '/public/all_subjects.md');
await writeFile(stage + '/manual.ps1', '\uFEFF' + await readFile('desktop/windows/manual.ps1', 'utf8'));

// Kordoc uses createRequire(import.meta.url) to load cfb independently of esbuild.
await build({
  entryPoints: ['cfb'],
  outfile: stage + '/node_modules/cfb/index.js',
  bundle: true,
  platform: 'node'
});

const define = {
  'import.meta.url': 'bundleUrl',
  'process.env.NEXT_PUBLIC_SUPABASE_URL': JSON.stringify(supabaseUrl),
  'process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY': JSON.stringify(supabaseAnonKey)
};

await build({
  entryPoints: ['desktop/native/host.mjs'],
  outfile: stage + '/host.cjs',
  bundle: true,
  platform: 'node',
  target: 'node24',
  banner: { js: "const bundleUrl = require('node:url').pathToFileURL(__filename).href;" },
  define,
  alias: {
    '@/lib/server/credits': path.resolve('desktop/native/jobs.mjs'),
    '@/lib/server/work-log-access': path.resolve('desktop/native/local-work-log-access.mjs'),
    'next/server': path.resolve('desktop/native/response.mjs')
  },
  external: [
    'node:sqlite',
    'onnxruntime-node',
    'sharp',
    '@huggingface/transformers',
    '@hyzyla/pdfium',
    'puppeteer-core',
    'pdfjs-dist/*',
    'canvas'
  ],
  logLevel: 'warning'
});
