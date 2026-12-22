export const MAX_HISTORY = 20;

/** localStorage에서 읽은 값을 검증한다. 공백 정리, 중복 제거(처음 것 유지), 최대 개수 적용. 배열이 아니면 null. */
export function parseHistory(raw: unknown): string[] | null {
  if (!Array.isArray(raw)) return null;

  const cleaned = raw
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim())
    .filter(Boolean);

  return Array.from(new Set(cleaned)).slice(0, MAX_HISTORY);
}

/** 새 프롬프트를 맨 앞에 추가한다. 중복은 제거하고 최대 개수를 넘으면 오래된 것부터 버린다. */
export function addPrompt(history: string[], prompt: string): string[] {
  const trimmed = prompt.trim();
  if (!trimmed) return history;

  return [trimmed, ...history.filter((item) => item !== trimmed)].slice(0, MAX_HISTORY);
}
