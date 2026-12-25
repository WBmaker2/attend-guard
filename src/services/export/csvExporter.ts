import type {
  AttendanceAuditResult,
  LocalClassRoster,
  SchoolAttendPolicy,
} from '../../types/attendance';
import { resolveStudentDisplayName } from '../privacy/classRosterAnonymizer';

function escapeCsvCell(value: string | number): string {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * 브라우저 로컬에서 학생 실명을 재결합한 월말 출결 증빙 점검표 CSV를 생성합니다 (UTF-8 BOM 포함).
 */
export function buildReidentifiedAuditCsv(
  policy: SchoolAttendPolicy,
  audit: AttendanceAuditResult,
  roster: LocalClassRoster,
): string {
  const headers = [
    '학교명',
    '학급',
    '점검월',
    '번호',
    '성명',
    '일자',
    '출결유형',
    '수업일수',
    '필수증빙',
    '제출상태',
    '비고',
  ];

  const lines = [headers.map(escapeCsvCell).join(',')];

  for (const row of audit.evidenceChecklist) {
    const student = roster.byAnonId[row.anonId];
    const num = student?.studentNumber ?? '';
    const name = student?.studentName ?? resolveStudentDisplayName(row.anonId, roster, false);
    const statusLabel =
      row.status === 'complete' ? '구비완료' : row.status === 'mismatch' ? '날짜불일치' : '미제출';

    lines.push(
      [
        policy.schoolName,
        policy.gradeClass,
        policy.targetYearMonth,
        num,
        name,
        row.dateRange,
        row.categoryLabel,
        row.schoolDays,
        row.requiredDoc,
        statusLabel,
        row.remarks,
      ]
        .map(escapeCsvCell)
        .join(','),
    );
  }

  return '\uFEFF' + lines.join('\r\n');
}

export function downloadReidentifiedAuditCsv(
  policy: SchoolAttendPolicy,
  audit: AttendanceAuditResult,
  roster: LocalClassRoster,
): string {
  const csv = buildReidentifiedAuditCsv(policy, audit, roster);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const safeGradeClass = policy.gradeClass.replace(/\s+/g, '_');
  const fileName = `월말출결점검표_${policy.targetYearMonth}_${safeGradeClass}.csv`;

  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
  return fileName;
}
