# src/AGENTS.md

## Module Context

React 19 SPA. `useComponentGenerator` 훅이 `/api/generate/stream`을 호출해 코드를 실시간(`pending`)으로 받고, 결과 코드를 react-live로 미리보기와 코드 뷰에 보여준다.

## Tech Stack and Constraints

- 스타일은 일반 CSS 클래스 기반이다 (src/App.css, src/index.css). CSS 프레임워크와 CSS-in-JS는 쓰지 않는다. 색과 그림자는 `:root`의 CSS 변수(`--ink`, `--platinum`, `--signal` 등)를 사용하고 값을 하드코딩하지 않는다.
- 폰트 Galmuri는 index.html의 CDN 링크로 로드한다. 폰트 스택은 `--font-ui`, `--font-small`, `--font-code`로 관리한다.
- API 호출은 상대 경로 `/api/...`만 사용한다 (`generate`의 `/api/generate/stream` 호출: src/hooks/useComponentGenerator.ts, `/api/config` 호출: src/App.tsx). Vite 프록시에 의존하므로 호스트나 포트를 코드에 쓰지 않는다.

## Implementation Patterns

- 상태 로직은 훅(src/hooks)에, 표시 컴포넌트는 src/components에 둔다. 전역 상태 라이브러리는 없다.
- 공유 타입은 src/types/index.ts. 서버의 `Provider` 타입과 동기화한다.
- 새 창 형태의 패널은 `.window` > `.titlebar` > `.window-body` 구조를 재사용한다 (src/App.tsx).

## Testing Strategy

```bash
bun run test src
```

- Testing Library + user-event 패턴 (src/components/PromptInput.test.tsx). 테스트 후 DOM 정리는 src/test/setup.ts에서 처리한다.

## Local Golden Rules

- 테스트가 버튼의 접근 가능한 이름 문자열에 의존한다: `컴포넌트 생성`, `생성 중...` (src/components/PromptInput.test.tsx:9, 27). 이 문구를 바꾸면 테스트도 함께 수정한다.
- 미리보기 렌더는 `LiveProvider noInline`을 유지한다 (src/components/LivePreview.tsx:14). 서버가 `render()` 호출을 보장하는 전제와 짝이다.
- 미리보기 새로고침은 `key` 증가로 LivePreview를 리마운트하는 방식이다 (src/components/ComponentCard.tsx의 `previewKey`). 상태 초기화 방식이므로 다른 방식으로 바꾸지 않는다.
- 새 컴포넌트는 목록 맨 앞에 추가된다 (`generate` 안의 `[newComponent, ...prev]`, src/hooks/useComponentGenerator.ts). 정렬 가정을 깨지 않는다.
- 새로고침 유지 상태(API 키, Provider, 프롬프트 히스토리, 컴포넌트 목록)는 `usePersistentState`와 `rcg:` 접두사 키로 localStorage에 저장한다 (src/App.tsx `STORAGE_KEYS`, src/utils/storedComponents.ts). 저장값은 항상 `parse` 함수로 검증한다. 컴포넌트의 `createdAt`은 JSON을 거치면 문자열이 되므로 `parseStoredComponents`로 `Date`를 되살린다.
- API 키는 평문으로 localStorage에 있다. 로그, 에러 메시지, 서버 요청 본문 외의 곳(URL 등)에 노출하지 않는다.
- 스트리밍 중인 카드는 `pending`이 목록 맨 앞에 합쳐져 같은 `key`로 렌더되고, 완료되면 같은 카드가 미리보기 탭으로 전환된다(`isStreaming`). `pending`과 완료된 컴포넌트의 id를 일치시켜야 한다. 새 요청은 이전 요청을 abort하고 결과를 버린다.
- `ComponentCard`는 `memo`다. 콜백 prop(`onRemove`, `onRegenerate`)은 안정적인 참조를 유지한다.
- LivePreview는 테스트가 없다. 수정 시 `bun run dev`로 생성, 미리보기 새로고침, 재생성, 삭제를 수동 확인한다.
- `.preview-render` 안의 생성 컴포넌트는 자체 인라인 스타일을 가진다. 앱 테마 변수를 그 내부로 주입하지 않는다.
