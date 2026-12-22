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
