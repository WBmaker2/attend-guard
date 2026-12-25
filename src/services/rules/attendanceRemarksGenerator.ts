import type {
  AnnualLedgerSummary,
  NeisRemarkRow,
  SchoolAttendPolicy,
} from '../../types/attendance';

/**
 * 초등학교 학교생활기록부 기재요령 위반 가능 단어(상세 병명·의료기관명 등) 점검 패턴
 */
const FORBIDDEN_REMARK_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  {
    label: '상세 병명 기재 금지 (질병 사유는 포괄 표현 사용)',
    regex: /(독감|인플루엔자|코로나|수두|수족구|장염|폐렴|천식|아토피|우울증|ADHD|틱장애|백혈병|수술명)/i,
  },
  {
    label: '의료기관명 기재 금지',
    regex: /([가-힣]+(?:병원|의원|소아과|이비인후과|치과|내과|클리닉))/,
  },
];

export function validateNeisRemarkCompliance(remark: string): string[] {
  const warnings: string[] = [];
  for (const rule of FORBIDDEN_REMARK_PATTERNS) {
    if (rule.regex.test(remark)) {
      warnings.push(rule.label);
    }
  }
  return warnings;
}

/**
 * 연간 출결 원장을 기반으로 2026 초등 나이스 생활기록부 출결상황 특기사항 초안을 생성합니다.
 * - 결석·지각·조퇴·결과가 모두 0회인 경우(출석인정·교외체험학습 제외) → "개근" 자동 생성
 * - 장기결석(기준일 이상) 및 반복 미인정 지각·조퇴 학생 → 병명/기관명 없이 규정 준수 초안 생성
 */
export function generateNeisAttendanceRemarks(
  ledger: AnnualLedgerSummary,
  policy: SchoolAttendPolicy,
): NeisRemarkRow[] {
  const longThreshold = Math.max(5, policy.longAbsenceAlertDays ?? 7);

  return ledger.students.map((student) => {
    const parts: string[] = [];

    if (student.isPerfectAttendance) {
      parts.push('개근');
    } else {
      if (student.totalUnexcusedAbsenceDays >= longThreshold) {
        parts.push(`장기결석(미인정 ${student.totalUnexcusedAbsenceDays}일)`);
      } else if (student.totalUnexcusedAbsenceDays >= 2) {
        parts.push(`미인정결석(${student.totalUnexcusedAbsenceDays}일) 관련 가정 연계 지도`);
      }

      if (student.totalSickAbsenceDays >= longThreshold) {
        parts.push(`장기결석(질병 ${student.totalSickAbsenceDays}일, 건강 회복을 위한 치료 및 요양)`);
      }

      if (student.totalOtherAbsenceDays >= longThreshold) {
        parts.push(`장기결석(기타 ${student.totalOtherAbsenceDays}일)`);
      }

      if (student.totalUnexcusedTardyLeave >= policy.unexcusedTardyAlertCount) {
        parts.push(
          `반복적인 미인정 지각·조퇴(${student.totalUnexcusedTardyLeave}회)로 등교 습관 형성 및 가정 연계 지도를 실시함`,
        );
      }
    }

    const draftRemark = parts.join('. ');
    const warnings = validateNeisRemarkCompliance(draftRemark);

    return {
      studentKey: student.studentKey,
      studentNumber: student.studentNumber,
      studentName: student.studentName,
      anonId: student.anonId,
      isPerfectAttendance: student.isPerfectAttendance,
      draftRemark,
      warnings,
    };
  });
}
