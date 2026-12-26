import { useId, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  CalendarCheck2,
  CalendarDays,
  CalendarRange,
  ClipboardCheck,
  Cpu,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FileText,
  HardDriveDownload,
  KeyRound,
  Paperclip,
  ScanLine,
  ShieldAlert,
  ShieldCheck,
  WifiOff,
} from 'lucide-react';
import type { RawAttendanceRow } from './types/attendance';
import { useAttendanceAudit } from './hooks/useAttendanceAudit';
import { useIdlePrivacyLock } from './hooks/useIdlePrivacyLock';
import { PolicyAndImportPanel } from './components/PolicyAndImportPanel';
import { EvidenceMaskingModal } from './components/EvidenceMaskingModal';
import { AttendanceEventEditorModal } from './components/AttendanceEventEditorModal';
import { BackupRestoreModal } from './components/BackupRestoreModal';
import { ClassRosterManagerModal } from './components/ClassRosterManagerModal';
import { NeisImportWizardModal } from './components/NeisImportWizardModal';
import { ApiKeyModal } from './components/ApiKeyModal';
import { AlertAndMissingTab } from './components/tabs/AlertAndMissingTab';
import { FieldTripQuotaTab } from './components/tabs/FieldTripQuotaTab';
import { EvidenceReviewTab } from './components/tabs/EvidenceReviewTab';
import { AnnualSummaryTab } from './components/tabs/AnnualSummaryTab';
import { CalendarAndGradeTab } from './components/tabs/CalendarAndGradeTab';

type TabKey = 'alerts' | 'fieldTrip' | 'evidence' | 'annual' | 'calendarGrade';

const TABS: Array<{ key: TabKey; label: string }> = [
  { key: 'alerts', label: '월말 위험 경보 & 증빙 누락' },
  { key: 'fieldTrip', label: '교외체험학습 잔여·시뮬레이터' },
  { key: 'evidence', label: '증빙 사진·PDF OCR 검수' },
  { key: 'annual', label: '연간 원장 & 생기부 특기사항' },
  { key: 'calendarGrade', label: '캘린더 · 학년 취합' },
];

export function App() {
  const {
    policy,
    baseRoster,
    customSymbolMappings,
    unknownSymbols,
    rawRows,
    roster,
    events,
    evidenceDocs,
    audit,
    annualLedger,
    ocrPreflight,
    aiCrossCheck,
    apiKey,
    isMemoryOnlyApiKey,
    offlineMode,
    showRealNames,
    noticeTone,
    sentNoticesByAlertId,
    savedMonths,
    csvWarnings,
    toast,
    aiProgress,
    setApiKey,
    clearApiKey,
    setOfflineMode,
    setShowRealNames,
    setNoticeTone,
    saveBaseRoster,
    saveAndApplyCustomSymbolMappings,
    updatePolicy,
    addDiscretionaryHoliday,
    removeDiscretionaryHoliday,
    importAttendanceFile,
    importClipboardText,
    downloadExcelTemplate,
    saveAttendanceRow,
    deleteAttendanceRow,
    loadSample28Class,
    switchCheckpointMonth,
    toggleAlertResolved,
    markNoticeSent,
    markFieldTripDocSubmitted,
    addEvidenceDocs,
    updateEvidenceDoc,
    removeEvidenceDoc,
    runAiPipeline,
    exportHwpx,
    exportCsv,
    exportClosingZip,
    exportEncryptedBackup,
    restoreEncryptedBackup,
    showToast,
  } = useAttendanceAudit();

  const [activeTab, setActiveTab] = useState<TabKey>('alerts');
  const [maskModalOpen, setMaskModalOpen] = useState(false);
  const [editorModalOpen, setEditorModalOpen] = useState(false);
  const [editingRow, setEditingRow] = useState<RawAttendanceRow | null>(null);
  const [backupModalOpen, setBackupModalOpen] = useState(false);
  const [rosterModalOpen, setRosterModalOpen] = useState(false);
  const [symbolWizardOpen, setSymbolWizardOpen] = useState(false);
  const [apiKeyModalOpen, setApiKeyModalOpen] = useState(false);

  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const tabIdPrefix = useId();

  // 교무실 공용 PC 개인정보 보호: 일정 시간 미조작 시 자동 익명 모드 전환
  useIdlePrivacyLock({
    enabled: showRealNames && (policy.idlePrivacyLockMinutes ?? 10) > 0,
    idleMinutes: policy.idlePrivacyLockMinutes ?? 10,
    onLock: () => {
      setShowRealNames(false);
      showToast(
        `${policy.idlePrivacyLockMinutes}분 이상 미조작으로 학생 개인정보 보호를 위해 [익명 번호 표시]로 자동 전환했습니다.`,
        'info',
      );
    },
  });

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

  const handleOpenEditEvent = (eventId: string) => {
    const found = rawRows.find((r) => r.id === eventId) ?? null;
    if (found) {
      setEditingRow(found);
      setEditorModalOpen(true);
    }
  };

  return (
    <div className="min-h-dvh bg-slate-50 text-slate-900">
      {/* 상단 고정 헤더 & 마감 KPI 바 */}
      <header className="sticky top-0 z-30 border-b border-slate-200/90 bg-white/95 backdrop-blur-md">
        <div className="mx-auto max-w-7xl px-4 py-3 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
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
                    v2.0 · Zero-PII · PWA
                  </span>
                </div>
                <p className="text-xs text-slate-500">
                  {policy.schoolName} {policy.gradeClass} · {policy.targetYearMonth} 월말 출결 마감 점검관
                </p>
              </div>
            </div>

            <div className="no-print flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setApiKeyModalOpen(true)}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition ${
                  apiKey
                    ? isMemoryOnlyApiKey
                      ? 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
                      : 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                    : 'border-indigo-200 bg-indigo-50 text-indigo-800 hover:bg-indigo-100'
                }`}
              >
                <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                {apiKey
                  ? isMemoryOnlyApiKey
                    ? 'API 임시 키'
                    : 'API 키 연결됨'
                  : 'API 키 설정'}
              </button>

              <button
                type="button"
                onClick={() => setOfflineMode(!offlineMode)}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition ${
                  offlineMode
                    ? 'border-slate-800 bg-slate-900 text-white'
                    : 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                }`}
              >
                {offlineMode ? (
                  <>
                    <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
                    오프라인
                  </>
                ) : (
                  <>
                    <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
                    AI 모드
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => setShowRealNames((prev) => !prev)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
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
                onClick={() => setBackupModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                <HardDriveDownload className="h-3.5 w-3.5 text-slate-600" aria-hidden="true" />
                암호화 백업
              </button>

              <button
                type="button"
                onClick={exportHwpx}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white shadow-xs transition hover:bg-indigo-700"
              >
                <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                마감 점검표 .hwpx
              </button>

              <button
                type="button"
                onClick={exportClosingZip}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-bold text-white shadow-xs transition hover:bg-slate-800"
                title="점검표(.hwpx) + 실명 CSV + 번호순 증빙철 + 학부모 안내문을 한 번에 압축합니다."
              >
                <Archive className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                마감 패키지 .zip
              </button>

              <button
                type="button"
                onClick={exportCsv}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-800 transition hover:bg-slate-50"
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
          isMemoryOnlyApiKey={isMemoryOnlyApiKey}
          offlineMode={offlineMode}
          baseRosterCount={baseRoster.length}
          customSymbolsCount={customSymbolMappings.length}
          savedMonths={savedMonths}
          csvWarnings={csvWarnings}
          aiProgress={aiProgress}
          ocrPreflight={ocrPreflight}
          maskedEvidenceCount={evidenceDocs.length}
          onUpdatePolicy={updatePolicy}
          onAddHoliday={addDiscretionaryHoliday}
          onRemoveHoliday={removeDiscretionaryHoliday}
          onImportFile={importAttendanceFile}
          onImportClipboardText={importClipboardText}
          onDownloadExcelTemplate={downloadExcelTemplate}
          onOpenAddEventModal={() => {
            setEditingRow(null);
            setEditorModalOpen(true);
          }}
          onOpenRosterModal={() => setRosterModalOpen(true)}
          onOpenSymbolWizard={() => setSymbolWizardOpen(true)}
          onOpenApiKeyModal={() => setApiKeyModalOpen(true)}
          onLoadSample={loadSample28Class}
          onSwitchMonth={switchCheckpointMonth}
          onSetOfflineMode={setOfflineMode}
          onRunAiPipeline={runAiPipeline}
          onOpenMaskingModal={() => setMaskModalOpen(true)}
        />

        {/* 5-Tab 대시보드 */}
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
                const badgeText =
                  tab.key === 'alerts'
                    ? String(audit.alerts.filter((a) => !a.resolved).length)
                    : tab.key === 'fieldTrip'
                      ? String(audit.fieldTripSummaries.length)
                      : tab.key === 'evidence'
                        ? String(evidenceDocs.length)
                        : tab.key === 'annual'
                          ? `${annualLedger.includedMonths.length}개월`
                          : '달력';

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
                    className={`ag-tab flex flex-none items-center gap-2 px-3.5 py-3 text-xs font-bold transition sm:text-sm ${
                      selected ? 'text-indigo-700' : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    {tab.key === 'alerts' && <ShieldAlert className="h-4 w-4" aria-hidden="true" />}
                    {tab.key === 'fieldTrip' && (
                      <CalendarCheck2 className="h-4 w-4" aria-hidden="true" />
                    )}
                    {tab.key === 'evidence' && <ScanLine className="h-4 w-4" aria-hidden="true" />}
                    {tab.key === 'annual' && (
                      <CalendarRange className="h-4 w-4" aria-hidden="true" />
                    )}
                    {tab.key === 'calendarGrade' && (
                      <CalendarDays className="h-4 w-4" aria-hidden="true" />
                    )}
                    <span>{tab.label}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                        selected
                          ? 'bg-indigo-100 text-indigo-800'
                          : 'bg-slate-200/80 text-slate-600'
                      }`}
                    >
                      {badgeText}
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
                noticeTone={noticeTone}
                sentNoticesByAlertId={sentNoticesByAlertId}
                aiCrossCheck={aiCrossCheck}
                onChangeNoticeTone={setNoticeTone}
                onMarkNoticeSent={markNoticeSent}
                onToggleAlertResolved={toggleAlertResolved}
                onEditChecklistEvent={handleOpenEditEvent}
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
                onShowToast={showToast}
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

          <div
            role="tabpanel"
            aria-labelledby={`${tabIdPrefix}-tab-annual`}
            hidden={activeTab !== 'annual'}
          >
            {activeTab === 'annual' && (
              <AnnualSummaryTab
                ledger={annualLedger}
                policy={policy}
                showRealNames={showRealNames}
                onShowToast={showToast}
              />
            )}
          </div>

          <div
            role="tabpanel"
            aria-labelledby={`${tabIdPrefix}-tab-calendarGrade`}
            hidden={activeTab !== 'calendarGrade'}
          >
            {activeTab === 'calendarGrade' && (
              <CalendarAndGradeTab
                policy={policy}
                events={events}
                roster={roster}
                audit={audit}
                showRealNames={showRealNames}
                onShowToast={showToast}
              />
            )}
          </div>
        </section>
      </main>

      {/* 하단 Zero-PII & 유휴 잠금 상태 푸터 */}
      <footer className="no-print border-t border-slate-200 bg-white py-4 text-center text-[11px] text-slate-500">
        <span className="inline-flex items-center gap-1 font-medium text-slate-600">
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
          AttendGuard v2.0 Zero-PII · 오프라인 PWA · 공용 PC {policy.idlePrivacyLockMinutes}분 미조작 시 자동 익명 잠금
        </span>
      </footer>

      {/* 다건 증빙(사진/PDF) 로컬 가림막 모달 */}
      <EvidenceMaskingModal
        open={maskModalOpen}
        roster={roster}
        defaultYearMonth={policy.targetYearMonth}
        showRealNames={showRealNames}
        onClose={() => setMaskModalOpen(false)}
        onConfirmMaskedDocs={(docs) => {
          addEvidenceDocs(docs);
          setActiveTab('evidence');
        }}
      />

      {/* 출결 기록 직접 추가·수정 모달 */}
      <AttendanceEventEditorModal
        open={editorModalOpen}
        editingRow={editingRow}
        roster={roster}
        defaultYearMonth={policy.targetYearMonth}
        showRealNames={showRealNames}
        onClose={() => {
          setEditorModalOpen(false);
          setEditingRow(null);
        }}
        onSave={saveAttendanceRow}
        onDelete={deleteAttendanceRow}
      />

      {/* 고정 학급 명단 관리 모달 */}
      <ClassRosterManagerModal
        open={rosterModalOpen}
        baseRoster={baseRoster}
        onClose={() => setRosterModalOpen(false)}
        onSaveRoster={saveBaseRoster}
      />

      {/* 나이스 커스텀 기호 매핑 마법사 모달 */}
      <NeisImportWizardModal
        open={symbolWizardOpen}
        mappings={customSymbolMappings}
        detectedUnknownSymbols={unknownSymbols}
        onClose={() => setSymbolWizardOpen(false)}
        onSaveAndApply={saveAndApplyCustomSymbolMappings}
      />

      {/* AES-256-GCM 암호화 백업·복원 모달 */}
      <BackupRestoreModal
        open={backupModalOpen}
        savedMonthsCount={savedMonths.length}
        onClose={() => setBackupModalOpen(false)}
        onExportEncrypted={exportEncryptedBackup}
        onRestoreEncrypted={restoreEncryptedBackup}
      />

      {/* Gemini API 키 설정 · 연결 테스트 · 공용 PC 미저장 오버레이 모달 */}
      <ApiKeyModal
        open={apiKeyModalOpen}
        apiKey={apiKey}
        isMemoryOnly={isMemoryOnlyApiKey}
        onClose={() => setApiKeyModalOpen(false)}
        onSaveApiKey={setApiKey}
        onClearApiKey={clearApiKey}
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
