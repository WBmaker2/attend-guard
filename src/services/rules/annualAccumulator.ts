import { getSchoolDaysInRange } from '../../constants/koreanHolidays';
import type {
  AnnualLedgerSummary,
  AnnualStudentLedgerRow,
  LocalClassRoster,
  RawAttendanceRow,
  SchoolAttendPolicy,
} from '../../types/attendance';
import type { MonthlyCheckpointRecord } from '../storage/attendDb';

function roundHalf(n: number): number {
  return Math.round(n * 10) / 10;
}

/**
 * 한국 학년도(3월~익년 2월)를 판별합니다. 예: 2026-05 -> 2026학년도, 2027-02 -> 2026학년도.
 */
export function getKoreanSchoolYear(yearMonth: string): number {
  const [yStr, mStr] = yearMonth.split('-');
  const y = Number(yStr) || 2026;
  const m = Number(mStr) || 3;
  return m >= 3 ? y : y - 1;
}

export function isYearMonthInSchoolYear(yearMonth: string, schoolYear: number): boolean {
  return getKoreanSchoolYear(yearMonth) === schoolYear;
}

function calcEventDays(row: RawAttendanceRow, discretionaryHolidays: string[]): number {
  const end = row.endDate && row.endDate >= row.date ? row.endDate : row.date;
  const schoolDays = getSchoolDaysInRange(row.date, end, discretionaryHolidays);
  if (end > row.date) {
    return roundHalf(schoolDays.length * (row.unitDays === 0.5 ? 0.5 : 1));
  }
  return schoolDays.length > 0 ? roundHalf(row.unitDays) : 0;
}

/**
 * 현재 점검 월 이전의 저장된 체크포인트(동일 학년도)에서 학생별 교외체험학습 기사용 일수를 자동 합산합니다.
 */
export function computePriorFieldTripDaysByAnonId(
  allCheckpoints: MonthlyCheckpointRecord[],
  currentYearMonth: string,
  currentRoster: LocalClassRoster,
): Record<string, number> {
  const schoolYear = getKoreanSchoolYear(currentYearMonth);
  const priorByStudentKey = new Map<string, number>();

  for (const cp of allCheckpoints) {
    if (!isYearMonthInSchoolYear(cp.yearMonth, schoolYear)) continue;
    if (cp.yearMonth >= currentYearMonth) continue;

    const discretionary = cp.policy?.discretionaryHolidays ?? [];
    for (const row of cp.rawRows) {
      if (row.category !== 'FIELD_TRIP') continue;
      const key = `${String(row.studentNumber ?? '').trim()}::${String(row.studentName ?? '').trim()}`;
      const days = calcEventDays(row, discretionary);
      priorByStudentKey.set(key, roundHalf((priorByStudentKey.get(key) ?? 0) + days));
    }
  }

  const result: Record<string, number> = {};
  for (const [studentKey, days] of priorByStudentKey.entries()) {
    const anonId = currentRoster.byStudentKey[studentKey];
    if (anonId && days > 0) {
      result[anonId] = days;
    }
  }
  return result;
}

/**
 * 학년도 전체(3월~익년 2월) 저장 체크포인트 + 현재 작업 중인 월 데이터를 합쳐 연간 누적 원장을 생성합니다.
 */
export function buildAnnualLedgerSummary(
  savedCheckpoints: MonthlyCheckpointRecord[],
  currentPolicy: SchoolAttendPolicy,
  currentRawRows: RawAttendanceRow[],
  currentRoster: LocalClassRoster,
): AnnualLedgerSummary {
  const schoolYear = getKoreanSchoolYear(currentPolicy.targetYearMonth);

  // 현재 작업 중인 월을 최신 상태로 병합
  const byMonth = new Map<string, { policy: SchoolAttendPolicy; rawRows: RawAttendanceRow[] }>();
  for (const cp of savedCheckpoints) {
    if (isYearMonthInSchoolYear(cp.yearMonth, schoolYear)) {
      byMonth.set(cp.yearMonth, { policy: cp.policy, rawRows: cp.rawRows });
    }
  }
  byMonth.set(currentPolicy.targetYearMonth, {
    policy: currentPolicy,
    rawRows: currentRawRows,
  });

  const includedMonths = Array.from(byMonth.keys()).sort();
  const monthlyTrend: AnnualLedgerSummary['monthlyTrend'] = [];
  const studentMap = new Map<string, AnnualStudentLedgerRow>();

  // 현재 학급 명단 사전 등록
  for (const anonId of currentRoster.orderedAnonIds) {
    const entry = currentRoster.byAnonId[anonId];
    const key = `${entry.studentNumber}::${entry.studentName}`;
    studentMap.set(key, {
      studentKey: key,
      studentNumber: entry.studentNumber,
      studentName: entry.studentName,
      anonId,
      fieldTripByMonth: {},
      totalFieldTripDays: 0,
      remainingFieldTripDays: currentPolicy.annualFieldTripLimit,
      totalSickAbsenceDays: 0,
      totalUnexcusedAbsenceDays: 0,
      totalRecognizedAbsenceDays: 0,
      totalUnexcusedTardyLeave: 0,
      status: 'ok',
    });
  }

  for (const ym of includedMonths) {
    const bucket = byMonth.get(ym)!;
    const discretionary = bucket.policy.discretionaryHolidays ?? [];
    let monthFt = 0;
    let monthSick = 0;
    let monthUnexcused = 0;
    let monthRec = 0;

    // 단일 월 체크포인트만 있는 경우 CSV에 적힌 priorFieldTripDays도 참고용으로 반영
    const singleMonthCsvPriorSeen = new Set<string>();

    for (const row of bucket.rawRows) {
      const num = String(row.studentNumber ?? '').trim();
      const name = String(row.studentName ?? '').trim();
      const key = `${num}::${name}`;
      if (!studentMap.has(key)) {
        const mappedAnon = currentRoster.byStudentKey[key] ?? `학생 ${num.padStart(2, '0')}`;
        studentMap.set(key, {
          studentKey: key,
          studentNumber: num,
          studentName: name,
          anonId: mappedAnon,
          fieldTripByMonth: {},
          totalFieldTripDays: 0,
          remainingFieldTripDays: currentPolicy.annualFieldTripLimit,
          totalSickAbsenceDays: 0,
          totalUnexcusedAbsenceDays: 0,
          totalRecognizedAbsenceDays: 0,
          totalUnexcusedTardyLeave: 0,
          status: 'ok',
        });
      }
      const target = studentMap.get(key)!;
      const days = calcEventDays(row, discretionary);

      if (includedMonths.length === 1 && (row.priorFieldTripDays ?? 0) > 0 && !singleMonthCsvPriorSeen.has(key)) {
        singleMonthCsvPriorSeen.add(key);
        target.fieldTripByMonth['이전 누적'] = row.priorFieldTripDays ?? 0;
        target.totalFieldTripDays = roundHalf(target.totalFieldTripDays + (row.priorFieldTripDays ?? 0));
      }

      if (row.category === 'FIELD_TRIP') {
        target.fieldTripByMonth[ym] = roundHalf((target.fieldTripByMonth[ym] ?? 0) + days);
        target.totalFieldTripDays = roundHalf(target.totalFieldTripDays + days);
        monthFt = roundHalf(monthFt + days);
      } else if (row.category === 'SICK_ABSENCE') {
        target.totalSickAbsenceDays = roundHalf(target.totalSickAbsenceDays + days);
        monthSick = roundHalf(monthSick + days);
      } else if (row.category === 'UNEXCUSED_ABSENCE') {
        target.totalUnexcusedAbsenceDays = roundHalf(target.totalUnexcusedAbsenceDays + days);
        monthUnexcused = roundHalf(monthUnexcused + days);
      } else if (row.category === 'RECOGNIZED_ABSENCE') {
        target.totalRecognizedAbsenceDays = roundHalf(target.totalRecognizedAbsenceDays + days);
        monthRec = roundHalf(monthRec + days);
      } else if (row.category === 'UNEXCUSED_TARDY_LEAVE') {
        target.totalUnexcusedTardyLeave += 1;
      }
    }

    monthlyTrend.push({
      yearMonth: ym,
      fieldTripDays: monthFt,
      sickAbsenceDays: monthSick,
      unexcusedAbsenceDays: monthUnexcused,
      recognizedAbsenceDays: monthRec,
    });
  }

  const students = Array.from(studentMap.values()).map((s) => {
    const remaining = roundHalf(currentPolicy.annualFieldTripLimit - s.totalFieldTripDays);
    const status: AnnualStudentLedgerRow['status'] =
      remaining < 0 ? 'exceeded' : remaining <= 3 && s.totalFieldTripDays > 0 ? 'warning' : 'ok';
    return {
      ...s,
      remainingFieldTripDays: remaining,
      status,
    };
  });

  students.sort((a, b) => {
    const na = Number.parseInt(a.studentNumber, 10);
    const nb = Number.parseInt(b.studentNumber, 10);
    if (!Number.isNaN(na) && !Number.isNaN(nb) && na !== nb) return na - nb;
    return a.studentNumber.localeCompare(b.studentNumber, 'ko');
  });

  return {
    schoolYear,
    includedMonths,
    monthlyTrend,
    students,
  };
}
