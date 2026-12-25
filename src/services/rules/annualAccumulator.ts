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

export function buildAnnualLedgerSummary(
  savedCheckpoints: MonthlyCheckpointRecord[],
  currentPolicy: SchoolAttendPolicy,
  currentRawRows: RawAttendanceRow[],
  currentRoster: LocalClassRoster,
): AnnualLedgerSummary {
  const schoolYear = getKoreanSchoolYear(currentPolicy.targetYearMonth);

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

  const makeEmptyRow = (
    key: string,
    studentNumber: string,
    studentName: string,
    anonId: string,
  ): AnnualStudentLedgerRow => ({
    studentKey: key,
    studentNumber,
    studentName,
    anonId,
    fieldTripByMonth: {},
    totalFieldTripDays: 0,
    remainingFieldTripDays: currentPolicy.annualFieldTripLimit,
    totalSickAbsenceDays: 0,
    totalUnexcusedAbsenceDays: 0,
    totalRecognizedAbsenceDays: 0,
    totalOtherAbsenceDays: 0,
    totalSickTardyLeave: 0,
    totalUnexcusedTardyLeave: 0,
    isPerfectAttendance: true,
    status: 'ok',
  });

  for (const anonId of currentRoster.orderedAnonIds) {
    const entry = currentRoster.byAnonId[anonId];
    const key = `${entry.studentNumber}::${entry.studentName}`;
    studentMap.set(key, makeEmptyRow(key, entry.studentNumber, entry.studentName, anonId));
  }

  for (const ym of includedMonths) {
    const bucket = byMonth.get(ym)!;
    const discretionary = bucket.policy.discretionaryHolidays ?? [];
    let monthFt = 0;
    let monthSick = 0;
    let monthUnexcused = 0;
    let monthRec = 0;
    const singleMonthCsvPriorSeen = new Set<string>();

    for (const row of bucket.rawRows) {
      const num = String(row.studentNumber ?? '').trim();
      const name = String(row.studentName ?? '').trim();
      const key = `${num}::${name}`;
      if (!studentMap.has(key)) {
        const mappedAnon = currentRoster.byStudentKey[key] ?? `학생 ${num.padStart(2, '0')}`;
        studentMap.set(key, makeEmptyRow(key, num, name, mappedAnon));
      }
      const target = studentMap.get(key)!;
      const days = calcEventDays(row, discretionary);

      if (
        includedMonths.length === 1 &&
        (row.priorFieldTripDays ?? 0) > 0 &&
        !singleMonthCsvPriorSeen.has(key)
      ) {
        singleMonthCsvPriorSeen.add(key);
        target.fieldTripByMonth['이전 누적'] = row.priorFieldTripDays ?? 0;
        target.totalFieldTripDays = roundHalf(
          target.totalFieldTripDays + (row.priorFieldTripDays ?? 0),
        );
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
      } else if (row.category === 'OTHER_ABSENCE') {
        target.totalOtherAbsenceDays = roundHalf(target.totalOtherAbsenceDays + days);
      } else if (row.category === 'SICK_TARDY_LEAVE') {
        target.totalSickTardyLeave += 1;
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
    // 초등 학교생활기록부 기재요령: 출석인정결석(교외체험학습·법정감염병 등)은 개근을 깨지 않음
    const isPerfectAttendance =
      s.totalSickAbsenceDays === 0 &&
      s.totalUnexcusedAbsenceDays === 0 &&
      s.totalOtherAbsenceDays === 0 &&
      s.totalSickTardyLeave === 0 &&
      s.totalUnexcusedTardyLeave === 0;

    return {
      ...s,
      remainingFieldTripDays: remaining,
      isPerfectAttendance,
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
