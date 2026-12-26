import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import {
  anonymizeAttendanceRows,
  inferStudentAnonIdFromFileName,
  parseBaseRosterText,
} from '../services/privacy/classRosterAnonymizer';
import { parseNeisAttendanceGrid } from '../services/csv/neisCsvParser';
import { buildAnnualLedgerSummary } from '../services/rules/annualAccumulator';
import {
  generateNeisAttendanceRemarks,
  validateNeisRemarkCompliance,
} from '../services/rules/attendanceRemarksGenerator';
import { runAttendanceRuleEngine } from '../services/rules/attendanceRuleEngine';
import { simulateFieldTripRequest } from '../components/FieldTripSimulatorCard';
import { buildClosingPackageZip } from '../services/export/closingPackageZipBuilder';
import {
  buildGradeRollupHwpx,
  buildZeroPiiGradeSummary,
} from '../services/export/gradeSummaryExporter';
import {
  GOOGLE_AI_STUDIO_API_KEY_URL,
  testGeminiApiKey,
} from '../services/gemini/geminiClient';
import {
  DEFAULT_SCHOOL_POLICY,
  SAMPLE_CLASS_28_CSV,
  createSampleEvidenceDocs,
} from '../services/sampleData';
import { parseNeisAttendanceCsv } from '../services/csv/neisCsvParser';

describe('AttendGuard v2.0 features (Phase A~D)', () => {
  it('고정 학급 명단으로 개근 학생을 포함하고 파일명에서 학생을 자동 매칭한다', () => {
    const baseRoster = parseBaseRosterText('1 김민준\n2 이서연\n3 개근이');
    expect(baseRoster).toHaveLength(3);

    const rows = [
      {
        id: 'r1',
        studentNumber: '1',
        studentName: '김민준',
        date: '2026-05-04',
        category: 'FIELD_TRIP' as const,
        rawTypeLabel: '교외체험학습',
        unitDays: 1,
      },
    ];
    const { roster } = anonymizeAttendanceRows(rows, baseRoster);
    expect(roster.orderedAnonIds).toHaveLength(3);
    expect(inferStudentAnonIdFromFileName('개근이_체험신청서.pdf', roster)).toBe('학생 03');
    expect(inferStudentAnonIdFromFileName('02번_진단서.jpg', roster)).toBe('학생 02');
  });

  it('나이스 커스텀 기호 매핑 및 미등록 기호 감지가 정상 동작한다', () => {
    const grid = [
      ['번호', '성명', ...Array.from({ length: 12 }, (_, i) => `${i + 1}일`)],
      ['1', '홍길동', '', '', '', '△', '', '체반', '', '', '', '', '', ''],
    ];
    const firstPass = parseNeisAttendanceGrid(grid, '2026-05', []);
    expect(firstPass.unknownSymbols).toContain('체반');

    const secondPass = parseNeisAttendanceGrid(grid, '2026-05', [
      { symbol: '체반', category: 'FIELD_TRIP', unitDays: 0.5 },
    ]);
    expect(secondPass.unknownSymbols).toHaveLength(0);
    const halfRow = secondPass.rows.find((r) => r.rawTypeLabel === '체반');
    expect(halfRow?.category).toBe('FIELD_TRIP');
    expect(halfRow?.unitDays).toBe(0.5);
  });

  it('교외체험학습 사전 승인 시뮬레이터가 부처님오신날 대체공휴일(5/25)을 제외하고 한도를 판정한다', () => {
    const sim = simulateFieldTripRequest({
      studentDisplayName: '김민준',
      currentUsedDays: 18,
      annualLimit: 20,
      startDate: '2026-05-22', // 금
      endDate: '2026-05-26', // 화 (5/23 토, 5/24 일, 5/25 대체공휴일 제외 -> 실차감 2일)
      isHalfDay: false,
      discretionaryHolidays: [],
      schoolName: '한빛초등학교',
      gradeClass: '5학년 2반',
      teacherName: '김담임',
    });

    expect(sim.effectiveDeductDays).toBe(2);
    expect(sim.projectedRemainingDays).toBe(0);
    expect(sim.verdict).toBe('caution');
    expect(sim.excludedHolidays.some((h) => h.date === '2026-05-25')).toBe(true);
    expect(sim.replyMessage).toContain('실제 차감 2일');
  });

  it('나이스 출결특기사항 생성기가 출석인정(체험학습) 학생을 개근으로 판정하고 상세 병명 기재를 탐지한다', () => {
    const baseRoster = parseBaseRosterText('1 개근학생\n2 체험개근학생');
    const rows = [
      {
        id: 'ft1',
        studentNumber: '2',
        studentName: '체험개근학생',
        date: '2026-05-04',
        category: 'FIELD_TRIP' as const,
        rawTypeLabel: '교외체험학습',
        unitDays: 1,
      },
    ];
    const { roster } = anonymizeAttendanceRows(rows, baseRoster);
    const ledger = buildAnnualLedgerSummary([], DEFAULT_SCHOOL_POLICY, rows, roster);
    const remarks = generateNeisAttendanceRemarks(ledger, DEFAULT_SCHOOL_POLICY);

    expect(remarks[0].draftRemark).toBe('개근');
    expect(remarks[1].draftRemark).toBe('개근');

    const badWarnings = validateNeisRemarkCompliance('A형 독감으로 서울소아과의원 통원 치료');
    expect(badWarnings.length).toBeGreaterThanOrEqual(2);
  });

  it('월말 마감 패키지 .zip과 학년부장 Zero-PII 통합 점검표 .hwpx를 정상 생성한다', async () => {
    const parsed = parseNeisAttendanceCsv(SAMPLE_CLASS_28_CSV);
    const { roster, events } = anonymizeAttendanceRows(parsed.rows);
    const docs = createSampleEvidenceDocs();
    const audit = runAttendanceRuleEngine(events, docs, DEFAULT_SCHOOL_POLICY, roster.orderedAnonIds);

    const zipBytes = await buildClosingPackageZip(
      DEFAULT_SCHOOL_POLICY,
      audit,
      roster,
      docs,
      'formal',
    );
    const loadedZip = await JSZip.loadAsync(zipBytes);
    const names = Object.keys(loadedZip.files);
    expect(names.some((n) => n.endsWith('.hwpx'))).toBe(true);
    expect(names.some((n) => n.endsWith('.csv'))).toBe(true);
    expect(names.some((n) => n.startsWith('03_증빙서류철/'))).toBe(true);
    expect(names.some((n) => n === '04_미제출_학부모안내문.txt')).toBe(true);

    // Zero-PII 학년 취합 요약 & 학년 통합 .hwpx
    const gradeSummary = buildZeroPiiGradeSummary(DEFAULT_SCHOOL_POLICY, audit, roster);
    expect(JSON.stringify(gradeSummary)).not.toContain('김민준');
    const gradeHwpx = await buildGradeRollupHwpx([gradeSummary]);
    const view = new DataView(gradeHwpx.buffer, gradeHwpx.byteOffset, gradeHwpx.byteLength);
    expect(view.getUint16(8, true)).toBe(0); // mimetype STORE 무압축
  });

  it('빈 API 키 연결 테스트 시 안전하게 실패 메시지를 반환하고 발급 URL을 제공한다', async () => {
    expect(GOOGLE_AI_STUDIO_API_KEY_URL).toBe('https://aistudio.google.com/apikey');
    const res = await testGeminiApiKey('   ');
    expect(res.ok).toBe(false);
    expect(res.message).toContain('입력해 주세요');
  });
});
