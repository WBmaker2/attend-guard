import { AlertOctagon, CheckCircle2, Clock3, FileCheck2, FileX2 } from 'lucide-react';
import type {
  LocalClassRoster,
  SchoolAttendPolicy,
  StudentFieldTripSummary,
} from '../../types/attendance';
import { resolveStudentDisplayName } from '../../services/privacy/classRosterAnonymizer';
import { FieldTripSimulatorCard } from '../FieldTripSimulatorCard';

interface FieldTripQuotaTabProps {
  summaries: StudentFieldTripSummary[];
  roster: LocalClassRoster;
  policy: SchoolAttendPolicy;
  showRealNames: boolean;
  onToggleFieldTripDoc: (
    eventId: string,
    field: 'hasApplicationDoc' | 'hasReportDoc',
    value: boolean,
  ) => void;
  onShowToast: (message: string, tone?: 'success' | 'info' | 'error') => void;
}

export function FieldTripQuotaTab({
  summaries,
  roster,
  policy,
  showRealNames,
  onToggleFieldTripDoc,
  onShowToast,
}: FieldTripQuotaTabProps) {
  const exceededCount = summaries.filter((s) => s.status === 'exceeded').length;
  const warningCount = summaries.filter((s) => s.status === 'warning').length;
  const okCount = summaries.filter((s) => s.status === 'ok').length;

  const getStudentLabel = (anonId: string) =>
    showRealNames ? resolveStudentDisplayName(anonId, roster, true) : anonId;

  return (
    <div className="space-y-5">
      <FieldTripSimulatorCard
        roster={roster}
        summaries={summaries}
        policy={policy}
        showRealNames={showRealNames}
        onShowToast={onShowToast}
      />
      {/* 요약 카드 3개 */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-rose-200 bg-rose-50/70 p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-rose-800">연간 한도 초과 (치명)</span>
            <AlertOctagon className="h-4 w-4 text-rose-600" aria-hidden="true" />
          </div>
          <p className="mt-1.5 text-2xl font-extrabold text-rose-900">{exceededCount}명</p>
          <p className="mt-0.5 text-[11px] text-rose-700">
            연간 {policy.annualFieldTripLimit}일 초과분 출결 정정 검토 필요
          </p>
        </div>

        <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-amber-800">잔여 3일 이하 임박 (주의)</span>
            <Clock3 className="h-4 w-4 text-amber-600" aria-hidden="true" />
          </div>
          <p className="mt-1.5 text-2xl font-extrabold text-amber-900">{warningCount}명</p>
          <p className="mt-0.5 text-[11px] text-amber-700">
            추가 신청 전 학부모 잔여일수 사전 안내 권장
          </p>
        </div>

        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-emerald-800">정상 범위</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden="true" />
          </div>
          <p className="mt-1.5 text-2xl font-extrabold text-emerald-900">{okCount}명</p>
          <p className="mt-0.5 text-[11px] text-emerald-700">
            주말·법정공휴일·학교 재량휴업일 자동 제외 계산 적용
          </p>
        </div>
      </div>

      {/* 학생별 잔여일수 보드 */}
      {summaries.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          이번 달 또는 누적 교외체험학습 기록이 있는 학생이 없습니다.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {summaries.map((item) => {
            const ratio = Math.min(100, Math.round((item.totalUsedDays / item.limitDays) * 100));
            const barColor =
              item.status === 'exceeded'
                ? 'bg-rose-600'
                : item.status === 'warning'
                  ? 'bg-amber-500'
                  : 'bg-emerald-500';
            const badgeStyle =
              item.status === 'exceeded'
                ? 'bg-rose-100 text-rose-800'
                : item.status === 'warning'
                  ? 'bg-amber-100 text-amber-800'
                  : 'bg-emerald-100 text-emerald-800';

            return (
              <article
                key={item.anonId}
                className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <h3 className="text-sm font-bold text-slate-900">
                        {getStudentLabel(item.anonId)}
                      </h3>
                      {item.priorDaysSource === 'annual_db' && (
                        <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-bold text-indigo-700">
                          연간 DB 자동 이월
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      기사용 {item.priorDays}일 + 당월 {item.currentMonthDays}일 = 누적{' '}
                      <strong className="text-slate-800">{item.totalUsedDays}일</strong> /{' '}
                      {item.limitDays}일
                    </p>
                  </div>

                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${badgeStyle}`}>
                    {item.remainingDays < 0
                      ? `${Math.abs(item.remainingDays)}일 초과`
                      : `잔여 ${item.remainingDays}일`}
                  </span>
                </div>

                {/* 잔여 게이지 바 */}
                <div className="mt-3">
                  <div
                    role="progressbar"
                    aria-valuenow={item.totalUsedDays}
                    aria-valuemin={0}
                    aria-valuemax={item.limitDays}
                    aria-label={`${getStudentLabel(item.anonId)} 교외체험학습 사용률`}
                    className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100"
                  >
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                      style={{ width: `${ratio}%` }}
                    />
                  </div>
                </div>

                {/* 당월 체험학습 신청서·결과보고서 2종 세트 & 7일 기한 체크 */}
                {item.tripEvents.length > 0 && (
                  <div className="mt-3.5 space-y-2 border-t border-slate-100 pt-3">
                    {item.tripEvents.map((ev) => (
                      <div
                        key={ev.eventId}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-xs"
                      >
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-slate-800">
                            {ev.startDate === ev.endDate
                              ? ev.startDate
                              : `${ev.startDate} ~ ${ev.endDate}`}
                          </span>
                          <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[11px] font-bold text-indigo-700">
                            실차감 {ev.schoolDaysCount}일{ev.unitDays === 0.5 ? ' (반일)' : ''}
                          </span>
                          {ev.reportOverdueDays > 0 && (
                            <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-800">
                              보고서 기한 초과
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              onToggleFieldTripDoc(
                                ev.eventId,
                                'hasApplicationDoc',
                                !ev.hasApplyDoc,
                              )
                            }
                            className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold transition ${
                              ev.hasApplyDoc
                                ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                                : 'bg-rose-100 text-rose-800 hover:bg-rose-200'
                            }`}
                          >
                            {ev.hasApplyDoc ? (
                              <FileCheck2 className="h-3 w-3" aria-hidden="true" />
                            ) : (
                              <FileX2 className="h-3 w-3" aria-hidden="true" />
                            )}
                            신청서 {ev.hasApplyDoc ? '완료' : '누락'}
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              onToggleFieldTripDoc(ev.eventId, 'hasReportDoc', !ev.hasReportDoc)
                            }
                            className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold transition ${
                              ev.hasReportDoc
                                ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                                : 'bg-rose-100 text-rose-800 hover:bg-rose-200'
                            }`}
                          >
                            {ev.hasReportDoc ? (
                              <FileCheck2 className="h-3 w-3" aria-hidden="true" />
                            ) : (
                              <FileX2 className="h-3 w-3" aria-hidden="true" />
                            )}
                            결과보고서 {ev.hasReportDoc ? '완료' : '누락'}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
