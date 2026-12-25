import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  AiCrossCheckResult,
  AttendanceAlert,
  AttendanceAuditResult,
  EvidenceDocItem,
  RawAttendanceRow,
  SchoolAttendPolicy,
} from '../types/attendance';
import { parseNeisAttendanceCsv } from '../services/csv/neisCsvParser';
import { anonymizeAttendanceRows } from '../services/privacy/classRosterAnonymizer';
import { runAttendanceRuleEngine } from '../services/rules/attendanceRuleEngine';
import {
  DEFAULT_SCHOOL_POLICY,
  SAMPLE_CLASS_28_CSV,
  createSampleEvidenceDocs,
} from '../services/sampleData';
import {
  getStoredGeminiApiKey,
  setStoredGeminiApiKey,
} from '../services/gemini/geminiClient';
import {
  runStage1BatchEvidenceOcr,
  runStage2CrossCheckWithCodeExecution,
} from '../services/gemini/evidenceOcrPipeline';
import {
  listSavedCheckpointMonths,
  loadMonthlyCheckpoint,
  saveMonthlyCheckpoint,
} from '../services/storage/attendDb';
import { downloadAttendReportHwpx } from '../services/export/attendReportHwpxBuilder';
import { downloadReidentifiedAuditCsv } from '../services/export/csvExporter';

export interface AiRunProgress {
  running: boolean;
  stage: 'idle' | 'stage1_ocr' | 'stage2_crosscheck';
  message: string;
  percent: number;
  error: string | null;
}

export function useAttendanceAudit() {
  const [policy, setPolicy] = useState<SchoolAttendPolicy>(DEFAULT_SCHOOL_POLICY);
  const [rawRows, setRawRows] = useState<RawAttendanceRow[]>(() => {
    return parseNeisAttendanceCsv(SAMPLE_CLASS_28_CSV).rows;
  });
  const [evidenceDocs, setEvidenceDocs] = useState<EvidenceDocItem[]>(() =>
    createSampleEvidenceDocs(),
  );
  const [resolvedAlertIds, setResolvedAlertIds] = useState<string[]>([]);
  const [aiCrossCheck, setAiCrossCheck] = useState<AiCrossCheckResult | null>(null);
  const [apiKey, setApiKeyState] = useState<string>(() => getStoredGeminiApiKey());
  const [offlineMode, setOfflineMode] = useState<boolean>(() => !getStoredGeminiApiKey());
  const [showRealNames, setShowRealNames] = useState<boolean>(true);
  const [savedMonths, setSavedMonths] = useState<string[]>([]);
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
    const timer = window.setTimeout(() => setToast(null), 3600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // IndexedDB 초기 복원
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const months = await listSavedCheckpointMonths();
        if (!active) return;
        setSavedMonths(months);
        const existing = await loadMonthlyCheckpoint(DEFAULT_SCHOOL_POLICY.targetYearMonth);
        if (!active) return;
        if (existing && existing.rawRows.length > 0) {
          setPolicy(existing.policy);
          setRawRows(existing.rawRows);
          setEvidenceDocs(existing.evidenceDocs);
          setResolvedAlertIds(existing.resolvedAlertIds ?? []);
          setAiCrossCheck(existing.aiCrossCheck ?? null);
        }
      } catch {
        // IndexedDB 불가 환경에서도 로컬 메모리 모드로 정상 동작
      } finally {
        if (active) setHydrated(true);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  // 변경 시 IndexedDB 자동 체크포인트 저장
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
          aiCrossCheck,
          updatedAt: new Date().toISOString(),
        });
        const months = await listSavedCheckpointMonths();
        setSavedMonths(months);
      } catch {
        // ignore
      }
    }, 500);
    return () => window.clearTimeout(timer);
  }, [hydrated, policy, rawRows, evidenceDocs, resolvedAlertIds, aiCrossCheck]);

  // Zero-PII 로컬 익명화
  const { roster, events } = useMemo(() => anonymizeAttendanceRows(rawRows), [rawRows]);

  // Layer 1 결정론적 출결 규칙 엔진 + Stage 2 AI 교차검산 결과 병합
  const audit: AttendanceAuditResult = useMemo(() => {
    const base = runAttendanceRuleEngine(events, evidenceDocs, policy, roster.orderedAnonIds);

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
  }, [events, evidenceDocs, policy, roster.orderedAnonIds, resolvedAlertIds, aiCrossCheck]);

  const setApiKey = useCallback((nextKey: string) => {
    setApiKeyState(nextKey);
    setStoredGeminiApiKey(nextKey);
    if (nextKey.trim()) {
      setOfflineMode(false);
    }
  }, []);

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

  const importCsvText = useCallback(
    (csvText: string, fileName?: string) => {
      const outcome = parseNeisAttendanceCsv(csvText);
      if (outcome.rows.length === 0) {
        showToast('CSV에서 유효한 출결 행을 찾지 못했습니다. 열 헤더(번호, 성명, 일자, 출결유형)를 확인해 주세요.', 'error');
        return false;
      }
      setRawRows(outcome.rows);
      setCsvWarnings(outcome.warnings);
      setResolvedAlertIds([]);
      setAiCrossCheck(null);
      if (outcome.detectedYearMonth) {
        setPolicy((prev) => ({ ...prev, targetYearMonth: outcome.detectedYearMonth! }));
      }
      showToast(
        `${fileName ? `[${fileName}] ` : ''}총 ${outcome.rows.length}건의 출결 기록을 로컬 익명화하여 불러왔습니다.`,
        'success',
      );
      return true;
    },
    [showToast],
  );

  const loadSample28Class = useCallback(() => {
    const outcome = parseNeisAttendanceCsv(SAMPLE_CLASS_28_CSV);
    setPolicy(DEFAULT_SCHOOL_POLICY);
    setRawRows(outcome.rows);
    setEvidenceDocs(createSampleEvidenceDocs());
    setResolvedAlertIds([]);
    setAiCrossCheck(null);
    setCsvWarnings([]);
    showToast('28명 학급 모의 출결 데이터와 샘플 마스킹 증빙 3건을 불러왔습니다.', 'success');
  }, [showToast]);

  const switchCheckpointMonth = useCallback(
    async (yearMonth: string) => {
      const saved = await loadMonthlyCheckpoint(yearMonth);
      if (saved) {
        setPolicy(saved.policy);
        setRawRows(saved.rawRows);
        setEvidenceDocs(saved.evidenceDocs);
        setResolvedAlertIds(saved.resolvedAlertIds ?? []);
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

  const markFieldTripDocSubmitted = useCallback(
    (eventId: string, field: 'hasApplicationDoc' | 'hasReportDoc', value: boolean) => {
      setRawRows((prev) =>
        prev.map((row) => (row.id === eventId ? { ...row, [field]: value } : row)),
      );
    },
    [],
  );

  const addEvidenceDoc = useCallback(
    (doc: EvidenceDocItem) => {
      setEvidenceDocs((prev) => [doc, ...prev]);
      showToast(`🔒 개인정보 마스킹 완료된 증빙 [${doc.fileName}]을 추가했습니다.`, 'success');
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
      showToast('현재 [오프라인 단독 모드]입니다. AI 검산을 실행하려면 API 키 입력 후 AI 모드를 활성화해 주세요.', 'info');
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
      const updatedDocs = await runStage1BatchEvidenceOcr(
        apiKey,
        evidenceDocs,
        roster,
        (stage, message, percent) => {
          setAiProgress({ running: true, stage, message, percent, error: null });
        },
      );
      setEvidenceDocs(updatedDocs);

      const crossCheck = await runStage2CrossCheckWithCodeExecution(
        apiKey,
        events,
        updatedDocs,
        policy,
        roster,
        (stage, message, percent) => {
          setAiProgress({ running: true, stage, message, percent, error: null });
        },
      );
      setAiCrossCheck(crossCheck);
      setAiProgress({
        running: false,
        stage: 'idle',
        message: 'Gemini 3.5 Flash-Lite 2단계 증빙 OCR 및 교차 검산 완료',
        percent: 100,
        error: null,
      });
      showToast('Gemini 3.5 Flash-Lite 배치 OCR 및 Code Execution 교차 검산이 완료되었습니다.', 'success');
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
      const msg = err instanceof Error ? err.message : 'HWPX 생성 오류';
      showToast(msg, 'error');
    }
  }, [policy, audit, roster, showToast]);

  const exportCsv = useCallback(() => {
    try {
      const fileName = downloadReidentifiedAuditCsv(policy, audit, roster);
      showToast(`실명 재결합 CSV [${fileName}] 내보내기를 완료했습니다.`, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'CSV 생성 오류';
      showToast(msg, 'error');
    }
  }, [policy, audit, roster, showToast]);

  return {
    policy,
    rawRows,
    roster,
    events,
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
  };
}
