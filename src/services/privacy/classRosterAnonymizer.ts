import type {
  AnonymizedAttendanceEvent,
  LocalClassRoster,
  RawAttendanceRow,
} from '../../types/attendance';

const RRN_PATTERN = /\b\d{6}[- ]?[1-4]\d{6}\b/g;
const PHONE_PATTERN = /\b01[016789][- ]?\d{3,4}[- ]?\d{4}\b/g;
const DETAILED_MEDICAL_PATTERN =
  /(진단명|병명|상병코드|질병분류기호)\s*[:：]?\s*[^\n,;]+/gi;

/**
 * 비고란(note)에 실수로 섞여 들어간 주민등록번호, 휴대전화번호, 학생 실명, 상세 병명을 제거합니다.
 */
export function sanitizeAttendanceNote(
  note: string | undefined,
  studentNamesToStrip: string[],
): string {
  if (!note) return '';
  let cleaned = note
    .replace(RRN_PATTERN, '[주민번호 마스킹]')
    .replace(PHONE_PATTERN, '[연락처 마스킹]')
    .replace(DETAILED_MEDICAL_PATTERN, '[진단정보 마스킹]');

  for (const name of studentNamesToStrip) {
    const trimmed = name.trim();
    if (trimmed.length >= 2) {
      cleaned = cleaned.split(trimmed).join('[학생]');
    }
  }
  return cleaned.trim();
}

/**
 * RawAttendanceRow 배열에서 성명·학번을 브라우저 로컬 메모리(LocalClassRoster)에만 분리 보관하고,
 * 외부 전송 및 규칙 엔진에 사용할 Zero-PII AnonymizedAttendanceEvent 배열을 생성합니다.
 */
export function anonymizeAttendanceRows(rows: RawAttendanceRow[]): {
  roster: LocalClassRoster;
  events: AnonymizedAttendanceEvent[];
} {
  const byAnonId: LocalClassRoster['byAnonId'] = {};
  const byStudentKey: Record<string, string> = {};
  const orderedAnonIds: string[] = [];

  // 번호 순 정렬로 일관된 학생 01~30 익명 ID 부여
  const uniqueStudents: Array<{ key: string; studentNumber: string; studentName: string }> = [];
  const seenKeys = new Set<string>();

  for (const row of rows) {
    const num = String(row.studentNumber ?? '').trim();
    const name = String(row.studentName ?? '').trim();
    const key = `${num}::${name}`;
    if (!seenKeys.has(key)) {
      seenKeys.add(key);
      uniqueStudents.push({ key, studentNumber: num, studentName: name });
    }
  }

  uniqueStudents.sort((a, b) => {
    const nA = Number.parseInt(a.studentNumber, 10);
    const nB = Number.parseInt(b.studentNumber, 10);
    if (!Number.isNaN(nA) && !Number.isNaN(nB) && nA !== nB) {
      return nA - nB;
    }
    return a.studentNumber.localeCompare(b.studentNumber, 'ko');
  });

  uniqueStudents.forEach((student, idx) => {
    const anonId = `학생 ${String(idx + 1).padStart(2, '0')}`;
    byAnonId[anonId] = {
      anonId,
      studentNumber: student.studentNumber || String(idx + 1),
      studentName: student.studentName || anonId,
    };
    byStudentKey[student.key] = anonId;
    orderedAnonIds.push(anonId);
  });

  const allStudentNames = uniqueStudents.map((s) => s.studentName).filter(Boolean);

  const events: AnonymizedAttendanceEvent[] = rows.map((row) => {
    const key = `${String(row.studentNumber ?? '').trim()}::${String(row.studentName ?? '').trim()}`;
    const anonId = byStudentKey[key];
    return {
      id: row.id,
      anonId,
      date: row.date,
      endDate: row.endDate,
      category: row.category,
      unitDays: row.unitDays,
      noteSanitized: sanitizeAttendanceNote(row.note, allStudentNames),
      priorFieldTripDays: row.priorFieldTripDays ?? 0,
      hasApplicationDoc: Boolean(row.hasApplicationDoc),
      hasReportDoc: Boolean(row.hasReportDoc),
      hasMedicalCert: Boolean(row.hasMedicalCert),
      hasAbsenceNote: Boolean(row.hasAbsenceNote),
    };
  });

  return {
    roster: {
      byAnonId,
      byStudentKey,
      orderedAnonIds,
    },
    events,
  };
}

/**
 * 익명 ID를 브라우저 로컬에서만 실명/학번으로 복원합니다.
 */
export function resolveStudentDisplayName(
  anonId: string,
  roster: LocalClassRoster,
  includeNumber = true,
): string {
  const entry = roster.byAnonId[anonId];
  if (!entry) return anonId;
  return includeNumber && entry.studentNumber
    ? `${entry.studentNumber}번 ${entry.studentName}`
    : entry.studentName;
}

/**
 * 외부 API 페이로드에 학생 실명이나 주민등록번호가 단 하나도 포함되지 않았는지 단언(검증)합니다.
 */
export function assertZeroPiiPayload(payload: unknown, roster: LocalClassRoster): void {
  const serialized = typeof payload === 'string' ? payload : JSON.stringify(payload);
  if (RRN_PATTERN.test(serialized)) {
    throw new Error('Zero-PII 위반 감지: 전송 페이로드에 주민등록번호 패턴이 포함되었습니다.');
  }
  for (const entry of Object.values(roster.byAnonId)) {
    const name = entry.studentName.trim();
    if (name.length >= 2 && serialized.includes(name)) {
      throw new Error(
        `Zero-PII 위반 감지: 전송 페이로드에 학생 실명(${entry.anonId})이 포함되었습니다.`,
      );
    }
  }
}
