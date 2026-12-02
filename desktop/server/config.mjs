import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import neisUrls from '../electron/neis-urls.cjs';

export const VALID_PROVIDERS = ['web', 'codex', 'agy', 'claude'];
export const LOCAL_PROVIDERS = ['codex', 'agy', 'claude'];
const MODEL_ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,99}$/;

export function getConfigDir() {
  if (process.env.FORTEACHER_CONFIG_DIR) return path.resolve(process.env.FORTEACHER_CONFIG_DIR);
  if (process.platform === 'win32') {
    return path.join(process.env.LOCALAPPDATA || path.join(homedir(), 'AppData', 'Local'), 'ForTeacherAI');
  }
  return path.join(homedir(), '.local', 'share', 'ForTeacherAI');
}

export function getConfigPath() {
  return path.join(getConfigDir(), 'desktop-config.json');
}

export function defaultConfig() {
  return {
    provider: 'web',
    models: {
      codex: '',
      agy: '',
      claude: ''
    },
    neisUrl: 'https://neis.go.kr'
  };
}

export function normalizeConfig(raw) {
  const base = defaultConfig();
  if (!raw || typeof raw !== 'object') return base;
  if (VALID_PROVIDERS.includes(raw.provider)) {
    base.provider = raw.provider;
  }
  if (raw.models && typeof raw.models === 'object') {
    for (const p of LOCAL_PROVIDERS) {
      const val = typeof raw.models[p] === 'string' ? raw.models[p].trim() : '';
      base.models[p] = val && MODEL_ID_RE.test(val) ? val : '';
    }
  }
  if (neisUrls.isPortalUrl(raw.neisUrl)) base.neisUrl = new URL(raw.neisUrl).href;
  return base;
}

export function readDesktopConfig() {
  const file = getConfigPath();
  if (!existsSync(file)) return defaultConfig();
  try {
    return normalizeConfig(JSON.parse(readFileSync(file, 'utf8')));
  } catch {
    return defaultConfig();
  }
}

export function writeDesktopConfig(patch) {
  const current = readDesktopConfig();
  const merged = {
    ...current,
    ...(patch && typeof patch === 'object' ? patch : {}),
    models: {
      ...current.models,
      ...(patch?.models && typeof patch.models === 'object' ? patch.models : {})
    }
  };
  if (typeof patch?.model === 'string' && LOCAL_PROVIDERS.includes(merged.provider)) {
    merged.models[merged.provider] = patch.model.trim();
  }
  const normalized = normalizeConfig(merged);
  const dir = getConfigDir();
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = getConfigPath();
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  writeFileSync(tmp, JSON.stringify(normalized, null, 2), { encoding: 'utf8', mode: 0o600 });
  renameSync(tmp, file);
  return normalized;
}
