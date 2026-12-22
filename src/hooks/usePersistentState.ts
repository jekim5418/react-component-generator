import { useEffect, useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import { readStorage, writeStorage } from '../utils/storage';

/**
 * useState와 같지만 값을 localStorage에 JSON으로 저장하고 새로고침 후 복원한다.
 * parse는 저장값의 형태를 검증하거나 되살린다(예: Date). null을 반환하면 초기값을 쓴다.
 */
export function usePersistentState<T>(
  key: string,
  initial: T,
  parse?: (raw: unknown) => T | null,
): [T, Dispatch<SetStateAction<T>>] {
  const [value, setValue] = useState<T>(() => readStorage(key, initial, parse));

  useEffect(() => {
    writeStorage(key, value);
  }, [key, value]);

  return [value, setValue];
}
