import Papa from 'papaparse';
import type { AttendanceCategory, RawAttendanceRow } from '../../types/attendance';

/**
 * UTF-8 / EUC-KR(CP949) 인코딩을 자동 감지해 나이스 CSV 한글 깨짐을 방지합니다.
 */
export function decodeKoreanArrayBuffer(buffer: ArrayBufferLike): string {
  const view = new Uint8Array(buffer);
  const utf8Text = new TextDecoder('utf-8', { fatal: false }).decode(view);
  if (!utf8Text.includes('\uFFFD')) {
    return utf8Text;
  }
  try {
    return new TextDecoder('euc-kr').decode(view);
  } catch {
    return utf8Text;
  }
}

export async function decodeKoreanFile(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  return decodeKoreanArrayBuffer(buffer);
}

function normalizeDateString(raw: string | undefined): string {
  if (!raw) return '';
  const cleaned = raw.trim().replace(/[./년월]/g, '-').replace(/일/g, '');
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
  return ['y', 'yes', 'true', '1', 'o', '○', '제출', '완료', '있음', '확인', '구비'].includes(val);
}

export function mapKoreanLabelToCategory(rawLabel: string): AttendanceCategory | null {
  const label = rawLabel.replace(/\s+/g, '');
  if (!label || ['-', '출석', '출', '·', '.', '정상', '공휴일', '토', '일', '방학'].includes(label)) {
    return null;
  }
  if (label.includes('체험') || label.includes('교외')) {
    return 'FIELD_TRIP';
  }
  if (
    label.includes('지각') ||
    label.includes('조퇴') ||
    label.includes('결과') ||
    /^(질|병|미|무|인)(지|조|과)$/.test(label)
  ) {
    if (label.includes('미인정') || label.includes('무단') || label.startsWith('미') || label.startsWith('무')) {
      return 'UNEXCUSED_TARDY_LEAVE';
    }
    if (label.includes('출석인정') || label.includes('인정') || label.startsWith('인')) {
      return 'RECOGNIZED_TARDY_LEAVE';
    }
    return 'SICK_TARDY_LEAVE';
  }
  if (label.includes('미인정') || label.includes('무단') || label === '미결' || label === '무결') {
    return 'UNEXCUSED_ABSENCE';
  }
  if (
    label.includes('출석인정') ||
    label.includes('감염병') ||
    label.includes('경조사') ||
    label.includes('법정') ||
    label === '인결'
  ) {
    return 'RECOGNIZED_ABSENCE';
  }
  if (label.includes('기타결석') || label === '기결' || label === '기타') {
    return 'OTHER_ABSENCE';
  }
  if (label.includes('질병') || label.includes('병결') || label === '질결' || label === '병') {
    return 'SICK_ABSENCE';
  }
  return 'SICK_ABSENCE';
}

function getField(row: Record<string, string>, candidates: string[]): string {
  for (const key of candidates) {
    if (row[key] !== undefined && String(row[key]).trim() !== '') {
      return String(row[key]).trim();
    }
  }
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
  detectedFormat: 'row' | 'matrix';
}

function detectYearMonthFromBanner(grid: string[][]): string | undefined {
  for (let r = 0; r < Math.min(5, grid.length); r += 1) {
    const joined = grid[r].join(' ');
    const m = joined.match(/(20\d{2})\s*(?:학년도|년|[./-])\s*(\d{1,2})\s*월?/);
    if (m) {
      const monthNum = Number(m[2]);
      if (monthNum >= 1 && monthNum <= 12) {
        return `${m[1]}-${String(monthNum).padStart(2, '0')}`;
      }
    }
  }
  return undefined;
}

function parseDayHeader(cell: string): number | null {
  const cleaned = cell.trim().replace(/일$/, '');
  if (!/^\d{1,2}$/.test(cleaned)) return null;
  const n = Number(cleaned);
  return n >= 1 && n <= 31 ? n : null;
}

/**
 * 나이스 월간 출결표(가로 1일~31일 매트릭스형) 또는 행(row)형 2D 그리드를 자동 판별해 파싱합니다.
 */
export function parseNeisAttendanceGrid(
  grid: string[][],
  fallbackYearMonth = '2026-05',
): CsvParseOutcome {
  const nonEmptyGrid = grid.filter((row) => row.some((c) => String(c ?? '').trim() !== ''));
  if (nonEmptyGrid.length === 0) {
    return { rows: [], warnings: ['빈 파일입니다.'], detectedFormat: 'row' };
  }

  const bannerYm = detectYearMonthFromBanner(nonEmptyGrid);
  const effectiveYm = bannerYm ?? fallbackYearMonth;

  // 헤더 행 찾기 (상단 10행 내에서 번호/성명 또는 1~31일 컬럼이 있는 행 탐색)
  let headerRowIdx = 0;
  let isMatrix = false;

  for (let r = 0; r < Math.min(10, nonEmptyGrid.length); r += 1) {
    const cells = nonEmptyGrid[r].map((c) => String(c ?? '').trim());
    const dayColCount = cells.filter((c) => parseDayHeader(c) !== null).length;
    const hasStudentCol = cells.some((c) =>
      ['번호', '성명', '이름', '학생명', '출석번호', '학번', 'studentName'].includes(
        c.replace(/\s+/g, ''),
      ),
    );
    if (dayColCount >= 10 && hasStudentCol) {
      headerRowIdx = r;
      isMatrix = true;
      break;
    }
    if (
      hasStudentCol &&
      cells.some((c) =>
        ['일자', '시작일', '날짜', '출결유형', '출결구분', '유형', 'date'].includes(
          c.replace(/\s+/g, ''),
        ),
      )
    ) {
      headerRowIdx = r;
      isMatrix = false;
      break;
    }
  }

  const headers = nonEmptyGrid[headerRowIdx].map((c) => String(c ?? '').trim());
  const dataRows = nonEmptyGrid.slice(headerRowIdx + 1);

  if (isMatrix) {
    return parseMatrixRows(headers, dataRows, effectiveYm);
  }

  const recordObjects: Array<Record<string, string>> = dataRows.map((row) => {
    const obj: Record<string, string> = {};
    headers.forEach((h, idx) => {
      if (h) obj[h] = String(row[idx] ?? '').trim();
    });
    return obj;
  });

  return parseRecordObjects(recordObjects, bannerYm);
}

function parseMatrixRows(
  headers: string[],
  dataRows: string[][],
  yearMonth: string,
): CsvParseOutcome {
  const numIdx = headers.findIndex((h) =>
    ['번호', '출석번호', '학번'].includes(h.replace(/\s+/g, '')),
  );
  const nameIdx = headers.findIndex((h) =>
    ['성명', '이름', '학생명'].includes(h.replace(/\s+/g, '')),
  );
  const priorIdx = headers.findIndex((h) =>
    ['기사용체험일수', '누적체험일수', '이전체험학습일수'].includes(h.replace(/\s+/g, '')),
  );

  const dayColumns: Array<{ colIdx: number; day: number }> = [];
  headers.forEach((h, colIdx) => {
    const d = parseDayHeader(h);
    if (d !== null) dayColumns.push({ colIdx, day: d });
  });

  const rows: RawAttendanceRow[] = [];
  const warnings: string[] = [];

  dataRows.forEach((row, rIdx) => {
    const studentNumber = numIdx >= 0 ? String(row[numIdx] ?? '').trim() : String(rIdx + 1);
    const studentName = nameIdx >= 0 ? String(row[nameIdx] ?? '').trim() : '';
    if (!studentName || ['계', '합계', '소계', '평균'].includes(studentName)) {
      return;
    }
    const priorFieldTripDays =
      priorIdx >= 0 ? Math.max(0, Number.parseFloat(String(row[priorIdx] ?? '0')) || 0) : 0;

    let studentHadEvent = false;
    for (const { colIdx, day } of dayColumns) {
      const rawCell = String(row[colIdx] ?? '').trim();
      if (!rawCell) continue;
      const category = mapKoreanLabelToCategory(rawCell);
      if (!category) continue;

      const dateStr = `${yearMonth}-${String(day).padStart(2, '0')}`;
      const isHalfDay = rawCell.includes('반일') || rawCell.includes('0.5');

      rows.push({
        id: `matrix-${rIdx + 1}-${dateStr}-${colIdx}`,
        studentNumber: studentNumber || String(rIdx + 1),
        studentName,
        date: dateStr,
        category,
        rawTypeLabel: rawCell,
        unitDays: isHalfDay ? 0.5 : 1.0,
        note: `나이스 월간표(${rawCell})`,
        priorFieldTripDays,
        hasApplicationDoc: false,
        hasReportDoc: false,
        hasMedicalCert: false,
        hasAbsenceNote: false,
      });
      studentHadEvent = true;
    }

    // 기사용 체험학습 일수가 있는데 당월 이벤트가 없는 경우에도 학급 명단에 유지하려면 별도 경고 없이 통과
    if (!studentHadEvent && priorFieldTripDays > 0) {
      warnings.push(`${studentNumber}번 ${studentName}: 당월 출결 변동 없음 (기사용 체험학습 ${priorFieldTripDays}일)`);
    }
  });

  return {
    rows,
    warnings,
    detectedYearMonth: yearMonth,
    detectedFormat: 'matrix',
  };
}

function parseRecordObjects(
  records: Array<Record<string, string>>,
  bannerYm?: string,
): CsvParseOutcome {
  const rows: RawAttendanceRow[] = [];
  const warnings: string[] = [];
  const monthCounts = new Map<string, number>();

  records.forEach((record, index) => {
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
    const mappedCategory = mapKoreanLabelToCategory(typeLabel || '질병결석') ?? 'SICK_ABSENCE';

    rows.push({
      id: `csv-row-${index + 1}-${date}`,
      studentNumber: studentNumber || String(index + 1),
      studentName: studentName || `미상(${index + 1})`,
      date,
      endDate: endDate && endDate >= date ? endDate : undefined,
      category: mappedCategory,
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

  let detectedYearMonth = bannerYm;
  let maxCount = 0;
  for (const [ym, count] of monthCounts.entries()) {
    if (count > maxCount) {
      maxCount = count;
      detectedYearMonth = ym;
    }
  }

  return { rows, warnings, detectedYearMonth, detectedFormat: 'row' };
}

/**
 * CSV 또는 나이스 복사-붙여넣기(TSV) 텍스트를 행형/매트릭스형 자동 감지하여 파싱합니다.
 */
export function parseNeisAttendanceCsv(
  text: string,
  fallbackYearMonth = '2026-05',
): CsvParseOutcome {
  const cleaned = text.replace(/^\uFEFF/, '').trim();
  if (!cleaned) {
    return { rows: [], warnings: ['입력된 텍스트가 비어 있습니다.'], detectedFormat: 'row' };
  }

  const parsed = Papa.parse<string[]>(cleaned, {
    header: false,
    skipEmptyLines: 'greedy',
  });

  return parseNeisAttendanceGrid(parsed.data, fallbackYearMonth);
}
