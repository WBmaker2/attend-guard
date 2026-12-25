import { useMemo, useState } from 'react';
import { Calculator, Check, ClipboardCopy, Compass } from 'lucide-react';
import {
  addUtcDays,
  getHolidayLabel,
  getSchoolDaysInRange,
  isValidIsoDate,
  isWeekend,
} from '../constants/koreanHolidays';
import type {
  LocalClassRoster,
  SchoolAttendPolicy,
  StudentFieldTripSummary,
} from '../types/attendance';
import { resolveStudentDisplayName } from '../services/privacy/classRosterAnonymizer';

interface FieldTripSimulatorCardProps {
  roster: LocalClassRoster;
  summaries: StudentFieldTripSummary[];
  policy: SchoolAttendPolicy;
  showRealNames: boolean;
  onShowToast: (message: string, tone?: 'success' | 'info' | 'error') => void;
}

export interface FieldTripSimulationResult {
  requestedSchoolDays: number;
  effectiveDeductDays: number;
  excludedHolidays: Array<{ date: string; label: string }>;
  currentUsedDays: number;
  projectedUsedDays: number;
  projectedRemainingDays: number;
  verdict: 'approved' | 'caution' | 'exceeded';
  replyMessage: string;
}

export function simulateFieldTripRequest(opts: {
  studentDisplayName: string;
  currentUsedDays: number;
  annualLimit: number;
  startDate: string;
  endDate: string;
  isHalfDay: boolean;
  discretionaryHolidays: string[];
  schoolName: string;
  gradeClass: string;
  teacherName: string;
}): FieldTripSimulationResult {
  const effectiveEnd = opts.endDate >= opts.startDate ? opts.endDate : opts.startDate;
  const schoolDays = getSchoolDaysInRange(opts.startDate, effectiveEnd, opts.discretionaryHolidays);

  const excludedHolidays: Array<{ date: string; label: string }> = [];
  if (isValidIsoDate(opts.startDate) && isValidIsoDate(effectiveEnd)) {
    let cursor = opts.startDate;
    let guard = 0;
    while (cursor <= effectiveEnd && guard < 90) {
      if (!isWeekend(cursor)) {
        const label = getHolidayLabel(cursor, opts.discretionaryHolidays);
        if (label) excludedHolidays.push({ date: cursor, label });
      }
      cursor = addUtcDays(cursor, 1);
      guard += 1;
    }
  }

  const isRange = effectiveEnd > opts.startDate;
  const rawDeduct = isRange
    ? schoolDays.length * (opts.isHalfDay ? 0.5 : 1)
    : schoolDays.length > 0
      ? opts.isHalfDay
        ? 0.5
        : 1
      : 0;
  const effectiveDeductDays = Math.round(rawDeduct * 10) / 10;
  const projectedUsedDays = Math.round((opts.currentUsedDays + effectiveDeductDays) * 10) / 10;
  const projectedRemainingDays = Math.round((opts.annualLimit - projectedUsedDays) * 10) / 10;

  const verdict: FieldTripSimulationResult['verdict'] =
    projectedRemainingDays < 0
      ? 'exceeded'
      : projectedRemainingDays <= 3
        ? 'caution'
        : 'approved';

  const periodText =
    opts.startDate === effectiveEnd ? opts.startDate : `${opts.startDate} ~ ${effectiveEnd}`;
  const holidayNote =
    excludedHolidays.length > 0
      ? `(${excludedHolidays.map((h) => `${h.date.slice(5)} ${h.label}`).join(', ')} 및 주말 제외) `
      : '(주말 제외) ';

  const sender = `${opts.schoolName} ${opts.gradeClass} 담임교사 ${opts.teacherName || ''}`.trim();

  const replyMessage =
    verdict === 'exceeded'
      ? `안녕하세요, ${sender}입니다.\n문의하신 ${opts.studentDisplayName} 학생의 교외체험학습(${periodText})은 ${holidayNote}실제 차감 ${effectiveDeductDays}일로 계산됩니다.\n현재 누적 사용(${opts.currentUsedDays}일)에 합산하면 연간 허용 한도(${opts.annualLimit}일)를 ${Math.abs(projectedRemainingDays)}일 초과하게 되어, 최대 ${Math.max(0, Math.round((opts.annualLimit - opts.currentUsedDays) * 10) / 10)}일 범위 내에서만 출석인정이 가능합니다. 일정 조정 시 참고 부탁드립니다.`
      : `안녕하세요, ${sender}입니다.\n문의하신 ${opts.studentDisplayName} 학생의 교외체험학습(${periodText})은 ${holidayNote}실제 차감 ${effectiveDeductDays}일로 승인 가능합니다.\n승인 후 올해 남은 교외체험학습 잔여 일수는 ${projectedRemainingDays}일입니다. 시작 전 신청서와 종료 후 ${7}일 이내 결과보고서 제출을 부탁드립니다.`;

  return {
    requestedSchoolDays: schoolDays.length,
    effectiveDeductDays,
    excludedHolidays,
    currentUsedDays: opts.currentUsedDays,
    projectedUsedDays,
    projectedRemainingDays,
    verdict,
    replyMessage,
  };
}

export function FieldTripSimulatorCard({
  roster,
  summaries,
  policy,
  showRealNames,
  onShowToast,
}: FieldTripSimulatorCardProps) {
  const [selectedAnonId, setSelectedAnonId] = useState(roster.orderedAnonIds[0] ?? '학생 01');
  const [startDate, setStartDate] = useState(`${policy.targetYearMonth}-22`);
  const [endDate, setEndDate] = useState(`${policy.targetYearMonth}-26`);
  const [isHalfDay, setIsHalfDay] = useState(false);
  const [copied, setCopied] = useState(false);

  const usedByAnon = useMemo(() => {
    const m = new Map<string, number>();
    for (const s of summaries) m.set(s.anonId, s.totalUsedDays);
    return m;
  }, [summaries]);

  const effectiveAnonId = roster.byAnonId[selectedAnonId]
    ? selectedAnonId
    : roster.orderedAnonIds[0] ?? '학생 01';

  const sim = useMemo(
    () =>
      simulateFieldTripRequest({
        studentDisplayName: resolveStudentDisplayName(effectiveAnonId, roster, false),
        currentUsedDays: usedByAnon.get(effectiveAnonId) ?? 0,
        annualLimit: policy.annualFieldTripLimit,
        startDate,
        endDate,
        isHalfDay,
        discretionaryHolidays: policy.discretionaryHolidays,
        schoolName: policy.schoolName,
        gradeClass: policy.gradeClass,
        teacherName: policy.teacherName,
      }),
    [effectiveAnonId, roster, usedByAnon, policy, startDate, endDate, isHalfDay],
  );

  const handleCopyReply = async () => {
    try {
      await navigator.clipboard.writeText(sim.replyMessage);
      setCopied(true);
      onShowToast('학부모 교외체험학습 사전 문의 회신 문구를 클립보드에 복사했습니다.', 'success');
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      onShowToast('회신 문구를 복사할 수 없어 화면에서 확인해 주세요.', 'info');
    }
  };

  const verdictStyle =
    sim.verdict === 'exceeded'
      ? 'border-rose-300 bg-rose-50 text-rose-900'
      : sim.verdict === 'caution'
        ? 'border-amber-300 bg-amber-50 text-amber-900'
        : 'border-emerald-300 bg-emerald-50 text-emerald-900';

  const verdictLabel =
    sim.verdict === 'exceeded'
      ? `승인 불가 (${Math.abs(sim.projectedRemainingDays)}일 초과)`
      : sim.verdict === 'caution'
        ? `승인 가능 · 잔여 임박 (${sim.projectedRemainingDays}일 남음)`
        : `승인 가능 (승인 후 ${sim.projectedRemainingDays}일 남음)`;

  return (
    <section
      aria-label="교외체험학습 사전 승인 시뮬레이터"
      className="rounded-2xl border border-indigo-200 bg-gradient-to-br from-indigo-50/70 via-white to-white p-4 shadow-xs"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white">
            <Compass className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              교외체험학습 사전 승인 시뮬레이터 (“이 일정 승인해도 될까?”)
            </h3>
            <p className="text-[11px] text-slate-500">
              학부모 문의 기간을 넣으면 주말·법정공휴일·재량휴업일을 자동 제외한 실차감 일수와 회신 문구를 즉시 계산합니다.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleCopyReply}
          className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-indigo-700"
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              회신 문구 복사됨
            </>
          ) : (
            <>
              <ClipboardCopy className="h-3.5 w-3.5" aria-hidden="true" />
              학부모 회신 문구 복사
            </>
          )}
        </button>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <label className="block text-xs">
          <span className="font-semibold text-slate-600">문의 학생</span>
          <select
            value={effectiveAnonId}
            onChange={(e) => setSelectedAnonId(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium"
          >
            {roster.orderedAnonIds.map((anonId) => (
              <option key={anonId} value={anonId}>
                {showRealNames ? resolveStudentDisplayName(anonId, roster, true) : anonId} (기사용{' '}
                {usedByAnon.get(anonId) ?? 0}일)
              </option>
            ))}
          </select>
        </label>

        <label className="block text-xs">
          <span className="font-semibold text-slate-600">시작일</span>
          <input
            type="date"
            value={startDate}
            onChange={(e) => {
              setStartDate(e.target.value);
              if (endDate < e.target.value) setEndDate(e.target.value);
            }}
            className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
          />
        </label>

        <label className="block text-xs">
          <span className="font-semibold text-slate-600">종료일</span>
          <input
            type="date"
            value={endDate}
            min={startDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
          />
        </label>

        <label className="flex flex-col justify-end pb-1 text-xs">
          <span className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-semibold text-slate-700">
            <input
              type="checkbox"
              checked={isHalfDay}
              onChange={(e) => setIsHalfDay(e.target.checked)}
            />
            반일 체험(0.5일)
          </span>
        </label>

        <div className={`flex flex-col justify-center rounded-xl border px-3 py-2 ${verdictStyle}`}>
          <span className="inline-flex items-center gap-1 text-[11px] font-bold">
            <Calculator className="h-3.5 w-3.5" aria-hidden="true" />
            실차감 {sim.effectiveDeductDays}일
          </span>
          <span className="mt-0.5 text-xs font-extrabold">{verdictLabel}</span>
          {sim.excludedHolidays.length > 0 && (
            <span className="mt-0.5 text-[10px] opacity-85">
              제외: {sim.excludedHolidays.map((h) => `${h.date.slice(5)} ${h.label}`).join(', ')}
            </span>
          )}
        </div>
      </div>
    </section>
  );
}
