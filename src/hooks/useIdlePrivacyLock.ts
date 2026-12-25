import { useEffect } from 'react';

/**
 * 교무실 공용 PC 개인정보 보호용 유휴 자동 익명 잠금 훅
 * - idleMinutes 동안 마우스·키보드·터치 입력이 없으면 자동으로 실명 표시를 익명 번호 표시로 전환합니다.
 */
export function useIdlePrivacyLock(opts: {
  enabled: boolean;
  idleMinutes: number;
  onLock: () => void;
}) {
  const { enabled, idleMinutes, onLock } = opts;

  useEffect(() => {
    if (!enabled || idleMinutes <= 0) return;

    const timeoutMs = idleMinutes * 60 * 1000;
    let timer = window.setTimeout(onLock, timeoutMs);

    const reset = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(onLock, timeoutMs);
    };

    const events: Array<keyof WindowEventMap> = [
      'pointerdown',
      'keydown',
      'mousemove',
      'scroll',
    ];
    events.forEach((ev) => window.addEventListener(ev, reset, { passive: true }));

    return () => {
      window.clearTimeout(timer);
      events.forEach((ev) => window.removeEventListener(ev, reset));
    };
  }, [enabled, idleMinutes, onLock]);
}
