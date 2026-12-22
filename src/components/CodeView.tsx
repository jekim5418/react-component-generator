import { useEffect, useRef, useState } from 'react';

interface CodeViewProps {
  code: string;
  /** 스트리밍 중이면 새 코드가 올 때마다 맨 아래로 스크롤하고 커서를 보여준다. */
  isStreaming?: boolean;
}

export function CodeView({ code, isStreaming = false }: CodeViewProps) {
  const [copied, setCopied] = useState(false);
  const blockRef = useRef<HTMLPreElement>(null);

  // 한 프레임에 코드가 여러 번 갱신돼도 레이아웃 읽기는 프레임당 한 번만 한다.
  useEffect(() => {
    if (!isStreaming) return;
    const frame = requestAnimationFrame(() => {
      if (blockRef.current) blockRef.current.scrollTop = blockRef.current.scrollHeight;
    });
    return () => cancelAnimationFrame(frame);
  }, [code, isStreaming]);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="code-panel">
      <div className="panel-header">
        <h3>{isStreaming ? '코드 생성 중...' : '코드'}</h3>
        <button className="btn-copy" onClick={handleCopy} disabled={isStreaming}>
          {copied ? '복사됨!' : '복사'}
        </button>
      </div>
      <pre className="code-block" ref={blockRef}>
        <code>
          {code}
          {isStreaming && <span className="code-cursor" aria-hidden="true" />}
        </code>
      </pre>
    </div>
  );
}
