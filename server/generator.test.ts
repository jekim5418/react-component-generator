import { describe, it, expect } from 'vitest';
import {
  stripCodeFences,
  ensureRenderCall,
  validateGenerateRequest,
  corsHeadersFor,
  isAllowedOrigin,
  isJsonContentType,
  PROMPT_MAX_LENGTH,
  API_KEY_MAX_LENGTH,
} from './generator';

describe('stripCodeFences', () => {
  it('언어 태그가 붙은 코드펜스를 제거한다', () => {
    const input = '```tsx\nconst A = () => null;\n```';
    expect(stripCodeFences(input)).toBe('const A = () => null;');
  });

  it('언어 태그 없는 코드펜스도 제거한다', () => {
    const input = '```\nconst A = 1;\n```';
    expect(stripCodeFences(input)).toBe('const A = 1;');
  });

  it('펜스가 없으면 앞뒤 공백만 정리해 그대로 반환한다', () => {
    expect(stripCodeFences('  const A = 1;  ')).toBe('const A = 1;');
  });
});

describe('ensureRenderCall', () => {
  it('이미 render() 호출이 있으면 그대로 둔다', () => {
    const code = 'const Card = () => null;\nrender(<Card />);';
    expect(ensureRenderCall(code)).toBe(code);
  });

  it('const 컴포넌트 선언에 render 호출을 주입한다', () => {
    const code = 'const Card = () => null;';
    expect(ensureRenderCall(code)).toBe(`${code}\n\nrender(<Card />);`);
  });

  it('function 선언 컴포넌트에도 render 호출을 주입한다', () => {
    const code = 'function Widget() { return null; }';
    expect(ensureRenderCall(code)).toContain('render(<Widget />);');
  });

  it('대문자로 시작하는 컴포넌트 선언이 없으면 원본을 그대로 반환한다', () => {
    const code = 'const value = 42;';
    expect(ensureRenderCall(code)).toBe(code);
  });
});

describe('validateGenerateRequest', () => {
  it('올바른 요청은 정규화된 값을 반환한다', () => {
    const result = validateGenerateRequest({ prompt: '  버튼  ', apiKey: 'AIza-x', provider: 'google' });
    expect(result).toEqual({ ok: true, value: { prompt: '버튼', apiKey: 'AIza-x', provider: 'google' } });
  });

  it('provider가 없으면 anthropic을 기본값으로 쓴다', () => {
    const result = validateGenerateRequest({ prompt: '버튼' });
    expect(result).toEqual({ ok: true, value: { prompt: '버튼', apiKey: undefined, provider: 'anthropic' } });
  });

  it('prompt가 문자열이 아니면 거절한다', () => {
    expect(validateGenerateRequest({ prompt: { a: 1 } })).toMatchObject({ ok: false });
  });

  it('prompt가 비어 있으면 거절한다', () => {
    expect(validateGenerateRequest({ prompt: '   ' })).toMatchObject({ ok: false });
  });

  it('prompt가 길이 상한을 넘으면 거절한다', () => {
    expect(validateGenerateRequest({ prompt: 'a'.repeat(PROMPT_MAX_LENGTH + 1) })).toMatchObject({ ok: false });
  });

  it('허용하지 않는 provider는 거절한다', () => {
    expect(validateGenerateRequest({ prompt: '버튼', provider: 'x' })).toMatchObject({ ok: false });
  });

  it('apiKey가 문자열이 아니면 거절한다', () => {
    expect(validateGenerateRequest({ prompt: '버튼', apiKey: 123 })).toMatchObject({ ok: false });
  });

  it('apiKey 앞뒤 공백과 개행은 제거해 사용한다', () => {
    const result = validateGenerateRequest({ prompt: '버튼', apiKey: '  AIza-x\n' });
    expect(result).toMatchObject({ ok: true, value: { apiKey: 'AIza-x' } });
  });

  it('공백만 있는 apiKey는 없는 것으로 취급한다', () => {
    const result = validateGenerateRequest({ prompt: '버튼', apiKey: '   ' });
    expect(result).toMatchObject({ ok: true, value: { apiKey: undefined } });
  });

  it('apiKey 중간에 개행이나 공백이 있으면 거절한다', () => {
    expect(validateGenerateRequest({ prompt: '버튼', apiKey: 'abc\ndef' })).toMatchObject({ ok: false });
  });

  it('apiKey가 길이 상한을 넘으면 거절한다', () => {
    expect(validateGenerateRequest({ prompt: '버튼', apiKey: 'a'.repeat(API_KEY_MAX_LENGTH + 1) })).toMatchObject({ ok: false });
  });

  it('빈 문자열 apiKey는 없는 것으로 취급한다', () => {
    const result = validateGenerateRequest({ prompt: '버튼', apiKey: '' });
    expect(result).toMatchObject({ ok: true, value: { apiKey: undefined } });
  });

  it('본문이 객체가 아니면 거절한다', () => {
    expect(validateGenerateRequest(null)).toMatchObject({ ok: false });
    expect(validateGenerateRequest('x')).toMatchObject({ ok: false });
  });
});

describe('corsHeadersFor', () => {
  it('localhost 출처는 그대로 허용한다', () => {
    expect(corsHeadersFor('http://localhost:5173')['Access-Control-Allow-Origin']).toBe('http://localhost:5173');
    expect(corsHeadersFor('http://127.0.0.1:5174')['Access-Control-Allow-Origin']).toBe('http://127.0.0.1:5174');
  });

  it('외부 출처에는 허용 헤더를 주지 않는다', () => {
    expect(corsHeadersFor('https://evil.example')).not.toHaveProperty('Access-Control-Allow-Origin');
    expect(corsHeadersFor('http://localhost.evil.example')).not.toHaveProperty('Access-Control-Allow-Origin');
  });

  it('Origin이 없으면 허용 헤더를 주지 않고 Vary는 유지한다', () => {
    const headers = corsHeadersFor(null);
    expect(headers).not.toHaveProperty('Access-Control-Allow-Origin');
    expect(headers.Vary).toBe('Origin');
  });
});

describe('isAllowedOrigin', () => {
  it('Origin 헤더가 없으면 허용한다(같은 출처 요청, curl 등)', () => {
    expect(isAllowedOrigin(null)).toBe(true);
  });

  it('localhost 출처는 허용한다', () => {
    expect(isAllowedOrigin('http://localhost:5173')).toBe(true);
  });

  it('외부 출처는 거절한다', () => {
    expect(isAllowedOrigin('https://evil.example')).toBe(false);
    expect(isAllowedOrigin('null')).toBe(false);
  });
});

describe('isJsonContentType', () => {
  it('application/json은 허용한다(charset 포함)', () => {
    expect(isJsonContentType('application/json')).toBe(true);
    expect(isJsonContentType('application/json; charset=utf-8')).toBe(true);
  });

  it('프리플라이트 없이 보낼 수 있는 타입은 거절한다', () => {
    expect(isJsonContentType('text/plain')).toBe(false);
    expect(isJsonContentType('application/x-www-form-urlencoded')).toBe(false);
    expect(isJsonContentType(null)).toBe(false);
  });
});
