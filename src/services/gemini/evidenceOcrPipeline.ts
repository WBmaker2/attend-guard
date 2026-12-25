import type {
  AiCrossCheckResult,
  AnonymizedAttendanceEvent,
  CodeExecutionTrace,
  EvidenceDocItem,
  LocalClassRoster,
  SchoolAttendPolicy,
} from '../../types/attendance';
import {
  AiCrossCheckResponseSchema,
  EvidenceOcrBatchSchema,
  aiCrossCheckJsonSchema,
  evidenceOcrBatchJsonSchema,
  type EvidenceOcrBatchPayload,
} from '../../schemas/attendSchemas';
import { getHolidaysForMonth } from '../../constants/koreanHolidays';
import { assertZeroPiiPayload } from '../privacy/classRosterAnonymizer';
import {
  GEMINI_MODEL,
  createGeminiClient,
  isRateLimitError,
  sleep,
  withRateLimitRetry,
} from './geminiClient';

const MAX_BATCH_SIZE = 4;
const MAX_BATCH_BYTES = 1_900_000; // < 2MB 인라인 배치 제한 준수

export interface OcrProgressCallback {
  (stage: 'stage1_ocr' | 'stage2_crosscheck', message: string, percent: number): void;
}

export interface OcrBatchPreflightSummary {
  pendingDocsCount: number;
  skippedReviewedCount: number;
  estimatedBatches: number;
  totalPayloadKB: number;
}

function estimateBase64Bytes(b64: string): number {
  return Math.floor((b64.length * 3) / 4);
}

/**
 * 이미 담임이 검수 확정했거나 OCR이 완료된 문서를 건너뛰고 신규 증빙만 추출합니다.
 */
export function selectPendingOcrDocs(
  docs: EvidenceDocItem[],
  forceAll = false,
): { pending: EvidenceDocItem[]; skippedCount: number } {
  const withImage = docs.filter((d) => d.maskConfirmed && d.maskedBase64Jpeg.length > 0);
  if (forceAll) {
    return { pending: withImage, skippedCount: 0 };
  }
  const pending = withImage.filter((d) => !d.reviewedByTeacher && d.source !== 'ocr');
  return {
    pending,
    skippedCount: withImage.length - pending.length,
  };
}

function chunkEvidenceBatches(docs: EvidenceDocItem[]): EvidenceDocItem[][] {
  const batches: EvidenceDocItem[][] = [];
  let current: EvidenceDocItem[] = [];
  let currentBytes = 0;

  for (const doc of docs) {
    const bytes = estimateBase64Bytes(doc.maskedBase64Jpeg);
    if (
      current.length >= MAX_BATCH_SIZE ||
      (current.length > 0 && currentBytes + bytes > MAX_BATCH_BYTES)
    ) {
      batches.push(current);
      current = [];
      currentBytes = 0;
    }
    current.push(doc);
    currentBytes += bytes;
  }

  if (current.length > 0) {
    batches.push(current);
  }
  return batches;
}

export function getOcrBatchPreflightSummary(
  docs: EvidenceDocItem[],
  forceAll = false,
): OcrBatchPreflightSummary {
  const { pending, skippedCount } = selectPendingOcrDocs(docs, forceAll);
  const batches = chunkEvidenceBatches(pending);
  const totalBytes = pending.reduce((sum, d) => sum + estimateBase64Bytes(d.maskedBase64Jpeg), 0);
  return {
    pendingDocsCount: pending.length,
    skippedReviewedCount: skippedCount,
    estimatedBatches: batches.length,
    totalPayloadKB: Math.round(totalBytes / 1024),
  };
}

function extractJsonText(rawText: string | undefined): string {
  if (!rawText) return '{}';
  const trimmed = rawText.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) return fenced[1].trim();
  return trimmed;
}

/**
 * Gemini Interactions API 응답 steps에서 code_execution 실행 코드와 출력 결과를 추출합니다.
 */
export function extractCodeExecutionTraces(steps: unknown): CodeExecutionTrace[] {
  if (!Array.isArray(steps)) return [];
  const traces: CodeExecutionTrace[] = [];
  let pendingCode = '';

  for (const step of steps) {
    if (!step || typeof step !== 'object') continue;
    const content = (step as { content?: unknown }).content;
    if (!Array.isArray(content)) continue;

    for (const part of content) {
      if (!part || typeof part !== 'object') continue;
      const p = part as Record<string, unknown>;
      if (p.type === 'code_execution_call') {
        const args = (p.arguments ?? p.code_execution_call ?? p) as Record<string, unknown>;
        pendingCode = String(args.code ?? p.code ?? '').trim();
      } else if (p.type === 'code_execution_result') {
        const stdout = String(p.result ?? p.output ?? p.stdout ?? '').trim();
        if (pendingCode || stdout) {
          traces.push({ code: pendingCode, stdout });
          pendingCode = '';
        }
      }
    }
  }
  if (pendingCode) {
    traces.push({ code: pendingCode, stdout: '' });
  }
  return traces;
}

async function callStage1OcrBatch(
  apiKey: string,
  batch: EvidenceDocItem[],
  roster: LocalClassRoster,
): Promise<EvidenceOcrBatchPayload['items']> {
  const ai = createGeminiClient(apiKey);

  const headerText = `아래 ${batch.length}장의 출결 증빙 서류(개인정보 마스킹 완료)에서 월말 출결 마감 대조에 필요한 항목만 JSON으로 추출해줘.
- docType: "ABSENCE_NOTE"(결석계) | "MEDICAL_CERT"(진단서/진료확인서/소견서) | "FIELD_TRIP_APPLY"(교외체험학습 신청서) | "FIELD_TRIP_REPORT"(교외체험학습 결과보고서) | "ATTENDANCE_RECOGNIZED"(출석인정 증빙) | "UNKNOWN"
- startDate / endDate: YYYY-MM-DD (단일 일자면 둘 다 동일 날짜, 판독 불가 시 빈 문자열)
- halfDayFlag: 반일(시간제) 여부 (boolean)
- hasParentSignature: 보호자 서명/날인 존재 여부 (boolean)
- hasDoctorStamp: 의료기관 직인/의사 날인 존재 여부 (진단서·진료확인서인 경우 boolean)
- ocrConfidence: "HIGH" | "MEDIUM" | "LOW_CHECK_NEEDED"
- ocrNotes: 판독 특이사항(한국어 1줄, 개인정보 절대 포함 금지)`;

  assertZeroPiiPayload(
    batch.map((item) => ({ docId: item.docId, studentAnonId: item.studentAnonId })),
    roster,
  );

  const response = await withRateLimitRetry(() =>
    ai.interactions.create({
      model: GEMINI_MODEL,
      store: false,
      input: [
        { type: 'text', text: headerText },
        ...batch.flatMap((item) => [
          {
            type: 'text' as const,
            text: `[docId: ${item.docId} / 익명번호: ${item.studentAnonId}]`,
          },
          {
            type: 'image' as const,
            data: item.maskedBase64Jpeg,
            mime_type: 'image/jpeg' as const,
          },
        ]),
      ],
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: evidenceOcrBatchJsonSchema,
      },
      generation_config: {
        thinking_level: 'minimal',
      },
    }),
  );

  const parsedJson = JSON.parse(extractJsonText(response.output_text));
  const validated = EvidenceOcrBatchSchema.parse(parsedJson);
  return validated.items;
}

/**
 * Stage 1: 마스킹 완료된 신규 증빙 서류 증분 배치 OCR 실행
 */
export async function runStage1BatchEvidenceOcr(
  apiKey: string,
  docs: EvidenceDocItem[],
  roster: LocalClassRoster,
  onProgress?: OcrProgressCallback,
  forceAll = false,
): Promise<{ docs: EvidenceDocItem[]; skippedCount: number }> {
  const { pending, skippedCount } = selectPendingOcrDocs(docs, forceAll);
  if (pending.length === 0) {
    onProgress?.(
      'stage1_ocr',
      skippedCount > 0
        ? `기존 검수·OCR 완료 문서 ${skippedCount}건을 건너뛰고 Stage 2로 진행합니다.`
        : 'OCR 대상 신규 이미지가 없어 Stage 2 교차 검산으로 바로 진행합니다.',
      60,
    );
    return { docs, skippedCount };
  }

  const batches = chunkEvidenceBatches(pending);
  const extractedMap = new Map<string, EvidenceOcrBatchPayload['items'][number]>();

  for (let i = 0; i < batches.length; i += 1) {
    const batch = batches[i];
    const pct = Math.round(((i + 0.3) / batches.length) * 60);
    onProgress?.(
      'stage1_ocr',
      `Stage 1 배치 OCR 진행 중 (${i + 1}/${batches.length} 배치, ${batch.length}장)...`,
      pct,
    );

    try {
      const items = await callStage1OcrBatch(apiKey, batch, roster);
      for (const item of items) {
        extractedMap.set(item.docId, item);
      }
    } catch (err) {
      if (isRateLimitError(err) && batch.length > 1) {
        onProgress?.('stage1_ocr', 'API 한도(429) 감지 — 단건 순차 폴백으로 전환합니다...', pct);
        for (const single of batch) {
          await sleep(1200);
          const singleItems = await callStage1OcrBatch(apiKey, [single], roster);
          for (const item of singleItems) {
            extractedMap.set(item.docId, item);
          }
        }
      } else {
        throw err;
      }
    }
  }

  onProgress?.('stage1_ocr', 'Stage 1 증빙 배치 OCR 완료', 65);

  const updatedDocs = docs.map((doc) => {
    const ocr = extractedMap.get(doc.docId);
    if (!ocr) return doc;
    return {
      ...doc,
      docType: ocr.docType,
      startDate: ocr.startDate || doc.startDate,
      endDate: ocr.endDate || ocr.startDate || doc.endDate,
      halfDayFlag: ocr.halfDayFlag,
      hasParentSignature: ocr.hasParentSignature,
      hasDoctorStamp: ocr.hasDoctorStamp,
      ocrConfidence: ocr.ocrConfidence,
      ocrNotes: ocr.ocrNotes || doc.ocrNotes,
      source: 'ocr' as const,
      reviewedByTeacher: ocr.ocrConfidence === 'HIGH' ? doc.reviewedByTeacher : false,
    };
  });

  return { docs: updatedDocs, skippedCount };
}

/**
 * Stage 2: 익명 출결 이벤트 + 추출 증빙 목록 + 공휴일 목록을 Gemini `code_execution`으로 교차 검산하고
 * 실행된 Python 검산 로그와 학부모 완곡 안내 문자 초안을 반환합니다.
 */
export async function runStage2CrossCheckWithCodeExecution(
  apiKey: string,
  events: AnonymizedAttendanceEvent[],
  evidenceDocs: EvidenceDocItem[],
  policy: SchoolAttendPolicy,
  roster: LocalClassRoster,
  onProgress?: OcrProgressCallback,
  skippedReviewedDocsCount = 0,
): Promise<AiCrossCheckResult> {
  onProgress?.('stage2_crosscheck', 'Stage 2 Code Execution 출결·증빙 날짜 교차 검산 중...', 75);

  const monthHolidays = getHolidaysForMonth(policy.targetYearMonth, policy.discretionaryHolidays);

  const zeroPiiInputPayload = {
    policy: {
      schoolLevel: policy.schoolLevel,
      targetYearMonth: policy.targetYearMonth,
      annualFieldTripLimit: policy.annualFieldTripLimit,
      consecutiveSickCertDays: policy.consecutiveSickCertDays,
      fieldTripReportDeadlineDays: policy.fieldTripReportDeadlineDays,
      unexcusedConsecutiveAlertDays: policy.unexcusedConsecutiveAlertDays,
      holidays: monthHolidays,
    },
    attendanceEvents: events.map((ev) => ({
      anonId: ev.anonId,
      date: ev.date,
      endDate: ev.endDate ?? ev.date,
      category: ev.category,
      unitDays: ev.unitDays,
      priorFieldTripDays: ev.priorFieldTripDays,
      hasApplicationDoc: ev.hasApplicationDoc,
      hasReportDoc: ev.hasReportDoc,
      hasMedicalCert: ev.hasMedicalCert,
      hasAbsenceNote: ev.hasAbsenceNote,
    })),
    extractedEvidences: evidenceDocs.map((doc) => ({
      docId: doc.docId,
      studentAnonId: doc.studentAnonId,
      docType: doc.docType,
      startDate: doc.startDate,
      endDate: doc.endDate,
      halfDayFlag: doc.halfDayFlag,
      hasParentSignature: doc.hasParentSignature,
      hasDoctorStamp: doc.hasDoctorStamp,
      ocrConfidence: doc.ocrConfidence,
    })),
  };

  assertZeroPiiPayload(zeroPiiInputPayload, roster);

  const ai = createGeminiClient(apiKey);
  const prompt = `너는 한국 초등학교 담임교사의 월말 나이스(NEIS) 출결 마감 점검관이다.
반드시 python code_execution 도구를 사용하여 아래 JSON 데이터의 날짜 계산(공휴일·주말 제외 수업일수, 연속 병결 3수업일 이상 여부, 출결표 ↔ 증빙 기간 불일치, 교외체험학습 반일(0.5일) 포함 잔여일수 초과/임박, 결과보고서 제출 기한 경과)을 정확히 검산하고 결과를 stdout으로 출력하라.
그리고 누락 증빙이나 날짜 불일치, 서명 누락, 한도 위험 항목에 대해 초등학교 학부모에게 보낼 정중하고 따뜻한 안내 문자 초안을 작성하라.
주의:
1. 모든 학생은 반드시 익명번호("학생 01" 등)로만 식별한다.
2. politeParentNoticeTemplate 내부의 학생 이름 자리에는 반드시 "{{학생명}}" 플레이스홀더를 사용한다.

입력 데이터(JSON):
${JSON.stringify(zeroPiiInputPayload)}`;

  const response = await withRateLimitRetry(() =>
    ai.interactions.create({
      model: GEMINI_MODEL,
      store: false,
      input: prompt,
      tools: [{ type: 'code_execution' }],
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: aiCrossCheckJsonSchema,
      },
      generation_config: {
        thinking_level: 'medium',
      },
    }),
  );

  const parsedJson = JSON.parse(extractJsonText(response.output_text));
  const validated = AiCrossCheckResponseSchema.parse(parsedJson);
  const executionTraces = extractCodeExecutionTraces(response.steps);

  const noticeTemplatesByAnonId: Record<string, string> = {};
  for (const finding of validated.findings) {
    if (finding.politeParentNoticeTemplate && !noticeTemplatesByAnonId[finding.anonId]) {
      noticeTemplatesByAnonId[finding.anonId] = finding.politeParentNoticeTemplate;
    }
  }

  onProgress?.('stage2_crosscheck', 'Stage 2 교차 검산 및 학부모 안내문 생성 완료', 100);

  return {
    executedWithCodeExecution: true,
    verificationSummary: validated.verificationSummary,
    findings: validated.findings,
    noticeTemplatesByAnonId,
    executionTraces,
    skippedReviewedDocsCount,
    checkedAt: new Date().toISOString(),
  };
}
