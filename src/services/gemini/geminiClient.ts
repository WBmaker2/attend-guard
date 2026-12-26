import { GoogleGenAI } from '@google/genai';

export const GEMINI_MODEL = 'gemini-3.5-flash-lite' as const;
export const GOOGLE_AI_STUDIO_API_KEY_URL = 'https://aistudio.google.com/apikey';

const API_KEY_STORAGE_KEY = 'attend_guard_gemini_api_key';

export function getStoredGeminiApiKey(): string {
  try {
    return localStorage.getItem(API_KEY_STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

export function setStoredGeminiApiKey(apiKey: string): void {
  try {
    const trimmed = apiKey.trim();
    if (!trimmed) {
      localStorage.removeItem(API_KEY_STORAGE_KEY);
    } else {
      localStorage.setItem(API_KEY_STORAGE_KEY, trimmed);
    }
  } catch {
    // ignore storage errors in private mode
  }
}

export function clearStoredGeminiApiKey(): void {
  try {
    localStorage.removeItem(API_KEY_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function createGeminiClient(apiKey: string): GoogleGenAI {
  const trimmed = apiKey.trim();
  if (!trimmed) {
    throw new Error('Google AI Studio API 키가 설정되지 않았습니다.');
  }
  return new GoogleGenAI({ apiKey: trimmed });
}

export interface ApiKeyTestResult {
  ok: boolean;
  latencyMs: number;
  model: string;
  message: string;
}

/**
 * 입력한 Google AI Studio API 키가 gemini-3.5-flash-lite 모델과 정상 통신하는지 경량 테스트합니다.
 * - Zero-PII: 개인정보가 전혀 없는 단순 핑 문장("OK")만 전송하며 store: false로 호출합니다.
 */
export async function testGeminiApiKey(apiKey: string): Promise<ApiKeyTestResult> {
  const trimmed = apiKey.trim();
  if (!trimmed) {
    return {
      ok: false,
      latencyMs: 0,
      model: GEMINI_MODEL,
      message: '테스트할 API 키를 먼저 입력해 주세요.',
    };
  }

  const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
  try {
    const ai = createGeminiClient(trimmed);
    const response = await ai.interactions.create({
      model: GEMINI_MODEL,
      store: false,
      input: '연결 확인용 테스트입니다. OK 라고만 짧게 답해줘.',
      generation_config: {
        thinking_level: 'minimal',
      },
    });
    const endedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const latencyMs = Math.max(1, Math.round(endedAt - startedAt));
    const reply = (response.output_text ?? '').trim();

    return {
      ok: true,
      latencyMs,
      model: GEMINI_MODEL,
      message: `연결 성공 (${latencyMs}ms · ${GEMINI_MODEL}${reply ? ` · 응답: "${reply.slice(0, 20)}"` : ''})`,
    };
  } catch (err) {
    const endedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const latencyMs = Math.max(1, Math.round(endedAt - startedAt));
    const rawMsg = err instanceof Error ? err.message : String(err ?? '알 수 없는 오류');
    const friendly =
      /401|403|API_KEY_INVALID|invalid/i.test(rawMsg)
        ? '유효하지 않은 API 키이거나 접근 권한이 없습니다. Google AI Studio에서 키를 다시 확인해 주세요.'
        : isRateLimitError(err)
          ? 'API 호출 한도(429)에 도달했습니다. 잠시 후 다시 테스트해 주세요.'
          : `연결 실패: ${rawMsg}`;

    return {
      ok: false,
      latencyMs,
      model: GEMINI_MODEL,
      message: friendly,
    };
  }
}

export function isRateLimitError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const msg = String((err as { message?: unknown }).message ?? '');
  const status =
    (err as { status?: unknown; statusCode?: unknown }).status ??
    (err as { statusCode?: unknown }).statusCode;
  return status === 429 || /\b429\b|RESOURCE_EXHAUSTED|rate limit|quota/i.test(msg);
}

export async function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * 429 레이트 리밋 발생 시 지수 백오프 재시도를 수행합니다.
 */
export async function withRateLimitRetry<T>(
  fn: () => Promise<T>,
  maxRetries = 2,
  baseDelayMs = 1500,
): Promise<T> {
  let attempt = 0;
  while (true) {
    try {
      return await fn();
    } catch (err) {
      if (attempt < maxRetries && isRateLimitError(err)) {
        const delay = baseDelayMs * Math.pow(2, attempt);
        await sleep(delay);
        attempt += 1;
        continue;
      }
      throw err;
    }
  }
}
