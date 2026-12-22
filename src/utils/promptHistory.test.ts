import { describe, it, expect } from 'vitest';
import { MAX_HISTORY, addPrompt, parseHistory } from './promptHistory';

describe('parseHistory', () => {
  it('배열이 아니면 null을 반환한다', () => {
    expect(parseHistory('a')).toBeNull();
    expect(parseHistory({})).toBeNull();
    expect(parseHistory(null)).toBeNull();
  });

  it('문자열이 아닌 항목과 빈 항목은 제외한다', () => {
    expect(parseHistory(['a', 1, null, '  ', 'b'])).toEqual(['a', 'b']);
  });

  it('앞뒤 공백을 정리하고 중복은 처음 등장한 것만 남긴다', () => {
    expect(parseHistory([' a ', 'b', 'a', 'b'])).toEqual(['a', 'b']);
  });

  it('최대 20개까지만 복원한다', () => {
    const raw = Array.from({ length: 30 }, (_, i) => `p${i}`);
    const result = parseHistory(raw);
    expect(result).toHaveLength(MAX_HISTORY);
    expect(result?.[0]).toBe('p0');
  });
});

describe('addPrompt', () => {
  it('새 프롬프트를 맨 앞에 추가한다', () => {
    expect(addPrompt(['b', 'a'], 'c')).toEqual(['c', 'b', 'a']);
  });

  it('이미 있는 프롬프트는 중복 없이 맨 앞으로 옮긴다', () => {
    expect(addPrompt(['c', 'b', 'a'], 'a')).toEqual(['a', 'c', 'b']);
  });

  it('앞뒤 공백을 정리해서 저장한다', () => {
    expect(addPrompt([], '  카드  ')).toEqual(['카드']);
  });

  it('공백뿐인 프롬프트는 추가하지 않는다', () => {
    const history = ['a'];
    expect(addPrompt(history, '   ')).toEqual(['a']);
  });

  it('최대 20개까지만 유지하고 오래된 것부터 버린다', () => {
    expect(MAX_HISTORY).toBe(20);
    const history = Array.from({ length: 20 }, (_, i) => `p${i}`);
    const next = addPrompt(history, 'new');
    expect(next).toHaveLength(20);
    expect(next[0]).toBe('new');
    expect(next).not.toContain('p19');
  });

  it('원본 배열을 변경하지 않는다', () => {
    const history = ['a'];
    addPrompt(history, 'b');
    expect(history).toEqual(['a']);
  });
});
