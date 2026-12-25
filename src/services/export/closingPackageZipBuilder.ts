import JSZip from 'jszip';
import {
  EVIDENCE_DOC_TYPE_LABELS,
  type AttendanceAuditResult,
  type EvidenceDocItem,
  type LocalClassRoster,
  type NoticeTone,
  type SchoolAttendPolicy,
} from '../../types/attendance';
import { buildAttendReportHwpx } from './attendReportHwpxBuilder';
import { buildReidentifiedAuditCsv } from './csvExporter';
import { formatBulkParentNotices } from './parentNoticeFormatter';

function sanitizeFileSegment(raw: string): string {
  return raw.replace(/[\\/:*?"<>|\s]+/g, '_').replace(/^_+|_+$/g, '');
}

/**
 * 교육청 감사·월말 결재 대비 일괄 마감 패키지 .zip을 생성합니다.
 * - 01_월말출결점검표.hwpx
 * - 02_월말출결점검표.csv (실명 재결합 UTF-8 BOM)
 * - 03_증빙서류철/<번호>_<성명>_<시작일>_<서류유형>.jpg (로컬 마스킹 완료본)
 * - 04_미제출_학부모안내문.txt
 */
export async function buildClosingPackageZip(
  policy: SchoolAttendPolicy,
  audit: AttendanceAuditResult,
  roster: LocalClassRoster,
  evidenceDocs: EvidenceDocItem[],
  noticeTone: NoticeTone = 'warm',
): Promise<Uint8Array> {
  const zip = new JSZip();
  const safeGradeClass = sanitizeFileSegment(policy.gradeClass);

  // 1. 월말 출결 점검표 .hwpx
  const hwpxBytes = await buildAttendReportHwpx(policy, audit, roster);
  zip.file(`01_월말출결점검표_${policy.targetYearMonth}_${safeGradeClass}.hwpx`, hwpxBytes);

  // 2. 실명 재결합 CSV
  const csvText = buildReidentifiedAuditCsv(policy, audit, roster);
  zip.file(`02_월말출결점검표_${policy.targetYearMonth}_${safeGradeClass}.csv`, csvText);

  // 3. 번호·일자순 정리된 마스킹 증빙서류철
  const evidenceFolder = zip.folder('03_증빙서류철');
  const sortedDocs = evidenceDocs.slice().sort((a, b) => {
    const numA = Number.parseInt(roster.byAnonId[a.studentAnonId]?.studentNumber ?? '999', 10);
    const numB = Number.parseInt(roster.byAnonId[b.studentAnonId]?.studentNumber ?? '999', 10);
    if (numA !== numB) return numA - numB;
    return (a.startDate || '').localeCompare(b.startDate || '');
  });

  sortedDocs.forEach((doc, idx) => {
    if (!evidenceFolder) return;
    const student = roster.byAnonId[doc.studentAnonId];
    const numPad = String(student?.studentNumber ?? idx + 1).padStart(2, '0');
    const nameSeg = sanitizeFileSegment(student?.studentName ?? doc.studentAnonId);
    const dateSeg = sanitizeFileSegment(doc.startDate || policy.targetYearMonth);
    const typeSeg = sanitizeFileSegment(EVIDENCE_DOC_TYPE_LABELS[doc.docType] ?? '증빙');

    if (doc.maskedBase64Jpeg && doc.maskedBase64Jpeg.length > 0) {
      evidenceFolder.file(`${numPad}_${nameSeg}_${dateSeg}_${typeSeg}.jpg`, doc.maskedBase64Jpeg, {
        base64: true,
      });
    } else if (doc.maskedDataUrl.startsWith('data:image/svg+xml')) {
      const svgRaw = decodeURIComponent(doc.maskedDataUrl.replace(/^data:image\/svg\+xml[^,]*,/, ''));
      evidenceFolder.file(`${numPad}_${nameSeg}_${dateSeg}_${typeSeg}.svg`, svgRaw);
    }
  });

  // 4. 미제출 학부모 통합 안내문
  const bulk = formatBulkParentNotices(audit.alerts, roster, policy, noticeTone);
  zip.file(
    '04_미제출_학부모안내문.txt',
    bulk.count > 0
      ? bulk.text
      : `${policy.targetYearMonth} ${policy.gradeClass} 미제출 증빙 안내 대상이 없습니다.`,
  );

  return zip.generateAsync({ type: 'uint8array' });
}

export async function downloadClosingPackageZip(
  policy: SchoolAttendPolicy,
  audit: AttendanceAuditResult,
  roster: LocalClassRoster,
  evidenceDocs: EvidenceDocItem[],
  noticeTone: NoticeTone = 'warm',
): Promise<string> {
  const bytes = await buildClosingPackageZip(policy, audit, roster, evidenceDocs, noticeTone);
  const blob = new Blob([bytes as BlobPart], { type: 'application/zip' });
  const safeGradeClass = sanitizeFileSegment(policy.gradeClass);
  const fileName = `월말출결마감패키지_${policy.targetYearMonth}_${safeGradeClass}.zip`;

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
  return fileName;
}
