import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { useComponentGenerator } from './useComponentGenerator';

const STORAGE_KEY = 'rcg:components';

const stored = {
  id: 'a',
  prompt: '저장된 카드',
  code: 'render(<div />)',
  createdAt: '2026-12-22T04:30:00.000Z',
};

function mockGenerateOk(code = 'render(<b />)') {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({ ok: true, json: async () => ({ code }) })),
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('useComponentGenerator 저장', () => {
  it('저장된 컴포넌트 목록으로 시작하고 createdAt은 Date다', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([stored]));
    const { result } = renderHook(() => useComponentGenerator());

    expect(result.current.components).toHaveLength(1);
    expect(result.current.components[0].prompt).toBe('저장된 카드');
    expect(result.current.components[0].createdAt).toBeInstanceOf(Date);
  });

  it('생성에 성공하면 목록이 localStorage에 저장된다', async () => {
    mockGenerateOk();
    const { result } = renderHook(() => useComponentGenerator());

    await act(async () => {
      await result.current.generate('새 버튼', undefined, 'google');
    });

    await waitFor(() => {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) as string);
      expect(saved).toHaveLength(1);
      expect(saved[0]).toMatchObject({ prompt: '새 버튼', code: 'render(<b />)' });
    });
  });

  it('삭제와 전체 삭제가 저장소에도 반영된다', async () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify([stored, { ...stored, id: 'b', prompt: '두번째' }]),
    );
    const { result } = renderHook(() => useComponentGenerator());

    act(() => result.current.removeComponent('a'));
    await waitFor(() => {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) as string);
      expect(saved.map((c: { id: string }) => c.id)).toEqual(['b']);
    });

    act(() => result.current.clearAll());
    await waitFor(() => {
      expect(JSON.parse(localStorage.getItem(STORAGE_KEY) as string)).toEqual([]);
    });
  });

  it('손상된 저장값이면 빈 목록으로 시작한다', () => {
    localStorage.setItem(STORAGE_KEY, '{broken');
    const { result } = renderHook(() => useComponentGenerator());
    expect(result.current.components).toEqual([]);
  });
});
