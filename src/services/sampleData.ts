import type { EvidenceDocItem, SchoolAttendPolicy } from '../types/attendance';
import { buildSampleMaskedEvidenceSvgDataUrl } from './privacy/evidenceCanvasMasker';

export const DEFAULT_SCHOOL_POLICY: SchoolAttendPolicy = {
  schoolName: '한빛초등학교',
  gradeClass: '5학년 2반',
  teacherName: '김담임',
  targetYearMonth: '2026-05',
  schoolLevel: 'elementary',
  annualFieldTripLimit: 20,
  consecutiveSickCertDays: 3,
  unexcusedConsecutiveAlertDays: 2,
  unexcusedTardyAlertCount: 3,
  fieldTripReportDeadlineDays: 7,
  longAbsenceAlertDays: 7,
  includeApprovalBlockInHwpx: true,
  idlePrivacyLockMinutes: 10,
  discretionaryHolidays: ['2026-05-01'], // 개교기념일/재량휴업일 예시
};

/**
 * 28명 학급 월간 모의 출결 CSV (2026년 5월 기준)
 * - 1번 김민준: 교외체험학습 기사용 14일 + 5/4~5/8(5일 중 5/5 어린이날 공휴일 제외 실차감 4일) → 누적 18일(잔여 2일 임박), 신청서 O / 보고서 누락
 * - 2번 이서연: 교외체험학습 기사용 17.5일 + 5/13~5/15(3일) + 5/20 반일(0.5일) → 누적 21일(한도 20일 1일 초과!), 신청서 O / 보고서 O
 * - 5번 박도윤: 목(5/7)·금(5/8)·월(5/11) 주말 포함 연속 3수업일 질병결석 — 의사 진단서 누락(치명 경보)
 * - 8번 최지우: 교외체험학습 5/18~5/19(2일) — 신청서 O / 결과보고서 누락
 * - 11번 정하준: 연속 미인정결석 2일(5/14, 5/15) — 장기결석 전조 조기 경보
 * - 14번 강서윤: 월 누적 미인정 지각·조퇴 3회(5/6, 5/12, 5/21) — 생활지도 알림
 * - 17번 윤지호: 감염병 출석인정결석(5/19~5/20) — 진료확인서 제출 완료
 * - 22번 한유진: 질병결석 1일(5/22) — 결석계 미제출
 * - 나머지 20명은 정상 출석 또는 증빙 완료 상태의 학급 명단 포함
 */
export const SAMPLE_CLASS_28_CSV = `번호,성명,일자,종료일,출결유형,일수,기사용체험일수,신청서,보고서,진단서,결석계,비고
1,김민준,2026-05-04,2026-05-08,교외체험학습,1,14,O,X,X,X,가족 동반 제주 체험(5/5 어린이날 포함)
2,이서연,2026-05-13,2026-05-15,교외체험학습,1,17.5,O,O,X,X,친인척 방문 체험학습
2,이서연,2026-05-20,2026-05-20,교외체험학습(반일),0.5,17.5,O,O,X,X,오후 반일 체험학습
3,조은서,2026-05-12,2026-05-12,질병결석,1,2,X,X,X,O,감기 몸살 결석계 제출
4,임시우,2026-05-18,2026-05-18,질병지각,1,4,X,X,X,X,병원 진료 후 등교
5,박도윤,2026-05-07,2026-05-07,질병결석,1,0,X,X,X,O,고열로 등교 불가
5,박도윤,2026-05-08,2026-05-08,질병결석,1,0,X,X,X,O,고열 지속
5,박도윤,2026-05-11,2026-05-11,질병결석,1,0,X,X,X,O,주말 이후 회복 지연(연속 3수업일)
6,신예린,2026-05-26,2026-05-27,교외체험학습,1,5,O,O,X,X,역사 탐방(신청서·보고서 완료)
7,오현우,2026-05-14,2026-05-14,출석인정결석,1,3,X,X,X,O,조부 경조사 증빙 제출
8,최지우,2026-05-18,2026-05-19,교외체험학습,1,8,O,X,X,X,가족 생태 체험(결과보고서 미제출)
9,배수아,2026-05-21,2026-05-21,질병조퇴,1,1,X,X,X,X,복통으로 4교시 후 조퇴
10,서준호,2026-05-15,2026-05-15,질병결석,1,6,X,X,O,O,치과 시술 진료확인서 제출
11,정하준,2026-05-14,2026-05-14,미인정결석,1,0,X,X,X,X,무단 미등교(가정 연락 시도)
11,정하준,2026-05-15,2026-05-15,미인정결석,1,0,X,X,X,X,2일 연속 미인정결석
12,황다인,2026-05-06,2026-05-06,교외체험학습(반일),0.5,16,O,O,X,X,오전 반일 체험(잔여 3.5일)
13,안유찬,2026-05-27,2026-05-27,출석인정결석,1,2,X,X,X,X,법정감염병 격리(진료확인서 미제출)
14,강서윤,2026-05-06,2026-05-06,미인정지각,1,0,X,X,X,X,늦잠으로 1교시 지각
14,강서윤,2026-05-12,2026-05-12,미인정지각,1,0,X,X,X,X,등교 지연
14,강서윤,2026-05-21,2026-05-21,미인정조퇴,1,0,X,X,X,X,개인 사정 조퇴
15,송민서,2026-05-11,2026-05-11,질병결석,1,4,X,X,X,O,결석계 제출 완료
16,전도현,2026-05-28,2026-05-28,교외체험학습,1,9,O,O,X,X,박물관 견학 완료
17,윤지호,2026-05-19,2026-05-20,출석인정결석,1,1,X,X,O,O,독감 출석인정 진료확인서 완료
18,홍채원,2026-05-04,2026-05-04,질병지각,1,2,X,X,X,X,안과 진료 후 등교
19,권태양,2026-05-22,2026-05-22,교외체험학습,1,7,X,O,X,X,사전 신청서 누락 확인 필요
20,문지민,2026-05-08,2026-05-08,질병결석,1,0,X,X,X,O,결석계 구비 완료
21,양시현,2026-05-26,2026-05-26,질병조퇴,1,3,X,X,X,X,보건실 경유 귀가
22,한유진,2026-05-22,2026-05-22,질병결석,1,5,X,X,X,X,감기 결석(결석계 미제출)
23,백승우,2026-05-13,2026-05-13,출석인정지각,1,1,X,X,X,X,학교 대표 대회 참가
24,허서진,2026-05-29,2026-05-29,교외체험학습,1,11,O,O,X,X,신청서·결과보고서 구비 완료
25,남궁율,2026-05-07,2026-05-07,질병결석,1,0,X,X,X,O,결석계 완료
26,노아린,2026-05-15,2026-05-15,질병지각,1,2,X,X,X,X,치과 정기검진
27,구민재,2026-05-20,2026-05-20,질병결석,1,3,X,X,X,O,결석계 완료
28,장하은,2026-05-27,2026-05-27,교외체험학습(반일),0.5,17,O,O,X,X,오후 반일 체험(잔여 2.5일 임박)
`;

export function createSampleEvidenceDocs(): EvidenceDocItem[] {
  const doc1Url = buildSampleMaskedEvidenceSvgDataUrl({
    title: '교외체험학습 신청서',
    anonId: '학생 01',
    periodText: '2026-05-04 ~ 2026-05-08 (공휴일 제외 4일)',
    reasonText: '가족 동반 체험학습',
    hasParentSignature: true,
  });

  const doc2Url = buildSampleMaskedEvidenceSvgDataUrl({
    title: '결 석 계',
    anonId: '학생 05',
    periodText: '2026-05-07 ~ 2026-05-11 (질병결석 3일)',
    reasonText: '고열 및 호흡기 증상 (진단서 별도 미첨부)',
    hasParentSignature: false,
  });

  const doc3Url = buildSampleMaskedEvidenceSvgDataUrl({
    title: '진료확인서 (출석인정)',
    anonId: '학생 17',
    periodText: '2026-05-19 ~ 2026-05-20',
    reasonText: '법정감염병 등교중지 권고',
    hasParentSignature: true,
    hasDoctorStamp: true,
  });

  return [
    {
      docId: 'ev-sample-01',
      fileName: '체험학습신청서_학생01_masked.jpg',
      studentAnonId: '학생 01',
      maskedDataUrl: doc1Url,
      maskedBase64Jpeg: '',
      maskRegions: [],
      maskConfirmed: true,
      docType: 'FIELD_TRIP_APPLY',
      startDate: '2026-05-04',
      endDate: '2026-05-08',
      halfDayFlag: false,
      hasParentSignature: true,
      hasDoctorStamp: false,
      ocrConfidence: 'HIGH',
      ocrNotes: '신청서 기간 및 보호자 서명 확인 완료 (결과보고서 별도 필요)',
      reviewedByTeacher: true,
      source: 'sample',
    },
    {
      docId: 'ev-sample-02',
      fileName: '결석계_학생05_masked.jpg',
      studentAnonId: '학생 05',
      maskedDataUrl: doc2Url,
      maskedBase64Jpeg: '',
      maskRegions: [],
      maskConfirmed: true,
      docType: 'ABSENCE_NOTE',
      startDate: '2026-05-07',
      endDate: '2026-05-11',
      halfDayFlag: false,
      hasParentSignature: false,
      hasDoctorStamp: false,
      ocrConfidence: 'LOW_CHECK_NEEDED',
      ocrNotes: '보호자 서명란 공백 의심 + 연속 3일 병결이므로 의사 진단서 추가 제출 필요',
      reviewedByTeacher: false,
      source: 'sample',
    },
    {
      docId: 'ev-sample-03',
      fileName: '진료확인서_학생17_masked.jpg',
      studentAnonId: '학생 17',
      maskedDataUrl: doc3Url,
      maskedBase64Jpeg: '',
      maskRegions: [],
      maskConfirmed: true,
      docType: 'ATTENDANCE_RECOGNIZED',
      startDate: '2026-05-19',
      endDate: '2026-05-20',
      halfDayFlag: false,
      hasParentSignature: true,
      hasDoctorStamp: true,
      ocrConfidence: 'HIGH',
      ocrNotes: '의료기관 직인 및 격리 기간 확인 완료',
      reviewedByTeacher: true,
      source: 'sample',
    },
  ];
}
