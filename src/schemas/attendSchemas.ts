import { z } from 'zod';

/**
 * Stage 1: 마스킹된 출결 증빙 배치 OCR 응답 스키마 (Zod + JSON Schema)
 */
export const EvidenceOcrItemSchema = z.object({
  docId: z.string(),
  studentAnonId: z.string(),
  docType: z.enum([
    'ABSENCE_NOTE',
    'MEDICAL_CERT',
    'FIELD_TRIP_APPLY',
    'FIELD_TRIP_REPORT',
    'ATTENDANCE_RECOGNIZED',
    'UNKNOWN',
  ]),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).or(z.literal('')),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).or(z.literal('')),
  halfDayFlag: z.boolean(),
  hasParentSignature: z.boolean(),
  hasDoctorStamp: z.boolean(),
  ocrConfidence: z.enum(['HIGH', 'MEDIUM', 'LOW_CHECK_NEEDED']),
  ocrNotes: z.string().optional().default(''),
});

export const EvidenceOcrBatchSchema = z.object({
  items: z.array(EvidenceOcrItemSchema),
});

export type EvidenceOcrBatchPayload = z.infer<typeof EvidenceOcrBatchSchema>;

export const evidenceOcrBatchJsonSchema = {
  type: 'object',
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          docId: { type: 'string' },
          studentAnonId: { type: 'string' },
          docType: {
            type: 'string',
            enum: [
              'ABSENCE_NOTE',
              'MEDICAL_CERT',
              'FIELD_TRIP_APPLY',
              'FIELD_TRIP_REPORT',
              'ATTENDANCE_RECOGNIZED',
              'UNKNOWN',
            ],
          },
          startDate: { type: 'string', description: 'YYYY-MM-DD 또는 판독 불가 시 빈 문자열' },
          endDate: { type: 'string', description: 'YYYY-MM-DD 또는 판독 불가 시 빈 문자열' },
          halfDayFlag: { type: 'boolean' },
          hasParentSignature: { type: 'boolean' },
          hasDoctorStamp: { type: 'boolean' },
          ocrConfidence: {
            type: 'string',
            enum: ['HIGH', 'MEDIUM', 'LOW_CHECK_NEEDED'],
          },
          ocrNotes: { type: 'string' },
        },
        required: [
          'docId',
          'studentAnonId',
          'docType',
          'startDate',
          'endDate',
          'halfDayFlag',
          'hasParentSignature',
          'hasDoctorStamp',
          'ocrConfidence',
        ],
      },
    },
  },
  required: ['items'],
} as const;

/**
 * Stage 2: 출결표 ↔ 증빙 교차 검산(code_execution) 및 학부모 완곡 안내문 응답 스키마
 */
export const AiCrossCheckFindingSchema = z.object({
  anonId: z.string(),
  findingType: z.enum(['DATE_MISMATCH', 'MISSING_EVIDENCE', 'QUOTA_RISK', 'SIGNATURE_MISSING']),
  severity: z.enum(['critical', 'warning', 'info']),
  summary: z.string(),
  dateRange: z.string(),
  requiredDocLabel: z.string(),
  politeParentNoticeTemplate: z.string(),
});

export const AiCrossCheckResponseSchema = z.object({
  verificationSummary: z.string(),
  findings: z.array(AiCrossCheckFindingSchema),
});

export type AiCrossCheckResponsePayload = z.infer<typeof AiCrossCheckResponseSchema>;

export const aiCrossCheckJsonSchema = {
  type: 'object',
  properties: {
    verificationSummary: {
      type: 'string',
      description: '파이썬 코드 검산 결과 요약 (한국어 2~3문장)',
    },
    findings: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          anonId: { type: 'string', description: '예: 학생 01 (실명 절대 금지)' },
          findingType: {
            type: 'string',
            enum: ['DATE_MISMATCH', 'MISSING_EVIDENCE', 'QUOTA_RISK', 'SIGNATURE_MISSING'],
          },
          severity: {
            type: 'string',
            enum: ['critical', 'warning', 'info'],
          },
          summary: { type: 'string' },
          dateRange: { type: 'string' },
          requiredDocLabel: { type: 'string' },
          politeParentNoticeTemplate: {
            type: 'string',
            description: '학부모 안내 문자 초안. 학생 이름은 반드시 {{학생명}} 플레이스홀더로 표기.',
          },
        },
        required: [
          'anonId',
          'findingType',
          'severity',
          'summary',
          'dateRange',
          'requiredDocLabel',
          'politeParentNoticeTemplate',
        ],
      },
    },
  },
  required: ['verificationSummary', 'findings'],
} as const;
