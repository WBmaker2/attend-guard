import type {
  AttendanceAlert,
  LocalClassRoster,
  NoticeTone,
  SchoolAttendPolicy,
} from '../../types/attendance';
import { resolveStudentDisplayName } from '../privacy/classRosterAnonymizer';

function getGreetingAndClosing(
  tone: NoticeTone,
  sender: string,
): { greeting: string; closing: string } {
  if (tone === 'formal') {
    return {
      greeting: `안녕하십니까, ${sender}입니다.`,
      closing: '원활한 월말 출결 마감을 위해 협조 부탁드립니다. 감사합니다.',
    };
  }
  if (tone === 'urgent') {
    return {
      greeting: `안녕하세요, ${sender}입니다. 월말 나이스(NEIS) 출결 마감이 임박하여 급히 안내드립니다.`,
      closing: '기한 내 확인·제출해 주셔야 출석인정 처리가 가능하오니 바쁘시겠지만 오늘 중 회신 부탁드립니다.',
    };
  }
  return {
    greeting: `안녕하세요, ${sender}입니다 😊`,
    closing: '편하신 방법으로 아이 편이나 하이클래스/e알리미로 전달해 주시면 감사하겠습니다.',
  };
}

/**
 * 브라우저 로컬에서만 학생 실명을 결합해 3가지 톤(따뜻한 담임체 / 공문체 / 마감 임박체)으로
 * 학부모 안내 문자를 조립합니다.
 */
export function formatParentNoticeForAlert(
  alert: AttendanceAlert,
  roster: LocalClassRoster,
  policy: SchoolAttendPolicy,
  tone: NoticeTone = 'warm',
): string {
  const realName = resolveStudentDisplayName(alert.anonId, roster, false);
  const sender = `${policy.schoolName} ${policy.gradeClass} 담임교사 ${policy.teacherName || ''}`.trim();

  if (alert.aiSuggestedNotice && alert.aiSuggestedNotice.trim().length > 0 && tone === 'warm') {
    return alert.aiSuggestedNotice
      .replace(/\{\{학생명\}\}/g, realName)
      .replace(new RegExp(alert.anonId, 'g'), realName);
  }

  const { greeting, closing } = getGreetingAndClosing(tone, sender);

  switch (alert.type) {
    case 'SICK_CONSECUTIVE_CERT_REQUIRED':
      return `${greeting}\n${realName} 학생의 ${alert.dateRange} 질병결석이 수업일 기준 연속 ${policy.consecutiveSickCertDays}일 이상에 해당하여, 월말 출결 마감 시 의사의 진단서 또는 소견서 첨부가 필요합니다.\n${closing} ${realName} 학생의 빠른 쾌유를 바랍니다.`;

    case 'SICK_ABSENCE_NOTE_REQUIRED':
      return `${greeting}\n월말 출결 마감 점검 중 ${realName} 학생의 ${alert.dateRange} 질병결석에 대한 결석계(또는 진료확인서·처방전)가 아직 확인되지 않아 안내드립니다.\n${closing}`;

    case 'FIELD_TRIP_REPORT_OVERDUE':
      return `${greeting}\n${realName} 학생이 다녀온 교외체험학습(${alert.dateRange})의 결과보고서 제출 기한(${policy.fieldTripReportDeadlineDays}일 이내)이 경과하여 안내드립니다.\n${closing}`;

    case 'FIELD_TRIP_MISSING_REPORT':
      return `${greeting}\n${realName} 학생이 다녀온 교외체험학습(${alert.dateRange})의 결과보고서가 아직 미제출 상태로 확인되었습니다.\n${closing}`;

    case 'FIELD_TRIP_MISSING_APPLY':
      return `${greeting}\n${realName} 학생의 교외체험학습(${alert.dateRange})과 관련하여 교외체험학습 신청서 서류가 확인되지 않아 안내드립니다.\n${closing}`;

    case 'FIELD_TRIP_OVER_LIMIT':
      return `${greeting}\n${realName} 학생의 올해 교외체험학습 누적 사용 일수가 학교 연간 허용 한도(${policy.annualFieldTripLimit}일)를 초과한 것으로 확인되었습니다.\n연간 한도 초과 일수는 규정상 출석인정이 어려울 수 있어, 정확한 일정 확인을 위해 편하실 때 연락 부탁드립니다.`;

    case 'FIELD_TRIP_NEAR_LIMIT':
      return `${greeting}\n${realName} 학생의 올해 교외체험학습 연간 허용 일수(${policy.annualFieldTripLimit}일) 중 잔여 일수가 얼마 남지 않아 미리 안내드립니다.\n추후 교외체험학습 신청 시 참고 부탁드리며, 궁금하신 점은 언제든 문의해 주세요.`;

    case 'RECOGNIZED_EVIDENCE_REQUIRED':
      return `${greeting}\n${realName} 학생의 ${alert.dateRange} 출석인정결석 처리를 위해 관련 증빙서류(${alert.requiredDocLabel})가 필요합니다.\n${closing}`;

    case 'LONG_UNEXCUSED_ABSENCE_RISK':
    case 'UNEXCUSED_CONSECUTIVE_ALERT':
      return `${greeting}\n${realName} 학생이 ${alert.dateRange} 기간 동안 등교하지 않아 아이의 건강과 안전이 염려되어 연락드립니다.\n확인하시는 대로 회신이나 통화 부탁드리겠습니다.`;

    case 'UNEXCUSED_TARDY_PATTERN':
      return `${greeting}\n이달 ${realName} 학생의 등교 시간 및 출결 확인 중 지각·조퇴가 여러 차례 누적되어 가정에서도 함께 살펴보실 수 있도록 안내드립니다.\n아이가 편안하게 학교생활을 이어갈 수 있도록 함께 지도하겠습니다. 감사합니다.`;

    case 'SIGNATURE_OR_STAMP_MISSING':
      return `${greeting}\n제출해 주신 ${realName} 학생의 출결 증빙서류(${alert.dateRange}) 중 ${alert.requiredDocLabel} 항목이 누락되어 있어 안내드립니다.\n${closing}`;

    case 'DATE_MISMATCH_WITH_EVIDENCE':
    default:
      return `${greeting}\n${realName} 학생의 ${alert.dateRange} 출결 기록과 제출된 증빙서류 일자를 대조하는 과정에서 확인이 필요한 부분이 있어 안내드립니다.\n편하실 때 확인 후 회신 부탁드립니다. 감사합니다.`;
  }
}

export function formatCombinedParentNoticeForStudent(
  anonId: string,
  studentAlerts: AttendanceAlert[],
  roster: LocalClassRoster,
  policy: SchoolAttendPolicy,
  tone: NoticeTone = 'warm',
): string {
  if (studentAlerts.length === 1) {
    return formatParentNoticeForAlert(studentAlerts[0], roster, policy, tone);
  }
  const realName = resolveStudentDisplayName(anonId, roster, false);
  const sender = `${policy.schoolName} ${policy.gradeClass} 담임교사 ${policy.teacherName || ''}`.trim();
  const { greeting, closing } = getGreetingAndClosing(tone, sender);

  const bullets = studentAlerts
    .map((a, idx) => `${idx + 1}. [${a.dateRange}] ${a.title} — ${a.requiredDocLabel}`)
    .join('\n');

  return `${greeting}\n${policy.targetYearMonth} 월말 출결 마감 점검 중 ${realName} 학생과 관련하여 아래 사항의 확인이 필요하여 한꺼번에 안내드립니다.\n\n${bullets}\n\n${closing}`;
}

export function formatBulkParentNotices(
  alerts: AttendanceAlert[],
  roster: LocalClassRoster,
  policy: SchoolAttendPolicy,
  tone: NoticeTone = 'warm',
): { count: number; text: string } {
  const unresolved = alerts.filter((a) => !a.resolved);
  const grouped = new Map<string, AttendanceAlert[]>();

  for (const alert of unresolved) {
    const list = grouped.get(alert.anonId) ?? [];
    list.push(alert);
    grouped.set(alert.anonId, list);
  }

  const sections: string[] = [];
  for (const [anonId, studentAlerts] of grouped.entries()) {
    const label = resolveStudentDisplayName(anonId, roster, true);
    const body = formatCombinedParentNoticeForStudent(anonId, studentAlerts, roster, policy, tone);
    sections.push(`━━━ [${label} 학부모님 안내] ━━━\n${body}`);
  }

  return {
    count: grouped.size,
    text: sections.join('\n\n'),
  };
}
