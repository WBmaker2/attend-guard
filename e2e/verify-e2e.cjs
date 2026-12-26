const { chromium } = require('playwright');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

const PORT = 4179;
const URL = `http://127.0.0.1:${PORT}/`;

function startPreviewServer() {
  const child = spawn(
    'npx',
    ['vite', 'preview', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'],
    {
      cwd: path.resolve(__dirname, '..'),
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Preview server startup timeout')), 12000);
    child.stdout.on('data', (chunk) => {
      if (String(chunk).includes(String(PORT))) {
        clearTimeout(timer);
        resolve(child);
      }
    });
    child.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

(async () => {
  let server = null;
  let browser = null;

  try {
    server = await startPreviewServer();
    browser = await chromium.launch({
      headless: true,
      executablePath: process.env.CHROME_BIN || undefined,
    });
    const context = await browser.newContext({
      acceptDownloads: true,
      viewport: { width: 1366, height: 920 },
    });
    const page = await context.newPage();

    const consoleErrors = [];
    const pageErrors = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto(URL, { waitUntil: 'networkidle' });

    // 1. 기본 렌더링 & 7일 기한 초과 경보 + 3종 문자 톤 전환
    await page.waitForSelector('text=AttendGuard');
    await page.waitForSelector('text=제출 기한(7일) 초과');
    await page.getByRole('button', { name: '정중한 공문체' }).click();

    // 1b. 상단 API 키 설정 버튼 -> 오버레이 팝업(발급 링크, 연결 테스트, 공용 PC 미저장) 검증
    await page.getByRole('banner').getByRole('button', { name: 'API 키 설정' }).click();
    await page.waitForSelector('dialog[open]');
    const issueHref = await page.locator('dialog[open] a[href*="aistudio.google.com/apikey"]').getAttribute('href');
    if (issueHref !== 'https://aistudio.google.com/apikey') {
      throw new Error(`Expected AI Studio key URL, got ${issueHref}`);
    }
    await page.locator('dialog[open] #ag-gemini-api-key-input').fill('AIzaTestPublicPcOnlyKey1234');
    await page.locator('dialog[open] input[type="checkbox"]').check();
    if (process.env.SCREENSHOT_DIR) {
      await page.screenshot({
        path: path.join(process.env.SCREENSHOT_DIR, 'api-key-modal.png'),
        fullPage: false,
      });
    }
    await page.locator('dialog[open]').getByRole('button', { name: /임시 적용/ }).click();
    await page.waitForSelector('text=API 임시 키');
    const storedInLocalStorage = await page.evaluate(() =>
      localStorage.getItem('attend_guard_gemini_api_key'),
    );
    if (storedInLocalStorage !== null) {
      throw new Error('Public PC mode should NOT persist API key to localStorage');
    }

    // 2. 실명 표시 ↔ 익명 번호 표시 토글 검증 (DOM 내 실명 0건)
    await page.getByRole('button', { name: '로컬 실명 표시' }).click();
    const anonBody = await page.textContent('body');
    if (anonBody && anonBody.includes('김민준')) {
      throw new Error('Anonymous mode leaked student real name in DOM');
    }
    await page.getByRole('button', { name: '익명 번호 표시' }).click();

    // 3. 고정 학급 명단 추가 (29번 개근학생)
    await page.getByRole('button', { name: /고정 명단/ }).click();
    await page.waitForSelector('dialog[open]');
    await page.locator('dialog[open] textarea').fill('29 개근학생');
    await page.locator('dialog[open]').getByRole('button', { name: /명단 저장/ }).click();

    // 4. 탭 2: 교외체험학습 사전 승인 시뮬레이터 확인
    await page.getByRole('tab', { name: /교외체험학습 잔여/ }).click();
    await page.waitForSelector('text=교외체험학습 사전 승인 시뮬레이터');
    await page.waitForSelector('text=실차감 2일');

    // 5. 탭 4: 연간 원장 & 나이스 출결특기사항 "개근" 확인
    await page.getByRole('tab', { name: /연간 원장 & 생기부/ }).click();
    await page.waitForSelector('text=29번 개근학생');
    await page.waitForSelector('text=개근');

    // 6. 탭 5: 월간 캘린더 히트맵 + 학년부장 4개 반 취합 & 통합 .hwpx 다운로드
    await page.getByRole('tab', { name: /캘린더 · 학년 취합/ }).click();
    await page.waitForSelector('text=학급 출결 캘린더 히트맵');
    await page.getByRole('button', { name: /학년 4개 반 샘플/ }).click();
    await page.waitForSelector('text=5학년 1반');
    const [gradeHwpx] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: /학년 통합 점검표 \.hwpx/ }).click(),
    ]);
    const gradeHwpxBytes = fs.readFileSync(await gradeHwpx.path());
    if (gradeHwpxBytes.length < 1000) throw new Error('Grade rollup HWPX invalid');

    // 7. 마감 패키지 .zip (HWPX + CSV + 증빙철 + 안내문) 다운로드 검증
    const [zipDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: /마감 패키지 \.zip/ }).click(),
    ]);
    const zipBytes = fs.readFileSync(await zipDownload.path());
    if (zipBytes.length < 2000 || zipBytes[0] !== 0x50 || zipBytes[1] !== 0x4b) {
      throw new Error('Closing package ZIP invalid');
    }

    // 8. 엑셀 양식(.xlsx) 다운로드 후 다시 업로드 라운드트립 검증
    await page.getByRole('tab', { name: /월말 위험 경보/ }).click();
    const [xlsxDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: /엑셀 양식/ }).click(),
    ]);
    const tmpXlsx = path.join(os.tmpdir(), 'attend-guard-v2-test.xlsx');
    await xlsxDownload.saveAs(tmpXlsx);
    await page.locator('input[aria-label="나이스 출결 엑셀 또는 CSV 파일 선택"]').setInputFiles(tmpXlsx);
    await page.waitForSelector('text=1번 홍길동');

    // 9. 28명 샘플 복원 후 스크린샷 저장
    await page.getByRole('button', { name: /28명 샘플/ }).click();
    await page.waitForSelector('text=김민준');

    if (process.env.SCREENSHOT_DIR) {
      await page.getByRole('tab', { name: /교외체험학습 잔여/ }).click();
      await page.screenshot({
        path: path.join(process.env.SCREENSHOT_DIR, 'v2.0-simulator.png'),
        fullPage: false,
      });
      await page.getByRole('tab', { name: /캘린더 · 학년 취합/ }).click();
      await page.getByRole('button', { name: /학년 4개 반 샘플/ }).click();
      await page.screenshot({
        path: path.join(process.env.SCREENSHOT_DIR, 'v2.0-calendar-grade.png'),
        fullPage: false,
      });
    }

    if (consoleErrors.length > 0 || pageErrors.length > 0) {
      throw new Error(`Console/Page errors: ${JSON.stringify({ consoleErrors, pageErrors })}`);
    }

    console.log(
      JSON.stringify({
        ok: true,
        closingZipBytes: zipBytes.length,
        gradeHwpxBytes: gradeHwpxBytes.length,
        consoleErrors: 0,
        pageErrors: 0,
      }),
    );
  } finally {
    if (browser) await browser.close();
    if (server) server.kill('SIGTERM');
  }
})();
