# Architecture

PromptBridge is a small monorepo with two publishable packages and one local
demonstration app. The design goal is to keep provider-specific behavior behind a
single adapter interface while leaving application concerns (authentication,
authorization, rate limiting, persistence) in your application.

## Repository layout

```text
packages/core     promptbridge        framework-agnostic SDK
packages/react    promptbridge-react  AIChat + useAIChat
apps/playground   @promptbridge/playground  local Next.js demo
docs/             guides
examples/         minimal reference integrations
```

## Dependency graph

```mermaid
flowchart TD
  CORE["packages/core<br/>promptbridge"]
  REACT["packages/react<br/>promptbridge-react"]
  APP["apps/playground<br/>Next.js demo"]
  EXAMPLES["examples<br/>reference code"]

  REACT -->|"imports types"| CORE
  APP --> CORE
  APP --> REACT
  EXAMPLES --> CORE
  EXAMPLES --> REACT
```

Core has no React dependency. React depends on Core for the `AIClient` and
message types.

## Core SDK layers

```text
src/index.ts          public exports
src/client/           createAIClient, defaults, response normalization
src/providers/        mock and OpenAI-compatible adapters
src/utils/validation  input validation and message resolution
src/errors/           typed error hierarchy and secret redaction
src/types/            public TypeScript types
```

### Request lifecycle

1. Application code calls `ai.generate(options)`.
2. `createAIClient` validates the options and rejects malformed input with
   `InvalidPromptError`.
3. Client-level defaults are merged. Per-call values win.
4. The configured `ProviderAdapter.generate()` receives the merged options.
5. The included providers validate again, resolve a chronological message list,
   perform their own request, and return a normalized response.
6. The client validates the response shape and normalizes `provider`, `model`, and
   `usage`.
7. Errors thrown by the provider are preserved when they are
   `PromptBridgeError` instances; other errors are wrapped in
   `ProviderRequestError` with secrets redacted.

```mermaid
sequenceDiagram
  participant App
  participant Client as createAIClient
  participant Provider as ProviderAdapter
  participant API as AI provider

  App->>Client: generate(options)
  Client->>Client: validate + merge defaults
  Client->>Provider: generate(mergedOptions)
  Provider->>API: HTTPS request (optional)
  API-->>Provider: response
  Provider-->>Client: GenerateResponse
  Client->>Client: normalize response
  Client-->>App: GenerateResponse
```

### Message resolution

Both included providers use the same resolution rule:

- If `systemPrompt` exists, it becomes the first `system` message.
- Then the supplied `messages` are appended, or a single `user` message is created
  from `prompt`.

The mock provider derives its reply from the last `user` message (falling back to
the last message) and estimates token usage from whitespace-separated words. The
OpenAI-compatible provider sends the resolved messages to
`<baseUrl>/chat/completions`.

### Response normalization

The client requires:

- `text`: a string
- `model`: a non-empty string

`provider` falls back to the adapter name. `usage` is kept only when its fields
are non-negative finite numbers. Invalid provider responses become
`ProviderResponseError`.

## React SDK

`promptbridge-react` is a UI layer over an `AIClient`:

- `useAIChat` owns conversation state, loading state, the current error, and an
  `AbortController`.
- `AIChat` renders the built-in interface and forwards an `AIChatHandle` ref.
- The hook sends the full conversation as `messages` on each turn.
- Failures are surfaced through `error` and `onError`; `sendMessage` resolves
  rather than rejecting.
- Unmount and clear/cancel abort the in-flight request.

The React package does not create providers or read environment variables. It
receives a client from the application.

```mermaid
stateDiagram-v2
  [*] --> Idle
  Idle --> Loading: sendMessage(content)
  Loading --> Idle: response added
  Loading --> Idle: error set
  Loading --> Idle: cancel()
  Loading --> Idle: clearMessages()
  Idle --> Idle: clearMessages()
```

## Playground

The playground demonstrates the intended production shape:

```mermaid
flowchart LR
  subgraph Browser
    UI["AIChat"]
    ADAPTER["browserClient.ts<br/>ProviderAdapter"]
  end

  subgraph Server["Next.js route handler"]
    PARSE["parseChatRequest<br/>limits + validation"]
    CLIENT["createAIClient"]
    MOCK["createMockProvider"]
    OPENAI["createOpenAICompatibleProvider<br/>server env"]
  end

  UI --> ADAPTER -->|"POST /api/chat"| PARSE --> CLIENT
  CLIENT --> MOCK
  CLIENT --> OPENAI
```

- The browser adapter holds no credentials.
- The route validates the body and limits before generation.
- `OPENAI_API_KEY` is read server-side inside `chatServer.ts`.
- Provider and validation failures map to a stable `{ error, code }` response.
- The mock client is cached; the OpenAI-compatible client is created per request
  after environment validation.

## Package outputs

Each package builds with `tsup`:

- ESM: `dist/index.js`
- CommonJS: `dist/index.cjs`
- Types: `dist/index.d.ts`, `dist/index.d.cts`
- React styles: `dist/styles.css`

The `exports` map in each `package.json` points to these files. The playground
depends on the built `dist` artifacts, which is why its `predev`, `prebuild`,
`pretest`, and `pretypecheck` hooks build Core and React first.

## Extension points

- Implement `ProviderAdapter` for a new backend without changing the client or
  React layer.
- Wrap `AIClient` in application code to add logging, metrics, or policy.
- Use `AIChat` as-is, wrap `useAIChat` in a custom interface, or call the core SDK
  from a server route with no React at all.

## Non-goals

PromptBridge does not implement:

- hosted AI access or a proxy service
- authentication, authorization, billing, or rate limiting
- conversation storage or analytics
- streaming transports
- automatic retries or fallbacks across providers

Those concerns belong in your application or in a deliberate future phase.

## Related reading

- [Security](security.md)
- [Providers](providers.md)
- [Error handling](error-handling.md)
- [Next.js integration](nextjs-integration.md)
- [Core SDK README](../packages/core/README.md)
- [React SDK README](../packages/react/README.md)
