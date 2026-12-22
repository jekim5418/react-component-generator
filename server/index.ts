import {
  stripCodeFences,
  ensureRenderCall,
  validateGenerateRequest,
  corsHeadersFor,
  isAllowedOrigin,
  isJsonContentType,
  type Provider,
} from './generator';
import { withModelFallback } from './fallback';
import {
  PublicError,
  createEventStream,
  iterateText,
  extractAnthropicText,
  extractGoogleText,
  mapError,
  buildGoogleUrl,
} from './stream';

// 우선순위 순서. 앞 모델이 실패하면 다음 모델로 폴백한다.
const GOOGLE_MODELS = ['gemini-3.1-flash-lite', 'gemini-3.5-flash'];

// 상류(provider) 호출 전체(스트림 본문 포함)의 제한 시간과 요청 본문 상한.
const UPSTREAM_TIMEOUT_MS = 120_000;
const MAX_REQUEST_BODY_BYTES = 100_000;

const SYSTEM_PROMPT = `You are a React component generator. Generate a single React component based on the user's description.

Rules:
- Use inline styles only (no CSS imports, no CSS modules)
- Do NOT use import statements — React is already available in scope as a global
- Define the component as a function, then call render(<ComponentName />) at the end
- Make the component visually appealing with proper styling
- Use React hooks if needed (e.g., React.useState, React.useEffect)
- The component must be completely self-contained
- Respond with ONLY the code block — no explanations, no markdown fences
- Use descriptive variable names and clean formatting
- For colors, prefer modern palettes (gradients, shadows, etc.)
- Ensure the component is interactive where appropriate (hover states, click handlers, etc.)
- Do NOT use TypeScript syntax — no type annotations, no interfaces, no generics, no "as" casts. Write plain JavaScript only.

Example output format:
const GradientButton = () => {
  const [hovered, setHovered] = React.useState(false);

  return (
    <button
      style={{
        background: hovered
          ? 'linear-gradient(135deg, #667eea, #764ba2)'
          : 'linear-gradient(135deg, #764ba2, #667eea)',
        color: 'white',
        border: 'none',
        padding: '12px 24px',
        borderRadius: '8px',
        fontSize: '16px',
        cursor: 'pointer',
        transition: 'all 0.3s ease',
        transform: hovered ? 'scale(1.05)' : 'scale(1)',
      }}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      Click me
    </button>
  );
};

render(<GradientButton />);`;

const ENV_KEYS: Record<Provider, string | undefined> = {
  anthropic: process.env.ANTHROPIC_API_KEY,
  google: process.env.GOOGLE_API_KEY,
};

function resolveApiKey(provider: Provider, clientKey?: string): string | null {
  return clientKey || ENV_KEYS[provider] || null;
}

async function callAnthropic(prompt: string, apiKey: string, signal: AbortSignal): Promise<string> {
  const response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 4096,
      system: SYSTEM_PROMPT,
      messages: [{ role: 'user', content: prompt }],
    }),
    signal,
  });

  if (!response.ok) {
    throw new Error(`Claude API error: ${response.status}`);
  }

  const data = (await response.json()) as {
    content: Array<{ type: string; text?: string }>;
  };

  return data.content
    .filter((block) => block.type === 'text')
    .map((block) => block.text)
    .join('');
}

async function callGoogleModel(
  prompt: string,
  apiKey: string,
  model: string,
  signal: AbortSignal,
): Promise<string> {
  const response = await fetch(buildGoogleUrl(model, apiKey, 'generateContent'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      system_instruction: { parts: [{ text: SYSTEM_PROMPT }] },
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { maxOutputTokens: 8192 },
    }),
    signal,
  });

  if (!response.ok) {
    throw new Error(`Gemini API error: ${response.status}`);
  }

  const data = (await response.json()) as {
    candidates: Array<{
      content: { parts: Array<{ text?: string }> };
      finishReason?: string;
    }>;
  };

  const candidate = data.candidates?.[0];
  if (candidate?.finishReason === 'MAX_TOKENS') {
    throw new PublicError('생성된 코드가 너무 길어 잘렸습니다. 더 간단한 컴포넌트를 요청해주세요.');
  }

  return (
    candidate?.content?.parts
      ?.map((part) => part.text)
      ?.join('') ?? ''
  );
}

async function callGoogle(prompt: string, apiKey: string, signal: AbortSignal): Promise<string> {
  return withModelFallback(GOOGLE_MODELS, (model) => callGoogleModel(prompt, apiKey, model, signal));
}

// 스트리밍 경로. 상류 응답이 ok일 때까지(연결/상태 코드 에러)는 일반 에러로 던지고,
// 그 이후의 에러는 createEventStream이 스트림 안의 error 이벤트로 전달한다.
async function openAnthropicStream(
  prompt: string,
  apiKey: string,
  signal: AbortSignal,
): Promise<AsyncGenerator<string>> {
  const response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 4096,
      stream: true,
      system: SYSTEM_PROMPT,
      messages: [{ role: 'user', content: prompt }],
    }),
    signal,
  });

  if (!response.ok) {
    throw new Error(`Claude API error: ${response.status}`);
  }

  return iterateText(response.body as unknown as AsyncIterable<Uint8Array>, extractAnthropicText);
}

async function openGoogleModelStream(
  prompt: string,
  apiKey: string,
  model: string,
  signal: AbortSignal,
): Promise<AsyncGenerator<string>> {
  const response = await fetch(buildGoogleUrl(model, apiKey, 'streamGenerateContent'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      system_instruction: { parts: [{ text: SYSTEM_PROMPT }] },
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { maxOutputTokens: 8192 },
    }),
    signal,
  });

  if (!response.ok) {
    throw new Error(`Gemini API error: ${response.status}`);
  }

  return iterateText(response.body as unknown as AsyncIterable<Uint8Array>, extractGoogleText);
}

// 모델 폴백은 스트림이 열리기 전(첫 응답 상태 코드)까지만 적용된다.
async function openGoogleStream(
  prompt: string,
  apiKey: string,
  signal: AbortSignal,
): Promise<AsyncGenerator<string>> {
  return withModelFallback(GOOGLE_MODELS, (model) =>
    openGoogleModelStream(prompt, apiKey, model, signal),
  );
}

type ParsedRequest = { prompt: string; apiKey: string; provider: Provider };

/** 본문 검증과 키 확인. 실패하면 400 Response를 반환한다. */
async function parseGenerateRequest(
  req: Request,
  cors: Record<string, string>,
): Promise<ParsedRequest | Response> {
  const bad = (error: string) => Response.json({ error }, { status: 400, headers: cors });

  // CORS는 응답 읽기만 막는다. 다른 출처 페이지가 서버 키로 과금되는 요청을 보내지 못하게 요청 자체를 거절한다.
  if (!isAllowedOrigin(req.headers.get('origin'))) {
    return Response.json({ error: '허용되지 않은 출처입니다.' }, { status: 403, headers: cors });
  }
  // JSON이 아닌 Content-Type(text/plain 등)은 프리플라이트 없이 보낼 수 있으므로 거절한다.
  if (!isJsonContentType(req.headers.get('content-type'))) {
    return Response.json(
      { error: 'Content-Type은 application/json이어야 합니다.' },
      { status: 415, headers: cors },
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return bad('요청 본문이 올바른 JSON이 아닙니다.');
  }

  const parsed = validateGenerateRequest(body);
  if (!parsed.ok) return bad(parsed.error);

  const { prompt, apiKey, provider } = parsed.value;
  const resolvedKey = resolveApiKey(provider, apiKey);
  if (!resolvedKey) {
    return bad(
      `API key is required. Set ${provider === 'anthropic' ? 'ANTHROPIC_API_KEY' : 'GOOGLE_API_KEY'} in .env or enter it manually.`,
    );
  }

  return { prompt, apiKey: resolvedKey, provider };
}

const server = Bun.serve({
  port: 3002,
  maxRequestBodySize: MAX_REQUEST_BODY_BYTES,
  // 기본값(10초)이면 첫 토큰이 늦는 모델에서 스트림이 끊긴다. 상류 제한 시간(120초)보다 길게 둔다.
  idleTimeout: 130,
  async fetch(req) {
    const cors = corsHeadersFor(req.headers.get('origin'));

    if (req.method === 'OPTIONS') {
      return new Response(null, { headers: cors });
    }

    const url = new URL(req.url);

    if (req.method === 'GET' && url.pathname === '/api/config') {
      return Response.json(
        {
          envKeys: {
            anthropic: !!ENV_KEYS.anthropic,
            google: !!ENV_KEYS.google,
          },
        },
        { headers: cors }
      );
    }

    if (req.method === 'POST' && url.pathname === '/api/generate/stream') {
      try {
        const parsed = await parseGenerateRequest(req, cors);
        if (parsed instanceof Response) return parsed;
        const { prompt, apiKey, provider } = parsed;

        // 클라이언트 연결 종료, 스트림 취소, 제한 시간 중 하나라도 일어나면 상류 요청을 중단한다.
        const upstream = new AbortController();
        const signal = AbortSignal.any([
          upstream.signal,
          req.signal,
          AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
        ]);

        const textStream =
          provider === 'google'
            ? await openGoogleStream(prompt, apiKey, signal)
            : await openAnthropicStream(prompt, apiKey, signal);

        return new Response(createEventStream(textStream, { onCancel: () => upstream.abort() }), {
          headers: {
            ...cors,
            'Content-Type': 'application/x-ndjson; charset=utf-8',
            'Cache-Control': 'no-cache',
          },
        });
      } catch (err) {
        const { status, error } = mapError(err);
        return Response.json({ error }, { status, headers: cors });
      }
    }

    if (req.method === 'POST' && url.pathname === '/api/generate') {
      try {
        const parsed = await parseGenerateRequest(req, cors);
        if (parsed instanceof Response) return parsed;
        const { prompt, apiKey, provider } = parsed;

        const signal = AbortSignal.any([req.signal, AbortSignal.timeout(UPSTREAM_TIMEOUT_MS)]);
        const text =
          provider === 'google'
            ? await callGoogle(prompt, apiKey, signal)
            : await callAnthropic(prompt, apiKey, signal);

        const code = ensureRenderCall(stripCodeFences(text));

        return Response.json({ code }, { headers: cors });
      } catch (err) {
        const { status, error } = mapError(err);
        return Response.json({ error }, { status, headers: cors });
      }
    }

    return Response.json(
      { error: 'Not found' },
      { status: 404, headers: cors }
    );
  },
});

console.log(`API server running at http://localhost:${server.port}`);
