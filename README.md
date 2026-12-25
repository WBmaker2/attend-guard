# AttendGuard (`attend-guard`)

월말 나이스(NEIS) 출결 마감 오류와 학기말 정정대장 사고를 예방하는 **Zero-PII 학급경영 웹앱**입니다.

- **라이브 배포**: https://wbmaker2.github.io/attend-guard/

## 주요 기능

- **Zero-PII 로컬 익명화 & Canvas 가림막**: 나이스 출결 CSV의 성명·학번은 브라우저 로컬 메모리에만 보관하며, 결석계·진단서·체험학습 신청서 사진은 로컬 Canvas로 인적사항 및 병명 영역을 마스킹한 뒤 1600px JPEG로 압축합니다.
- **100% 오프라인 출결 규칙 엔진**: 대한민국 법정 공휴일 및 학교 재량휴업일을 제외한 교외체험학습 잔여일수(반일 0.5일 누적 포함), 주말 포함 연속 3수업일 병결 진단서 필수 체크, 신청서·결과보고서 2종 세트 점검, 미인정결석·지각 조기 경보를 오프라인에서 즉시 수행합니다.
- **Gemini 3.5 Flash-Lite 2단계 증빙 OCR & Code Execution 교차 검산 (BYOK)**: 마스킹된 증빙 배치 OCR(`thinking_level: "minimal"`) 및 `code_execution` 기반 날짜 교차 검산·학부모 완곡 안내 문자 초안 생성을 지원합니다.
- **월말 출결 점검표 `.hwpx` / CSV / 학부모 안내 문자 출력**: OWPML(KS X 6101) 규격 `.hwpx`(`mimetype` 무압축 `STORE` 최우선 배치)와 실명 재결합 CSV를 로컬에서 즉시 생성합니다.

## 로컬 실행

```bash
npm install
npm run dev     # 개발 서버
npm test        # Vitest 단위 테스트
npm run build   # 프로덕션 빌드
```
