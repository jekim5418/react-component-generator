# server/AGENTS.md

## Module Context

Bun 런타임의 AI API 프록시. Vite dev 서버가 `/api`를 3002 포트로 프록시한다 (vite.config.ts:9-14). 순수 로직(generator.ts, fallback.ts, stream.ts)과 부수효과 진입점(index.ts)으로 나뉜다. 생성 라우트는 `/api/generate`(일괄)와 `/api/generate/stream`(NDJSON 스트림: `delta`/`code`/`done`/`error`) 두 가지다.

## Tech Stack and Constraints

- 런타임 API는 `Bun.serve`, `process.env`. 외부 호출은 전역 `fetch`만 사용하고 SDK 패키지는 추가하지 않는다 (현재 의존성에 provider SDK 없음).
- 환경 변수: `ANTHROPIC_API_KEY`, `GOOGLE_API_KEY` (server/index.ts의 `ENV_KEYS`).

## Implementation Patterns

- 새 provider 추가 시: `Provider` 타입(server/generator.ts)과 `validateGenerateRequest`의 허용 목록, src/types/index.ts의 `Provider`, `ENV_KEYS`, `/api/config` 응답, 호출 함수, `/api/generate` 분기를 함께 수정한다. 프런트의 `PROVIDER_CONFIG`(src/App.tsx:8-11)도 갱신한다.
- 모든 응답에 `corsHeadersFor(origin)`의 헤더를 붙인다. localhost 출처만 허용한다. 새 라우트도 동일하게 적용한다.
- 응답 후처리는 `ensureRenderCall(stripCodeFences(text))` 순서를 유지한다. 스트리밍은 `createEventStream`이 같은 순서로 `done`을 만든다.
- 상류 fetch에는 항상 `AbortSignal`(요청 종료, 스트림 취소, 타임아웃)을 넘긴다. 요청 본문은 `maxRequestBodySize`와 `validateGenerateRequest`로 제한한다.
- CORS는 응답 읽기만 막으므로 `parseGenerateRequest`가 허용되지 않은 Origin(403)과 JSON이 아닌 Content-Type(415)을 요청 단계에서 거절한다. 서버 환경 키로 과금되는 요청을 다른 출처 페이지가 보내지 못하게 하는 방어다. `idleTimeout`은 상류 제한 시간보다 길게 유지한다.
- 순수 함수는 generator.ts/fallback.ts에 추가하고 같은 이름의 `.test.ts`를 둔다.

## Testing Strategy

```bash
bun run test server
```

- 테스트는 vitest + jsdom에서 돈다. 순수 모듈만 import한다. index.ts는 import 시 서버가 바로 뜨므로 import 금지.
- 케이스 이름과 설명은 한국어 문장으로 작성하는 기존 패턴을 따른다 (server/*.test.ts).

## Local Golden Rules

- `withModelFallback`은 모든 실패를 삼키고 마지막 에러만 던진다 (server/fallback.ts). 이후 index.ts가 메시지로 503/429를 판별하므로, 첫 모델의 429가 마지막 모델의 다른 에러에 가려질 수 있다. 에러 매핑을 바꿀 때 이 동작을 고려한다.
- Anthropic 경로에는 폴백과 `MAX_TOKENS` 검사가 없다. 추가하려면 Google 경로의 구조(`callGoogleModel`, `openGoogleModelStream`)를 따르되, 한쪽만 변경했다면 그 사실을 명시한다.
- 시스템 프롬프트(`SYSTEM_PROMPT`)의 "no imports / render() / plain JS" 규칙은 프런트 미리보기 제약과 직결된다. 수정 전 src/components/LivePreview.tsx를 확인한다.
- 스트림이 시작된 뒤의 실패는 HTTP 200 본문의 `error` 이벤트로 전달된다(`mapError`의 메시지 사용). 사용자에게 보여줄 안전한 메시지는 `PublicError`로 던지고, 그 외 에러 원문은 노출하지 않는다.
- `prompt`와 키 검증은 400, 알 수 없는 경로는 404, 과부하/제한은 503/429, 나머지는 500으로 유지한다.
