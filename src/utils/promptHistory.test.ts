import { describe, it, expect } from 'vitest';
import { MAX_HISTORY, addPrompt } from './promptHistory';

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
