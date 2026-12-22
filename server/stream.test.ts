import { describe, it, expect } from 'vitest';
import {
  createSseParser,
  extractAnthropicText,
  extractGoogleText,
  encodeEvent,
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
