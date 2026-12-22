import { describe, it, expect, vi } from 'vitest';
import {
  createSseParser,
  extractAnthropicText,
  extractGoogleText,
  encodeEvent,
  mapError,
  buildGoogleUrl,
  snapshotEvent,
  iterateText,
  createEventStream,
  PublicError,
} from './stream';

describe('createSseParser', () => {
  it('완결된 data 줄의 페이로드를 반환한다', () => {
    const parse = createSseParser();
    expect(parse('data: {"a":1}\n\n')).toEqual(['{"a":1}']);
  });

  it('청크 경계에서 잘린 줄은 다음 청크와 합쳐 처리한다', () => {
    const parse = createSseParser();
    expect(parse('data: {"a"')).toEqual([]);
    expect(parse(':1}\n\ndata: {"b":2}\n\n')).toEqual(['{"a":1}', '{"b":2}']);
  });

  it('data가 아닌 줄(event:, 주석)은 무시한다', () => {
    const parse = createSseParser();
    expect(parse('event: content_block_delta\ndata: {"a":1}\n\n: ping\n\n')).toEqual(['{"a":1}']);
  });

  it('CRLF 줄바꿈도 처리한다', () => {
    const parse = createSseParser();
    expect(parse('data: {"a":1}\r\n\r\n')).toEqual(['{"a":1}']);
  });
});

describe('extractAnthropicText', () => {
  it('text_delta 이벤트에서 텍스트를 꺼낸다', () => {
    const data = JSON.stringify({
      type: 'content_block_delta',
      delta: { type: 'text_delta', text: 'const A' },
    });
    expect(extractAnthropicText(data)).toBe('const A');
  });

  it('텍스트가 없는 이벤트는 빈 문자열을 반환한다', () => {
    expect(extractAnthropicText(JSON.stringify({ type: 'message_start' }))).toBe('');
  });

  it('error 이벤트는 에러를 던진다', () => {
    const data = JSON.stringify({ type: 'error', error: { type: 'api_error' } });
    expect(() => extractAnthropicText(data)).toThrow('Claude API error: api_error');
  });

  it('overloaded_error는 503 상태 코드를 메시지에 담는다', () => {
    const data = JSON.stringify({ type: 'error', error: { type: 'overloaded_error' } });
    expect(() => extractAnthropicText(data)).toThrow('503');
  });

  it('rate_limit_error는 429 상태 코드를 메시지에 담는다', () => {
    const data = JSON.stringify({ type: 'error', error: { type: 'rate_limit_error' } });
    expect(() => extractAnthropicText(data)).toThrow('429');
  });

  it('JSON이 아닌 데이터는 파싱 원문 대신 한국어 에러를 던진다', () => {
    expect(() => extractAnthropicText('not json')).toThrow('응답을 해석할 수 없습니다');
  });
});

describe('extractGoogleText', () => {
  it('candidates의 parts 텍스트를 이어 붙여 반환한다', () => {
    const data = JSON.stringify({
      candidates: [{ content: { parts: [{ text: 'ab' }, { text: 'cd' }] } }],
    });
    expect(extractGoogleText(data)).toBe('abcd');
  });

  it('텍스트가 없으면 빈 문자열을 반환한다', () => {
    expect(extractGoogleText(JSON.stringify({ candidates: [{ finishReason: 'STOP' }] }))).toBe('');
  });

  it('JSON이 아닌 데이터는 파싱 원문 대신 한국어 에러를 던진다', () => {
    expect(() => extractGoogleText('not json')).toThrow('응답을 해석할 수 없습니다');
  });

  it('finishReason이 MAX_TOKENS이면 잘림 에러를 던진다', () => {
    const data = JSON.stringify({
      candidates: [{ content: { parts: [{ text: 'x' }] }, finishReason: 'MAX_TOKENS' }],
    });
    expect(() => extractGoogleText(data)).toThrow('너무 길어 잘렸습니다');
  });
});

describe('encodeEvent', () => {
  it('JSON 한 줄과 개행으로 직렬화한다', () => {
    expect(encodeEvent({ type: 'code', code: 'a\nb' })).toBe('{"type":"code","code":"a\\nb"}\n');
  });
});

describe('mapError', () => {
  it('메시지에 503이 있으면 과부하 안내로 매핑한다', () => {
    expect(mapError(new Error('Gemini API error: 503'))).toEqual({
      status: 503,
      error: 'API 서버가 일시적으로 과부하 상태입니다. 잠시 후 다시 시도해주세요.',
    });
  });

  it('메시지에 429가 있으면 요청 제한 안내로 매핑한다', () => {
    expect(mapError(new Error('Claude API error: 429 rate_limit_error'))).toEqual({
      status: 429,
      error: '요청이 너무 많습니다. 잠시 후 다시 시도해주세요.',
    });
  });

  it('PublicError 메시지는 그대로 노출한다', () => {
    expect(mapError(new PublicError('생성된 코드가 비어 있습니다.'))).toEqual({
      status: 500,
      error: '생성된 코드가 비어 있습니다.',
    });
  });

  it('상태 코드만 담은 provider 에러 메시지는 그대로 노출한다', () => {
    expect(mapError(new Error('Gemini API error: 400')).error).toBe('Gemini API error: 400');
  });

  it('키가 섞일 수 있는 알 수 없는 에러는 일반 문구로 바꾼다', () => {
    const { status, error } = mapError(new Error('fetch failed: https://x.test/v1?key=SECRET123'));
    expect(status).toBe(500);
    expect(error).not.toContain('SECRET123');
    expect(error).toBe('생성 중 오류가 발생했습니다. 잠시 후 다시 시도해주세요.');
  });

  it('타임아웃은 시간 초과 안내로 매핑한다', () => {
    const err = new DOMException('The operation timed out.', 'TimeoutError');
    expect(mapError(err).error).toBe('응답 시간이 초과되었습니다. 잠시 후 다시 시도해주세요.');
  });
});

describe('buildGoogleUrl', () => {
  it('스트리밍 URL은 alt=sse와 키를 쿼리에 담는다', () => {
    expect(buildGoogleUrl('gemini-x', 'AIza', 'streamGenerateContent')).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-x:streamGenerateContent?alt=sse&key=AIza',
    );
  });

  it('일반 URL은 generateContent를 쓴다', () => {
    expect(buildGoogleUrl('gemini-x', 'AIza', 'generateContent')).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-x:generateContent?key=AIza',
    );
  });

  it('키의 특수문자는 인코딩해 쿼리 주입을 막는다', () => {
    const url = buildGoogleUrl('gemini-x', 'a&b#c', 'generateContent');
    expect(url.endsWith('key=a%26b%23c')).toBe(true);
  });
});

describe('snapshotEvent', () => {
  it('이전 스냅샷을 이어 쓰면 추가분만 delta로 보낸다', () => {
    expect(snapshotEvent('const A', 'const A = 1')).toEqual({ type: 'delta', text: ' = 1' });
  });

  it('처음에는 전체를 delta로 보낸다', () => {
    expect(snapshotEvent('', 'ab')).toEqual({ type: 'delta', text: 'ab' });
  });

  it('이어 쓰는 형태가 아니면 전체 코드를 보내 다시 맞춘다', () => {
    expect(snapshotEvent('```js', 'const A')).toEqual({ type: 'code', code: 'const A' });
  });

  it('변화가 없으면 null을 반환한다', () => {
    expect(snapshotEvent('a', 'a')).toBeNull();
  });
});

function bodyOf(chunks: Uint8Array[]): AsyncIterable<Uint8Array> {
  return (async function* () {
    for (const chunk of chunks) yield chunk;
  })();
}

async function collect<T>(iterable: AsyncIterable<T>): Promise<T[]> {
  const out: T[] = [];
  for await (const item of iterable) out.push(item);
  return out;
}

describe('iterateText', () => {
  const line = (text: string) =>
    `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] })}\n\n`;

  it('멀티바이트 문자가 청크 경계에서 쪼개져도 깨지지 않는다', async () => {
    const bytes = new TextEncoder().encode(line('가나'));
    const cut = bytes.indexOf(0xea) + 1; // '가'(3바이트)의 첫 바이트 직후
    const out = await collect(iterateText(bodyOf([bytes.slice(0, cut), bytes.slice(cut)]), extractGoogleText));
    expect(out.join('')).toBe('가나');
  });

  it('개행 없이 끝난 마지막 data 줄도 처리한다', async () => {
    const bytes = new TextEncoder().encode(line('A').trimEnd());
    const out = await collect(iterateText(bodyOf([bytes]), extractGoogleText));
    expect(out).toEqual(['A']);
  });

  it('[DONE] 마커는 건너뛴다', async () => {
    const bytes = new TextEncoder().encode(`${line('A')}data: [DONE]\n\n`);
    const out = await collect(iterateText(bodyOf([bytes]), extractGoogleText));
    expect(out).toEqual(['A']);
  });
});

async function readEvents(stream: ReadableStream<Uint8Array>) {
  const text = await new Response(stream).text();
  return text
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l) as Record<string, string>);
}

async function* textOf(...parts: string[]): AsyncGenerator<string> {
  for (const part of parts) yield part;
}

describe('createEventStream', () => {
  it('델타를 보내고 마지막에 ensureRenderCall이 적용된 done을 보낸다', async () => {
    const events = await readEvents(createEventStream(textOf('```jsx\nconst Card = () => null;', '\n```')));

    expect(events).toEqual([
      { type: 'delta', text: 'const Card = () => null;' },
      { type: 'done', code: 'const Card = () => null;\n\nrender(<Card />);' },
    ]);
  });

  it('상류가 도중에 실패하면 error 이벤트 하나로 끝난다', async () => {
    async function* failing() {
      yield 'const A';
      throw new Error('Gemini API error: 503');
    }
    const events = await readEvents(createEventStream(failing()));

    expect(events.map((e) => e.type)).toEqual(['delta', 'error']);
    expect(events[1].error).toContain('과부하');
  });

  it('에러 메시지에 섞인 키는 error 이벤트에 실리지 않는다', async () => {
    async function* failing() {
      yield 'x';
      throw new Error('boom https://x.test?key=SECRET123');
    }
    const text = await new Response(createEventStream(failing())).text();

    expect(text).not.toContain('SECRET123');
  });

  it('빈 응답은 성공이 아니라 error로 처리한다', async () => {
    const events = await readEvents(createEventStream(textOf()));

    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ type: 'error' });
    expect(events[0].error).toContain('비어');
  });

  it('소비자가 취소하면 onCancel이 불리고 상류 generator가 정리된다', async () => {
    const ac = new AbortController();
    let cleaned = false;
    async function* upstream() {
      try {
        yield 'a';
        await new Promise((_, reject) =>
          ac.signal.addEventListener('abort', () => reject(new Error('aborted'))),
        );
      } finally {
        cleaned = true;
      }
    }
    const onCancel = vi.fn(() => ac.abort());
    const reader = createEventStream(upstream(), { onCancel }).getReader();

    await reader.read();
    await reader.cancel();

    expect(onCancel).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => expect(cleaned).toBe(true));
  });

  it('취소 직후 상류가 PublicError로 실패해도 조용히 끝난다', async () => {
    const ac = new AbortController();
    async function* upstream() {
      yield 'a';
      await new Promise((_, reject) =>
        ac.signal.addEventListener('abort', () => reject(new PublicError('잘렸습니다'))),
      );
    }
    const reader = createEventStream(upstream(), { onCancel: () => ac.abort() }).getReader();

    await reader.read();
    await reader.cancel();
    await new Promise((resolve) => setTimeout(resolve, 20));

    // 처리되지 않은 rejection이 있으면 vitest가 이 테스트를 실패시킨다.
    expect(true).toBe(true);
  });

  it('소비자가 읽지 않으면 상류를 계속 읽지 않는다(백프레셔)', async () => {
    let produced = 0;
    async function* endless() {
      while (true) {
        produced += 1;
        yield `x${produced}`;
      }
    }
    const reader = createEventStream(endless()).getReader();

    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(produced).toBeLessThanOrEqual(2);

    await reader.cancel();
  });
});
