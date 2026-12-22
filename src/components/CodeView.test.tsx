import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { CodeView } from './CodeView';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('CodeView', () => {
  it('스트리밍 중에는 제목이 바뀌고 복사 버튼이 비활성이다', () => {
    render(<CodeView code="const A" isStreaming />);

    expect(screen.getByRole('heading', { name: '코드 생성 중...' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '복사' })).toBeDisabled();
  });

  it('스트리밍이 아니면 복사할 수 있다', () => {
    render(<CodeView code="const A" />);

    expect(screen.getByRole('heading', { name: '코드' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '복사' })).toBeEnabled();
  });

  it('스트리밍 중 코드가 갱신되면 맨 아래로 스크롤한다', () => {
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      cb(0);
      return 1;
    });
    vi.stubGlobal('cancelAnimationFrame', () => {});
    const scrollHeight = vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(900);

    const { container, rerender } = render(<CodeView code="a" isStreaming />);
    const block = container.querySelector('pre') as HTMLElement;
    block.scrollTop = 0;

    rerender(<CodeView code="a\nb" isStreaming />);

    expect(block.scrollTop).toBe(900);
    scrollHeight.mockRestore();
  });

  it('스트리밍이 아니면 스크롤을 건드리지 않는다', () => {
    const scrollHeight = vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(900);

    const { container, rerender } = render(<CodeView code="a" />);
    const block = container.querySelector('pre') as HTMLElement;
    block.scrollTop = 5;

    rerender(<CodeView code="a\nb" />);

    expect(block.scrollTop).toBe(5);
    scrollHeight.mockRestore();
  });
});
