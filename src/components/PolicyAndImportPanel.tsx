import { useRef, useState } from 'react';
import {
  CalendarDays,
  CalendarPlus,
  ClipboardPaste,
  Cpu,
  Download,
  FileSpreadsheet,
  KeyRound,
  Plus,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Upload,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import type { SchoolAttendPolicy } from '../types/attendance';
import type { AiRunProgress } from '../hooks/useAttendanceAudit';
import type { OcrBatchPreflightSummary } from '../services/gemini/evidenceOcrPipeline';
import { getHolidaysForMonth } from '../constants/koreanHolidays';

interface PolicyAndImportPanelProps {
  policy: SchoolAttendPolicy;
  apiKey: string;
  offlineMode: boolean;
  baseRosterCount: number;
  customSymbolsCount: number;
  savedMonths: string[];
  csvWarnings: string[];
  aiProgress: AiRunProgress;
  ocrPreflight: OcrBatchPreflightSummary;
  maskedEvidenceCount: number;
  onUpdatePolicy: (patch: Partial<SchoolAttendPolicy>) => void;
  onAddHoliday: (date: string) => void;
  onRemoveHoliday: (date: string) => void;
  onImportFile: (file: File) => Promise<{ ok: boolean; unknownSymbols: string[] }>;
  onImportClipboardText: (text: string) => { ok: boolean; unknownSymbols: string[] };
  onDownloadExcelTemplate: () => void;
  onOpenAddEventModal: () => void;
  onOpenRosterModal: () => void;
  onOpenSymbolWizard: () => void;
  onLoadSample: () => void;
  onSwitchMonth: (yearMonth: string) => void;
  onSetApiKey: (key: string) => void;
  onSetOfflineMode: (offline: boolean) => void;
  onRunAiPipeline: () => void;
  onOpenMaskingModal: () => void;
}

export function PolicyAndImportPanel({
  policy,
  apiKey,
  offlineMode,
  baseRosterCount,
  customSymbolsCount,
  savedMonths,
  csvWarnings,
  aiProgress,
  ocrPreflight,
  maskedEvidenceCount,
  onUpdatePolicy,
  onAddHoliday,
  onRemoveHoliday,
  onImportFile,
  onImportClipboardText,
  onDownloadExcelTemplate,
  onOpenAddEventModal,
  onOpenRosterModal,
  onOpenSymbolWizard,
  onLoadSample,
  onSwitchMonth,
  onSetApiKey,
  onSetOfflineMode,
  onRunAiPipeline,
  onOpenMaskingModal,
}: PolicyAndImportPanelProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [newHolidayDate, setNewHolidayDate] = useState('');
  const [keyInput, setKeyInput] = useState(apiKey);
  const [showKeyField, setShowKeyField] = useState(false);
  const [showPasteBox, setShowPasteBox] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [isDragOver, setIsDragOver] = useState(false);

  const monthHolidays = getHolidaysForMonth(policy.targetYearMonth, policy.discretionaryHolidays);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const res = await onImportFile(file);
    if (res.unknownSymbols.length > 0) {
      onOpenSymbolWizard();
    }
    e.target.value = '';
  };

  const handleDropFile = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      const res = await onImportFile(file);
      if (res.unknownSymbols.length > 0) {
        onOpenSymbolWizard();
      }
    }
  };

  const handleSaveApiKey = (e: React.FormEvent) => {
    e.preventDefault();
    onSetApiKey(keyInput);
    setShowKeyField(false);
  };

  return (
    <section
      aria-label="출결 데이터 입력 및 초등학교 출결 규정 설정"
      className="no-print grid grid-cols-1 gap-4 lg:grid-cols-12"
    >
      {/* 좌측: 나이스 엑셀(.xlsx/.xls) · CSV 업로드 + 초등학교 출결 규칙 설정 */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragOver(true);
        }}
        onDragLeave={() => setIsDragOver(false)}
        onDrop={handleDropFile}
        className={`rounded-2xl border p-5 shadow-xs transition lg:col-span-8 ${
          isDragOver ? 'border-indigo-500 bg-indigo-50/40' : 'border-slate-200 bg-white'
        }`}
      >
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-700">
              <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                1. 나이스(NEIS) 엑셀 · CSV 불러오기 &amp; 초등 출결 규정
              </h2>
              <p className="text-xs text-slate-500">
                .xlsx / .xls 엑셀, EUC-KR CSV, 1~31일 월간표 드래그&amp;드롭 지원 · 실명은 브라우저 로컬에만 보관
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
              onChange={handleFileChange}
              className="hidden"
              aria-label="나이스 출결 엑셀 또는 CSV 파일 선택"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-700"
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              엑셀(.xlsx) · CSV 올리기
            </button>
            <button
              type="button"
              onClick={onOpenAddEventModal}
              className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-800 transition hover:bg-indigo-100"
            >
              <CalendarPlus className="h-3.5 w-3.5" aria-hidden="true" />
              출결 직접 추가
            </button>
            <button
              type="button"
              onClick={onOpenRosterModal}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
            >
              <Users className="h-3.5 w-3.5 text-indigo-600" aria-hidden="true" />
              고정 명단{baseRosterCount > 0 ? ` (${baseRosterCount})` : ''}
            </button>
            <button
              type="button"
              onClick={onOpenSymbolWizard}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
              기호 매핑{customSymbolsCount > 0 ? ` (${customSymbolsCount})` : ''}
            </button>
            <button
              type="button"
              onClick={() => setShowPasteBox((prev) => !prev)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
            >
              <ClipboardPaste className="h-3.5 w-3.5" aria-hidden="true" />
              표 붙여넣기
            </button>
            <button
              type="button"
              onClick={onDownloadExcelTemplate}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              엑셀 양식
            </button>
            <button
              type="button"
              onClick={onLoadSample}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              28명 샘플
            </button>
          </div>
        </div>

        {/* 나이스 표 복사-붙여넣기(TSV) 보조 영역 */}
        {showPasteBox && (
          <div className="mb-3.5 rounded-xl border border-indigo-200 bg-indigo-50/50 p-3">
            <label className="block text-xs font-semibold text-indigo-900">
              나이스 월간 출결표 또는 엑셀 영역을 복사(Ctrl+C)하여 붙여넣기(Ctrl+V)
            </label>
            <textarea
              rows={3}
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              placeholder="번호	성명	1	2	3 ... 또는 번호,성명,일자,출결유형..."
              className="mt-1.5 w-full rounded-lg border border-indigo-200 bg-white p-2 font-mono text-xs focus:border-indigo-500 focus:outline-none"
            />
            <div className="mt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowPasteBox(false)}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-600"
              >
                닫기
              </button>
              <button
                type="button"
                onClick={() => {
                  const res = onImportClipboardText(pasteText);
                  if (res.ok) {
                    setPasteText('');
                    setShowPasteBox(false);
                    if (res.unknownSymbols.length > 0) onOpenSymbolWizard();
                  }
                }}
                className="rounded-lg bg-indigo-600 px-3 py-1 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                붙여넣기 적용
              </button>
            </div>
          </div>
        )}

        {/* 초등학교 기본정보 & 규정 입력 그리드 */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-semibold text-slate-600">학교명</span>
            <input
              type="text"
              value={policy.schoolName}
              onChange={(e) => onUpdatePolicy({ schoolName: e.target.value })}
              className="rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-xs font-medium text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-semibold text-slate-600">학급</span>
            <input
              type="text"
              value={policy.gradeClass}
              onChange={(e) => onUpdatePolicy({ gradeClass: e.target.value })}
              className="rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-xs font-medium text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-semibold text-slate-600">담임교사</span>
            <input
              type="text"
              value={policy.teacherName}
              onChange={(e) => onUpdatePolicy({ teacherName: e.target.value })}
              className="rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-xs font-medium text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-semibold text-slate-600">점검 대상 월</span>
            <input
              type="month"
              value={policy.targetYearMonth}
              onChange={(e) => onSwitchMonth(e.target.value)}
              className="rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-xs font-medium text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-semibold text-slate-600">체험학습 연 한도</span>
            <div className="flex items-center gap-1">
              <input
                type="number"
                min={1}
                max={40}
                step={0.5}
                value={policy.annualFieldTripLimit}
                onChange={(e) =>
                  onUpdatePolicy({
                    annualFieldTripLimit: Math.max(1, Number(e.target.value) || 20),
                  })
                }
                className="w-full rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-xs font-bold text-indigo-700 focus:border-indigo-500 focus:bg-white focus:outline-none"
              />
              <span className="text-xs text-slate-500">일</span>
            </div>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-semibold text-slate-600">보고서 기한</span>
            <div className="flex items-center gap-1">
              <input
                type="number"
                min={1}
                max={30}
                value={policy.fieldTripReportDeadlineDays}
                onChange={(e) =>
                  onUpdatePolicy({
                    fieldTripReportDeadlineDays: Math.max(1, Number(e.target.value) || 7),
                  })
                }
                className="w-full rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-xs font-semibold text-slate-800 focus:border-indigo-500 focus:bg-white focus:outline-none"
              />
              <span className="text-xs text-slate-500">일</span>
            </div>
          </label>
        </div>

        {/* 당월 법정공휴일 + 학교 재량휴업일 + HWPX 결재란 토글 */}
        <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/80 px-3 py-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600">
              <CalendarDays className="h-3.5 w-3.5 text-indigo-600" aria-hidden="true" />
              {policy.targetYearMonth} 공휴일·재량휴업일 제외:
            </span>
            {monthHolidays.length === 0 ? (
              <span className="text-[11px] text-slate-400">평일 공휴일 없음</span>
            ) : (
              monthHolidays.map((h) => (
                <span
                  key={h.date}
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                    h.isDiscretionary
                      ? 'bg-violet-100 text-violet-800'
                      : 'bg-emerald-100 text-emerald-800'
                  }`}
                >
                  {h.date.slice(5)} {h.label}
                  {h.isDiscretionary && (
                    <button
                      type="button"
                      onClick={() => onRemoveHoliday(h.date)}
                      aria-label={`${h.date} 재량휴업일 삭제`}
                      className="rounded-full p-0.5 hover:bg-violet-200"
                    >
                      <X className="h-2.5 w-2.5" />
                    </button>
                  )}
                </span>
              ))
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-medium text-slate-600">
              <input
                type="checkbox"
                checked={policy.includeApprovalBlockInHwpx}
                onChange={(e) => onUpdatePolicy({ includeApprovalBlockInHwpx: e.target.checked })}
                className="rounded border-slate-300 text-indigo-600"
              />
              .hwpx 결재란 포함
            </label>
            <div className="flex items-center gap-1">
              <input
                type="date"
                value={newHolidayDate}
                onChange={(e) => setNewHolidayDate(e.target.value)}
                aria-label="학교 재량휴업일 날짜 추가"
                className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-700"
              />
              <button
                type="button"
                onClick={() => {
                  if (newHolidayDate) {
                    onAddHoliday(newHolidayDate);
                    setNewHolidayDate('');
                  }
                }}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
              >
                <Plus className="h-3 w-3" aria-hidden="true" />
                재량휴업일
              </button>
            </div>
          </div>
        </div>

        {savedMonths.length > 1 && (
          <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
            <span>IndexedDB 저장 월:</span>
            {savedMonths.map((ym) => (
              <button
                key={ym}
                type="button"
                onClick={() => onSwitchMonth(ym)}
                className={`rounded-md px-2 py-0.5 font-medium transition ${
                  ym === policy.targetYearMonth
                    ? 'bg-indigo-100 text-indigo-800'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {ym}
              </button>
            ))}
          </div>
        )}

        {csvWarnings.length > 0 && (
          <div className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
            {csvWarnings.slice(0, 3).map((w, idx) => (
              <p key={idx}>• {w}</p>
            ))}
          </div>
        )}
      </div>

      {/* 우측: Zero-PII & Gemini 3.5 Flash-Lite AI 파이프라인 제어 카드 */}
      <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-4">
        <div>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  2. Zero-PII 증빙 OCR &amp; 교차 검산
                </h2>
                <p className="text-[11px] text-slate-500">
                  {offlineMode
                    ? '오프라인 단독 모드 (로컬 규칙 엔진 100% 작동)'
                    : 'Gemini 3.5 Flash-Lite · Code Execution 연동'}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onSetOfflineMode(!offlineMode)}
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                offlineMode
                  ? 'bg-slate-800 text-white'
                  : 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
              }`}
            >
              {offlineMode ? (
                <>
                  <WifiOff className="h-3 w-3" aria-hidden="true" />
                  오프라인
                </>
              ) : (
                <>
                  <Cpu className="h-3 w-3" aria-hidden="true" />
                  AI 활성
                </>
              )}
            </button>
          </div>

          <div className="mt-3 rounded-xl border border-slate-100 bg-slate-50 p-3 text-xs text-slate-600">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-700">Google AI Studio API 키 (BYOK)</span>
              <button
                type="button"
                onClick={() => setShowKeyField((prev) => !prev)}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 hover:underline"
              >
                <KeyRound className="h-3 w-3" aria-hidden="true" />
                {apiKey ? '키 변경' : '키 입력'}
              </button>
            </div>
            {!showKeyField ? (
              <p className="mt-1 text-[11px] text-slate-500">
                {apiKey
                  ? `저장됨 (${apiKey.slice(0, 6)}••••${apiKey.slice(-4)}) · 로컬 브라우저에만 보관`
                  : 'API 키 없이도 오프라인 출결·잔여일수 점검이 즉시 동작합니다.'}
              </p>
            ) : (
              <form onSubmit={handleSaveApiKey} className="mt-2 flex gap-1.5">
                <input
                  type="password"
                  value={keyInput}
                  onChange={(e) => setKeyInput(e.target.value)}
                  placeholder="AIza..."
                  className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs focus:border-indigo-500 focus:outline-none"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-slate-900 px-3 py-1 text-xs font-semibold text-white hover:bg-slate-800"
                >
                  저장
                </button>
              </form>
            )}
          </div>

          {/* 프리플라이트 Zero-PII & 증분 OCR 요약 */}
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-1 rounded-lg border border-emerald-100 bg-emerald-50/60 px-2.5 py-1.5 text-[11px] text-emerald-900">
            <span>
              신규 OCR 대상 <strong>{ocrPreflight.pendingDocsCount}장</strong>
              {ocrPreflight.skippedReviewedCount > 0 &&
                ` (검수완료 ${ocrPreflight.skippedReviewedCount}장 생략)`}
            </span>
            <span className="font-semibold">
              {ocrPreflight.totalPayloadKB} KB · 실명 0건
            </span>
          </div>

          {aiProgress.running && (
            <div className="mt-3 rounded-xl border border-indigo-200 bg-indigo-50 p-2.5">
              <div className="flex items-center justify-between text-[11px] font-semibold text-indigo-900">
                <span>{aiProgress.message}</span>
                <span>{aiProgress.percent}%</span>
              </div>
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-indigo-200">
                <div
                  className="h-full rounded-full bg-indigo-600 transition-all duration-300"
                  style={{ width: `${aiProgress.percent}%` }}
                />
              </div>
            </div>
          )}

          {aiProgress.error && (
            <p className="mt-2 rounded-lg bg-rose-50 px-2.5 py-1.5 text-[11px] text-rose-700">
              {aiProgress.error}
            </p>
          )}
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onOpenMaskingModal}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 transition hover:bg-slate-50"
          >
            🔒 다건 마스킹 ({maskedEvidenceCount})
          </button>
          <button
            type="button"
            disabled={aiProgress.running}
            onClick={onRunAiPipeline}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Sparkles className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
            {aiProgress.running ? 'AI 검산 중...' : 'AI 배치 OCR · 교차검산'}
          </button>
        </div>
      </div>
    </section>
  );
}
