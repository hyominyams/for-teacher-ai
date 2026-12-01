import path from 'node:path';
import { spawn } from 'node:child_process';
import { POST as generate } from '../../app/api/generate/route.ts';
import { POST as standard } from '../../app/api/generate/standard/route.ts';
import { POST as polish } from '../../app/api/polish/route.ts';
import { POST as overlap } from '../../app/api/polish/subject-overlap/route.ts';
import { POST as parse } from '../../app/api/subject-plan/parse/route.ts';
const routes = new Map(Object.entries({'/api/generate':generate,'/api/generate/standard':standard,'/api/polish':polish,'/api/polish/subject-overlap':overlap,'/api/subject-plan/parse':parse}));
const controller = new AbortController();
async function handle(m) {
  if (m.action === 'login') {
    const shortcuts = new Map([['codex','포티처AI GPT 로그인'],['agy','포티처AI Antigravity 로그인'],['claude','포티처AI Claude Code']]);
    if (!shortcuts.has(m.provider) || process.platform !== 'win32') throw Error('로그인 메뉴를 확인해주세요.');
    const shortcut = path.join(process.env.APPDATA,'Microsoft','Windows','Start Menu','Programs','포티처AI',shortcuts.get(m.provider)+'.lnk');
    const child = spawn(path.join(process.env.SystemRoot,'explorer.exe'),[shortcut],{stdio:'ignore',detached:true});
    await new Promise((ok,fail)=>{child.once('spawn',ok);child.once('error',fail);});
    child.unref();
    return {status:200};
  }
  if (!routes.has(m.path) || !['codex','agy','claude'].includes(m.provider)) throw Error('지원하지 않는 작업입니다.');
  const body = Buffer.from(m.body, 'base64');
  if (body.length > (m.path === '/api/subject-plan/parse' ? 21*1024*1024 : 400000)) throw Error('입력 크기를 확인해주세요.');
  const headers = {'content-type': m.contentType,'authorization':m.authorization,'x-local-provider':m.provider};
  const req = new Request('https://for-teacher-ai.vercel.app'+m.path,{method:'POST',headers,body,signal:controller.signal});
  const response = await routes.get(m.path)(req);
  return {status:response.status,data:await response.json()};
}
function reply(value) {
  let payload = Buffer.from(JSON.stringify(value));
  if (payload.length >= 1024*1024) payload = Buffer.from(JSON.stringify({status:413,data:{error:'결과가 너무 큽니다. 학생을 나눠 선택해주세요.'}}));
  const header = Buffer.alloc(4); header.writeUInt32LE(payload.length);
  process.stdout.write(Buffer.concat([header,payload]), () => process.exit(0));
}
let chunks = [], total = 0, size;
process.stdin.on('end', () => controller.abort());
process.stdin.on('data', chunk => {
  chunks.push(chunk); total += chunk.length;
  if (size === undefined && total >= 4) {
    const start = Buffer.concat(chunks); chunks = [start]; size = start.readUInt32LE();
    if (!size || size > 30*1024*1024) process.exit(1);
  }
  if (total === size + 4) {
    const raw = Buffer.concat(chunks).subarray(4); chunks = [];
    Promise.resolve().then(() => handle(JSON.parse(raw))).then(reply, e => reply({status:400,data:{error:e.message}}));
  } else if (total > size + 4) process.exit(1);
});
