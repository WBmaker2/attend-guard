import {
  CheckCircle2,
  Lock,
  Plus,
  Sparkles,
  Trash2,
  AlertCircle,
} from 'lucide-react';
import {
  EVIDENCE_DOC_TYPE_LABELS,
  type EvidenceDocItem,
  type EvidenceDocType,
  type LocalClassRoster,
} from '../../types/attendance';
import { resolveStudentDisplayName } from '../../services/privacy/classRosterAnonymizer';

interface EvidenceReviewTabProps {
  docs: EvidenceDocItem[];
  roster: LocalClassRoster;
  showRealNames: boolean;
  isAiRunning: boolean;
  onOpenMaskingModal: () => void;
  onRunAiPipeline: () => void;
  onUpdateDoc: (docId: string, patch: Partial<EvidenceDocItem>) => void;
  onRemoveDoc: (docId: string) => void;
}

export function EvidenceReviewTab({
  docs,
  roster,
  showRealNames,
  isAiRunning,
  onOpenMaskingModal,
  onRunAiPipeline,
  onUpdateDoc,
  onRemoveDoc,
}: EvidenceReviewTabProps) {
  const getStudentLabel = (anonId: string) =>
    showRealNames ? resolveStudentDisplayName(anonId, roster, true) : anonId;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div>
          <h3 className="text-sm font-bold text-slate-900">
            마스킹 증빙 서류 OCR 검수 그리드 ({docs.length}건)
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            로컬 Canvas 가림막 처리된 증빙만 표시·전송됩니다. 신뢰도가 낮거나 서명 누락 의심 건은 인라인에서 바로 수정할 수 있습니다.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenMaskingModal}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs hover:bg-indigo-700"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            증빙 사진 마스킹 추가
          </button>
          <button
            type="button"
            disabled={isAiRunning}
            onClick={onRunAiPipeline}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white shadow-xs hover:bg-slate-800 disabled:opacity-50"
          >
            <Sparkles className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
            {isAiRunning ? 'OCR 분석 중...' : 'Gemini 배치 OCR 실행'}
          </button>
        </div>
      </div>

      {docs.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <p className="text-sm font-semibold text-slate-700">등록된 증빙 사진이 없습니다.</p>
          <p className="mt-1 text-xs text-slate-500">
            결석계·진단서·체험학습 신청서 사진을 업로드하고 로컬 가림막으로 개인정보를 덮은 뒤 검수할 수 있습니다.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          {docs.map((doc) => {
            const confidenceStyle =
              doc.ocrConfidence === 'HIGH'
                ? 'bg-emerald-100 text-emerald-800'
                : doc.ocrConfidence === 'MEDIUM'
                  ? 'bg-amber-100 text-amber-800'
                  : 'bg-rose-100 text-rose-800';
            const confidenceLabel =
              doc.ocrConfidence === 'HIGH'
                ? '신뢰도 높음'
                : doc.ocrConfidence === 'MEDIUM'
                  ? '확인 권장'
                  : '수동 검수 필요';

            return (
              <article
                key={doc.docId}
                className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs"
              >
                {/* 마스킹된 증빙 썸네일 */}
                <div className="relative bg-slate-100">
                  <img
                    src={doc.maskedDataUrl}
                    alt={`${doc.fileName} 마스킹 완료 증빙`}
                    className="h-48 w-full object-contain p-2"
                  />
                  <span className="absolute top-2 left-2 inline-flex items-center gap-1 rounded-full bg-slate-900/90 px-2.5 py-0.5 text-[10px] font-semibold text-sky-300">
                    <Lock className="h-3 w-3" aria-hidden="true" />
                    마스킹 완료
                  </span>
                  <span
                    className={`absolute top-2 right-2 rounded-full px-2 py-0.5 text-[10px] font-bold ${confidenceStyle}`}
                  >
                    {confidenceLabel}
                  </span>
                </div>

                {/* 인라인 검수·수정 폼 */}
                <div className="flex flex-1 flex-col justify-between space-y-3 p-4 text-xs">
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-bold text-slate-800" title={doc.fileName}>
                        {doc.fileName}
                      </span>
                      <button
                        type="button"
                        onClick={() => onRemoveDoc(doc.docId)}
                        aria-label={`${doc.fileName} 삭제`}
                        className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <label className="block">
                        <span className="text-[11px] font-semibold text-slate-500">대상 학생</span>
                        <select
                          value={doc.studentAnonId}
                          onChange={(e) =>
                            onUpdateDoc(doc.docId, { studentAnonId: e.target.value })
                          }
                          className="mt-0.5 w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-medium"
                        >
                          {roster.orderedAnonIds.map((anonId) => (
                            <option key={anonId} value={anonId}>
                              {getStudentLabel(anonId)}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="block">
                        <span className="text-[11px] font-semibold text-slate-500">증빙 유형</span>
                        <select
                          value={doc.docType}
                          onChange={(e) =>
                            onUpdateDoc(doc.docId, {
                              docType: e.target.value as EvidenceDocType,
                            })
                          }
                          className="mt-0.5 w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-medium"
                        >
                          {(Object.keys(EVIDENCE_DOC_TYPE_LABELS) as EvidenceDocType[]).map(
                            (key) => (
                              <option key={key} value={key}>
                                {EVIDENCE_DOC_TYPE_LABELS[key]}
                              </option>
                            ),
                          )}
                        </select>
                      </label>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <label className="block">
                        <span className="text-[11px] font-semibold text-slate-500">시작일</span>
                        <input
                          type="date"
                          value={doc.startDate}
                          onChange={(e) => onUpdateDoc(doc.docId, { startDate: e.target.value })}
                          className="mt-0.5 w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs"
                        />
                      </label>
                      <label className="block">
                        <span className="text-[11px] font-semibold text-slate-500">종료일</span>
                        <input
                          type="date"
                          value={doc.endDate}
                          onChange={(e) => onUpdateDoc(doc.docId, { endDate: e.target.value })}
                          className="mt-0.5 w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs"
                        />
                      </label>
                    </div>

                    <div className="flex flex-wrap gap-3 pt-1">
                      <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-slate-700">
                        <input
                          type="checkbox"
                          checked={doc.hasParentSignature}
                          onChange={(e) =>
                            onUpdateDoc(doc.docId, { hasParentSignature: e.target.checked })
                          }
                          className="rounded border-slate-300 text-indigo-600"
                        />
                        보호자 서명
                      </label>
                      <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-slate-700">
                        <input
                          type="checkbox"
                          checked={doc.hasDoctorStamp}
                          onChange={(e) =>
                            onUpdateDoc(doc.docId, { hasDoctorStamp: e.target.checked })
                          }
                          className="rounded border-slate-300 text-indigo-600"
                        />
                        의료기관 직인
                      </label>
                      <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-slate-700">
                        <input
                          type="checkbox"
                          checked={doc.halfDayFlag}
                          onChange={(e) =>
                            onUpdateDoc(doc.docId, { halfDayFlag: e.target.checked })
                          }
                          className="rounded border-slate-300 text-indigo-600"
                        />
                        반일(0.5일)
                      </label>
                    </div>

                    {doc.ocrNotes && (
                      <p className="rounded-lg bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-600">
                        {doc.ocrNotes}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center justify-between border-t border-slate-100 pt-2.5">
                    <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                      {doc.reviewedByTeacher ? (
                        <>
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                          담임 검수 완료
                        </>
                      ) : (
                        <>
                          <AlertCircle className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" />
                          검수 대기
                        </>
                      )}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateDoc(doc.docId, { reviewedByTeacher: !doc.reviewedByTeacher })
                      }
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                        doc.reviewedByTeacher
                          ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                          : 'bg-slate-900 text-white hover:bg-slate-800'
                      }`}
                    >
                      {doc.reviewedByTeacher ? '검수 완료됨' : '검수 확정'}
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
