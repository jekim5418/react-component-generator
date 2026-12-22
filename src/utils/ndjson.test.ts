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
