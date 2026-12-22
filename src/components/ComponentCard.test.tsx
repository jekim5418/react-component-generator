import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ComponentCard } from './ComponentCard';
import type { GeneratedComponent } from '../types';

// react-live는 이 테스트의 관심사가 아니다.
vi.mock('./LivePreview', () => ({
  LivePreview: ({ code }: { code: string }) => <div data-testid="live-preview">{code}</div>,
}));

const component: GeneratedComponent = {
  id: 'a',
  prompt: '버튼',
  code: 'const B = () => null;',
  createdAt: new Date('2026-12-22T04:30:00.000Z'),
};

function renderCard(isStreaming: boolean) {
  const props = { onRemove: vi.fn(), onRegenerate: vi.fn(), isLoading: isStreaming };
  const view = render(<ComponentCard component={component} isStreaming={isStreaming} {...props} />);
  return {
    ...view,
    rerenderWith: (next: boolean) =>
      view.rerender(<ComponentCard component={component} isStreaming={next} {...props} />),
  };
}

describe('ComponentCard 스트리밍', () => {
  it('스트리밍 중이면 코드 탭이 선택되고 코드가 보인다', () => {
    renderCard(true);

    expect(screen.getByRole('button', { name: '코드' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText(component.code)).toBeInTheDocument();
    expect(screen.queryByTestId('live-preview')).not.toBeInTheDocument();
  });

  it('스트리밍이 끝나면 미리보기 탭으로 자동 전환된다', () => {
    const { rerenderWith } = renderCard(true);

    rerenderWith(false);

    expect(screen.getByRole('button', { name: '미리보기' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('live-preview')).toBeInTheDocument();
  });

  it('스트리밍 중이 아닌 카드는 처음부터 미리보기 탭이다', () => {
    renderCard(false);

    expect(screen.getByRole('button', { name: '미리보기' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('스트리밍 중에는 미리보기 탭으로 바꿀 수 없다', () => {
    renderCard(true);

    expect(screen.getByRole('button', { name: '미리보기' })).toBeDisabled();
  });
});
