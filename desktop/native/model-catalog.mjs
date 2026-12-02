import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';

export const validModelId = value => typeof value === 'string' && /^[a-z0-9][a-z0-9._-]{0,99}(?:\[1m\])?$/i.test(value);
export const validEffort = value => typeof value === 'string' && /^[a-z][a-z0-9_-]{0,20}$/.test(value);
const levels = values => [...new Set((Array.isArray(values) ? values : []).filter(validEffort))];

export function codexChoices(rows) {
  return rows.filter(x => !x.hidden && validModelId(x.model || x.id)).map(x => ({
    id: x.model || x.id, label: x.displayName || x.model || x.id, isDefault: !!x.isDefault,
    efforts: levels(x.supportedReasoningEfforts?.map(e => e.reasoningEffort)),
    defaultEffort: x.defaultReasoningEffort || ''
  }));
}

export function claudeChoices(rows) {
  return rows.filter(x => validModelId(x.value)).map(x => ({
    id: x.value === 'default' ? '' : x.value, label: x.value === 'default' ? '계정 기본 모델' : x.displayName || x.value,
    isDefault: x.value === 'default', efforts: x.supportsEffort ? levels(x.supportedEffortLevels) : []
  }));
}

export function agyChoices(output) {
  const groups = new Map();
  for (const line of output.split(/\r?\n/)) {
    const [id, label] = line.trim().split('\t');
    if (!validModelId(id) || !label) continue;
    const match = /^(.*?)\s+\((low|medium|high|xhigh|max|ultra)\)$/i.exec(label);
    if (!match) { groups.set(id, { id, label, efforts: [] }); continue; }
    const [, family, level] = match;
    const key = 'family:' + family;
    if (!groups.has(key)) groups.set(key, { id, label: family, efforts: [], variants: {}, defaultEffort: level.toLowerCase() });
    const group = groups.get(key);
    group.variants[level.toLowerCase()] = id;
    group.efforts.push(level.toLowerCase());
  }
  const order = ['low','medium','high','xhigh','max','ultra'];
  for (const choice of groups.values()) choice.efforts.sort((a,b) => order.indexOf(a)-order.indexOf(b));
  return [...groups.values()];
}

// Both clients expose model metadata via a control handshake, without sending a prompt.
export function subscriptionChoices(provider, exe, prefix) {
  const codex = provider === 'codex';
  const args = codex ? ['app-server','-c','forced_login_method="chatgpt"','--listen','stdio://'] :
    ['--print','--input-format','stream-json','--output-format','stream-json','--verbose','--no-session-persistence','--disable-slash-commands'];
  return new Promise((resolve, reject) => {
    const env = { ...process.env };
    for (const key of ['OPENAI_API_KEY','CODEX_API_KEY','ANTHROPIC_API_KEY']) delete env[key];
    const child = spawn(exe, [...prefix, ...args], { stdio: ['pipe','pipe','ignore'], windowsHide: true, env });
    const lines = createInterface({ input: child.stdout });
    const rows = [], cursors = new Set();
    let finished = false;
    const timeout = setTimeout(() => end(Error('모델 목록 조회 시간이 초과되었습니다.')), 25000);
    function end(error, result) {
      if (finished) return;
      finished = true;
      clearTimeout(timeout);
      lines.close();
      child.stdin.end();
      child.kill();
      if (error) reject(error); else resolve(result);
    }
    const send = msg => child.stdin.write(JSON.stringify(msg)+'\n');
    const list = cursor => send({ id:2, method:'model/list', params:{ includeHidden:false, modelProvider:'openai', limit:100, cursor } });
    child.once('error', error => end(error));
    child.stdin.on('error', error => end(error));
    child.once('close', () => end(Error('계정에서 모델 목록을 가져오지 못했습니다.')));
    lines.on('line', line => {
      let msg;
      try { msg=JSON.parse(line); } catch { return; }
      if (codex && (msg.id===1 || msg.id===2) && msg.error) return end(Error('Codex 모델 조회에 실패했습니다.'));
      if (codex && msg.id===1 && msg.result) { send({method:'initialized'}); list(null); }
      if (codex && msg.id===2) {
        if (!Array.isArray(msg.result?.data)) return end(Error('Codex 모델 목록 형식을 확인하세요.'));
        rows.push(...msg.result.data);
        const cursor = msg.result.nextCursor;
        if (!cursor) return end(null,codexChoices(rows));
        if (cursors.has(cursor)) return end(Error('Codex 모델 페이지가 반복되었습니다.'));
        cursors.add(cursor); list(cursor);
      }
      if (!codex && msg.type==='control_response' && msg.response?.request_id==='ft-models') {
        const models = msg.response.response?.models;
        if (!Array.isArray(models)) return end(Error('Claude 모델 목록을 확인할 수 없습니다.'));
        end(null,claudeChoices(models));
      }
    });
    if (codex) send({id:1,method:'initialize',params:{clientInfo:{name:'forteacher',version:'1'}}});
    else send({type:'control_request',request_id:'ft-models',request:{subtype:'initialize'}});
  });
}

export function withDefaultChoice(choices) {
  if (!choices.length || choices.some(item => item.id === '')) return choices;
  const preferred = choices.find(item => item.isDefault);
  return [{ id: '', label: '계정 기본 모델', efforts: preferred?.efforts || [] }, ...choices];
}

export function resolveSelection(choices, model, effort) {
  return choices.some(item => {
    if (typeof effort !== 'string' || (effort && !item.efforts.includes(effort))) return false;
    return model === (item.variants?.[effort] || item.id);
  });
}
