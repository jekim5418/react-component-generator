import { stripCodeFences, ensureRenderCall } from './generator';

/** 사용자에게 그대로 보여줘도 안전한 에러(키·URL 등이 섞일 수 없는 우리 쪽 메시지). */
export class PublicError extends Error {}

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
    throw new PublicError('응답을 해석할 수 없습니다. 다시 시도해주세요.');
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
    throw new PublicError('생성된 코드가 너무 길어 잘렸습니다. 더 간단한 컴포넌트를 요청해주세요.');
  }
  return candidate?.content?.parts?.map((part) => part.text ?? '').join('') ?? '';
}

/** 클라이언트로 보낼 이벤트를 NDJSON 한 줄로 직렬화한다. */
export function encodeEvent(event: unknown): string {
  return `${JSON.stringify(event)}\n`;
}

const PROVIDER_STATUS_ONLY = /^(Claude|Gemini) API error: [\w ]+$/;
const GENERIC_ERROR = '생성 중 오류가 발생했습니다. 잠시 후 다시 시도해주세요.';

/**
 * 에러를 HTTP 상태 코드와 사용자 메시지로 매핑한다.
 * 503/429 판별은 메시지의 상태 코드 문자열에 의존하므로 provider 에러 메시지에 상태 코드를 유지한다.
 * 상태 코드만 담은 provider 메시지와 PublicError 외에는 원문을 노출하지 않는다(URL의 키 등이 섞일 수 있다).
 */
export function mapError(err: unknown): { status: number; error: string } {
  const message = err instanceof Error ? err.message : '';

  if (message.includes('503')) {
    return { status: 503, error: 'API 서버가 일시적으로 과부하 상태입니다. 잠시 후 다시 시도해주세요.' };
  }
  if (message.includes('429')) {
    return { status: 429, error: '요청이 너무 많습니다. 잠시 후 다시 시도해주세요.' };
  }
  if ((err as { name?: string } | null)?.name === 'TimeoutError') {
    return { status: 500, error: '응답 시간이 초과되었습니다. 잠시 후 다시 시도해주세요.' };
  }
  if (err instanceof PublicError || PROVIDER_STATUS_ONLY.test(message)) {
    return { status: 500, error: message };
  }
  return { status: 500, error: GENERIC_ERROR };
}

/** Google 호출 URL. 키는 쿼리에 들어가므로 인코딩해 파라미터 주입을 막는다. 이 URL을 로그/응답에 싣지 않는다. */
export function buildGoogleUrl(
  model: string,
  apiKey: string,
  method: 'generateContent' | 'streamGenerateContent',
): string {
  const alt = method === 'streamGenerateContent' ? 'alt=sse&' : '';
  return `https://generativelanguage.googleapis.com/v1beta/models/${model}:${method}?${alt}key=${encodeURIComponent(apiKey)}`;
}

export type CodeEvent = { type: 'delta'; text: string } | { type: 'code'; code: string };

/** 이전 스냅샷 대비 보낼 이벤트를 만든다. 이어 쓴 경우 추가분만, 아니면 전체로 다시 맞춘다. 변화가 없으면 null. */
export function snapshotEvent(prev: string, next: string): CodeEvent | null {
  if (next === prev) return null;
  if (next.startsWith(prev)) return { type: 'delta', text: next.slice(prev.length) };
  return { type: 'code', code: next };
}

/** 상류 응답 본문(SSE)에서 텍스트 조각을 꺼내는 제너레이터. 청크 경계의 멀티바이트·마지막 줄을 처리한다. */
export async function* iterateText(
  body: AsyncIterable<Uint8Array>,
  extract: (data: string) => string,
): AsyncGenerator<string> {
  const parse = createSseParser();
  const decoder = new TextDecoder();

  function* texts(payloads: string[]) {
    for (const data of payloads) {
      if (data === '[DONE]') continue;
      const text = extract(data);
      if (text) yield text;
    }
  }

  for await (const chunk of body) {
    yield* texts(parse(decoder.decode(chunk, { stream: true })));
  }
  // 개행 없이 끝난 마지막 줄을 마저 처리한다.
  yield* texts(parse(`${decoder.decode()}\n`));
}

/**
 * 텍스트 조각 스트림을 NDJSON 이벤트 스트림(delta/code → done, 실패 시 error)으로 바꾼다.
 * pull 기반이라 소비자가 읽는 만큼만 상류를 읽는다(백프레셔).
 * 소비자가 취소하면 onCancel(상류 abort)을 부르고 상류 제너레이터를 닫는다.
 */
export function createEventStream(
  textStream: AsyncGenerator<string>,
  options: { onCancel?: () => void } = {},
): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  let text = '';
  let sent = '';
  let finished = false;
  let cancelled = false;

  return new ReadableStream<Uint8Array>(
    {
      async pull(controller) {
        if (finished) return;
        const send = (event: unknown) => controller.enqueue(encoder.encode(encodeEvent(event)));
        try {
          // 보낼 이벤트가 생길 때까지 읽는다. (이벤트 없이 반환하면 pull이 다시 불리지 않는다.)
          while (true) {
            const { value, done } = await textStream.next();
            if (done) break;
            text += value;
            const cleaned = stripCodeFences(text);
            const event = snapshotEvent(sent, cleaned);
            sent = cleaned;
            if (event) {
              send(event);
              return;
            }
          }
          finished = true;
          const code = ensureRenderCall(stripCodeFences(text));
          if (code === '') throw new PublicError('생성된 코드가 비어 있습니다. 다시 시도해주세요.');
          send({ type: 'done', code });
          controller.close();
        } catch (err) {
          // 취소된 스트림에는 더 보낼 수 없다. 취소 전 종료 경로에서 난 에러(finished)는 PublicError만 알린다.
          if (cancelled || (finished && !(err instanceof PublicError))) return;
          finished = true;
          send({ type: 'error', error: mapError(err).error });
          controller.close();
        }
      },
      cancel() {
        finished = true;
        cancelled = true;
        options.onCancel?.();
        // 대기 중인 next()는 abort로 풀린다. return()을 기다리지 않아 상류가 조용해도 취소가 막히지 않는다.
        textStream.return(undefined).catch(() => {});
      },
    },
    { highWaterMark: 1 },
  );
}
