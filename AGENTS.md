# AGENTS.md

## Operational Commands

패키지 매니저와 서버 런타임은 bun 고정. npm, yarn, pnpm 사용 금지.

```bash
bun install            # 의존성 설치
bun run dev            # API 서버(3002) + Vite(5173) 동시 실행
bun run server         # API 서버만 실행 (bun --watch)
bun run test           # vitest run (src/** 와 server/** 테스트)
bun run lint           # eslint .
bun run build          # tsc -b && vite build
```

- 테스트는 반드시 `bun run test`로 실행한다. `bun test`는 bun 자체 러너를 호출하므로 vitest의 jsdom/setupFiles 설정(vite.config.ts:16-20)이 적용되지 않는다.
- 변경 후 최소 `bun run test`와 `bun run lint`를 통과시킨다. 타입 변경이 있으면 `bun run build`까지 실행한다.

## Golden Rules

### Immutable

- API 키 값을 클라이언트 응답, 로그, 에러 메시지에 절대 노출하지 않는다. `/api/config`는 키 존재 여부(boolean)만 반환한다 (server/index.ts의 `/api/config` 라우트). 이 경계를 넘는 필드를 추가하지 않는다.
- Google 호출은 키를 URL 쿼리에 넣는다 (`buildGoogleUrl`, server/stream.ts. 키는 `encodeURIComponent`로 인코딩한다). 이 URL이나 fetch 에러 객체 전체를 로그/응답에 그대로 싣지 않는다. 에러는 `mapError`(server/stream.ts)가 `PublicError`와 상태 코드만 담은 provider 메시지만 그대로 내보내고, 나머지는 일반 문구로 바꾼다.
- `.env`는 커밋하지 않는다 (.gitignore, .worktreeinclude로 워크트리에만 복사됨).
- 민감 파일(`.env`, `.env.*`, `*credential*`, `*secret*`, `*.pem`, `*.key`, SSH 키, `.npmrc`, `.netrc`, `.aws/`, `.ssh/`, `secrets/`)은 읽기·수정·접근을 모두 금지한다. `.claude/settings.json`의 `permissions.deny`가 Read/Edit/Bash/PowerShell을 차단한다. cat, type, Get-Content, grep, 스크립트, 서브에이전트 등 어떤 우회 수단으로도 내용을 읽지 않는다. 값이 필요하면 사용자에게 직접 요청하고, 키 존재 여부는 `/api/config` 응답으로만 확인한다. 이 deny 규칙을 제거하거나 완화하지 않는다.

### Hard Constraints

- 생성 코드는 react-live `noInline` 모드로 실행된다 (src/components/LivePreview.tsx:14). 그래서 코드는 import 없이, `render(<Component />)` 호출을 포함한 순수 JavaScript여야 한다 (server/index.ts의 `SYSTEM_PROMPT` 규칙). 시스템 프롬프트의 이 규칙을 완화하면 미리보기가 깨진다.
- API 포트 3002가 server/index.ts의 `Bun.serve`와 vite.config.ts:11(프록시 target) 두 곳에 하드코딩돼 있다. 바꾸면 둘 다 바꾼다.
- 에러 상태 매핑이 에러 메시지 문자열의 `'503'`, `'429'` 포함 여부에 의존한다 (`mapError`, server/stream.ts). provider 호출부의 에러 메시지에 HTTP 상태 코드를 유지한다. Anthropic 스트림 에러 타입도 `overloaded_error`→503, `rate_limit_error`→429로 상태 코드를 붙인다.
- server/generator.ts, server/fallback.ts, server/stream.ts는 부수효과 없는 순수 모듈로 유지한다. 테스트가 jsdom 환경에서 이를 import하므로 `Bun.serve` 등 Bun 전용 API를 넣으면 테스트가 깨진다. server/index.ts는 테스트에서 import하지 않는다.

### Asymmetry

- Google 경로에만 모델 폴백(`GOOGLE_MODELS`, `withModelFallback`)과 `MAX_TOKENS` 잘림 감지(`extractGoogleText`, `callGoogleModel`)가 있다. Anthropic 경로(`callAnthropic`, `openAnthropicStream`)는 단일 모델이고 잘림 검사가 없다. 스트리밍 경로의 폴백은 스트림이 열리기 전(첫 응답 상태 코드)까지만 적용된다. provider 동작을 수정할 때 두 경로의 차이를 의도한 것인지 확인하고, 한쪽만 고치면 그 사실을 보고한다.

### Double Defense

- 코드펜스 제거와 `render()` 보장은 두 곳에서 막는다. 시스템 프롬프트가 지시하고(`SYSTEM_PROMPT`), 서버가 `stripCodeFences`/`ensureRenderCall`로 후처리한다 (`/api/generate` 라우트와 `createEventStream`의 `done` 이벤트). 둘 중 하나만 남기지 않는다. 모델 응답은 지시를 어길 수 있다.
- API 키 누락은 클라이언트(src/App.tsx의 `handleGenerate` 안 `alert` 분기)와 서버(`parseGenerateRequest`)에서 모두 검사한다. 서버는 `validateGenerateRequest`(server/generator.ts)로 prompt·provider·apiKey 형식도 검증한다. 한쪽을 제거하지 않는다.

### Test Boundary

- 테스트 있음: server/generator.ts, server/fallback.ts, server/stream.ts, src/components/PromptInput.tsx, src/hooks(useComponentGenerator, usePersistentState), src/utils(ndjson, streamEvents, 서버-클라이언트 스트림 계약 포함), ComponentCard, CodeView, src/App.tsx(저장 복원, 스트리밍 UX).
- 테스트 없음: server/index.ts(라우팅, provider 호출 fetch), LivePreview. 이 영역을 수정하면 수동 검증(`bun run dev`로 생성 1회)을 하거나 테스트를 추가한다.
- 순수 로직(스트림 처리, 에러 매핑, 검증, CORS 판정)은 generator.ts/fallback.ts/stream.ts에 두고 테스트를 함께 작성한다. index.ts에 로직을 늘리지 않는다.

### Evaluation

- 코드를 생성·수정하는 작업을 마치면 사용자에게 완료 보고를 하기 전에 `evaluator` 서브 에이전트(.claude/agents/evaluator.md)를 호출한다. 변경한 파일 경로 목록과 작업 의도를 프롬프트에 담아 전달한다 (evaluator는 Bash가 없어 diff를 볼 수 없다).
- evaluator는 읽기 전용이며 코드가 틀렸다고 가정하고 평가한다. 판정이 "수정 필요" 또는 "차단"이면 지적을 검증해 타당한 것을 수정하고, 반영하지 않은 지적은 사유와 함께 사용자에게 보고한다. 문서·설정만 바꾼 작업은 호출을 생략할 수 있다.

## Project Context

- 목적: 프롬프트로 React 컴포넌트를 생성하고 실시간 미리보기와 코드를 제공하는 도구.
- Stack: React 19, TypeScript, Vite, Vitest, react-live, Bun(API 서버), Anthropic/Google Gemini.
- 모델 ID는 server/index.ts의 `GOOGLE_MODELS`와 Anthropic 호출부(`claude-haiku-...`, 일반·스트리밍 두 곳)에 하드코딩. 변경 시 해당 위치만 수정한다.

## Standards and References

- UI 문구와 에러 메시지는 한국어. 코드 식별자는 영어.
- 커밋: `type: 한국어 요약` (feat, fix, refactor, chore). 절차는 `.claude/skills/commit/SKILL.md`를 따른다.
- 실행 방법과 기능 설명은 README.md 참고. 여기에 반복하지 않는다.

## Context Map

- **[서버/API 수정](./server/AGENTS.md)** — provider 호출, 폴백, 응답 후처리, 에러 매핑 작업 시.
- **[프런트엔드 수정](./src/AGENTS.md)** — UI, 스타일, 생성 훅, 컴포넌트 테스트 작업 시.

## Maintenance Policy

규칙과 코드 사이에 괴리가 발견되면(라인 참조 불일치, 삭제된 규칙 근거 등) 작업 종료 시 AGENTS.md 업데이트를 제안한다.
