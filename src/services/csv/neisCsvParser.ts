import Papa from 'papaparse';
import type {
  AttendanceCategory,
  CustomSymbolMapping,
  RawAttendanceRow,
} from '../../types/attendance';

const SYMBOL_STORAGE_KEY = 'attend_guard_custom_symbols_v1';

export function loadCustomSymbolMappings(): CustomSymbolMapping[] {
  try {
    const raw = localStorage.getItem(SYMBOL_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCustomSymbolMappings(mappings: CustomSymbolMapping[]): void {
  try {
    localStorage.setItem(SYMBOL_STORAGE_KEY, JSON.stringify(mappings));
  } catch {
    // ignore
  }
}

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

export interface MappedAttendanceToken {
  category: AttendanceCategory | null;
  unitDays: number;
  recognized: boolean;
}

export function mapKoreanLabelToCategoryWithMeta(
  rawLabel: string,
  customMappings: CustomSymbolMapping[] = [],
): MappedAttendanceToken {
  const label = rawLabel.replace(/\s+/g, '');
  if (
    !label ||
    ['-', '○', '출석', '출', '·', '.', '정상', '공휴일', '토', '일', '방학', '휴업', '재량'].includes(
      label,
    )
  ) {
    return { category: null, unitDays: 0, recognized: true };
  }

  // 1. 사용자 커스텀 나이스 기호 매핑 우선 적용
  const custom = customMappings.find((m) => m.symbol.replace(/\s+/g, '') === label);
  if (custom) {
    return { category: custom.category, unitDays: custom.unitDays, recognized: true };
  }

  const isHalf = label.includes('반일') || label.includes('0.5');
  const unitDays = isHalf ? 0.5 : 1.0;

  // 2. 나이스 대표 특수 기호
  if (label === '△' || label === '▲') {
    return { category: 'SICK_ABSENCE', unitDays, recognized: true };
  }
  if (label === '×' || label === '✕' || label === 'X' || label === 'x') {
    return { category: 'UNEXCUSED_ABSENCE', unitDays, recognized: true };
  }
  if (label === '◎' || label === '◇') {
    return { category: 'RECOGNIZED_ABSENCE', unitDays, recognized: true };
  }
  if (label === '★' || label === '☆' || label === '체') {
    return { category: 'FIELD_TRIP', unitDays, recognized: true };
  }

  // 3. 한국어 표준 라벨 및 약어
  if (label.includes('체험') || label.includes('교외')) {
    return { category: 'FIELD_TRIP', unitDays, recognized: true };
  }
  if (
    label.includes('지각') ||
    label.includes('조퇴') ||
    label.includes('결과') ||
    /^(질|병|미|무|인)(지|조|과)$/.test(label)
  ) {
    if (
      label.includes('미인정') ||
      label.includes('무단') ||
      label.startsWith('미') ||
      label.startsWith('무')
    ) {
      return { category: 'UNEXCUSED_TARDY_LEAVE', unitDays: 1, recognized: true };
    }
    if (label.includes('출석인정') || label.includes('인정') || label.startsWith('인')) {
      return { category: 'RECOGNIZED_TARDY_LEAVE', unitDays: 1, recognized: true };
    }
    return { category: 'SICK_TARDY_LEAVE', unitDays: 1, recognized: true };
  }
  if (label.includes('미인정') || label.includes('무단') || label === '미결' || label === '무결') {
    return { category: 'UNEXCUSED_ABSENCE', unitDays, recognized: true };
  }
  if (
    label.includes('출석인정') ||
    label.includes('감염병') ||
    label.includes('경조사') ||
    label.includes('법정') ||
    label === '인결'
  ) {
    return { category: 'RECOGNIZED_ABSENCE', unitDays, recognized: true };
  }
  if (label.includes('기타결석') || label === '기결' || label === '기타') {
    return { category: 'OTHER_ABSENCE', unitDays, recognized: true };
  }
  if (label.includes('질병') || label.includes('병결') || label === '질결' || label === '병') {
    return { category: 'SICK_ABSENCE', unitDays, recognized: true };
  }

  return { category: 'SICK_ABSENCE', unitDays, recognized: false };
}

export function mapKoreanLabelToCategory(
  rawLabel: string,
  customMappings: CustomSymbolMapping[] = [],
): AttendanceCategory | null {
  return mapKoreanLabelToCategoryWithMeta(rawLabel, customMappings).category;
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
  unknownSymbols: string[];
  detectedYearMonth?: string;
  detectedFormat: 'row' | 'matrix';
  rawGrid?: string[][];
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
  const cleaned = cell.trim().replace(/일$/, '').replace(/\([월화수목금토일]\)$/, '');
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
  customMappings: CustomSymbolMapping[] = [],
): CsvParseOutcome {
  const nonEmptyGrid = grid.filter((row) => row.some((c) => String(c ?? '').trim() !== ''));
  if (nonEmptyGrid.length === 0) {
    return { rows: [], warnings: ['빈 파일입니다.'], unknownSymbols: [], detectedFormat: 'row' };
  }

  const bannerYm = detectYearMonthFromBanner(nonEmptyGrid);
  const effectiveYm = bannerYm ?? fallbackYearMonth;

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
    const result = parseMatrixRows(headers, dataRows, effectiveYm, customMappings);
    return { ...result, rawGrid: nonEmptyGrid };
  }

  const recordObjects: Array<Record<string, string>> = dataRows.map((row) => {
    const obj: Record<string, string> = {};
    headers.forEach((h, idx) => {
      if (h) obj[h] = String(row[idx] ?? '').trim();
    });
    return obj;
  });

  return { ...parseRecordObjects(recordObjects, bannerYm, customMappings), rawGrid: nonEmptyGrid };
}

function parseMatrixRows(
  headers: string[],
  dataRows: string[][],
  yearMonth: string,
  customMappings: CustomSymbolMapping[],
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
  const unknownSet = new Set<string>();

  dataRows.forEach((row, rIdx) => {
    const studentNumber = numIdx >= 0 ? String(row[numIdx] ?? '').trim() : String(rIdx + 1);
    const studentName = nameIdx >= 0 ? String(row[nameIdx] ?? '').trim() : '';
    if (!studentName || ['계', '합계', '소계', '평균', '요일'].includes(studentName)) {
      return;
    }
    const priorFieldTripDays =
      priorIdx >= 0 ? Math.max(0, Number.parseFloat(String(row[priorIdx] ?? '0')) || 0) : 0;

    for (const { colIdx, day } of dayColumns) {
      const rawCell = String(row[colIdx] ?? '').trim();
      if (!rawCell) continue;
      const mapped = mapKoreanLabelToCategoryWithMeta(rawCell, customMappings);
      if (!mapped.category) continue;
      if (!mapped.recognized) {
        unknownSet.add(rawCell);
      }

      const dateStr = `${yearMonth}-${String(day).padStart(2, '0')}`;
      rows.push({
        id: `matrix-${rIdx + 1}-${dateStr}-${colIdx}`,
        studentNumber: studentNumber || String(rIdx + 1),
        studentName,
        date: dateStr,
        category: mapped.category,
        rawTypeLabel: rawCell,
        unitDays: mapped.unitDays,
        note: `나이스 월간표(${rawCell})`,
        priorFieldTripDays,
        hasApplicationDoc: false,
        hasReportDoc: false,
        hasMedicalCert: false,
        hasAbsenceNote: false,
      });
    }
  });

  return {
    rows,
    warnings,
    unknownSymbols: Array.from(unknownSet),
    detectedYearMonth: yearMonth,
    detectedFormat: 'matrix',
  };
}

function parseRecordObjects(
  records: Array<Record<string, string>>,
  bannerYm?: string,
  customMappings: CustomSymbolMapping[] = [],
): CsvParseOutcome {
  const rows: RawAttendanceRow[] = [];
  const warnings: string[] = [];
  const unknownSet = new Set<string>();
  const monthCounts = new Map<string, number>();

  records.forEach((record, index) => {
    const studentNumber = getField(record, ['번호', '학번', '출석번호', 'studentNumber', 'number']);
    const studentName = getField(record, ['성명', '이름', '학생명', 'studentName', 'name']);
    const dateRaw = getField(record, ['일자', '시작일', '날짜', '출결일', 'date', 'startDate']);
    const endDateRaw = getField(record, ['종료일', '끝일', 'endDate']);
    const typeLabel = getField(record, ['출결유형', '출결구분', '유형', '구분', '사유구분', 'type', 'category']);

    const date = normalizeDateString(dateRaw);
    const endDate = normalizeDateString(endDateRaw);

    if (!studentName && !studentNumber) return;
    if (!date) {
      warnings.push(`${index + 2}행: 날짜 형식(${dateRaw || '빈값'})을 인식하지 못해 건너뛰었습니다.`);
      return;
    }

    const ym = date.slice(0, 7);
    monthCounts.set(ym, (monthCounts.get(ym) ?? 0) + 1);

    const mapped = mapKoreanLabelToCategoryWithMeta(typeLabel || '질병결석', customMappings);
    if (!mapped.recognized && typeLabel) {
      unknownSet.add(typeLabel);
    }

    const unitRaw = getField(record, ['일수', '단위일수', '차감일수', '반일여부', 'unitDays']);
    let unitDays = mapped.unitDays || 1.0;
    if (unitRaw) {
      if (unitRaw.includes('반일') || unitRaw === '0.5') {
        unitDays = 0.5;
      } else {
        const parsedNum = Number.parseFloat(unitRaw);
        if (!Number.isNaN(parsedNum) && parsedNum > 0) {
          unitDays = parsedNum <= 0.5 ? 0.5 : 1.0;
        }
      }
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
      category: mapped.category ?? 'SICK_ABSENCE',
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

  return {
    rows,
    warnings,
    unknownSymbols: Array.from(unknownSet),
    detectedYearMonth,
    detectedFormat: 'row',
  };
}

export function parseNeisAttendanceCsv(
  text: string,
  fallbackYearMonth = '2026-05',
  customMappings: CustomSymbolMapping[] = [],
): CsvParseOutcome {
  const cleaned = text.replace(/^\uFEFF/, '').trim();
  if (!cleaned) {
    return {
      rows: [],
      warnings: ['입력된 텍스트가 비어 있습니다.'],
      unknownSymbols: [],
      detectedFormat: 'row',
    };
  }

  const parsed = Papa.parse<string[]>(cleaned, {
    header: false,
    skipEmptyLines: 'greedy',
  });

  return parseNeisAttendanceGrid(parsed.data, fallbackYearMonth, customMappings);
}
