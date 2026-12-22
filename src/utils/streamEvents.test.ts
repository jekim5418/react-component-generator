import { describe, it, expect } from 'vitest';
import { applyStreamEvent } from './streamEvents';

describe('applyStreamEvent', () => {
  it('delta는 현재 코드 뒤에 이어 붙인다', () => {
    expect(applyStreamEvent('const A', { type: 'delta', text: ' = 1' })).toBe('const A = 1');
  });

  it('code는 현재 코드를 통째로 교체한다', () => {
    expect(applyStreamEvent('```js', { type: 'code', code: 'const A' })).toBe('const A');
  });

  it('done은 최종 코드로 교체한다', () => {
    expect(applyStreamEvent('const A', { type: 'done', code: 'const A;\n\nrender(<A />);' })).toBe(
      'const A;\n\nrender(<A />);',
    );
  });

  it('error는 코드를 바꾸지 않는다', () => {
    expect(applyStreamEvent('const A', { type: 'error', error: '실패' })).toBe('const A');
  });
});
