import { describe, it, expect } from 'vitest';
import { parseStoredComponents } from './storedComponents';

const valid = {
  id: '1',
  prompt: '카드',
  code: 'render(<div />)',
  createdAt: '2026-12-22T04:30:00.000Z',
};

describe('parseStoredComponents', () => {
  it('저장된 항목을 복원하고 createdAt을 Date로 되살린다', () => {
    const result = parseStoredComponents([valid]);
    expect(result).toHaveLength(1);
    expect(result?.[0].createdAt).toBeInstanceOf(Date);
    expect(result?.[0].createdAt.toISOString()).toBe(valid.createdAt);
    expect(result?.[0]).toMatchObject({ id: '1', prompt: '카드', code: 'render(<div />)' });
  });

  it('배열이 아니면 null을 반환한다', () => {
    expect(parseStoredComponents({ id: '1' })).toBeNull();
    expect(parseStoredComponents('x')).toBeNull();
    expect(parseStoredComponents(null)).toBeNull();
  });

  it('필수 필드가 없거나 타입이 틀린 항목은 제외한다', () => {
    const result = parseStoredComponents([
      valid,
      { ...valid, id: 2 },
      { ...valid, code: undefined },
      'garbage',
      null,
    ]);
    expect(result).toHaveLength(1);
    expect(result?.[0].id).toBe('1');
  });

  it('날짜를 해석할 수 없는 항목은 제외한다', () => {
    const result = parseStoredComponents([valid, { ...valid, id: '2', createdAt: 'not-a-date' }]);
    expect(result?.map((c) => c.id)).toEqual(['1']);
  });

  it('빈 배열은 빈 배열로 복원한다', () => {
    expect(parseStoredComponents([])).toEqual([]);
  });
});
