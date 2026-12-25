import { describe, expect, it } from 'vitest';
import {
  anonymizeAttendanceRows,
  assertZeroPiiPayload,
  resolveStudentDisplayName,
} from '../services/privacy/classRosterAnonymizer';
import { formatParentNoticeForAlert } from '../services/export/parentNoticeFormatter';
import { DEFAULT_SCHOOL_POLICY } from '../services/sampleData';
import type { AttendanceAlert, RawAttendanceRow } from '../types/attendance';

describe('classRosterAnonymizer (Zero-PII)', () => {
  const rawRows: RawAttendanceRow[] = [
    {
      id: 'r1',
      studentNumber: '1',
      studentName: '김민준',
      date: '2026-05-07',
      category: 'SICK_ABSENCE',
      rawTypeLabel: '질병결석',
      unitDays: 1,
      note: '김민준 학생 150312-3123456 보호자 010-1234-5678 진단명: 급성 인두염',
    },
    {
      id: 'r2',
      studentNumber: '2',
      studentName: '이서연',
      date: '2026-05-13',
      category: 'FIELD_TRIP',
      rawTypeLabel: '교외체험학습',
      unitDays: 1,
      note: '이서연 가족 여행',
    },
  ];

  it('학생 실명·주민번호·연락처·상세병명을 익명화 이벤트에서 완전히 제거한다', () => {
    const { roster, events } = anonymizeAttendanceRows(rawRows);
    const serialized = JSON.stringify(events);

    expect(events[0].anonId).toBe('학생 01');
    expect(events[1].anonId).toBe('학생 02');
    expect(serialized).not.toContain('김민준');
    expect(serialized).not.toContain('이서연');
    expect(serialized).not.toContain('150312-3123456');
    expect(serialized).not.toContain('010-1234-5678');
    expect(serialized).not.toContain('급성 인두염');

    expect(() => assertZeroPiiPayload(events, roster)).not.toThrow();
    expect(resolveStudentDisplayName('학생 01', roster, true)).toBe('1번 김민준');
  });

  it('외부 전송 페이로드에 실명이나 주민등록번호가 포함되면 Zero-PII 단언 에러를 발생시킨다', () => {
    const { roster } = anonymizeAttendanceRows(rawRows);

    expect(() => assertZeroPiiPayload({ text: '김민준 결석 확인' }, roster)).toThrow(
      /Zero-PII 위반 감지/,
    );
    expect(() => assertZeroPiiPayload({ text: '주민번호 150312-3123456' }, roster)).toThrow(
      /Zero-PII 위반 감지/,
    );
  });

  it('학부모 안내 문자 조립 시 브라우저 로컬에서만 {{학생명}}을 실명으로 치환한다', () => {
    const { roster } = anonymizeAttendanceRows(rawRows);
    const alert: AttendanceAlert = {
      id: 'a1',
      anonId: '학생 01',
      severity: 'critical',
      type: 'SICK_CONSECUTIVE_CERT_REQUIRED',
      title: '연속 병결 3일 진단서 누락',
      description: '설명',
      dateRange: '2026-05-07 ~ 2026-05-11',
      requiredDocLabel: '의사 진단서',
      resolved: false,
      aiSuggestedNotice: '안녕하세요, {{학생명}} 학생의 진단서 제출을 부탁드립니다.',
      source: 'ai_crosscheck',
    };

    const notice = formatParentNoticeForAlert(alert, roster, DEFAULT_SCHOOL_POLICY);
    expect(notice).toContain('김민준 학생의 진단서 제출을 부탁드립니다.');
    expect(notice).not.toContain('{{학생명}}');
  });
});
