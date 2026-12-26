import { useEffect, useId, useRef, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  FlaskConical,
  KeyRound,
  Loader2,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import {
  GEMINI_MODEL,
  GOOGLE_AI_STUDIO_API_KEY_URL,
  testGeminiApiKey,
  type ApiKeyTestResult,
} from '../services/gemini/geminiClient';

interface ApiKeyModalProps {
  open: boolean;
  apiKey: string;
  isMemoryOnly: boolean;
  onClose: () => void;
  onSaveApiKey: (nextKey: string, doNotPersistOnPublicPc: boolean) => void;
  onClearApiKey: () => void;
}

export function ApiKeyModal({
  open,
  apiKey,
  isMemoryOnly,
  onClose,
  onSaveApiKey,
  onClearApiKey,
}: ApiKeyModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  const [draftKey, setDraftKey] = useState(apiKey);
  const [showPlainKey, setShowPlainKey] = useState(false);
  const [doNotPersist, setDoNotPersist] = useState(isMemoryOnly);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<ApiKeyTestResult | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    else if (!open && dialog.open) dialog.close();
  }, [open]);

  // Safari 등 closedBy 미지원 브라우저용 외부 클릭 경량 폴백
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || 'closedBy' in HTMLDialogElement.prototype) return;

    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    let pressedOutside = false;
    const onDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) dialog.close();
    };
    dialog.addEventListener('pointerdown', onDown);
    dialog.addEventListener('pointerup', onUp);
    return () => {
      dialog.removeEventListener('pointerdown', onDown);
      dialog.removeEventListener('pointerup', onUp);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    setDraftKey(apiKey);
    setDoNotPersist(isMemoryOnly);
    setShowPlainKey(false);
    setTestResult(null);
  }, [open, apiKey, isMemoryOnly]);

  const handleTestKey = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const result = await testGeminiApiKey(draftKey);
      setTestResult(result);
    } finally {
      setTesting(false);
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveApiKey(draftKey, doNotPersist);
    onClose();
  };

  const handleDeleteKey = () => {
    setDraftKey('');
    setTestResult(null);
    onClearApiKey();
    onClose();
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      {...({ closedby: 'any' } as Record<string, string>)}
      onClose={() => {
        if (dialogRef.current) dialogRef.current.returnValue = '';
        onClose();
      }}
      className="m-auto w-[min(95vw,560px)] rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl"
    >
      {/* 헤더 */}
      <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-xs">
            <KeyRound className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h1 id={titleId} className="text-base font-bold text-slate-900">
              Gemini API 키 설정 (BYOK)
            </h1>
            <p className="text-xs text-slate-500">
              증빙 배치 OCR 및 Code Execution 교차 검산에 사용됩니다 ({GEMINI_MODEL})
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="API 키 설정 창 닫기"
          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <form onSubmit={handleSave} className="space-y-4 p-5 text-xs">
        {/* API 키 발급 안내 배너 */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-indigo-200 bg-indigo-50/70 p-3.5">
          <div className="min-w-0 flex-1">
            <p className="font-bold text-indigo-950">아직 Gemini API 키가 없으신가요?</p>
            <p className="mt-0.5 text-[11px] leading-relaxed text-indigo-800">
              Google AI Studio에서 무료 API 키를 발급받아 바로 연결할 수 있습니다. 키 없이도 오프라인 출결 점검은 100% 동작합니다.
            </p>
          </div>
          <a
            href={GOOGLE_AI_STUDIO_API_KEY_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex flex-none items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-indigo-700"
          >
            API 키 발급받기
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        </div>

        {/* API 키 입력 & 테스트 */}
        <div>
          <label htmlFor="ag-gemini-api-key-input" className="block font-semibold text-slate-700">
            Google AI Studio API 키
          </label>
          <div className="mt-1.5 flex gap-2">
            <div className="relative flex-1">
              <input
                id="ag-gemini-api-key-input"
                type={showPlainKey ? 'text' : 'password'}
                value={draftKey}
                onChange={(e) => {
                  setDraftKey(e.target.value);
                  setTestResult(null);
                }}
                placeholder="AIzaSy..."
                autoComplete="off"
                spellCheck={false}
                className="w-full rounded-xl border border-slate-300 bg-slate-50 py-2.5 pr-9 pl-3 font-mono text-xs text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPlainKey((prev) => !prev)}
                aria-label={showPlainKey ? 'API 키 숨기기' : 'API 키 보기'}
                className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700"
              >
                {showPlainKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>

            <button
              type="button"
              disabled={testing || !draftKey.trim()}
              onClick={handleTestKey}
              className="inline-flex flex-none items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 font-semibold text-slate-800 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {testing ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-600" aria-hidden="true" />
                  테스트 중...
                </>
              ) : (
                <>
                  <FlaskConical className="h-3.5 w-3.5 text-indigo-600" aria-hidden="true" />
                  연결 테스트
                </>
              )}
            </button>
          </div>

          {/* 연결 테스트 결과 피드백 */}
          {testResult && (
            <div
              role="status"
              className={`mt-2.5 flex items-start gap-2 rounded-xl border px-3 py-2.5 text-xs ${
                testResult.ok
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  : 'border-rose-200 bg-rose-50 text-rose-900'
              }`}
            >
              {testResult.ok ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 flex-none text-emerald-600" aria-hidden="true" />
              ) : (
                <XCircle className="mt-0.5 h-4 w-4 flex-none text-rose-600" aria-hidden="true" />
              )}
              <span className="leading-relaxed font-medium">{testResult.message}</span>
            </div>
          )}
        </div>

        {/* 공용 PC 미저장 체크박스 */}
        <label
          className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3.5 transition ${
            doNotPersist
              ? 'border-amber-300 bg-amber-50/80'
              : 'border-slate-200 bg-slate-50/70 hover:border-slate-300'
          }`}
        >
          <input
            type="checkbox"
            checked={doNotPersist}
            onChange={(e) => setDoNotPersist(e.target.checked)}
            className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600"
          />
          <div>
            <span className="flex items-center gap-1 font-bold text-slate-900">
              <ShieldAlert className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
              공용 PC에서 키를 저장하지 않기 (현재 탭에서만 임시 사용)
            </span>
            <p className="mt-0.5 text-[11px] leading-relaxed text-slate-600">
              체크하면 브라우저 저장소(localStorage)에 키를 일체 기록하지 않고 메모리에만 보관합니다. 교무실 공용 컴퓨터 사용 시 권장하며, 창을 닫거나 새로고침하면 키가 즉시 삭제됩니다.
            </p>
          </div>
        </label>

        {/* Zero-PII 보안 안내 */}
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/60 px-3 py-2 text-[11px] text-emerald-900">
          <ShieldCheck className="h-4 w-4 flex-none text-emerald-600" aria-hidden="true" />
          <span>
            API 키는 별도 중계 서버 없이 브라우저에서 Google Gemini API로 직접 호출되며, 학생 실명·주민번호는 절대 전송되지 않습니다.
          </span>
        </div>

        {/* 하단 액션 바 */}
        <div className="flex items-center justify-between border-t border-slate-100 pt-3">
          {apiKey ? (
            <button
              type="button"
              onClick={handleDeleteKey}
              className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 font-semibold text-rose-700 hover:bg-rose-100"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              저장된 키 삭제
            </button>
          ) : (
            <span />
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 font-semibold text-slate-700 hover:bg-slate-50"
            >
              취소
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 font-semibold text-white shadow-xs hover:bg-indigo-700"
            >
              <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
              {doNotPersist ? '임시 적용 (미저장)' : '키 저장 및 적용'}
            </button>
          </div>
        </div>
      </form>
    </dialog>
  );
}
