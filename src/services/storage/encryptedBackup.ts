import type { MonthlyCheckpointRecord } from './attendDb';

export interface EncryptedBackupEnvelope {
  format: 'attend-guard-encrypted-backup';
  version: 1;
  algorithm: 'AES-GCM';
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  saltBase64: string;
  ivBase64: string;
  ciphertextBase64: string;
  exportedAt: string;
  monthsCount: number;
}

const PBKDF2_ITERATIONS = 100_000;

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function deriveAesKey(passphrase: string, salt: Uint8Array): Promise<CryptoKey> {
  const encoder = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encoder.encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey'],
  );

  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

/**
 * 학급 월별 체크포인트 배열을 PBKDF2 + AES-256-GCM으로 암호화합니다.
 * - 학생 실명이 평문 파일로 유출되지 않도록 비밀번호(4자 이상)를 강제합니다.
 */
export async function encryptCheckpointsBackup(
  records: MonthlyCheckpointRecord[],
  passphrase: string,
): Promise<EncryptedBackupEnvelope> {
  if (passphrase.trim().length < 4) {
    throw new Error('백업 암호화 비밀번호는 4자 이상 입력해 주세요.');
  }

  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(passphrase, salt);

  const plaintext = new TextEncoder().encode(JSON.stringify({ records }));
  const cipherBuffer = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    key,
    plaintext,
  );

  return {
    format: 'attend-guard-encrypted-backup',
    version: 1,
    algorithm: 'AES-GCM',
    kdf: 'PBKDF2-SHA256',
    iterations: PBKDF2_ITERATIONS,
    saltBase64: bytesToBase64(salt),
    ivBase64: bytesToBase64(iv),
    ciphertextBase64: bytesToBase64(new Uint8Array(cipherBuffer)),
    exportedAt: new Date().toISOString(),
    monthsCount: records.length,
  };
}

/**
 * 암호화된 .agbackup.json 파일을 비밀번호로 복호화하여 월별 체크포인트 배열을 반환합니다.
 */
export async function decryptCheckpointsBackup(
  jsonText: string,
  passphrase: string,
): Promise<MonthlyCheckpointRecord[]> {
  let envelope: EncryptedBackupEnvelope;
  try {
    envelope = JSON.parse(jsonText) as EncryptedBackupEnvelope;
  } catch {
    throw new Error('유효한 JSON 백업 파일이 아닙니다.');
  }

  if (envelope.format !== 'attend-guard-encrypted-backup' || envelope.version !== 1) {
    throw new Error('지원하지 않는 AttendGuard 백업 형식입니다.');
  }

  const salt = base64ToBytes(envelope.saltBase64);
  const iv = base64ToBytes(envelope.ivBase64);
  const ciphertext = base64ToBytes(envelope.ciphertextBase64);
  const key = await deriveAesKey(passphrase, salt);

  try {
    const plainBuffer = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv as BufferSource },
      key,
      ciphertext as BufferSource,
    );
    const decoded = JSON.parse(new TextDecoder().decode(plainBuffer)) as {
      records?: MonthlyCheckpointRecord[];
    };
    if (!Array.isArray(decoded.records)) {
      throw new Error('복호화된 백업 데이터 구조가 올바르지 않습니다.');
    }
    return decoded.records;
  } catch {
    throw new Error('비밀번호가 일치하지 않거나 백업 파일이 손상되었습니다.');
  }
}

export async function downloadEncryptedBackupFile(
  records: MonthlyCheckpointRecord[],
  passphrase: string,
  label: string,
): Promise<string> {
  const envelope = await encryptCheckpointsBackup(records, passphrase);
  const json = JSON.stringify(envelope, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const safeLabel = label.replace(/\s+/g, '_');
  const fileName = `AttendGuard_암호화백업_${safeLabel}.agbackup.json`;

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2500);
  return fileName;
}
