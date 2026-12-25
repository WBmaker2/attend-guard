import { useId, useMemo, useState } from 'react';
import {
  Award,
  BarChart3,
  CalendarRange,
  Check,
  ClipboardCopy,
  ShieldAlert,
} from 'lucide-react';
import type { AnnualLedgerSummary, SchoolAttendPolicy } from '../../types/attendance';
import { generateNeisAttendanceRemarks } from '../../services/rules/attendanceRemarksGenerator';

interface AnnualSummaryTabProps {
  ledger: AnnualLedgerSummary;
  policy: SchoolAttendPolicy;
  showRealNames: boolean;
  onShowToast: (message: string, tone?: 'success' | 'info' | 'error') => void;
}

export function AnnualSummaryTab({
  ledger,
  policy,
  showRealNames,
  onShowToast,
}: AnnualSummaryTabProps) {
  const tableCaptionId = useId();
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const cautionStudents = ledger.students.filter((s) => s.status !== 'ok').length;
  const perfectCount = ledger.students.filter((s) => s.isPerfectAttendance).length;

  const remarks = useMemo(
    () => generateNeisAttendanceRemarks(ledger, policy),
    [ledger, policy],
  );
  const remarkMap = useMemo(() => {
    const map = new Map<string, (typeof remarks)[number]>();
    for (const r of remarks) map.set(r.studentKey, r);
    return map;
  }, [remarks]);

  const maxMonthTotal = Math.max(
    1,
    ...ledger.monthlyTrend.map(
      (m) => m.fieldTripDays + m.sickAbsenceDays + m.unexcusedAbsenceDays + m.recognizedAbsenceDays,
    ),
  );

  const handleCopySingleRemark = async (studentKey: string, text: string) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(studentKey);
      onShowToast('나이스 출결특기사항 초안을 복사했습니다.', 'success');
      window.setTimeout(() => setCopiedKey((curr) => (curr === studentKey ? null : curr)), 1800);
    } catch {
      onShowToast('클립보드 복사에 실패했습니다.', 'error');
    }
  };

  const handleCopyAllRemarks = async () => {
    const lines = remarks
      .filter((r) => r.draftRemark.trim().length > 0)
      .map((r) => {
        const label = showRealNames ? `${r.studentNumber}번 ${r.studentName}` : r.anonId;
        return `${label}\t${r.draftRemark}`;
      });
    if (lines.length === 0) {
      onShowToast('복사할 특기사항 항목이 없습니다.', 'info');
      return;
    }
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      onShowToast(`총 ${lines.length}명의 나이스 출결특기사항 초안을 복사했습니다.`, 'success');
    } catch {
      onShowToast('클립보드 복사에 실패했습니다.', 'error');
    }
  };

  return (
    <div className="space-y-5">
      {/* 연간 요약 헤더 */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-indigo-200 bg-indigo-50/70 p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-indigo-800">
            <span>집계 학년도 (3월~익년 2월)</span>
            <CalendarRange className="h-4 w-4 text-indigo-600" aria-hidden="true" />
          </div>
          <p className="mt-1.5 text-xl font-extrabold text-indigo-950">
            {ledger.schoolYear}학년도 ({ledger.includedMonths.length}개월)
          </p>
          <p className="mt-0.5 text-[11px] text-indigo-700">
            포함 월: {ledger.includedMonths.join(', ')}
          </p>
        </div>

        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-emerald-800">
            <span>개근 예정 학생</span>
            <Award className="h-4 w-4 text-emerald-600" aria-hidden="true" />
          </div>
          <p className="mt-1.5 text-xl font-extrabold text-emerald-950">{perfectCount}명</p>
          <p className="mt-0.5 text-[11px] text-emerald-700">
            출석인정(체험학습 포함)은 개근 유지
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
            <span>연간 체험학습 한도 주의·초과</span>
            <ShieldAlert className="h-4 w-4 text-rose-500" aria-hidden="true" />
          </div>
          <p className="mt-1.5 text-xl font-extrabold text-slate-900">{cautionStudents}명</p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            이전 저장 월 일수 자동 이월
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

      {/* 학생별 연간 누적 원장 + 나이스 생활기록부 출결상황 특기사항 초안 */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 id={tableCaptionId} className="text-sm font-bold text-slate-900">
              {ledger.schoolYear}학년도 학생별 연간 출결 원장 &amp; 나이스 출결특기사항 초안 ({ledger.students.length}명)
            </h3>
            <p className="text-xs text-slate-500">
              초등 학교생활기록부 기재요령(상세 병명·병원명 미기재 원칙) 준수 자동 초안
            </p>
          </div>
          <button
            type="button"
            onClick={handleCopyAllRemarks}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-indigo-700"
          >
            <ClipboardCopy className="h-3.5 w-3.5" aria-hidden="true" />
            나이스 특기사항 전체 복사
          </button>
        </div>

        <div
          tabIndex={0}
          role="region"
          aria-labelledby={tableCaptionId}
          className="ag-table-wrapper rounded-xl border border-slate-200"
        >
          <table className="text-left text-xs">
            <caption className="sr-only">학생별 연간 출결 및 나이스 출결특기사항 초안</caption>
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
                  출석인정
                </th>
                <th scope="col" className="border-b border-slate-200 px-3 py-2.5">
                  미인정결석
                </th>
                <th scope="col" className="border-b border-slate-200 px-3 py-2.5">
                  한도 상태
                </th>
                <th scope="col" className="border-b border-slate-200 px-3 py-2.5">
                  나이스 출결특기사항 초안
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {ledger.students.map((row) => {
                const remark = remarkMap.get(row.studentKey);
                return (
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
                    <td className="px-3 py-2.5">
                      {remark?.draftRemark ? (
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`text-xs ${
                              remark.isPerfectAttendance
                                ? 'rounded-full bg-emerald-100 px-2 py-0.5 font-bold text-emerald-800'
                                : 'text-slate-700'
                            }`}
                          >
                            {remark.draftRemark}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              handleCopySingleRemark(row.studentKey, remark.draftRemark)
                            }
                            className="inline-flex flex-none items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-100"
                          >
                            {copiedKey === row.studentKey ? (
                              <Check className="h-3 w-3 text-emerald-600" aria-hidden="true" />
                            ) : (
                              <ClipboardCopy className="h-3 w-3" aria-hidden="true" />
                            )}
                            복사
                          </button>
                        </div>
                      ) : (
                        <span className="text-[11px] text-slate-400">특기사항 없음</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
