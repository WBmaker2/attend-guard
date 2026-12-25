export type SchoolLevel = 'elementary' | 'middle' | 'high';

export type NoticeTone = 'warm' | 'formal' | 'urgent';

export interface BaseRosterStudent {
  studentNumber: string;
  studentName: string;
}

export interface CustomSymbolMapping {
  symbol: string;
  category: AttendanceCategory;
  unitDays: 0.5 | 1.0;
}

export interface SchoolAttendPolicy {
  schoolName: string;
  gradeClass: string;
  teacherName: string;
  targetYearMonth: string; // YYYY-MM
  schoolLevel: SchoolLevel;
  annualFieldTripLimit: number; // 초등 15~20일 등 학교 규정
  consecutiveSickCertDays: number; // 기본 3일
  unexcusedConsecutiveAlertDays: number; // 기본 2일
  unexcusedTardyAlertCount: number; // 기본 3회
  fieldTripReportDeadlineDays: number; // 교외체험학습 결과보고서 제출 기한 (기본 7일)
  longAbsenceAlertDays: number; // 누적 미인정결석 장기 관리 기준 (기본 7일)
  includeApprovalBlockInHwpx: boolean; // .hwpx 결재란(담임·부장·교감·교장) 포함
  idlePrivacyLockMinutes: number; // 공용 PC 유휴 시 자동 익명 전환(분, 0=해제)
  discretionaryHolidays: string[]; // YYYY-MM-DD (학교 재량휴업일·개교기념일)
}

export type AttendanceCategory =
  | 'SICK_ABSENCE'
  | 'UNEXCUSED_ABSENCE'
  | 'FIELD_TRIP'
  | 'RECOGNIZED_ABSENCE'
  | 'OTHER_ABSENCE'
  | 'SICK_TARDY_LEAVE'
  | 'UNEXCUSED_TARDY_LEAVE'
  | 'RECOGNIZED_TARDY_LEAVE';

export interface RawAttendanceRow {
  id: string;
  studentNumber: string;
  studentName: string;
  date: string; // YYYY-MM-DD
  endDate?: string; // YYYY-MM-DD (선택: 기간형 입력)
  category: AttendanceCategory;
  rawTypeLabel: string;
  unitDays: number; // 1.0 (전일) 또는 0.5 (반일)
  note?: string;
  priorFieldTripDays?: number; // 이전 월까지 누적 사용한 교외체험학습 일수
  hasApplicationDoc?: boolean;
  hasReportDoc?: boolean;
  hasMedicalCert?: boolean;
  hasAbsenceNote?: boolean;
}

export interface StudentRosterEntry {
  anonId: string; // 예: "학생 01"
  studentNumber: string;
  studentName: string;
}

export interface LocalClassRoster {
  byAnonId: Record<string, StudentRosterEntry>;
  byStudentKey: Record<string, string>; // `${studentNumber}::${studentName}` -> anonId
  orderedAnonIds: string[];
}

export interface AnonymizedAttendanceEvent {
  id: string;
  anonId: string; // Zero-PII 식별자 ("학생 01")
  date: string; // YYYY-MM-DD
  endDate?: string; // YYYY-MM-DD
  category: AttendanceCategory;
  unitDays: number;
  noteSanitized?: string;
  priorFieldTripDays: number;
  hasApplicationDoc: boolean;
  hasReportDoc: boolean;
  hasMedicalCert: boolean;
  hasAbsenceNote: boolean;
}

export type EvidenceDocType =
  | 'ABSENCE_NOTE'
  | 'MEDICAL_CERT'
  | 'FIELD_TRIP_APPLY'
  | 'FIELD_TRIP_REPORT'
  | 'ATTENDANCE_RECOGNIZED'
  | 'UNKNOWN';

export type OcrConfidence = 'HIGH' | 'MEDIUM' | 'LOW_CHECK_NEEDED';

export interface MaskRegion {
  id: string;
  x: number; // 0..1 normalized
  y: number; // 0..1 normalized
  width: number; // 0..1 normalized
  height: number; // 0..1 normalized
  label: string;
}

export interface EvidenceDocItem {
  docId: string;
  fileName: string;
  studentAnonId: string;
  originalDataUrl?: string;
  maskedDataUrl: string;
  maskedBase64Jpeg: string;
  maskRegions: MaskRegion[];
  maskConfirmed: boolean;
  docType: EvidenceDocType;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  halfDayFlag: boolean;
  hasParentSignature: boolean;
  hasDoctorStamp: boolean;
  ocrConfidence: OcrConfidence;
  ocrNotes?: string;
  reviewedByTeacher: boolean;
  source: 'manual' | 'ocr' | 'sample';
}

export type AlertSeverity = 'critical' | 'warning' | 'info';

export type AlertType =
  | 'FIELD_TRIP_OVER_LIMIT'
  | 'FIELD_TRIP_NEAR_LIMIT'
  | 'FIELD_TRIP_MISSING_APPLY'
  | 'FIELD_TRIP_MISSING_REPORT'
  | 'FIELD_TRIP_REPORT_OVERDUE'
  | 'SICK_CONSECUTIVE_CERT_REQUIRED'
  | 'SICK_ABSENCE_NOTE_REQUIRED'
  | 'RECOGNIZED_EVIDENCE_REQUIRED'
  | 'UNEXCUSED_CONSECUTIVE_ALERT'
  | 'UNEXCUSED_TARDY_PATTERN'
  | 'LONG_UNEXCUSED_ABSENCE_RISK'
  | 'DATE_MISMATCH_WITH_EVIDENCE'
  | 'SIGNATURE_OR_STAMP_MISSING';

export interface AttendanceAlert {
  id: string;
  anonId: string;
  severity: AlertSeverity;
  type: AlertType;
  title: string;
  description: string;
  dateRange: string;
  requiredDocLabel: string;
  resolved: boolean;
  aiSuggestedNotice?: string;
  source: 'rule_engine' | 'ai_crosscheck';
}

export interface FieldTripEventSummary {
  eventId: string;
  startDate: string;
  endDate: string;
  schoolDaysCount: number;
  unitDays: number;
  hasApplyDoc: boolean;
  hasReportDoc: boolean;
  reportOverdueDays: number;
}

export interface StudentFieldTripSummary {
  anonId: string;
  priorDays: number;
  priorDaysSource: 'annual_db' | 'csv_manual';
  currentMonthDays: number;
  totalUsedDays: number;
  remainingDays: number;
  limitDays: number;
  status: 'ok' | 'warning' | 'exceeded';
  tripEvents: FieldTripEventSummary[];
}

export interface EvidenceChecklistRow {
  id: string;
  eventId?: string;
  anonId: string;
  dateRange: string;
  categoryLabel: string;
  schoolDays: number;
  requiredDoc: string;
  status: 'complete' | 'missing' | 'mismatch';
  matchedDocIds: string[];
  remarks: string;
}

export interface MonthlyTotals {
  sickAbsenceDays: number;
  unexcusedAbsenceDays: number;
  fieldTripDays: number;
  recognizedAbsenceDays: number;
  otherAbsenceDays: number;
  sickTardyLeaveCount: number;
  unexcusedTardyLeaveCount: number;
  recognizedTardyLeaveCount: number;
  totalStudents: number;
  totalEvents: number;
}

export interface AuditKpi {
  readinessPercent: number;
  fieldTripCautionCount: number;
  missingEvidenceCount: number;
  unexcusedAlertCount: number;
}

export interface AttendanceAuditResult {
  readinessPercent: number;
  alerts: AttendanceAlert[];
  fieldTripSummaries: StudentFieldTripSummary[];
  evidenceChecklist: EvidenceChecklistRow[];
  monthlyTotals: MonthlyTotals;
  kpi: AuditKpi;
}

export interface CodeExecutionTrace {
  code: string;
  stdout: string;
}

export interface AiCrossCheckFinding {
  anonId: string;
  findingType: 'DATE_MISMATCH' | 'MISSING_EVIDENCE' | 'QUOTA_RISK' | 'SIGNATURE_MISSING';
  severity: AlertSeverity;
  summary: string;
  dateRange: string;
  requiredDocLabel: string;
  politeParentNoticeTemplate: string;
}

export interface AiCrossCheckResult {
  executedWithCodeExecution: boolean;
  verificationSummary: string;
  findings: AiCrossCheckFinding[];
  noticeTemplatesByAnonId: Record<string, string>;
  executionTraces: CodeExecutionTrace[];
  skippedReviewedDocsCount?: number;
  checkedAt: string;
}

export interface AnnualStudentLedgerRow {
  studentKey: string;
  studentNumber: string;
  studentName: string;
  anonId: string;
  fieldTripByMonth: Record<string, number>;
  totalFieldTripDays: number;
  remainingFieldTripDays: number;
  totalSickAbsenceDays: number;
  totalUnexcusedAbsenceDays: number;
  totalRecognizedAbsenceDays: number;
  totalOtherAbsenceDays: number;
  totalSickTardyLeave: number;
  totalUnexcusedTardyLeave: number;
  isPerfectAttendance: boolean;
  status: 'ok' | 'warning' | 'exceeded';
}

export interface AnnualLedgerSummary {
  schoolYear: number;
  includedMonths: string[];
  monthlyTrend: Array<{
    yearMonth: string;
    fieldTripDays: number;
    sickAbsenceDays: number;
    unexcusedAbsenceDays: number;
    recognizedAbsenceDays: number;
  }>;
  students: AnnualStudentLedgerRow[];
}

export interface NeisRemarkRow {
  studentKey: string;
  studentNumber: string;
  studentName: string;
  anonId: string;
  isPerfectAttendance: boolean;
  draftRemark: string;
  warnings: string[];
}

/**
 * 학년부장·교무실 다학급 취합용 Zero-PII 익명 요약 JSON (학생 실명·학번 일체 미포함)
 */
export interface GradeClassZeroPiiSummary {
  format: 'attend-guard-grade-summary';
  version: 1;
  schoolName: string;
  gradeClass: string;
  targetYearMonth: string;
  readinessPercent: number;
  totalStudents: number;
  fieldTripCautionCount: number;
  missingEvidenceCount: number;
  unexcusedAlertCount: number;
  sickAbsenceDays: number;
  recognizedAbsenceDays: number;
  fieldTripDays: number;
  unexcusedAbsenceDays: number;
  exportedAt: string;
}

export const ATTENDANCE_CATEGORY_LABELS: Record<AttendanceCategory, string> = {
  SICK_ABSENCE: '질병결석',
  UNEXCUSED_ABSENCE: '미인정결석',
  FIELD_TRIP: '교외체험학습',
  RECOGNIZED_ABSENCE: '출석인정결석',
  OTHER_ABSENCE: '기타결석',
  SICK_TARDY_LEAVE: '질병 지각·조퇴·결과',
  UNEXCUSED_TARDY_LEAVE: '미인정 지각·조퇴·결과',
  RECOGNIZED_TARDY_LEAVE: '출석인정 지각·조퇴·결과',
};

export const EVIDENCE_DOC_TYPE_LABELS: Record<EvidenceDocType, string> = {
  ABSENCE_NOTE: '결석계',
  MEDICAL_CERT: '의사 진단서·소견서',
  FIELD_TRIP_APPLY: '교외체험학습 신청서',
  FIELD_TRIP_REPORT: '교외체험학습 결과보고서',
  ATTENDANCE_RECOGNIZED: '출석인정 증빙서류',
  UNKNOWN: '미분류 서류',
};

export const NOTICE_TONE_LABELS: Record<NoticeTone, string> = {
  warm: '따뜻한 담임체',
  formal: '정중한 공문체',
  urgent: '마감 임박 안내체',
};
