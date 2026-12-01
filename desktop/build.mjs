import {build} from 'esbuild';
import { readFile, writeFile, mkdir, cp } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root = fileURLToPath(new URL('../',import.meta.url));
process.chdir(root);
const stage = '.local/build/stage', ext = stage+'/extension';
await mkdir(stage,{recursive:true});
await cp('extension',ext,{recursive:true});
await cp('desktop/browser',ext,{recursive:true});
const key = (await readFile('desktop/public-key.txt','utf8')).trim();
const id = createHash('sha256').update(Buffer.from(key,'base64')).digest('hex').slice(0,32).replace(/[0-9a-f]/g,c=>String.fromCharCode(97+parseInt(c,16)));
const manifest = JSON.parse(await readFile(ext+'/manifest.json'));
manifest.key = key;
manifest.background.service_worker = 'worker.js';
manifest.permissions.push('nativeMessaging');
const matches = ['https://for-teacher-ai.vercel.app/*'];
manifest.externally_connectable = {matches};
manifest.content_scripts.push({matches,js:['fetch.js'],world:'MAIN',run_at:'document_start'});
manifest.options_page = 'settings.html';
await writeFile(ext+'/manifest.json',JSON.stringify(manifest,null,2));
const fetchScript = await readFile(ext+'/fetch.js','utf8');
await writeFile(ext+'/fetch.js',fetchScript.replace('__EXTENSION_ID__',id));
const popup = await readFile(ext+'/popup.html','utf8');
await writeFile(ext+'/popup.html',popup.replace('</footer>','<a class="utility-button" href="settings.html" target="_blank">설치판 AI 계정 설정</a></footer>'));
await writeFile(stage+'/native.json',JSON.stringify({name:'kr.forteacher.desktop',description:'ForTeacher AI',path:'host.exe',type:'stdio',allowed_origins:['chrome-extension://'+id+'/']}));
await writeFile('.local/build/id.nsh','!define EXTID '+id+'\n');
await writeFile(stage+'/login.cmd',(await readFile('desktop/windows/login.cmd','utf8')).replace(/\r?\n/g,'\r\n'));
await cp('prompts',stage+'/prompts',{recursive:true});
await mkdir(stage+'/public',{recursive:true});
await cp('public/all_subjects.md',stage+'/public/all_subjects.md');
await writeFile(stage+'/manual.ps1','\uFEFF'+await readFile('desktop/windows/manual.ps1','utf8'));
// Kordoc uses createRequire(import.meta.url) to load cfb independently of esbuild.
await build({entryPoints:['cfb'],outfile:stage+'/node_modules/cfb/index.js',bundle:true,platform:'node'});
const define = {'import.meta.url':'bundleUrl'};
for (const name of ['NEXT_PUBLIC_SUPABASE_URL','NEXT_PUBLIC_SUPABASE_ANON_KEY']) {
  if (!process.env[name]) throw Error(name+' is required');
  define['process.env.'+name] = JSON.stringify(process.env[name]);
}
await build({entryPoints:['desktop/native/host.mjs'],outfile:stage+'/host.cjs',bundle:true,platform:'node',target:'node24',
  banner:{js:"const bundleUrl = require('node:url').pathToFileURL(__filename).href;"}, define,alias:{'@/lib/server/credits':path.resolve('desktop/native/jobs.mjs'),'next/server':path.resolve('desktop/native/response.mjs')},
  external:['onnxruntime-node','sharp','@huggingface/transformers','@hyzyla/pdfium','puppeteer-core','pdfjs-dist/*','canvas'],
  logLevel:'warning'});
