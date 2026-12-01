import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';

function executable(name) {
  if (process.platform !== 'win32') return [name, []];
  const dirs = [path.join(process.env.LOCALAPPDATA, 'agy', 'bin'), path.join(homedir(), '.local', 'bin'), path.join(process.env.APPDATA,'npm'), ...(process.env.PATH || '').split(';')];
  for (const dir of dirs.map(d => d.replace(/^"|"$/g, '')).filter(d => path.isAbsolute(d))) {
    const exe = path.join(dir, name + '.exe');
    if (existsSync(exe)) return [exe, []];
    const npmEntry = path.join(dir, 'node_modules', '@openai', 'codex', 'bin', 'codex.js');
    if (name === 'codex' && existsSync(npmEntry)) return [process.execPath, [npmEntry]];
  }
  throw Error(name + ' CLI를 설치한 뒤 포티처AI를 다시 열어주세요.');
}

export async function generate(provider, params, signal) {
  const schema = params.response_format?.json_schema?.schema;
  const prompt = ['도구 호출 없이 최종 답변만 출력하세요.', ...params.messages.map(m => m.role + '\n' + m.content),
    schema ? '다음 JSON 스키마에 맞는 JSON만 반환하세요.\n' + JSON.stringify(schema) : ''].join('\n\n');
  const cwd = await mkdtemp(path.join(tmpdir(), 'ForTeacherAI-'));
  const env = { ...process.env };
  for (const key of ['OPENAI_API_KEY','CODEX_API_KEY','GEMINI_API_KEY','GOOGLE_API_KEY','ANTHROPIC_API_KEY']) delete env[key];
  try {
    let exe, args, input = prompt;
    if (provider === 'claude') {
      exe = path.join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
      const dialog = await readFile(path.resolve('manual.ps1'),'utf8');
      args = ['-NoProfile', '-STA', '-EncodedCommand', Buffer.from(dialog.replace(/^\uFEFF/,''),'utf16le').toString('base64')];
    } else if (provider === 'codex') {
      const [bin, prefix] = executable('codex');
      exe = bin;
      args = [...prefix, 'exec','--ignore-user-config','--disable','shell_tool','--disable','apps','--disable','plugins','-c','forced_login_method="chatgpt"','--sandbox','read-only','--ephemeral','--skip-git-repo-check','-'];
    } else if (provider === 'agy') {
      [exe] = executable('agy');
      args = ['-p=','--input-format','stream-json','--output-format','stream-json','--disable-slash-commands','--sandbox','--settings',JSON.stringify({permissions:{deny:['read_file(*)','write_file(*)','command(*)','mcp(*)','read_url(*)','execute_url(*)']}})];
      input = JSON.stringify({event:'user',message:{content:prompt}}) + '\n';
    } else throw Error('AI 선택을 확인해주세요.');
    const output = await new Promise((resolve, reject) => {
      const child = execFile(exe,args,{cwd,env,signal,windowsHide:true,timeout:provider === 'claude' ? 900000 : 240000,maxBuffer:8*1024*1024},(error, stdout) => {
        if (error) reject(Error(provider + ' 실행을 완료하지 못했습니다. CLI 설치·로그인·남은 사용량을 확인해주세요.'));
        else resolve(stdout.trim());
      });
      child.stdin.on('error', () => {});
      child.stdin.end(input);
    });
    let content = output;
    if (provider === 'agy') {
      const last = output.split(/\r?\n/).map(line => JSON.parse(line)).findLast(e => e.event === 'result')?.result;
      if (last?.status !== 'SUCCESS') throw Error('Antigravity에서 응답을 완료하지 못했습니다.');
      content = last.response;
    }
    if (!content?.trim()) throw Error('생성 결과가 비어 있습니다.');
    return { choices:[{finish_reason:'stop',message:{content:content.trim()}}] };
  } finally { await rm(cwd,{recursive:true,force:true}); }
}
