# 📅 AttendGuard (`attend-guard`) — 월말 출결 마감 & 교외체험학습 잔여일수·증빙 누락 점검관 구현 계획서

> [!NOTE]
> **프로젝트 개요**: Google AI Studio 무료 API 키(BYOK)와 **`gemini-3.5-flash-lite`** 모델의 **마스킹된 결석계·체험학습 신청서 다건 배치 OCR + `Code Execution` 출결·증빙 교차 검산**을 **100% 로컬 결정론적 출결 규칙 엔진(교외체험학습 잔여일수, 3일 이상 병결 진단서 체크, 미인정결석 경보)**과 결합하여, 담임교사의 월말 나이스(NEIS) 출결 마감 오류와 학기말 정정대장 사고를 예방하고 **월말 출결 점검표(`.hwpx`/CSV)와 증빙 미제출 학부모 안내 문자**를 자동 생성하는 **Vite + React + TypeScript 기반 학급경영 웹앱**입니다.
>
> * **영어 프로젝트명**: `AttendGuard`
> * **권장 프로젝트 폴더명**: `attend-guard`

> [!CAUTION]
> **학생 출결·병결 진단서 개인정보 보호(Zero-PII) 및 오프라인 단독 모드 설계**
> * 나이스 출결표와 결석계·의사 진단서에는 **학생 실명, 학번, 주민등록번호, 상세 병명** 등 민감 개인정보가 포함됩니다.
> * 본 앱은 **① API 키 없이 브라우저 로컬에서만 동작하는 [오프라인 출결·잔여일수 점검 단독 모드]**를 기본 제공하며, **② AI 증빙 OCR 사용 시에도 CSV의 `성명·학번`은 브라우저 메모리(`LocalClassRoster`)에만 분리 보관하고, 결석계·진단서 사진은 로컬 Canvas 일괄 가림막으로 실명·주민번호·상세 진단명 영역을 덮은 뒤 `결석 기간·결석 유형(병결/체험학습/출석인정)·서명 유무`만 추출**합니다.

---

## 1. 기획 목표 및 현장 업무 해결 가치

* **대상 사용자**: 초·중·고등학교 담임교사, 교무실 출결 마감 점검 담당 교사
* **해결하는 현장 Pain Point**:
  1. **교외체험학습 연간 한도 초과 사고**: 학교별 연간 허용 일수(예: 15일 또는 20일, 반일·시간 단위 누적 포함)와 공휴일·재량휴업일 제외 실일수를 수동으로 더하다 초과 승인하여 추후 미인정결석으로 정정하는 민원 발생.
  2. **증빙서류 누락으로 인한 감사 지적**: 연속 병결 3일 이상 시 의사 진단서·소견서 필수 첨부, 감염병·경조사 출석인정 결석 증빙, 교외체험학습 신청서·결과보고서 2종 세트 누락 여부를 매달 말 수작업 대조하느라 야근.
  3. **미인정결석 조기 경보 누락**: 연속 미인정결석(2일 이상)이나 월 누적 지각·조퇴·결과 패턴을 적시에 파악해 가정 연락 및 생활지도 근거를 남길 체계적 대시보드 부재.

---

## 2. 시스템 아키텍처 및 기술 스택 (Vite + React + TypeScript)

```mermaid
flowchart TD
    subgraph Client["🖥️ attend-guard (Vite + React + TypeScript Zero-PII BYOK SPA)"]
        Import["📥 나이스 출결 CSV & 학교 규칙 설정<br/>월간 출결표 · 연간 체험학습 한도(15~20일) · 학교 재량휴업일"]
        Anon["🔐 로컬 익명화 & 증빙 Canvas 가림막<br/>학생 실명 → 학생 01~30 분리 · 결석계 실명/주민번호/병명 마스킹"]
        L1["🧮 Layer 1: 100% 로컬 출결 규칙 엔진 (오프라인 가능)<br/>체험학습 잔여일수 · 연속병결 3일 진단서 체크 · 미인정결석 경보"]
        Dash["📊 3-Tab 월말 출결 마감 대시보드<br/>위험 경보 피드 · 체험학습 잔여 게이지 · 증빙 서류 대조표"]
        Export["📦 출력 엔진<br/>월말 출결 점검표 .hwpx · 실명 재결합 CSV · 학부모 안내 문자 복사"]
        DB[("💾 IndexedDB & localStorage<br/>API 키 · 월별 누적 출결 이력 · 학교 공휴일/재량휴업일 설정")]
    end

    subgraph Gemini["⚡ Gemini 3.5 Flash-Lite 2단계 증빙 OCR & 출결 교차 검산 파이프라인"]
        S1["Stage 1: 마스킹 증빙서류 다건 배치 OCR<br/>3~5장 인라인 배치(<2MB) · thinking: minimal · JSON Schema<br/>증빙 유형 · 시작/종료일 · 사유 분류 · 서명/직인 유무 · 신뢰도"]
        S2["Stage 2: 출결표 ↔ 증빙 교차 검산 & 안내 문구 생성<br/>tools: code_execution · thinking: medium · JSON Schema<br/>날짜 불일치 검출 · 누락 증빙 학부모 완곡 안내 문자 초안"]
    end

    Import --> Anon --> L1
    L1 -->|"오프라인 단독 모드: 즉시 점검 완료"| Dash
    Anon -->|"마스킹 결석계·신청서 사진"| S1
    L1 --> S2
    S1 -->|"증빙 구조화 JSON"| S2 --> Dash --> Export
    Anon -.->|"내보내기·안내문자 조립 시 브라우저 로컬에서만 실명 결합"| Export
    Dash <--> DB
```

### 핵심 기술 스택

| 영역 | 기술 / 라이브러리 | 선정 이유 |
| :--- | :--- | :--- |
| **프레임워크 / 빌드** | **Vite 6 + React 19 + TypeScript** | 월별 출결 대시보드 및 증빙 매칭 UI, GitHub Pages 정적 배포 |
| **스타일링** | **Tailwind CSS v4** + `lucide-react` | 잔여일수 위험 게이지, 증빙 완료/누락 신호등 배지, A4 인쇄 |
| **Gemini API 연동** | **`@google/genai` (최신 Interactions API)** | `gemini-3.5-flash-lite` 인라인 멀티 이미지 OCR, `code_execution` 날짜 교차 검산, `response_format` JSON |
| **전처리 / 파싱 / 저장** | **HTML5 Canvas** + **`papaparse`** + **Zod** + **`idb`** | 증빙 개인정보 마스킹·1600px 압축, 나이스 출결 CSV 파싱, 학기 누적 `IndexedDB` 영속화 |
| **`.hwpx` 출력** | **`jszip`** + 커스텀 **OWPML(KS X 6101) `.hwpx` 빌더** | 월말 출결 마감 자체 점검표 & 증빙 체크리스트 `.hwpx` 생성 |
| **테스트** | **Vitest** + **Playwright** | 공휴일 제외 실일수 계산, 체험학습 반일 누적, 연속 병결 3일 판정, Zero-PII·HWPX 검증 |

---

## 3. Layer 1: 100% 로컬 출결 규칙 엔진 (`attendanceRuleEngine.ts`)

1. **교외체험학습 잔여일수 정밀 계산**:
   * 학교별 연간 상한(초 15~20일, 중·고 학교 규정 커스텀) 대비 `누적 사용 일수(전일 1.0 + 반일 0.5)`를 한국 법정 공휴일·주말·학교 재량휴업일을 자동 제외하고 정확히 합산합니다.
   * 잔여일수 `3일 이하`는 주의(주황), `0일 미만 초과`는 치명(빨강) 경보를 즉시 띄웁니다.
2. **연속 병결 3일 이상 의사 진단서·소견서 필수 체크**:
   * 나이스 출결표에서 동일 학생의 병결이 주말을 끼고라도 수업일 기준 **연속 3일 이상** 발생하면 자동으로 `진단서/의사소견서 필수` 증빙 슬롯을 생성합니다.
3. **미인정결석·지각·조퇴 조기 경보**:
   * 연속 미인정결석 2일 이상(장기결석 전조) 또는 월 누적 미인정 지각·조퇴·결과 3회 이상 시 생활지도·가정 연락 알림 카드를 생성합니다.

---

## 4. Layer 2: `gemini-3.5-flash-lite` 증빙 OCR & 교차 검산 파이프라인

> [!IMPORTANT]
> **API 최적화 및 개인정보 보호 원칙**
> * **로컬 Canvas 가림막 강제**: 결석계·체험학습 신청서·진단서 사진 업로드 시 상단 인적사항(실명·생년월일·주민번호)과 진단서 병명 상세 영역을 로컬 Canvas로 덮고 1600px JPEG(약 300 KB)로 압축한 뒤 3~5장 배치(< 2 MB)로 전송합니다.
> * **구형 파라미터 제거**: `temperature`, `top_p`, `top_k`를 제거하고 `generation_config.thinking_level`만 단계별로 제어합니다.

### 4.1. 단계별 API 호출 시퀀스

```mermaid
sequenceDiagram
    autonumber
    actor Teacher as 담임교사
    participant App as attend-guard 앱 (Zero-PII)
    participant L1 as Layer 1: 로컬 출결 엔진
    participant S1 as Stage 1: 증빙 배치 OCR<br/>(minimal + JSON)
    participant S2 as Stage 2: 교차 검산 & 안내문<br/>(code_execution + medium)

    Teacher->>App: 월간 출결 CSV 업로드 + (선택) 결석계·체험학습 신청서 사진 업로드
    App->>App: 실명 로컬 분리(학생 01~30) + 증빙 사진 개인정보 Canvas 마스킹
    App->>L1: 체험학습 잔여일수 · 연속병결 3일 · 미인정결석 즉시 1차 판정
    L1-->>Teacher: 오프라인 1차 점검 결과 즉시 표시
    opt 증빙 사진 자동 대조 실행 시
        loop 3~5장 증빙 배치 (429 시 순차 폴백)
            App->>S1: 마스킹된 증빙 사진 3~5장 → 유형·기간·서명 유무 추출
            S1-->>App: 증빙 구조화 JSON (저신뢰 시 수동 검수 표시)
        end
        App->>S2: 익명 출결 이벤트 + 추출 증빙 목록 + 공휴일 목록 + code_execution
        S2-->>App: 날짜 불일치 · 누락 증빙 목록 · 학부모 완곡 안내 문자 템플릿 JSON
    end
    App-->>Teacher: 월말 출결 마감 대시보드 & 점검표(.hwpx/CSV) · 안내 문자 복사 활성화
```

### 4.2. 핵심 Interactions API 요청 코드 스니펫

```typescript
// Stage 1: 마스킹된 결석계·체험학습 신청서 배치 OCR (thinking_level: minimal)
const stage1Response = await ai.interactions.create({
  model: "gemini-3.5-flash-lite",
  input: [
    {
      type: "text",
      text: `아래 ${batch.length}장의 출결 증빙 서류(개인정보 마스킹 완료)에서 마감 대조에 필요한 항목만 JSON으로 추출해줘.
- docType: "ABSENCE_NOTE"(결석계) | "MEDICAL_CERT"(진단서/진료확인서) | "FIELD_TRIP_APPLY"(교외체험학습 신청서) | "FIELD_TRIP_REPORT"(교외체험학습 보고서) | "ATTENDANCE_RECOGNIZED"(출석인정 증빙) | "UNKNOWN"
- startDate / endDate: YYYY-MM-DD
- halfDayFlag: 반일(시간제) 여부
- hasParentSignature: 보호자 서명/날인 존재 여부 (boolean)
- hasDoctorStamp: 의료기관 직인 존재 여부 (진단서류인 경우)
- ocrConfidence: "HIGH" | "MEDIUM" | "LOW_CHECK_NEEDED"`,
    },
    ...batch.flatMap((item) => [
      { type: "text" as const, text: `[${item.docId} / 익명번호: ${item.studentAnonId}]` },
      { type: "image" as const, data: item.maskedBase64Jpeg, mime_type: "image/jpeg" as const },
    ]),
  ],
  response_format: {
    type: "text",
    mime_type: "application/json",
    schema: evidenceOcrBatchJsonSchema,
  },
  generation_config: { thinking_level: "minimal" },
});
```

---

## 5. 출력 엔진 설계 (월말 출결 점검표 `.hwpx` · CSV · 학부모 안내 문자)

* **월말 출결 마감 점검표 `.hwpx` (`attendReportHwpxBuilder.ts`)**: `JSZip` + `mimetype` 무압축(`STORE`) 최우선 기록, A4 공문 여백, XML 특수문자 이스케이프. ① 월간 출결 요약 표(결석·지각·조퇴·결과 유형별 합계), ② **증빙서류 구비 확인 대장(`<hp:tbl>`: 번호·일자·유형·필수 증빙·제출 여부)**, ③ 교외체험학습 연간 누적·잔여일수 현황 표, ④ 담임 확인란.
* **증빙 미제출 학부모 완곡 안내 문자**: 브라우저 로컬에서 학생 성명만 치환해 하이클래스/e알리미·문자에 바로 붙여넣기 가능.

---

## 6. UI/UX 화면 구성 명세 및 프로젝트 디렉토리 구조 (`attend-guard/`)

### 화면 레이아웃
* **상단 마감 KPI 바**: `마감 준비도 92%` · `🚨 체험학습 한도 주의 2명` · `📎 증빙 누락 3건` · `⚠️ 미인정 경보 1명` · `[🔌 오프라인 모드]` · `[📄 마감 점검표 .hwpx]` · `[📊 CSV]`
* **3-Tab 워크스페이스**:
  * **탭 1 — 월말 위험 경보 & 증빙 누락 피드**: 즉시 조치할 항목(진단서 누락, 체험학습 보고서 미제출, 날짜 불일치) 우선 정렬 + `[💬 학부모 안내 문자 복사]`
  * **탭 2 — 교외체험학습 잔여일수 보드**: 학생별 사용 일수 / 잔여 일수 프로그레스 바 + 신청서·결과보고서 2종 완료 체크
  * **탭 3 — 증빙 사진 OCR 검수 그리드**: 마스킹된 증빙 사진 ↔ 추출 기간·유형 대조 및 인라인 수정

### 프로젝트 디렉토리 구조

```text
attend-guard/
├── index.html
├── package.json                        # react, vite, tailwindcss, @google/genai, zod, papaparse, jszip, idb, lucide-react, vitest
├── vite.config.ts
├── tsconfig.json
└── src/
    ├── main.tsx
    ├── App.tsx
    ├── types/
    │   └── attendance.ts               # SchoolAttendPolicy, StudentAttendanceRow, EvidenceDocItem, AttendanceAlert
    ├── constants/
    │   └── koreanHolidays.ts           # 법정 공휴일 + 학교 재량휴업일 설정
    ├── schemas/
    │   └── attendSchemas.ts            # Stage 1·2 JSON Schema & Zod 검증기
    ├── services/
    │   ├── privacy/
    │   │   ├── classRosterAnonymizer.ts # 성명·학번 로컬 분리 & 학생 01~30 매핑
    │   │   └── evidenceCanvasMasker.ts # 결석계/진단서 실명·주민번호·상세병명 로컬 Canvas 마스킹
    │   ├── rules/
    │   │   └── attendanceRuleEngine.ts # 공휴일 제외 체험학습 잔여일수, 3일 연속 병결, 미인정 경보 결정론적 엔진
    │   ├── gemini/
    │   │   ├── geminiClient.ts         # @google/genai 래퍼, 429 순차 폴백
    │   │   └── evidenceOcrPipeline.ts  # Stage 1 배치 OCR → Stage 2 code_execution 날짜 교차 검산
    │   ├── export/
    │   │   ├── attendReportHwpxBuilder.ts # 월말 출결 마감 점검표 .hwpx 빌더 (mimetype STORE)
    │   │   ├── parentNoticeFormatter.ts # 증빙 미제출 학부모 안내 문자 로컬 조립기
    │   │   └── templates/              # containerXml.ts, contentHpf.ts, headerXml.ts, attendSectionXml.ts
    │   └── storage/
    │       └── attendDb.ts             # IndexedDB 월별 누적 출결·증빙 체크포인트 보관
    ├── hooks/
    │   └── useAttendanceAudit.ts
    ├── components/
    │   ├── PolicyAndImportPanel.tsx    # 출결 CSV 업로드 + 연간 체험학습 한도/재량휴업일 설정
    │   ├── EvidenceMaskingModal.tsx    # 증빙 사진 로컬 가림막 스튜디오
    │   └── tabs/
    │       ├── AlertAndMissingTab.tsx  # 위험 경보 & 누락 증빙 피드 + 안내 문자 복사
    │       ├── FieldTripQuotaTab.tsx   # 학생별 교외체험학습 누적/잔여일수 보드
    │       └── EvidenceReviewTab.tsx   # 증빙 OCR 검수 그리드
    └── __tests__/
        ├── attendanceRuleEngine.test.ts # 공휴일 제외 체험학습 잔여, 연속병결 3일, 반일 0.5 누적 단위 테스트
        ├── classRosterAnonymizer.test.ts # Zero-PII 단언 테스트
        └── attendReportHwpxBuilder.test.ts # .hwpx ZIP 구조(mimetype STORE) 및 XML 유효성 테스트
```

---

## 7. 단계별 개발 로드맵 및 검증 체크리스트

```mermaid
flowchart LR
    P1["Phase 1<br/>출결 CSV · 익명화 &<br/>로컬 출결 규칙 엔진"] --> P2["Phase 2<br/>증빙 로컬 가림막 &<br/>Stage 1 배치 OCR"]
    P2 --> P3["Phase 3<br/>Stage 2 날짜 교차 검산 &<br/>3-Tab 대시보드"]
    P3 --> P4["Phase 4<br/>월말 점검표 .hwpx &<br/>학부모 안내 문자"]
    P4 --> P5["Phase 5<br/>Vitest/Playwright 검증 &<br/>배포"]
```

* **자동화 검증 (`npx vitest run` / Playwright)**:
  * `attendanceRuleEngine`: 목·금·월 연속 3수업일 병결(주말 포함)을 정확히 "진단서 필수"로 판정하고, 공휴일이 낀 5일간 체험학습 신청에서 공휴일을 제외한 실차감 4일로 계산하는지 검증.
  * `attendReportHwpxBuilder`: `mimetype` 무압축 최우선 배치 및 출결 점검표 XML 유효성 검증.
* **수동 실사용 검증**: 28명 학급 월간 모의 출결 CSV(체험학습 한도 임박 2명, 연속 병결 3일 진단서 누락 1명, 신청서만 있고 결과보고서 누락 2명)와 샘플 결석계 사진을 투입해 ① 오프라인 모드 및 OCR 교차 대조 정확도, ② 한컴 한글에서 월말 점검표 `.hwpx` 정상 출력 여부를 확인.
