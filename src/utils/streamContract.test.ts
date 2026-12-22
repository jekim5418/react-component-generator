import { describe, it, expect } from 'vitest';
import { createEventStream } from '../../server/stream';
import { createNdjsonParser } from './ndjson';
import { applyStreamEvent, type StreamEvent } from './streamEvents';

// 서버가 내보내는 NDJSON 이벤트를 클라이언트 파서/적용 함수로 그대로 소비할 수 있는지(필드명 포함) 확인한다.
async function consume(chunks: string[]) {
  async function* upstream() {
    for (const chunk of chunks) yield chunk;
  }
  const reader = createEventStream(upstream()).getReader();
  const decoder = new TextDecoder();
  const parse = createNdjsonParser();
  const events: StreamEvent[] = [];
  let code = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    for (const event of parse(decoder.decode(value, { stream: true })) as StreamEvent[]) {
      events.push(event);
      code = applyStreamEvent(code, event);
    }
  }
  return { events, code };
}

describe('서버-클라이언트 스트림 계약', () => {
  it('델타를 적용한 결과가 최종 done 코드와 일치한다', async () => {
    const { events, code } = await consume(['```jsx\nconst Card = () => null;', '\n\nrender(<Card />);\n```']);

    expect(events.at(-1)?.type).toBe('done');
    expect(code).toBe('const Card = () => null;\n\nrender(<Card />);');
  });

  it('한글이 포함된 코드도 깨지지 않는다', async () => {
    const { code } = await consume(['const Card = () => <p>안', '녕하세요</p>;']);

    expect(code).toContain('<p>안녕하세요</p>');
  });

  it('상류 실패는 클라이언트가 error 이벤트로 읽는다', async () => {
    async function* failing() {
      yield 'const Card';
      throw new Error('Gemini API error: 429');
    }
    const reader = createEventStream(failing()).getReader();
    const parse = createNdjsonParser();
    const decoder = new TextDecoder();
    const events: StreamEvent[] = [];
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      events.push(...(parse(decoder.decode(value)) as StreamEvent[]));
    }

    expect(events.at(-1)).toEqual({ type: 'error', error: '요청이 너무 많습니다. 잠시 후 다시 시도해주세요.' });
  });
});
