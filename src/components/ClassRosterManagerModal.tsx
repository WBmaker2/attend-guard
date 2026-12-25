import { useEffect, useId, useRef, useState } from 'react';
import { Save, Trash2, Users, X } from 'lucide-react';
import type { BaseRosterStudent } from '../types/attendance';
import { parseBaseRosterText } from '../services/privacy/classRosterAnonymizer';

interface ClassRosterManagerModalProps {
  open: boolean;
  baseRoster: BaseRosterStudent[];
  onClose: () => void;
  onSaveRoster: (nextRoster: BaseRosterStudent[]) => void;
}

export function ClassRosterManagerModal({
  open,
  baseRoster,
  onClose,
  onSaveRoster,
}: ClassRosterManagerModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [textInput, setTextInput] = useState('');

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    else if (!open && dialog.open) dialog.close();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    setTextInput(
      baseRoster.map((s) => `${s.studentNumber} ${s.studentName}`).join('\n'),
    );
  }, [open, baseRoster]);

  const previewParsed = parseBaseRosterText(textInput);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveRoster(previewParsed);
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
      <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-700">
            <Users className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h1 id={titleId} className="text-base font-bold text-slate-900">
              고정 학급 명단 관리 (개근 학생 포함)
            </h1>
            <p className="text-xs text-slate-500">
              결석이 0회인 개근 학생까지 학급 전원을 등록해 연간 원장·생기부 특기사항에 반영합니다.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="학급 명단 창 닫기"
          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <form onSubmit={handleSave} className="space-y-4 p-5 text-xs">
        <label className="block">
          <span className="font-semibold text-slate-700">
            번호와 이름을 한 줄씩 입력하거나 엑셀에서 복사·붙여넣기 (현재 {previewParsed.length}명 인식)
          </span>
          <textarea
            rows={9}
            value={textInput}
            onChange={(e) => setTextInput(e.target.value)}
            placeholder={'1 김민준\n2 이서연\n3 박도윤\n(이름만 한 줄씩 붙여넣어도 번호가 자동 부여됩니다)'}
            className="mt-1.5 w-full rounded-xl border border-slate-300 bg-slate-50 p-3 font-mono text-xs focus:border-indigo-500 focus:bg-white focus:outline-none"
          />
        </label>

        <p className="rounded-lg bg-emerald-50 px-3 py-2 text-[11px] text-emerald-800">
          🔒 입력된 실명 명단은 브라우저 로컬 저장소에만 보관되며 외부 AI에는 익명번호(학생 01~30)로만 전달됩니다.
        </p>

        <div className="flex items-center justify-between border-t border-slate-100 pt-3">
          <button
            type="button"
            onClick={() => setTextInput('')}
            className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 font-semibold text-rose-700 hover:bg-rose-100"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            명단 비우기
          </button>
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
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 font-semibold text-white hover:bg-indigo-700"
            >
              <Save className="h-3.5 w-3.5" aria-hidden="true" />
              명단 저장 ({previewParsed.length}명)
            </button>
          </div>
        </div>
      </form>
    </dialog>
  );
}
