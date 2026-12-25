import {
  areConsecutiveSchoolDays,
  getSchoolDaysInRange,
  isSchoolDay,
} from '../../constants/koreanHolidays';
import {
  ATTENDANCE_CATEGORY_LABELS,
  type AnonymizedAttendanceEvent,
  type AttendanceAlert,
  type AttendanceAuditResult,
  type EvidenceChecklistRow,
  type EvidenceDocItem,
  type FieldTripEventSummary,
  type MonthlyTotals,
  type SchoolAttendPolicy,
  type StudentFieldTripSummary,
} from '../../types/attendance';

function roundHalf(value: number): number {
  return Math.round(value * 10) / 10;
}

function datesOverlap(aStart: string, aEnd: string, bStart: string, bEnd: string): boolean {
  if (!aStart || !bStart) return false;
  const ae = aEnd && aEnd >= aStart ? aEnd : aStart;
  const be = bEnd && bEnd >= bStart ? bEnd : bStart;
  return aStart <= be && bStart <= ae;
}

function formatDateRange(start: string, end?: string): string {
  if (!end || end === start) return start;
  return `${start} ~ ${end}`;
}

/**
 * Layer 1: 100% 로컬 결정론적 출결 규칙 엔진 (오프라인 단독 모드 지원)
 * - 공휴일·주말·학교 재량휴업일 제외 교외체험학습 실일수 & 잔여일수 정밀 계산 (전일 1.0 / 반일 0.5)
 * - 연속 병결 3수업일 이상(주말 포함) 의사 진단서·소견서 필수 체크
 * - 교외체험학습 신청서·결과보고서 2종 세트 누락 체크
 * - 출석인정결석 증빙 체크 및 미인정결석/지각·조퇴 조기 경보
 * - 업로드된 증빙서류와 출결표 날짜 불일치·서명/직인 누락 검출
 */
export function runAttendanceRuleEngine(
  events: AnonymizedAttendanceEvent[],
  evidenceDocs: EvidenceDocItem[],
  policy: SchoolAttendPolicy,
  allAnonIds?: string[],
): AttendanceAuditResult {
  const discretionary = policy.discretionaryHolidays ?? [];
  const alerts: AttendanceAlert[] = [];
  const evidenceChecklist: EvidenceChecklistRow[] = [];

  // 참여 학생 집합 구성
  const studentSet = new Set<string>(allAnonIds ?? []);
  for (const ev of events) studentSet.add(ev.anonId);
  for (const doc of evidenceDocs) {
    if (doc.studentAnonId) studentSet.add(doc.studentAnonId);
  }
  const orderedStudents = Array.from(studentSet).sort((a, b) => a.localeCompare(b, 'ko'));

  // 학생별 이벤트 & 증빙 그룹화
  const eventsByStudent = new Map<string, AnonymizedAttendanceEvent[]>();
  const docsByStudent = new Map<string, EvidenceDocItem[]>();
  for (const anonId of orderedStudents) {
    eventsByStudent.set(anonId, []);
    docsByStudent.set(anonId, []);
  }
  for (const ev of events) {
    eventsByStudent.get(ev.anonId)?.push(ev);
  }
  for (const doc of evidenceDocs) {
    if (doc.studentAnonId) {
      docsByStudent.get(doc.studentAnonId)?.push(doc);
    }
  }

  const monthlyTotals: MonthlyTotals = {
    sickAbsenceDays: 0,
    unexcusedAbsenceDays: 0,
    fieldTripDays: 0,
    recognizedAbsenceDays: 0,
    otherAbsenceDays: 0,
    sickTardyLeaveCount: 0,
    unexcusedTardyLeaveCount: 0,
    recognizedTardyLeaveCount: 0,
    totalStudents: orderedStudents.length,
    totalEvents: events.length,
  };

  const fieldTripSummaries: StudentFieldTripSummary[] = [];

  for (const anonId of orderedStudents) {
    const studentEvents = (eventsByStudent.get(anonId) ?? [])
      .slice()
      .sort((a, b) => a.date.localeCompare(b.date));
    const studentDocs = docsByStudent.get(anonId) ?? [];

    // 1. 교외체험학습 잔여일수 및 신청서·보고서 2종 세트 점검
    let priorDays = 0;
    for (const ev of studentEvents) {
      if (ev.priorFieldTripDays > priorDays) {
        priorDays = ev.priorFieldTripDays;
      }
    }

    const fieldTripEvents = studentEvents.filter((ev) => ev.category === 'FIELD_TRIP');
    let currentMonthFieldTripDays = 0;
    const tripEventSummaries: FieldTripEventSummary[] = [];

    for (const ev of fieldTripEvents) {
      const effectiveEnd = ev.endDate && ev.endDate >= ev.date ? ev.endDate : ev.date;
      const schoolDays = getSchoolDaysInRange(ev.date, effectiveEnd, discretionary);
      const isRange = effectiveEnd > ev.date;
      const effectiveDays = isRange
        ? roundHalf(schoolDays.length * (ev.unitDays === 0.5 ? 0.5 : 1))
        : schoolDays.length > 0
          ? roundHalf(ev.unitDays)
          : 0;

      currentMonthFieldTripDays = roundHalf(currentMonthFieldTripDays + effectiveDays);
      monthlyTotals.fieldTripDays = roundHalf(monthlyTotals.fieldTripDays + effectiveDays);

      const matchedApplyDocs = studentDocs.filter(
        (d) => d.docType === 'FIELD_TRIP_APPLY' && datesOverlap(ev.date, effectiveEnd, d.startDate, d.endDate),
      );
      const matchedReportDocs = studentDocs.filter(
        (d) => d.docType === 'FIELD_TRIP_REPORT' && datesOverlap(ev.date, effectiveEnd, d.startDate, d.endDate),
      );

      const hasApplyDoc = ev.hasApplicationDoc || matchedApplyDocs.length > 0;
      const hasReportDoc = ev.hasReportDoc || matchedReportDocs.length > 0;

      tripEventSummaries.push({
        eventId: ev.id,
        startDate: ev.date,
        endDate: effectiveEnd,
        schoolDaysCount: effectiveDays,
        unitDays: ev.unitDays,
        hasApplyDoc,
        hasReportDoc,
      });

      const rangeLabel = formatDateRange(ev.date, effectiveEnd);
      const missingDocs: string[] = [];
      if (!hasApplyDoc) {
        missingDocs.push('교외체험학습 신청서');
        alerts.push({
          id: `ft-apply-${anonId}-${ev.id}`,
          anonId,
          severity: 'warning',
          type: 'FIELD_TRIP_MISSING_APPLY',
          title: '교외체험학습 신청서 미제출',
          description: `${rangeLabel} (${effectiveDays}일 차감) 교외체험학습 신청서가 확인되지 않았습니다.`,
          dateRange: rangeLabel,
          requiredDocLabel: '교외체험학습 신청서',
          resolved: false,
          source: 'rule_engine',
        });
      }
      if (!hasReportDoc) {
        missingDocs.push('교외체험학습 결과보고서');
        alerts.push({
          id: `ft-report-${anonId}-${ev.id}`,
          anonId,
          severity: 'critical',
          type: 'FIELD_TRIP_MISSING_REPORT',
          title: '교외체험학습 결과보고서 미제출',
          description: `${rangeLabel} (${effectiveDays}일 차감) 체험학습 종료 후 결과보고서 제출이 누락되었습니다.`,
          dateRange: rangeLabel,
          requiredDocLabel: '교외체험학습 결과보고서',
          resolved: false,
          source: 'rule_engine',
        });
      }

      evidenceChecklist.push({
        id: `chk-ft-${ev.id}`,
        anonId,
        dateRange: rangeLabel,
        categoryLabel: ev.unitDays === 0.5 ? '교외체험학습(반일)' : '교외체험학습',
        schoolDays: effectiveDays,
        requiredDoc: '신청서 + 결과보고서 (2종)',
        status: missingDocs.length === 0 ? 'complete' : 'missing',
        matchedDocIds: [...matchedApplyDocs, ...matchedReportDocs].map((d) => d.docId),
        remarks: missingDocs.length === 0 ? '2종 구비 완료' : `${missingDocs.join(', ')} 누락`,
      });
    }

    const totalUsedDays = roundHalf(priorDays + currentMonthFieldTripDays);
    const remainingDays = roundHalf(policy.annualFieldTripLimit - totalUsedDays);

    let ftStatus: StudentFieldTripSummary['status'] = 'ok';
    if (remainingDays < 0) {
      ftStatus = 'exceeded';
      alerts.push({
        id: `ft-over-${anonId}`,
        anonId,
        severity: 'critical',
        type: 'FIELD_TRIP_OVER_LIMIT',
        title: `교외체험학습 연간 한도 초과 (${Math.abs(remainingDays)}일 초과)`,
        description: `연간 한도 ${policy.annualFieldTripLimit}일 대비 누적 ${totalUsedDays}일 사용(기사용 ${priorDays}일 + 당월 ${currentMonthFieldTripDays}일). 초과분은 미인정결석 정정 사유가 될 수 있습니다.`,
        dateRange: policy.targetYearMonth,
        requiredDocLabel: '연간 한도 확인 및 출결 정정 검토',
        resolved: false,
        source: 'rule_engine',
      });
    } else if (remainingDays <= 3 && totalUsedDays > 0) {
      ftStatus = 'warning';
      alerts.push({
        id: `ft-near-${anonId}`,
        anonId,
        severity: 'warning',
        type: 'FIELD_TRIP_NEAR_LIMIT',
        title: `교외체험학습 잔여일수 임박 (잔여 ${remainingDays}일)`,
        description: `연간 한도 ${policy.annualFieldTripLimit}일 중 ${totalUsedDays}일 사용 완료. 추가 신청 시 한도 초과 주의가 필요합니다.`,
        dateRange: policy.targetYearMonth,
        requiredDocLabel: '잔여일수 사전 안내',
        resolved: false,
        source: 'rule_engine',
      });
    }

    if (totalUsedDays > 0 || fieldTripEvents.length > 0) {
      fieldTripSummaries.push({
        anonId,
        priorDays,
        currentMonthDays: currentMonthFieldTripDays,
        totalUsedDays,
        remainingDays,
        limitDays: policy.annualFieldTripLimit,
        status: ftStatus,
        tripEvents: tripEventSummaries,
      });
    }

    // 2. 질병결석 연속 3수업일 이상 의사 진단서·소견서 필수 체크
    const sickEvents = studentEvents.filter((ev) => ev.category === 'SICK_ABSENCE');
    const sickDayMap = new Map<
      string,
      { hasMedicalCert: boolean; hasAbsenceNote: boolean; eventIds: string[] }
    >();

    for (const ev of sickEvents) {
      const effectiveEnd = ev.endDate && ev.endDate >= ev.date ? ev.endDate : ev.date;
      const days = getSchoolDaysInRange(ev.date, effectiveEnd, discretionary);
      for (const d of days) {
        const existing = sickDayMap.get(d);
        if (existing) {
          existing.hasMedicalCert = existing.hasMedicalCert || ev.hasMedicalCert;
          existing.hasAbsenceNote = existing.hasAbsenceNote || ev.hasAbsenceNote;
          existing.eventIds.push(ev.id);
        } else {
          sickDayMap.set(d, {
            hasMedicalCert: ev.hasMedicalCert,
            hasAbsenceNote: ev.hasAbsenceNote,
            eventIds: [ev.id],
          });
        }
      }
    }

    const sortedSickDays = Array.from(sickDayMap.keys()).sort();
    monthlyTotals.sickAbsenceDays += sortedSickDays.length;

    // 연속 수업일 스트릭(주말·공휴일 건너뜀) 그룹화
    const sickStreaks: string[][] = [];
    for (const d of sortedSickDays) {
      const lastStreak = sickStreaks[sickStreaks.length - 1];
      if (lastStreak && areConsecutiveSchoolDays(lastStreak[lastStreak.length - 1], d, discretionary)) {
        lastStreak.push(d);
      } else {
        sickStreaks.push([d]);
      }
    }

    for (const streak of sickStreaks) {
      const start = streak[0];
      const end = streak[streak.length - 1];
      const rangeLabel = formatDateRange(start, end);
      const streakLength = streak.length;

      const csvHasMedical = streak.some((d) => sickDayMap.get(d)?.hasMedicalCert);
      const csvHasAbsenceNote = streak.some((d) => sickDayMap.get(d)?.hasAbsenceNote);

      const matchedMedicalDocs = studentDocs.filter(
        (doc) => doc.docType === 'MEDICAL_CERT' && datesOverlap(start, end, doc.startDate, doc.endDate),
      );
      const matchedAbsenceDocs = studentDocs.filter(
        (doc) =>
          (doc.docType === 'ABSENCE_NOTE' || doc.docType === 'MEDICAL_CERT') &&
          datesOverlap(start, end, doc.startDate, doc.endDate),
      );

      if (streakLength >= policy.consecutiveSickCertDays) {
        const hasCert = csvHasMedical || matchedMedicalDocs.length > 0;
        if (!hasCert) {
          alerts.push({
            id: `sick-cert-${anonId}-${start}`,
            anonId,
            severity: 'critical',
            type: 'SICK_CONSECUTIVE_CERT_REQUIRED',
            title: `연속 병결 ${streakLength}일 — 의사 진단서·소견서 필수 누락`,
            description: `${rangeLabel} (수업일 기준 연속 ${streakLength}일 병결)에 대한 의사의 진단서 또는 소견서가 제출되지 않았습니다.`,
            dateRange: rangeLabel,
            requiredDocLabel: '의사 진단서 또는 소견서',
            resolved: false,
            source: 'rule_engine',
          });
        }

        evidenceChecklist.push({
          id: `chk-sick-${anonId}-${start}`,
          anonId,
          dateRange: rangeLabel,
          categoryLabel: `질병결석(연속 ${streakLength}일)`,
          schoolDays: streakLength,
          requiredDoc: '의사 진단서·소견서 필수',
          status: hasCert ? 'complete' : 'missing',
          matchedDocIds: matchedMedicalDocs.map((d) => d.docId),
          remarks: hasCert ? '진단서·소견서 확인 완료' : '진단서·소견서 미제출',
        });
      } else {
        const hasNote = csvHasAbsenceNote || csvHasMedical || matchedAbsenceDocs.length > 0;
        if (!hasNote) {
          alerts.push({
            id: `sick-note-${anonId}-${start}`,
            anonId,
            severity: 'warning',
            type: 'SICK_ABSENCE_NOTE_REQUIRED',
            title: `질병결석(${streakLength}일) 결석계·증빙 확인 필요`,
            description: `${rangeLabel} 질병결석에 대한 결석계 또는 진료확인서 구비 여부를 확인해 주세요.`,
            dateRange: rangeLabel,
            requiredDocLabel: '결석계 (또는 진료확인서·처방전)',
            resolved: false,
            source: 'rule_engine',
          });
        }

        evidenceChecklist.push({
          id: `chk-sick-${anonId}-${start}`,
          anonId,
          dateRange: rangeLabel,
          categoryLabel: '질병결석',
          schoolDays: streakLength,
          requiredDoc: '결석계·진료확인서',
          status: hasNote ? 'complete' : 'missing',
          matchedDocIds: matchedAbsenceDocs.map((d) => d.docId),
          remarks: hasNote ? '증빙 확인 완료' : '결석계 미제출',
        });
      }
    }

    // 3. 기타 출석인정결석 (감염병·경조사 등)
    const recognizedEvents = studentEvents.filter((ev) => ev.category === 'RECOGNIZED_ABSENCE');
    for (const ev of recognizedEvents) {
      const effectiveEnd = ev.endDate && ev.endDate >= ev.date ? ev.endDate : ev.date;
      const days = getSchoolDaysInRange(ev.date, effectiveEnd, discretionary);
      const dayCount = days.length || (isSchoolDay(ev.date, discretionary) ? ev.unitDays : 0);
      monthlyTotals.recognizedAbsenceDays += dayCount;

      const matchedRecDocs = studentDocs.filter(
        (doc) =>
          (doc.docType === 'ATTENDANCE_RECOGNIZED' || doc.docType === 'MEDICAL_CERT') &&
          datesOverlap(ev.date, effectiveEnd, doc.startDate, doc.endDate),
      );
      const hasDoc = ev.hasAbsenceNote || ev.hasMedicalCert || matchedRecDocs.length > 0;
      const rangeLabel = formatDateRange(ev.date, effectiveEnd);

      if (!hasDoc) {
        alerts.push({
          id: `rec-doc-${anonId}-${ev.id}`,
          anonId,
          severity: 'warning',
          type: 'RECOGNIZED_EVIDENCE_REQUIRED',
          title: '출석인정결석 증빙서류 미제출',
          description: `${rangeLabel} 출석인정결석(감염병·경조사 등) 증빙서류가 누락되었습니다.`,
          dateRange: rangeLabel,
          requiredDocLabel: '출석인정 증빙서류(진료확인서·가족관계증명 등)',
          resolved: false,
          source: 'rule_engine',
        });
      }

      evidenceChecklist.push({
        id: `chk-rec-${ev.id}`,
        anonId,
        dateRange: rangeLabel,
        categoryLabel: ATTENDANCE_CATEGORY_LABELS.RECOGNIZED_ABSENCE,
        schoolDays: dayCount,
        requiredDoc: '출석인정 증빙서류',
        status: hasDoc ? 'complete' : 'missing',
        matchedDocIds: matchedRecDocs.map((d) => d.docId),
        remarks: hasDoc ? '증빙 확인 완료' : '출석인정 증빙 누락',
      });
    }

    // 4. 미인정결석 연속 2일 이상 & 미인정 지각·조퇴·결과 누적 경보
    const unexcusedAbsenceEvents = studentEvents.filter((ev) => ev.category === 'UNEXCUSED_ABSENCE');
    const unexcusedDaysSet = new Set<string>();
    for (const ev of unexcusedAbsenceEvents) {
      const effectiveEnd = ev.endDate && ev.endDate >= ev.date ? ev.endDate : ev.date;
      for (const d of getSchoolDaysInRange(ev.date, effectiveEnd, discretionary)) {
        unexcusedDaysSet.add(d);
      }
    }
    const sortedUnexcusedDays = Array.from(unexcusedDaysSet).sort();
    monthlyTotals.unexcusedAbsenceDays += sortedUnexcusedDays.length;

    const unexcusedStreaks: string[][] = [];
    for (const d of sortedUnexcusedDays) {
      const last = unexcusedStreaks[unexcusedStreaks.length - 1];
      if (last && areConsecutiveSchoolDays(last[last.length - 1], d, discretionary)) {
        last.push(d);
      } else {
        unexcusedStreaks.push([d]);
      }
    }

    for (const streak of unexcusedStreaks) {
      if (streak.length >= policy.unexcusedConsecutiveAlertDays) {
        const rangeLabel = formatDateRange(streak[0], streak[streak.length - 1]);
        alerts.push({
          id: `unexcused-streak-${anonId}-${streak[0]}`,
          anonId,
          severity: 'critical',
          type: 'UNEXCUSED_CONSECUTIVE_ALERT',
          title: `연속 미인정결석 ${streak.length}일 조기 경보`,
          description: `${rangeLabel} 수업일 기준 연속 ${streak.length}일 미인정결석이 발생했습니다. 즉시 가정 연락 및 소재·안전 확인 기록을 남겨 주세요.`,
          dateRange: rangeLabel,
          requiredDocLabel: '가정 연락·상담 일지 기록',
          resolved: false,
          source: 'rule_engine',
        });
      }
    }

    const unexcusedTardyEvents = studentEvents.filter((ev) => ev.category === 'UNEXCUSED_TARDY_LEAVE');
    monthlyTotals.unexcusedTardyLeaveCount += unexcusedTardyEvents.length;
    if (unexcusedTardyEvents.length >= policy.unexcusedTardyAlertCount) {
      alerts.push({
        id: `unexcused-tardy-${anonId}`,
        anonId,
        severity: 'warning',
        type: 'UNEXCUSED_TARDY_PATTERN',
        title: `월 누적 미인정 지각·조퇴·결과 ${unexcusedTardyEvents.length}회`,
        description: `기준(${policy.unexcusedTardyAlertCount}회) 이상 누적되었습니다. 생활지도 및 학부모 상담 안내를 권장합니다.`,
        dateRange: formatDateRange(
          unexcusedTardyEvents[0].date,
          unexcusedTardyEvents[unexcusedTardyEvents.length - 1].date,
        ),
        requiredDocLabel: '생활지도·가정 연락 확인',
        resolved: false,
        source: 'rule_engine',
      });
    }

    // 기타 결석·질병/출석인정 지각·조퇴 합계 집계
    for (const ev of studentEvents) {
      if (ev.category === 'OTHER_ABSENCE') {
        const effectiveEnd = ev.endDate && ev.endDate >= ev.date ? ev.endDate : ev.date;
        monthlyTotals.otherAbsenceDays += getSchoolDaysInRange(ev.date, effectiveEnd, discretionary).length || ev.unitDays;
      } else if (ev.category === 'SICK_TARDY_LEAVE') {
        monthlyTotals.sickTardyLeaveCount += 1;
      } else if (ev.category === 'RECOGNIZED_TARDY_LEAVE') {
        monthlyTotals.recognizedTardyLeaveCount += 1;
      }
    }

    // 5. 업로드된 증빙서류의 서명·직인 누락 및 출결표 날짜 불일치 로컬 교차 점검
    for (const doc of studentDocs) {
      const docRange = formatDateRange(doc.startDate, doc.endDate);
      if (
        !doc.hasParentSignature &&
        (doc.docType === 'ABSENCE_NOTE' ||
          doc.docType === 'FIELD_TRIP_APPLY' ||
          doc.docType === 'FIELD_TRIP_REPORT')
      ) {
        alerts.push({
          id: `doc-sig-${doc.docId}`,
          anonId,
          severity: 'warning',
          type: 'SIGNATURE_OR_STAMP_MISSING',
          title: '증빙서류 보호자 서명·날인 누락 의심',
          description: `[${doc.fileName}] (${docRange})에서 보호자 서명이 감지되지 않았습니다. 원본을 확인해 주세요.`,
          dateRange: docRange || policy.targetYearMonth,
          requiredDocLabel: '보호자 서명 보완',
          resolved: false,
          source: 'rule_engine',
        });
      }

      if (doc.docType === 'MEDICAL_CERT' && !doc.hasDoctorStamp) {
        alerts.push({
          id: `doc-stamp-${doc.docId}`,
          anonId,
          severity: 'warning',
          type: 'SIGNATURE_OR_STAMP_MISSING',
          title: '진단서·소견서 의료기관 직인 미확인',
          description: `[${doc.fileName}] (${docRange})에서 의료기관 직인이 확인되지 않았습니다.`,
          dateRange: docRange || policy.targetYearMonth,
          requiredDocLabel: '의료기관 직인 확인',
          resolved: false,
          source: 'rule_engine',
        });
      }

      if (doc.startDate) {
        const matchesAnyEvent = studentEvents.some((ev) =>
          datesOverlap(ev.date, ev.endDate ?? ev.date, doc.startDate, doc.endDate || doc.startDate),
        );
        if (!matchesAnyEvent) {
          alerts.push({
            id: `doc-mismatch-${doc.docId}`,
            anonId,
            severity: 'warning',
            type: 'DATE_MISMATCH_WITH_EVIDENCE',
            title: '증빙서류 기간과 출결표 날짜 불일치',
            description: `증빙 [${doc.fileName}]의 기간(${docRange})이 해당 학생의 나이스 출결 기록과 일치하지 않습니다.`,
            dateRange: docRange,
            requiredDocLabel: '나이스 출결 일자 대조 확인',
            resolved: false,
            source: 'rule_engine',
          });
        }
      }
    }
  }

  // 위험도 순 정렬 (critical -> warning -> info)
  const severityRank = { critical: 0, warning: 1, info: 2 };
  alerts.sort((a, b) => {
    const rankDiff = severityRank[a.severity] - severityRank[b.severity];
    if (rankDiff !== 0) return rankDiff;
    return a.anonId.localeCompare(b.anonId, 'ko');
  });

  // 체험학습 요약은 잔여일수 적은 순으로 정렬
  fieldTripSummaries.sort((a, b) => a.remainingDays - b.remainingDays);

  // KPI 계산
  const fieldTripCautionCount = fieldTripSummaries.filter(
    (s) => s.status === 'warning' || s.status === 'exceeded',
  ).length;
  const missingEvidenceCount = evidenceChecklist.filter((r) => r.status !== 'complete').length;
  const unexcusedAlertCount = new Set(
    alerts
      .filter(
        (a) =>
          a.type === 'UNEXCUSED_CONSECUTIVE_ALERT' || a.type === 'UNEXCUSED_TARDY_PATTERN',
      )
      .map((a) => a.anonId),
  ).size;

  const totalCheckPoints = Math.max(
    1,
    evidenceChecklist.length +
      fieldTripSummaries.length +
      alerts.filter((a) => a.type === 'UNEXCUSED_CONSECUTIVE_ALERT').length,
  );
  const unresolvedIssues = alerts.filter((a) => !a.resolved).length;
  const readinessPercent =
    events.length === 0
      ? 100
      : Math.max(0, Math.min(100, Math.round(((totalCheckPoints - unresolvedIssues * 0.65) / totalCheckPoints) * 100)));

  return {
    readinessPercent,
    alerts,
    fieldTripSummaries,
    evidenceChecklist,
    monthlyTotals,
    kpi: {
      readinessPercent,
      fieldTripCautionCount,
      missingEvidenceCount,
      unexcusedAlertCount,
    },
  };
}
