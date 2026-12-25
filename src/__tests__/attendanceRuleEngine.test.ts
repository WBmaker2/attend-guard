import { describe, expect, it } from 'vitest';
import { runAttendanceRuleEngine } from '../services/rules/attendanceRuleEngine';
import {
  buildAnnualLedgerSummary,
  computePriorFieldTripDaysByAnonId,
} from '../services/rules/annualAccumulator';
import { formatBulkParentNotices } from '../services/export/parentNoticeFormatter';
import { countSchoolDaysInclusive } from '../constants/koreanHolidays';
import { parseNeisAttendanceCsv } from '../services/csv/neisCsvParser';
import { anonymizeAttendanceRows } from '../services/privacy/classRosterAnonymizer';
import { DEFAULT_SCHOOL_POLICY, SAMPLE_CLASS_28_CSV } from '../services/sampleData';
import type { AnonymizedAttendanceEvent, EvidenceDocItem, SchoolAttendPolicy } from '../types/attendance';
import type { MonthlyCheckpointRecord } from '../services/storage/attendDb';

const basePolicy: SchoolAttendPolicy = {
  ...DEFAULT_SCHOOL_POLICY,
  annualFieldTripLimit: 20,
  consecutiveSickCertDays: 3,
  unexcusedConsecutiveAlertDays: 2,
  unexcusedTardyAlertCount: 3,
  discretionaryHolidays: ['2026-05-01'],
};

describe('attendanceRuleEngine', () => {
  it('공휴일(5/5 어린이날)이 포함된 5일 교외체험학습에서 공휴일을 제외한 실차감 4일로 계산한다', () => {
    expect(countSchoolDaysInclusive('2026-05-04', '2026-05-08', [])).toBe(4);

    const events: AnonymizedAttendanceEvent[] = [
      {
        id: 'ft-1',
        anonId: '학생 01',
        date: '2026-05-04',
        endDate: '2026-05-08',
        category: 'FIELD_TRIP',
        unitDays: 1,
        priorFieldTripDays: 14,
        hasApplicationDoc: true,
        hasReportDoc: false,
        hasMedicalCert: false,
        hasAbsenceNote: false,
      },
    ];

    const result = runAttendanceRuleEngine(events, [], basePolicy, ['학생 01']);
    const summary = result.fieldTripSummaries[0];

    expect(summary.currentMonthDays).toBe(4);
    expect(summary.totalUsedDays).toBe(18);
    expect(summary.remainingDays).toBe(2);
    expect(summary.status).toBe('warning'); // 잔여 3일 이하 주의
    expect(result.alerts.some((a) => a.type === 'FIELD_TRIP_NEAR_LIMIT')).toBe(true);
    // 5/8 종료 후 5/31 기준 7일 기한 초과이므로 FIELD_TRIP_REPORT_OVERDUE로 승격됨
    expect(result.alerts.some((a) => a.type === 'FIELD_TRIP_REPORT_OVERDUE')).toBe(true);
  });

  it('반일(0.5일) 교외체험학습 누적 합산 및 연간 한도 초과(치명) 경보를 정확히 판정한다', () => {
    const events: AnonymizedAttendanceEvent[] = [
      {
        id: 'ft-2a',
        anonId: '학생 02',
        date: '2026-05-13',
        endDate: '2026-05-15',
        category: 'FIELD_TRIP',
        unitDays: 1,
        priorFieldTripDays: 17.5,
        hasApplicationDoc: true,
        hasReportDoc: true,
        hasMedicalCert: false,
        hasAbsenceNote: false,
      },
      {
        id: 'ft-2b',
        anonId: '학생 02',
        date: '2026-05-20',
        category: 'FIELD_TRIP',
        unitDays: 0.5,
        priorFieldTripDays: 17.5,
        hasApplicationDoc: true,
        hasReportDoc: true,
        hasMedicalCert: false,
        hasAbsenceNote: false,
      },
    ];

    const result = runAttendanceRuleEngine(events, [], basePolicy, ['학생 02']);
    const summary = result.fieldTripSummaries[0];

    expect(summary.currentMonthDays).toBe(3.5);
    expect(summary.totalUsedDays).toBe(21);
    expect(summary.remainingDays).toBe(-1);
    expect(summary.status).toBe('exceeded');
    expect(result.alerts.some((a) => a.type === 'FIELD_TRIP_OVER_LIMIT' && a.severity === 'critical')).toBe(true);
  });

  it('목·금·월(주말 포함) 연속 3수업일 질병결석을 의사 진단서 필수 누락으로 판정하고, 진단서 제출 시 완료로 전환한다', () => {
    const sickEvents: AnonymizedAttendanceEvent[] = [
      {
        id: 's1',
        anonId: '학생 05',
        date: '2026-05-07', // 목요일
        category: 'SICK_ABSENCE',
        unitDays: 1,
        priorFieldTripDays: 0,
        hasApplicationDoc: false,
        hasReportDoc: false,
        hasMedicalCert: false,
        hasAbsenceNote: true,
      },
      {
        id: 's2',
        anonId: '학생 05',
        date: '2026-05-08', // 금요일
        category: 'SICK_ABSENCE',
        unitDays: 1,
        priorFieldTripDays: 0,
        hasApplicationDoc: false,
        hasReportDoc: false,
        hasMedicalCert: false,
        hasAbsenceNote: true,
      },
      {
        id: 's3',
        anonId: '학생 05',
        date: '2026-05-11', // 월요일 (토·일 주말 건너뜀)
        category: 'SICK_ABSENCE',
        unitDays: 1,
        priorFieldTripDays: 0,
        hasApplicationDoc: false,
        hasReportDoc: false,
        hasMedicalCert: false,
        hasAbsenceNote: true,
      },
    ];

    const withoutCert = runAttendanceRuleEngine(sickEvents, [], basePolicy, ['학생 05']);
    expect(
      withoutCert.alerts.some(
        (a) => a.type === 'SICK_CONSECUTIVE_CERT_REQUIRED' && a.severity === 'critical',
      ),
    ).toBe(true);
    expect(withoutCert.evidenceChecklist[0].status).toBe('missing');

    const medicalDoc: EvidenceDocItem = {
      docId: 'med-1',
      fileName: '진단서_학생05.jpg',
      studentAnonId: '학생 05',
      maskedDataUrl: '',
      maskedBase64Jpeg: '',
      maskRegions: [],
      maskConfirmed: true,
      docType: 'MEDICAL_CERT',
      startDate: '2026-05-07',
      endDate: '2026-05-11',
      halfDayFlag: false,
      hasParentSignature: true,
      hasDoctorStamp: true,
      ocrConfidence: 'HIGH',
      reviewedByTeacher: true,
      source: 'ocr',
    };

    const withCert = runAttendanceRuleEngine(sickEvents, [medicalDoc], basePolicy, ['학생 05']);
    expect(withCert.alerts.some((a) => a.type === 'SICK_CONSECUTIVE_CERT_REQUIRED')).toBe(false);
    expect(withCert.evidenceChecklist[0].status).toBe('complete');
  });

  it('연속 미인정결석 2일 이상과 월 누적 미인정 지각·조퇴 3회 이상을 조기 경보로 탐지한다', () => {
    const parsed = parseNeisAttendanceCsv(SAMPLE_CLASS_28_CSV);
    const { roster, events } = anonymizeAttendanceRows(parsed.rows);
    const audit = runAttendanceRuleEngine(events, [], basePolicy, roster.orderedAnonIds);

    expect(audit.monthlyTotals.totalStudents).toBe(28);
    expect(audit.alerts.some((a) => a.type === 'UNEXCUSED_CONSECUTIVE_ALERT')).toBe(true);
    expect(audit.alerts.some((a) => a.type === 'UNEXCUSED_TARDY_PATTERN')).toBe(true);
    expect(audit.kpi.fieldTripCautionCount).toBeGreaterThanOrEqual(2);
    expect(audit.kpi.missingEvidenceCount).toBeGreaterThanOrEqual(3);

    const bulk = formatBulkParentNotices(audit.alerts, roster, basePolicy);
    expect(bulk.count).toBeGreaterThanOrEqual(4);
    expect(bulk.text).toContain('김민준');
  });

  it('이전 월 체크포인트의 교외체험학습 일수를 자동 이월하고 학년도 연간 누적 원장을 집계한다', () => {
    const marchCheckpoint: MonthlyCheckpointRecord = {
      yearMonth: '2026-03',
      policy: { ...basePolicy, targetYearMonth: '2026-03', discretionaryHolidays: [] },
      rawRows: [
        {
          id: 'm1',
          studentNumber: '1',
          studentName: '김민준',
          date: '2026-03-16',
          endDate: '2026-03-20',
          category: 'FIELD_TRIP',
          rawTypeLabel: '교외체험학습',
          unitDays: 1,
        },
      ],
      evidenceDocs: [],
      resolvedAlertIds: [],
      aiCrossCheck: null,
      updatedAt: '2026-03-31T00:00:00.000Z',
    };

    const mayRows = [
      {
        id: 'may1',
        studentNumber: '1',
        studentName: '김민준',
        date: '2026-05-04',
        endDate: '2026-05-08', // 어린이날 제외 4일
        category: 'FIELD_TRIP' as const,
        rawTypeLabel: '교외체험학습',
        unitDays: 1,
      },
    ];
    const { roster, events } = anonymizeAttendanceRows(mayRows);
    const priorMap = computePriorFieldTripDaysByAnonId([marchCheckpoint], '2026-05', roster);
    expect(priorMap['학생 01']).toBe(5);

    const audit = runAttendanceRuleEngine(events, [], basePolicy, roster.orderedAnonIds, {
      annualPriorFieldTripByAnonId: priorMap,
    });
    expect(audit.fieldTripSummaries[0].priorDays).toBe(5);
    expect(audit.fieldTripSummaries[0].priorDaysSource).toBe('annual_db');
    expect(audit.fieldTripSummaries[0].totalUsedDays).toBe(9);

    const ledger = buildAnnualLedgerSummary([marchCheckpoint], basePolicy, mayRows, roster);
    expect(ledger.schoolYear).toBe(2026);
    expect(ledger.includedMonths).toEqual(['2026-03', '2026-05']);
    expect(ledger.students[0].totalFieldTripDays).toBe(9);
  });
});
