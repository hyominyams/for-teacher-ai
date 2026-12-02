import { execFileSync } from 'node:child_process';
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

let cached = null;

export function getLocalDbDir() {
  if (process.env.FORTEACHER_LOCAL_DB_DIR) return path.resolve(process.env.FORTEACHER_LOCAL_DB_DIR);
  if (process.platform === 'win32') {
    return path.join(process.env.LOCALAPPDATA || path.join(homedir(), 'AppData', 'Local'), 'ForTeacherAI', 'LocalDB');
  }
  return path.join(homedir(), '.local', 'share', 'ForTeacherAI', 'LocalDB');
}

function writeAtomic(filePath, content, mode = 0o600) {
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  writeFileSync(tmp, content, { mode });
  renameSync(tmp, filePath);
  if (process.platform !== 'win32') {
    try { chmodSync(filePath, mode); } catch { /* Best effort on restrictive FS. */ }
  }
}

export function getMasterKeyInfo() {
  if (cached && cached.dir === getLocalDbDir()) return cached;
  const dir = getLocalDbDir();
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const hostExe = process.env.FORTEACHER_HOST_EXE;
  const useDpapi = process.platform === 'win32' && Boolean(hostExe) && existsSync(hostExe);

  if (useDpapi) {
    const keyPath = path.join(dir, 'key.dpapi');
    let key;
    if (existsSync(keyPath)) {
      const protectedBlob = readFileSync(keyPath);
      key = execFileSync(hostExe, ['--dpapi-unprotect'], { input: protectedBlob, windowsHide: true, timeout: 10000 });
      if (key.length !== 32) throw new Error('로컬 암호화 키 길이가 올바르지 않습니다.');
    } else {
      key = randomBytes(32);
      const protectedBlob = execFileSync(hostExe, ['--dpapi-protect'], { input: key, windowsHide: true, timeout: 10000 });
      writeAtomic(keyPath, protectedBlob);
    }
    cached = { dir, key, mode: 'Windows DPAPI + AES-256-GCM' };
    return cached;
  }

  const keyPath = path.join(dir, 'key.bin');
  let key;
  if (existsSync(keyPath)) {
    key = readFileSync(keyPath);
    if (key.length !== 32) throw new Error('로컬 암호화 키 길이가 올바르지 않습니다.');
  } else {
    key = randomBytes(32);
    writeAtomic(keyPath, key, 0o600);
  }
  cached = { dir, key, mode: process.platform === 'win32' ? '로컬 사용자 키 + AES-256-GCM' : '로컬 파일 키(0600) + AES-256-GCM' };
  return cached;
}

export function resetMasterKeyCache() {
  cached = null;
}

export function encryptValue(value) {
  const { key } = getMasterKeyInfo();
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const plaintext = Buffer.from(JSON.stringify(value), 'utf8');
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
}

export function decryptValue(payload) {
  if (typeof payload !== 'string' || !payload.startsWith('v1:')) {
    throw new Error('암호화된 로컬 기록을 복호화할 수 없습니다.');
  }
  const parts = payload.split(':');
  if (parts.length !== 4) throw new Error('암호화된 로컬 기록 형식이 손상되었습니다.');
  const { key } = getMasterKeyInfo();
  const iv = Buffer.from(parts[1], 'base64');
  const tag = Buffer.from(parts[2], 'base64');
  const data = Buffer.from(parts[3], 'base64');
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  const decrypted = Buffer.concat([decipher.update(data), decipher.final()]);
  return JSON.parse(decrypted.toString('utf8'));
}

export function encryptBackupEnvelope(payload, passphrase) {
  if (typeof passphrase !== 'string' || passphrase.length < 4) {
    throw new Error('백업 비밀번호는 4자 이상 입력해주세요.');
  }
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const key = scryptSync(passphrase, salt, 32, { N: 16384, r: 8, p: 1 });
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const plaintext = Buffer.from(JSON.stringify(payload), 'utf8');
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    format: 'forteacher-local-backup-v1',
    kdf: 'scrypt',
    cipher: 'aes-256-gcm',
    salt: salt.toString('base64'),
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    data: encrypted.toString('base64'),
    createdAt: new Date().toISOString()
  };
}

export function decryptBackupEnvelope(envelope, passphrase) {
  if (!envelope || envelope.format !== 'forteacher-local-backup-v1' || typeof passphrase !== 'string' || !passphrase) {
    throw new Error('백업 파일 형식이나 비밀번호를 확인해주세요.');
  }
  const salt = Buffer.from(envelope.salt || '', 'base64');
  const iv = Buffer.from(envelope.iv || '', 'base64');
  const tag = Buffer.from(envelope.tag || '', 'base64');
  const data = Buffer.from(envelope.data || '', 'base64');
  if (salt.length !== 16 || iv.length !== 12 || tag.length !== 16 || !data.length) {
    throw new Error('백업 파일이 손상되었습니다.');
  }
  const key = scryptSync(passphrase, salt, 32, { N: 16384, r: 8, p: 1 });
  try {
    const decipher = createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(data), decipher.final()]);
    return JSON.parse(decrypted.toString('utf8'));
  } catch {
    throw new Error('비밀번호가 맞지 않거나 백업 파일이 손상되었습니다.');
  }
}
