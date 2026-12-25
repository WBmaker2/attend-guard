import * as XLSX from 'xlsx';
import { describe, expect, it } from 'vitest';
import {
  decodeKoreanArrayBuffer,
  parseNeisAttendanceCsv,
} from '../services/csv/neisCsvParser';
import { parseNeisExcelArrayBuffer } from '../services/csv/neisExcelParser';

describe('NEIS Excel / Matrix / TSV parsers', () => {
  it('나이스 .xlsx 엑셀 파일(행 단위 형식)을 직접 파싱한다', async () => {
    const aoa = [
      ['2026학년도 5월 출결 현황'],
      ['번호', '성명', '일자', '종료일', '출결유형', '일수', '기사용체험일수', '신청서', '보고서'],
      ['1', '김민준', '2026-05-04', '2026-05-08', '교외체험학습', '1', '12', 'O', 'X'],
      ['2', '이서연', '2026-05-11', '2026-05-11', '질병결석', '1', '0', 'X', 'X'],
    ];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, '출결');
    const arrBuf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;

    const outcome = await parseNeisExcelArrayBuffer(arrBuf, '2026-05');
    expect(outcome.detectedFormat).toBe('row');
    expect(outcome.rows).toHaveLength(2);
    expect(outcome.rows[0].studentName).toBe('김민준');
    expect(outcome.rows[0].category).toBe('FIELD_TRIP');
    expect(outcome.rows[0].hasApplicationDoc).toBe(true);
    expect(outcome.rows[0].hasReportDoc).toBe(false);
  });

  it('나이스 1일~31일 가로 매트릭스형 월간 출결표 엑셀을 자동 감지해 전개한다', async () => {
    const header = ['번호', '성명', ...Array.from({ length: 15 }, (_, i) => `${i + 1}일`)];
    const row1 = ['1', '박도윤', '', '', '', '', '', '', '질결', '질결', '', '', '질결', '', '', '', ''];
    const row2 = ['2', '최지우', '', '', '', '체험', '', '반일체험', '', '', '', '', '', '', '', '', ''];
    const ws = XLSX.utils.aoa_to_sheet([['2026년 5월 월간출결표'], header, row1, row2]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, '월간출결');
    const arrBuf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;

    const outcome = await parseNeisExcelArrayBuffer(arrBuf, '2026-03');
    expect(outcome.detectedFormat).toBe('matrix');
    expect(outcome.detectedYearMonth).toBe('2026-05');
    expect(outcome.rows).toHaveLength(5);
    expect(outcome.rows.filter((r) => r.studentName === '박도윤' && r.category === 'SICK_ABSENCE')).toHaveLength(3);
    const halfTrip = outcome.rows.find((r) => r.studentName === '최지우' && r.date === '2026-05-06');
    expect(halfTrip?.category).toBe('FIELD_TRIP');
    expect(halfTrip?.unitDays).toBe(0.5);
  });

  it('클립보드 TSV 붙여넣기와 UTF-8 디코딩을 정상 처리한다', () => {
    const tsv = '번호\t성명\t일자\t출결유형\n3\t정하준\t2026-05-14\t미인정결석';
    const outcome = parseNeisAttendanceCsv(tsv);
    expect(outcome.rows).toHaveLength(1);
    expect(outcome.rows[0].category).toBe('UNEXCUSED_ABSENCE');

    const bytes = new TextEncoder().encode('번호,성명\n1,홍길동');
    expect(decodeKoreanArrayBuffer(bytes.buffer)).toContain('홍길동');
  });
});
