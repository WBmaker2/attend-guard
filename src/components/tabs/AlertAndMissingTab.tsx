import { useId, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardCopy,
  CopyCheck,
  FileWarning,
  MessageSquareText,
  Pencil,
  Sparkles,
  Terminal,
} from 'lucide-react';
import {
  NOTICE_TONE_LABELS,
  type AiCrossCheckResult,
  type AttendanceAlert,
  type EvidenceChecklistRow,
  type LocalClassRoster,
  type NoticeTone,
  type SchoolAttendPolicy,
} from '../../types/attendance';
import { resolveStudentDisplayName } from '../../services/privacy/classRosterAnonymizer';
import {
  formatBulkParentNotices,
  formatParentNoticeForAlert,
} from '../../services/export/parentNoticeFormatter';

interface AlertAndMissingTabProps {
  alerts: AttendanceAlert[];
  evidenceChecklist: EvidenceChecklistRow[];
  roster: LocalClassRoster;
  policy: SchoolAttendPolicy;
  showRealNames: boolean;
  noticeTone: NoticeTone;
  sentNoticesByAlertId: Record<string, string>;
  aiCrossCheck: AiCrossCheckResult | null;
  onChangeNoticeTone: (tone: NoticeTone) => void;
  onMarkNoticeSent: (alertId: string) => void;
  onToggleAlertResolved: (alertId: string) => void;
  onEditChecklistEvent: (eventId: string) => void;
  onShowToast: (message: string, tone?: 'success' | 'info' | 'error') => void;
}

type FilterMode = 'all' | 'unresolved' | 'critical' | 'warning';

export function AlertAndMissingTab({
  alerts,
  evidenceChecklist,
  roster,
  policy,
  showRealNames,
  noticeTone,
  sentNoticesByAlertId,
  aiCrossCheck,
  onChangeNoticeTone,
  onMarkNoticeSent,
  onToggleAlertResolved,
  onEditChecklistEvent,
  onShowToast,
}: AlertAndMissingTabProps) {
  const [filter, setFilter] = useState<FilterMode>('unresolved');
  const [expandedNoticeId, setExpandedNoticeId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showBulkPreview, setShowBulkPreview] = useState(false);
  const [showPythonTraces, setShowPythonTraces] = useState(false);
  const checklistCaptionId = useId();

  const filteredAlerts = alerts.filter((alert) => {
    if (filter === 'unresolved') return !alert.resolved;
    if (filter === 'critical') return alert.severity === 'critical';
    if (filter === 'warning') return alert.severity === 'warning';
    return true;
  });

  const bulkNotices = formatBulkParentNotices(alerts, roster, policy, noticeTone);

  const handleCopyNotice = async (alert: AttendanceAlert) => {
    const noticeText = formatParentNoticeForAlert(alert, roster, policy, noticeTone);
    onMarkNoticeSent(alert.id);
    try {
      await navigator.clipboard.writeText(noticeText);
      setCopiedId(alert.id);
      setExpandedNoticeId(alert.id);
      onShowToast(
        `[${NOTICE_TONE_LABELS[noticeTone]}] 학부모 안내 문자를 복사하고 발송 이력을 기록했습니다.`,
        'success',
      );
      window.setTimeout(() => setCopiedId((curr) => (curr === alert.id ? null : curr)), 2200);
    } catch {
      setExpandedNoticeId(alert.id);
      onShowToast('안내 문자 미리보기를 열었습니다. 텍스트를 복사해 사용해 주세요.', 'info');
    }
  };

  const handleCopyBulkNotices = async () => {
    if (bulkNotices.count === 0) {
      onShowToast('발송할 미조치 학부모 안내 항목이 없습니다.', 'info');
      return;
    }
    try {
      await navigator.clipboard.writeText(bulkNotices.text);
      setShowBulkPreview(true);
      onShowToast(
        `미조치 학부모 ${bulkNotices.count}명분의 통합 안내 문자를 클립보드에 일괄 복사했습니다.`,
        'success',
      );
    } catch {
      setShowBulkPreview(true);
      onShowToast('통합 안내 문자 미리보기를 열었습니다.', 'info');
    }
  };

  const getStudentLabel = (anonId: string) =>
    showRealNames ? resolveStudentDisplayName(anonId, roster, true) : anonId;

  const unresolvedCriticalCount = alerts.filter(
    (a) => !a.resolved && a.severity === 'critical',
  ).length;

  return (
    <div className="space-y-6">
      {aiCrossCheck && (
        <div className="rounded-2xl border border-indigo-200 bg-indigo-50/70 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-indigo-900">
              <Sparkles className="h-4 w-4 text-indigo-600" aria-hidden="true" />
              Gemini 3.5 Flash-Lite Code Execution 교차 검산 요약
            </div>
            {aiCrossCheck.executionTraces.length > 0 && (
              <button
                type="button"
                onClick={() => setShowPythonTraces((prev) => !prev)}
                className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-indigo-800 hover:bg-indigo-100"
              >
                <Terminal className="h-3 w-3" aria-hidden="true" />
                Python 날짜 검산 로그 {showPythonTraces ? '접기' : `보기 (${aiCrossCheck.executionTraces.length})`}
              </button>
            )}
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-indigo-950">
            {aiCrossCheck.verificationSummary}
          </p>

          {showPythonTraces && aiCrossCheck.executionTraces.length > 0 && (
            <div className="mt-3 space-y-2 border-t border-indigo-200/80 pt-3">
              {aiCrossCheck.executionTraces.map((trace, idx) => (
                <div key={idx} className="rounded-xl bg-slate-900 p-3 text-[11px] text-slate-100">
                  {trace.code && (
                    <>
                      <p className="mb-1 font-semibold text-sky-300"># 실행된 검산 코드 #{idx + 1}</p>
                      <pre className="overflow-x-auto font-mono text-[11px] leading-relaxed text-slate-200">
                        {trace.code}
                      </pre>
                    </>
                  )}
                  {trace.stdout && (
                    <>
                      <p className="mt-2 mb-1 font-semibold text-emerald-300"># 검산 출력(stdout)</p>
                      <pre className="overflow-x-auto font-mono text-[11px] leading-relaxed text-emerald-200">
                        {trace.stdout}
                      </pre>
                    </>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 필터 바 + 학부모 안내문 일괄 복사 */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="경보 필터">
          {(
            [
              ['unresolved', `미조치 (${alerts.filter((a) => !a.resolved).length})`],
              ['critical', `긴급 (${alerts.filter((a) => a.severity === 'critical').length})`],
              ['warning', `주의 (${alerts.filter((a) => a.severity === 'warning').length})`],
              ['all', `전체 (${alerts.length})`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              aria-pressed={filter === key}
              className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                filter === key
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            className="inline-flex items-center rounded-xl border border-slate-200 bg-white p-0.5 text-[11px]"
            role="group"
            aria-label="학부모 안내 문자 톤 선택"
          >
            {(['warm', 'formal', 'urgent'] as const).map((toneKey) => (
              <button
                key={toneKey}
                type="button"
                onClick={() => onChangeNoticeTone(toneKey)}
                aria-pressed={noticeTone === toneKey}
                className={`rounded-lg px-2 py-1 font-semibold transition ${
                  noticeTone === toneKey
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {NOTICE_TONE_LABELS[toneKey]}
              </button>
            ))}
          </div>
          <span className="text-xs text-slate-500">
            긴급 <strong className="text-rose-700">{unresolvedCriticalCount}건</strong>
          </span>
          <button
            type="button"
            disabled={bulkNotices.count === 0}
            onClick={handleCopyBulkNotices}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:opacity-50"
          >
            <CopyCheck className="h-3.5 w-3.5" aria-hidden="true" />
            미제출 학부모 안내문 일괄 복사 ({bulkNotices.count}명)
          </button>
        </div>
      </div>

      {/* 일괄 복사 미리보기 */}
      {showBulkPreview && bulkNotices.count > 0 && (
        <div className="rounded-2xl border border-indigo-200 bg-white p-4 shadow-xs">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-bold text-indigo-900">
              학생별 통합 학부모 안내 문자 일괄 초안 ({bulkNotices.count}명 · 로컬 실명 결합)
            </span>
            <button
              type="button"
              onClick={() => setShowBulkPreview(false)}
              className="text-xs font-semibold text-slate-500 hover:text-slate-800"
            >
              접기
            </button>
          </div>
          <pre className="max-h-60 overflow-y-auto whitespace-pre-wrap rounded-xl bg-slate-50 p-3 font-sans text-xs leading-relaxed text-slate-800">
            {showRealNames
              ? bulkNotices.text
              : '익명 번호 표시 모드에서는 일괄 미리보기가 가려집니다. 상단의 [로컬 실명 표시]를 켜면 확인하실 수 있습니다.'}
          </pre>
        </div>
      )}

      {/* 위험 경보 피드 카드 목록 */}
      {filteredAlerts.length === 0 ? (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-8 text-center">
          <CheckCircle2 className="mx-auto h-9 w-9 text-emerald-600" aria-hidden="true" />
          <p className="mt-2 text-sm font-bold text-emerald-900">
            표시할 미조치 위험 경보가 없습니다.
          </p>
          <p className="mt-1 text-xs text-emerald-700">
            월말 나이스 출결 마감 점검표(.hwpx)를 출력해 보관하실 수 있습니다.
          </p>
        </div>
      ) : (
        <ul className="space-y-3">
          {filteredAlerts.map((alert) => {
            const isCritical = alert.severity === 'critical';
            const noticeText = formatParentNoticeForAlert(alert, roster, policy, noticeTone);
            const isExpanded = expandedNoticeId === alert.id;
            const sentAt = sentNoticesByAlertId[alert.id];

            return (
              <li
                key={alert.id}
                className={`rounded-2xl border p-4 transition ${
                  alert.resolved
                    ? 'border-slate-200 bg-slate-50/70 opacity-75'
                    : isCritical
                      ? 'border-rose-200 bg-white shadow-xs'
                      : 'border-amber-200 bg-white shadow-xs'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          alert.resolved
                            ? 'bg-emerald-100 text-emerald-800'
                            : isCritical
                              ? 'bg-rose-100 text-rose-800'
                              : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {alert.resolved ? (
                          <>
                            <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                            조치 완료
                          </>
                        ) : isCritical ? (
                          <>
                            <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                            긴급 점검
                          </>
                        ) : (
                          <>
                            <FileWarning className="h-3 w-3" aria-hidden="true" />
                            주의 확인
                          </>
                        )}
                      </span>
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-800">
                        {getStudentLabel(alert.anonId)}
                      </span>
                      <span className="text-xs font-medium text-slate-500">{alert.dateRange}</span>
                      {alert.source === 'ai_crosscheck' && (
                        <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-bold text-indigo-700">
                          AI 교차검산
                        </span>
                      )}
                      {sentAt && (
                        <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 ring-1 ring-emerald-200">
                          문자 복사됨 ({sentAt})
                        </span>
                      )}
                    </div>

                    <h3 className="mt-2 text-sm font-bold text-slate-900">{alert.title}</h3>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600">
                      {alert.description}
                    </p>
                    <p className="mt-1.5 text-[11px] font-semibold text-indigo-700">
                      필요 조치 · 증빙: {alert.requiredDocLabel}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleCopyNotice(alert)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-800 transition hover:bg-indigo-100"
                    >
                      {copiedId === alert.id ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                          복사 완료
                        </>
                      ) : (
                        <>
                          <ClipboardCopy className="h-3.5 w-3.5" aria-hidden="true" />
                          학부모 안내 문자 복사
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setExpandedNoticeId((prev) => (prev === alert.id ? null : alert.id))
                      }
                      className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                    >
                      <MessageSquareText className="h-3.5 w-3.5" aria-hidden="true" />
                      {isExpanded ? '문구 접기' : '문구 보기'}
                    </button>

                    <button
                      type="button"
                      onClick={() => onToggleAlertResolved(alert.id)}
                      className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                        alert.resolved
                          ? 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                          : 'bg-emerald-600 text-white hover:bg-emerald-700'
                      }`}
                    >
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      {alert.resolved ? '완료 취소' : '조치 완료'}
                    </button>
                  </div>
                </div>

                {isExpanded && (
                  <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <div className="mb-1.5 flex items-center justify-between text-[11px] font-semibold text-slate-500">
                      <span>하이클래스 · e알리미 · 문자 붙여넣기용 초안 (로컬 실명 결합)</span>
                      <button
                        type="button"
                        onClick={() => handleCopyNotice(alert)}
                        className="text-indigo-600 hover:underline"
                      >
                        다시 복사
                      </button>
                    </div>
                    <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-slate-800">
                      {noticeText}
                    </pre>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {/* 증빙서류 구비 확인 대장 (시맨틱 반응형 테이블 + 인라인 수정) */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 id={checklistCaptionId} className="text-sm font-bold text-slate-900">
            증빙서류 구비 확인 대장 ({evidenceChecklist.length}건)
          </h3>
          <span className="text-xs text-slate-500">
            월말 출결 점검표(.hwpx) 및 CSV에 동일하게 반영됩니다.
          </span>
        </div>

        <div
          tabIndex={0}
          role="region"
          aria-labelledby={checklistCaptionId}
          className="ag-table-wrapper rounded-xl border border-slate-200"
        >
          <table className="text-left text-xs">
            <caption className="sr-only">월간 출결 증빙서류 구비 확인 대장</caption>
            <thead className="bg-slate-100 text-[11px] font-bold text-slate-700">
              <tr>
                <th scope="col" className="border-b border-slate-200 px-3 py-2.5">
                  학생
                </th>
                <th scope="col" className="border-b border-slate-200 px-3 py-2.5">
                  일자
                </th>
                <th scope="col" className="border-b border-slate-200 px-3 py-2.5">
                  출결 유형
                </th>
                <th scope="col" className="border-b border-slate-200 px-3 py-2.5">
                  실일수
                </th>
                <th scope="col" className="border-b border-slate-200 px-3 py-2.5">
                  필수 증빙서류
                </th>
                <th scope="col" className="border-b border-slate-200 px-3 py-2.5">
                  구비 상태
                </th>
                <th scope="col" className="border-b border-slate-200 px-3 py-2.5">
                  비고
                </th>
                <th scope="col" className="border-b border-slate-200 px-3 py-2.5 text-right">
                  편집
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {evidenceChecklist.map((row) => (
                <tr key={row.id} className="hover:bg-slate-50/80">
                  <th
                    scope="row"
                    className="whitespace-nowrap bg-white px-3 py-2.5 font-semibold text-slate-900"
                  >
                    {getStudentLabel(row.anonId)}
                  </th>
                  <td className="whitespace-nowrap px-3 py-2.5 text-slate-600">{row.dateRange}</td>
                  <td className="whitespace-nowrap px-3 py-2.5 font-medium text-slate-800">
                    {row.categoryLabel}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-slate-700">
                    {row.schoolDays}일
                  </td>
                  <td className="px-3 py-2.5 text-slate-700">{row.requiredDoc}</td>
                  <td className="whitespace-nowrap px-3 py-2.5">
                    <span
                      className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-bold ${
                        row.status === 'complete'
                          ? 'bg-emerald-100 text-emerald-800'
                          : row.status === 'mismatch'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-rose-100 text-rose-800'
                      }`}
                    >
                      {row.status === 'complete'
                        ? '구비 완료'
                        : row.status === 'mismatch'
                          ? '일자 불일치'
                          : '미제출'}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-slate-600">{row.remarks}</td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-right">
                    {row.eventId && (
                      <button
                        type="button"
                        onClick={() => onEditChecklistEvent(row.eventId!)}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-100"
                      >
                        <Pencil className="h-3 w-3" aria-hidden="true" />
                        수정
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
