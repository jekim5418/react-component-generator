import { describe, it, expect } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { usePersistentState } from './usePersistentState';

describe('usePersistentState', () => {
  it('저장된 값이 없으면 초기값을 사용한다', () => {
    const { result } = renderHook(() => usePersistentState('k', 'init'));
    expect(result.current[0]).toBe('init');
  });

  it('저장된 값이 있으면 그 값으로 시작한다', () => {
    localStorage.setItem('k', JSON.stringify('saved'));
    const { result } = renderHook(() => usePersistentState('k', 'init'));
    expect(result.current[0]).toBe('saved');
  });

  it('값을 바꾸면 localStorage에 반영된다', () => {
    const { result } = renderHook(() => usePersistentState('k', 'init'));
    act(() => result.current[1]('next'));
    expect(result.current[0]).toBe('next');
    expect(JSON.parse(localStorage.getItem('k') as string)).toBe('next');
  });

  it('함수형 업데이트도 저장된다', () => {
    const { result } = renderHook(() => usePersistentState<string[]>('k', []));
    act(() => result.current[1]((prev) => [...prev, 'a']));
    expect(JSON.parse(localStorage.getItem('k') as string)).toEqual(['a']);
  });

  it('parse가 거부한 저장값은 무시하고 초기값을 사용한다', () => {
    localStorage.setItem('k', JSON.stringify(42));
    const parse = (raw: unknown) => (typeof raw === 'string' ? raw : null);
    const { result } = renderHook(() => usePersistentState('k', 'init', parse));
    expect(result.current[0]).toBe('init');
  });

  it('다시 마운트해도 이전 값이 복원된다', () => {
    const first = renderHook(() => usePersistentState('k', 'init'));
    act(() => first.result.current[1]('persisted'));
    first.unmount();

    const second = renderHook(() => usePersistentState('k', 'init'));
    expect(second.result.current[0]).toBe('persisted');
  });
});
