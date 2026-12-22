import { useState, useEffect, useCallback } from 'react';
import { PromptInput } from './components/PromptInput';
import { ComponentCard } from './components/ComponentCard';
import { useComponentGenerator } from './hooks/useComponentGenerator';
import { usePersistentState } from './hooks/usePersistentState';
import { addPrompt, parseHistory } from './utils/promptHistory';
import type { Provider } from './types';
import './App.css';

const PROVIDER_CONFIG = {
  anthropic: { label: 'Anthropic', placeholder: 'sk-ant-...' },
  google: { label: 'Google', placeholder: 'AIza...' },
} as const;

const STORAGE_KEYS = {
  apiKey: 'rcg:apiKey',
  provider: 'rcg:provider',
  promptHistory: 'rcg:promptHistory',
} as const;

const parseProvider = (raw: unknown): Provider | null =>
  raw === 'anthropic' || raw === 'google' ? raw : null;

const parseString = (raw: unknown): string | null => (typeof raw === 'string' ? raw : null);

function App() {
  const [apiKey, setApiKey] = usePersistentState(STORAGE_KEYS.apiKey, '', parseString);
  const [showKey, setShowKey] = useState(false);
  const [provider, setProvider] = usePersistentState<Provider>(
    STORAGE_KEYS.provider,
    'google',
    parseProvider,
  );
  const [promptHistory, setPromptHistory] = usePersistentState<string[]>(
    STORAGE_KEYS.promptHistory,
    [],
    parseHistory,
  );
  const [envKeys, setEnvKeys] = useState<Record<Provider, boolean>>({
    anthropic: false,
    google: false,
  });
  const { components, pending, isLoading, error, generate, removeComponent, clearAll } =
    useComponentGenerator();
  // 스트리밍 중인 카드는 목록 맨 앞에 두고, 완료 후에도 같은 key로 이어져 탭만 전환된다.
  const visibleComponents = pending ? [pending, ...components] : components;

  useEffect(() => {
    fetch('/api/config')
      .then((res) => res.json())
      .then((data) => setEnvKeys(data.envKeys))
      .catch(() => {});
  }, []);

  const hasEnvKey = envKeys[provider];

  // 안정적인 참조를 유지해, 스트리밍으로 pending이 갱신될 때 다른 카드가 리렌더되지 않게 한다(ComponentCard는 memo).
  const handleGenerate = useCallback(async (prompt: string) => {
    if (!apiKey.trim() && !hasEnvKey) {
      alert(`${PROVIDER_CONFIG[provider].label} API 키를 입력하거나 .env에 설정해주세요.`);
      return;
    }
    // 성공한 프롬프트만 기록한다. 잘못된 키나 서버 오류로 실패한 요청은 히스토리에 남기지 않는다.
    const succeeded = await generate(prompt, apiKey || undefined, provider);
    if (succeeded) {
      setPromptHistory((prev) => addPrompt(prev, prompt));
    }
  }, [apiKey, hasEnvKey, provider, generate, setPromptHistory]);

  const handleProviderChange = (newProvider: Provider) => {
    setProvider(newProvider);
    setApiKey('');
  };

  const activeProvider = PROVIDER_CONFIG[provider].label;

  return (
    <div className="desktop">
      <header className="menubar">
        <span className="menubar-brand" aria-hidden="true">
          RC
        </span>
        <span className="menubar-title">React 컴포넌트 생성기</span>
        <div className="menubar-status" aria-label="현재 작업 상태">
          <span>Provider {activeProvider}</span>
          <span>컴포넌트 {components.length}개</span>
        </div>
      </header>

      <div className="app">
        <section className="hero">
          <h1>프롬프트로 만드는 UI 워크벤치</h1>
          <p>요청을 입력하고, 생성된 React 컴포넌트를 바로 미리보고 코드로 확인합니다.</p>
        </section>

        <main className="workspace">
          <section className="window composer-panel" aria-label="컴포넌트 생성">
            <div className="titlebar">
              <h2>프롬프트</h2>
            </div>
            <div className="window-body">
              <PromptInput
                onGenerate={handleGenerate}
                isLoading={isLoading}
                history={promptHistory}
                onClearHistory={() => setPromptHistory([])}
              />
            </div>
          </section>

          <aside className="window settings-panel" aria-label="실행 설정">
            <div className="titlebar">
              <h2>실행 설정</h2>
            </div>
            <div className="window-body">
              <div className="provider-select">
                <label htmlFor="provider">Provider</label>
                <select
                  id="provider"
                  value={provider}
                  onChange={(e) => handleProviderChange(e.target.value as Provider)}
                >
                  {Object.entries(PROVIDER_CONFIG).map(([key, { label }]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="api-key-input">
                <label htmlFor="api-key">API Key</label>
                <div className="api-key-field">
                  <input
                    id="api-key"
                    type={showKey ? 'text' : 'password'}
                    value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)}
                    placeholder={
                      hasEnvKey
                        ? '서버 키 사용 중 (직접 입력으로 덮어쓰기 가능)'
                        : PROVIDER_CONFIG[provider].placeholder
                    }
                  />
                  <button
                    className="btn-toggle-key"
                    onClick={() => setShowKey(!showKey)}
                    type="button"
                  >
                    {showKey ? '숨기기' : '보기'}
                  </button>
                </div>
                <p className={`key-status ${hasEnvKey ? 'key-status--ready' : ''}`}>
                  {hasEnvKey
                    ? '.env 키가 연결되어 있습니다.'
                    : '직접 입력하거나 서버 환경변수를 설정하세요.'}
                </p>
              </div>
            </div>
          </aside>
        </main>

        {error && (
          <div className="error-banner" role="alert">
            <span className="error-icon" aria-hidden="true">
              !
            </span>
            <p>{error}</p>
          </div>
        )}

        <section className="results-section" aria-label="생성된 컴포넌트">
          {visibleComponents.length > 0 && (
            <div className="results-header">
              <h2>생성된 컴포넌트 {visibleComponents.length}개</h2>
              <button className="btn-clear" onClick={clearAll} disabled={isLoading}>
                전체 삭제
              </button>
            </div>
          )}

          {visibleComponents.length === 0 && !isLoading && (
            <div className="window empty-state">
              <div className="titlebar">
                <h2>새 문서</h2>
              </div>
              <div className="window-body empty-body">
                <p className="empty-title">아직 생성한 컴포넌트가 없습니다.</p>
                <p className="empty-hint">
                  만들고 싶은 UI를 위 입력창에 적고 ‘컴포넌트 생성’을 누르세요. 예시 프롬프트를
                  눌러 시작할 수도 있습니다.
                </p>
              </div>
            </div>
          )}

          {isLoading && !pending && (
            <div className="window loading-card" role="status">
              <div className="titlebar">
                <h2>생성 중</h2>
              </div>
              <div className="window-body">
                <p>AI 응답을 기다리고 있습니다...</p>
                <div className="progress" aria-hidden="true">
                  <div className="progress-bar" />
                </div>
              </div>
            </div>
          )}

          <div className="results-grid">
            {visibleComponents.map((component) => (
              <ComponentCard
                key={component.id}
                component={component}
                onRemove={removeComponent}
                onRegenerate={handleGenerate}
                isLoading={isLoading}
                isStreaming={component.id === pending?.id}
              />
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

export default App;
