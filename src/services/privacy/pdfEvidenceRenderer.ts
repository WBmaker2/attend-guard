import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

export interface RenderedPdfPage {
  pageNumber: number;
  dataUrl: string;
}

/**
 * 하이클래스·병원·정부24 전자 PDF 증빙서류를 브라우저 로컬 HTML5 Canvas로 렌더링합니다.
 * - pdfjs-dist는 동적 import()로 로드되며 로컬 번들 워커를 사용해 오프라인에서도 동작합니다.
 * - 최대 maxPages(기본 2페이지)까지 이미지 데이터 URL로 변환해 가림막 스튜디오로 전달합니다.
 */
export async function renderPdfFileToImageDataUrls(
  file: File,
  maxPages = 2,
): Promise<RenderedPdfPage[]> {
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

  const buffer = await file.arrayBuffer();
  const loadingTask = pdfjs.getDocument({ data: new Uint8Array(buffer) });
  const pdf = await loadingTask.promise;

  const pageLimit = Math.min(pdf.numPages, maxPages);
  const rendered: RenderedPdfPage[] = [];

  for (let p = 1; p <= pageLimit; p += 1) {
    const page = await pdf.getPage(p);
    const baseViewport = page.getViewport({ scale: 1 });
    const targetScale = Math.min(2.2, 1600 / Math.max(baseViewport.width, baseViewport.height));
    const viewport = page.getViewport({ scale: Math.max(1.2, targetScale) });

    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('PDF 렌더링용 Canvas 컨텍스트를 초기화할 수 없습니다.');
    }

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({
      canvasContext: ctx,
      viewport,
      canvas,
    }).promise;

    rendered.push({
      pageNumber: p,
      dataUrl: canvas.toDataURL('image/png'),
    });
  }

  return rendered;
}
