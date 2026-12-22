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

function streamBody(events: unknown[]) {
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const event of events) controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      controller.close();
    },
  });
}

function mockGenerateOk(code = 'render(<b />)') {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({
      ok: true,
      body: streamBody([{ type: 'code', code: 'const B' }, { type: 'done', code }]),
    })),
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

  it('generate는 성공하면 true를 반환한다', async () => {
    mockGenerateOk();
    const { result } = renderHook(() => useComponentGenerator());

    let ok: boolean | undefined;
    await act(async () => {
      ok = await result.current.generate('버튼', undefined, 'google');
    });

    expect(ok).toBe(true);
  });

  it('generate는 서버 에러면 false를 반환하고 에러를 설정한다', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: false, json: async () => ({ error: '키가 올바르지 않습니다' }) })),
    );
    const { result } = renderHook(() => useComponentGenerator());

    let ok: boolean | undefined;
    await act(async () => {
      ok = await result.current.generate('버튼', undefined, 'google');
    });

    expect(ok).toBe(false);
    expect(result.current.error).toBe('키가 올바르지 않습니다');
    expect(result.current.components).toEqual([]);
  });

  it('손상된 저장값이면 빈 목록으로 시작한다', () => {
    localStorage.setItem(STORAGE_KEY, '{broken');
    const { result } = renderHook(() => useComponentGenerator());
    expect(result.current.components).toEqual([]);
  });

  it('스트리밍 중에는 pending에 누적 코드가 담기고 완료되면 비워진다', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const encoder = new TextEncoder();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        body: new ReadableStream<Uint8Array>({
          async start(controller) {
            controller.enqueue(encoder.encode('{"type":"code","code":"const B"}\n'));
            await gate;
            controller.enqueue(encoder.encode('{"type":"done","code":"const B = 1;"}\n'));
            controller.close();
          },
        }),
      })),
    );
    const { result } = renderHook(() => useComponentGenerator());

    let promise!: Promise<boolean>;
    act(() => {
      promise = result.current.generate('버튼', undefined, 'google');
    });

    await waitFor(() => expect(result.current.pending?.code).toBe('const B'));
    expect(result.current.pending?.prompt).toBe('버튼');
    expect(result.current.components).toEqual([]);

    await act(async () => {
      release();
      await promise;
    });

    expect(result.current.pending).toBeNull();
    expect(result.current.components[0].code).toBe('const B = 1;');
  });

  it('완료된 컴포넌트는 스트리밍 중이던 pending과 같은 id를 가진다', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const encoder = new TextEncoder();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        body: new ReadableStream<Uint8Array>({
          async start(controller) {
            controller.enqueue(encoder.encode('{"type":"code","code":"const B"}\n'));
            await gate;
            controller.enqueue(encoder.encode('{"type":"done","code":"const B = 1;"}\n'));
            controller.close();
          },
        }),
      })),
    );
    const { result } = renderHook(() => useComponentGenerator());

    let promise!: Promise<boolean>;
    act(() => {
      promise = result.current.generate('버튼', undefined, 'google');
    });
    await waitFor(() => expect(result.current.pending).not.toBeNull());
    const pendingId = result.current.pending?.id;

    await act(async () => {
      release();
      await promise;
    });

    expect(result.current.components[0].id).toBe(pendingId);
  });

  it('스트림 도중 error 이벤트가 오면 false를 반환하고 pending을 비운다', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        body: streamBody([
          { type: 'code', code: 'const B' },
          { type: 'error', error: '생성된 코드가 너무 길어 잘렸습니다.' },
        ]),
      })),
    );
    const { result } = renderHook(() => useComponentGenerator());

    let ok: boolean | undefined;
    await act(async () => {
      ok = await result.current.generate('버튼', undefined, 'google');
    });

    expect(ok).toBe(false);
    expect(result.current.error).toBe('생성된 코드가 너무 길어 잘렸습니다.');
    expect(result.current.pending).toBeNull();
    expect(result.current.components).toEqual([]);
  });
});

function rawBody(...chunks: string[]) {
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  });
}

/** abort되면 AbortError로 에러가 나는, 끝나지 않는 스트림. */
function hangingBody(signal: AbortSignal) {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      signal.addEventListener('abort', () =>
        controller.error(new DOMException('aborted', 'AbortError')),
      );
    },
  });
}

describe('useComponentGenerator 스트림 처리', () => {
  it('delta 이벤트를 이어 붙여 pending 코드로 보여준다', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const encoder = new TextEncoder();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        body: new ReadableStream<Uint8Array>({
          async start(controller) {
            controller.enqueue(encoder.encode('{"type":"delta","text":"const "}\n'));
            controller.enqueue(encoder.encode('{"type":"delta","text":"B"}\n'));
            await gate;
            controller.enqueue(encoder.encode('{"type":"done","code":"const B = 1;"}\n'));
            controller.close();
          },
        }),
      })),
    );
    const { result } = renderHook(() => useComponentGenerator());

    let promise!: Promise<boolean>;
    act(() => {
      promise = result.current.generate('버튼', undefined, 'google');
    });

    await waitFor(() => expect(result.current.pending?.code).toBe('const B'));

    await act(async () => {
      release();
      await promise;
    });
    expect(result.current.components[0].code).toBe('const B = 1;');
  });

  it('개행 없이 끝난 마지막 done 이벤트도 처리한다', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, body: rawBody('{"type":"done","code":"const B = 1;"}') })),
    );
    const { result } = renderHook(() => useComponentGenerator());

    let ok: boolean | undefined;
    await act(async () => {
      ok = await result.current.generate('버튼', undefined, 'google');
    });

    expect(ok).toBe(true);
    expect(result.current.components[0].code).toBe('const B = 1;');
  });

  it('done 없이 스트림이 끝나면 끊김 에러로 처리한다', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, body: rawBody('{"type":"delta","text":"const B"}\n') })),
    );
    const { result } = renderHook(() => useComponentGenerator());

    let ok: boolean | undefined;
    await act(async () => {
      ok = await result.current.generate('버튼', undefined, 'google');
    });

    expect(ok).toBe(false);
    expect(result.current.error).toBe('응답이 중간에 끊겼습니다. 다시 시도해주세요.');
    expect(result.current.components).toEqual([]);
  });

  it('응답 본문이 없으면 에러로 처리한다', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, body: null })));
    const { result } = renderHook(() => useComponentGenerator());

    await act(async () => {
      await result.current.generate('버튼', undefined, 'google');
    });

    expect(result.current.error).toBe('응답 본문이 없습니다.');
  });

  it('네트워크 예외도 에러 메시지로 보여준다', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new Error('Failed to fetch'))));
    const { result } = renderHook(() => useComponentGenerator());

    let ok: boolean | undefined;
    await act(async () => {
      ok = await result.current.generate('버튼', undefined, 'google');
    });

    expect(ok).toBe(false);
    expect(result.current.error).toBe('Failed to fetch');
    expect(result.current.isLoading).toBe(false);
  });

  it('깨진 이벤트 줄은 한국어 에러로 처리한다', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, body: rawBody('not json\n') })));
    const { result } = renderHook(() => useComponentGenerator());

    await act(async () => {
      await result.current.generate('버튼', undefined, 'google');
    });

    expect(result.current.error).toBe('응답을 해석할 수 없습니다. 다시 시도해주세요.');
  });

  it('요청에 AbortSignal을 넘기고 언마운트하면 중단한다', async () => {
    let signal!: AbortSignal;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init: RequestInit) => {
        signal = init.signal as AbortSignal;
        return { ok: true, body: hangingBody(signal) };
      }),
    );
    const { result, unmount } = renderHook(() => useComponentGenerator());

    act(() => {
      void result.current.generate('버튼', undefined, 'google');
    });
    await waitFor(() => expect(signal).toBeDefined());
    expect(signal.aborted).toBe(false);

    unmount();

    expect(signal.aborted).toBe(true);
  });

  it('새 생성을 시작하면 진행 중이던 이전 요청은 중단하고 결과를 버린다', async () => {
    const signals: AbortSignal[] = [];
    let call = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init: RequestInit) => {
        const signal = init.signal as AbortSignal;
        signals.push(signal);
        call += 1;
        return call === 1
          ? { ok: true, body: hangingBody(signal) }
          : { ok: true, body: streamBody([{ type: 'done', code: 'const Second = 1;' }]) };
      }),
    );
    const { result } = renderHook(() => useComponentGenerator());

    let first!: Promise<boolean>;
    act(() => {
      first = result.current.generate('첫번째', undefined, 'google');
    });
    await waitFor(() => expect(signals).toHaveLength(1));

    await act(async () => {
      await result.current.generate('두번째', undefined, 'google');
    });
    let firstOk: boolean | undefined;
    await act(async () => {
      firstOk = await first;
    });

    expect(signals[0].aborted).toBe(true);
    expect(firstOk).toBe(false);
    expect(result.current.error).toBeNull();
    expect(result.current.components.map((c) => c.prompt)).toEqual(['두번째']);
    expect(result.current.pending).toBeNull();
    expect(result.current.isLoading).toBe(false);
  });
});
