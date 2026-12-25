import { useEffect, useId, useRef, useState } from 'react';
import {
  CopyCheck,
  FileUp,
  Images,
  Lock,
  Move,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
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
import { renderPdfFileToImageDataUrls } from '../services/privacy/pdfEvidenceRenderer';
import {
  inferStudentAnonIdFromFileName,
  resolveStudentDisplayName,
} from '../services/privacy/classRosterAnonymizer';

interface EvidenceMaskingModalProps {
  open: boolean;
  roster: LocalClassRoster;
  defaultYearMonth: string;
  showRealNames: boolean;
  onClose: () => void;
  onConfirmMaskedDocs: (docs: EvidenceDocItem[]) => void;
}

interface QueuedPhoto {
  id: string;
  fileName: string;
  sourceDataUrl: string;
  studentAnonId: string;
  autoMatchedStudent: boolean;
  docType: EvidenceDocType;
  startDate: string;
  endDate: string;
  regions: MaskRegion[];
}

type InteractionState =
  | { mode: 'draw'; startX: number; startY: number; currX: number; currY: number }
  | { mode: 'move'; regionId: string; offsetX: number; offsetY: number }
  | { mode: 'resize'; regionId: string; startX: number; startY: number; origW: number; origH: number }
  | null;

export function EvidenceMaskingModal({
  open,
  roster,
  defaultYearMonth,
  showRealNames,
  onClose,
  onConfirmMaskedDocs,
}: EvidenceMaskingModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const overlayRef = useRef<HTMLDivElement>(null);

  const [queue, setQueue] = useState<QueuedPhoto[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [interaction, setInteraction] = useState<InteractionState>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isLoadingFiles, setIsLoadingFiles] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);

  const activePhoto = queue[activeIndex] ?? null;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    else if (!open && dialog.open) dialog.close();
  }, [open]);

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

  const defaultAnonId = roster.orderedAnonIds[0] ?? '학생 01';

  const inferDocTypeFromFileName = (name: string): EvidenceDocType => {
    if (name.includes('진단') || name.includes('소견') || name.includes('진료')) return 'MEDICAL_CERT';
    if (name.includes('보고')) return 'FIELD_TRIP_REPORT';
    if (name.includes('체험') || name.includes('신청')) return 'FIELD_TRIP_APPLY';
    if (name.includes('인정') || name.includes('격리') || name.includes('경조')) return 'ATTENDANCE_RECOGNIZED';
    return 'ABSENCE_NOTE';
  };

  const appendFilesToQueue = async (files: FileList | File[]) => {
    setErrorMsg('');
    const validFiles = Array.from(files).filter(
      (f) => f.type.startsWith('image/') || f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'),
    );
    if (validFiles.length === 0) {
      setErrorMsg('이미지(JPG, PNG, WebP) 또는 PDF 증빙 서류 파일을 선택해 주세요.');
      return;
    }

    setIsLoadingFiles(true);
    try {
      const created: QueuedPhoto[] = [];
      for (const file of validFiles) {
        const inferredType = inferDocTypeFromFileName(file.name);
        const matchedAnon = inferStudentAnonIdFromFileName(file.name, roster);
        const targetAnon = matchedAnon ?? defaultAnonId;
        const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');

        if (isPdf) {
          const pages = await renderPdfFileToImageDataUrls(file, 2);
          for (const page of pages) {
            const pageLabel = pages.length > 1 ? `_p${page.pageNumber}` : '';
            created.push({
              id: `q-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              fileName: file.name.replace(/\.pdf$/i, `${pageLabel}.jpg`),
              sourceDataUrl: page.dataUrl,
              studentAnonId: targetAnon,
              autoMatchedStudent: Boolean(matchedAnon),
              docType: inferredType,
              startDate: `${defaultYearMonth}-07`,
              endDate: `${defaultYearMonth}-07`,
              regions: getDefaultMaskRegions(inferredType),
            });
          }
        } else {
          const dataUrl = await readFileAsDataUrl(file);
          created.push({
            id: `q-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            fileName: file.name,
            sourceDataUrl: dataUrl,
            studentAnonId: targetAnon,
            autoMatchedStudent: Boolean(matchedAnon),
            docType: inferredType,
            startDate: `${defaultYearMonth}-07`,
            endDate: `${defaultYearMonth}-07`,
            regions: getDefaultMaskRegions(inferredType),
          });
        }
      }
      setQueue((prev) => {
        const next = [...prev, ...created];
        if (prev.length === 0) setActiveIndex(0);
        return next;
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '파일(이미지/PDF)을 불러오지 못했습니다.');
    } finally {
      setIsLoadingFiles(false);
    }
  };

  const updateActivePhoto = (patch: Partial<QueuedPhoto>) => {
    setQueue((prev) => prev.map((item, idx) => (idx === activeIndex ? { ...item, ...patch } : item)));
  };

  const applyActiveRegionsToAll = () => {
    if (!activePhoto) return;
    setQueue((prev) =>
      prev.map((item) => ({
        ...item,
        regions: activePhoto.regions.map((r, i) => ({ ...r, id: `batch-${Date.now()}-${i}` })),
      })),
    );
  };

  const getRelativePos = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = overlayRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    };
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!activePhoto || (e.target as HTMLElement).closest('button')) return;
    const pos = getRelativePos(e);
    setInteraction({ mode: 'draw', startX: pos.x, startY: pos.y, currX: pos.x, currY: pos.y });
  };

  const handleRegionMoveStart = (
    e: React.PointerEvent<HTMLDivElement>,
    region: MaskRegion,
  ) => {
    e.stopPropagation();
    if ((e.target as HTMLElement).closest('button')) return;
    const pos = getRelativePos(e);
    setInteraction({
      mode: 'move',
      regionId: region.id,
      offsetX: pos.x - region.x,
      offsetY: pos.y - region.y,
    });
  };

  const handleRegionResizeStart = (
    e: React.PointerEvent<HTMLDivElement>,
    region: MaskRegion,
  ) => {
    e.stopPropagation();
    const pos = getRelativePos(e);
    setInteraction({
      mode: 'resize',
      regionId: region.id,
      startX: pos.x,
      startY: pos.y,
      origW: region.width,
      origH: region.height,
    });
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!interaction || !activePhoto) return;
    const pos = getRelativePos(e);

    if (interaction.mode === 'draw') {
      setInteraction({ ...interaction, currX: pos.x, currY: pos.y });
    } else if (interaction.mode === 'move') {
      updateActivePhoto({
        regions: activePhoto.regions.map((r) => {
          if (r.id !== interaction.regionId) return r;
          const nextX = Math.max(0, Math.min(1 - r.width, pos.x - interaction.offsetX));
          const nextY = Math.max(0, Math.min(1 - r.height, pos.y - interaction.offsetY));
          return { ...r, x: nextX, y: nextY };
        }),
      });
    } else if (interaction.mode === 'resize') {
      const dx = pos.x - interaction.startX;
      const dy = pos.y - interaction.startY;
      updateActivePhoto({
        regions: activePhoto.regions.map((r) => {
          if (r.id !== interaction.regionId) return r;
          const nextW = Math.max(0.05, Math.min(1 - r.x, interaction.origW + dx));
          const nextH = Math.max(0.04, Math.min(1 - r.y, interaction.origH + dy));
          return { ...r, width: nextW, height: nextH };
        }),
      });
    }
  };

  const handleCanvasPointerUp = () => {
    if (!interaction || !activePhoto) {
      setInteraction(null);
      return;
    }
    if (interaction.mode === 'draw') {
      const x = Math.min(interaction.startX, interaction.currX);
      const y = Math.min(interaction.startY, interaction.currY);
      const width = Math.abs(interaction.currX - interaction.startX);
      const height = Math.abs(interaction.currY - interaction.startY);
      if (width >= 0.04 && height >= 0.03) {
        updateActivePhoto({
          regions: [
            ...activePhoto.regions,
            {
              id: `custom-${Date.now()}`,
              x,
              y,
              width,
              height,
              label: '추가 개인정보 가림막',
            },
          ],
        });
      }
    }
    setInteraction(null);
  };

  const handleConfirmAll = async () => {
    if (queue.length === 0) {
      setErrorMsg('먼저 결석계·진단서·체험학습 신청서(사진/PDF)를 1건 이상 선택해 주세요.');
      return;
    }
    const missingMask = queue.find((item) => item.regions.length === 0);
    if (missingMask) {
      setErrorMsg(`[${missingMask.fileName}]에 최소 1개 이상의 가림막을 적용해야 합니다.`);
      return;
    }

    setIsProcessing(true);
    setErrorMsg('');
    try {
      const results: EvidenceDocItem[] = [];
      for (const item of queue) {
        const masked = await applyCanvasMaskToImage(item.sourceDataUrl, item.regions);
        results.push({
          docId: `ev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          fileName: item.fileName || `증빙_${item.studentAnonId}.jpg`,
          studentAnonId: item.studentAnonId,
          maskedDataUrl: masked.maskedDataUrl,
          maskedBase64Jpeg: masked.maskedBase64Jpeg,
          maskRegions: item.regions,
          maskConfirmed: true,
          docType: item.docType,
          startDate: item.startDate,
          endDate: item.endDate >= item.startDate ? item.endDate : item.startDate,
          halfDayFlag: false,
          hasParentSignature: true,
          hasDoctorStamp: item.docType === 'MEDICAL_CERT',
          ocrConfidence: 'MEDIUM',
          ocrNotes: `로컬 Canvas 마스킹 완료 (${Math.round(masked.byteSize / 1024)}KB, ${masked.width}×${masked.height})`,
          reviewedByTeacher: false,
          source: 'manual',
        });
      }
      onConfirmMaskedDocs(results);
      setQueue([]);
      setActiveIndex(0);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '마스킹 이미지 생성에 실패했습니다.');
    } finally {
      setIsProcessing(false);
    }
  };

  const draftRect =
    interaction?.mode === 'draw'
      ? {
          left: `${Math.min(interaction.startX, interaction.currX) * 100}%`,
          top: `${Math.min(interaction.startY, interaction.currY) * 100}%`,
          width: `${Math.abs(interaction.currX - interaction.startX) * 100}%`,
          height: `${Math.abs(interaction.currY - interaction.startY) * 100}%`,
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
      className="m-auto w-[min(96vw,960px)] max-h-[92dvh] rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl"
    >
      <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900 text-sky-400">
            <Lock className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h1 id={titleId} className="text-base font-bold text-slate-900">
              증빙 사진 · PDF 다건 로컬 가림막 스튜디오 (Zero-PII)
            </h1>
            <p className="text-xs text-slate-500">
              사진(JPG/PNG)과 하이클래스·병원 전자 PDF를 함께 올리고 파일명 학생 자동 매칭 · 가림막 일괄 적용을 지원합니다.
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
        <div className="space-y-3 md:col-span-7">
          {!activePhoto ? (
            <label
              onDragOver={(e) => {
                e.preventDefault();
                setIsDraggingFiles(true);
              }}
              onDragLeave={() => setIsDraggingFiles(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDraggingFiles(false);
                appendFilesToQueue(e.dataTransfer.files);
              }}
              className={`flex min-h-[340px] cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed p-6 text-center transition ${
                isDraggingFiles
                  ? 'border-indigo-500 bg-indigo-50'
                  : 'border-slate-300 bg-slate-50 hover:border-indigo-400 hover:bg-indigo-50/40'
              }`}
            >
              {isLoadingFiles ? (
                <FileUp className="h-9 w-9 animate-pulse text-indigo-600" aria-hidden="true" />
              ) : (
                <Upload className="h-9 w-9 text-indigo-600" aria-hidden="true" />
              )}
              <span className="mt-3 text-sm font-bold text-slate-800">
                {isLoadingFiles
                  ? 'PDF / 이미지를 로컬 Canvas로 불러오는 중...'
                  : '증빙 사진 또는 PDF 서류 여러 장을 드래그하거나 클릭하여 선택'}
              </span>
              <span className="mt-1 text-xs text-slate-500">
                JPG, PNG, WebP, PDF 지원 · 파일명에 학생 이름/번호가 있으면 자동으로 매칭됩니다.
              </span>
              <input
                type="file"
                accept="image/*,.pdf,application/pdf"
                multiple
                onChange={(e) => {
                  if (e.target.files) appendFilesToQueue(e.target.files);
                  e.target.value = '';
                }}
                className="hidden"
              />
            </label>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1 font-semibold text-slate-700">
                  <Move className="h-3.5 w-3.5 text-indigo-600" aria-hidden="true" />
                  가림막 드래그 이동 · 모서리 크기 조절 · 빈 공간 드래그로 추가
                </span>
                <div className="flex items-center gap-2">
                  {queue.length > 1 && (
                    <button
                      type="button"
                      onClick={applyActiveRegionsToAll}
                      className="inline-flex items-center gap-1 rounded-md bg-indigo-50 px-2 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100"
                    >
                      <CopyCheck className="h-3 w-3" aria-hidden="true" />
                      가림막 전체 일괄 적용
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      updateActivePhoto({ regions: getDefaultMaskRegions(activePhoto.docType) })
                    }
                    className="inline-flex items-center gap-1 text-[11px] text-slate-600 hover:underline"
                  >
                    <RotateCcw className="h-3 w-3" aria-hidden="true" />
                    초기화
                  </button>
                </div>
              </div>

              <div
                ref={overlayRef}
                onPointerDown={handleCanvasPointerDown}
                onPointerMove={handleCanvasPointerMove}
                onPointerUp={handleCanvasPointerUp}
                className="relative overflow-hidden rounded-xl border border-slate-300 bg-slate-900 select-none touch-none"
              >
                <img
                  src={activePhoto.sourceDataUrl}
                  alt="업로드된 증빙 서류 미리보기"
                  draggable={false}
                  className="block max-h-[340px] w-full object-contain"
                />
                {activePhoto.regions.map((region) => (
                  <div
                    key={region.id}
                    onPointerDown={(e) => handleRegionMoveStart(e, region)}
                    style={{
                      left: `${region.x * 100}%`,
                      top: `${region.y * 100}%`,
                      width: `${region.width * 100}%`,
                      height: `${region.height * 100}%`,
                    }}
                    className="absolute flex cursor-move items-center justify-center border-2 border-sky-400 bg-slate-950/95 px-2 text-center text-[11px] font-semibold text-sky-100"
                  >
                    <span className="truncate">🔒 {region.label}</span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        updateActivePhoto({
                          regions: activePhoto.regions.filter((r) => r.id !== region.id),
                        });
                      }}
                      aria-label={`${region.label} 삭제`}
                      className="absolute top-1 right-1 rounded bg-slate-800 p-0.5 text-slate-300 hover:bg-rose-600 hover:text-white"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                    <div
                      onPointerDown={(e) => handleRegionResizeStart(e, region)}
                      title="드래그하여 크기 조절"
                      className="absolute right-0 bottom-0 h-3.5 w-3.5 cursor-nwse-resize rounded-tl bg-sky-400"
                    />
                  </div>
                ))}
                {draftRect && (
                  <div
                    style={draftRect}
                    className="pointer-events-none absolute border-2 border-dashed border-amber-300 bg-slate-900/70"
                  />
                )}
              </div>

              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                {queue.map((item, idx) => (
                  <div
                    key={item.id}
                    className={`relative flex-none overflow-hidden rounded-lg border-2 ${
                      idx === activeIndex ? 'border-indigo-600' : 'border-slate-200'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setActiveIndex(idx)}
                      className="block h-14 w-16 bg-slate-100"
                    >
                      <img
                        src={item.sourceDataUrl}
                        alt={item.fileName}
                        className="h-full w-full object-cover"
                      />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setQueue((prev) => prev.filter((_, i) => i !== idx));
                        setActiveIndex((curr) => Math.max(0, curr >= idx ? curr - 1 : curr));
                      }}
                      aria-label={`${item.fileName} 대기열 제거`}
                      className="absolute top-0.5 right-0.5 rounded bg-slate-900/80 p-0.5 text-white hover:bg-rose-600"
                    >
                      <X className="h-2.5 w-2.5" />
                    </button>
                  </div>
                ))}
                <label className="flex h-14 w-16 flex-none cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed border-slate-300 bg-slate-50 text-[10px] font-semibold text-slate-600 hover:border-indigo-400 hover:text-indigo-700">
                  <Images className="h-4 w-4" aria-hidden="true" />
                  + 추가
                  <input
                    type="file"
                    accept="image/*,.pdf,application/pdf"
                    multiple
                    onChange={(e) => {
                      if (e.target.files) appendFilesToQueue(e.target.files);
                      e.target.value = '';
                    }}
                    className="hidden"
                  />
                </label>
              </div>
            </>
          )}
        </div>

        <div className="flex flex-col justify-between gap-4 md:col-span-5">
          <div className="space-y-3">
            {activePhoto ? (
              <>
                <div className="rounded-xl bg-slate-50 px-3 py-2 text-xs">
                  <span className="font-bold text-slate-800">
                    선택 파일 ({activeIndex + 1}/{queue.length}):
                  </span>{' '}
                  <span className="text-slate-600">{activePhoto.fileName}</span>
                </div>

                <label className="block">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-700">
                      대상 학생 (전송 시 익명번호만 사용)
                    </span>
                    {activePhoto.autoMatchedStudent && (
                      <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                        <Sparkles className="h-2.5 w-2.5" aria-hidden="true" />
                        파일명 자동 매칭
                      </span>
                    )}
                  </div>
                  <select
                    value={activePhoto.studentAnonId}
                    onChange={(e) =>
                      updateActivePhoto({
                        studentAnonId: e.target.value,
                        autoMatchedStudent: false,
                      })
                    }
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
                  <span className="text-xs font-semibold text-slate-700">
                    서류 유형 (가림막 프리셋 자동 적용)
                  </span>
                  <select
                    value={activePhoto.docType}
                    onChange={(e) => {
                      const nextType = e.target.value as EvidenceDocType;
                      updateActivePhoto({
                        docType: nextType,
                        regions: getDefaultMaskRegions(nextType),
                      });
                    }}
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
                      value={activePhoto.startDate}
                      onChange={(e) => updateActivePhoto({ startDate: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-semibold text-slate-700">종료일 (선택)</span>
                    <input
                      type="date"
                      value={activePhoto.endDate}
                      onChange={(e) => updateActivePhoto({ endDate: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs"
                    />
                  </label>
                </div>
              </>
            ) : (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
                좌측 영역에 결석계·진단서·체험학습 신청서 사진이나 전자 PDF를 끌어다 놓으면, 파일명에서 학생을 자동 매칭하고 개인정보 가림막을 적용해 일괄 등록할 수 있습니다.
              </div>
            )}

            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
              <p className="flex items-center gap-1.5 font-bold">
                <ShieldCheck className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                Zero-PII 로컬 마스킹 보장
              </p>
              <p className="mt-1 leading-relaxed text-emerald-800">
                PDF 렌더링과 가림막 합성은 100% 브라우저 내부에서만 실행되며, 원본 파일은 IndexedDB나 외부 API로 절대 저장·전송되지 않습니다.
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
              disabled={isProcessing || isLoadingFiles || queue.length === 0}
              onClick={handleConfirmAll}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              {isProcessing
                ? '일괄 마스킹 압축 중...'
                : `${queue.length > 0 ? `${queue.length}건 ` : ''}마스킹 확정 및 등록`}
            </button>
          </div>
        </div>
      </div>
    </dialog>
  );
}
