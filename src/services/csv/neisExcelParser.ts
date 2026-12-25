import type { CustomSymbolMapping } from '../../types/attendance';
import { parseNeisAttendanceGrid, type CsvParseOutcome } from './neisCsvParser';

/**
 * 나이스(NEIS)에서 다운로드한 .xlsx / .xls 엑셀 파일을 브라우저 로컬에서 직접 파싱합니다.
 * - xlsx 라이브러리는 동적 import()로 로드하여 초기 앱 로딩 속도를 유지합니다.
 * - 행(row) 단위 출결표와 가로 1~31일 매트릭스형 월간 출결표를 모두 자동 감지합니다.
 */
export async function parseNeisExcelArrayBuffer(
  buffer: ArrayBuffer,
  fallbackYearMonth = '2026-05',
  customMappings: CustomSymbolMapping[] = [],
): Promise<CsvParseOutcome> {
  const XLSX = await import('xlsx');
  const workbook = XLSX.read(buffer, { type: 'array', cellDates: false });

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;
    const rawGrid = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      raw: false,
      defval: '',
    });
    const grid: string[][] = rawGrid.map((row) =>
      Array.isArray(row) ? row.map((cell) => String(cell ?? '').trim()) : [],
    );

    const outcome = parseNeisAttendanceGrid(grid, fallbackYearMonth, customMappings);
    if (outcome.rows.length > 0) {
      return outcome;
    }
  }

  return {
    rows: [],
    warnings: [
      '엑셀 시트에서 유효한 출결 데이터를 찾지 못했습니다. (지원 형식: 행 단위 출결표 또는 1~31일 나이스 월간 출결표)',
    ],
    unknownSymbols: [],
    detectedFormat: 'row',
  };
}

export async function parseNeisExcelFile(
  file: File,
  fallbackYearMonth = '2026-05',
  customMappings: CustomSymbolMapping[] = [],
): Promise<CsvParseOutcome> {
  const buffer = await file.arrayBuffer();
  return parseNeisExcelArrayBuffer(buffer, fallbackYearMonth, customMappings);
}

/**
 * 초등학교 담임교사가 바로 작성해 업로드할 수 있는 나이스 호환 .xlsx 서식 파일을 생성해 다운로드합니다.
 */
export async function downloadNeisExcelTemplate(yearMonth = '2026-05'): Promise<string> {
  const XLSX = await import('xlsx');
  const rows = [
    [
      '번호',
      '성명',
      '일자',
      '종료일',
      '출결유형',
      '일수',
      '기사용체험일수',
      '신청서',
      '보고서',
      '진단서',
      '결석계',
      '비고',
    ],
    [
      '1',
      '홍길동',
      `${yearMonth}-04`,
      `${yearMonth}-08`,
      '교외체험학습',
      '1',
      '14',
      'O',
      'X',
      'X',
      'X',
      '가족 동반 체험학습(공휴일 자동 제외)',
    ],
    [
      '2',
      '김영희',
      `${yearMonth}-07`,
      `${yearMonth}-11`,
      '질병결석',
      '1',
      '0',
      'X',
      'X',
      'X',
      'O',
      '목·금·월 연속 3수업일 병결 예시',
    ],
  ];

  const ws = XLSX.utils.aoa_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, '월간출결');
  const outBytes = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;

  const fileName = `attend-guard_출결양식_${yearMonth}.xlsx`;
  const blob = new Blob([outBytes], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2500);
  return fileName;
}
