import { describe, it, expect, vi, afterEach } from 'vitest';
import { readStorage, writeStorage } from './storage';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('readStorage', () => {
  it('저장된 값이 없으면 fallback을 반환한다', () => {
    expect(readStorage('missing', 'default')).toBe('default');
  });

  it('writeStorage로 저장한 값을 그대로 읽는다', () => {
    writeStorage('k', { a: 1, list: ['x'] });
    expect(readStorage('k', null)).toEqual({ a: 1, list: ['x'] });
  });

  it('저장된 JSON이 손상되어 있으면 fallback을 반환한다', () => {
    localStorage.setItem('broken', '{not json');
    expect(readStorage('broken', 'default')).toBe('default');
  });

  it('parse가 null을 반환하면(형태 불일치) fallback을 반환한다', () => {
    writeStorage('k', 123);
    const parse = (raw: unknown) => (typeof raw === 'string' ? raw : null);
    expect(readStorage('k', 'default', parse)).toBe('default');
  });

  it('parse가 값을 반환하면 그 값을 사용한다', () => {
    writeStorage('k', 'google');
    const parse = (raw: unknown) => (typeof raw === 'string' ? raw.toUpperCase() : null);
    expect(readStorage('k', 'default', parse)).toBe('GOOGLE');
  });

  it('localStorage 접근이 예외를 던져도 fallback을 반환한다', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied');
    });
    expect(readStorage('k', 'default')).toBe('default');
  });
});

describe('writeStorage', () => {
  it('저장 공간이 가득 차 setItem이 예외를 던져도 예외를 전파하지 않는다', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('quota', 'QuotaExceededError');
    });
    expect(() => writeStorage('k', 'v')).not.toThrow();
  });
});
