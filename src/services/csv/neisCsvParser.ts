import Papa from 'papaparse';
import type { AttendanceCategory, RawAttendanceRow } from '../../types/attendance';

function normalizeDateString(raw: string | undefined): string {
  if (!raw) return '';
  const cleaned = raw.trim().replace(/[./]/g, '-');
  const match = cleaned.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (!match) return '';
  const y = match[1];
  const m = match[2].padStart(2, '0');
  const d = match[3].padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseBooleanCell(raw: string | undefined): boolean {
  if (!raw) return false;
  const val = raw.trim().toLowerCase();
  return ['y', 'yes', 'true', '1', 'o', '○', '제출', '완료', '있음', '확인'].includes(val);
}

export function mapKoreanLabelToCategory(rawLabel: string): AttendanceCategory {
  const label = rawLabel.replace(/\s+/g, '');
  if (label.includes('체험학습') || label.includes('교외체험')) {
    return 'FIELD_TRIP';
  }
  if (label.includes('지각') || label.includes('조퇴') || label.includes('결과')) {
    if (label.includes('미인정') || label.includes('무단')) return 'UNEXCUSED_TARDY_LEAVE';
    if (label.includes('출석인정') || label.includes('인정')) return 'RECOGNIZED_TARDY_LEAVE';
    return 'SICK_TARDY_LEAVE';
  }
  if (label.includes('미인정') || label.includes('무단')) {
    return 'UNEXCUSED_ABSENCE';
  }
  if (label.includes('출석인정') || label.includes('감염병') || label.includes('경조사') || label.includes('법정')) {
    return 'RECOGNIZED_ABSENCE';
  }
  if (label.includes('기타결석') || label.includes('기타')) {
    return 'OTHER_ABSENCE';
  }
  return 'SICK_ABSENCE';
}

function getField(row: Record<string, string>, candidates: string[]): string {
  for (const key of candidates) {
    if (row[key] !== undefined && String(row[key]).trim() !== '') {
      return String(row[key]).trim();
    }
  }
  // 공백 제거 헤더 매칭
  const entries = Object.entries(row);
  for (const key of candidates) {
    const norm = key.replace(/\s+/g, '').toLowerCase();
    const found = entries.find(([k]) => k.replace(/\s+/g, '').toLowerCase() === norm);
    if (found && String(found[1]).trim() !== '') {
      return String(found[1]).trim();
    }
  }
  return '';
}

export interface CsvParseOutcome {
  rows: RawAttendanceRow[];
  warnings: string[];
  detectedYearMonth?: string;
}

/**
 * 나이스(NEIS) 월간 출결 CSV 및 학교 커스텀 출결 CSV를 파싱합니다.
 */
export function parseNeisAttendanceCsv(csvText: string): CsvParseOutcome {
  const cleanedCsv = csvText.replace(/^\uFEFF/, '').trim();
  const parsed = Papa.parse<Record<string, string>>(cleanedCsv, {
    header: true,
    skipEmptyLines: 'greedy',
  });

  const rows: RawAttendanceRow[] = [];
  const warnings: string[] = [];
  const monthCounts = new Map<string, number>();

  parsed.data.forEach((record, index) => {
    const studentNumber = getField(record, ['번호', '학번', '출석번호', 'studentNumber', 'number']);
    const studentName = getField(record, ['성명', '이름', '학생명', 'studentName', 'name']);
    const dateRaw = getField(record, ['일자', '시작일', '날짜', '출결일', 'date', 'startDate']);
    const endDateRaw = getField(record, ['종료일', '끝일', 'endDate']);
    const typeLabel = getField(record, ['출결유형', '출결구분', '유형', '구분', '사유구분', 'type', 'category']);

    const date = normalizeDateString(dateRaw);
    const endDate = normalizeDateString(endDateRaw);

    if (!studentName && !studentNumber) {
      return;
    }
    if (!date) {
      warnings.push(`${index + 2}행: 날짜 형식(${dateRaw || '빈값'})을 인식하지 못해 건너뛰었습니다.`);
      return;
    }

    const ym = date.slice(0, 7);
    monthCounts.set(ym, (monthCounts.get(ym) ?? 0) + 1);

    const unitRaw = getField(record, ['일수', '단위일수', '차감일수', '반일여부', 'unitDays']);
    let unitDays = 1.0;
    if (unitRaw) {
      if (unitRaw.includes('반일') || unitRaw === '0.5') {
        unitDays = 0.5;
      } else {
        const parsedNum = Number.parseFloat(unitRaw);
        if (!Number.isNaN(parsedNum) && parsedNum > 0) {
          unitDays = parsedNum <= 0.5 ? 0.5 : 1.0;
        }
      }
    } else if (typeLabel.includes('반일')) {
      unitDays = 0.5;
    }

    const priorRaw = getField(record, ['기사용체험일수', '누적체험일수', '이전체험학습일수', 'priorFieldTripDays']);
    const priorFieldTripDays = priorRaw ? Math.max(0, Number.parseFloat(priorRaw) || 0) : 0;

    const note = getField(record, ['비고', '사유', '상세사유', '메모', 'note']);

    rows.push({
      id: `csv-row-${index + 1}-${date}`,
      studentNumber: studentNumber || String(index + 1),
      studentName: studentName || `미상(${index + 1})`,
      date,
      endDate: endDate && endDate >= date ? endDate : undefined,
      category: mapKoreanLabelToCategory(typeLabel || '질병결석'),
      rawTypeLabel: typeLabel || '질병결석',
      unitDays,
      note,
      priorFieldTripDays,
      hasApplicationDoc: parseBooleanCell(getField(record, ['신청서', '체험신청서', 'hasApplicationDoc'])),
      hasReportDoc: parseBooleanCell(getField(record, ['보고서', '결과보고서', '체험보고서', 'hasReportDoc'])),
      hasMedicalCert: parseBooleanCell(getField(record, ['진단서', '의사진단서', '소견서', 'hasMedicalCert'])),
      hasAbsenceNote: parseBooleanCell(getField(record, ['결석계', '증빙제출', '증빙', 'hasAbsenceNote'])),
    });
  });

  let detectedYearMonth: string | undefined;
  let maxCount = 0;
  for (const [ym, count] of monthCounts.entries()) {
    if (count > maxCount) {
      maxCount = count;
      detectedYearMonth = ym;
    }
  }

  return { rows, warnings, detectedYearMonth };
}
