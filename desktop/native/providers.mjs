import { agyChoices, subscriptionChoices, validEffort, validModelId } from './model-catalog.mjs';
import { execFile, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';

function resolveInstallAsset(filename) {
  const base = process.env.FORTEACHER_INSTALL_DIR || process.cwd();
  return path.resolve(base, filename);
}

function executable(name) {
  if (process.platform !== 'win32') return [name, []];
  if (name === 'codex') {
    const bundled = resolveInstallAsset(path.join('codex', 'bin', 'codex.exe'));
    if (existsSync(bundled)) return [bundled, []];
  }
  const dirs = [path.join(process.env.LOCALAPPDATA, 'agy', 'bin'), path.join(homedir(), '.local', 'bin'), path.join(process.env.APPDATA,'npm'), ...(process.env.PATH || '').split(';')];
  for (const dir of dirs.map(d => d.replace(/^"|"$/g, '')).filter(d => path.isAbsolute(d))) {
    const exe = path.join(dir, name + '.exe');
    if (existsSync(exe)) return [exe, []];
    const claudeEntry = path.join(dir, 'node_modules', '@anthropic-ai', 'claude-code', 'cli.js');
    if (name === 'claude' && existsSync(claudeEntry)) return [process.execPath, [claudeEntry]];
    const npmEntry = path.join(dir, 'node_modules', '@openai', 'codex', 'bin', 'codex.js');
    if (name === 'codex' && existsSync(npmEntry)) return [process.execPath, [npmEntry]];
  }
  throw Error(name + ' CLI를 설치한 뒤 포티처AI를 다시 열어주세요.');
}

export function isCliInstalled(provider) {
  if (!['codex', 'agy', 'claude'].includes(provider)) return false;
  try {
    executable(provider);
    return true;
  } catch {
    return false;
  }
}

export async function launchProviderLogin(provider) {
  if (!['codex', 'agy', 'claude'].includes(provider)) {
    throw Error('지원하지 않는 AI 계정입니다.');
  }
  if (process.platform !== 'win32') {
    throw Error('Windows 설치판에서 로그인 창을 열 수 있습니다.');
  }
  const loginScript = resolveInstallAsset('login.cmd');
  if (!existsSync(loginScript)) {
    throw Error('로그인 스크립트(login.cmd)를 찾을 수 없습니다.');
  }
  const comspec = process.env.ComSpec || path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'cmd.exe');
  const cliDir = path.join(process.env.LOCALAPPDATA || homedir(), 'ForTeacherAI', 'CLI');
  const child = spawn(comspec, ['/d', '/k', `""${loginScript}" ${provider}"`], {
    cwd: existsSync(cliDir) ? cliDir : path.dirname(loginScript),
    detached: true,
    stdio: 'ignore',
    windowsVerbatimArguments: true
  });
  await new Promise((ok, fail) => {
    child.once('spawn', ok);
    child.once('error', fail);
  });
  child.unref();
  return { ok: true };
}

export async function checkAccountDetail(provider, signal) {
  if (provider === 'agy') {
    try {
      await generate('agy', { messages: [{ role: 'user', content: 'Reply only OK.' }] }, signal);
      return { connected: true, installed: true, message: 'Antigravity 계정으로 시험 생성에 성공했습니다.' };
    } catch (error) {
      const installed = isCliInstalled('agy');
      return {
        connected: false,
        installed,
        message: error instanceof Error ? error.message : 'Antigravity 계정 연결을 확인하지 못했습니다.'
      };
    }
  }
  if (provider !== 'codex' && provider !== 'claude') throw Error('지원하지 않는 계정입니다.');
  let bin, prefix;
  try {
    [bin, prefix] = executable(provider);
  } catch (error) {
    return {
      connected: false,
      installed: false,
      message: error instanceof Error ? error.message : 'CLI를 설치한 뒤 다시 확인하세요.'
    };
  }
  const args = provider === 'claude' ? ['auth', 'status'] : ['login', 'status'];
  return new Promise(resolve => {
    const child = execFile(bin, [...prefix, ...args], { signal, windowsHide: true, timeout: 15000, maxBuffer: 65536 }, (error, stdout, stderr) => {
      if (error?.code === 'ENOENT') return resolve({ connected: false, installed: false, message: 'CLI를 설치한 뒤 다시 확인하세요.' });
      if (provider === 'claude') {
        try {
          const status = JSON.parse(stdout);
          if (status.loggedIn === false) return resolve({ connected: false, installed: true, message: 'Claude Code 로그인이 필요합니다.' });
          if (!error && status.loggedIn === true) {
            return resolve(status.authMethod === 'claude.ai'
              ? { connected: true, installed: true, message: 'Claude 계정으로 로그인했습니다.' }
              : { connected: true, installed: true, message: 'Claude Code가 다른 인증 방식으로 연결되어 있습니다. 구독을 사용하려면 Claude 계정으로 로그인하세요.' });
          }
        } catch { /* Some CLI versions only return a diagnostic. */ }
      } else if (!error && /logged in using ChatGPT/i.test(stdout + stderr)) {
        return resolve({ connected: true, installed: true, message: 'ChatGPT 계정으로 로그인했습니다.' });
      }
      resolve({ connected: false, installed: true, message: '계정 연결을 확인할 수 없습니다. CLI 설치 및 로그인 방식을 확인하세요.' });
    });
    child.stdin.end();
  });
}

export async function checkAccount(provider, signal) {
  const detail = await checkAccountDetail(provider, signal);
  return detail.message;
}

export async function listModels(provider) {
  if (!['codex', 'agy', 'claude'].includes(provider)) throw Error('지원하지 않는 계정입니다.');
  const [exe, prefix] = executable(provider);
  if (provider !== 'agy') return subscriptionChoices(provider, exe, prefix);
  const output = await new Promise((resolve, reject) => {
    execFile(exe,[...prefix,'models'],{timeout:20000,maxBuffer:8*1024*1024,windowsHide:true},(error,stdout) => error ? reject(error) : resolve(stdout)).stdin.end();
  });
  return agyChoices(output);
}

export async function generate(provider, params, signal, model = '', effort = '') {
  if ((model && !validModelId(model)) || (effort && !validEffort(effort))) throw Error('모델 및 추론 강도 선택을 확인하세요.');
  const schema = params.response_format?.json_schema?.schema;
  const prompt = ['도구 호출 없이 최종 답변만 출력하세요.', ...params.messages.map(m => m.role + '\n' + m.content),
    schema ? '다음 JSON 스키마에 맞는 JSON만 반환하세요.\n' + JSON.stringify(schema) : ''].join('\n\n');
  const cwd = await mkdtemp(path.join(tmpdir(), 'ForTeacherAI-'));
  const env = { ...process.env };
  for (const key of ['OPENAI_API_KEY','CODEX_API_KEY','GEMINI_API_KEY','GOOGLE_API_KEY','ANTHROPIC_API_KEY','AGY_ADC_AUTH']) delete env[key];
  try {
    let exe, args, input = prompt;
    if (provider === 'claude') {
      exe = path.join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
      env.FORTEACHER_MODEL = model;
      env.FORTEACHER_EFFORT = effort;
      env.FORTEACHER_LOGIN_SCRIPT = resolveInstallAsset('login.cmd');
      const dialog = await readFile(resolveInstallAsset('manual.ps1'), 'utf8');
      args = ['-NoProfile', '-STA', '-EncodedCommand', Buffer.from(dialog.replace(/^\uFEFF/,''),'utf16le').toString('base64')];
    } else if (provider === 'codex') {
      const [bin, prefix] = executable('codex');
      exe = bin;
      args = [...prefix, 'exec',...(model ? ['--model',model] : []),...(effort ? ['-c', 'model_reasoning_effort=' + JSON.stringify(effort)] : []),'--ignore-user-config','--disable','shell_tool','--disable','apps','--disable','plugins','-c','forced_login_method="chatgpt"','--sandbox','read-only','--ephemeral','--skip-git-repo-check','-'];
    } else if (provider === 'agy') {
      [exe] = executable('agy');
      args = ['-p=',...(model ? ['--model',model] : []),...(effort ? ['--effort',effort] : []),'--input-format','stream-json','--output-format','stream-json','--disable-slash-commands','--sandbox','--settings',JSON.stringify({permissions:{deny:['read_file(*)','write_file(*)','command(*)','mcp(*)','read_url(*)','execute_url(*)']}})];
      input = JSON.stringify({event:'user',message:{content:prompt}}) + '\n';
    } else throw Error('AI 선택을 확인해주세요.');
    const output = await new Promise((resolve, reject) => {
      const child = execFile(exe,args,{cwd,env,signal,windowsHide:true,timeout:provider === 'claude' ? 900000 : 240000,maxBuffer:8*1024*1024},(error, stdout) => {
        if (error) reject(Error(provider + ' 실행을 완료하지 못했습니다. 선택 모델·CLI 설치·로그인·남은 사용량을 확인해주세요.'));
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
