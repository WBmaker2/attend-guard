import { useEffect, useId, useRef, useState } from 'react';
import { Lock, RotateCcw, ShieldCheck, Trash2, Upload, X } from 'lucide-react';
import {
  EVIDENCE_DOC_TYPE_LABELS,
  type EvidenceDocItem,
  type EvidenceDocType,
  type LocalClassRoster,
  type MaskRegion,
} from '../types/attendance';
import {
  applyCanvasMaskToImage,
  getDefaultMaskRegions,
  readFileAsDataUrl,
} from '../services/privacy/evidenceCanvasMasker';
import { resolveStudentDisplayName } from '../services/privacy/classRosterAnonymizer';

interface EvidenceMaskingModalProps {
  open: boolean;
  roster: LocalClassRoster;
  defaultYearMonth: string;
  showRealNames: boolean;
  onClose: () => void;
  onConfirmMaskedDoc: (doc: EvidenceDocItem) => void;
}

export function EvidenceMaskingModal({
  open,
  roster,
  defaultYearMonth,
  showRealNames,
  onClose,
  onConfirmMaskedDoc,
}: EvidenceMaskingModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const overlayRef = useRef<HTMLDivElement>(null);

  const [fileName, setFileName] = useState('');
  const [sourceDataUrl, setSourceDataUrl] = useState('');
  const [studentAnonId, setStudentAnonId] = useState(roster.orderedAnonIds[0] ?? '학생 01');
  const [docType, setDocType] = useState<EvidenceDocType>('ABSENCE_NOTE');
  const [startDate, setStartDate] = useState(`${defaultYearMonth}-07`);
  const [endDate, setEndDate] = useState(`${defaultYearMonth}-07`);
  const [regions, setRegions] = useState<MaskRegion[]>(() => getDefaultMaskRegions('ABSENCE_NOTE'));
  const [dragStart, setDragStart] = useState<{ x: number; y: number } | null>(null);
  const [dragCurrent, setDragCurrent] = useState<{ x: number; y: number } | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // 네이티브 <dialog> showModal() 동기화 (Modern Web Guidance 준수)
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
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
      if (pressedOutside && isOutside(e)) {
        dialog.close();
      }
    };
    dialog.addEventListener('pointerdown', onDown);
    dialog.addEventListener('pointerup', onUp);
    return () => {
      dialog.removeEventListener('pointerdown', onDown);
      dialog.removeEventListener('pointerup', onUp);
    };
  }, []);

  useEffect(() => {
    if (roster.orderedAnonIds.length > 0 && !roster.byAnonId[studentAnonId]) {
      setStudentAnonId(roster.orderedAnonIds[0]);
    }
  }, [roster, studentAnonId]);

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    try {
      const url = await readFileAsDataUrl(file);
      setFileName(file.name);
      setSourceDataUrl(url);
      setRegions(getDefaultMaskRegions(docType));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '파일을 읽을 수 없습니다.');
    }
    e.target.value = '';
  };

  const handleDocTypeChange = (nextType: EvidenceDocType) => {
    setDocType(nextType);
    setRegions(getDefaultMaskRegions(nextType));
  };

  const getRelativePos = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = overlayRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    const pos = getRelativePos(e);
    setDragStart(pos);
    setDragCurrent(pos);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStart) return;
    setDragCurrent(getRelativePos(e));
  };

  const handlePointerUp = () => {
    if (!dragStart || !dragCurrent) {
      setDragStart(null);
      setDragCurrent(null);
      return;
    }
    const x = Math.min(dragStart.x, dragCurrent.x);
    const y = Math.min(dragStart.y, dragCurrent.y);
    const width = Math.abs(dragCurrent.x - dragStart.x);
    const height = Math.abs(dragCurrent.y - dragStart.y);

    if (width >= 0.04 && height >= 0.03) {
      setRegions((prev) => [
        ...prev,
        {
          id: `custom-${Date.now()}`,
          x,
          y,
          width,
          height,
          label: '추가 개인정보 가림막',
        },
      ]);
    }
    setDragStart(null);
    setDragCurrent(null);
  };

  const handleConfirm = async () => {
    if (!sourceDataUrl) {
      setErrorMsg('먼저 결석계·진단서·체험학습 신청서 사진 파일을 선택해 주세요.');
      return;
    }
    if (regions.length === 0) {
      setErrorMsg('개인정보 보호를 위해 최소 1개 이상의 가림막 영역을 적용해야 합니다.');
      return;
    }

    setIsProcessing(true);
    setErrorMsg('');
    try {
      const masked = await applyCanvasMaskToImage(sourceDataUrl, regions);
      const newDoc: EvidenceDocItem = {
        docId: `ev-${Date.now()}`,
        fileName: fileName || `증빙_${studentAnonId}.jpg`,
        studentAnonId,
        maskedDataUrl: masked.maskedDataUrl,
        maskedBase64Jpeg: masked.maskedBase64Jpeg,
        maskRegions: regions,
        maskConfirmed: true,
        docType,
        startDate,
        endDate: endDate >= startDate ? endDate : startDate,
        halfDayFlag: false,
        hasParentSignature: true,
        hasDoctorStamp: docType === 'MEDICAL_CERT',
        ocrConfidence: 'MEDIUM',
        ocrNotes: `로컬 Canvas 마스킹 완료 (${Math.round(masked.byteSize / 1024)}KB, ${masked.width}×${masked.height})`,
        reviewedByTeacher: false,
        source: 'manual',
      };
      onConfirmMaskedDoc(newDoc);
      setSourceDataUrl('');
      setFileName('');
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '마스킹 이미지 생성에 실패했습니다.');
    } finally {
      setIsProcessing(false);
    }
  };

  const draftRect =
    dragStart && dragCurrent
      ? {
          left: `${Math.min(dragStart.x, dragCurrent.x) * 100}%`,
          top: `${Math.min(dragStart.y, dragCurrent.y) * 100}%`,
          width: `${Math.abs(dragCurrent.x - dragStart.x) * 100}%`,
          height: `${Math.abs(dragCurrent.y - dragStart.y) * 100}%`,
        }
      : null;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      {...({ closedby: 'any' } as Record<string, string>)}
      onClose={() => {
        if (dialogRef.current) dialogRef.current.returnValue = '';
        onClose();
      }}
      className="m-auto w-[min(96vw,880px)] max-h-[90dvh] rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl"
    >
      <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900 text-sky-400">
            <Lock className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h1 id={titleId} className="text-base font-bold text-slate-900">
              증빙 사진 로컬 가림막 스튜디오 (Zero-PII)
            </h1>
            <p className="text-xs text-slate-500">
              실명·주민번호·상세 병명을 브라우저 Canvas로 덮고 1600px JPEG로 압축한 뒤에만 저장·OCR 전송됩니다.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="가림막 스튜디오 닫기"
          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="grid grid-cols-1 gap-5 overflow-y-auto p-5 md:grid-cols-12">
        {/* 좌측: 이미지 미리보기 & 드래그 가림막 영역 */}
        <div className="md:col-span-7">
          {!sourceDataUrl ? (
            <label className="flex min-h-[340px] cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 p-6 text-center transition hover:border-indigo-400 hover:bg-indigo-50/40">
              <Upload className="h-9 w-9 text-indigo-600" aria-hidden="true" />
              <span className="mt-3 text-sm font-bold text-slate-800">
                결석계 · 진단서 · 체험학습 신청서 사진 선택
              </span>
              <span className="mt-1 text-xs text-slate-500">
                JPG, PNG, WebP 지원 · 선택한 즉시 기본 개인정보 가림막이 자동 배치됩니다.
              </span>
              <input
                type="file"
                accept="image/*"
                onChange={handleFileSelect}
                className="hidden"
              />
            </label>
          ) : (
            <div>
              <div className="mb-2 flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-700">
                  사진 위를 드래그하여 추가 가림막을 그릴 수 있습니다.
                </span>
                <button
                  type="button"
                  onClick={() => setRegions(getDefaultMaskRegions(docType))}
                  className="inline-flex items-center gap-1 text-indigo-600 hover:underline"
                >
                  <RotateCcw className="h-3 w-3" aria-hidden="true" />
                  기본 가림막 초기화
                </button>
              </div>
              <div
                ref={overlayRef}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                className="relative overflow-hidden rounded-xl border border-slate-300 bg-slate-900 select-none touch-none"
              >
                <img
                  src={sourceDataUrl}
                  alt="업로드된 증빙 서류 미리보기"
                  draggable={false}
                  className="block max-h-[380px] w-full object-contain"
                />
                {regions.map((region) => (
                  <div
                    key={region.id}
                    style={{
                      left: `${region.x * 100}%`,
                      top: `${region.y * 100}%`,
                      width: `${region.width * 100}%`,
                      height: `${region.height * 100}%`,
                    }}
                    className="absolute flex items-center justify-center border-2 border-sky-400 bg-slate-950/95 px-2 text-center text-[11px] font-semibold text-sky-100"
                  >
                    <span className="truncate">🔒 {region.label}</span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setRegions((prev) => prev.filter((r) => r.id !== region.id));
                      }}
                      aria-label={`${region.label} 삭제`}
                      className="absolute top-1 right-1 rounded bg-slate-800 p-0.5 text-slate-300 hover:bg-rose-600 hover:text-white"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                ))}
                {draftRect && (
                  <div
                    style={draftRect}
                    className="pointer-events-none absolute border-2 border-dashed border-amber-300 bg-slate-900/70"
                  />
                )}
              </div>
            </div>
          )}
        </div>

        {/* 우측: 익명 학생 연결 & 증빙 메타 설정 */}
        <div className="flex flex-col justify-between gap-4 md:col-span-5">
          <div className="space-y-3">
            <label className="block">
              <span className="text-xs font-semibold text-slate-700">대상 학생 (전송 시 익명번호만 사용)</span>
              <select
                value={studentAnonId}
                onChange={(e) => setStudentAnonId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
              >
                {roster.orderedAnonIds.map((anonId) => (
                  <option key={anonId} value={anonId}>
                    {showRealNames
                      ? `${anonId} (${resolveStudentDisplayName(anonId, roster, true)})`
                      : anonId}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="text-xs font-semibold text-slate-700">서류 유형 (가림막 프리셋 자동 적용)</span>
              <select
                value={docType}
                onChange={(e) => handleDocTypeChange(e.target.value as EvidenceDocType)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
              >
                {(Object.keys(EVIDENCE_DOC_TYPE_LABELS) as EvidenceDocType[]).map((key) => (
                  <option key={key} value={key}>
                    {EVIDENCE_DOC_TYPE_LABELS[key]}
                  </option>
                ))}
              </select>
            </label>

            <div className="grid grid-cols-2 gap-2">
              <label className="block">
                <span className="text-xs font-semibold text-slate-700">시작일 (선택)</span>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs"
                />
              </label>
              <label className="block">
                <span className="text-xs font-semibold text-slate-700">종료일 (선택)</span>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs"
                />
              </label>
            </div>

            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
              <p className="flex items-center gap-1.5 font-bold">
                <ShieldCheck className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                Zero-PII 로컬 마스킹 보장
              </p>
              <p className="mt-1 leading-relaxed text-emerald-800">
                가림막을 확정하면 원본 픽셀이 영구적으로 덮어씌워진 1600px JPEG만 생성되며, 원본 사진은 IndexedDB나 외부 API로 절대 전송되지 않습니다.
              </p>
            </div>

            {errorMsg && (
              <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                {errorMsg}
              </p>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              취소
            </button>
            <button
              type="button"
              disabled={isProcessing || !sourceDataUrl}
              onClick={handleConfirm}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              {isProcessing ? '마스킹 압축 중...' : '마스킹 확정 및 등록'}
            </button>
          </div>
        </div>
      </div>
    </dialog>
  );
}
