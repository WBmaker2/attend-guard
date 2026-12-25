import JSZip from 'jszip';
import type {
  AttendanceAuditResult,
  GradeClassZeroPiiSummary,
  LocalClassRoster,
  SchoolAttendPolicy,
} from '../../types/attendance';
import { assertZeroPiiPayload } from '../privacy/classRosterAnonymizer';
import { HWPX_MIMETYPE } from './attendReportHwpxBuilder';
import {
  buildContainerXml,
  buildManifestXml,
  buildVersionXml,
  escapeXml,
} from './templates/containerXml';
import { buildContentHpf } from './templates/contentHpf';
import { buildHeaderXml } from './templates/headerXml';

/**
 * 학년부장·교무실 다학급 취합용 Zero-PII 익명 요약 JSON 객체를 생성합니다.
 * - 학생 실명·학번·개인 메모는 일체 포함되지 않으며, 생성 시 Zero-PII 단언 검증을 수행합니다.
 */
export function buildZeroPiiGradeSummary(
  policy: SchoolAttendPolicy,
  audit: AttendanceAuditResult,
  roster: LocalClassRoster,
): GradeClassZeroPiiSummary {
  const summary: GradeClassZeroPiiSummary = {
    format: 'attend-guard-grade-summary',
    version: 1,
    schoolName: policy.schoolName,
    gradeClass: policy.gradeClass,
    targetYearMonth: policy.targetYearMonth,
    readinessPercent: audit.kpi.readinessPercent,
    totalStudents: audit.monthlyTotals.totalStudents,
    fieldTripCautionCount: audit.kpi.fieldTripCautionCount,
    missingEvidenceCount: audit.kpi.missingEvidenceCount,
    unexcusedAlertCount: audit.kpi.unexcusedAlertCount,
    sickAbsenceDays: audit.monthlyTotals.sickAbsenceDays,
    recognizedAbsenceDays: audit.monthlyTotals.recognizedAbsenceDays,
    fieldTripDays: audit.monthlyTotals.fieldTripDays,
    unexcusedAbsenceDays: audit.monthlyTotals.unexcusedAbsenceDays,
    exportedAt: new Date().toISOString(),
  };

  assertZeroPiiPayload(summary, roster);
  return summary;
}

export function downloadZeroPiiGradeSummary(
  policy: SchoolAttendPolicy,
  audit: AttendanceAuditResult,
  roster: LocalClassRoster,
): string {
  const summary = buildZeroPiiGradeSummary(policy, audit, roster);
  const safeGrade = policy.gradeClass.replace(/\s+/g, '_');
  const fileName = `학급마감요약_${policy.targetYearMonth}_${safeGrade}_ZeroPII.json`;
  const blob = new Blob([JSON.stringify(summary, null, 2)], {
    type: 'application/json;charset=utf-8',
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

export function parseGradeSummaryJson(jsonText: string): GradeClassZeroPiiSummary {
  const parsed = JSON.parse(jsonText) as Partial<GradeClassZeroPiiSummary>;
  if (parsed.format !== 'attend-guard-grade-summary' || parsed.version !== 1) {
    throw new Error('유효한 AttendGuard 학급 익명 요약 JSON 파일이 아닙니다.');
  }
  return parsed as GradeClassZeroPiiSummary;
}

/**
 * 학년부장·교무실용 다학급 취합 .hwpx 점검표(OWPML KS X 6101) 생성
 */
export async function buildGradeRollupHwpx(
  summaries: GradeClassZeroPiiSummary[],
): Promise<Uint8Array> {
  const sorted = summaries.slice().sort((a, b) => a.gradeClass.localeCompare(b.gradeClass, 'ko'));
  const first = sorted[0];
  const ym = first?.targetYearMonth ?? '2026-05';
  const schoolName = first?.schoolName ?? '학교';

  const avgReadiness =
    sorted.length > 0
      ? Math.round(sorted.reduce((acc, s) => acc + s.readinessPercent, 0) / sorted.length)
      : 100;
  const totalMissing = sorted.reduce((acc, s) => acc + s.missingEvidenceCount, 0);
  const totalCaution = sorted.reduce((acc, s) => acc + s.fieldTripCautionCount, 0);
  const totalUnexcusedAlerts = sorted.reduce((acc, s) => acc + s.unexcusedAlertCount, 0);

  let pid = 2000;
  const nextPid = () => String(++pid);

  const makePara = (text: string, paraPr = 0, charPr = 0) =>
    `<hp:p id="${nextPid()}" paraPrIDRef="${paraPr}" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0"><hp:run charPrIDRef="${charPr}"><hp:t>${escapeXml(text)}</hp:t></hp:run></hp:p>`;

  const headers = [
    '학급',
    '인원',
    '마감 준비도',
    '체험 한도 주의',
    '증빙 누락',
    '미인정 경보',
    '질병/인정 결석',
  ];
  const colWidths = [7400, 4800, 6600, 7200, 6400, 6800, 8990];
  const totalWidth = colWidths.reduce((a, b) => a + b, 0);
  const rows = sorted.map((s) => [
    s.gradeClass,
    `${s.totalStudents}명`,
    `${s.readinessPercent}%`,
    `${s.fieldTripCautionCount}명`,
    `${s.missingEvidenceCount}건`,
    `${s.unexcusedAlertCount}명`,
    `${s.sickAbsenceDays}일 / ${s.recognizedAbsenceDays}일`,
  ]);
  const rowCnt = rows.length + 1;
  const rowHeight = 1900;

  const renderRow = (cells: string[], rowIdx: number, isHeader: boolean) =>
    `<hp:tr>${cells
      .map(
        (c, colIdx) => `<hp:tc name="" header="${isHeader ? 1 : 0}" hasMargin="1" protect="0" editable="0" dirty="0" borderFillIDRef="${isHeader ? 3 : 2}">
          <hp:subList id="" textDirection="HORIZONTAL" lineWrap="BREAK" vertAlign="CENTER" linkListIDRef="0" linkListNextIDRef="0" textWidth="0" textHeight="0" hasTextRef="0" hasNumRef="0">${makePara(c, isHeader ? 2 : 0, isHeader ? 3 : 4)}</hp:subList>
          <hp:cellAddr colAddr="${colIdx}" rowAddr="${rowIdx}"/>
          <hp:cellSpan colSpan="1" rowSpan="1"/>
          <hp:cellSz width="${colWidths[colIdx]}" height="${rowHeight}"/>
          <hp:cellMargin left="160" right="160" top="100" bottom="100"/>
        </hp:tc>`,
      )
      .join('')}</hp:tr>`;

  const sectionXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<hs:sec xmlns:ha="http://www.hancom.co.kr/hwpml/2011/app" xmlns:hp="http://www.hancom.co.kr/hwpml/2011/paragraph" xmlns:hp10="http://www.hancom.co.kr/hwpml/2016/paragraph" xmlns:hs="http://www.hancom.co.kr/hwpml/2011/section" xmlns:hc="http://www.hancom.co.kr/hwpml/2011/core" xmlns:hh="http://www.hancom.co.kr/hwpml/2011/head">
  <hp:p id="${nextPid()}" paraPrIDRef="1" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0">
    <hp:run charPrIDRef="1">
      <hp:secPr id="" textDirection="HORIZONTAL" spaceColumns="1134" tabStop="8000" outlineShapeIDRef="0" memoShapeIDRef="0" textVerticalWidthHead="0">
        <hp:grid lineGrid="0" charGrid="0" wonggojiFormat="0"/>
        <hp:startNum pageStartsOn="BOTH" page="0" pic="0" tbl="0" equation="0"/>
        <hp:visibility hideFirstHeader="0" hideFirstFooter="0" hideFirstMasterPage="0" border="SHOW_ALL" fill="SHOW_ALL" hideFirstPageNum="0" hideFirstEmptyLine="0" showLineNumber="0"/>
        <hp:pagePr landscape="WIDELY" width="59528" height="84188" gutterType="LEFT_ONLY">
          <hp:margin header="4252" footer="4252" gutter="0" left="5669" right="5669" top="5669" bottom="2835"/>
        </hp:pagePr>
      </hp:secPr>
      <hp:t>${escapeXml(`${schoolName} ${ym} 학년 월말 출결 마감 통합 점검표`)}</hp:t>
    </hp:run>
  </hp:p>
  ${makePara(`취합 학급: ${sorted.length}개 반  |  평균 마감 준비도: ${avgReadiness}%  |  체험학습 주의: ${totalCaution}명  |  증빙 누락: ${totalMissing}건  |  미인정 경보: ${totalUnexcusedAlerts}명`, 1, 4)}
  ${makePara('1. 학급별 월말 출결 마감 현황 (Zero-PII 익명 집계)', 0, 2)}
  <hp:p id="${nextPid()}" paraPrIDRef="0" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0">
    <hp:run charPrIDRef="0">
      <hp:tbl id="2001" zOrder="0" numberingType="TABLE" textWrap="TOP_AND_BOTTOM" textFlow="BOTH_SIDES" lock="0" dropcapstyle="None" pageBreak="CELL" repeatHeader="1" rowCnt="${rowCnt}" colCnt="${headers.length}" cellSpacing="0" borderFillIDRef="2" noAdjust="0">
        <hp:sz width="${totalWidth}" widthRelTo="ABSOLUTE" height="${rowCnt * rowHeight}" heightRelTo="ABSOLUTE" protect="0"/>
        <hp:pos treatAsChar="1" affectLSpacing="0" flowWithText="1" allowOverlap="0" holdAnchorAndSO="0" vertRelTo="PARA" horzRelTo="COLUMN" vertAlign="TOP" horzAlign="LEFT" vertOffset="0" horzOffset="0"/>
        <hp:outMargin left="0" right="0" top="150" bottom="250"/>
        <hp:inMargin left="140" right="140" top="80" bottom="80"/>
        ${renderRow(headers, 0, true)}
        ${rows.map((r, i) => renderRow(r, i + 1, false)).join('')}
      </hp:tbl>
      <hp:t/>
    </hp:run>
  </hp:p>
  ${makePara('위 학급들의 월말 출결 마감 익명 취합 현황을 확인합니다.  학년(교무)부장: _______________ (인)', 3, 0)}
</hs:sec>`;

  const zip = new JSZip();
  zip.file('mimetype', HWPX_MIMETYPE, { compression: 'STORE' });
  zip.file('version.xml', buildVersionXml(), { compression: 'DEFLATE' });
  zip.file('META-INF/container.xml', buildContainerXml(), { compression: 'DEFLATE' });
  zip.file('META-INF/manifest.xml', buildManifestXml(), { compression: 'DEFLATE' });
  zip.file(
    'Contents/content.hpf',
    buildContentHpf(`${schoolName} ${ym} 학년 출결 통합 점검표`, 'AttendGuard', new Date().toISOString()),
    { compression: 'DEFLATE' },
  );
  zip.file('Contents/header.xml', buildHeaderXml(), { compression: 'DEFLATE' });
  zip.file('Contents/section0.xml', sectionXml, { compression: 'DEFLATE' });

  return zip.generateAsync({ type: 'uint8array', mimeType: HWPX_MIMETYPE });
}

export async function downloadGradeRollupHwpx(
  summaries: GradeClassZeroPiiSummary[],
): Promise<string> {
  const bytes = await buildGradeRollupHwpx(summaries);
  const ym = summaries[0]?.targetYearMonth ?? '2026-05';
  const fileName = `학년통합_월말출결점검표_${ym}.hwpx`;
  const blob = new Blob([bytes as BlobPart], { type: HWPX_MIMETYPE });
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
