// localStorage는 비활성화되거나 가득 찰 수 있고 값이 손상될 수 있다.
// 어떤 경우에도 앱이 깨지지 않도록 모든 접근을 보호하고 fallback으로 되돌린다.

export function readStorage<T>(
  key: string,
  fallback: T,
  parse?: (raw: unknown) => T | null,
): T {
  try {
    const stored = localStorage.getItem(key);
    if (stored === null) return fallback;

    const raw: unknown = JSON.parse(stored);
    if (!parse) return raw as T;

    return parse(raw) ?? fallback;
  } catch {
    return fallback;
  }
}

export function writeStorage(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // 저장 실패(용량 초과 등)는 무시한다. 이번 세션의 메모리 상태는 유지된다.
  }
}
