// 스트리밍 응답을 다루는 순수 함수들. Bun 전용 API를 쓰지 않는다.

/** 청크 단위로 SSE 텍스트를 받아 완결된 `data:` 줄의 페이로드만 반환하는 파서를 만든다. */
export function createSseParser(): (chunk: string) => string[] {
  let buffer = '';
  return (chunk) => {
    buffer += chunk;
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? '';
    return lines
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).trim());
  };
}

function parseData<T>(data: string): T {
  try {
    return JSON.parse(data) as T;
  } catch {
    throw new Error('응답을 해석할 수 없습니다. 다시 시도해주세요.');
  }
}

// index.ts의 mapError가 메시지의 '503'/'429'로 상태를 판별하므로 에러 타입에 상태 코드를 붙인다.
const ANTHROPIC_ERROR_STATUS: Record<string, string> = {
  overloaded_error: '503',
  rate_limit_error: '429',
};

/** Anthropic 스트림 이벤트(JSON 문자열)에서 텍스트 조각을 꺼낸다. */
export function extractAnthropicText(data: string): string {
  const event = parseData<{
    type: string;
    delta?: { type?: string; text?: string };
    error?: { type?: string };
  }>(data);
  if (event.type === 'error') {
    const type = event.error?.type ?? 'unknown';
    const status = ANTHROPIC_ERROR_STATUS[type];
    throw new Error(`Claude API error: ${status ? `${status} ` : ''}${type}`);
  }
  if (event.type === 'content_block_delta' && event.delta?.type === 'text_delta') {
    return event.delta.text ?? '';
  }
  return '';
}

/** Gemini 스트림 청크(JSON 문자열)에서 텍스트 조각을 꺼낸다. MAX_TOKENS면 에러를 던진다. */
export function extractGoogleText(data: string): string {
  const chunk = parseData<{
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
      finishReason?: string;
    }>;
  }>(data);
  const candidate = chunk.candidates?.[0];
  if (candidate?.finishReason === 'MAX_TOKENS') {
    throw new Error('생성된 코드가 너무 길어 잘렸습니다. 더 간단한 컴포넌트를 요청해주세요.');
  }
  return candidate?.content?.parts?.map((part) => part.text ?? '').join('') ?? '';
}

/** 클라이언트로 보낼 이벤트를 NDJSON 한 줄로 직렬화한다. */
export function encodeEvent(event: unknown): string {
  return `${JSON.stringify(event)}\n`;
}
