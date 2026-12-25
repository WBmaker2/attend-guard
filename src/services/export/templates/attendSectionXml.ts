import type {
  AttendanceAuditResult,
  LocalClassRoster,
  SchoolAttendPolicy,
} from '../../../types/attendance';
import { resolveStudentDisplayName } from '../../privacy/classRosterAnonymizer';
import { escapeXml } from './containerXml';

let nextParaId = 1000;
function getPid(): string {
  nextParaId += 1;
  return String(nextParaId);
}

function makeParagraph(text: string, paraPrIDRef = 0, charPrIDRef = 0): string {
  return `<hp:p id="${getPid()}" paraPrIDRef="${paraPrIDRef}" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0">
    <hp:run charPrIDRef="${charPrIDRef}"><hp:t>${escapeXml(text)}</hp:t></hp:run>
  </hp:p>`;
}

function makeTableXml(
  tableId: string,
  headers: string[],
  rows: string[][],
  colWidths: number[],
  rowHeight = 1900,
): string {
  const totalWidth = colWidths.reduce((acc, w) => acc + w, 0);
  const rowCnt = rows.length + 1;
  const colCnt = headers.length;

  const renderRow = (cells: string[], rowIdx: number, isHeader: boolean) => {
    const borderFill = isHeader ? 3 : 2;
    const charPr = isHeader ? 3 : 4;
    const paraPr = isHeader ? 2 : 0;

    const tcs = cells
      .map((cell, colIdx) => {
        const w = colWidths[colIdx] ?? Math.floor(totalWidth / colCnt);
        return `<hp:tc name="" header="${isHeader ? 1 : 0}" hasMargin="1" protect="0" editable="0" dirty="0" borderFillIDRef="${borderFill}">
          <hp:subList id="" textDirection="HORIZONTAL" lineWrap="BREAK" vertAlign="CENTER" linkListIDRef="0" linkListNextIDRef="0" textWidth="0" textHeight="0" hasTextRef="0" hasNumRef="0">
            ${makeParagraph(cell, paraPr, charPr)}
          </hp:subList>
          <hp:cellAddr colAddr="${colIdx}" rowAddr="${rowIdx}"/>
          <hp:cellSpan colSpan="1" rowSpan="1"/>
          <hp:cellSz width="${w}" height="${rowHeight}"/>
          <hp:cellMargin left="180" right="180" top="100" bottom="100"/>
        </hp:tc>`;
      })
      .join('\n');

    return `<hp:tr>${tcs}</hp:tr>`;
  };

  const allRowsXml = [
    renderRow(headers, 0, true),
    ...rows.map((r, idx) => renderRow(r, idx + 1, false)),
  ].join('\n');

  return `<hp:p id="${getPid()}" paraPrIDRef="0" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0">
    <hp:run charPrIDRef="0">
      <hp:tbl id="${tableId}" zOrder="0" numberingType="TABLE" textWrap="TOP_AND_BOTTOM" textFlow="BOTH_SIDES" lock="0" dropcapstyle="None" pageBreak="CELL" repeatHeader="1" rowCnt="${rowCnt}" colCnt="${colCnt}" cellSpacing="0" borderFillIDRef="2" noAdjust="0">
        <hp:sz width="${totalWidth}" widthRelTo="ABSOLUTE" height="${rowCnt * rowHeight}" heightRelTo="ABSOLUTE" protect="0"/>
        <hp:pos treatAsChar="1" affectLSpacing="0" flowWithText="1" allowOverlap="0" holdAnchorAndSO="0" vertRelTo="PARA" horzRelTo="COLUMN" vertAlign="TOP" horzAlign="LEFT" vertOffset="0" horzOffset="0"/>
        <hp:outMargin left="0" right="0" top="150" bottom="250"/>
        <hp:inMargin left="140" right="140" top="80" bottom="80"/>
        ${allRowsXml}
      </hp:tbl>
      <hp:t/>
    </hp:run>
  </hp:p>`;
}

/**
 * OWPML (KS X 6101) Contents/section0.xml 생성
 * - A4 공문 여백 (위 20mm / 아래 10mm / 좌·우 20mm)
 * - 결재란(담임·부장·교감·교장) 옵션 지원
 * - ① 월간 출결 요약 표
 * - ② 증빙서류 구비 확인 대장
 * - ③ 교외체험학습 연간 누적·잔여일수 현황 표
 * - ④ 나이스(NEIS) 출결 정정 검토 및 미인정결석 특이사항 메모 표
 * - ⑤ 담임교사 확인란
 */
export function buildAttendSectionXml(
  policy: SchoolAttendPolicy,
  audit: AttendanceAuditResult,
  roster: LocalClassRoster,
): string {
  nextParaId = 1000;
  const [year, month] = policy.targetYearMonth.split('-');
  const titleText = `${year || '2026'}학년도 ${Number(month || '5')}월 월말 출결 마감 자체 점검표`;
  const metaText = `학교명: ${policy.schoolName}  |  학급: ${policy.gradeClass}  |  담임: ${policy.teacherName || '담임교사'}  |  마감 준비도: ${audit.readinessPercent}%`;

  const approvalXml = policy.includeApprovalBlockInHwpx
    ? makeTableXml(
        '1000',
        ['결재 구분', '담임교사', '학년(교무)부장', '교감', '교장'],
        [['서명 / 인', `${policy.teacherName || ''} (인)`, '', '', '']],
        [8190, 10000, 10000, 10000, 10000],
        2200,
      )
    : '';

  const summaryRows: string[][] = [
    [
      `${audit.monthlyTotals.totalStudents}명`,
      `${audit.monthlyTotals.sickAbsenceDays}일`,
      `${audit.monthlyTotals.fieldTripDays}일`,
      `${audit.monthlyTotals.recognizedAbsenceDays}일`,
      `${audit.monthlyTotals.unexcusedAbsenceDays}일`,
      `${audit.monthlyTotals.unexcusedTardyLeaveCount}회`,
    ],
  ];

  const checklistRows: string[][] =
    audit.evidenceChecklist.length > 0
      ? audit.evidenceChecklist.map((row, idx) => {
          const studentLabel = resolveStudentDisplayName(row.anonId, roster, true);
          const statusLabel =
            row.status === 'complete' ? '구비 완료' : row.status === 'mismatch' ? '일자 불일치' : '미제출';
          return [
            String(idx + 1),
            studentLabel,
            row.dateRange,
            row.categoryLabel,
            row.requiredDoc,
            statusLabel,
            row.remarks,
          ];
        })
      : [['-', '해당 없음', '-', '-', '-', '-', '점검 대상 증빙 건이 없습니다.']];

  const fieldTripRows: string[][] =
    audit.fieldTripSummaries.length > 0
      ? audit.fieldTripSummaries.map((ft, idx) => {
          const studentLabel = resolveStudentDisplayName(ft.anonId, roster, true);
          const stateLabel =
            ft.status === 'exceeded' ? '한도 초과' : ft.status === 'warning' ? '잔여 임박' : '정상';
          return [
            String(idx + 1),
            studentLabel,
            `${ft.priorDays}일`,
            `${ft.currentMonthDays}일`,
            `${ft.totalUsedDays}일`,
            `${ft.remainingDays}일 / ${ft.limitDays}일`,
            stateLabel,
          ];
        })
      : [['-', '해당 없음', '0일', '0일', '0일', `${policy.annualFieldTripLimit}일`, '정상']];

  const specialAlerts = audit.alerts.filter((a) => !a.resolved);
  const specialMemoRows: string[][] =
    specialAlerts.length > 0
      ? specialAlerts.map((a, idx) => [
          String(idx + 1),
          resolveStudentDisplayName(a.anonId, roster, true),
          a.dateRange,
          a.severity === 'critical' ? '긴급' : '주의',
          a.title,
          a.requiredDocLabel,
        ])
      : [['-', '해당 없음', '-', '-', '미조치 정정·경보 항목 없음', '마감 가능']];

  const today = new Date();
  const formattedToday = `${today.getFullYear()}년 ${today.getMonth() + 1}월 ${today.getDate()}일`;

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<hs:sec xmlns:ha="http://www.hancom.co.kr/hwpml/2011/app" xmlns:hp="http://www.hancom.co.kr/hwpml/2011/paragraph" xmlns:hp10="http://www.hancom.co.kr/hwpml/2016/paragraph" xmlns:hs="http://www.hancom.co.kr/hwpml/2011/section" xmlns:hc="http://www.hancom.co.kr/hwpml/2011/core" xmlns:hh="http://www.hancom.co.kr/hwpml/2011/head">
  <hp:p id="${getPid()}" paraPrIDRef="1" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0">
    <hp:run charPrIDRef="1">
      <hp:secPr id="" textDirection="HORIZONTAL" spaceColumns="1134" tabStop="8000" outlineShapeIDRef="0" memoShapeIDRef="0" textVerticalWidthHead="0">
        <hp:grid lineGrid="0" charGrid="0" wonggojiFormat="0"/>
        <hp:startNum pageStartsOn="BOTH" page="0" pic="0" tbl="0" equation="0"/>
        <hp:visibility hideFirstHeader="0" hideFirstFooter="0" hideFirstMasterPage="0" border="SHOW_ALL" fill="SHOW_ALL" hideFirstPageNum="0" hideFirstEmptyLine="0" showLineNumber="0"/>
        <hp:pagePr landscape="WIDELY" width="59528" height="84188" gutterType="LEFT_ONLY">
          <hp:margin header="4252" footer="4252" gutter="0" left="5669" right="5669" top="5669" bottom="2835"/>
        </hp:pagePr>
      </hp:secPr>
      <hp:t>${escapeXml(titleText)}</hp:t>
    </hp:run>
  </hp:p>
  ${makeParagraph(metaText, 1, 4)}
  ${approvalXml}
  ${makeParagraph('1. 월간 출결 유형별 요약', 0, 2)}
  ${makeTableXml(
    '1001',
    ['점검 인원', '질병결석', '교외체험학습', '출석인정결석', '미인정결석', '미인정 지각·조퇴'],
    summaryRows,
    [7600, 7800, 8400, 8400, 7800, 8190],
  )}
  ${makeParagraph('2. 증빙서류 구비 확인 대장', 0, 2)}
  ${makeTableXml(
    '1002',
    ['연번', '학생', '일자', '출결 유형', '필수 증빙서류', '제출 여부', '비고'],
    checklistRows,
    [2800, 6200, 8000, 7200, 9600, 5400, 8990],
  )}
  ${makeParagraph(`3. 교외체험학습 연간 누적 및 잔여일수 현황 (연간 한도 ${policy.annualFieldTripLimit}일)`, 0, 2)}
  ${makeTableXml(
    '1003',
    ['연번', '학생', '기사용', '당월 사용', '연간 누적', '잔여 / 한도', '점검 상태'],
    fieldTripRows,
    [2800, 6800, 5600, 6200, 6600, 11400, 8790],
  )}
  ${makeParagraph('4. 나이스(NEIS) 출결 정정 검토 및 미인정결석 특이사항 메모', 0, 2)}
  ${makeTableXml(
    '1004',
    ['연번', '학생', '기간', '등급', '점검 항목', '필요 조치'],
    specialMemoRows,
    [2800, 6200, 7600, 3800, 14800, 12990],
  )}
  ${makeParagraph('5. 담임교사 월말 출결 마감 확인', 0, 2)}
  ${makeParagraph('위 학급의 월간 나이스(NEIS) 출결 기록과 교외체험학습 잔여일수 및 결석 증빙서류 구비 현황을 자체 점검하였음을 확인합니다.', 0, 0)}
  ${makeParagraph(`점검일자: ${formattedToday}    |    ${policy.gradeClass} 담임교사: ${policy.teacherName || '________________'} (서명/인)`, 3, 0)}
</hs:sec>`;
}
