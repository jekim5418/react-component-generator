// AI 응답 텍스트를 react-live에서 실행 가능한 코드로 정규화하는 순수 함수들.
// 부수효과(Bun.serve 등)가 없어 단위 테스트가 가능하다.

/** 응답에 섞여 나온 마크다운 코드펜스(```)를 제거한다. */
export function stripCodeFences(text: string): string {
  return text
    .replace(/^```(?:jsx|tsx|javascript|typescript)?\n?/gm, '')
    .replace(/```$/gm, '')
    .trim();
}

/**
 * react-live(noInline)는 `render(...)` 호출이 있어야 미리보기를 그린다.
 * 응답에 render 호출이 없으면 첫 컴포넌트 선언을 찾아 자동으로 주입한다.
 */
export function ensureRenderCall(code: string): string {
  if (/\brender\s*\(/.test(code)) return code;

  const match = code.match(/(?:const|function)\s+([A-Z]\w+)/);
  if (match) {
    return `${code}\n\nrender(<${match[1]} />);`;
  }
  return code;
}

export type Provider = 'anthropic' | 'google';

export interface GenerateRequest {
  prompt: string;
  apiKey?: string;
  provider: Provider;
}

export type GenerateRequestResult =
  | { ok: true; value: GenerateRequest }
  | { ok: false; error: string };

const PROVIDERS: readonly Provider[] = ['anthropic', 'google'];

export const PROMPT_MAX_LENGTH = 2000;
export const API_KEY_MAX_LENGTH = 512;

/** 요청 본문(신뢰할 수 없는 JSON)을 검증하고 정규화한다. */
export function validateGenerateRequest(body: unknown): GenerateRequestResult {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return { ok: false, error: '요청 본문이 올바르지 않습니다.' };
  }
  const { prompt, apiKey, provider = 'anthropic' } = body as Record<string, unknown>;

  if (typeof prompt !== 'string' || prompt.trim() === '') {
    return { ok: false, error: '프롬프트를 입력해주세요.' };
  }
  if (prompt.trim().length > PROMPT_MAX_LENGTH) {
    return { ok: false, error: `프롬프트는 ${PROMPT_MAX_LENGTH}자 이하로 입력해주세요.` };
  }
  if (typeof provider !== 'string' || !PROVIDERS.includes(provider as Provider)) {
    return { ok: false, error: '지원하지 않는 provider입니다.' };
  }
  if (apiKey !== undefined && typeof apiKey !== 'string') {
    return { ok: false, error: 'API 키 형식이 올바르지 않습니다.' };
  }
  // 붙여넣기로 따라온 앞뒤 공백/개행은 제거한다. 비면 없는 것으로 보고 서버 키로 폴백한다.
  const key = apiKey?.trim();
  if (key && (key.length > API_KEY_MAX_LENGTH || /\s/.test(key))) {
    return { ok: false, error: 'API 키 형식이 올바르지 않습니다.' };
  }

  return {
    ok: true,
    value: { prompt: prompt.trim(), apiKey: key || undefined, provider: provider as Provider },
  };
}

const LOCAL_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

/** Origin 헤더가 있으면 localhost 출처여야 한다. 헤더가 없으면(같은 출처 요청, curl) 통과한다. */
export function isAllowedOrigin(origin: string | null): boolean {
  return origin === null || LOCAL_ORIGIN.test(origin);
}

/** 프리플라이트 없이 보낼 수 있는 Content-Type(text/plain 등)은 거절하기 위해 JSON만 허용한다. */
export function isJsonContentType(contentType: string | null): boolean {
  return /^application\/json\s*(;|$)/i.test(contentType ?? '');
}

/** 로컬 개발 출처(localhost)만 CORS를 허용한다. 그 외 출처에는 허용 헤더를 주지 않는다. */
export function corsHeadersFor(origin: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    Vary: 'Origin',
  };
  if (origin && LOCAL_ORIGIN.test(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
  }
  return headers;
}
