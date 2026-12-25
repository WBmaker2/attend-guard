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

    // 1. 기본 렌더링 & 7일 기한 초과 경보 확인
    await page.waitForSelector('text=AttendGuard');
    await page.waitForSelector('text=제출 기한(7일) 초과');

    // 2. 실명 표시 ↔ 익명 번호 표시 토글 검증 (DOM 내 실명 0건)
    await page.getByRole('button', { name: '로컬 실명 표시' }).click();
    const anonBody = await page.textContent('body');
    if (anonBody && anonBody.includes('김민준')) {
      throw new Error('Anonymous mode leaked student real name in DOM');
    }
    await page.getByRole('button', { name: '익명 번호 표시' }).click();

    // 3. 미제출 학부모 안내문 일괄 복사 미리보기 확인
    await page.getByRole('button', { name: /미제출 학부모 안내문 일괄 복사/ }).click();
    await page.waitForSelector('text=학생별 통합 학부모 안내 문자 일괄 초안');

    // 4. 출결 기록 직접 추가 모달 열기·추가 검증
    await page.getByRole('button', { name: /출결 직접 추가/ }).click();
    await page.waitForSelector('dialog[open]');
    await page.getByPlaceholder('예: 김민준').fill('신규학생');
    await page.getByRole('button', { name: '출결 추가' }).click();
    await page.waitForSelector('text=신규학생');

    // 5. 4번째 탭 (연간 출결·체험학습 원장) 전환 확인
    await page.getByRole('tab', { name: /연간 출결·체험학습 원장/ }).click();
    await page.waitForSelector('text=2026학년도 학생별 연간 출결');

    // 6. 엑셀 양식(.xlsx) 다운로드 후 다시 업로드 검증
    const [xlsxDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: /엑셀 양식/ }).click(),
    ]);
    const tmpXlsx = path.join(os.tmpdir(), 'attend-guard-test.xlsx');
    await xlsxDownload.saveAs(tmpXlsx);

    const fileInput = page.locator('input[aria-label="나이스 출결 엑셀 또는 CSV 파일 선택"]');
    await fileInput.setInputFiles(tmpXlsx);
    await page.waitForSelector('text=홍길동');

    // 7. 28명 샘플 복원 후 암호화 백업(.agbackup.json) 생성 검증
    await page.getByRole('button', { name: /28명 샘플/ }).click();
    await page.waitForSelector('text=김민준');

    await page.getByRole('button', { name: /암호화 백업/ }).click();
    await page.waitForSelector('dialog[open]');
    await page.getByPlaceholder('백업 암호화 비밀번호 (4자 이상)').fill('pass1234');
    const [backupDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('dialog[open]').getByRole('button', { name: '암호화 백업', exact: true }).click(),
    ]);
    const backupText = fs.readFileSync(await backupDownload.path(), 'utf8');
    if (backupText.includes('김민준') || !backupText.includes('attend-guard-encrypted-backup')) {
      throw new Error('Encrypted backup failed privacy check');
    }

    // 8. HWPX 다운로드 검증
    const [hwpxDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: /마감 점검표 \.hwpx/ }).click(),
    ]);
    const hwpxBytes = fs.readFileSync(await hwpxDownload.path());
    if (hwpxBytes.length < 1500 || hwpxBytes[0] !== 0x50 || hwpxBytes[1] !== 0x4b) {
      throw new Error('Downloaded .hwpx is invalid');
    }

    // 시각 검수용 스크린샷 2장 (메인 + 연간 원장)
    if (process.env.SCREENSHOT_DIR) {
      await page.getByRole('tab', { name: /월말 위험 경보/ }).click();
      await page.screenshot({
        path: path.join(process.env.SCREENSHOT_DIR, 'v1.4-main.png'),
        fullPage: false,
      });
      await page.getByRole('tab', { name: /연간 출결·체험학습 원장/ }).click();
      await page.screenshot({
        path: path.join(process.env.SCREENSHOT_DIR, 'v1.4-annual.png'),
        fullPage: false,
      });
    }

    if (consoleErrors.length > 0 || pageErrors.length > 0) {
      throw new Error(`Console/Page errors: ${JSON.stringify({ consoleErrors, pageErrors })}`);
    }

    console.log(
      JSON.stringify({
        ok: true,
        hwpxSizeBytes: hwpxBytes.length,
        backupEncrypted: true,
        excelRoundTrip: true,
        consoleErrors: 0,
        pageErrors: 0,
      }),
    );
  } finally {
    if (browser) await browser.close();
    if (server) server.kill('SIGTERM');
  }
})();
