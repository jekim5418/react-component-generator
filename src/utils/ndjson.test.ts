import { describe, it, expect } from 'vitest';
import { createNdjsonParser } from './ndjson';

describe('createNdjsonParser', () => {
  it('완결된 줄을 객체로 파싱한다', () => {
    const parse = createNdjsonParser();
    expect(parse('{"type":"code","code":"a"}\n')).toEqual([{ type: 'code', code: 'a' }]);
  });

  it('청크 경계에서 잘린 줄은 다음 청크와 합쳐 처리한다', () => {
    const parse = createNdjsonParser();
    expect(parse('{"type":"co')).toEqual([]);
    expect(parse('de","code":"a"}\n{"type":"done"}\n')).toEqual([
      { type: 'code', code: 'a' },
      { type: 'done' },
    ]);
  });

  it('빈 줄은 무시한다', () => {
    const parse = createNdjsonParser();
    expect(parse('\n\n{"type":"done"}\n')).toEqual([{ type: 'done' }]);
  });
});

describe('createNdjsonParser 잘못된 입력', () => {
  it('JSON이 아닌 줄은 원문 SyntaxError 대신 한국어 에러를 던진다', () => {
    const parse = createNdjsonParser();
    expect(() => parse('not json\n')).toThrow('응답을 해석할 수 없습니다');
  });
});
