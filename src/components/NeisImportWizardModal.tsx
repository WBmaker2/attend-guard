import { useEffect, useId, useRef, useState } from 'react';
import { Plus, Save, SlidersHorizontal, Trash2, X } from 'lucide-react';
import {
  ATTENDANCE_CATEGORY_LABELS,
  type AttendanceCategory,
  type CustomSymbolMapping,
} from '../types/attendance';

interface NeisImportWizardModalProps {
  open: boolean;
  mappings: CustomSymbolMapping[];
  detectedUnknownSymbols: string[];
  onClose: () => void;
  onSaveAndApply: (nextMappings: CustomSymbolMapping[]) => void;
}

export function NeisImportWizardModal({
  open,
  mappings,
  detectedUnknownSymbols,
  onClose,
  onSaveAndApply,
}: NeisImportWizardModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [draft, setDraft] = useState<CustomSymbolMapping[]>([]);
  const [newSymbol, setNewSymbol] = useState('');

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    else if (!open && dialog.open) dialog.close();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const merged = [...mappings];
    for (const sym of detectedUnknownSymbols) {
      if (!merged.some((m) => m.symbol === sym)) {
        merged.push({ symbol: sym, category: 'FIELD_TRIP', unitDays: 1.0 });
      }
    }
    setDraft(merged);
  }, [open, mappings, detectedUnknownSymbols]);

  const handleAddRow = () => {
    const sym = newSymbol.trim();
    if (!sym || draft.some((d) => d.symbol === sym)) return;
    setDraft((prev) => [...prev, { symbol: sym, category: 'FIELD_TRIP', unitDays: 1.0 }]);
    setNewSymbol('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveAndApply(draft);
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
      className="m-auto w-[min(95vw,600px)] rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl"
    >
      <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-amber-50 text-amber-700">
            <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h1 id={titleId} className="text-base font-bold text-slate-900">
              나이스(NEIS) 출결 기호 매핑 마법사
            </h1>
            <p className="text-xs text-slate-500">
              우리 학교 나이스 엑셀에 쓰이는 특수 기호(예: ◇, 체반, 공결 등)를 출결 유형에 연결하고 저장합니다.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="기호 매핑 마법사 닫기"
          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4 p-5 text-xs">
        <div className="rounded-xl bg-slate-50 p-3 text-[11px] text-slate-600">
          기본 내장 기호: <strong>○</strong>(출석), <strong>△</strong>(질병결석), <strong>×</strong>(미인정결석),{' '}
          <strong>◎</strong>(출석인정결석), <strong>★/체험</strong>(교외체험학습),{' '}
          <strong>질결·미결·인결·질지·미조</strong> 등은 자동 인식됩니다.
        </div>

        {detectedUnknownSymbols.length > 0 && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            방금 업로드한 파일에서 미등록 기호{' '}
            <strong>{detectedUnknownSymbols.join(', ')}</strong>가 감지되었습니다. 아래에서 유형을 지정한 뒤 저장하면 즉시 재파싱됩니다.
          </div>
        )}

        <div className="space-y-2 max-h-60 overflow-y-auto">
          {draft.length === 0 ? (
            <p className="py-4 text-center text-slate-400">
              등록된 커스텀 기호가 없습니다. 아래에서 새 기호를 추가해 보세요.
            </p>
          ) : (
            draft.map((item, idx) => (
              <div
                key={item.symbol}
                className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-2.5"
              >
                <span className="min-w-[72px] rounded-md bg-slate-100 px-2.5 py-1 text-center font-bold text-slate-900">
                  {item.symbol}
                </span>
                <select
                  value={item.category}
                  onChange={(e) =>
                    setDraft((prev) =>
                      prev.map((row, i) =>
                        i === idx
                          ? { ...row, category: e.target.value as AttendanceCategory }
                          : row,
                      ),
                    )
                  }
                  className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs"
                >
                  {(Object.keys(ATTENDANCE_CATEGORY_LABELS) as AttendanceCategory[]).map((cat) => (
                    <option key={cat} value={cat}>
                      {ATTENDANCE_CATEGORY_LABELS[cat]}
                    </option>
                  ))}
                </select>
                <select
                  value={item.unitDays}
                  onChange={(e) =>
                    setDraft((prev) =>
                      prev.map((row, i) =>
                        i === idx
                          ? { ...row, unitDays: Number(e.target.value) === 0.5 ? 0.5 : 1.0 }
                          : row,
                      ),
                    )
                  }
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs"
                >
                  <option value={1}>전일(1.0)</option>
                  <option value={0.5}>반일(0.5)</option>
                </select>
                <button
                  type="button"
                  onClick={() => setDraft((prev) => prev.filter((_, i) => i !== idx))}
                  aria-label={`${item.symbol} 삭제`}
                  className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))
          )}
        </div>

        <div className="flex gap-2">
          <input
            type="text"
            value={newSymbol}
            onChange={(e) => setNewSymbol(e.target.value)}
            placeholder="새 나이스 기호 입력 (예: 체반, 공결, ◇)"
            className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
          />
          <button
            type="button"
            onClick={handleAddRow}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-100"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            기호 추가
          </button>
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 bg-white px-4 py-2 font-semibold text-slate-700"
          >
            닫기
          </button>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 font-semibold text-white hover:bg-indigo-700"
          >
            <Save className="h-3.5 w-3.5" aria-hidden="true" />
            매핑 저장 및 적용
          </button>
        </div>
      </form>
    </dialog>
  );
}
