import { describe, expect, it } from 'vitest';
import {
  decryptCheckpointsBackup,
  encryptCheckpointsBackup,
} from '../services/storage/encryptedBackup';
import { DEFAULT_SCHOOL_POLICY } from '../services/sampleData';
import type { MonthlyCheckpointRecord } from '../services/storage/attendDb';

describe('encryptedBackup (AES-256-GCM)', () => {
  const sampleRecord: MonthlyCheckpointRecord = {
    yearMonth: '2026-05',
    policy: DEFAULT_SCHOOL_POLICY,
    rawRows: [
      {
        id: 'row-1',
        studentNumber: '1',
        studentName: '김민준',
        date: '2026-05-04',
        category: 'FIELD_TRIP',
        rawTypeLabel: '교외체험학습',
        unitDays: 1,
      },
    ],
    evidenceDocs: [],
    resolvedAlertIds: [],
    aiCrossCheck: null,
    updatedAt: '2026-05-31T00:00:00.000Z',
  };

  it('학생 실명을 암호화해 평문이 노출되지 않게 하고 올바른 비밀번호로 복호화한다', async () => {
    const envelope = await encryptCheckpointsBackup([sampleRecord], 'teacher2026!');
    const serialized = JSON.stringify(envelope);

    expect(envelope.format).toBe('attend-guard-encrypted-backup');
    expect(serialized).not.toContain('김민준');
    expect(serialized).not.toContain('한빛초등학교');

    const restored = await decryptCheckpointsBackup(serialized, 'teacher2026!');
    expect(restored).toHaveLength(1);
    expect(restored[0].rawRows[0].studentName).toBe('김민준');
  });

  it('비밀번호가 틀리면 복호화를 거부하고 에러를 발생시킨다', async () => {
    const envelope = await encryptCheckpointsBackup([sampleRecord], 'correct-pass');
    await expect(
      decryptCheckpointsBackup(JSON.stringify(envelope), 'wrong-pass'),
    ).rejects.toThrow(/비밀번호가 일치하지 않거나/);
  });
});
