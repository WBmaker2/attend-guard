import type {
  AnonymizedAttendanceEvent,
  BaseRosterStudent,
  LocalClassRoster,
  RawAttendanceRow,
} from '../../types/attendance';

const RRN_PATTERN = /\b\d{6}[- ]?[1-4]\d{6}\b/g;
const PHONE_PATTERN = /\b01[016789][- ]?\d{3,4}[- ]?\d{4}\b/g;
const DETAILED_MEDICAL_PATTERN =
  /(진단명|병명|상병코드|질병분류기호)\s*[:：]?\s*[^\n,;]+/gi;

const BASE_ROSTER_STORAGE_KEY = 'attend_guard_base_roster_v1';

export function loadStoredBaseRoster(): BaseRosterStudent[] {
  try {
    const raw = localStorage.getItem(BASE_ROSTER_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveStoredBaseRoster(roster: BaseRosterStudent[]): void {
  try {
    localStorage.setItem(BASE_ROSTER_STORAGE_KEY, JSON.stringify(roster));
  } catch {
    // ignore storage errors
  }
}

/**
 * 줄바꿈 텍스트("1 김민준", "2\t이서연", "3,박도윤" 또는 이름만 나열)를 고정 학급 명단으로 파싱합니다.
 */
export function parseBaseRosterText(text: string): BaseRosterStudent[] {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const result: BaseRosterStudent[] = [];
  let autoNum = 1;

  for (const line of lines) {
    // 헤더 줄 건너뛰기
    if (/^(번호|출석번호|학번)\s*[\t, ]+(성명|이름|학생명)/.test(line)) continue;

    const match = line.match(/^(\d{1,3})\s*(?:번)?\s*[\t,.\s]+\s*(.+)$/);
    if (match) {
      const num = String(Number.parseInt(match[1], 10));
      const name = match[2].trim().split(/[\t,]/)[0].trim();
      if (name) {
        result.push({ studentNumber: num, studentName: name });
        autoNum = Math.max(autoNum, Number(num) + 1);
      }
    } else {
      const name = line.split(/[\t,]/)[0].trim();
      if (name) {
        result.push({ studentNumber: String(autoNum), studentName: name });
        autoNum += 1;
      }
    }
  }
  return result;
}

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
 * RawAttendanceRow 배열과 선택적 고정 학급 명단(개근 학생 포함)을 결합하여
 * 성명·학번은 브라우저 로컬 메모리(LocalClassRoster)에만 분리 보관하고 Zero-PII 이벤트를 생성합니다.
 */
export function anonymizeAttendanceRows(
  rows: RawAttendanceRow[],
  baseRoster: BaseRosterStudent[] = [],
): {
  roster: LocalClassRoster;
  events: AnonymizedAttendanceEvent[];
} {
  const byAnonId: LocalClassRoster['byAnonId'] = {};
  const byStudentKey: Record<string, string> = {};
  const orderedAnonIds: string[] = [];

  const uniqueStudents: Array<{ key: string; studentNumber: string; studentName: string }> = [];
  const seenKeys = new Set<string>();

  const registerStudent = (rawNum: string, rawName: string) => {
    const num = String(rawNum ?? '').trim();
    const name = String(rawName ?? '').trim();
    if (!num && !name) return;
    const key = `${num}::${name}`;
    if (!seenKeys.has(key)) {
      seenKeys.add(key);
      uniqueStudents.push({ key, studentNumber: num, studentName: name });
    }
  };

  for (const student of baseRoster) {
    registerStudent(student.studentNumber, student.studentName);
  }
  for (const row of rows) {
    registerStudent(row.studentNumber, row.studentName);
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
 * 증빙 파일명(예: "김민준_체험학습신청서.pdf", "05번_진단서.jpg")에서 로컬 명단과 일치하는 학생 익명번호를 자동 추론합니다.
 */
export function inferStudentAnonIdFromFileName(
  fileName: string,
  roster: LocalClassRoster,
): string | null {
  const normalized = fileName.normalize('NFC');
  // 1. 실명 매칭 (2자 이상)
  for (const anonId of roster.orderedAnonIds) {
    const entry = roster.byAnonId[anonId];
    if (entry.studentName.length >= 2 && normalized.includes(entry.studentName)) {
      return anonId;
    }
  }
  // 2. 익명번호("학생05" / "학생 05") 매칭
  const anonMatch = normalized.match(/학생\s*0?(\d{1,2})/);
  if (anonMatch) {
    const target = `학생 ${anonMatch[1].padStart(2, '0')}`;
    if (roster.byAnonId[target]) return target;
  }
  // 3. 출석번호("05번", "5번", 선두 "05_") 매칭
  const numMatch = normalized.match(/(?:^|[\s_-])0?(\d{1,2})(?:번|[\s_-])/);
  if (numMatch) {
    const targetNum = String(Number.parseInt(numMatch[1], 10));
    for (const anonId of roster.orderedAnonIds) {
      if (roster.byAnonId[anonId].studentNumber === targetNum) {
        return anonId;
      }
    }
  }
  return null;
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
