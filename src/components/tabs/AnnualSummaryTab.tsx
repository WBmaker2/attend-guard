import { useId } from 'react';
import { BarChart3, CalendarRange, ShieldAlert } from 'lucide-react';
import type { AnnualLedgerSummary, SchoolAttendPolicy } from '../../types/attendance';

interface AnnualSummaryTabProps {
  ledger: AnnualLedgerSummary;
  policy: SchoolAttendPolicy;
  showRealNames: boolean;
}

export function AnnualSummaryTab({ ledger, policy, showRealNames }: AnnualSummaryTabProps) {
  const tableCaptionId = useId();
  const cautionStudents = ledger.students.filter((s) => s.status !== 'ok').length;
  const maxMonthTotal = Math.max(
    1,
    ...ledger.monthlyTrend.map(
      (m) => m.fieldTripDays + m.sickAbsenceDays + m.unexcusedAbsenceDays + m.recognizedAbsenceDays,
    ),
  );

  return (
    <div className="space-y-5">
      {/* 연간 요약 헤더 */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-indigo-200 bg-indigo-50/70 p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-indigo-800">
            <span>집계 학년도 (3월~익년 2월)</span>
            <CalendarRange className="h-4 w-4 text-indigo-600" aria-hidden="true" />
          </div>
          <p className="mt-1.5 text-xl font-extrabold text-indigo-950">
            {ledger.schoolYear}학년도 ({ledger.includedMonths.length}개월 누적)
          </p>
          <p className="mt-0.5 text-[11px] text-indigo-700">
            포함 월: {ledger.includedMonths.join(', ')}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
            <span>연간 체험학습 한도 주의·초과</span>
            <ShieldAlert className="h-4 w-4 text-rose-500" aria-hidden="true" />
          </div>
          <p className="mt-1.5 text-xl font-extrabold text-slate-900">{cautionStudents}명</p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            이전 저장 월의 체험학습 일수가 다음 달 잔여일수에 자동 이월됩니다.
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
            <span>월별 출결 변동 추이</span>
            <BarChart3 className="h-4 w-4 text-indigo-600" aria-hidden="true" />
          </div>
          <div className="mt-2 space-y-1.5">
            {ledger.monthlyTrend.map((m) => {
              const sum =
                m.fieldTripDays +
                m.sickAbsenceDays +
                m.unexcusedAbsenceDays +
                m.recognizedAbsenceDays;
              const widthPct = Math.max(6, Math.round((sum / maxMonthTotal) * 100));
              return (
                <div key={m.yearMonth} className="flex items-center gap-2 text-[11px]">
                  <span className="w-14 font-semibold text-slate-600">{m.yearMonth}</span>
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-indigo-600"
                      style={{ width: `${widthPct}%` }}
                    />
                  </div>
                  <span className="w-16 text-right font-bold text-slate-700">
                    체험 {m.fieldTripDays}일
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* 학생별 연간 누적 원장 테이블 */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 id={tableCaptionId} className="text-sm font-bold text-slate-900">
            {ledger.schoolYear}학년도 학생별 연간 출결 · 교외체험학습 누적 원장 ({ledger.students.length}명)
          </h3>
          <span className="text-xs text-slate-500">
            연간 교외체험학습 한도 {policy.annualFieldTripLimit}일 기준
          </span>
        </div>

        <div
          tabIndex={0}
          role="region"
          aria-labelledby={tableCaptionId}
          className="ag-table-wrapper rounded-xl border border-slate-200"
        >
          <table className="text-left text-xs">
            <caption className="sr-only">학생별 연간 출결 및 교외체험학습 누적 원장</caption>
            <thead className="bg-slate-100 text-[11px] font-bold text-slate-700">
              <tr>
                <th scope="col" className="border-b border-slate-200 px-3 py-2.5">
                  학생
                </th>
                <th scope="col" className="border-b border-slate-200 px-3 py-2.5">
                  체험학습 누적
                </th>
                <th scope="col" className="border-b border-slate-200 px-3 py-2.5">
                  잔여 일수
                </th>
                <th scope="col" className="border-b border-slate-200 px-3 py-2.5">
                  질병결석
                </th>
                <th scope="col" className="border-b border-slate-200 px-3 py-2.5">
                  출석인정결석
                </th>
                <th scope="col" className="border-b border-slate-200 px-3 py-2.5">
                  미인정결석
                </th>
                <th scope="col" className="border-b border-slate-200 px-3 py-2.5">
                  미인정 지각·조퇴
                </th>
                <th scope="col" className="border-b border-slate-200 px-3 py-2.5">
                  한도 상태
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {ledger.students.map((row) => (
                <tr key={row.studentKey} className="hover:bg-slate-50/80">
                  <th
                    scope="row"
                    className="whitespace-nowrap bg-white px-3 py-2.5 font-semibold text-slate-900"
                  >
                    {showRealNames ? `${row.studentNumber}번 ${row.studentName}` : row.anonId}
                  </th>
                  <td className="whitespace-nowrap px-3 py-2.5 font-bold text-indigo-700">
                    {row.totalFieldTripDays}일
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5 font-semibold text-slate-700">
                    {row.remainingFieldTripDays < 0
                      ? `${Math.abs(row.remainingFieldTripDays)}일 초과`
                      : `${row.remainingFieldTripDays}일`}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-slate-700">
                    {row.totalSickAbsenceDays}일
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-slate-700">
                    {row.totalRecognizedAbsenceDays}일
                  </td>
                  <td
                    className={`whitespace-nowrap px-3 py-2.5 font-semibold ${
                      row.totalUnexcusedAbsenceDays > 0 ? 'text-rose-700' : 'text-slate-500'
                    }`}
                  >
                    {row.totalUnexcusedAbsenceDays}일
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-slate-700">
                    {row.totalUnexcusedTardyLeave}회
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5">
                    <span
                      className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-bold ${
                        row.status === 'exceeded'
                          ? 'bg-rose-100 text-rose-800'
                          : row.status === 'warning'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      {row.status === 'exceeded'
                        ? '한도 초과'
                        : row.status === 'warning'
                          ? '잔여 임박'
                          : '정상'}
                    </span>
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
