/**
 * 대한민국 법정 공휴일 (2025~2027) 및 수업일 계산 유틸리티
 * - 타임존 오차를 방지하기 위해 모든 날짜 연산은 UTC 기준 YYYY-MM-DD로 처리합니다.
 */
export const KOREAN_PUBLIC_HOLIDAYS: Record<string, string> = {
  // 2025년
  '2025-01-01': '신정',
  '2025-01-27': '임시공휴일',
  '2025-01-28': '설날 연휴',
  '2025-01-29': '설날',
  '2025-01-30': '설날 연휴',
  '2025-03-01': '삼일절',
  '2025-03-03': '삼일절 대체공휴일',
  '2025-05-05': '어린이날·부처님오신날',
  '2025-05-06': '어린이날 대체공휴일',
  '2025-06-03': '대통령 선거일',
  '2025-06-06': '현충일',
  '2025-08-15': '광복절',
  '2025-10-03': '개천절',
  '2025-10-05': '추석 연휴',
  '2025-10-06': '추석',
  '2025-10-07': '추석 연휴',
  '2025-10-08': '추석 대체공휴일',
  '2025-10-09': '한글날',
  '2025-12-25': '성탄절',

  // 2026년
  '2026-01-01': '신정',
  '2026-02-16': '설날 연휴',
  '2026-02-17': '설날',
  '2026-02-18': '설날 연휴',
  '2026-03-01': '삼일절',
  '2026-03-02': '삼일절 대체공휴일',
  '2026-05-05': '어린이날',
  '2026-05-24': '부처님오신날',
  '2026-05-25': '부처님오신날 대체공휴일',
  '2026-06-03': '전국동시지방선거일',
  '2026-06-06': '현충일',
  '2026-08-15': '광복절',
  '2026-08-17': '광복절 대체공휴일',
  '2026-09-24': '추석 연휴',
  '2026-09-25': '추석',
  '2026-09-26': '추석 연휴',
  '2026-10-03': '개천절',
  '2026-10-05': '개천절 대체공휴일',
  '2026-10-09': '한글날',
  '2026-12-25': '성탄절',

  // 2027년
  '2027-01-01': '신정',
  '2027-02-06': '설날 연휴',
  '2027-02-07': '설날',
  '2027-02-08': '설날 연휴',
  '2027-02-09': '설날 대체공휴일',
  '2027-03-01': '삼일절',
  '2027-05-05': '어린이날',
  '2027-05-13': '부처님오신날',
  '2027-06-06': '현충일',
  '2027-08-15': '광복절',
  '2027-08-16': '광복절 대체공휴일',
  '2027-09-14': '추석 연휴',
  '2027-09-15': '추석',
  '2027-09-16': '추석 연휴',
  '2027-10-03': '개천절',
  '2027-10-04': '개천절 대체공휴일',
  '2027-10-09': '한글날',
  '2027-10-11': '한글날 대체공휴일',
  '2027-12-25': '성탄절',
  '2027-12-27': '성탄절 대체공휴일',
};

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isValidIsoDate(dateStr: string): boolean {
  if (!ISO_DATE_RE.test(dateStr)) return false;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function parseUtcDate(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export function formatUtcDate(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addUtcDays(dateStr: string, days: number): string {
  const dt = parseUtcDate(dateStr);
  dt.setUTCDate(dt.getUTCDate() + days);
  return formatUtcDate(dt);
}

export function isWeekend(dateStr: string): boolean {
  if (!isValidIsoDate(dateStr)) return false;
  const dow = parseUtcDate(dateStr).getUTCDay();
  return dow === 0 || dow === 6;
}

export function isHoliday(dateStr: string, discretionaryHolidays: string[] = []): boolean {
  if (!isValidIsoDate(dateStr)) return false;
  if (dateStr in KOREAN_PUBLIC_HOLIDAYS) return true;
  return discretionaryHolidays.includes(dateStr);
}

export function getHolidayLabel(
  dateStr: string,
  discretionaryHolidays: string[] = [],
): string | null {
  if (dateStr in KOREAN_PUBLIC_HOLIDAYS) {
    return KOREAN_PUBLIC_HOLIDAYS[dateStr];
  }
  if (discretionaryHolidays.includes(dateStr)) {
    return '학교 재량휴업일';
  }
  return null;
}

export function isSchoolDay(dateStr: string, discretionaryHolidays: string[] = []): boolean {
  if (!isValidIsoDate(dateStr)) return false;
  return !isWeekend(dateStr) && !isHoliday(dateStr, discretionaryHolidays);
}

export function getSchoolDaysInRange(
  startDate: string,
  endDate: string,
  discretionaryHolidays: string[] = [],
): string[] {
  if (!isValidIsoDate(startDate)) return [];
  const effectiveEnd = endDate && isValidIsoDate(endDate) && endDate >= startDate ? endDate : startDate;
  const result: string[] = [];
  let cursor = startDate;
  let guard = 0;
  while (cursor <= effectiveEnd && guard < 400) {
    if (isSchoolDay(cursor, discretionaryHolidays)) {
      result.push(cursor);
    }
    cursor = addUtcDays(cursor, 1);
    guard += 1;
  }
  return result;
}

export function countSchoolDaysInclusive(
  startDate: string,
  endDate: string,
  discretionaryHolidays: string[] = [],
): number {
  return getSchoolDaysInRange(startDate, endDate, discretionaryHolidays).length;
}

/**
 * 두 수업일이 주말·공휴일·재량휴업일을 건너뛰고 바로 이어지는 연속 수업일인지 판정합니다.
 * 예: 목요일(2026-05-07) -> 금요일(2026-05-08) -> 월요일(2026-05-11)은 연속 수업일입니다.
 */
export function areConsecutiveSchoolDays(
  prevDate: string,
  nextDate: string,
  discretionaryHolidays: string[] = [],
): boolean {
  if (!isValidIsoDate(prevDate) || !isValidIsoDate(nextDate)) return false;
  if (nextDate <= prevDate) return false;
  let cursor = addUtcDays(prevDate, 1);
  let guard = 0;
  while (cursor < nextDate && guard < 30) {
    if (isSchoolDay(cursor, discretionaryHolidays)) {
      return false;
    }
    cursor = addUtcDays(cursor, 1);
    guard += 1;
  }
  return cursor === nextDate && isSchoolDay(nextDate, discretionaryHolidays);
}

export function getHolidaysForMonth(
  yearMonth: string,
  discretionaryHolidays: string[] = [],
): Array<{ date: string; label: string; isDiscretionary: boolean }> {
  const items: Array<{ date: string; label: string; isDiscretionary: boolean }> = [];
  for (const [date, label] of Object.entries(KOREAN_PUBLIC_HOLIDAYS)) {
    if (date.startsWith(yearMonth)) {
      items.push({ date, label, isDiscretionary: false });
    }
  }
  for (const date of discretionaryHolidays) {
    if (date.startsWith(yearMonth) && !items.some((item) => item.date === date)) {
      items.push({ date, label: '학교 재량휴업일', isDiscretionary: true });
    }
  }
  return items.sort((a, b) => a.date.localeCompare(b.date));
}
