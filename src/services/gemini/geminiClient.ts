import { GoogleGenAI } from '@google/genai';

export const GEMINI_MODEL = 'gemini-3.5-flash-lite' as const;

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

export function createGeminiClient(apiKey: string): GoogleGenAI {
  const trimmed = apiKey.trim();
  if (!trimmed) {
    throw new Error('Google AI Studio API 키가 설정되지 않았습니다.');
  }
  return new GoogleGenAI({ apiKey: trimmed });
}

export function isRateLimitError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const msg = String((err as { message?: unknown }).message ?? '');
  const status = (err as { status?: unknown; statusCode?: unknown }).status ??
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
