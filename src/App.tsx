import { useId, useRef, useState } from 'react';
import {
  AlertTriangle,
  CalendarCheck2,
  ClipboardCheck,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FileText,
  Paperclip,
  ScanLine,
  ShieldAlert,
  ShieldCheck,
  WifiOff,
  Cpu,
} from 'lucide-react';
import { useAttendanceAudit } from './hooks/useAttendanceAudit';
import { PolicyAndImportPanel } from './components/PolicyAndImportPanel';
import { EvidenceMaskingModal } from './components/EvidenceMaskingModal';
import { AlertAndMissingTab } from './components/tabs/AlertAndMissingTab';
import { FieldTripQuotaTab } from './components/tabs/FieldTripQuotaTab';
import { EvidenceReviewTab } from './components/tabs/EvidenceReviewTab';

type TabKey = 'alerts' | 'fieldTrip' | 'evidence';

const TABS: Array<{ key: TabKey; label: string; shortLabel: string }> = [
  { key: 'alerts', label: '월말 위험 경보 & 증빙 누락', shortLabel: '위험 경보' },
  { key: 'fieldTrip', label: '교외체험학습 잔여일수 보드', shortLabel: '체험학습 잔여' },
  { key: 'evidence', label: '증빙 사진 OCR 검수 그리드', shortLabel: '증빙 OCR 검수' },
];

export function App() {
  const {
    policy,
    roster,
    evidenceDocs,
    audit,
    aiCrossCheck,
    apiKey,
    offlineMode,
    showRealNames,
    savedMonths,
    csvWarnings,
    toast,
    aiProgress,
    setApiKey,
    setOfflineMode,
    setShowRealNames,
    updatePolicy,
    addDiscretionaryHoliday,
    removeDiscretionaryHoliday,
    importCsvText,
    loadSample28Class,
    switchCheckpointMonth,
    toggleAlertResolved,
    markFieldTripDocSubmitted,
    addEvidenceDoc,
    updateEvidenceDoc,
    removeEvidenceDoc,
    runAiPipeline,
    exportHwpx,
    exportCsv,
    showToast,
  } = useAttendanceAudit();

  const [activeTab, setActiveTab] = useState<TabKey>('alerts');
  const [maskModalOpen, setMaskModalOpen] = useState(false);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const tabIdPrefix = useId();

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const idx = TABS.findIndex((t) => t.key === activeTab);
    let nextIdx = idx;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % TABS.length;
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + TABS.length) % TABS.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = TABS.length - 1;
    else return;

    e.preventDefault();
    setActiveTab(TABS[nextIdx].key);
    tabRefs.current[nextIdx]?.focus();
  };

  return (
    <div className="min-h-dvh bg-slate-50 text-slate-900">
      {/* 상단 고정 헤더 & 마감 KPI 바 */}
      <header className="sticky top-0 z-30 border-b border-slate-200/90 bg-white/95 backdrop-blur-md">
        <div className="mx-auto max-w-7xl px-4 py-3 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            {/* 브랜드 & 학급 컨텍스트 */}
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
                <CalendarCheck2 className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-base font-extrabold tracking-tight text-slate-900">
                    AttendGuard
                  </h1>
                  <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 ring-1 ring-emerald-200">
                    Zero-PII
                  </span>
                </div>
                <p className="text-xs text-slate-500">
                  {policy.schoolName} {policy.gradeClass} · {policy.targetYearMonth} 월말 출결 마감 점검관
                </p>
              </div>
            </div>

            {/* 우측 액션 버튼: 오프라인 모드 / 실명 토글 / .hwpx / CSV */}
            <div className="no-print flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setOfflineMode(!offlineMode)}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                  offlineMode
                    ? 'border-slate-800 bg-slate-900 text-white'
                    : 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                }`}
              >
                {offlineMode ? (
                  <>
                    <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
                    오프라인 모드
                  </>
                ) : (
                  <>
                    <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
                    AI 교차검산 모드
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => setShowRealNames((prev) => !prev)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                title="교무실 화면 공유 시 학생 이름을 익명 번호로 가릴 수 있습니다."
              >
                {showRealNames ? (
                  <>
                    <Eye className="h-3.5 w-3.5 text-indigo-600" aria-hidden="true" />
                    로컬 실명 표시
                  </>
                ) : (
                  <>
                    <EyeOff className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                    익명 번호 표시
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={exportHwpx}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-1.5 text-xs font-bold text-white shadow-xs transition hover:bg-indigo-700"
              >
                <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                마감 점검표 .hwpx
              </button>

              <button
                type="button"
                onClick={exportCsv}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-800 transition hover:bg-slate-50"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                CSV
              </button>
            </div>
          </div>

          {/* 상단 마감 KPI 바 */}
          <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-slate-50/90 px-3.5 py-2.5">
              <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500">
                <span>월말 마감 준비도</span>
                <ClipboardCheck className="h-3.5 w-3.5 text-indigo-600" aria-hidden="true" />
              </div>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="text-lg font-extrabold text-indigo-700">
                  {audit.kpi.readinessPercent}%
                </span>
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200">
                  <div
                    className="h-full rounded-full bg-indigo-600 transition-all duration-300"
                    style={{ width: `${audit.kpi.readinessPercent}%` }}
                  />
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setActiveTab('fieldTrip')}
              className="rounded-xl border border-rose-200/80 bg-rose-50/60 px-3.5 py-2.5 text-left transition hover:bg-rose-50"
            >
              <div className="flex items-center justify-between text-[11px] font-semibold text-rose-700">
                <span>체험학습 한도 주의</span>
                <ShieldAlert className="h-3.5 w-3.5 text-rose-600" aria-hidden="true" />
              </div>
              <p className="mt-1 text-lg font-extrabold text-rose-900">
                {audit.kpi.fieldTripCautionCount}명
              </p>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('alerts')}
              className="rounded-xl border border-amber-200/80 bg-amber-50/60 px-3.5 py-2.5 text-left transition hover:bg-amber-50"
            >
              <div className="flex items-center justify-between text-[11px] font-semibold text-amber-800">
                <span>증빙 서류 누락</span>
                <Paperclip className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
              </div>
              <p className="mt-1 text-lg font-extrabold text-amber-900">
                {audit.kpi.missingEvidenceCount}건
              </p>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('alerts')}
              className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-left transition hover:bg-slate-50"
            >
              <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600">
                <span>미인정 출결 경보</span>
                <AlertTriangle className="h-3.5 w-3.5 text-rose-500" aria-hidden="true" />
              </div>
              <p className="mt-1 text-lg font-extrabold text-slate-900">
                {audit.kpi.unexcusedAlertCount}명
              </p>
            </button>
          </div>
        </div>
      </header>

      {/* 메인 워크스페이스 */}
      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
        <PolicyAndImportPanel
          policy={policy}
          apiKey={apiKey}
          offlineMode={offlineMode}
          savedMonths={savedMonths}
          csvWarnings={csvWarnings}
          aiProgress={aiProgress}
          maskedEvidenceCount={evidenceDocs.length}
          onUpdatePolicy={updatePolicy}
          onAddHoliday={addDiscretionaryHoliday}
          onRemoveHoliday={removeDiscretionaryHoliday}
          onImportCsvText={importCsvText}
          onLoadSample={loadSample28Class}
          onSwitchMonth={switchCheckpointMonth}
          onSetApiKey={setApiKey}
          onSetOfflineMode={setOfflineMode}
          onRunAiPipeline={runAiPipeline}
          onOpenMaskingModal={() => setMaskModalOpen(true)}
        />

        {/* 3-Tab 대시보드 */}
        <section aria-label="월말 출결 마감 점검 워크스페이스" className="space-y-4">
          <div className="border-b border-slate-200">
            <div
              role="tablist"
              aria-label="출결 점검 탭"
              onKeyDown={handleTabKeyDown}
              className="flex flex-nowrap gap-1 overflow-x-auto"
            >
              {TABS.map((tab, idx) => {
                const selected = activeTab === tab.key;
                const badgeCount =
                  tab.key === 'alerts'
                    ? audit.alerts.filter((a) => !a.resolved).length
                    : tab.key === 'fieldTrip'
                      ? audit.fieldTripSummaries.length
                      : evidenceDocs.length;

                return (
                  <button
                    key={tab.key}
                    ref={(el) => {
                      tabRefs.current[idx] = el;
                    }}
                    type="button"
                    role="tab"
                    id={`${tabIdPrefix}-tab-${tab.key}`}
                    aria-selected={selected}
                    tabIndex={selected ? 0 : -1}
                    onClick={() => setActiveTab(tab.key)}
                    className={`ag-tab flex flex-none items-center gap-2 px-4 py-3 text-xs font-bold transition sm:text-sm ${
                      selected
                        ? 'text-indigo-700'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    {tab.key === 'alerts' && <ShieldAlert className="h-4 w-4" aria-hidden="true" />}
                    {tab.key === 'fieldTrip' && <CalendarCheck2 className="h-4 w-4" aria-hidden="true" />}
                    {tab.key === 'evidence' && <ScanLine className="h-4 w-4" aria-hidden="true" />}
                    <span>{tab.label}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                        selected
                          ? 'bg-indigo-100 text-indigo-800'
                          : 'bg-slate-200/80 text-slate-600'
                      }`}
                    >
                      {badgeCount}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div
            role="tabpanel"
            aria-labelledby={`${tabIdPrefix}-tab-alerts`}
            hidden={activeTab !== 'alerts'}
          >
            {activeTab === 'alerts' && (
              <AlertAndMissingTab
                alerts={audit.alerts}
                evidenceChecklist={audit.evidenceChecklist}
                roster={roster}
                policy={policy}
                showRealNames={showRealNames}
                aiCrossCheck={aiCrossCheck}
                onToggleAlertResolved={toggleAlertResolved}
                onShowToast={showToast}
              />
            )}
          </div>

          <div
            role="tabpanel"
            aria-labelledby={`${tabIdPrefix}-tab-fieldTrip`}
            hidden={activeTab !== 'fieldTrip'}
          >
            {activeTab === 'fieldTrip' && (
              <FieldTripQuotaTab
                summaries={audit.fieldTripSummaries}
                roster={roster}
                policy={policy}
                showRealNames={showRealNames}
                onToggleFieldTripDoc={markFieldTripDocSubmitted}
              />
            )}
          </div>

          <div
            role="tabpanel"
            aria-labelledby={`${tabIdPrefix}-tab-evidence`}
            hidden={activeTab !== 'evidence'}
          >
            {activeTab === 'evidence' && (
              <EvidenceReviewTab
                docs={evidenceDocs}
                roster={roster}
                showRealNames={showRealNames}
                isAiRunning={aiProgress.running}
                onOpenMaskingModal={() => setMaskModalOpen(true)}
                onRunAiPipeline={runAiPipeline}
                onUpdateDoc={updateEvidenceDoc}
                onRemoveDoc={removeEvidenceDoc}
              />
            )}
          </div>
        </section>
      </main>

      {/* 하단 Zero-PII 푸터 */}
      <footer className="no-print border-t border-slate-200 bg-white py-4 text-center text-[11px] text-slate-500">
        <span className="inline-flex items-center gap-1 font-medium text-slate-600">
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
          AttendGuard Zero-PII 아키텍처 — 학생 실명·학번은 브라우저 로컬에만 보관되며 외부 AI에는 익명번호와 마스킹된 이미지(1600px JPEG)만 전송됩니다.
        </span>
      </footer>

      {/* 증빙 사진 로컬 가림막 네이티브 모달 */}
      <EvidenceMaskingModal
        open={maskModalOpen}
        roster={roster}
        defaultYearMonth={policy.targetYearMonth}
        showRealNames={showRealNames}
        onClose={() => setMaskModalOpen(false)}
        onConfirmMaskedDoc={(doc) => {
          addEvidenceDoc(doc);
          setActiveTab('evidence');
        }}
      />

      {/* 알림 토스트 */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed right-5 bottom-5 z-50 max-w-md rounded-xl px-4 py-3 text-xs font-semibold shadow-lg ${
            toast.tone === 'success'
              ? 'bg-emerald-900 text-emerald-50'
              : toast.tone === 'error'
                ? 'bg-rose-900 text-rose-50'
                : 'bg-slate-900 text-slate-50'
          }`}
        >
          {toast.message}
        </div>
      )}
    </div>
  );
}

export default App;
