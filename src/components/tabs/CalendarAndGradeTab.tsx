import { useMemo, useRef, useState } from 'react';
import {
  Activity,
  Building2,
  CalendarDays,
  Download,
  FileText,
  Layers,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  getHolidayLabel,
  getSchoolDaysInRange,
  isWeekend,
  parseUtcDate,
} from '../../constants/koreanHolidays';
import {
  ATTENDANCE_CATEGORY_LABELS,
  type AnonymizedAttendanceEvent,
  type AttendanceAuditResult,
  type GradeClassZeroPiiSummary,
  type LocalClassRoster,
  type SchoolAttendPolicy,
} from '../../types/attendance';
import { resolveStudentDisplayName } from '../../services/privacy/classRosterAnonymizer';
import {
  buildZeroPiiGradeSummary,
  downloadGradeRollupHwpx,
  downloadZeroPiiGradeSummary,
  parseGradeSummaryJson,
} from '../../services/export/gradeSummaryExporter';

interface CalendarAndGradeTabProps {
  policy: SchoolAttendPolicy;
  events: AnonymizedAttendanceEvent[];
  roster: LocalClassRoster;
  audit: AttendanceAuditResult;
  showRealNames: boolean;
  onShowToast: (message: string, tone?: 'success' | 'info' | 'error') => void;
}

interface DayCellEvent {
  anonId: string;
  category: AnonymizedAttendanceEvent['category'];
}

export function CalendarAndGradeTab({
  policy,
  events,
  roster,
  audit,
  showRealNames,
  onShowToast,
}: CalendarAndGradeTabProps) {
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [gradeSummaries, setGradeSummaries] = useState<GradeClassZeroPiiSummary[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [year, month] = policy.targetYearMonth.split('-').map(Number);
  const daysInMonth = new Date(Date.UTC(year || 2026, month || 5, 0)).getUTCDate();
  const firstDow = parseUtcDate(`${policy.targetYearMonth}-01`).getUTCDay();

  // 일자별 출결 변동 매핑
  const dayEventsMap = useMemo(() => {
    const map = new Map<string, DayCellEvent[]>();
    for (const ev of events) {
      const end = ev.endDate && ev.endDate >= ev.date ? ev.endDate : ev.date;
      const expanded = getSchoolDaysInRange(ev.date, end, policy.discretionaryHolidays);
      const datesToMark = expanded.length > 0 ? expanded : [ev.date];
      for (const d of datesToMark) {
        if (!d.startsWith(policy.targetYearMonth)) continue;
        const list = map.get(d) ?? [];
        list.push({ anonId: ev.anonId, category: ev.category });
        map.set(d, list);
      }
    }
    return map;
  }, [events, policy.targetYearMonth, policy.discretionaryHolidays]);

  // 교실 감염병·질병 유행 징후 감지 (동일 일자에 질병+출석인정결석이 학급 12% 이상 또는 3명 이상)
  const peakSickInfo = useMemo(() => {
    let peakDate = '';
    let peakCount = 0;
    const totalStudents = Math.max(1, roster.orderedAnonIds.length);
    for (const [date, list] of dayEventsMap.entries()) {
      const sickOrRec = new Set(
        list
          .filter((e) => e.category === 'SICK_ABSENCE' || e.category === 'RECOGNIZED_ABSENCE')
          .map((e) => e.anonId),
      ).size;
      if (sickOrRec > peakCount) {
        peakCount = sickOrRec;
        peakDate = date;
      }
    }
    const isOutbreakCaution = peakCount >= 3 || peakCount / totalStudents >= 0.15;
    return { peakDate, peakCount, isOutbreakCaution };
  }, [dayEventsMap, roster.orderedAnonIds.length]);

  const calendarCells = useMemo(() => {
    const cells: Array<{ date: string | null; dayNum: number | null }> = [];
    for (let i = 0; i < firstDow; i += 1) {
      cells.push({ date: null, dayNum: null });
    }
    for (let d = 1; d <= daysInMonth; d += 1) {
      const iso = `${policy.targetYearMonth}-${String(d).padStart(2, '0')}`;
      cells.push({ date: iso, dayNum: d });
    }
    return cells;
  }, [firstDow, daysInMonth, policy.targetYearMonth]);

  const currentClassSummary = useMemo(
    () => buildZeroPiiGradeSummary(policy, audit, roster),
    [policy, audit, roster],
  );

  // 현재 반 + 업로드된 다른 반 통합 목록
  const mergedGradeList = useMemo(() => {
    const map = new Map<string, GradeClassZeroPiiSummary>();
    map.set(currentClassSummary.gradeClass, currentClassSummary);
    for (const item of gradeSummaries) {
      map.set(item.gradeClass, item);
    }
    return Array.from(map.values()).sort((a, b) => a.gradeClass.localeCompare(b.gradeClass, 'ko'));
  }, [currentClassSummary, gradeSummaries]);

  const handleUploadGradeJson = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const imported: GradeClassZeroPiiSummary[] = [];
    let failed = 0;
    for (const file of Array.from(files)) {
      try {
        const text = await file.text();
        imported.push(parseGradeSummaryJson(text));
      } catch {
        failed += 1;
      }
    }
    if (imported.length > 0) {
      setGradeSummaries((prev) => {
        const next = new Map(prev.map((s) => [s.gradeClass, s]));
        for (const item of imported) next.set(item.gradeClass, item);
        return Array.from(next.values());
      });
      onShowToast(`Zero-PII 학급 마감 요약 ${imported.length}개 반을 취합했습니다.`, 'success');
    }
    if (failed > 0) {
      onShowToast(`${failed}개 파일은 형식이 맞지 않아 건너뛰었습니다.`, 'error');
    }
  };

  const handleLoadSampleGrade = () => {
    const gradePrefix = policy.gradeClass.split(' ')[0] || '5학년';
    const samples: GradeClassZeroPiiSummary[] = [
      {
        ...currentClassSummary,
        gradeClass: `${gradePrefix} 1반`,
        readinessPercent: 100,
        fieldTripCautionCount: 1,
        missingEvidenceCount: 0,
        unexcusedAlertCount: 0,
        sickAbsenceDays: 4,
        recognizedAbsenceDays: 2,
        fieldTripDays: 11,
        unexcusedAbsenceDays: 0,
      },
      {
        ...currentClassSummary,
        gradeClass: `${gradePrefix} 3반`,
        readinessPercent: 91,
        fieldTripCautionCount: 2,
        missingEvidenceCount: 2,
        unexcusedAlertCount: 0,
        sickAbsenceDays: 6,
        recognizedAbsenceDays: 3,
        fieldTripDays: 14.5,
        unexcusedAbsenceDays: 0,
      },
      {
        ...currentClassSummary,
        gradeClass: `${gradePrefix} 4반`,
        readinessPercent: 96,
        fieldTripCautionCount: 0,
        missingEvidenceCount: 1,
        unexcusedAlertCount: 1,
        sickAbsenceDays: 3,
        recognizedAbsenceDays: 1,
        fieldTripDays: 9,
        unexcusedAbsenceDays: 1,
      },
    ];
    setGradeSummaries(samples);
    onShowToast(`${gradePrefix} 4개 반 모의 Zero-PII 취합 데이터를 불러왔습니다.`, 'success');
  };

  const selectedDayList = selectedDate ? dayEventsMap.get(selectedDate) ?? [] : [];

  return (
    <div className="space-y-6">
      {/* 1. 월간 학급 출결 캘린더 히트맵 */}
      <section
        aria-label="월간 학급 출결 캘린더 히트맵"
        className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
      >
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-700">
              <CalendarDays className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                {policy.targetYearMonth} 학급 출결 캘린더 히트맵
              </h3>
              <p className="text-xs text-slate-500">
                날짜를 클릭하면 해당 일자의 체험학습·병결·미인정 변동 학생 목록을 바로 확인합니다.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span className="inline-flex items-center gap-1 rounded-full bg-indigo-100 px-2 py-0.5 font-semibold text-indigo-800">
              체험학습
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 font-semibold text-amber-800">
              질병·인정
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 font-semibold text-rose-800">
              미인정
            </span>
          </div>
        </div>

        {peakSickInfo.isOutbreakCaution && (
          <div className="mb-4 flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
            <Activity className="h-4 w-4 flex-none text-amber-600" aria-hidden="true" />
            <span>
              <strong>교실 질병·감염병 주의:</strong> {peakSickInfo.peakDate}에 질병·출석인정 결석이{' '}
              <strong>{peakSickInfo.peakCount}명</strong> 집중되었습니다. 보건실 공유 및 손 씻기·감염병 예방 안내를 권장합니다.
            </span>
          </div>
        )}

        <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-bold text-slate-500">
          {['일', '월', '화', '수', '목', '금', '토'].map((dow, i) => (
            <div
              key={dow}
              className={`py-1 ${i === 0 ? 'text-rose-500' : i === 6 ? 'text-indigo-500' : ''}`}
            >
              {dow}
            </div>
          ))}
        </div>

        <div className="mt-1 grid grid-cols-7 gap-1.5">
          {calendarCells.map((cell, idx) => {
            if (!cell.date || !cell.dayNum) {
              return <div key={`empty-${idx}`} className="min-h-[72px] rounded-xl bg-slate-50/50" />;
            }

            const list = dayEventsMap.get(cell.date) ?? [];
            const holiday = getHolidayLabel(cell.date, policy.discretionaryHolidays);
            const weekend = isWeekend(cell.date);
            const ftCount = list.filter((e) => e.category === 'FIELD_TRIP').length;
            const sickCount = list.filter(
              (e) => e.category === 'SICK_ABSENCE' || e.category === 'RECOGNIZED_ABSENCE',
            ).length;
            const unexcusedCount = list.filter(
              (e) => e.category === 'UNEXCUSED_ABSENCE' || e.category === 'UNEXCUSED_TARDY_LEAVE',
            ).length;
            const isSelected = selectedDate === cell.date;

            return (
              <button
                key={cell.date}
                type="button"
                onClick={() => setSelectedDate(cell.date)}
                className={`flex min-h-[78px] flex-col items-start justify-between rounded-xl border p-2 text-left transition ${
                  isSelected
                    ? 'border-indigo-600 bg-indigo-50/70 ring-2 ring-indigo-200'
                    : holiday
                      ? 'border-emerald-200 bg-emerald-50/50'
                      : weekend
                        ? 'border-slate-100 bg-slate-50/70'
                        : 'border-slate-200 bg-white hover:border-indigo-300'
                }`}
              >
                <div className="flex w-full items-center justify-between gap-1">
                  <span
                    className={`text-xs font-bold ${
                      holiday || idx % 7 === 0
                        ? 'text-rose-600'
                        : idx % 7 === 6
                          ? 'text-indigo-600'
                          : 'text-slate-800'
                    }`}
                  >
                    {cell.dayNum}
                  </span>
                  {holiday && (
                    <span className="truncate text-[9px] font-semibold text-emerald-700">
                      {holiday}
                    </span>
                  )}
                </div>

                <div className="mt-1 flex flex-wrap gap-1">
                  {ftCount > 0 && (
                    <span className="rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-bold text-indigo-800">
                      체험 {ftCount}
                    </span>
                  )}
                  {sickCount > 0 && (
                    <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                      병/인 {sickCount}
                    </span>
                  )}
                  {unexcusedCount > 0 && (
                    <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-800">
                      미인정 {unexcusedCount}
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>

        {selectedDate && (
          <div className="mt-4 rounded-xl border border-indigo-200 bg-indigo-50/50 p-3.5 text-xs">
            <div className="flex items-center justify-between">
              <strong className="text-indigo-950">
                📅 {selectedDate} 출결 변동 상세 ({selectedDayList.length}건)
              </strong>
              <button
                type="button"
                onClick={() => setSelectedDate(null)}
                className="text-[11px] font-semibold text-slate-500 hover:text-slate-800"
              >
                닫기
              </button>
            </div>
            {selectedDayList.length === 0 ? (
              <p className="mt-1.5 text-slate-600">해당 일자에 기록된 출결 변동이 없습니다.</p>
            ) : (
              <div className="mt-2 flex flex-wrap gap-2">
                {selectedDayList.map((item, idx) => (
                  <span
                    key={`${item.anonId}-${idx}`}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-white px-2.5 py-1 font-semibold text-slate-800"
                  >
                    <span>
                      {showRealNames
                        ? resolveStudentDisplayName(item.anonId, roster, true)
                        : item.anonId}
                    </span>
                    <span className="text-[11px] text-indigo-700">
                      ({ATTENDANCE_CATEGORY_LABELS[item.category]})
                    </span>
                  </span>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* 2. 학년부장 · 교무실 Zero-PII 다학급 마감 취합 보드 */}
      <section
        aria-label="학년부장 다학급 마감 취합 보드"
        className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
      >
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
              <Building2 className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                학년부장 · 교무실 Zero-PII 다학급 마감 취합 보드
              </h3>
              <p className="text-xs text-slate-500">
                학생 실명이 단 1건도 포함되지 않은 반별 익명 요약 JSON을 모아 학년 전체 마감률과 통합 .hwpx 점검표를 생성합니다.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              multiple
              onChange={(e) => {
                handleUploadGradeJson(e.target.files);
                e.target.value = '';
              }}
              className="hidden"
              aria-label="다른 반 익명 요약 JSON 업로드"
            />
            <button
              type="button"
              onClick={() => {
                const fn = downloadZeroPiiGradeSummary(policy, audit, roster);
                onShowToast(`우리 반 익명 요약 [${fn}]을 내려받았습니다.`, 'success');
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5 text-indigo-600" aria-hidden="true" />
              우리 반 익명 요약 내보내기
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-800 hover:bg-indigo-100"
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              학급 요약 JSON 합치기
            </button>
            <button
              type="button"
              onClick={handleLoadSampleGrade}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              <Layers className="h-3.5 w-3.5" aria-hidden="true" />
              학년 4개 반 샘플
            </button>
            <button
              type="button"
              onClick={async () => {
                const fn = await downloadGradeRollupHwpx(mergedGradeList);
                onShowToast(`학년 통합 점검표 [${fn}]을 생성했습니다.`, 'success');
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
            >
              <FileText className="h-3.5 w-3.5" aria-hidden="true" />
              학년 통합 점검표 .hwpx
            </button>
          </div>
        </div>

        <div className="mb-3 flex items-center gap-1.5 rounded-lg bg-emerald-50 px-3 py-2 text-[11px] font-medium text-emerald-900">
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
          Zero-PII 보장: 취합 JSON에는 학급명·마감률·통계 건수만 포함되며 학생 성명·학번은 원천 차단됩니다.
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {mergedGradeList.map((item) => {
            const isCurrent = item.gradeClass === currentClassSummary.gradeClass;
            return (
              <article
                key={item.gradeClass}
                className={`rounded-2xl border p-4 ${
                  isCurrent ? 'border-indigo-300 bg-indigo-50/40' : 'border-slate-200 bg-white'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <h4 className="text-sm font-bold text-slate-900">{item.gradeClass}</h4>
                    {isCurrent && (
                      <span className="rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-bold text-indigo-800">
                        현재 반
                      </span>
                    )}
                  </div>
                  {!isCurrent && (
                    <button
                      type="button"
                      onClick={() =>
                        setGradeSummaries((prev) =>
                          prev.filter((s) => s.gradeClass !== item.gradeClass),
                        )
                      }
                      aria-label={`${item.gradeClass} 제거`}
                      className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                <div className="mt-2 flex items-baseline justify-between">
                  <span className="text-xs text-slate-500">마감 준비도</span>
                  <span
                    className={`text-lg font-extrabold ${
                      item.readinessPercent >= 95
                        ? 'text-emerald-700'
                        : item.readinessPercent >= 85
                          ? 'text-indigo-700'
                          : 'text-amber-700'
                    }`}
                  >
                    {item.readinessPercent}%
                  </span>
                </div>
                <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                  <div
                    className="h-full rounded-full bg-indigo-600"
                    style={{ width: `${item.readinessPercent}%` }}
                  />
                </div>

                <dl className="mt-3 grid grid-cols-3 gap-1.5 text-center text-[11px]">
                  <div className="rounded-lg bg-slate-50 p-1.5">
                    <dt className="text-slate-500">체험주의</dt>
                    <dd className="font-bold text-rose-700">{item.fieldTripCautionCount}명</dd>
                  </div>
                  <div className="rounded-lg bg-slate-50 p-1.5">
                    <dt className="text-slate-500">증빙누락</dt>
                    <dd className="font-bold text-amber-700">{item.missingEvidenceCount}건</dd>
                  </div>
                  <div className="rounded-lg bg-slate-50 p-1.5">
                    <dt className="text-slate-500">미인정</dt>
                    <dd className="font-bold text-slate-800">{item.unexcusedAlertCount}명</dd>
                  </div>
                </dl>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}
