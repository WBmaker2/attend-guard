import { useEffect, useId, useRef, useState } from 'react';
import { CalendarPlus, Save, Trash2, X } from 'lucide-react';
import {
  ATTENDANCE_CATEGORY_LABELS,
  type AttendanceCategory,
  type LocalClassRoster,
  type RawAttendanceRow,
} from '../types/attendance';

interface AttendanceEventEditorModalProps {
  open: boolean;
  editingRow: RawAttendanceRow | null;
  roster: LocalClassRoster;
  defaultYearMonth: string;
  showRealNames: boolean;
  onClose: () => void;
  onSave: (row: RawAttendanceRow, isEdit: boolean) => void;
  onDelete?: (rowId: string) => void;
}

export function AttendanceEventEditorModal({
  open,
  editingRow,
  roster,
  defaultYearMonth,
  showRealNames,
  onClose,
  onSave,
  onDelete,
}: AttendanceEventEditorModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  const [studentNumber, setStudentNumber] = useState('1');
  const [studentName, setStudentName] = useState('');
  const [date, setDate] = useState(`${defaultYearMonth}-15`);
  const [endDate, setEndDate] = useState(`${defaultYearMonth}-15`);
  const [category, setCategory] = useState<AttendanceCategory>('FIELD_TRIP');
  const [unitDays, setUnitDays] = useState<number>(1);
  const [priorFieldTripDays, setPriorFieldTripDays] = useState<number>(0);
  const [hasApplicationDoc, setHasApplicationDoc] = useState(false);
  const [hasReportDoc, setHasReportDoc] = useState(false);
  const [hasMedicalCert, setHasMedicalCert] = useState(false);
  const [hasAbsenceNote, setHasAbsenceNote] = useState(false);
  const [note, setNote] = useState('');

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    if (editingRow) {
      setStudentNumber(editingRow.studentNumber);
      setStudentName(editingRow.studentName);
      setDate(editingRow.date);
      setEndDate(editingRow.endDate ?? editingRow.date);
      setCategory(editingRow.category);
      setUnitDays(editingRow.unitDays);
      setPriorFieldTripDays(editingRow.priorFieldTripDays ?? 0);
      setHasApplicationDoc(Boolean(editingRow.hasApplicationDoc));
      setHasReportDoc(Boolean(editingRow.hasReportDoc));
      setHasMedicalCert(Boolean(editingRow.hasMedicalCert));
      setHasAbsenceNote(Boolean(editingRow.hasAbsenceNote));
      setNote(editingRow.note ?? '');
    } else {
      const firstAnon = roster.orderedAnonIds[0];
      const firstStudent = firstAnon ? roster.byAnonId[firstAnon] : undefined;
      setStudentNumber(firstStudent?.studentNumber ?? '1');
      setStudentName(firstStudent?.studentName ?? '');
      setDate(`${defaultYearMonth}-15`);
      setEndDate(`${defaultYearMonth}-15`);
      setCategory('FIELD_TRIP');
      setUnitDays(1);
      setPriorFieldTripDays(0);
      setHasApplicationDoc(false);
      setHasReportDoc(false);
      setHasMedicalCert(false);
      setHasAbsenceNote(false);
      setNote('');
    }
  }, [open, editingRow, roster, defaultYearMonth]);

  const handleSelectExistingStudent = (anonId: string) => {
    const entry = roster.byAnonId[anonId];
    if (entry) {
      setStudentNumber(entry.studentNumber);
      setStudentName(entry.studentName);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!studentName.trim() || !date) return;

    const effectiveEnd = endDate && endDate >= date ? endDate : undefined;
    const savedRow: RawAttendanceRow = {
      id: editingRow?.id ?? `manual-${Date.now()}`,
      studentNumber: studentNumber.trim() || '1',
      studentName: studentName.trim(),
      date,
      endDate: effectiveEnd && effectiveEnd !== date ? effectiveEnd : undefined,
      category,
      rawTypeLabel: ATTENDANCE_CATEGORY_LABELS[category],
      unitDays,
      note: note.trim(),
      priorFieldTripDays,
      hasApplicationDoc,
      hasReportDoc,
      hasMedicalCert,
      hasAbsenceNote,
    };
    onSave(savedRow, Boolean(editingRow));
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
        <div className="flex items-center gap-2">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-700">
            <CalendarPlus className="h-4 w-4" aria-hidden="true" />
          </span>
          <h1 id={titleId} className="text-base font-bold text-slate-900">
            {editingRow ? '출결 기록 수정' : '출결 기록 직접 추가'}
          </h1>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="출결 편집 창 닫기"
          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4 p-5 text-xs">
        {roster.orderedAnonIds.length > 0 && !editingRow && (
          <label className="block">
            <span className="font-semibold text-slate-600">기존 학급 명단에서 빠르게 선택</span>
            <select
              defaultValue=""
              onChange={(e) => handleSelectExistingStudent(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-medium"
            >
              <option value="">-- 직접 입력 또는 학생 선택 --</option>
              {roster.orderedAnonIds.map((anonId) => {
                const s = roster.byAnonId[anonId];
                return (
                  <option key={anonId} value={anonId}>
                    {showRealNames ? `${s.studentNumber}번 ${s.studentName}` : anonId}
                  </option>
                );
              })}
            </select>
          </label>
        )}

        <div className="grid grid-cols-3 gap-2.5">
          <label className="block">
            <span className="font-semibold text-slate-700">번호</span>
            <input
              type="text"
              required
              value={studentNumber}
              onChange={(e) => setStudentNumber(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 focus:border-indigo-500 focus:bg-white focus:outline-none"
            />
          </label>
          <label className="col-span-2 block">
            <span className="font-semibold text-slate-700">학생 성명 (로컬 보관)</span>
            <input
              type="text"
              required
              value={studentName}
              onChange={(e) => setStudentName(e.target.value)}
              placeholder="예: 김민준"
              className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 focus:border-indigo-500 focus:bg-white focus:outline-none"
            />
          </label>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <label className="block">
            <span className="font-semibold text-slate-700">시작일</span>
            <input
              type="date"
              required
              value={date}
              onChange={(e) => {
                setDate(e.target.value);
                if (endDate < e.target.value) setEndDate(e.target.value);
              }}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2"
            />
          </label>
          <label className="block">
            <span className="font-semibold text-slate-700">종료일</span>
            <input
              type="date"
              required
              value={endDate}
              min={date}
              onChange={(e) => setEndDate(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2"
            />
          </label>
        </div>

        <div className="grid grid-cols-3 gap-2.5">
          <label className="col-span-2 block">
            <span className="font-semibold text-slate-700">출결 유형</span>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as AttendanceCategory)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 font-medium"
            >
              {(Object.keys(ATTENDANCE_CATEGORY_LABELS) as AttendanceCategory[]).map((key) => (
                <option key={key} value={key}>
                  {ATTENDANCE_CATEGORY_LABELS[key]}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="font-semibold text-slate-700">단위 일수</span>
            <select
              value={unitDays}
              onChange={(e) => setUnitDays(Number(e.target.value))}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 font-medium"
            >
              <option value={1}>전일 (1.0일)</option>
              <option value={0.5}>반일 (0.5일)</option>
            </select>
          </label>
        </div>

        {category === 'FIELD_TRIP' && (
          <label className="block">
            <span className="font-semibold text-slate-700">
              이전 월 누적 기사용 체험학습 일수 (연간 DB가 없을 때 참고)
            </span>
            <input
              type="number"
              min={0}
              max={40}
              step={0.5}
              value={priorFieldTripDays}
              onChange={(e) => setPriorFieldTripDays(Math.max(0, Number(e.target.value) || 0))}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2"
            />
          </label>
        )}

        <fieldset className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
          <legend className="px-1 text-[11px] font-bold text-slate-600">증빙 서류 구비 체크</legend>
          <div className="flex flex-wrap gap-3">
            <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-slate-700">
              <input
                type="checkbox"
                checked={hasApplicationDoc}
                onChange={(e) => setHasApplicationDoc(e.target.checked)}
              />
              체험학습 신청서
            </label>
            <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-slate-700">
              <input
                type="checkbox"
                checked={hasReportDoc}
                onChange={(e) => setHasReportDoc(e.target.checked)}
              />
              체험학습 결과보고서
            </label>
            <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-slate-700">
              <input
                type="checkbox"
                checked={hasMedicalCert}
                onChange={(e) => setHasMedicalCert(e.target.checked)}
              />
              의사 진단서·소견서
            </label>
            <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-slate-700">
              <input
                type="checkbox"
                checked={hasAbsenceNote}
                onChange={(e) => setHasAbsenceNote(e.target.checked)}
              />
              결석계·출석인정 증빙
            </label>
          </div>
        </fieldset>

        <label className="block">
          <span className="font-semibold text-slate-700">비고 (선택)</span>
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="예: 가족 동반 체험학습, 고열 결석 등"
            className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2"
          />
        </label>

        <div className="flex items-center justify-between border-t border-slate-100 pt-3">
          {editingRow && onDelete ? (
            <button
              type="button"
              onClick={() => {
                onDelete(editingRow.id);
                onClose();
              }}
              className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              삭제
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
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 font-semibold text-white hover:bg-indigo-700"
            >
              <Save className="h-3.5 w-3.5" aria-hidden="true" />
              {editingRow ? '수정 저장' : '출결 추가'}
            </button>
          </div>
        </div>
      </form>
    </dialog>
  );
}
