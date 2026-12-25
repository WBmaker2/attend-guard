import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import {
  HWPX_MIMETYPE,
  buildAttendReportHwpx,
} from '../services/export/attendReportHwpxBuilder';
import { parseNeisAttendanceCsv } from '../services/csv/neisCsvParser';
import { anonymizeAttendanceRows } from '../services/privacy/classRosterAnonymizer';
import { runAttendanceRuleEngine } from '../services/rules/attendanceRuleEngine';
import { DEFAULT_SCHOOL_POLICY, SAMPLE_CLASS_28_CSV } from '../services/sampleData';

describe('attendReportHwpxBuilder (OWPML KS X 6101)', () => {
  it('mimetype을 무압축(STORE) 최우선 엔트리로 기록하고 유효한 OWPML XML 구조를 생성한다', async () => {
    const parsed = parseNeisAttendanceCsv(SAMPLE_CLASS_28_CSV);
    const { roster, events } = anonymizeAttendanceRows(parsed.rows);
    const policyWithSpecialChars = {
      ...DEFAULT_SCHOOL_POLICY,
      schoolName: '한빛<초>&학교',
      teacherName: '김"담임',
    };
    const audit = runAttendanceRuleEngine(
      events,
      [],
      policyWithSpecialChars,
      roster.orderedAnonIds,
    );

    const bytes = await buildAttendReportHwpx(policyWithSpecialChars, audit, roster);

    // 1. ZIP Local File Header 직접 검사: 첫 엔트리 파일명 == "mimetype", compression method == 0 (STORE)
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    expect(view.getUint32(0, true)).toBe(0x04034b50); // PK\x03\x04
    const compressionMethod = view.getUint16(8, true);
    const fileNameLen = view.getUint16(26, true);
    const firstFileName = new TextDecoder().decode(bytes.slice(30, 30 + fileNameLen));

    expect(firstFileName).toBe('mimetype');
    expect(compressionMethod).toBe(0); // STORE (무압축)

    // 2. JSZip 로드 및 필수 OWPML 파일 존재 확인
    const loadedZip = await JSZip.loadAsync(bytes);
    const mimetypeText = await loadedZip.file('mimetype')?.async('string');
    const containerXml = await loadedZip.file('META-INF/container.xml')?.async('string');
    const contentHpf = await loadedZip.file('Contents/content.hpf')?.async('string');
    const headerXml = await loadedZip.file('Contents/header.xml')?.async('string');
    const sectionXml = await loadedZip.file('Contents/section0.xml')?.async('string');

    expect(mimetypeText).toBe(HWPX_MIMETYPE);
    expect(containerXml).toContain('Contents/content.hpf');
    expect(contentHpf).toContain('Contents/section0.xml');
    expect(headerXml).toContain('<hh:head');
    expect(sectionXml).toContain('<hs:sec');
    expect(sectionXml).toContain('<hp:tbl');

    // 3. XML 특수문자 이스케이프 검증
    expect(sectionXml).toContain('한빛&lt;초&gt;&amp;학교');
    expect(sectionXml).toContain('김&quot;담임');
    expect(sectionXml).not.toContain('한빛<초>&학교');
    expect(sectionXml).toContain('1번 김민준');
    expect(sectionXml).toContain('증빙서류 구비 확인 대장');
    expect(sectionXml).toContain('결재 구분');
    expect(sectionXml).toContain('나이스(NEIS) 출결 정정 검토 및 미인정결석 특이사항 메모');
  });
});
