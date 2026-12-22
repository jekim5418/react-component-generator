import { describe, it, expect } from 'vitest';
import { MAX_PROMPT_LENGTH, validatePrompt } from './validatePrompt';

describe('validatePrompt', () => {
  it('최대 길이는 500자다', () => {
    expect(MAX_PROMPT_LENGTH).toBe(500);
  });

  it('500자 이하이면 유효하고 길이를 반환한다', () => {
    const result = validatePrompt('가'.repeat(500));
    expect(result).toEqual({ valid: true, length: 500 });
  });

  it('500자를 넘으면 유효하지 않고 현재 길이가 담긴 에러를 반환한다', () => {
    const result = validatePrompt('가'.repeat(501));
    expect(result.valid).toBe(false);
    expect(result.length).toBe(501);
    expect(result.error).toBe('프롬프트는 500자 이하로 입력해주세요. (현재 501자)');
  });

  it('앞뒤 공백은 길이에 포함하지 않는다', () => {
    const result = validatePrompt(`  ${'a'.repeat(500)}  `);
    expect(result).toEqual({ valid: true, length: 500 });
  });

  it('이모지 같은 서로게이트 쌍은 한 글자로 센다', () => {
    const result = validatePrompt('😀'.repeat(500));
    expect(result).toEqual({ valid: true, length: 500 });
  });

  it('빈 문자열은 길이 0으로 유효하다', () => {
    expect(validatePrompt('')).toEqual({ valid: true, length: 0 });
  });
});
