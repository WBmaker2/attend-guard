import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  AiCrossCheckResult,
  AnnualLedgerSummary,
  AttendanceAlert,
  AttendanceAuditResult,
  BaseRosterStudent,
  CustomSymbolMapping,
  EvidenceDocItem,
  NoticeTone,
  RawAttendanceRow,
  SchoolAttendPolicy,
} from '../types/attendance';
import {
  decodeKoreanFile,
  loadCustomSymbolMappings,
  parseNeisAttendanceCsv,
  parseNeisAttendanceGrid,
  saveCustomSymbolMappings,
} from '../services/csv/neisCsvParser';
import {
  downloadNeisExcelTemplate,
  parseNeisExcelFile,
} from '../services/csv/neisExcelParser';
import {
  anonymizeAttendanceRows,
  loadStoredBaseRoster,
  saveStoredBaseRoster,
} from '../services/privacy/classRosterAnonymizer';
import { runAttendanceRuleEngine } from '../services/rules/attendanceRuleEngine';
import {
  buildAnnualLedgerSummary,
  computePriorFieldTripDaysByAnonId,
} from '../services/rules/annualAccumulator';
import {
  DEFAULT_SCHOOL_POLICY,
  SAMPLE_CLASS_28_CSV,
  createSampleEvidenceDocs,
} from '../services/sampleData';
import {
  clearStoredGeminiApiKey,
  getStoredGeminiApiKey,
  setStoredGeminiApiKey,
} from '../services/gemini/geminiClient';
import {
  getOcrBatchPreflightSummary,
  runStage1BatchEvidenceOcr,
  runStage2CrossCheckWithCodeExecution,
} from '../services/gemini/evidenceOcrPipeline';
import {
  listSavedCheckpointMonths,
  loadAllMonthlyCheckpoints,
  loadMonthlyCheckpoint,
  replaceAllMonthlyCheckpoints,
  saveMonthlyCheckpoint,
  type MonthlyCheckpointRecord,
} from '../services/storage/attendDb';
import {
  decryptCheckpointsBackup,
  downloadEncryptedBackupFile,
} from '../services/storage/encryptedBackup';
import { downloadAttendReportHwpx } from '../services/export/attendReportHwpxBuilder';
import { downloadReidentifiedAuditCsv } from '../services/export/csvExporter';
import { downloadClosingPackageZip } from '../services/export/closingPackageZipBuilder';

export interface AiRunProgress {
  running: boolean;
  stage: 'idle' | 'stage1_ocr' | 'stage2_crosscheck';
  message: string;
  percent: number;
  error: string | null;
}

export function useAttendanceAudit() {
  const [policy, setPolicy] = useState<SchoolAttendPolicy>(DEFAULT_SCHOOL_POLICY);
  const [baseRoster, setBaseRosterState] = useState<BaseRosterStudent[]>(() =>
    loadStoredBaseRoster(),
  );
  const [customSymbolMappings, setCustomSymbolMappingsState] = useState<CustomSymbolMapping[]>(
    () => loadCustomSymbolMappings(),
  );
  const [unknownSymbols, setUnknownSymbols] = useState<string[]>([]);
  const [lastImportedGrid, setLastImportedGrid] = useState<string[][] | null>(null);

  const [rawRows, setRawRows] = useState<RawAttendanceRow[]>(() => {
    return parseNeisAttendanceCsv(SAMPLE_CLASS_28_CSV).rows;
  });
  const [evidenceDocs, setEvidenceDocs] = useState<EvidenceDocItem[]>(() =>
    createSampleEvidenceDocs(),
  );
  const [resolvedAlertIds, setResolvedAlertIds] = useState<string[]>([]);
  const [sentNoticesByAlertId, setSentNoticesByAlertId] = useState<Record<string, string>>({});
  const [noticeTone, setNoticeTone] = useState<NoticeTone>('warm');
  const [aiCrossCheck, setAiCrossCheck] = useState<AiCrossCheckResult | null>(null);
  const [apiKey, setApiKeyState] = useState<string>(() => getStoredGeminiApiKey());
  const [isMemoryOnlyApiKey, setIsMemoryOnlyApiKey] = useState<boolean>(false);
  const [offlineMode, setOfflineMode] = useState<boolean>(() => !getStoredGeminiApiKey());
  const [showRealNames, setShowRealNames] = useState<boolean>(true);
  const [savedMonths, setSavedMonths] = useState<string[]>([]);
  const [allCheckpoints, setAllCheckpoints] = useState<MonthlyCheckpointRecord[]>([]);
  const [csvWarnings, setCsvWarnings] = useState<string[]>([]);
  const [toast, setToast] = useState<{ message: string; tone: 'success' | 'info' | 'error' } | null>(
    null,
  );
  const [aiProgress, setAiProgress] = useState<AiRunProgress>({
    running: false,
    stage: 'idle',
    message: '',
    percent: 0,
    error: null,
  });
  const [hydrated, setHydrated] = useState(false);

  const showToast = useCallback(
    (message: string, tone: 'success' | 'info' | 'error' = 'info') => {
      setToast({ message, tone });
    },
    [],
  );

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3800);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const refreshCheckpointIndex = useCallback(async () => {
    try {
      const [months, all] = await Promise.all([
        listSavedCheckpointMonths(),
        loadAllMonthlyCheckpoints(),
      ]);
      setSavedMonths(months);
      setAllCheckpoints(all);
    } catch {
      // ignore IndexedDB errors
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [months, all, existing] = await Promise.all([
          listSavedCheckpointMonths(),
          loadAllMonthlyCheckpoints(),
          loadMonthlyCheckpoint(DEFAULT_SCHOOL_POLICY.targetYearMonth),
        ]);
        if (!active) return;
        setSavedMonths(months);
        setAllCheckpoints(all);
        if (existing && existing.rawRows.length > 0) {
          setPolicy({ ...DEFAULT_SCHOOL_POLICY, ...existing.policy });
          setRawRows(existing.rawRows);
          setEvidenceDocs(existing.evidenceDocs);
          setResolvedAlertIds(existing.resolvedAlertIds ?? []);
          setSentNoticesByAlertId(existing.sentNoticesByAlertId ?? {});
          setAiCrossCheck(existing.aiCrossCheck ?? null);
        }
      } catch {
        // fallback to memory state
      } finally {
        if (active) setHydrated(true);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    const timer = window.setTimeout(async () => {
      try {
        await saveMonthlyCheckpoint({
          yearMonth: policy.targetYearMonth,
          policy,
          rawRows,
          evidenceDocs,
          resolvedAlertIds,
          sentNoticesByAlertId,
          aiCrossCheck,
          updatedAt: new Date().toISOString(),
        });
        await refreshCheckpointIndex();
      } catch {
        // ignore
      }
    }, 450);
    return () => window.clearTimeout(timer);
  }, [
    hydrated,
    policy,
    rawRows,
    evidenceDocs,
    resolvedAlertIds,
    sentNoticesByAlertId,
    aiCrossCheck,
    refreshCheckpointIndex,
  ]);

  const { roster, events } = useMemo(
    () => anonymizeAttendanceRows(rawRows, baseRoster),
    [rawRows, baseRoster],
  );

  const annualPriorFieldTripByAnonId = useMemo(
    () => computePriorFieldTripDaysByAnonId(allCheckpoints, policy.targetYearMonth, roster),
    [allCheckpoints, policy.targetYearMonth, roster],
  );

  const annualLedger: AnnualLedgerSummary = useMemo(
    () => buildAnnualLedgerSummary(allCheckpoints, policy, rawRows, roster),
    [allCheckpoints, policy, rawRows, roster],
  );

  const ocrPreflight = useMemo(() => getOcrBatchPreflightSummary(evidenceDocs), [evidenceDocs]);

  const audit: AttendanceAuditResult = useMemo(() => {
    const base = runAttendanceRuleEngine(events, evidenceDocs, policy, roster.orderedAnonIds, {
      annualPriorFieldTripByAnonId,
    });

    const resolvedSet = new Set(resolvedAlertIds);
    const mergedAlerts: AttendanceAlert[] = base.alerts.map((alert) => ({
      ...alert,
      resolved: resolvedSet.has(alert.id),
      aiSuggestedNotice: aiCrossCheck?.noticeTemplatesByAnonId[alert.anonId] ?? alert.aiSuggestedNotice,
    }));

    if (aiCrossCheck) {
      aiCrossCheck.findings.forEach((finding, idx) => {
        const aiId = `ai-finding-${finding.anonId}-${finding.findingType}-${idx}`;
        const alreadyCovered = mergedAlerts.some(
          (a) =>
            a.anonId === finding.anonId &&
            a.dateRange === finding.dateRange &&
            a.requiredDocLabel === finding.requiredDocLabel,
        );
        if (!alreadyCovered) {
          mergedAlerts.push({
            id: aiId,
            anonId: finding.anonId,
            severity: finding.severity,
            type:
              finding.findingType === 'DATE_MISMATCH'
                ? 'DATE_MISMATCH_WITH_EVIDENCE'
                : finding.findingType === 'SIGNATURE_MISSING'
                  ? 'SIGNATURE_OR_STAMP_MISSING'
                  : finding.findingType === 'QUOTA_RISK'
                    ? 'FIELD_TRIP_NEAR_LIMIT'
                    : 'RECOGNIZED_EVIDENCE_REQUIRED',
            title: `[AI 교차검산] ${finding.summary}`,
            description: `${finding.dateRange} · 필수 조치: ${finding.requiredDocLabel}`,
            dateRange: finding.dateRange,
            requiredDocLabel: finding.requiredDocLabel,
            resolved: resolvedSet.has(aiId),
            aiSuggestedNotice: finding.politeParentNoticeTemplate,
            source: 'ai_crosscheck',
          });
        }
      });
    }

    const severityRank = { critical: 0, warning: 1, info: 2 };
    mergedAlerts.sort((a, b) => {
      if (a.resolved !== b.resolved) return a.resolved ? 1 : -1;
      const diff = severityRank[a.severity] - severityRank[b.severity];
      if (diff !== 0) return diff;
      return a.anonId.localeCompare(b.anonId, 'ko');
    });

    const unresolvedCount = mergedAlerts.filter((a) => !a.resolved).length;
    const totalCheckPoints = Math.max(
      1,
      base.evidenceChecklist.length + base.fieldTripSummaries.length + 2,
    );
    const readinessPercent =
      events.length === 0
        ? 100
        : unresolvedCount === 0
          ? 100
          : Math.max(
              15,
              Math.min(
                99,
                Math.round(((totalCheckPoints - unresolvedCount * 0.55) / totalCheckPoints) * 100),
              ),
            );

    return {
      ...base,
      readinessPercent,
      alerts: mergedAlerts,
      kpi: {
        ...base.kpi,
        readinessPercent,
      },
    };
  }, [
    events,
    evidenceDocs,
    policy,
    roster.orderedAnonIds,
    annualPriorFieldTripByAnonId,
    resolvedAlertIds,
    aiCrossCheck,
  ]);

  const setApiKey = useCallback(
    (nextKey: string, doNotPersistOnPublicPc = false) => {
      const trimmed = nextKey.trim();
      setApiKeyState(trimmed);
      setIsMemoryOnlyApiKey(doNotPersistOnPublicPc);

      if (!trimmed) {
        clearStoredGeminiApiKey();
        setOfflineMode(true);
        showToast('API 키를 제거하고 오프라인 모드로 전환했습니다.', 'info');
        return;
      }

      if (doNotPersistOnPublicPc) {
        clearStoredGeminiApiKey();
        setOfflineMode(false);
        showToast(
          '공용 PC 임시 모드로 API 키를 적용했습니다. 브라우저에 저장되지 않으며 창을 닫으면 삭제됩니다.',
          'success',
        );
      } else {
        setStoredGeminiApiKey(trimmed);
        setOfflineMode(false);
        showToast('Gemini API 키를 로컬 브라우저에 저장하고 AI 모드를 활성화했습니다.', 'success');
      }
    },
    [showToast],
  );

  const clearApiKey = useCallback(() => {
    setApiKeyState('');
    setIsMemoryOnlyApiKey(false);
    clearStoredGeminiApiKey();
    setOfflineMode(true);
    showToast('저장된 Gemini API 키를 삭제했습니다.', 'info');
  }, [showToast]);

  const saveBaseRoster = useCallback(
    (nextRoster: BaseRosterStudent[]) => {
      setBaseRosterState(nextRoster);
      saveStoredBaseRoster(nextRoster);
      showToast(`고정 학급 명단 ${nextRoster.length}명(개근 포함)을 저장했습니다.`, 'success');
    },
    [showToast],
  );

  const saveAndApplyCustomSymbolMappings = useCallback(
    (nextMappings: CustomSymbolMapping[]) => {
      setCustomSymbolMappingsState(nextMappings);
      saveCustomSymbolMappings(nextMappings);
      setUnknownSymbols([]);
      if (lastImportedGrid) {
        const reparsed = parseNeisAttendanceGrid(
          lastImportedGrid,
          policy.targetYearMonth,
          nextMappings,
        );
        if (reparsed.rows.length > 0) {
          setRawRows(reparsed.rows);
          showToast(`커스텀 기호 매핑을 적용해 ${reparsed.rows.length}건을 재파싱했습니다.`, 'success');
          return;
        }
      }
      showToast(`나이스 커스텀 기호 매핑 ${nextMappings.length}건을 저장했습니다.`, 'success');
    },
    [lastImportedGrid, policy.targetYearMonth, showToast],
  );

  const updatePolicy = useCallback((patch: Partial<SchoolAttendPolicy>) => {
    setPolicy((prev) => ({ ...prev, ...patch }));
  }, []);

  const addDiscretionaryHoliday = useCallback((dateStr: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return;
    setPolicy((prev) => {
      if (prev.discretionaryHolidays.includes(dateStr)) return prev;
      return {
        ...prev,
        discretionaryHolidays: [...prev.discretionaryHolidays, dateStr].sort(),
      };
    });
  }, []);

  const removeDiscretionaryHoliday = useCallback((dateStr: string) => {
    setPolicy((prev) => ({
      ...prev,
      discretionaryHolidays: prev.discretionaryHolidays.filter((d) => d !== dateStr),
    }));
  }, []);

  const applyParsedOutcome = useCallback(
    (
      outcome: ReturnType<typeof parseNeisAttendanceCsv>,
      sourceLabel: string,
    ): { ok: boolean; unknownSymbols: string[] } => {
      if (outcome.rows.length === 0) {
        showToast(
          outcome.warnings[0] ||
            '유효한 출결 행을 찾지 못했습니다. 엑셀(.xlsx/.xls) 또는 CSV 열 헤더를 확인해 주세요.',
          'error',
        );
        return { ok: false, unknownSymbols: [] };
      }
      setRawRows(outcome.rows);
      setCsvWarnings(outcome.warnings);
      setUnknownSymbols(outcome.unknownSymbols);
      if (outcome.rawGrid) setLastImportedGrid(outcome.rawGrid);
      setResolvedAlertIds([]);
      setSentNoticesByAlertId({});
      setAiCrossCheck(null);
      if (outcome.detectedYearMonth) {
        setPolicy((prev) => ({ ...prev, targetYearMonth: outcome.detectedYearMonth! }));
      }
      const formatLabel = outcome.detectedFormat === 'matrix' ? '1~31일 월간표' : '행 단위 출결표';
      showToast(
        `${sourceLabel} (${formatLabel})에서 총 ${outcome.rows.length}건의 출결 기록을 로컬 익명화하여 불러왔습니다.`,
        'success',
      );
      return { ok: true, unknownSymbols: outcome.unknownSymbols };
    },
    [showToast],
  );

  const importAttendanceFile = useCallback(
    async (file: File) => {
      const lower = file.name.toLowerCase();
      try {
        if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) {
          const outcome = await parseNeisExcelFile(
            file,
            policy.targetYearMonth,
            customSymbolMappings,
          );
          return applyParsedOutcome(outcome, `[${file.name}]`);
        }
        const decodedText = await decodeKoreanFile(file);
        const outcome = parseNeisAttendanceCsv(
          decodedText,
          policy.targetYearMonth,
          customSymbolMappings,
        );
        return applyParsedOutcome(outcome, `[${file.name}]`);
      } catch (err) {
        const msg = err instanceof Error ? err.message : '파일을 파싱하는 중 오류가 발생했습니다.';
        showToast(msg, 'error');
        return { ok: false, unknownSymbols: [] };
      }
    },
    [policy.targetYearMonth, customSymbolMappings, applyParsedOutcome, showToast],
  );

  const importClipboardText = useCallback(
    (text: string) => {
      const outcome = parseNeisAttendanceCsv(text, policy.targetYearMonth, customSymbolMappings);
      return applyParsedOutcome(outcome, '붙여넣기 표');
    },
    [policy.targetYearMonth, customSymbolMappings, applyParsedOutcome],
  );

  const downloadExcelTemplate = useCallback(async () => {
    try {
      const fileName = await downloadNeisExcelTemplate(policy.targetYearMonth);
      showToast(`나이스 호환 엑셀 양식 [${fileName}]을 내려받았습니다.`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '엑셀 양식 생성 실패', 'error');
    }
  }, [policy.targetYearMonth, showToast]);

  const saveAttendanceRow = useCallback(
    (row: RawAttendanceRow, isEdit: boolean) => {
      setRawRows((prev) =>
        isEdit ? prev.map((r) => (r.id === row.id ? row : r)) : [row, ...prev],
      );
      showToast(
        isEdit
          ? `${row.studentNumber}번 ${row.studentName} 학생의 출결 기록을 수정했습니다.`
          : `${row.studentNumber}번 ${row.studentName} 학생의 출결 기록을 추가했습니다.`,
        'success',
      );
    },
    [showToast],
  );

  const deleteAttendanceRow = useCallback(
    (rowId: string) => {
      setRawRows((prev) => prev.filter((r) => r.id !== rowId));
      showToast('출결 기록 1건을 삭제했습니다.', 'info');
    },
    [showToast],
  );

  const loadSample28Class = useCallback(() => {
    const outcome = parseNeisAttendanceCsv(SAMPLE_CLASS_28_CSV);
    setPolicy(DEFAULT_SCHOOL_POLICY);
    setRawRows(outcome.rows);
    setEvidenceDocs(createSampleEvidenceDocs());
    setResolvedAlertIds([]);
    setSentNoticesByAlertId({});
    setAiCrossCheck(null);
    setCsvWarnings([]);
    setUnknownSymbols([]);
    showToast('초등 28명 학급 모의 출결 데이터와 샘플 마스킹 증빙 3건을 불러왔습니다.', 'success');
  }, [showToast]);

  const switchCheckpointMonth = useCallback(
    async (yearMonth: string) => {
      const saved = await loadMonthlyCheckpoint(yearMonth);
      if (saved) {
        setPolicy({ ...DEFAULT_SCHOOL_POLICY, ...saved.policy });
        setRawRows(saved.rawRows);
        setEvidenceDocs(saved.evidenceDocs);
        setResolvedAlertIds(saved.resolvedAlertIds ?? []);
        setSentNoticesByAlertId(saved.sentNoticesByAlertId ?? {});
        setAiCrossCheck(saved.aiCrossCheck ?? null);
        showToast(`${yearMonth} 저장 체크포인트를 복원했습니다.`, 'info');
      } else {
        setPolicy((prev) => ({ ...prev, targetYearMonth: yearMonth }));
      }
    },
    [showToast],
  );

  const toggleAlertResolved = useCallback((alertId: string) => {
    setResolvedAlertIds((prev) =>
      prev.includes(alertId) ? prev.filter((id) => id !== alertId) : [...prev, alertId],
    );
  }, []);

  const markNoticeSent = useCallback((alertId: string) => {
    const now = new Date();
    const stamp = `${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    setSentNoticesByAlertId((prev) => ({ ...prev, [alertId]: stamp }));
  }, []);

  const markFieldTripDocSubmitted = useCallback(
    (eventId: string, field: 'hasApplicationDoc' | 'hasReportDoc', value: boolean) => {
      setRawRows((prev) =>
        prev.map((row) => (row.id === eventId ? { ...row, [field]: value } : row)),
      );
    },
    [],
  );

  const addEvidenceDocs = useCallback(
    (docs: EvidenceDocItem[]) => {
      setEvidenceDocs((prev) => [...docs, ...prev]);
      showToast(`🔒 로컬 마스킹 완료된 증빙 ${docs.length}건을 등록했습니다.`, 'success');
    },
    [showToast],
  );

  const updateEvidenceDoc = useCallback(
    (docId: string, patch: Partial<EvidenceDocItem>) => {
      setEvidenceDocs((prev) =>
        prev.map((doc) => (doc.docId === docId ? { ...doc, ...patch } : doc)),
      );
    },
    [],
  );

  const removeEvidenceDoc = useCallback((docId: string) => {
    setEvidenceDocs((prev) => prev.filter((doc) => doc.docId !== docId));
  }, []);

  const runAiPipeline = useCallback(async () => {
    if (offlineMode) {
      showToast(
        '현재 [오프라인 단독 모드]입니다. AI 검산을 실행하려면 API 키 입력 후 AI 모드를 활성화해 주세요.',
        'info',
      );
      return;
    }
    if (!apiKey.trim()) {
      showToast('Google AI Studio API 키를 먼저 입력해 주세요.', 'error');
      return;
    }

    setAiProgress({
      running: true,
      stage: 'stage1_ocr',
      message: 'Zero-PII 페이로드 검증 및 Stage 1 준비 중...',
      percent: 10,
      error: null,
    });

    try {
      const stage1Result = await runStage1BatchEvidenceOcr(
        apiKey,
        evidenceDocs,
        roster,
        (stage, message, percent) => {
          setAiProgress({ running: true, stage, message, percent, error: null });
        },
      );
      setEvidenceDocs(stage1Result.docs);

      const crossCheck = await runStage2CrossCheckWithCodeExecution(
        apiKey,
        events,
        stage1Result.docs,
        policy,
        roster,
        (stage, message, percent) => {
          setAiProgress({ running: true, stage, message, percent, error: null });
        },
        stage1Result.skippedCount,
      );
      setAiCrossCheck(crossCheck);
      setAiProgress({
        running: false,
        stage: 'idle',
        message: 'Gemini 3.5 Flash-Lite 2단계 증빙 OCR 및 교차 검산 완료',
        percent: 100,
        error: null,
      });
      showToast('Gemini 3.5 Flash-Lite 증빙 OCR 및 Code Execution 교차 검산이 완료되었습니다.', 'success');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'AI 검산 중 오류가 발생했습니다.';
      setAiProgress({
        running: false,
        stage: 'idle',
        message: '',
        percent: 0,
        error: message,
      });
      showToast(`AI 검산 실패: ${message}`, 'error');
    }
  }, [offlineMode, apiKey, evidenceDocs, roster, events, policy, showToast]);

  const exportHwpx = useCallback(async () => {
    try {
      const fileName = await downloadAttendReportHwpx(policy, audit, roster);
      showToast(`월말 출결 점검표 [${fileName}] 생성을 완료했습니다.`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'HWPX 생성 오류', 'error');
    }
  }, [policy, audit, roster, showToast]);

  const exportCsv = useCallback(() => {
    try {
      const fileName = downloadReidentifiedAuditCsv(policy, audit, roster);
      showToast(`실명 재결합 CSV [${fileName}] 내보내기를 완료했습니다.`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'CSV 생성 오류', 'error');
    }
  }, [policy, audit, roster, showToast]);

  const exportClosingZip = useCallback(async () => {
    try {
      const fileName = await downloadClosingPackageZip(
        policy,
        audit,
        roster,
        evidenceDocs,
        noticeTone,
      );
      showToast(`감사 대비 마감 패키지 [${fileName}] (HWPX+CSV+증빙철+안내문)를 생성했습니다.`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '마감 ZIP 생성 오류', 'error');
    }
  }, [policy, audit, roster, evidenceDocs, noticeTone, showToast]);

  const exportEncryptedBackup = useCallback(
    async (passphrase: string): Promise<boolean> => {
      const currentRecord: MonthlyCheckpointRecord = {
        yearMonth: policy.targetYearMonth,
        policy,
        rawRows,
        evidenceDocs,
        resolvedAlertIds,
        sentNoticesByAlertId,
        aiCrossCheck,
        updatedAt: new Date().toISOString(),
      };
      const mergedMap = new Map<string, MonthlyCheckpointRecord>();
      for (const cp of allCheckpoints) mergedMap.set(cp.yearMonth, cp);
      mergedMap.set(currentRecord.yearMonth, currentRecord);

      const fileName = await downloadEncryptedBackupFile(
        Array.from(mergedMap.values()),
        passphrase,
        `${policy.gradeClass}_${policy.targetYearMonth}`,
      );
      showToast(`암호화 백업 파일 [${fileName}]을 안전하게 내려받았습니다.`, 'success');
      return true;
    },
    [
      policy,
      rawRows,
      evidenceDocs,
      resolvedAlertIds,
      sentNoticesByAlertId,
      aiCrossCheck,
      allCheckpoints,
      showToast,
    ],
  );

  const restoreEncryptedBackup = useCallback(
    async (fileText: string, passphrase: string): Promise<boolean> => {
      const records = await decryptCheckpointsBackup(fileText, passphrase);
      if (records.length === 0) {
        throw new Error('복원할 월별 출결 데이터가 비어 있습니다.');
      }
      await replaceAllMonthlyCheckpoints(records);
      await refreshCheckpointIndex();
      const latest = records.slice().sort((a, b) => b.yearMonth.localeCompare(a.yearMonth))[0];
      setPolicy({ ...DEFAULT_SCHOOL_POLICY, ...latest.policy });
      setRawRows(latest.rawRows);
      setEvidenceDocs(latest.evidenceDocs);
      setResolvedAlertIds(latest.resolvedAlertIds ?? []);
      setSentNoticesByAlertId(latest.sentNoticesByAlertId ?? {});
      setAiCrossCheck(latest.aiCrossCheck ?? null);
      showToast(`총 ${records.length}개월 체크포인트를 암호화 백업에서 복원했습니다.`, 'success');
      return true;
    },
    [refreshCheckpointIndex, showToast],
  );

  return {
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
  };
}
