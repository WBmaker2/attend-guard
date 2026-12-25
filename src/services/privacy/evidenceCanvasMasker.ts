import type { EvidenceDocType, MaskRegion } from '../../types/attendance';

/**
 * 결석계·진단서·교외체험학습 신청서 유형별 기본 개인정보 가림막 프리셋
 * (정규화 좌표 0..1 기준: 상단 인적사항/성명/학번/주민번호, 진단서 병명 영역 등)
 */
export function getDefaultMaskRegions(docType: EvidenceDocType = 'ABSENCE_NOTE'): MaskRegion[] {
  if (docType === 'MEDICAL_CERT') {
    return [
      {
        id: 'preset-patient-info',
        x: 0.06,
        y: 0.12,
        width: 0.88,
        height: 0.14,
        label: '환자 성명·주민번호 가림막',
      },
      {
        id: 'preset-diagnosis-detail',
        x: 0.06,
        y: 0.32,
        width: 0.88,
        height: 0.16,
        label: '상세 병명·상병코드 가림막',
      },
    ];
  }

  return [
    {
      id: 'preset-student-header',
      x: 0.06,
      y: 0.12,
      width: 0.88,
      height: 0.15,
      label: '학생 실명·학번·생년월일 가림막',
    },
    {
      id: 'preset-contact',
      x: 0.06,
      y: 0.68,
      width: 0.52,
      height: 0.09,
      label: '보호자 연락처·주소 가림막',
    },
  ];
}

export interface MaskedImageResult {
  maskedDataUrl: string;
  maskedBase64Jpeg: string;
  width: number;
  height: number;
  byteSize: number;
}

const MAX_DIMENSION = 1600;
const JPEG_QUALITY = 0.82;

/**
 * 원본 증빙 이미지를 로컬 HTML5 Canvas로 로드하고, 지정된 MaskRegion들을 불투명 가림막으로 덮은 뒤
 * 최대 1600px JPEG(약 200~350 KB)로 압축하여 반환합니다.
 */
export async function applyCanvasMaskToImage(
  sourceDataUrl: string,
  maskRegions: MaskRegion[],
): Promise<MaskedImageResult> {
  const img = await loadImage(sourceDataUrl);
  const scale = Math.min(1, MAX_DIMENSION / Math.max(img.naturalWidth || img.width, img.naturalHeight || img.height));
  const width = Math.max(1, Math.round((img.naturalWidth || img.width) * scale));
  const height = Math.max(1, Math.round((img.naturalHeight || img.height) * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('브라우저 Canvas 2D 컨텍스트를 초기화할 수 없습니다.');
  }

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  // 불투명 개인정보 가림막 렌더링 (실명·주민번호·상세 병명 완전 덮기)
  for (const region of maskRegions) {
    const rx = Math.round(region.x * width);
    const ry = Math.round(region.y * height);
    const rw = Math.round(region.width * width);
    const rh = Math.round(region.height * height);

    ctx.fillStyle = '#0f172a';
    ctx.fillRect(rx, ry, rw, rh);

    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = Math.max(2, Math.round(width * 0.0025));
    ctx.strokeRect(rx, ry, rw, rh);

    ctx.fillStyle = '#e2e8f0';
    const fontSize = Math.max(12, Math.min(24, Math.round(rh * 0.34)));
    ctx.font = `600 ${fontSize}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`🔒 ${region.label || '개인정보 마스킹'}`, rx + rw / 2, ry + rh / 2, rw - 16);
  }

  const maskedDataUrl = canvas.toDataURL('image/jpeg', JPEG_QUALITY);
  const maskedBase64Jpeg = maskedDataUrl.replace(/^data:image\/jpeg;base64,/, '');
  const byteSize = Math.floor((maskedBase64Jpeg.length * 3) / 4);

  return {
    maskedDataUrl,
    maskedBase64Jpeg,
    width,
    height,
    byteSize,
  };
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('증빙 이미지를 불러오지 못했습니다.'));
    img.src = src;
  });
}

export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('파일을 읽는 중 오류가 발생했습니다.'));
    reader.readAsDataURL(file);
  });
}

/**
 * 데모/샘플용 모의 결석계·체험학습 신청서 이미지를 SVG 데이터 URL로 생성합니다.
 * (Zero-PII 시연용: 상단에 개인정보 가림막이 덮인 모습을 직관적으로 보여줍니다.)
 */
export function buildSampleMaskedEvidenceSvgDataUrl(opts: {
  title: string;
  anonId: string;
  periodText: string;
  reasonText: string;
  hasParentSignature: boolean;
  hasDoctorStamp?: boolean;
}): string {
  const sigText = opts.hasParentSignature ? '보호자 서명: (서명 완료)' : '보호자 서명: (미기재)';
  const stampBadge = opts.hasDoctorStamp
    ? `<rect x="440" y="340" width="110" height="44" rx="6" fill="#fee2e2" stroke="#dc2626" stroke-width="2"/><text x="495" y="367" text-anchor="middle" font-size="14" font-weight="700" fill="#b91c1c">의료기관 직인</text>`
    : '';

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="440" viewBox="0 0 600 440">
    <rect width="600" height="440" fill="#f8fafc"/>
    <rect x="20" y="20" width="560" height="400" rx="8" fill="#ffffff" stroke="#cbd5e1" stroke-width="2"/>
    <text x="300" y="64" text-anchor="middle" font-family="sans-serif" font-size="22" font-weight="700" fill="#0f172a">${escapeSvg(opts.title)}</text>
    <rect x="48" y="88" width="504" height="58" rx="6" fill="#0f172a" stroke="#38bdf8" stroke-width="2"/>
    <text x="300" y="122" text-anchor="middle" font-family="sans-serif" font-size="14" font-weight="600" fill="#e2e8f0">🔒 학생 실명 · 학번 · 생년월일 로컬 마스킹 완료 (${escapeSvg(opts.anonId)})</text>
    <text x="52" y="186" font-family="sans-serif" font-size="15" font-weight="600" fill="#334155">1. 기간: ${escapeSvg(opts.periodText)}</text>
    <text x="52" y="224" font-family="sans-serif" font-size="15" fill="#334155">2. 사유 분류: ${escapeSvg(opts.reasonText)}</text>
    <rect x="48" y="250" width="504" height="52" rx="6" fill="#1e293b" stroke="#38bdf8" stroke-width="1.5"/>
    <text x="300" y="281" text-anchor="middle" font-family="sans-serif" font-size="13" fill="#cbd5e1">🔒 상세 병명 / 보호자 연락처 로컬 마스킹</text>
    <text x="52" y="362" font-family="sans-serif" font-size="15" font-weight="600" fill="${opts.hasParentSignature ? '#0f766e' : '#dc2626'}">${escapeSvg(sigText)}</text>
    ${stampBadge}
  </svg>`;

  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function escapeSvg(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
