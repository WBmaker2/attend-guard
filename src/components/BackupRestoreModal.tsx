import { useEffect, useId, useRef, useState } from 'react';
import { Download, KeyRound, Lock, ShieldCheck, Upload, X } from 'lucide-react';

interface BackupRestoreModalProps {
  open: boolean;
  savedMonthsCount: number;
  onClose: () => void;
  onExportEncrypted: (passphrase: string) => Promise<boolean>;
  onRestoreEncrypted: (fileText: string, passphrase: string) => Promise<boolean>;
}

export function BackupRestoreModal({
  open,
  savedMonthsCount,
  onClose,
  onExportEncrypted,
  onRestoreEncrypted,
}: BackupRestoreModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  const [exportPass, setExportPass] = useState('');
  const [restorePass, setRestorePass] = useState('');
  const [restoreFileText, setRestoreFileText] = useState('');
  const [restoreFileName, setRestoreFileName] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    else if (!open && dialog.open) dialog.close();
  }, [open]);

  const handleExport = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (exportPass.trim().length < 4) {
      setErrorMsg('암호화 비밀번호는 4자 이상 입력해 주세요.');
      return;
    }
    setBusy(true);
    try {
      const ok = await onExportEncrypted(exportPass);
      if (ok) {
        setExportPass('');
        onClose();
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '백업 생성 실패');
    } finally {
      setBusy(false);
    }
  };

  const handleRestore = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!restoreFileText) {
      setErrorMsg('복원할 .agbackup.json 파일을 먼저 선택해 주세요.');
      return;
    }
    if (!restorePass.trim()) {
      setErrorMsg('백업 시 설정한 비밀번호를 입력해 주세요.');
      return;
    }
    setBusy(true);
    try {
      const ok = await onRestoreEncrypted(restoreFileText, restorePass);
      if (ok) {
        setRestorePass('');
        setRestoreFileText('');
        setRestoreFileName('');
        onClose();
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '복원 실패');
    } finally {
      setBusy(false);
    }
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
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-emerald-400">
            <Lock className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h1 id={titleId} className="text-base font-bold text-slate-900">
              암호화 백업 · 복원 (AES-256-GCM)
            </h1>
            <p className="text-xs text-slate-500">
              교무실 PC ↔ 노트북 이동 시 월별 출결 데이터를 비밀번호로 암호화해 안전하게 이관합니다.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="백업 창 닫기"
          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="space-y-5 p-5 text-xs">
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-emerald-900">
          <p className="flex items-center gap-1.5 font-bold">
            <ShieldCheck className="h-4 w-4 text-emerald-700" aria-hidden="true" />
            평문 저장 금지 — Web Crypto API 브라우저 로컬 암호화
          </p>
          <p className="mt-1 text-emerald-800">
            저장된 {Math.max(1, savedMonthsCount)}개월 체크포인트를 PBKDF2(100,000회) + AES-256-GCM으로 암호화합니다. 비밀번호를 분실하면 복호화할 수 없습니다.
          </p>
        </div>

        {/* 내보내기 */}
        <form onSubmit={handleExport} className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2.5">
          <h2 className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
            <Download className="h-3.5 w-3.5 text-indigo-600" aria-hidden="true" />
            1. 암호화 백업 파일 내려받기 (.agbackup.json)
          </h2>
          <div className="flex gap-2">
            <input
              type="password"
              value={exportPass}
              onChange={(e) => setExportPass(e.target.value)}
              placeholder="백업 암호화 비밀번호 (4자 이상)"
              className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs focus:border-indigo-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-indigo-600 px-4 py-2 font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              암호화 백업
            </button>
          </div>
        </form>

        {/* 복원 */}
        <form onSubmit={handleRestore} className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2.5">
          <h2 className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
            <Upload className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
            2. 암호화 백업 파일에서 복원하기
          </h2>
          <label className="flex cursor-pointer items-center justify-between rounded-lg border border-dashed border-slate-300 bg-white px-3 py-2 text-slate-600 hover:border-indigo-400">
            <span>{restoreFileName || '.agbackup.json 백업 파일 선택...'}</span>
            <KeyRound className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
            <input
              type="file"
              accept=".json,.agbackup.json"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                setRestoreFileName(file.name);
                setRestoreFileText(await file.text());
                e.target.value = '';
              }}
              className="hidden"
            />
          </label>
          <div className="flex gap-2">
            <input
              type="password"
              value={restorePass}
              onChange={(e) => setRestorePass(e.target.value)}
              placeholder="백업 비밀번호 입력"
              className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs focus:border-indigo-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={busy || !restoreFileText}
              className="rounded-lg bg-slate-900 px-4 py-2 font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              복호화 복원
            </button>
          </div>
        </form>

        {errorMsg && (
          <p className="rounded-lg bg-rose-50 px-3 py-2 font-medium text-rose-700">{errorMsg}</p>
        )}
      </div>
    </dialog>
  );
}
