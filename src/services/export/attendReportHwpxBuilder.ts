import JSZip from 'jszip';
import type {
  AttendanceAuditResult,
  LocalClassRoster,
  SchoolAttendPolicy,
} from '../../types/attendance';
import { buildAttendSectionXml } from './templates/attendSectionXml';
import {
  buildContainerXml,
  buildManifestXml,
  buildVersionXml,
} from './templates/containerXml';
import { buildContentHpf } from './templates/contentHpf';
import { buildHeaderXml } from './templates/headerXml';

export const HWPX_MIMETYPE = 'application/hwp+zip';

/**
 * OWPML (KS X 6101) 규격 월말 출결 마감 자체 점검표 .hwpx 바이너리를 생성합니다.
 * - `mimetype` 엔트리를 무압축(`STORE`)으로 최우선(첫 번째) 기록합니다.
 */
export async function buildAttendReportHwpx(
  policy: SchoolAttendPolicy,
  audit: AttendanceAuditResult,
  roster: LocalClassRoster,
): Promise<Uint8Array> {
  const zip = new JSZip();

  // 1. mimetype 최우선 무압축(STORE) 기록 (KS X 6101 필수 요건)
  zip.file('mimetype', HWPX_MIMETYPE, { compression: 'STORE' });

  const nowIso = new Date().toISOString();
  const title = `${policy.targetYearMonth} ${policy.gradeClass} 월말 출결 마감 자체 점검표`;

  // 2. OWPML 메타 및 헤더·본문 XML 기록
  zip.file('version.xml', buildVersionXml(), { compression: 'DEFLATE' });
  zip.file('META-INF/container.xml', buildContainerXml(), { compression: 'DEFLATE' });
  zip.file('META-INF/manifest.xml', buildManifestXml(), { compression: 'DEFLATE' });
  zip.file(
    'Contents/content.hpf',
    buildContentHpf(title, policy.teacherName || 'AttendGuard', nowIso),
    { compression: 'DEFLATE' },
  );
  zip.file('Contents/header.xml', buildHeaderXml(), { compression: 'DEFLATE' });
  zip.file(
    'Contents/section0.xml',
    buildAttendSectionXml(policy, audit, roster),
    { compression: 'DEFLATE' },
  );

  return zip.generateAsync({
    type: 'uint8array',
    mimeType: HWPX_MIMETYPE,
  });
}

export async function downloadAttendReportHwpx(
  policy: SchoolAttendPolicy,
  audit: AttendanceAuditResult,
  roster: LocalClassRoster,
): Promise<string> {
  const bytes = await buildAttendReportHwpx(policy, audit, roster);
  const blob = new Blob([bytes as BlobPart], { type: HWPX_MIMETYPE });
  const safeGradeClass = policy.gradeClass.replace(/\s+/g, '_');
  const fileName = `월말출결점검표_${policy.targetYearMonth}_${safeGradeClass}.hwpx`;

  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
  return fileName;
}
