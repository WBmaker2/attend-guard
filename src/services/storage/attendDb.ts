import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type {
  AiCrossCheckResult,
  EvidenceDocItem,
  RawAttendanceRow,
  SchoolAttendPolicy,
} from '../../types/attendance';

export interface MonthlyCheckpointRecord {
  yearMonth: string; // primary key (YYYY-MM)
  policy: SchoolAttendPolicy;
  rawRows: RawAttendanceRow[];
  evidenceDocs: EvidenceDocItem[];
  resolvedAlertIds: string[];
  sentNoticesByAlertId?: Record<string, string>;
  aiCrossCheck: AiCrossCheckResult | null;
  updatedAt: string;
}

interface AttendGuardDB extends DBSchema {
  checkpoints: {
    key: string;
    value: MonthlyCheckpointRecord;
  };
}

const DB_NAME = 'attend-guard-db';
const DB_VERSION = 1;

let dbPromise: Promise<IDBPDatabase<AttendGuardDB>> | null = null;

function getDb(): Promise<IDBPDatabase<AttendGuardDB>> {
  if (!dbPromise) {
    dbPromise = openDB<AttendGuardDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('checkpoints')) {
          db.createObjectStore('checkpoints', { keyPath: 'yearMonth' });
        }
      },
    });
  }
  return dbPromise;
}

export async function saveMonthlyCheckpoint(record: MonthlyCheckpointRecord): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const db = await getDb();
  const sanitizedDocs = record.evidenceDocs.map((doc) => ({
    ...doc,
    originalDataUrl: undefined,
  }));
  await db.put('checkpoints', {
    ...record,
    evidenceDocs: sanitizedDocs,
    updatedAt: new Date().toISOString(),
  });
}

export async function loadMonthlyCheckpoint(
  yearMonth: string,
): Promise<MonthlyCheckpointRecord | undefined> {
  if (typeof indexedDB === 'undefined') return undefined;
  const db = await getDb();
  return db.get('checkpoints', yearMonth);
}

export async function loadAllMonthlyCheckpoints(): Promise<MonthlyCheckpointRecord[]> {
  if (typeof indexedDB === 'undefined') return [];
  const db = await getDb();
  const all = await db.getAll('checkpoints');
  return all.sort((a, b) => a.yearMonth.localeCompare(b.yearMonth));
}

export async function replaceAllMonthlyCheckpoints(
  records: MonthlyCheckpointRecord[],
): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const db = await getDb();
  const tx = db.transaction('checkpoints', 'readwrite');
  await tx.store.clear();
  for (const record of records) {
    await tx.store.put({
      ...record,
      evidenceDocs: record.evidenceDocs.map((doc) => ({ ...doc, originalDataUrl: undefined })),
    });
  }
  await tx.done;
}

export async function listSavedCheckpointMonths(): Promise<string[]> {
  if (typeof indexedDB === 'undefined') return [];
  const db = await getDb();
  const keys = await db.getAllKeys('checkpoints');
  return keys.sort().reverse();
}

export async function deleteMonthlyCheckpoint(yearMonth: string): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const db = await getDb();
  await db.delete('checkpoints', yearMonth);
}
