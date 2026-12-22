import { useState, useCallback, useEffect, useRef } from 'react';
import type { GeneratedComponent, Provider } from '../types';
import { COMPONENTS_STORAGE_KEY, parseStoredComponents } from '../utils/storedComponents';
import { createNdjsonParser } from '../utils/ndjson';
import { applyStreamEvent, type StreamEvent } from '../utils/streamEvents';
import { usePersistentState } from './usePersistentState';

interface UseComponentGeneratorReturn {
  components: GeneratedComponent[];
  /** 스트리밍 중인 컴포넌트. 완료되면 같은 id로 components에 들어가고 null이 된다. */
  pending: GeneratedComponent | null;
  isLoading: boolean;
  error: string | null;
  /** 컴포넌트 생성에 성공하면 true, 실패하면 false를 반환한다. */
  generate: (prompt: string, apiKey: string | undefined, provider: Provider) => Promise<boolean>;
  removeComponent: (id: string) => void;
  clearAll: () => void;
}

export function useComponentGenerator(): UseComponentGeneratorReturn {
  const [components, setComponents] = usePersistentState<GeneratedComponent[]>(
    COMPONENTS_STORAGE_KEY,
    [],
    parseStoredComponents,
  );
  const [pending, setPending] = useState<GeneratedComponent | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // 가장 최근 요청만 상태를 갱신한다. 이전 요청은 abort되고 결과가 버려진다.
  const runRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(
    () => () => {
      // 언마운트: 진행 중인 요청을 끊고 이후 상태 갱신을 막는다.
      runRef.current += 1;
      abortRef.current?.abort();
    },
    [],
  );

  const generate = useCallback(async (prompt: string, apiKey: string | undefined, provider: Provider) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    runRef.current += 1;
    const runId = runRef.current;
    const isCurrent = () => runRef.current === runId;

    setIsLoading(true);
    setError(null);

    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const createdAt = new Date();
    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;

    try {
      const res = await fetch('/api/generate/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt, ...(apiKey && { apiKey }), provider }),
        signal: controller.signal,
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Failed to generate component');
      }
      if (!res.body) {
        throw new Error('응답 본문이 없습니다.');
      }

      if (isCurrent()) setPending({ id, prompt, code: '', createdAt });

      reader = res.body.getReader();
      const parse = createNdjsonParser();
      const decoder = new TextDecoder();
      let code = '';
      let finalCode: string | null = null;

      const handle = (events: unknown[]) => {
        for (const event of events as StreamEvent[]) {
          if (event.type === 'error') throw new Error(event.error);
          code = applyStreamEvent(code, event);
          if (event.type === 'done') finalCode = code;
          else if (isCurrent()) setPending({ id, prompt, code, createdAt });
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        handle(parse(decoder.decode(value, { stream: true })));
      }
      // 개행 없이 끝난 마지막 줄을 마저 처리한다.
      handle(parse(`${decoder.decode()}\n`));

      if (finalCode === null) {
        throw new Error('응답이 중간에 끊겼습니다. 다시 시도해주세요.');
      }

      if (!isCurrent()) return false;
      const newComponent: GeneratedComponent = { id, prompt, code: finalCode, createdAt };
      setComponents((prev) => [newComponent, ...prev]);
      return true;
    } catch (err) {
      if (!isCurrent()) return false;
      const message = err instanceof Error ? err.message : 'Unknown error';
      setError(message);
      return false;
    } finally {
      reader?.cancel().catch(() => {});
      if (isCurrent()) {
        setPending(null);
        setIsLoading(false);
      }
    }
  }, [setComponents]);

  const removeComponent = useCallback(
    (id: string) => {
      setComponents((prev) => prev.filter((c) => c.id !== id));
    },
    [setComponents],
  );

  const clearAll = useCallback(() => {
    setComponents([]);
  }, [setComponents]);

  return { components, pending, isLoading, error, generate, removeComponent, clearAll };
}
