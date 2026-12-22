import { memo, useState } from 'react';
import type { GeneratedComponent } from '../types';
import { LivePreview } from './LivePreview';
import { CodeView } from './CodeView';

interface ComponentCardProps {
  component: GeneratedComponent;
  onRemove: (id: string) => void;
  onRegenerate: (prompt: string) => void;
  isLoading: boolean;
  /** 코드가 스트리밍으로 생성되는 중인지. 끝나면 미리보기 탭으로 자동 전환된다. */
  isStreaming?: boolean;
}

type Tab = 'preview' | 'code';

// memo: 스트리밍으로 다른 카드의 코드가 갱신될 때 이 카드가 리렌더되지 않게 한다.
export const ComponentCard = memo(function ComponentCard({
  component,
  onRemove,
  onRegenerate,
  isLoading,
  isStreaming = false,
}: ComponentCardProps) {
  const [activeTab, setActiveTab] = useState<Tab>(isStreaming ? 'code' : 'preview');
  const [wasStreaming, setWasStreaming] = useState(isStreaming);
  const [previewKey, setPreviewKey] = useState(0);

  // 스트리밍이 시작/종료되는 순간 탭을 맞춘다. (렌더 중 상태 조정: 이전 값과 비교)
  if (wasStreaming !== isStreaming) {
    setWasStreaming(isStreaming);
    setActiveTab(isStreaming ? 'code' : 'preview');
  }

  const createdAt = component.createdAt.toLocaleTimeString('ko-KR', {
    hour: '2-digit',
    minute: '2-digit',
  });

  return (
    <article
      className={`window component-card ${isStreaming ? 'component-card--streaming' : ''}`}
      aria-busy={isStreaming}
    >
      <div className="titlebar">
        <h3>{isStreaming ? `${createdAt} 생성 중...` : `${createdAt} 생성`}</h3>
      </div>
      <p className="card-prompt">{component.prompt}</p>
      {isStreaming && (
        <div className="progress progress--inline" role="status" aria-label="코드 생성 중">
          <div className="progress-bar" />
        </div>
      )}
      <div className="card-toolbar">
        <div className="card-tabs" role="group" aria-label="보기 전환">
          <button
            className={`tab ${activeTab === 'preview' ? 'tab--active' : ''}`}
            onClick={() => setActiveTab('preview')}
            aria-pressed={activeTab === 'preview'}
            disabled={isStreaming}
          >
            미리보기
          </button>
          <button
            className={`tab ${activeTab === 'code' ? 'tab--active' : ''}`}
            onClick={() => setActiveTab('code')}
            aria-pressed={activeTab === 'code'}
          >
            코드
          </button>
        </div>
        <div className="card-actions">
          <button
            className="btn-refresh"
            onClick={() => setPreviewKey((k) => k + 1)}
            title="미리보기 새로고침"
            aria-label="미리보기 새로고침"
            disabled={isStreaming}
          >
            ↻
          </button>
          <button
            className="btn-regenerate"
            onClick={() => onRegenerate(component.prompt)}
            disabled={isLoading}
          >
            {isLoading ? '생성 중...' : '재생성'}
          </button>
          <button
            className="btn-remove"
            onClick={() => onRemove(component.id)}
            disabled={isStreaming}
          >
            삭제
          </button>
        </div>
      </div>
      <div className="card-content">
        {activeTab === 'preview' ? (
          <LivePreview key={previewKey} code={component.code} />
        ) : (
          <CodeView code={component.code} isStreaming={isStreaming} />
        )}
      </div>
    </article>
  );
});
